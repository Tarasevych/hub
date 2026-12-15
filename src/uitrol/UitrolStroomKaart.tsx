// Компактна картка розумного потоку розгортання для «Огляду», очікуваних схвалень та деталей запуску.
// Compacte kaart voor de slimme uitrolstroom in Overzicht, wachtende goedkeuringen en run-details.
import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronUp, ClipboardCheck, FileCheck2, RefreshCw, ShieldAlert, ShieldCheck } from 'lucide-react';
import { api } from '../platform/client';
import { foutCode } from '../platform/webauthn';
import { VERSIE_RE, type StroomOverzicht, type StroomRisico } from '../../shared/uitrol-stroom';
import { foutTekst } from './fouten';
import { tr, type Lang } from './types';
import './stroom.css';

type Props = {
  lang: Lang;
  context: Record<string, unknown>;
  versie?: string;
  compact?: boolean;
  lopend?: boolean;
  syncTick?: number;
  refreshSleutel?: unknown;
  naarStroom?: (versie: string) => void;
};

export const risicoTekst = (lang: Lang, r: StroomRisico): string => {
  if (r === 'laag') return tr(lang, 'Низький ризик', 'Laag risico');
  if (r === 'verhoogd') return tr(lang, 'Підвищений ризик', 'Verhoogd risico');
  if (r === 'kritiek') return tr(lang, 'Критичний ризик', 'Kritiek risico');
  return tr(lang, 'Стандартний ризик', 'Normaal risico');
};

