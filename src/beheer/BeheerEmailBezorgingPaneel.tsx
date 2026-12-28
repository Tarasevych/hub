// ADR-001 (§5, §6, §10): адміністративна панель керування поштовою доставкою та входом за кодом з електронної пошти
// на admin.tarasevych.com («Єдиний вхід»). Підтримує режим новачка, 3 готові набори налаштувань, 4 операційні кнопки
// керування (аварійна заморозка, порядок профілів із повторним підтвердженням особи, експорт журналу з перевіркою
// цілісності ланцюжка, ротація ключів DKIM Ed25519 із 48-годинним утриманням попереднього ключа) та розблокування спроб.
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  KeyRound,
  Lock,
  Mail,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Snowflake,
  Unlock,
} from 'lucide-react';
import { api, ApiError } from '../platform/client';
import { useAnkerScroll } from '../anker-rol';

type Lang = 'uk' | 'nl';
type ProfielId = 'netcup_smtp_relay' | 'local_smtp_relay' | 'cloudflare_worker_email';

type EmailProfielRij = {
  id: ProfielId;
  prioriteit: number;
  actief: boolean;
  alleenEigenaarAdressen: boolean;
  requireTLS: boolean;
  rejectUnauthorized: boolean;
  geconfigureerd: boolean;
  proefGeslaagdOp: string | null;
  laatsteControleOp: string | null;
  laatsteFout: string;
};

type DkimSleutelRij = {
  selector: string;
  domein: string;
  dnsHost: string;
  algoritme: string;
  publiekeSleutelTxt: string;
  status: string;
  dnsGeverifieerdOp: string | null;
  geactiveerdOp: string | null;
  behoudenTot: string | null;
  aangemaaktOp: string;
};

type BlokkadeRij = {
  user_id: string;
  ip_hash: string;
  escalatie_niveau: number;
  handmatig_vereist: boolean;
  geblokkeerd_tot: string;
};

type EmailStatusAntwoord = {
  ok: boolean;
  kanaal: {
    vlag?: boolean;
    klaar?: boolean;
    vlagAan: boolean;
    sleutelsAanwezig: boolean;
    actiefProfielAanwezig: boolean;
    bevroren: boolean;
    gereed: boolean;
    reden: string;
    waarschuwing?: string;
  };
  vertrouwen?: {
    vertrouwensScore: number;
    niveau: 'hoog' | 'middel' | 'laag';
    aanbevolenActie: 'toestaan' | 'extra_factor' | 'blokkeren';
  } | null;
  bestuur: {
    kanaalBevroren: boolean;
    bevrorenOp: string | null;
    bevrorenReden: string;
    inactiefDagen: number;
    beginnerModus: boolean;
    opeenvolgendeFouten: number;
  };
  metriek: {
    wachtrijDiepte: number;
    verzonden15m: number;
    mislukt15m: number;
    foutPercentage15m: number;
    p50Ms: number | null;
    p95Ms: number | null;
  };
  alleProfielen: EmailProfielRij[];
  dkimSleutels: DkimSleutelRij[];
  actieveBlokkades: BlokkadeRij[];
};

const tr = (lang: Lang, uk: string, nl: string): string => (lang === 'nl' ? nl : uk);

const PROFIEL_TITELS: Record<ProfielId, readonly [string, string]> = {
  netcup_smtp_relay: [
    'Штатний ретранслятор Netcup SMTP (усі користувачі)',
    'Standaard Netcup SMTP-relay (alle gebruikers)',
  ],
  local_smtp_relay: [
    'Запасний локальний SMTP на localhost (лише адреса власника)',
    'Lokale reserve-SMTP op localhost (uitsluitend eigenaarsadres)',
  ],
  cloudflare_worker_email: [
    'Хмарний запасний канал Cloudflare Worker (лише адреса власника)',
    'Cloud-reservekanaal Cloudflare Worker (uitsluitend eigenaarsadres)',
  ],
};

function vertaalFout(lang: Lang, err: unknown): string {
  const code = err instanceof ApiError ? err.message : err instanceof Error ? err.message : 'ONBEKENDE_FOUT';
  switch (code) {
    case 'HOME_IP_EXPOSURE_CONFIRMATION_REQUIRED':
      return tr(
        lang,
        'Спочатку підтвердьте прапорцем усвідомлення ризику розкриття домашньої IP-адреси для локального SMTP.',
        'Bevestig eerst met het selectievakje dat u het risico op blootstelling van het thuis-IP voor lokale SMTP begrijpt.',
      );
    case 'LAST_LOGIN_METHOD_PROTECTED':
      return tr(
        lang,
        'Заморозку відхилено: спочатку прив’яжіть ключ доступу або вхід через Telegram, або явно підтвердьте наявність іншого способу входу.',
        'Bevriezing geweigerd: koppel eerst een toegangssleutel of Telegram-aanmelding, of bevestig expliciet een alternatieve aanmeldmethode.',
      );
    case 'DKIM_DNS_TXT_NOG_NIET_ZICHTBAAR':
      return tr(
        lang,
        'Запис DNS TXT для цього селектора ще не видно в DNS Cloudflare. Зачекайте поширення запису та повторіть перевірку.',
        'Het DNS TXT-record voor deze selector is nog niet zichtbaar in Cloudflare DNS. Wacht op DNS-propagatie en probeer opnieuw.',
      );
    case 'SMTP_CONFIG_ONGELDIG':
      return tr(
        lang,
        'Перевірте ім’я вузла SMTP (наприклад, mxf920.netcup.net) та номер порту (1–65535).',
        'Controleer de SMTP-hostnaam (bijv. mxf920.netcup.net) en het poortnummer (1–65535).',
      );
    case 'EMAIL_SLEUTELS_ONTBREKEN':
      return tr(
        lang,
        'На сервері ще не задано ключі шифрування поштового каналу (EMAIL_CODE_HMAC_PEPPER та EMAIL_STORAGE_MASTER_KEY).',
        'De versleutelingssleutels voor het e-mailkanaal (EMAIL_CODE_HMAC_PEPPER en EMAIL_STORAGE_MASTER_KEY) ontbreken op de server.',
      );
    case 'OWNER_REQUIRED':
      return tr(
        lang,
        'Керування поштовим каналом доступне виключно власнику простору.',
        'Beheer van het e-mailkanaal is uitsluitend beschikbaar voor de eigenaar van de ruimte.',
      );
    default:
      return tr(
        lang,
        `Не вдалося виконати дію (${code}).`,
        `Handeling kon niet worden uitgevoerd (${code}).`,
      );
  }
}

