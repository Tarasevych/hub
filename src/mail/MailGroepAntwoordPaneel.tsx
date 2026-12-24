// Гнучкий композитор групової/персональної відповіді з урахуванням лімітів провайдерів, без підмін та зі згортанням (MAILGROEP-001).
// Flexibele groeps- en 1-op-1-antwoorder met aanbiederlimieten, zonder stille afzenderwissel en samenvouwkaart.
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Eye, RefreshCw, Send, ShieldAlert, Users, X } from 'lucide-react';
import Merk from '../merk/Merk';
import { api } from '../platform/client';
import { focusbaar, focusTerug, houdTab } from '../platform/toegankelijk';
import {
  OPEN_CC_VEILIGE_GRENS,
  type GroepOntvangerDoel,
  type GroepsverzendingVluchtplan,
  type MailKanaalPaspoort,
  type MailVerzendingModus,
} from '../../shared/mail-aanbieder-grenzen';
import {
  vulPersoonlijkSjabloonIn,
  type MailGroepsverzendingKaart,
  type MailOndubbeldBericht,
} from '../../shared/mail-groepering';
import type { MailGroepOverzichtRij } from './MailGroepenBoom';

type Taal = 'uk' | 'nl';

type Props = {
  taal: Taal;
  open: boolean;
  groep: MailGroepOverzichtRij | null;
  alleGroepen: readonly MailGroepOverzichtRij[];
  kanalen: readonly MailKanaalPaspoort[];
  bronBerichten: readonly MailOndubbeldBericht[];
  lidmaatschapPerGroep?: ReadonlyMap<string, readonly string[]>;
  opSluiten: () => void;
  opVerzonden: (kaart: MailGroepsverzendingKaart) => void;
  opHerverbindKanaal?: (kanaalSleutel: string) => void;
};

const VARIABELEN = [
  { token: "{{ім'я}}", uk: "Ім'я", nl: 'Naam' },
  { token: '{{ел_пошта}}', uk: 'Пошта', nl: 'E-mail' },
  { token: '{{компанія}}', uk: 'Компанія', nl: 'Bedrijf' },
  { token: '{{тема}}', uk: 'Тема', nl: 'Onderwerp' },
  { token: '{{останній_лист}}', uk: 'Цитата останнього листа', nl: 'Laatste bericht' },
];

function trekAdresEnNaam(van: string): { email: string; naam: string } {
  const m = /<([^<>@\s]+@[^<>@\s]+)>/.exec(van) || /^([^<>\s@]+@[^<>\s@]+)$/.exec(van.trim());
  const email = (m ? m[1] : '').trim().toLowerCase();
  const naam = van.includes('<') ? van.slice(0, van.indexOf('<')).replace(/^"|"$/g, '').trim() : '';
  return { email, naam };
}