export default function UitrolStroomKaart({ lang, context, versie, compact = false, lopend = false, syncTick, refreshSleutel, naarStroom }: Props) {
  const [stand, setStand] = useState<StroomOverzicht | null>(null);
  const [laden, setLaden] = useState(false);
  const [fout, setFout] = useState('');
  const [gebruikerOpen, setGebruikerOpen] = useState<boolean | null>(null);
  const reqSeq = useRef(0);
  const laatsteHaalRef = useRef(0);
  const gecoordineerd = typeof syncTick === 'number';

  const geldigeVersie = versie && VERSIE_RE.test(versie) ? versie : '';

  const haalStand = useCallback(async () => {
    const seq = ++reqSeq.current;
    laatsteHaalRef.current = Date.now();
    setLaden(true);
    setFout('');
    try {
      const r = await api.post('/api/owner/uitrol/stroom/stand', {
        ...context,
        ...(geldigeVersie ? { versie: geldigeVersie } : {}),
      });
      if (seq === reqSeq.current) setStand(r.data as StroomOverzicht);
    } catch (e) {
      if (seq === reqSeq.current) setFout(foutTekst(lang, foutCode(e)));
    } finally {
      if (seq === reqSeq.current) setLaden(false);
    }
  }, [context, geldigeVersie, lang]);

  useEffect(() => {
    void haalStand();
  }, [haalStand, refreshSleutel]);

  const vorigSyncTick = useRef(syncTick);
  useEffect(() => {
    if (!gecoordineerd) return;
    if (vorigSyncTick.current === syncTick) return;
    vorigSyncTick.current = syncTick;
    if (document.hidden) return;
    const minIntervalMs = lopend ? 12_000 : 45_000;
    if (Date.now() - laatsteHaalRef.current < minIntervalMs) return;
    void haalStand();
  }, [gecoordineerd, syncTick, lopend, haalStand]);

  useEffect(() => {
    if (!lopend || gecoordineerd) return undefined;
    const bijZichtbaar = () => {
      if (document.visibilityState === 'visible') void haalStand();
    };
    document.addEventListener('visibilitychange', bijZichtbaar);
    const t = window.setInterval(() => {
      if (document.visibilityState === 'visible') void haalStand();
    }, 15_000);
    return () => {
      document.removeEventListener('visibilitychange', bijZichtbaar);
      window.clearInterval(t);
    };
  }, [lopend, gecoordineerd, haalStand]);

  const g = stand?.gereedheid;
  const controlelijst = Array.isArray(stand?.controlelijst) ? stand.controlelijst : [];
  const notitiesLijst = Array.isArray(stand?.notities) ? stand.notities : [];
  const bewijzenLijst = Array.isArray(stand?.bewijzen) ? stand.bewijzen : [];
  const ketenOk = Boolean(stand?.ketenIntegriteit?.ok ?? true);
  const risico = stand?.duiding?.risico ?? 'normaal';
  const risicoScore = stand?.duiding?.score ?? 0;
  const openHandmatig = controlelijst.filter((c) => c.handmatigBevestigen && c.status === 'open');
  const heeftLopendeVoorstel = Boolean(
    stand?.voorstel && (stand.voorstel.status === 'wacht-op-goedkeuring' || stand.voorstel.status === 'goedgekeurd'),
  );
  const runActiefOfFout = Boolean(
    stand?.run && (stand.run.staat === 'bezig' || stand.run.staat === 'mislukt' || stand.run.staat === 'geweigerd'),
  );
  const actiefVoorstelBlokkade = Boolean(g && g.geblokkeerd && (lopend || heeftLopendeVoorstel));
  const hoogRisico = Boolean(risico === 'verhoogd' || risico === 'kritiek');
  const kritiekOfActief = Boolean(
    stand &&
      g &&
      (lopend ||
        runActiefOfFout ||
        actiefVoorstelBlokkade ||
        !ketenOk ||
        g.mislukt > 0 ||
        hoogRisico),
  );
  const vorigAlarmRef = useRef('');
  useEffect(() => {
    const sleutel = kritiekOfActief
      ? `${risico}:${ketenOk}:${g?.mislukt ?? 0}:${runActiefOfFout}:${actiefVoorstelBlokkade}`
      : '';
    if (kritiekOfActief && sleutel !== vorigAlarmRef.current) {
      setGebruikerOpen(null);
    }
    vorigAlarmRef.current = sleutel;
  }, [kritiekOfActief, risico, ketenOk, g?.mislukt, runActiefOfFout, actiefVoorstelBlokkade]);

  if (!stand && !fout) {
    return (
      <div className='ut-stroom-compact' role='status'>
        <span className='ut-stroom-tegel-label'><RefreshCw size={14} className='ut-draai' aria-hidden='true' /> {tr(lang, 'Завантажуємо контрольний потік і докази…', 'Uitrolstroom en bewijs laden…')}</span>
      </div>
    );
  }

  if (fout && !stand) {
    return (
      <div className='ut-stroom-compact' data-ut-stroom-kaart='fout'>
        <div className='ut-stroom-compact-kop'>
          <strong>{tr(lang, 'Потік розгортання', 'Uitrolstroom')}</strong>
          <button type='button' className='ut-knop' onClick={() => void haalStand()}>{tr(lang, 'Повторити', 'Opnieuw')}</button>
        </div>
        <small>{fout}</small>
      </div>
    );
  }

  if (!stand || !g) return null;
  const eigenNotities = notitiesLijst.filter((n) => n.soort === 'eigenaar');
  const isOpen = kritiekOfActief ? gebruikerOpen !== false : Boolean(gebruikerOpen);

  if (compact) {
    return (
      <div className='ut-stroom-compact' data-ut-stroom-compact={stand.versie}>
        <div className='ut-stroom-compact-kop'>
          <div className='ut-stroom-punt-labels'>
            <span className='ut-stroom-risico' data-risico={risico}>
              {risico === 'kritiek' ? <ShieldAlert size={14} aria-hidden='true' /> : <ShieldCheck size={14} aria-hidden='true' />}
              {risicoTekst(lang, risico)} ({risicoScore}/100)
            </span>
            <span className='ut-stroom-status-pil' data-status={ketenOk ? 'geslaagd' : 'mislukt'}>
              {ketenOk ? <FileCheck2 size={13} aria-hidden='true' /> : <ShieldAlert size={13} aria-hidden='true' />}
              {bewijzenLijst.length} {tr(lang, 'доказів', 'bewijzen')} · {ketenOk ? tr(lang, 'ланцюг цілий', 'keten heel') : tr(lang, 'порушення хешів', 'ketenfout')}
            </span>
          </div>
          {naarStroom && (
            <button type='button' className='ut-knop' onClick={() => naarStroom(stand.versie)}>
              <ClipboardCheck size={15} aria-hidden='true' />
              {tr(lang, 'Відкрити потік', 'Stroom openen')}
            </button>
          )}
        </div>
        <div className='ut-stroom-voortgang' data-ok={!g.geblokkeerd && g.voortgangPct === 100} data-fout={g.mislukt > 0}>
          <span style={{ width: `${g.voortgangPct}%` }} />
        </div>
        <div className='ut-stroom-compact-stats'>
          <span>{tr(lang, `Контрольний список: ${g.afgerond}/${g.totaal} (${g.voortgangPct}%)`, `Controlelijst: ${g.afgerond}/${g.totaal} (${g.voortgangPct}%)`)}</span>
          {g.openVerplicht > 0 && <strong><AlertTriangle size={13} aria-hidden='true' /> {tr(lang, `Обов’язкових відкрито: ${g.openVerplicht}`, `Open verplicht: ${g.openVerplicht}`)}</strong>}
          {eigenNotities.length > 0 && <span>{tr(lang, `Нотаток власника: ${eigenNotities.length}`, `Eigen notities: ${eigenNotities.length}`)}</span>}
        </div>
      </div>
    );
  }

  if (!isOpen) {
    return (
      <section className='ut-kaart ut-stroom-kaart-compact' data-ut-stroom-kaart={stand.versie} data-ingeklapt='true' aria-labelledby='ut-stroom-kaart-titel'>
        <div className='ut-stroom-compact-kop'>
          <h2 id='ut-stroom-kaart-titel' className='ut-stroom-compact-kop-titel'>
            <button
              type='button'
              className='ut-stroom-compact-schakelaar'
              aria-expanded={false}
              title={tr(lang, 'Розгорнути контрольний потік розгортання', 'Uitrolstroom en controlelijst uitklappen')}
              aria-label={tr(lang, 'Розгорнути контрольний потік розгортання', 'Uitrolstroom en controlelijst uitklappen')}
              onClick={() => setGebruikerOpen(true)}
            >
              <ClipboardCheck aria-hidden='true' className='ut-stroom-compact-icoon' />
              <span className='ut-stroom-compact-titel'>{tr(lang, 'Розумний потік розгортання', 'Slimme uitrolstroom')}</span>
              <span className='ut-stroom-risico' data-risico={risico}>
                {risicoTekst(lang, risico)} ({risicoScore}/100)
              </span>
              <span className='ut-stroom-compact-meta'>
                {g.afgerond}/{g.totaal} · {ketenOk ? tr(lang, 'ланцюг цілий', 'keten heel') : tr(lang, 'порушення', 'afwijking')}
              </span>
              <span className='ut-chevron-los' aria-hidden='true'>
                <ChevronDown />
              </span>
            </button>
          </h2>
          <div className='ut-stroom-compact-knoppen' data-slim-rij>
            <button
              type='button'
              className='ut-icoon-knop'
              disabled={laden}
              title={tr(lang, 'Оновити контрольний потік і докази', 'Uitrolstroom en bewijs vernieuwen')}
              aria-label={tr(lang, 'Оновити контрольний потік і докази', 'Uitrolstroom en bewijs vernieuwen')}
              onClick={() => void haalStand()}
            >
              <RefreshCw className={laden ? 'ut-draai' : undefined} aria-hidden='true' />
            </button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className='ut-kaart' data-ut-stroom-kaart={stand.versie} aria-labelledby='ut-stroom-kaart-titel'>
      <header className='ut-kaart-kop'>
        <div>
          <h2 id='ut-stroom-kaart-titel'><ClipboardCheck aria-hidden='true' /> {tr(lang, 'Розумний потік розгортання', 'Slimme uitrolstroom')}</h2>
          <p className='ut-sub'>
            {tr(lang, 'Аналіз ризиків, контекстний контрольний список і криптографічні докази готовності.', 'Risicoduiding, contextafhankelijke controlelijst en cryptografisch bewijs.')}
          </p>
        </div>
        <div className='ut-stroom-kop-acties' data-slim-rij>
          <button
            type='button'
            className='ut-icoon-knop'
            disabled={laden}
            title={tr(lang, 'Оновити контрольний потік і докази', 'Uitrolstroom en bewijs vernieuwen')}
            aria-label={tr(lang, 'Оновити контрольний потік і докази', 'Uitrolstroom en bewijs vernieuwen')}
            onClick={() => void haalStand()}
          >
            <RefreshCw className={laden ? 'ut-draai' : undefined} aria-hidden='true' />
          </button>
          {naarStroom && (
            <button type='button' className='ut-knop ut-knop-primair' onClick={() => naarStroom(stand.versie)}>
              <ClipboardCheck size={15} aria-hidden='true' />
              {tr(lang, 'Керувати потоком і доказами', 'Stroom en bewijs beheren')}
            </button>
          )}
          <button
            type='button'
            className='ut-chevron-knop'
            aria-expanded={true}
            title={tr(lang, 'Згорнути контрольний потік', 'Uitrolstroom inklappen')}
            aria-label={tr(lang, 'Згорнути контрольний потік', 'Uitrolstroom inklappen')}
            onClick={() => setGebruikerOpen(false)}
          >
            <ChevronUp aria-hidden='true' />
          </button>
        </div>
      </header>

      <div className='ut-stroom-overzicht-balk'>
        <div className='ut-stroom-tegel'>
          <span className='ut-stroom-tegel-label'>{tr(lang, 'Оцінка ризику', 'Risicobeoordeling')}</span>
          <div className='ut-stroom-tegel-waarde'>
            <span className='ut-stroom-risico' data-risico={risico}>{risicoTekst(lang, risico)}</span>
            <span>{risicoScore}/100</span>
          </div>
        </div>
        <div className='ut-stroom-tegel'>
          <span className='ut-stroom-tegel-label'>{tr(lang, 'Контрольний список', 'Controlelijst')}</span>
          <div className='ut-stroom-tegel-waarde'>
            <span>{g.afgerond}/{g.totaal} ({g.voortgangPct}%)</span>
            {g.openVerplicht > 0 && <small>{tr(lang, `обов’язкових: ${g.openVerplicht}`, `verplicht: ${g.openVerplicht}`)}</small>}
          </div>
        </div>
        <div className='ut-stroom-tegel'>
          <span className='ut-stroom-tegel-label'>{tr(lang, 'Автоматичні докази', 'Automatisch bewijs')}</span>
          <div className='ut-stroom-tegel-waarde'>
            {ketenOk ? <CheckCircle2 size={16} aria-hidden='true' /> : <AlertTriangle size={16} aria-hidden='true' />}
            <span>{bewijzenLijst.length} · {ketenOk ? tr(lang, 'SHA-ланцюг цілий', 'SHA-keten heel') : tr(lang, 'є розбіжності', 'afwijking')}</span>
          </div>
        </div>
      </div>

      <p className='ut-sub'>{lang === 'uk' ? (stand.duiding?.samenvattingUk || '') : (stand.duiding?.samenvattingNl || '')}</p>

      {openHandmatig.length > 0 && (
        <div className='ut-stroom-compact'>
          <strong>{tr(lang, 'Потрібні ручні підтвердження у потоці:', 'Handmatige bevestiging nodig in de stroom:')}</strong>
          <ul className='ut-stroom-lijst'>
            {openHandmatig.slice(0, 3).map((item) => (
              <li key={item.id} className='ut-stroom-punt' data-status={item.status}>
                <div className='ut-stroom-punt-boven'>
                  <div className='ut-stroom-punt-titel'>
                    <strong>{lang === 'uk' ? item.titelUk : item.titelNl}</strong>
                    <small>{lang === 'uk' ? item.toelichtingUk : item.toelichtingNl}</small>
                  </div>
                  {naarStroom && (
                    <button type='button' className='ut-knop' onClick={() => naarStroom(stand.versie)}>
                      {tr(lang, 'Підтвердити в потоці', 'Bevestigen in stroom')}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