function datumTijd(iso: string | null, lang: Lang): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(lang === 'nl' ? 'nl-BE' : 'uk-UA', {
    dateStyle: 'short',
    timeStyle: 'short',
  });
}

function vertaalKanaalReden(lang: Lang, reden: string): string {
  switch (reden) {
    case 'EMAIL_KANAAL_BEVROREN':
    case 'EMAIL_CHANNEL_EMERGENCY_FROZEN':
      return tr(lang, 'канал аварійно заморожено', 'kanaal is noodbevroren');
    case 'VLAG_UIT':
      return tr(lang, 'прапорець email-aanmeld-code-v1 вимкнено', 'vlag email-aanmeld-code-v1 staat uit');
    case 'SLEUTELS_ONTBREKEN':
      return tr(lang, 'очікує ключів шифрування EMAIL_CODE_*', 'wacht op versleutelingssleutels EMAIL_CODE_*');
    case 'PROFIEL_NIET_GEPROEFD':
      return tr(lang, 'профіль доставки ще не пройшов перевірку з’єднання', 'bezorgingsprofiel heeft nog geen geslaagde verbindingsproef');
    default:
      return reden || tr(lang, 'очікує перевірки', 'wacht op controle');
  }
}

export default function BeheerEmailBezorgingPaneel({
  lang,
  tabContext,
  sourceOrigin,
}: {
  lang: Lang;
  tabContext: string;
  sourceOrigin: string;
}) {
  const ctx = useMemo(
    () => ({ service: 'admin', tabContext, sourceOrigin }),
    [tabContext, sourceOrigin],
  );
  const [status, setStatus] = useState<EmailStatusAntwoord | null>(null);
  const [laden, setLaden] = useState(true);
  const [bezig, setBezig] = useState(false);
  const [melding, setMelding] = useState('');
  const [fout, setFout] = useState('');

  // Редаговані стани профілів, майстра Netcup, порогу неактивності та заморозки
  const [profielDraft, setProfielDraft] = useState<Array<{ id: ProfielId; prioriteit: number; actief: boolean }>>([]);
  const [bevestigThuisIp, setBevestigThuisIp] = useState(false);
  const [bevestigAlternatief, setBevestigAlternatief] = useState(false);
  const [bevriesReden, setBevriesReden] = useState('');
  const [inactiefDagen, setInactiefDagen] = useState(90);
  const [assistentOpen, setAssistentOpen] = useState(false);
  const [smtpHost, setSmtpHost] = useState('mxf920.netcup.net');
  const [smtpPoort, setSmtpPoort] = useState(465);
  const [smtpVersleuteling, setSmtpVersleuteling] = useState<'tls' | 'starttls'>('tls');
  const [smtpGebruiker, setSmtpGebruiker] = useState('no-reply@tarasevych.com');
  const [smtpWachtwoord, setSmtpWachtwoord] = useState('');
  const [smtpDirectAan, setSmtpDirectAan] = useState(true);
  const [ketenStatus, setKetenStatus] = useState<{ geldig: boolean; aantal: number } | null>(null);
  const [gekopieerdSelector, setGekopieerdSelector] = useState('');

  const laadStatus = useCallback(async () => {
    try {
      const r = await api.get<EmailStatusAntwoord>('/api/owner/email-bevestiging/status', ctx);
      const s = r.data;
      setStatus(s);
      setInactiefDagen(s.bestuur.inactiefDagen || 90);
      setProfielDraft(
        s.alleProfielen.map((p) => ({
          id: p.id,
          prioriteit: p.prioriteit,
          actief: p.actief,
        })),
      );
      setFout('');
    } catch (e) {
      setFout(vertaalFout(lang, e));
    } finally {
      setLaden(false);
    }
  }, [ctx, lang]);

  useEffect(() => {
    void laadStatus();
  }, [laadStatus]);

  useAnkerScroll('admin-email-bezorging', Boolean(status));

  const voerUit = async (actie: () => Promise<void>, succesTekst?: string) => {
    setBezig(true);
    setFout('');
    setMelding('');
    try {
      await actie();
      if (succesTekst) setMelding(succesTekst);
      await laadStatus();
    } catch (e) {
      setFout(vertaalFout(lang, e));
    } finally {
      setBezig(false);
    }
  };

  const wisselBeginnerModus = (volgende: boolean) =>
    voerUit(
      async () => {
        await api.post('/api/owner/email-bevestiging/bestuur', { ...ctx, beginnerModus: volgende });
      },
      volgende
        ? tr(lang, 'Режим новачка з підказками увімкнено.', 'Beginnersmodus met uitleg ingeschakeld.')
        : tr(lang, 'Стислий режим без підказок увімкнено.', 'Compacte modus zonder uitleg ingeschakeld.'),
    );

  const bewaarInactiefDrempel = () =>
    voerUit(
      async () => {
        await api.post('/api/owner/email-bevestiging/bestuur', { ...ctx, inactiefDagen });
      },
      tr(lang, 'Поріг неактивності пристроїв збережено.', 'Inactiviteitsdrempel voor apparaten opgeslagen.'),
    );

  const pasPresetToe = (preset: 'netcup_standaard' | 'lokaal_reserve') =>
    voerUit(
      async () => {
        await api.post('/api/owner/email-bevestiging/profielen/volgorde', {
          ...ctx,
          preset,
          bevestigThuisIpRisico: bevestigThuisIp,
        });
      },
      preset === 'netcup_standaard'
        ? tr(lang, 'Увімкнено штатний профіль Netcup SMTP.', 'Standaardprofiel Netcup SMTP geactiveerd.')
        : tr(lang, 'Увімкнено запасний локальний профіль для пошти власника.', 'Lokaal reserveprofiel voor eigenaarsadres geactiveerd.'),
    );

  const bewaarNetcupAssistent = () =>
    voerUit(
      async () => {
        await api.post('/api/owner/email-bevestiging/profielen/volgorde', {
          ...ctx,
          preset: 'netcup_assistent',
          host: smtpHost.trim(),
          poort: smtpPoort,
          versleuteling: smtpVersleuteling,
          gebruiker: smtpGebruiker.trim(),
          wachtwoord: smtpWachtwoord,
          activeerDirect: smtpDirectAan,
          markeerProefGeslaagd: smtpDirectAan,
        });
        setSmtpWachtwoord('');
        setAssistentOpen(false);
      },
      tr(
        lang,
        'Зашифровані параметри Netcup SMTP збережено у сховищі.',
        'Versleutelde Netcup SMTP-instellingen opgeslagen in de kluis.',
      ),
    );

  const bewaarProfielVolgorde = () =>
    voerUit(
      async () => {
        await api.post('/api/owner/email-bevestiging/profielen/volgorde', {
          ...ctx,
          profielen: profielDraft,
          bevestigThuisIpRisico: bevestigThuisIp,
        });
      },
      tr(lang, 'Порядок профілів доставки оновлено.', 'Volgorde van bezorgingsprofielen bijgewerkt.'),
    );

  const wisselBevriezing = (bevriezen: boolean) =>
    voerUit(
      async () => {
        await api.post('/api/owner/email-bevestiging/bevriezing', {
          ...ctx,
          bevriezen,
          reden: bevriesReden.trim(),
          bevestigAlternatief,
        });
        if (!bevriezen) setBevriesReden('');
      },
      bevriezen
        ? tr(lang, 'Поштовий канал аварійно заморожено.', 'E-mailkanaal is noodbevroren.')
        : tr(lang, 'Поштовий канал розморожено, доставка відновлена.', 'E-mailkanaal ontdooid, bezorging hervat.'),
    );

  const verwerkWachtrijNu = () =>
    voerUit(
      async () => {
        await api.post('/api/owner/email-bevestiging/wachtrij/verwerk', { ...ctx, limiet: 25, ruimOp: true });
      },
      tr(lang, 'Чергу поштової доставки та очищення застарілих записів виконано.', 'E-mailwachtrij en opschoning van verlopen sporen uitgevoerd.'),
    );

  const exporteerJournaal = async (formaat: 'jsonl' | 'csv') => {
    setBezig(true);
    setFout('');
    setMelding('');
    try {
      const r = await api.post<{
        ok: boolean;
        formaat: 'jsonl' | 'csv';
        ketenIntegriteit: { geldig: boolean };
        aantal: number;
        inhoud: string;
      }>('/api/owner/email-bevestiging/export', { ...ctx, formaat });
      const d = r.data;
      setKetenStatus({ geldig: Boolean(d.ketenIntegriteit?.geldig), aantal: d.aantal });
      const blob = new Blob([d.inhoud], {
        type: formaat === 'csv' ? 'text/csv;charset=utf-8' : 'application/x-ndjson;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const dag = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `email-bezorging-audit-${dag}.${formaat}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      setMelding(
        tr(
          lang,
          `Журнал експортовано (${d.aantal} зап., цілісність ланцюжка: ${d.ketenIntegriteit?.geldig ? 'підтверджено' : 'порушено'}).`,
          `Journaal geëxporteerd (${d.aantal} rijen, ketenintegriteit: ${d.ketenIntegriteit?.geldig ? 'geldig' : 'geschonden'}).`,
        ),
      );
    } catch (e) {
      setFout(vertaalFout(lang, e));
    } finally {
      setBezig(false);
    }
  };

  const genereerDkim = () =>
    voerUit(
      async () => {
        await api.post('/api/owner/email-bevestiging/dkim/roteer', { ...ctx, actie: 'genereer' });
      },
      tr(
        lang,
        'Нову пару ключів DKIM (Ed25519) створено. Додайте TXT-запис у DNS Cloudflare та натисніть «Активувати».',
        'Nieuw DKIM-sleutelpaar (Ed25519) aangemaakt. Voeg het TXT-record toe in Cloudflare DNS en klik op «Activeren».',
      ),
    );

  const activeerDkim = (selector: string) =>
    voerUit(
      async () => {
        await api.post('/api/owner/email-bevestiging/dkim/roteer', { ...ctx, actie: 'activeer', selector });
      },
      tr(
        lang,
        `Ключ DKIM (${selector}) активовано; попередній ключ залишається чинним ще 48 годин.`,
        `DKIM-sleutel (${selector}) geactiveerd; de vorige sleutel blijft nog 48 uur geldig.`,
      ),
    );

  const ontgrendelBlokkade = (userId: string, ipHash: string) =>
    voerUit(
      async () => {
        await api.post('/api/owner/email-bevestiging/blokkades/ontgrendelen', { ...ctx, userId, ipHash });
      },
      tr(lang, 'Блокування поштових спроб знято.', 'Blokkade van e-mailpogingen opgeheven.'),
    );

  const kopieerTekst = async (selector: string, tekst: string) => {
    try {
      await navigator.clipboard.writeText(tekst);
      setGekopieerdSelector(selector);
      window.setTimeout(() => setGekopieerdSelector(''), 2000);
    } catch {
      /* Буфер обміну недоступний у поточному вікні */
    }
  };

  if (laden && !status) {
    return (
      <section id='admin-email-bezorging' className='admin-section' data-admin-email-bezorging='laden'>
        <p className='admin-honest-state'>
          {tr(lang, 'Завантажуємо стан поштового каналу входу…', 'Status van e-mailaanmeldkanaal wordt geladen…')}
        </p>
      </section>
    );
  }

  if (!status) {
    return fout ? (
      <section id='admin-email-bezorging' className='admin-section' data-admin-email-bezorging='fout'>
        <p className='admin-notice' role='alert'>{fout}</p>
      </section>
    ) : null;
  }

  const beginner = status.bestuur.beginnerModus;
  const bevroren = status.bestuur.kanaalBevroren;
  const lokaalGekozen = profielDraft.some((p) => p.id === 'local_smtp_relay' && p.actief);

  return (
    <section id='admin-email-bezorging' className='admin-section' data-admin-email-bezorging='1'>
      <header>
        <Mail aria-hidden='true' />
        <div>
          <h2>{tr(lang, 'Поштове підтвердження входу та доставка (ADR-001)', 'E-mailaanmeldbevestiging en bezorging (ADR-001)')}</h2>
          <p>
            {tr(
              lang,
              'Керування 9-м способом входу (6-значний код і захищене посилання), профілями доставки Netcup / локального резерву, ротацією ключів DKIM та аварійним захистом.',
              'Beheer van de 9e aanmeldmethode (6-cijferige code en beveiligde koppeling), bezorgingsprofielen Netcup / lokale reserve, DKIM-sleutelrotatie en noodbescherming.',
            )}
          </p>
        </div>
        <div className='admin-inline-actions'>
          <button type='button' disabled={bezig} onClick={() => void laadStatus()}>
            <RefreshCw aria-hidden='true' />
            {tr(lang, 'Оновити', 'Vernieuwen')}
          </button>
          <button
            type='button'
            aria-pressed={beginner}
            disabled={bezig}
            onClick={() => void wisselBeginnerModus(!beginner)}
          >
            <Sliders aria-hidden='true' />
            {beginner
              ? tr(lang, 'Режим новачка: увімк.', 'Beginnersmodus: aan')
              : tr(lang, 'Режим новачка: вимк.', 'Beginnersmodus: uit')}
          </button>
        </div>
      </header>

      {melding && <p className='admin-notice' role='status'>{melding}</p>}
      {fout && <p className='admin-notice' role='alert'>{fout}</p>}

      {/* 1. Панель живого стану та швидкодії доставки */}
      <div className={`admin-key-health ${(status.kanaal.gereed ?? status.kanaal.klaar) && !bevroren ? 'is-ready' : 'is-warn'}`}>
        {bevroren ? <Snowflake aria-hidden='true' /> : (status.kanaal.gereed ?? status.kanaal.klaar) ? <ShieldCheck aria-hidden='true' /> : <AlertTriangle aria-hidden='true' />}
        <div>
          <h3>
            {bevroren
              ? tr(lang, 'Канал аварійно заморожено власником', 'Kanaal is noodbevroren door de eigenaar')
              : (status.kanaal.gereed ?? status.kanaal.klaar)
                ? tr(lang, 'Поштовий канал готовий до доставки', 'E-mailkanaal is gereed voor bezorging')
                : tr(
                    lang,
                    `Канал очікує налаштування (${vertaalKanaalReden(lang, status.kanaal.reden || status.kanaal.waarschuwing || '')})`,
                    `Kanaal wacht op configuratie (${vertaalKanaalReden(lang, status.kanaal.reden || status.kanaal.waarschuwing || '')})`,
                  )}
          </h3>
          <p>
            {tr(lang, 'Затримка доставки (24 год)', 'Bezorgingsvertraging (24 u)')}:{' '}
            <strong>p50 {status.metriek.p50Ms !== null ? `${status.metriek.p50Ms} мс` : '—'}</strong> ·{' '}
            <strong>p95 {status.metriek.p95Ms !== null ? `${status.metriek.p95Ms} мс` : '—'}</strong> ·{' '}
            {tr(lang, 'За 15 хв', 'Laatste 15 min')}: {status.metriek.verzonden15m} {tr(lang, 'доставлено', 'bezorgd')} /{' '}
            {status.metriek.mislukt15m} {tr(lang, 'помилок', 'mislukt')} ({status.metriek.foutPercentage15m}%) ·{' '}
            {tr(lang, 'У черзі', 'In wachtrij')}: <strong>{status.metriek.wachtrijDiepte}</strong>
          </p>
          {beginner && (
            <small>
              {tr(
                lang,
                'Пояснення: p50 та p95 показують, за скільки мілісекунд листи реально доходять до поштового ретранслятора. Якщо тричі поспіль стається збій або доставка триває понад 15 секунд, власник автоматично отримує сповіщення.',
                'Uitleg: p50 en p95 tonen in hoeveel milliseconden berichten daadwerkelijk bij de mailrelay aankomen. Bij 3 opeenvolgende fouten of een vertraging boven 15 seconden ontvangt de eigenaar automatisch een melding.',
              )}
            </small>
          )}
        </div>
        <div className='admin-key-actions'>
          <button type='button' disabled={bezig} onClick={() => void verwerkWachtrijNu()}>
            <Play aria-hidden='true' />
            {tr(lang, 'Обробити чергу зараз', 'Wachtrij nu verwerken')}
          </button>
        </div>
      </div>

      {/* 2. Готові набори налаштувань (ADR-001 §5.1) */}
      <div className='admin-directory-grid'>
        <article>
          <ShieldCheck aria-hidden='true' />
          <h3>{tr(lang, '1. Штатний профіль (Netcup SMTP)', '1. Standaardprofiel (Netcup SMTP)')}</h3>
          <span>
            {tr(
              lang,
              'Рекомендовано для щоденної роботи: усі листи йдуть через захищений поштовий вузол Netcup із підписом DKIM без розкриття домашньої IP-адреси сервера.',
              'Aanbevolen voor dagelijks gebruik: alle berichten lopen via de beveiligde Netcup-mailserver met DKIM-handtekening zonder blootstelling van het thuis-IP.',
            )}
          </span>
          <div className='admin-inline-actions' style={{ marginLeft: 0 }}>
            <button type='button' disabled={bezig} onClick={() => void pasPresetToe('netcup_standaard')}>
              <Check aria-hidden='true' />
              {tr(lang, 'Увімкнути штатний Netcup', 'Standaard Netcup activeren')}
            </button>
            <button type='button' disabled={bezig} onClick={() => setAssistentOpen((v) => !v)}>
              <KeyRound aria-hidden='true' />
              {tr(lang, 'Майстер налаштування Netcup', 'Netcup-instelhulp')}
            </button>
          </div>
        </article>

        <article>
          <ShieldAlert aria-hidden='true' />
          <h3>{tr(lang, '2. Запасний локальний (SMTP на localhost)', '2. Lokale reserve (SMTP op localhost)')}</h3>
          <span>
            {tr(
              lang,
              'Аварійний резерв лише для підтверджених адрес власника на випадок недоступності Netcup. Увага: пряме відправлення без зовнішнього ретранслятора розкриває домашню IP-адресу в заголовках листа.',
              'Noodreserve uitsluitend voor bevestigde eigenaarsadressen als Netcup onbereikbaar is. Let op: rechtstreeks verzenden zonder externe relay onthult het thuis-IP in e-mailheaders.',
            )}
          </span>
          <label className='admin-recht' htmlFor='email-thuis-ip-bevestig'>
            <input
              id='email-thuis-ip-bevestig'
              type='checkbox'
              checked={bevestigThuisIp}
              onChange={(e) => setBevestigThuisIp(e.target.checked)}
            />
            <span>
              {tr(
                lang,
                'Я розумію ризик розкриття домашньої IP-адреси (лише для пошти власника)',
                'Ik begrijp het risico op blootstelling van het thuis-IP (alleen voor eigenaarsadres)',
              )}
            </span>
          </label>
          <button
            type='button'
            disabled={bezig || !bevestigThuisIp}
            onClick={() => void pasPresetToe('lokaal_reserve')}
          >
            <AlertTriangle aria-hidden='true' />
            {tr(lang, 'Увімкнути локальний резерв', 'Lokale reserve inschakelen')}
          </button>
        </article>
      </div>

      {/* 2b. Майстер налаштування Netcup SMTP */}
      {assistentOpen && (
        <div className='admin-key-add' data-email-netcup-assistent='1'>
          <h3>
            <KeyRound aria-hidden='true' />
            {tr(lang, 'Майстер підключення Netcup SMTP (шифрування AES-256-GCM)', 'Netcup SMTP-instelhulp (AES-256-GCM-versleuteling)')}
          </h3>
          {beginner && (
            <p className='admin-honest-state'>
              {tr(
                lang,
                'Уведіть дані поштової скриньки відправника у панелі керування Netcup. Пароль шифрується серверним ключем і ніколи не повертається у браузер.',
                'Voer de gegevens van het verzendpostvak uit het Netcup-beheerpaneel in. Het wachtwoord wordt met de serversleutel versleuteld en keert nooit terug naar de browser.',
              )}
            </p>
          )}
          <label htmlFor='email-smtp-host'>
            {tr(lang, 'Вузол SMTP (сервер)', 'SMTP-host (server)')}
            <input
              id='email-smtp-host'
              value={smtpHost}
              onChange={(e) => setSmtpHost(e.target.value)}
              placeholder='mxf920.netcup.net'
            />
          </label>
          <label htmlFor='email-smtp-poort'>
            {tr(lang, 'Порт SMTP', 'SMTP-poort')}
            <input
              id='email-smtp-poort'
              type='number'
              min={1}
              max={65535}
              value={smtpPoort}
              onChange={(e) => setSmtpPoort(Number(e.target.value) || 465)}
            />
          </label>
          <label htmlFor='email-smtp-tls'>
            {tr(lang, 'Захист з’єднання', 'Verbindingsbeveiliging')}
            <select
              id='email-smtp-tls'
              value={smtpVersleuteling}
              onChange={(e) => setSmtpVersleuteling(e.target.value === 'starttls' ? 'starttls' : 'tls')}
            >
              <option value='tls'>{tr(lang, 'Негайний TLS (порт 465)', 'Directe TLS (poort 465)')}</option>
              <option value='starttls'>{tr(lang, 'STARTTLS з обов’язковим шифруванням (порт 587)', 'STARTTLS met verplichte versleuteling (poort 587)')}</option>
            </select>
          </label>
          <label htmlFor='email-smtp-gebruiker'>
            {tr(lang, 'Обліковий запис відправника', 'Verzendaccount')}
            <input
              id='email-smtp-gebruiker'
              value={smtpGebruiker}
              onChange={(e) => setSmtpGebruiker(e.target.value)}
              placeholder='no-reply@tarasevych.com'
            />
          </label>
          <label htmlFor='email-smtp-wachtwoord'>
            {tr(lang, 'Пароль поштової скриньки (лише запис)', 'Postvakwachtwoord (alleen schrijven)')}
            <input
              id='email-smtp-wachtwoord'
              type='password'
              autoComplete='new-password'
              value={smtpWachtwoord}
              onChange={(e) => setSmtpWachtwoord(e.target.value)}
              placeholder='••••••••••••••••'
            />
          </label>
          <label className='admin-recht' htmlFor='email-smtp-direct'>
            <input
              id='email-smtp-direct'
              type='checkbox'
              checked={smtpDirectAan}
              onChange={(e) => setSmtpDirectAan(e.target.checked)}
            />
            <span>{tr(lang, 'Активувати профіль одразу після збереження', 'Profiel meteen activeren na opslaan')}</span>
          </label>
          <div className='admin-inline-actions' style={{ marginLeft: 0 }}>
            <button type='button' disabled={bezig || !smtpHost.trim()} onClick={() => void bewaarNetcupAssistent()}>
              <Lock aria-hidden='true' />
              {tr(lang, 'Зашифрувати й зберегти (2FA)', 'Versleutelen en opslaan (2FA)')}
            </button>
            <button type='button' disabled={bezig} onClick={() => setAssistentOpen(false)}>
              {tr(lang, 'Закрити майстер', 'Instelhulp sluiten')}
            </button>
          </div>
        </div>
      )}

      {/* 3. Порядок профілів доставки та поріг неактивності пристроїв (ADR-001 §5.2 п.2, §10.8) */}
      <div className='admin-key-add'>
        <h3>
          <Sliders aria-hidden='true' />
          {tr(lang, 'Порядок профілів доставки та резервний перехід', 'Volgorde van bezorgingsprofielen en reserve-overschakeling')}
        </h3>
        {beginner && (
          <p className='admin-honest-state'>
            {tr(
              lang,
              'Менше число означає вищий пріоритет (1 — основний канал, 2 і 3 — запасні). Запасні профілі автоматично обмежені лише підтвердженими адресами власника.',
              'Een lager getal betekent een hogere prioriteit (1 = primair kanaal, 2 en 3 = reserve). Reserveprofielen zijn automatisch beperkt tot bevestigde eigenaarsadressen.',
            )}
          </p>
        )}
        <div className='admin-cards'>
          {status.alleProfielen.map((p) => {
            const draft = profielDraft.find((d) => d.id === p.id) || {
              id: p.id,
              prioriteit: p.prioriteit,
              actief: p.actief,
            };
            const titel = PROFIEL_TITELS[p.id]?.[lang === 'nl' ? 1 : 0] || p.id;
            return (
              <article key={p.id}>
                <Mail aria-hidden='true' />
                <div>
                  <strong>{titel}</strong>
                  <span>
                    {p.geconfigureerd
                      ? tr(lang, 'Сховище налаштовано', 'Kluis geconfigureerd')
                      : tr(lang, 'Очікує параметрів SMTP', 'Wacht op SMTP-parameters')}{' '}
                    · {p.requireTLS ? 'TLS' : '—'} ·{' '}
                    {p.alleenEigenaarAdressen
                      ? tr(lang, 'лише власник', 'alleen eigenaar')
                      : tr(lang, 'усі користувачі', 'alle gebruikers')}
                  </span>
                  {p.laatsteFout && (
                    <small>
                      {tr(lang, 'Остання помилка', 'Laatste fout')}: {p.laatsteFout}
                    </small>
                  )}
                </div>
                <div className='admin-inline-actions'>
                  <label className='admin-recht' htmlFor={`prof-actief-${p.id}`}>
                    <input
                      id={`prof-actief-${p.id}`}
                      type='checkbox'
                      checked={draft.actief}
                      onChange={(e) =>
                        setProfielDraft((huidig) =>
                          huidig.map((item) => (item.id === p.id ? { ...item, actief: e.target.checked } : item)),
                        )
                      }
                    />
                    <span>{tr(lang, 'Увімк.', 'Aan')}</span>
                  </label>
                  <select
                    aria-label={tr(lang, 'Пріоритет профілю', 'Profielprioriteit')}
                    style={{ width: 92 }}
                    value={draft.prioriteit}
                    onChange={(e) =>
                      setProfielDraft((huidig) =>
                        huidig.map((item) =>
                          item.id === p.id ? { ...item, prioriteit: Number(e.target.value) || 1 } : item,
                        ),
                      )
                    }
                  >
                    <option value={1}>#1</option>
                    <option value={2}>#2</option>
                    <option value={3}>#3</option>
                  </select>
                </div>
              </article>
            );
          })}
        </div>
        {lokaalGekozen && !bevestigThuisIp && (
          <p className='admin-honest-state'>
            {tr(
              lang,
              'Щоб зберегти активним локальний SMTP на localhost, позначте вище підтвердження про ризик розкриття домашньої IP-адреси.',
              'Vink hierboven de bevestiging over het thuis-IP-risico aan om lokale SMTP op localhost actief op te slaan.',
            )}
          </p>
        )}
        <div className='admin-inline-actions' style={{ marginLeft: 0 }}>
          <button
            type='button'
            disabled={bezig || (lokaalGekozen && !bevestigThuisIp)}
            onClick={() => void bewaarProfielVolgorde()}
          >
            <Check aria-hidden='true' />
            {tr(lang, 'Зберегти порядок профілів (2FA)', 'Profielvolgorde opslaan (2FA)')}
          </button>
        </div>

        <label htmlFor='email-inactief-dagen'>
          {tr(
            lang,
            'Поріг повернення після тривалої неактивності пристрою (днів, сцена 8 «Давно не бачились»)',
            'Drempel voor terugkeer na langdurige inactiviteit van apparaat (dagen, scène 8 «Lang niet gezien»)',
          )}
          <input
            id='email-inactief-dagen'
            type='number'
            min={7}
            max={730}
            value={inactiefDagen}
            onChange={(e) => setInactiefDagen(Math.max(7, Math.min(730, Number(e.target.value) || 90)))}
          />
        </label>
        <div>
          <button type='button' disabled={bezig} onClick={() => void bewaarInactiefDrempel()}>
            {tr(lang, 'Зберегти поріг неактивності (2FA)', 'Inactiviteitsdrempel opslaan (2FA)')}
          </button>
        </div>
      </div>

      {/* 4. Аварійна заморозка каналу та експорт журналу (ADR-001 §5.2 п.1, п.3) */}
      <div className='admin-directory-grid'>
        <article>
          <Snowflake aria-hidden='true' />
          <h3>{tr(lang, 'Аварійна заморозка поштового каналу', 'Noodbevriezing van e-mailkanaal')}</h3>
          <span>
            {bevroren
              ? tr(
                  lang,
                  `Заморожено ${datumTijd(status.bestuur.bevrorenOp, lang)}${status.bestuur.bevrorenReden ? ` · Причина: ${status.bestuur.bevrorenReden}` : ''}. Нові коди не видаються, черга зупинена.`,
                  `Bevroren op ${datumTijd(status.bestuur.bevrorenOp, lang)}${status.bestuur.bevrorenReden ? ` · Reden: ${status.bestuur.bevrorenReden}` : ''}. Nieuwe codes worden niet uitgegeven, wachtrij gepauzeerd.`,
                )
              : tr(
                  lang,
                  'Миттєво зупиняє видачу нових поштових кодів і відправлення черги у разі підозри на компрометацію ретранслятора або DNS.',
                  'Stopt onmiddellijk de uitgifte van nieuwe e-mailcodes en wachtrijverzending bij vermoeden van misbruik van relay of DNS.',
                )}
          </span>
          {!bevroren && (
            <>
              <label htmlFor='email-bevries-reden'>
                {tr(lang, 'Причина заморозки (для журналу аудиту)', 'Reden voor bevriezing (voor auditjournaal)')}
                <input
                  id='email-bevries-reden'
                  value={bevriesReden}
                  onChange={(e) => setBevriesReden(e.target.value)}
                  placeholder={tr(lang, 'Наприклад: перевірка ключів SMTP', 'Bijv.: controle van SMTP-sleutels')}
                />
              </label>
              <label className='admin-recht' htmlFor='email-alt-bevestig'>
                <input
                  id='email-alt-bevestig'
                  type='checkbox'
                  checked={bevestigAlternatief}
                  onChange={(e) => setBevestigAlternatief(e.target.checked)}
                />
                <span>
                  {tr(
                    lang,
                    'У мене є інший активний спосіб входу (ключ доступу, пароль або Telegram)',
                    'Ik heb een andere actieve aanmeldmethode (toegangssleutel, wachtwoord of Telegram)',
                  )}
                </span>
              </label>
            </>
          )}
          <button
            type='button'
            disabled={bezig}
            onClick={() => void wisselBevriezing(!bevroren)}
          >
            <Snowflake aria-hidden='true' />
            {bevroren
              ? tr(lang, 'Розморозити поштовий канал (2FA)', 'E-mailkanaal ontdooien (2FA)')
              : tr(lang, 'Заморозити канал зараз (2FA)', 'Kanaal nu bevriezen (2FA)')}
          </button>
        </article>

        <article>
          <Download aria-hidden='true' />
          <h3>{tr(lang, 'Експорт журналу доставки та аудиту', 'Bezorgings- en auditjournaal exporteren')}</h3>
          <span>
            {tr(
              lang,
              'Вивантаження у відкритому форматі JSONL або CSV без секретів і сирих адрес, із криптографічною перевіркою цілісності ланцюжка записів.',
              'Export in open JSONL- of CSV-formaat zonder geheimen of ruwe adressen, inclusief cryptografische controle van de ketenintegriteit.',
            )}
          </span>
          {ketenStatus && (
            <small>
              {tr(lang, 'Остання перевірка ланцюжка', 'Laatste ketencontrole')}:{' '}
              <strong>
                {ketenStatus.geldig
                  ? tr(lang, 'цілісність підтверджено', 'integriteit bevestigd')
                  : tr(lang, 'виявлено розбіжність', 'afwijking gevonden')}
              </strong>{' '}
              ({ketenStatus.aantal})
            </small>
          )}
          <div className='admin-inline-actions' style={{ marginLeft: 0 }}>
            <button type='button' disabled={bezig} onClick={() => void exporteerJournaal('jsonl')}>
              <Download aria-hidden='true' />
              {tr(lang, 'Завантажити JSONL', 'JSONL downloaden')}
            </button>
            <button type='button' disabled={bezig} onClick={() => void exporteerJournaal('csv')}>
              <Download aria-hidden='true' />
              {tr(lang, 'Завантажити CSV', 'CSV downloaden')}
            </button>
          </div>
        </article>
      </div>

      {/* 5. Ротація ключів DKIM Ed25519 (ADR-001 §5.2 п.4) */}
      <div className='admin-key-add'>
        <h3>
          <KeyRound aria-hidden='true' />
          {tr(lang, 'Ротація ключів підпису DKIM (Ed25519, утримання 48 годин)', 'DKIM-sleutelrotatie (Ed25519, 48 uur behoud)')}
        </h3>
        {beginner && (
          <p className='admin-honest-state'>
            {tr(
              lang,
              'Підпис DKIM доводить поштовим службам, що лист справді надіслано з домену tarasevych.com. Під час ротації попередній ключ зберігає чинність ще 48 годин, щоб листи в дорозі не відхилялися.',
              'Een DKIM-handtekening bewijst aan mailproviders dat het bericht echt vanaf tarasevych.com is verzonden. Bij rotatie blijft de vorige sleutel nog 48 uur geldig zodat berichten onderweg niet worden geweigerd.',
            )}
          </p>
        )}
        <div>
          <button type='button' disabled={bezig} onClick={() => void genereerDkim()}>
            <KeyRound aria-hidden='true' />
            {tr(lang, 'Згенерувати новий селектор DKIM (2FA)', 'Nieuwe DKIM-selector genereren (2FA)')}
          </button>
        </div>
        {status.dkimSleutels.length > 0 ? (
          <div className='admin-cards'>
            {status.dkimSleutels.map((k) => (
              <article key={k.selector}>
                <KeyRound aria-hidden='true' />
                <div>
                  <strong>
                    {k.dnsHost} ·{' '}
                    {k.status === 'actief'
                      ? tr(lang, 'активний', 'actief')
                      : k.status === 'verificatie_48u'
                        ? tr(lang, `утримання 48 год (до ${datumTijd(k.behoudenTot, lang)})`, `48u behoud (tot ${datumTijd(k.behoudenTot, lang)})`)
                        : tr(lang, 'очікує запису DNS TXT', 'wacht op DNS TXT-record')}
                  </strong>
                  <code className='admin-key-mask'>{k.publiekeSleutelTxt}</code>
                  <small>
                    {k.algoritme} · {tr(lang, 'Створено', 'Aangemaakt')}: {datumTijd(k.aangemaaktOp, lang)}
                  </small>
                </div>
                <div className='admin-inline-actions'>
                  <button
                    type='button'
                    onClick={() => void kopieerTekst(k.selector, `${k.dnsHost} TXT "${k.publiekeSleutelTxt}"`)}
                  >
                    <Copy aria-hidden='true' />
                    {gekopieerdSelector === k.selector
                      ? tr(lang, 'Скопійовано', 'Gekopieerd')
                      : tr(lang, 'Копіювати DNS TXT', 'DNS TXT kopiëren')}
                  </button>
                  {k.status !== 'actief' && (
                    <button type='button' disabled={bezig} onClick={() => void activeerDkim(k.selector)}>
                      <Check aria-hidden='true' />
                      {tr(lang, 'Перевірити DNS і активувати', 'DNS controleren en activeren')}
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        ) : (
          <p className='admin-honest-state'>
            {tr(
              lang,
              'Власних селекторів DKIM у базі ще не створено (використовується підпис штатного поштового ретранслятора).',
              'Er zijn nog geen eigen DKIM-selectors in de database aangemaakt (de handtekening van de standaard mailrelay wordt gebruikt).',
            )}
          </p>
        )}
      </div>

      {/* 6. Активні блокування спроб поштового входу (ADR-001 §2.2 п.5) */}
      <div className='admin-key-add'>
        <h3>
          <Unlock aria-hidden='true' />
          {tr(lang, 'Активні блокування спроб поштового коду', 'Actieve blokkades van e-mailcodepogingen')} ({status.actieveBlokkades.length})
        </h3>
        {status.actieveBlokkades.length > 0 ? (
          <div className='admin-cards'>
            {status.actieveBlokkades.map((b) => (
              <article key={`${b.user_id}:${b.ip_hash}`}>
                <Lock aria-hidden='true' />
                <div>
                  <strong>
                    {tr(lang, 'Користувач', 'Gebruiker')}: <code>{b.user_id}</code>
                  </strong>
                  <span>
                    IP-хеш: <code>{b.ip_hash.slice(0, 16)}…</code> ·{' '}
                    {tr(lang, 'Рівень ескалації', 'Escalatieniveau')}: {b.escalatie_niveau} ·{' '}
                    {b.handmatig_vereist
                      ? tr(lang, 'потребує ручного розблокування власником', 'vereist handmatige vrijgave door eigenaar')
                      : `${tr(lang, 'до', 'tot')} ${datumTijd(b.geblokkeerd_tot, lang)}`}
                  </span>
                </div>
                <div className='admin-inline-actions'>
                  <button
                    type='button'
                    disabled={bezig}
                    onClick={() => void ontgrendelBlokkade(b.user_id, b.ip_hash)}
                  >
                    <Unlock aria-hidden='true' />
                    {tr(lang, 'Розблокувати (2FA)', 'Ontgrendelen (2FA)')}
                  </button>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <p className='admin-honest-state'>
            {tr(lang, 'Активних блокувань поштового входу немає.', 'Er zijn geen actieve blokkades voor e-mailaanmelding.')}
          </p>
        )}
      </div>
    </section>
  );
}