export default function MailGroepAntwoordPaneel({
  taal,
  open,
  groep,
  alleGroepen,
  kanalen,
  bronBerichten,
  lidmaatschapPerGroep,
  opSluiten,
  opVerzonden,
  opHerverbindKanaal,
}: Props) {
  const nl = taal === 'nl';
  const t = (uk: string, n: string) => (nl ? n : uk);

  const [doelGroepId, setDoelGroepId] = useState('');
  const [modus, setModus] = useState<MailVerzendingModus>('verborgen_bcc');
  const [onderwerp, setOnderwerp] = useState('');
  const [tekst, setTekst] = useState('');
  const [uitgeslotenEmails, setUitgeslotenEmails] = useState<string[]>([]);
  const [extraAdressenTekst, setExtraAdressenTekst] = useState('');
  const [vasteAfzenderKanaal, setVasteAfzenderKanaal] = useState('');
  const [vluchtplan, setVluchtplan] = useState<GroepsverzendingVluchtplan | null>(null);
  const [ontvangersAantal, setOntvangersAantal] = useState(0);
  const [planBezig, setPlanBezig] = useState(false);
  const [verzendBezig, setVerzendBezig] = useState(false);
  const [fout, setFout] = useState('');

  const dialoogRef = useRef<HTMLDivElement | null>(null);
  const openerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open || !groep) return;
    openerRef.current = document.activeElement as HTMLElement | null;
    setDoelGroepId(groep.id);
    setModus(groep.standaardAntwoordModus || 'verborgen_bcc');
    setOnderwerp(`${t('Відповідь групі', 'Antwoord aan groep')}: ${groep.naam}`);
    setTekst('');
    setUitgeslotenEmails([]);
    setExtraAdressenTekst('');
    setVasteAfzenderKanaal(groep.standaardKanaalSleutel || '');
    setFout('');
    const id = requestAnimationFrame(() => focusbaar(dialoogRef.current)[0]?.focus());
    return () => {
      cancelAnimationFrame(id);
      focusTerug(openerRef.current);
    };
  }, [open, groep]);

  const subgroepen = useMemo(() => {
    if (!groep) return [];
    const kindIds = new Set<string>([groep.id]);
    let gegroeid = true;
    while (gegroeid) {
      gegroeid = false;
      for (const g of alleGroepen) {
        if (g.ouderGroepId && kindIds.has(g.ouderGroepId) && !kindIds.has(g.id)) {
          kindIds.add(g.id);
          gegroeid = true;
        }
      }
    }
    return alleGroepen.filter((g) => kindIds.has(g.id));
  }, [groep, alleGroepen]);

  const eigenAdressen = useMemo(
    () => new Set(kanalen.map((k) => k.email.toLowerCase()).filter(Boolean)),
    [kanalen],
  );

  const groepKandidaten = useMemo(() => {
    const idSet = lidmaatschapPerGroep?.get(doelGroepId) ? new Set(lidmaatschapPerGroep.get(doelGroepId)) : null;
    const gezien = new Map<string, GroepOntvangerDoel>();
    for (const b of bronBerichten) {
      if (b.uitgaand || b.verzendingId) continue;
      if (idSet && !idSet.has(b.id)) continue;
      const { email, naam } = trekAdresEnNaam(b.van);
      if (!email || eigenAdressen.has(email) || gezien.has(email)) continue;
      gezien.set(email, {
        email,
        naam,
        bedrijf: email.split('@')[1] || '',
        bronKanaalSleutel: b.accountSleutel,
        bronBerichtId: b.id,
        laatsteBerichtCitaat: String(b.uittreksel || '').slice(0, 240),
        categorie: b.categorie || '',
      });
    }
    return [...gezien.values()];
  }, [bronBerichten, doelGroepId, lidmaatschapPerGroep, eigenAdressen]);

  const extraOntvangers = useMemo<GroepOntvangerDoel[]>(() => {
    const verbondenStandaard = kanalen.find((k) => k.status === 'verbonden')?.sleutel || '';
    const gekozens = vasteAfzenderKanaal || verbondenStandaard;
    const uit: GroepOntvangerDoel[] = [];
    for (const deel of extraAdressenTekst.split(/[,\n;]+/)) {
      const email = deel.trim().toLowerCase();
      if (!email || !email.includes('@')) continue;
      uit.push({ email, bronKanaalSleutel: gekozens });
    }
    return uit;
  }, [extraAdressenTekst, kanalen, vasteAfzenderKanaal]);

  const gecombineerdeHandmatigeOntvangers = useMemo(() => {
    if (!extraOntvangers.length) return undefined;
    const excl = new Set(uitgeslotenEmails);
    const map = new Map<string, GroepOntvangerDoel>();
    for (const k of groepKandidaten) {
      if (!excl.has(k.email)) map.set(k.email, k);
    }
    for (const e of extraOntvangers) {
      if (!excl.has(e.email) && !map.has(e.email)) map.set(e.email, e);
    }
    return [...map.values()];
  }, [groepKandidaten, extraOntvangers, uitgeslotenEmails]);

  useEffect(() => {
    if (!open || !doelGroepId) return;
    let actief = true;
    const timer = window.setTimeout(async () => {
      setPlanBezig(true);
      try {
        const resp = await api.post('/api/owner/mail/groepen/vluchtplan', {
          groepId: doelGroepId,
          modus,
          uitgeslotenEmails,
          vasteAfzenderKanaalSleutel: vasteAfzenderKanaal,
          ...(gecombineerdeHandmatigeOntvangers ? { ontvangers: gecombineerdeHandmatigeOntvangers } : {}),
        });
        if (!actief) return;
        const d = (resp.data || {}) as { ontvangersAantal?: number; vluchtplan?: GroepsverzendingVluchtplan };
        setOntvangersAantal(Number(d.ontvangersAantal || 0));
        setVluchtplan(d.vluchtplan || null);
      } catch {
        if (actief) setVluchtplan(null);
      } finally {
        if (actief) setPlanBezig(false);
      }
    }, 180);
    return () => {
      actief = false;
      window.clearTimeout(timer);
    };
  }, [open, doelGroepId, modus, uitgeslotenEmails, vasteAfzenderKanaal, gecombineerdeHandmatigeOntvangers]);

  if (!open || !groep || typeof document === 'undefined') return null;

  const actieveAantal = Math.max(
    ontvangersAantal,
    groepKandidaten.filter((k) => !uitgeslotenEmails.includes(k.email)).length + extraOntvangers.length,
  );
  const openCcGeblokkeerd = actieveAantal > OPEN_CC_VEILIGE_GRENS;
  const voorbeeldOntvanger =
    groepKandidaten.find((k) => !uitgeslotenEmails.includes(k.email)) ||
    extraOntvangers[0] || {
      email: 'dealer@voorbeeld.nl',
      naam: 'Олена Коваль',
      bedrijf: 'AutoDealer BV',
      laatsteBerichtCitaat: 'Прошу надіслати оновлений прайс.',
    };
  const persoonlijkVoorbeeld = vulPersoonlijkSjabloonIn({
    onderwerpSjabloon: onderwerp || groep.naam,
    tekstSjabloon: tekst || t('Добрий день, {{ім\'я}}!', 'Goedendag, {{naam}}!'),
    context: {
      email: voorbeeldOntvanger.email,
      naam: voorbeeldOntvanger.naam,
      bedrijf: voorbeeldOntvanger.bedrijf,
      laatsteBerichtCitaat: voorbeeldOntvanger.laatsteBerichtCitaat,
      onderwerp: onderwerp || groep.naam,
    },
  });

  const verstuur = async () => {
    if (verzendBezig) return;
    if (!onderwerp.trim() || !tekst.trim()) {
      setFout(t('Заповніть тему та текст відповіді.', 'Vul zowel een onderwerp als berichttekst in.'));
      return;
    }
    if (modus === 'open_cc' && openCcGeblokkeerd) {
      setFout(t(
        `Режим «Відкрито (Cc)» заблоковано понад ${OPEN_CC_VEILIGE_GRENS} адрес для захисту конфіденційності.`,
        `Open Cc is boven ${OPEN_CC_VEILIGE_GRENS} ontvangers geblokkeerd ter bescherming van privacy.`,
      ));
      return;
    }
    setVerzendBezig(true);
    setFout('');
    try {
      const resp = await api.post('/api/owner/mail/groepen/verzenden', {
        groepId: doelGroepId,
        modus,
        onderwerp: onderwerp.trim(),
        tekst: tekst.trim(),
        uitgeslotenEmails,
        vasteAfzenderKanaalSleutel: vasteAfzenderKanaal,
        directUitvoeren: true,
        ...(gecombineerdeHandmatigeOntvangers ? { ontvangers: gecombineerdeHandmatigeOntvangers } : {}),
      });
      const d = (resp.data || {}) as { ok?: boolean; fout?: readonly [string, string]; verzending?: MailGroepsverzendingKaart };
      if (!d.ok || !d.verzending) {
        setFout(d.fout ? d.fout[nl ? 1 : 0] : t('Не вдалося запустити групове відправлення.', 'Groepsverzending starten is mislukt.'));
        return;
      }
      opVerzonden(d.verzending);
    } catch (err: unknown) {
      const respData = (err as { response?: { data?: { fout?: readonly [string, string] } } })?.response?.data;
      setFout(respData?.fout ? respData.fout[nl ? 1 : 0] : t('Помилка під час запуску розсилки.', 'Fout bij starten van verzending.'));
    } finally {
      setVerzendBezig(false);
    }
  };

  return createPortal(
    <div
      className="mail-groep-venster-scherm"
      onClick={(e) => {
        if (e.target === e.currentTarget) opSluiten();
      }}
    >
      <div
        ref={dialoogRef}
        className="mail-groep-venster is-breed"
        role="dialog"
        aria-modal="true"
        aria-label={t('Відповідь групі', 'Groep beantwoorden')}
        tabIndex={-1}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            opSluiten();
            return;
          }
          houdTab(e, focusbaar(dialoogRef.current), { houder: dialoogRef.current });
        }}
      >
        <header className="mail-groep-venster-kop">
          <div>
            <h3>{t('Відповідь групі', 'Groep beantwoorden')}: {groep.naam}</h3>
            <small>{t('Розумне розсилання за реальними лімітами кожного провайдера — без мовчазних підмін скриньки.', 'Slimme verzending volgens aanbiederlimieten — zonder stille afzenderwissel.')}</small>
          </div>
          <button type="button" className="mail-groep-sluit" aria-label={t('Закрити', 'Sluiten')} onClick={opSluiten}>
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        <div className="mail-groep-venster-inhoud">
          <div className="mail-groep-veld-grid">
            {subgroepen.length > 1 && (
              <label className="mail-groep-veld">
                <span>{t('Цільова група / підгрупа', 'Doelgroep / subgroep')}</span>
                <select value={doelGroepId} onChange={(e) => setDoelGroepId(e.target.value)}>
                  {subgroepen.map((g) => (
                    <option key={g.id} value={g.id}>{g.naam} ({g.totaalAantal})</option>
                  ))}
                </select>
              </label>
            )}

            <label className="mail-groep-veld">
              <span>{t('Скринька-відправник (без автоматичної підміни)', 'Afzenderpostbus (geen automatische wissel)')}</span>
              <select value={vasteAfzenderKanaal} onChange={(e) => setVasteAfzenderKanaal(e.target.value)}>
                <option value="">{t('Зі скриньки кожного листування (оригінальні канали)', 'Per oorspronkelijk kanaal van het bericht')}</option>
                {kanalen.filter((k) => k.status === 'verbonden').map((k) => (
                  <option key={k.sleutel} value={k.sleutel}>{k.email} ({k.dienstNaam})</option>
                ))}
              </select>
            </label>
          </div>

          <div className="mail-groep-veld">
            <span>{t('Режим відповіді', 'Antwoordmodus')}</span>
            <div className="mail-modus-keuze" role="radiogroup" aria-label={t('Режим групової відповіді', 'Modus voor groepsantwoord')}>
              <button
                type="button"
                role="radio"
                aria-checked={modus === 'verborgen_bcc'}
                className={modus === 'verborgen_bcc' ? 'mail-modus-knop active' : 'mail-modus-knop'}
                onClick={() => setModus('verborgen_bcc')}
              >
                <strong>{t('Прихована (Bcc)', 'Verborgen (Bcc)')}</strong>
                <small>{t('Отримувачі не бачать одне одного', 'Ontvangers zien elkaars adres niet')}</small>
              </button>

              <button
                type="button"
                role="radio"
                aria-checked={modus === 'persoonlijk_1op1'}
                className={modus === 'persoonlijk_1op1' ? 'mail-modus-knop active' : 'mail-modus-knop'}
                onClick={() => setModus('persoonlijk_1op1')}
              >
                <strong>{t('Персонально 1-на-1', 'Persoonlijk 1-op-1')}</strong>
                <small>{t('Окремий індивідуальний лист кожному', 'Apart gepersonaliseerd bericht per persoon')}</small>
              </button>

              <button
                type="button"
                role="radio"
                aria-checked={modus === 'open_cc'}
                disabled={openCcGeblokkeerd}
                className={modus === 'open_cc' ? 'mail-modus-knop active' : 'mail-modus-knop'}
                onClick={() => setModus('open_cc')}
              >
                <strong>{t('Відкрито (Cc)', 'Open (Cc)')}</strong>
                <small>
                  {openCcGeblokkeerd
                    ? t(`Заблоковано > ${OPEN_CC_VEILIGE_GRENS} адрес`, `Geblokkeerd > ${OPEN_CC_VEILIGE_GRENS} adressen`)
                    : t(`Усі бачать усіх (до ${OPEN_CC_VEILIGE_GRENS})`, `Iedereen ziet iedereen (max ${OPEN_CC_VEILIGE_GRENS})`)}
                </small>
              </button>
            </div>
          </div>

          <label className="mail-groep-veld">
            <span>{t('Тема', 'Onderwerp')}</span>
            <input type="text" value={onderwerp} maxLength={500} onChange={(e) => setOnderwerp(e.target.value)} />
          </label>

          <div className="mail-groep-veld">
            <span>{t('Текст повідомлення', 'Berichttekst')}</span>
            {modus === 'persoonlijk_1op1' && (
              <div className="mail-sjabloon-chips">
                {VARIABELEN.map((v) => (
                  <button
                    key={v.token}
                    type="button"
                    className="mail-groep-actie"
                    onClick={() => setTekst((prev) => `${prev}${prev && !prev.endsWith(' ') ? ' ' : ''}${v.token}`)}
                  >
                    {v.token} · {nl ? v.nl : v.uk}
                  </button>
                ))}
              </div>
            )}
            <textarea
              rows={5}
              value={tekst}
              placeholder={
                modus === 'persoonlijk_1op1'
                  ? t("Добрий день, {{ім'я}}! Пишемо щодо {{тема}}…", 'Beste {{naam}}, dit betreft {{onderwerp}}…')
                  : t('Напишіть відповідь для групи…', 'Schrijf een antwoord voor de groep…')
              }
              onChange={(e) => setTekst(e.target.value)}
            />
          </div>

          {modus === 'persoonlijk_1op1' && (
            <div className="mail-vluchtplan-kader">
              <strong><Eye size={14} aria-hidden="true" /> {t(`Попередній перегляд для ${voorbeeldOntvanger.email}`, `Voorbeeld voor ${voorbeeldOntvanger.email}`)}</strong>
              <div><strong>{persoonlijkVoorbeeld.onderwerp}</strong></div>
              <pre className="mail-persoonlijk-voorbeeld">{persoonlijkVoorbeeld.plainText}</pre>
            </div>
          )}

          {groepKandidaten.length > 0 && (
            <div className="mail-groep-veld">
              <span>{t(`Учасники з групи (${groepKandidaten.length - uitgeslotenEmails.length} увімкнено з ${groepKandidaten.length})`, `Groepsontvangers (${groepKandidaten.length - uitgeslotenEmails.length} actief van ${groepKandidaten.length})`)}</span>
              <div className="mail-ontvangers-vinkjes">
                {groepKandidaten.slice(0, 60).map((k) => {
                  const inbegrepen = !uitgeslotenEmails.includes(k.email);
                  return (
                    <label key={k.email} className={inbegrepen ? 'mail-ontvanger-pil active' : 'mail-ontvanger-pil'}>
                      <input
                        type="checkbox"
                        checked={inbegrepen}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setUitgeslotenEmails((prev) => prev.filter((x) => x !== k.email));
                          } else {
                            setUitgeslotenEmails((prev) => [...prev, k.email]);
                          }
                        }}
                      />
                      <span>{k.naam ? `${k.naam} (${k.email})` : k.email}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          <label className="mail-groep-veld">
            <span>{t('Додаткові адреси через кому (необов’язково)', 'Extra ontvangers door komma gescheiden (optioneel)')}</span>
            <input
              type="text"
              value={extraAdressenTekst}
              placeholder="dealer1@example.com, dealer2@example.com"
              onChange={(e) => setExtraAdressenTekst(e.target.value)}
            />
          </label>

          <div className="mail-vluchtplan-kader" aria-live="polite">
            <div className="mail-groepen-kop">
              <strong>
                <Users size={15} aria-hidden="true" /> {t('План відправлення та ліміти провайдерів', 'Verzendplan en aanbiederlimieten')}
              </strong>
              {planBezig && <small>{t('Розрахунок…', 'Berekenen…')}</small>}
            </div>

            {vluchtplan && !vluchtplan.ok && (
              <div className="mail-gv-fout">
                <ShieldAlert size={14} aria-hidden="true" /> {vluchtplan.uitleg[nl ? 1 : 0]}
              </div>
            )}

            {vluchtplan && vluchtplan.ok && (
              <>
                <p className="mail-vluchtplan-samenvatting">{vluchtplan.samenvatting[nl ? 1 : 0]}</p>
                {vluchtplan.kanalRoutes.map((r) => (
                  <div key={r.kanaalSleutel} className="mail-vluchtplan-route">
                    <span className="mail-kanaal-pil">
                      <Merk merk={r.merk} naam={r.dienstNaam} maat={16} vorm="rond" />
                      <strong>{r.email}</strong>
                    </span>
                    <small>{r.uitleg[nl ? 1 : 0]}</small>
                  </div>
                ))}

                {vluchtplan.waarschuwingen.map((w, idx) => (
                  <p key={idx} className="mail-vluchtplan-waarschuwing">
                    <AlertTriangle size={14} aria-hidden="true" /> {w[nl ? 1 : 0]}
                  </p>
                ))}

                {vluchtplan.handmatigeOverloopOpties.length > 0 && (
                  <div className="mail-overloop-opties">
                    <small>{t('За бажанням можете вручну перемкнути всю розсилку на іншу вільну скриньку (автопідміни немає):', 'U kunt de verzending desgewenst handmatig naar een andere vrije postbus verzetten:')}</small>
                    <div className="mail-sjabloon-chips">
                      {vluchtplan.handmatigeOverloopOpties.map((opt) => (
                        <button
                          key={opt.naarKanaalSleutel}
                          type="button"
                          className="mail-groep-actie"
                          onClick={() => setVasteAfzenderKanaal(opt.naarKanaalSleutel)}
                        >
                          <Merk merk={opt.merk} naam={opt.email} maat={14} vorm="rond" />
                          <span>{opt.email} (+{opt.vrijeCapaciteitVandaag})</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}

            {vluchtplan && vluchtplan.overgeslagenOntkoppeld.length > 0 && (
              <div className="mail-vluchtplan-ontkoppeld">
                {vluchtplan.overgeslagenOntkoppeld.map((o) => (
                  <div key={o.kanaalSleutel} className="mail-lezer-ontkoppeld-strook">
                    <span className="mail-kanaal-pil mail-kanaal-pil-ontkoppeld">
                      <Merk merk={o.merk} naam={o.dienstNaam} maat={16} vorm="rond" />
                      <span>{o.uitleg[nl ? 1 : 0]}</span>
                    </span>
                    {opHerverbindKanaal && (
                      <button
                        type="button"
                        className="mail-groep-actie"
                        onClick={() => opHerverbindKanaal(o.kanaalSleutel)}
                      >
                        <RefreshCw size={13} aria-hidden="true" />
                        <span>{t('Перепідключити', 'Opnieuw koppelen')}</span>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {fout && <p className="mail-gv-fout" role="alert">{fout}</p>}
        </div>

        <footer className="mail-groep-venster-voet">
          <small>{t(`Обрано: ${actieveAantal} адрес`, `Geselecteerd: ${actieveAantal} adressen`)}</small>
          <div className="mail-groepen-kop-acties">
            <button type="button" className="mail-groep-actie" disabled={verzendBezig} onClick={opSluiten}>
              {t('Скасувати', 'Annuleren')}
            </button>
            <button
              type="button"
              className="mail-groep-actie-primair"
              disabled={verzendBezig || (vluchtplan !== null && !vluchtplan.ok)}
              onClick={() => void verstuur()}
            >
              <Send size={14} aria-hidden="true" />
              <span>{verzendBezig ? t('Запуск черги…', 'Wachtrij starten…') : t('Надіслати групі', 'Verzenden naar groep')}</span>
            </button>
          </div>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
