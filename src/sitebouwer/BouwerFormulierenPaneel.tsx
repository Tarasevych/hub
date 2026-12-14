// SITEBOUWER-002 (Етап 2) — конструктор форм Wix Form Schemas v4 (13 типів полів, кроки, CRM-міст, honeypot) та вхідні заявки.
import { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  CheckCircle2,
  ClipboardList,
  Download,
  Eye,
  HelpCircle,
  Inbox,
  Plus,
  Save,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { api } from '../platform/client';
import BouwerHulpPaneel from './BouwerHulpPaneel';
import { klantHrefVoor, meldingHrefVoor } from '../../shared/sitebouwer-hulp-model';
import {
  FORMULIER_VELD_LABELS_V4,
  FORMULIER_VELD_SOORTEN_V4,
  exporteerInzendingenCsv,
  normaliseerCmsSleutel,
  normaliseerVeldSleutel,
  standaardFormulierSchema,
  type ContactMappingVeld,
  type FormulierInzending,
  type FormulierStapV4,
  type FormulierVeldSoortV4,
  type FormulierVeldV4,
  type SiteFormulierSchema,
} from '../../shared/sitebouwer-cms';
import {
  bouwFormulierV2Css,
  evalueerFormulierRegels,
  maakStandaardVoorwaardelijkeRegel,
  renderFormulierV2Html,
  type FormulierRegelActie,
  type FormulierRegelOperator,
  type FormulierVoorwaardelijkeRegel,
} from '../../shared/sitebouwer-blog-en-formulieren-v2';
import { maakId, type BouwerTaal } from '../../shared/sitebouwer-model';

export interface BouwerFormulierenPaneelProps {
  taal: BouwerTaal;
  tabContext: string;
  siteId: string;
  onPlaatsFormulier?: (formulier: SiteFormulierSchema) => void;
  onSluiten?: () => void;
}

type FormTab = 'bouwer' | 'regels' | 'inzendingen' | 'voorvertoning' | 'hulp';

const REGEL_OPERATOR_LABELS: Record<FormulierRegelOperator, { uk: string; nl: string }> = {
  is_gelijk: { uk: 'дорівнює', nl: 'is gelijk aan' },
  is_niet_gelijk: { uk: 'не дорівнює', nl: 'is niet gelijk aan' },
  bevat: { uk: 'містить', nl: 'bevat' },
  is_leeg: { uk: 'порожнє', nl: 'is leeg' },
  is_niet_leeg: { uk: 'не порожнє', nl: 'is niet leeg' },
  groter_dan: { uk: 'більше за', nl: 'groter dan' },
  kleiner_dan: { uk: 'менше за', nl: 'kleiner dan' },
};

const REGEL_ACTIE_LABELS: Record<FormulierRegelActie, { uk: string; nl: string }> = {
  toon: { uk: 'показати поле', nl: 'veld tonen' },
  verberg: { uk: 'сховати поле', nl: 'veld verbergen' },
  spring_naar_stap: { uk: 'перейти до кроку', nl: 'springen naar stap' },
};

export default function BouwerFormulierenPaneel({
  taal,
  tabContext,
  siteId,
  onPlaatsFormulier,
  onSluiten,
}: BouwerFormulierenPaneelProps) {
  const uk = taal === 'uk';
  const [formulieren, setFormulieren] = useState<SiteFormulierSchema[]>([]);
  const [actiefId, setActiefId] = useState<string>('');
  const [concept, setConcept] = useState<SiteFormulierSchema | null>(null);
  const [inzendingen, setInzendingen] = useState<FormulierInzending[]>([]);
  const [inzStatusFilter, setInzStatusFilter] = useState<FormulierInzending['status'] | 'alle'>('alle');
  const [tab, setTab] = useState<FormTab>('bouwer');
  const [fout, setFout] = useState<string | null>(null);
  const [melding, setMelding] = useState<string | null>(null);

  // Додавання нового поля v4 (без обмежень на кількість, з 12-колонковою сіткою)
  const [nieuwLabel, setNieuwLabel] = useState('');
  const [nieuwSoort, setNieuwSoort] = useState<FormulierVeldSoortV4>('TEXT_INPUT');
  const [nieuwMapping, setNieuwMapping] = useState<ContactMappingVeld>('geen');
  const [nieuwOpties, setNieuwOpties] = useState('');
  const [nieuweStapTitel, setNieuweStapTitel] = useState('');
  const [nieuwStapId, setNieuwStapId] = useState('');
  const [nieuwKolomBreedte, setNieuwKolomBreedte] = useState<number>(12);
  const [nieuwMobielVolleBreedte, setNieuwMobielVolleBreedte] = useState<boolean>(true);

  // Умовна логіка ЯКЩО -> ТО
  const [regelBronSleutel, setRegelBronSleutel] = useState('');
  const [regelOperator, setRegelOperator] = useState<FormulierRegelOperator>('is_gelijk');
  const [regelWaarde, setRegelWaarde] = useState('');
  const [regelActie, setRegelActie] = useState<FormulierRegelActie>('toon');
  const [regelDoelVeld, setRegelDoelVeld] = useState('');
  const [regelDoelStap, setRegelDoelStap] = useState('');

  // Безпечний тестовий режим попереднього перегляду (без запису бойових лідів)
  const [voorbeeldWaarden, setVoorbeeldWaarden] = useState<Record<string, string | boolean | string[]>>({});
  const [voorbeeldResultaat, setVoorbeeldResultaat] = useState<{
    ok: boolean;
    bericht: string;
    details: string;
    fouten?: Record<string, string>;
  } | null>(null);
  const [voorbeeldBezig, setVoorbeeldBezig] = useState(false);

  const post = useCallback(
    async <T,>(pad: string, lichaam: Record<string, unknown> = {}): Promise<T> => {
      const res = await api.post(pad, { ...lichaam, service: 'hub', tabContext, siteId });
      return res.data as T;
    },
    [tabContext, siteId],
  );

  const laadFormulieren = useCallback(async () => {
    setFout(null);
    try {
      const res = await post<{ ok: boolean; formulieren: SiteFormulierSchema[] }>('/api/owner/sitebouwer/formulieren/overzicht');
      const lijst = res.formulieren || [];
      setFormulieren(lijst);
      if (lijst.length > 0 && !lijst.some((f) => f.id === actiefId)) {
        setActiefId(lijst[0].id);
        setConcept(lijst[0]);
      } else if (lijst.length === 0) {
        setActiefId('');
        setConcept(null);
      }
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    }
  }, [post, actiefId]);

  const laadInzendingen = useCallback(async () => {
    try {
      const res = await post<{ ok: boolean; inzendingen: FormulierInzending[] }>(
        '/api/owner/sitebouwer/formulieren/inzendingen/overzicht',
        { formulierId: actiefId || undefined, status: inzStatusFilter },
      );
      setInzendingen(res.inzendingen || []);
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    }
  }, [post, actiefId, inzStatusFilter]);

  useEffect(() => {
    void laadFormulieren();
  }, [laadFormulieren]);

  useEffect(() => {
    if (tab === 'inzendingen') void laadInzendingen();
  }, [tab, laadInzendingen]);

  useEffect(() => {
    const gevonden = formulieren.find((f) => f.id === actiefId) ?? null;
    setConcept(gevonden);
  }, [actiefId, formulieren]);

  const maakStandaardFormulier = async () => {
    setFout(null);
    setMelding(null);
    try {
      const basis = standaardFormulierSchema(siteId, taal);
      const bezet = new Set(formulieren.map((f) => f.sleutel));
      let idx = formulieren.length + 1;
      let sleutel = normaliseerCmsSleutel(`${basis.sleutel}_${idx}`, 'contact_v4');
      while (bezet.has(sleutel)) {
        idx += 1;
        sleutel = normaliseerCmsSleutel(`${basis.sleutel}_${idx}`, 'contact_v4');
      }
      const res = await post<{ ok: boolean; formulier: SiteFormulierSchema }>('/api/owner/sitebouwer/formulieren/maken', {
        sleutel,
        titel: basis.titel,
        omschrijving: basis.omschrijving,
        velden: basis.velden,
        stappen: basis.stappen,
        instellingen: basis.instellingen,
        voorwaardelijkeRegels: basis.voorwaardelijkeRegels || [],
        voorbeeldModus: Boolean(basis.voorbeeldModus),
        actief: true,
      });
      await laadFormulieren();
      setActiefId(res.formulier.id);
      setMelding(uk ? 'Нову форму v4 створено.' : 'Nieuw v4-formulier aangemaakt.');
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    }
  };

  const bewaarFormulier = async () => {
    if (!concept) return;
    setFout(null);
    setMelding(null);
    try {
      const res = await post<{ ok: boolean; formulier: SiteFormulierSchema }>('/api/owner/sitebouwer/formulieren/bewaren', {
        formulierId: concept.id,
        verwachteVersie: concept.versie,
        titel: concept.titel,
        omschrijving: concept.omschrijving,
        velden: concept.velden,
        stappen: concept.stappen,
        instellingen: concept.instellingen,
        voorwaardelijkeRegels: concept.voorwaardelijkeRegels || [],
        voorbeeldModus: Boolean(concept.voorbeeldModus),
        actief: concept.actief,
      });
      setFormulieren((prev) => prev.map((f) => (f.id === res.formulier.id ? res.formulier : f)));
      setConcept(res.formulier);
      setMelding(uk ? 'Схему форми збережено.' : 'Formulierschema opgeslagen.');
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    }
  };

  const voegVeldToe = () => {
    if (!concept || !nieuwLabel.trim()) return;
    setFout(null);
    const isKeuze = nieuwSoort === 'DROPDOWN' || nieuwSoort === 'RADIO_GROUP' || nieuwSoort === 'CHECKBOX_GROUP';
    let opties: FormulierVeldV4['opties'];
    if (isKeuze) {
      const ruwe = nieuwOpties.split(',').map((s) => s.trim()).filter(Boolean);
      if (ruwe.length === 0) {
        setFout(uk ? 'Вкажіть варіанти через кому для вибраного типу поля.' : 'Geef minstens één optie op (komma-gescheiden).');
        return;
      }
      const gebruikteWaarden = new Set<string>();
      opties = ruwe.map((s, idx) => {
        const basisW = normaliseerCmsSleutel(s, `opt_${idx + 1}`);
        let w = basisW;
        let t = 2;
        while (gebruikteWaarden.has(w)) {
          w = `${basisW.slice(0, 42)}_${t}`;
          t += 1;
        }
        gebruikteWaarden.add(w);
        return { waarde: w, label: s };
      });
    }
    const basisSleutel = normaliseerVeldSleutel(nieuwLabel, `veld_${concept.velden.length + 1}`);
    const bezet = new Set(concept.velden.map((f) => f.sleutel));
    let sleutel = basisSleutel;
    let teller = 2;
    while (bezet.has(sleutel)) {
      sleutel = `${basisSleutel.slice(0, 42)}_${teller}`;
      teller += 1;
    }
    const nieuwVeld: FormulierVeldV4 = {
      id: maakId('fv'),
      sleutel,
      soort: nieuwSoort,
      label: nieuwLabel.trim(),
      verplicht: false,
      stapId: nieuwStapId || concept.stappen[0]?.id,
      contactMapping: nieuwMapping,
      kolomBreedte: nieuwKolomBreedte,
      mobielVolleBreedte: nieuwMobielVolleBreedte,
      ...(opties ? { opties } : {}),
    };
    setConcept({ ...concept, velden: [...concept.velden, nieuwVeld] });
    setNieuwLabel('');
    setNieuwOpties('');
  };

  const verwijderHuidigFormulier = async () => {
    if (!concept) return;
    setFout(null);
    setMelding(null);
    try {
      await post('/api/owner/sitebouwer/formulieren/verwijderen', { formulierId: concept.id });
      await laadFormulieren();
      setMelding(uk ? 'Форму видалено.' : 'Formulier verwijderd.');
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    }
  };

  const voegStapToe = () => {
    if (!concept || !nieuweStapTitel.trim()) return;
    const stap: FormulierStapV4 = { id: maakId('stap'), titel: nieuweStapTitel.trim() };
    setConcept({ ...concept, stappen: [...concept.stappen, stap] });
    setNieuweStapTitel('');
  };

  const downloadInzendingenCsv = () => {
    if (!concept) return;
    const inhoud = exporteerInzendingenCsv(concept, inzendingen);
    const blob = new Blob([inhoud], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${concept.sleutel}-inzendingen.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  const voegVoorwaardelijkeRegelToe = () => {
    if (!concept) return;
    const bron = regelBronSleutel || concept.velden[0]?.sleutel || '';
    if (!bron) return;
    const standaard = maakStandaardVoorwaardelijkeRegel(
      bron,
      regelDoelVeld || concept.velden[1]?.sleutel || bron,
      regelWaarde,
    );
    const nieuwRegel: FormulierVoorwaardelijkeRegel = {
      ...standaard,
      operator: regelOperator,
      actie: regelActie,
      doelVeldSleutel: regelActie === 'spring_naar_stap' ? undefined : (regelDoelVeld || concept.velden[0]?.sleutel),
      doelStapId: regelActie === 'spring_naar_stap' ? (regelDoelStap || concept.stappen[0]?.id) : undefined,
    };
    setConcept({
      ...concept,
      voorwaardelijkeRegels: [...(concept.voorwaardelijkeRegels || []), nieuwRegel],
    });
    setRegelWaarde('');
  };

  const verwijderVoorwaardelijkeRegel = (regelId: string) => {
    if (!concept) return;
    setConcept({
      ...concept,
      voorwaardelijkeRegels: (concept.voorwaardelijkeRegels || []).filter((r) => r.id !== regelId),
    });
  };

  const evalPreview = concept
    ? evalueerFormulierRegels(
        concept.voorwaardelijkeRegels || [],
        voorbeeldWaarden,
        concept.velden.map((v) => v.sleutel),
      )
    : null;

  const stuurVoorbeeldTest = async () => {
    if (!concept) return;
    setVoorbeeldBezig(true);
    setVoorbeeldResultaat(null);
    try {
      const res = await post<{
        ok: boolean;
        voorbeeldModus: boolean;
        bericht: string;
        verborgenVelden?: string[];
        gesprongenNaarStapId?: string;
        contact?: { naam?: string; email?: string; telefoon?: string };
      }>('/api/owner/sitebouwer/formulieren/voorbeeld-inzending', {
        siteId,
        formulierId: concept.id,
        waarden: voorbeeldWaarden,
        bronPad: '/voorvertoning',
      });
      const detailStukken: string[] = [];
      if (res.verborgenVelden && res.verborgenVelden.length > 0) {
        detailStukken.push(`${uk ? 'Приховані поля' : 'Verborgen velden'}: ${res.verborgenVelden.join(', ')}`);
      }
      if (res.gesprongenNaarStapId) {
        detailStukken.push(`${uk ? 'Перехід до кроку' : 'Sprong naar stap'}: ${res.gesprongenNaarStapId}`);
      }
      if (res.contact && (res.contact.naam || res.contact.email || res.contact.telefoon)) {
        detailStukken.push(
          `${uk ? 'CRM-зведення (без збереження)' : 'CRM-koppeling (niet opgeslagen)'}: ${[res.contact.naam, res.contact.email, res.contact.telefoon].filter(Boolean).join(' · ')}`,
        );
      }
      setVoorbeeldResultaat({
        ok: true,
        bericht: res.bericht,
        details: detailStukken.join(' | ') || (uk ? 'Заявку змодельовано без запису в базу даних або CRM.' : 'Inzending gesimuleerd zonder opslag in database of CRM.'),
      });
    } catch (err: unknown) {
      const msg = (err as { message?: string })?.message || (uk ? 'Помилка перевірки тестової форми.' : 'Fout bij testen van voorbeeldformulier.');
      setVoorbeeldResultaat({
        ok: false,
        bericht: msg,
        details: uk ? 'Перевірте обов’язкові поля, видимі за поточними правилами.' : 'Controleer de verplichte zichtbare velden.',
      });
    } finally {
      setVoorbeeldBezig(false);
    }
  };

  const previewSrcDoc = concept
    ? `<!DOCTYPE html><html lang="${taal}"><head><meta charset="utf-8"><style>body{margin:14px;font-family:system-ui,sans-serif;color:#0f172a;background:#fff}${bouwFormulierV2Css()}</style></head><body>${renderFormulierV2Html(concept, {
        taal,
        waarden: voorbeeldWaarden,
        fouten: voorbeeldResultaat?.fouten,
        staat: voorbeeldBezig ? 'loading' : voorbeeldResultaat ? (voorbeeldResultaat.ok ? 'success' : 'error') : 'default',
        statusBericht: voorbeeldResultaat?.bericht,
        voorbeeldModus: true,
      })}</body></html>`
    : '';

  return (
    <section className='sb-beheer'>
      <header className='sb-beheer-kop'>
        <div>
          <h2><ClipboardList size={20} /> {uk ? 'Форми v4 та вхідні заявки' : 'Formulieren v4 & inzendingen'}</h2>
          <p>
            {uk
              ? 'Конструктор багатоетапних форм із 13 типами полів, прихованим захистом від ботів (honeypot) та автоматичним CRM-мостом.'
              : 'Bouw meerstapsformulieren met 13 veldtypes, honeypot-spambeveiliging en automatische CRM-koppeling.'}
          </p>
        </div>
        <div className='sb-boven-rechts'>
          <button type='button' className='primary' onClick={() => void maakStandaardFormulier()}>
            <Plus size={15} /> {uk ? 'Нова форма v4' : 'Nieuw formulier v4'}
          </button>
          {onSluiten && (
            <button type='button' className='sb-icon-btn' aria-label={uk ? 'Закрити' : 'Sluiten'} onClick={onSluiten}>
              <X size={16} />
            </button>
          )}
        </div>
      </header>

      {fout && <div className='sb-fout-strook'>{fout}</div>}
      {melding && <div className='sb-status-toast'><span>{melding}</span></div>}

      <div className='sb-actiebalk'>
        {formulieren.map((f) => (
          <button
            key={f.id}
            type='button'
            className={`sb-actie-btn ${f.id === actiefId ? 'is-actief' : ''}`}
            onClick={() => setActiefId(f.id)}
          >
            {f.titel} ({f.velden.length})
          </button>
        ))}
      </div>

      {concept && (
        <div className='sb-insp-tabs'>
          <button type='button' className={tab === 'bouwer' ? 'is-actief' : ''} onClick={() => setTab('bouwer')}>
            {uk ? 'Конструктор полів і сітки' : 'Velden, stappen & rooster'}
          </button>
          <button type='button' className={tab === 'regels' ? 'is-actief' : ''} onClick={() => setTab('regels')}>
            {uk ? `Умовна логіка (${(concept.voorwaardelijkeRegels || []).length})` : `Voorwaardelijke logica (${(concept.voorwaardelijkeRegels || []).length})`}
          </button>
          <button type='button' className={tab === 'voorvertoning' ? 'is-actief' : ''} onClick={() => setTab('voorvertoning')}>
            <Eye size={14} /> {uk ? 'Перегляд і тест' : 'Voorbeeld & test'}
          </button>
          <button type='button' className={tab === 'inzendingen' ? 'is-actief' : ''} onClick={() => setTab('inzendingen')}>
            <Inbox size={14} /> {uk ? 'Вхідні заявки' : 'Inzendingen'}
          </button>
          <button type='button' className={tab === 'hulp' ? 'is-actief' : ''} onClick={() => setTab('hulp')}>
            <HelpCircle size={14} /> {taal === 'uk' ? 'Міні-довідка' : 'Minihulp'}
          </button>
        </div>
      )}

      {!concept && (
        <div className='sb-leeg-kaart'>
          <ClipboardList size={28} />
          <strong>{uk ? 'Форм ще немає' : 'Nog geen formulieren'}</strong>
          <p>{uk ? 'Натисніть «Нова форма v4», щоб створити форму з CRM-мостом і GDPR-згодою.' : 'Klik op «Nieuw formulier v4» om een formulier met CRM-koppeling te maken.'}</p>
          <button type='button' className='secondary' onClick={() => setTab((t) => (t === 'hulp' ? 'bouwer' : 'hulp'))}>
            <HelpCircle size={14} /> {taal === 'uk' ? 'Міні-довідка та звернення' : 'Minihulp & aanvragen'}
          </button>
        </div>
      )}

      {tab === 'hulp' && (
        <BouwerHulpPaneel taal={taal} tabContext={tabContext} siteId={siteId} compact />
      )}

      {concept && tab === 'bouwer' && (
        <div className='sb-nieuw-kaart'>
          <div className='sb-insp-grid2'>
            <label className='sb-veld'>
              <span>{uk ? 'Назва форми' : 'Formuliertitel'}</span>
              <input value={concept.titel} onChange={(e) => setConcept({ ...concept, titel: e.target.value })} />
            </label>
            <label className='sb-veld'>
              <span>{uk ? 'Текст кнопки' : 'Knoptekst'}</span>
              <input
                value={concept.instellingen.knopTekst}
                onChange={(e) => setConcept({ ...concept, instellingen: { ...concept.instellingen, knopTekst: e.target.value } })}
              />
            </label>
            <label className='sb-veld'>
              <span>{uk ? 'Повідомлення після відправлення' : 'Succesbericht'}</span>
              <input
                value={concept.instellingen.succesBericht}
                onChange={(e) => setConcept({ ...concept, instellingen: { ...concept.instellingen, succesBericht: e.target.value } })}
              />
            </label>
            <label className='sb-check'>
              <input
                type='checkbox'
                checked={concept.instellingen.crmSync !== false}
                onChange={(e) => setConcept({ ...concept, instellingen: { ...concept.instellingen, crmSync: e.target.checked } })}
              />
              <span>{uk ? 'Автоматично створювати лід у CRM' : 'Automatisch doorsturen naar CRM'}</span>
            </label>
            <label className='sb-check'>
              <input
                type='checkbox'
                checked={Boolean(concept.voorbeeldModus)}
                onChange={(e) => setConcept({ ...concept, voorbeeldModus: e.target.checked })}
              />
              <span>
                {uk
                  ? 'Безпечний тестовий режим перегляду (перевіряє правила без створення лідів у CRM)'
                  : 'Veilige testmodus (valideert regels zonder CRM-leads of inzendingen op te slaan)'}
              </span>
            </label>
          </div>

          <div className='sb-insp-veldengroep'>
            <h4>{uk ? 'Кроки форми (багатокрокова, без обмежень)' : 'Formulierstappen (onbeperkt)'}</h4>
            <div className='sb-merk-chips'>
              {concept.stappen.map((st, idx) => (
                <button
                  key={st.id}
                  type='button'
                  onClick={() => setConcept({ ...concept, stappen: concept.stappen.filter((_, i) => i !== idx) })}
                >
                  {idx + 1}. {st.titel} ×
                </button>
              ))}
            </div>
            <div className='sb-boven-links'>
              <input
                className='sb-zoek-invoer'
                value={nieuweStapTitel}
                onChange={(e) => setNieuweStapTitel(e.target.value)}
                placeholder={uk ? 'Назва нового кроку' : 'Naam nieuwe stap'}
              />
              <button type='button' className='secondary' onClick={voegStapToe}><Plus size={14} /> {uk ? 'Додати крок' : 'Stap toevoegen'}</button>
            </div>
          </div>

          <div className='sb-insp-veldengroep'>
            <h4>
              {uk
                ? `Поля форми (${concept.velden.length}, 12-колонкова сітка, без лімітів)`
                : `Formuliervelden (${concept.velden.length}, 12-kolomsrooster, onbeperkt)`}
            </h4>
            {concept.velden.map((v, idx) => (
              <div key={v.id} className='sb-revisie-rij'>
                <div>
                  <strong>{v.label}</strong>
                  <small>
                    {v.sleutel} · {FORMULIER_VELD_LABELS_V4[v.soort][taal]} · CRM: {v.contactMapping || (uk ? 'немає' : 'geen')} ·{' '}
                    {v.kolomBreedte ?? 12}/12
                  </small>
                </div>
                <div className='sb-boven-rechts'>
                  {concept.stappen.length > 0 && (
                    <select
                      aria-label={uk ? 'Крок поля' : 'Stap van veld'}
                      value={v.stapId || concept.stappen[0]?.id || ''}
                      onChange={(e) => {
                        const volgende = concept.velden.map((x, i) => (i === idx ? { ...x, stapId: e.target.value } : x));
                        setConcept({ ...concept, velden: volgende });
                      }}
                    >
                      {concept.stappen.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.titel}
                        </option>
                      ))}
                    </select>
                  )}
                  <select
                    aria-label={uk ? 'Ширина в колонках (1–12)' : 'Kolombreedte (1-12)'}
                    value={String(v.kolomBreedte ?? 12)}
                    onChange={(e) => {
                      const kol = Math.min(12, Math.max(1, Number(e.target.value) || 12));
                      const volgende = concept.velden.map((x, i) => (i === idx ? { ...x, kolomBreedte: kol } : x));
                      setConcept({ ...concept, velden: volgende });
                    }}
                  >
                    {[12, 6, 4, 3, 8, 9, 2, 1, 5, 7, 10, 11].map((k) => (
                      <option key={k} value={String(k)}>
                        {k}/12
                      </option>
                    ))}
                  </select>
                  <label className='sb-check'>
                    <input
                      type='checkbox'
                      checked={v.mobielVolleBreedte !== false}
                      onChange={(e) => {
                        const volgende = concept.velden.map((x, i) => (i === idx ? { ...x, mobielVolleBreedte: e.target.checked } : x));
                        setConcept({ ...concept, velden: volgende });
                      }}
                    />
                    <span>{uk ? 'Моб. 12/12' : 'Mobiel 12/12'}</span>
                  </label>
                  <label className='sb-check'>
                    <input
                      type='checkbox'
                      checked={Boolean(v.verplicht)}
                      onChange={(e) => {
                        const volgende = concept.velden.map((x, i) => (i === idx ? { ...x, verplicht: e.target.checked } : x));
                        setConcept({ ...concept, velden: volgende });
                      }}
                    />
                    <span>{uk ? 'Обов’язкове' : 'Verplicht'}</span>
                  </label>
                  <button
                    type='button'
                    className='secondary'
                    onClick={() => setConcept({ ...concept, velden: concept.velden.filter((_, i) => i !== idx) })}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
            <div className='sb-boven-rechts' style={{ marginTop: 8, flexWrap: 'wrap' }}>
              <label className='sb-veld'>
                <span>{uk ? 'Крок нового поля' : 'Stap nieuw veld'}</span>
                <select value={nieuwStapId || concept.stappen[0]?.id || ''} onChange={(e) => setNieuwStapId(e.target.value)}>
                  {concept.stappen.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.titel}
                    </option>
                  ))}
                </select>
              </label>
              <label className='sb-veld'>
                <span>{uk ? 'Ширина колонки (1–12)' : 'Kolombreedte (1-12)'}</span>
                <select value={String(nieuwKolomBreedte)} onChange={(e) => setNieuwKolomBreedte(Number(e.target.value) || 12)}>
                  {[12, 6, 4, 3, 8, 9, 2, 1, 5, 7, 10, 11].map((k) => (
                    <option key={k} value={String(k)}>
                      {k}/12
                    </option>
                  ))}
                </select>
              </label>
              <label className='sb-check'>
                <input
                  type='checkbox'
                  checked={nieuwMobielVolleBreedte}
                  onChange={(e) => setNieuwMobielVolleBreedte(e.target.checked)}
                />
                <span>{uk ? 'На мобільному згортати в 100% ширини' : 'Op mobiel (390px) automatisch naar 12/12'}</span>
              </label>
            </div>
          </div>

          <div className='sb-insp-grid2'>
            <label className='sb-veld'>
              <span>{uk ? 'Назва нового поля' : 'Veldlabel'}</span>
              <input value={nieuwLabel} onChange={(e) => setNieuwLabel(e.target.value)} />
            </label>
            <label className='sb-veld'>
              <span>{uk ? 'Тип поля v4' : 'Veldtype v4'}</span>
              <select value={nieuwSoort} onChange={(e) => setNieuwSoort(e.target.value as FormulierVeldSoortV4)}>
                {FORMULIER_VELD_SOORTEN_V4.map((s) => (
                  <option key={s} value={s}>{FORMULIER_VELD_LABELS_V4[s][taal]}</option>
                ))}
              </select>
            </label>
            <label className='sb-veld'>
              <span>{uk ? 'Поле CRM (contactMapping)' : 'CRM-koppeling'}</span>
              <select value={nieuwMapping} onChange={(e) => setNieuwMapping(e.target.value as ContactMappingVeld)}>
                <option value='geen'>{uk ? 'Без прив’язки' : 'Geen'}</option>
                <option value='naam'>{uk ? 'Повне ім’я' : 'Volledige naam'}</option>
                <option value='voornaam'>{uk ? 'Ім’я' : 'Voornaam'}</option>
                <option value='achternaam'>{uk ? 'Прізвище' : 'Achternaam'}</option>
                <option value='email'>{uk ? 'Ел. пошта' : 'E-mail'}</option>
                <option value='telefoon'>{uk ? 'Телефон' : 'Telefoon'}</option>
                <option value='bedrijf'>{uk ? 'Компанія' : 'Bedrijf'}</option>
                <option value='notitie'>{uk ? 'Нотатка' : 'Notitie'}</option>
              </select>
            </label>
            {(nieuwSoort === 'DROPDOWN' || nieuwSoort === 'RADIO_GROUP' || nieuwSoort === 'CHECKBOX_GROUP') && (
              <label className='sb-veld'>
                <span>{uk ? 'Варіанти через кому' : 'Opties (komma-gescheiden)'}</span>
                <input value={nieuwOpties} onChange={(e) => setNieuwOpties(e.target.value)} placeholder='A, B, C' />
              </label>
            )}
          </div>

          <div className='sb-nieuw-acties'>
            <button type='button' className='secondary' onClick={() => void verwijderHuidigFormulier()}>
              <Trash2 size={14} /> {uk ? 'Видалити форму' : 'Verwijderen'}
            </button>
            <button type='button' className='secondary' onClick={voegVeldToe}>
              <Plus size={14} /> {uk ? 'Додати поле' : 'Veld toevoegen'}
            </button>
            {onPlaatsFormulier && (
              <button type='button' className='secondary' onClick={() => onPlaatsFormulier(concept)}>
                <CheckCircle2 size={14} /> {uk ? 'Вставити на сторінку' : 'Op pagina plaatsen'}
              </button>
            )}
            <button type='button' className='primary' onClick={() => void bewaarFormulier()}>
              <Save size={14} /> {uk ? 'Зберегти форму' : 'Formulier opslaan'}
            </button>
          </div>
        </div>
      )}

      {concept && tab === 'regels' && (
        <div className='sb-nieuw-kaart'>
          <h3>
            {uk
              ? 'Умовна логіка полів і кроків (ЯКЩО -> ТО, без обмежень)'
              : 'Voorwaardelijke logica (ALS -> DAN, onbeperkt)'}
          </h3>
          {(concept.voorwaardelijkeRegels || []).map((r) => (
            <div key={r.id} className='sb-revisie-rij'>
              <div>
                <strong>
                  {uk ? 'ЯКЩО' : 'ALS'} <code>{r.bronVeldSleutel}</code> {REGEL_OPERATOR_LABELS[r.operator][taal]}{' '}
                  {r.operator !== 'is_leeg' && r.operator !== 'is_niet_leeg' ? `"${r.waarde || ''}"` : ''}
                </strong>
                <small>
                  {' -> '}
                  {REGEL_ACTIE_LABELS[r.actie][taal]}{' '}
                  {r.actie === 'spring_naar_stap' ? (r.doelStapId || '') : (r.doelVeldSleutel || '')}
                </small>
              </div>
              <button type='button' className='secondary' onClick={() => verwijderVoorwaardelijkeRegel(r.id)}>
                <Trash2 size={14} />
              </button>
            </div>
          ))}
          <div className='sb-insp-veldengroep' style={{ marginTop: 12 }}>
            <h4>{uk ? 'Додати нове правило' : 'Nieuwe regel toevoegen'}</h4>
            <div className='sb-boven-rechts' style={{ flexWrap: 'wrap' }}>
              <select
                aria-label={uk ? 'Поле-джерело умови' : 'Bronveld'}
                value={regelBronSleutel || concept.velden[0]?.sleutel || ''}
                onChange={(e) => setRegelBronSleutel(e.target.value)}
              >
                {concept.velden.map((v) => (
                  <option key={v.id} value={v.sleutel}>
                    {v.label} ({v.sleutel})
                  </option>
                ))}
              </select>
              <select
                aria-label={uk ? 'Оператор умови' : 'Operator'}
                value={regelOperator}
                onChange={(e) => setRegelOperator(e.target.value as FormulierRegelOperator)}
              >
                {(Object.keys(REGEL_OPERATOR_LABELS) as FormulierRegelOperator[]).map((op) => (
                  <option key={op} value={op}>
                    {REGEL_OPERATOR_LABELS[op][taal]}
                  </option>
                ))}
              </select>
              {regelOperator !== 'is_leeg' && regelOperator !== 'is_niet_leeg' && (
                <input
                  type='text'
                  value={regelWaarde}
                  onChange={(e) => setRegelWaarde(e.target.value)}
                  placeholder={uk ? 'Значення умови…' : 'Waarde…'}
                />
              )}
              <select
                aria-label={uk ? 'Дія правила' : 'Actie'}
                value={regelActie}
                onChange={(e) => setRegelActie(e.target.value as FormulierRegelActie)}
              >
                {(Object.keys(REGEL_ACTIE_LABELS) as FormulierRegelActie[]).map((act) => (
                  <option key={act} value={act}>
                    {REGEL_ACTIE_LABELS[act][taal]}
                  </option>
                ))}
              </select>
              {regelActie === 'spring_naar_stap' ? (
                <select
                  aria-label={uk ? 'Цільовий крок' : 'Doelstap'}
                  value={regelDoelStap || concept.stappen[0]?.id || ''}
                  onChange={(e) => setRegelDoelStap(e.target.value)}
                >
                  {concept.stappen.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.titel}
                    </option>
                  ))}
                </select>
              ) : (
                <select
                  aria-label={uk ? 'Цільове поле' : 'Doelveld'}
                  value={regelDoelVeld || concept.velden[0]?.sleutel || ''}
                  onChange={(e) => setRegelDoelVeld(e.target.value)}
                >
                  {concept.velden.map((v) => (
                    <option key={v.id} value={v.sleutel}>
                      {v.label} ({v.sleutel})
                    </option>
                  ))}
                </select>
              )}
              <button type='button' onClick={voegVoorwaardelijkeRegelToe}>
                <Plus size={14} /> {uk ? 'Додати правило' : 'Regel toevoegen'}
              </button>
            </div>
          </div>
        </div>
      )}

      {concept && tab === 'voorvertoning' && (
        <div className='sb-nieuw-kaart'>
          <h3>
            <Eye size={16} />{' '}
            {uk
              ? 'Безпечний попередній перегляд і тест форми (12 колонок, без запису в CRM)'
              : 'Veilig formuliervoorbeeld en test (12 kolommen, zonder CRM-opslag)'}
          </h3>
          <div className='sb-insp-veldengroep' style={{ marginBottom: 12 }}>
            <h4>{uk ? 'Тестові значення для перевірки умовних правил та надсилання' : 'Testwaarden voor voorwaardelijke regels en simulatie'}</h4>
            <div className='sb-boven-rechts' style={{ flexWrap: 'wrap' }}>
              {concept.velden.map((v) => {
                const verborgen = evalPreview ? evalPreview.verborgenVelden.has(v.sleutel) : false;
                return (
                  <label key={v.id} className='sb-veld' style={{ minWidth: 180, opacity: verborgen ? 0.5 : 1 }}>
                    <span>
                      {v.label} {verborgen ? (uk ? '(приховано правилом)' : '(verborgen door regel)') : ''}
                    </span>
                    {v.soort === 'GDPR_CONSENT' ? (
                      <input
                        type='checkbox'
                        checked={Boolean(voorbeeldWaarden[v.sleutel])}
                        onChange={(e) => setVoorbeeldWaarden({ ...voorbeeldWaarden, [v.sleutel]: e.target.checked })}
                      />
                    ) : v.soort === 'CHECKBOX_GROUP' ? (
                      <input
                        type='text'
                        value={Array.isArray(voorbeeldWaarden[v.sleutel]) ? (voorbeeldWaarden[v.sleutel] as string[]).join(', ') : String(voorbeeldWaarden[v.sleutel] || '')}
                        onChange={(e) => setVoorbeeldWaarden({
                          ...voorbeeldWaarden,
                          [v.sleutel]: e.target.value.split(',').map((s) => s.trim()).filter(Boolean),
                        })}
                        placeholder={uk ? 'Через кому…' : 'Kommagescheiden…'}
                      />
                    ) : (
                      <input
                        type='text'
                        value={String(voorbeeldWaarden[v.sleutel] || '')}
                        onChange={(e) => setVoorbeeldWaarden({ ...voorbeeldWaarden, [v.sleutel]: e.target.value })}
                        placeholder={v.sleutel}
                      />
                    )}
                  </label>
                );
              })}
            </div>
            <div className='sb-boven-rechts' style={{ marginTop: 8 }}>
              <button type='button' disabled={voorbeeldBezig} onClick={() => void stuurVoorbeeldTest()}>
                <CheckCircle2 size={14} />{' '}
                {voorbeeldBezig
                  ? (uk ? 'Перевірка…' : 'Simuleren…')
                  : (uk ? 'Змоделювати надсилання (без запису в CRM)' : 'Testinzending simuleren (zonder CRM)')}
              </button>
              {evalPreview?.gesprongenNaarStapId && (
                <span>
                  {uk ? 'Активний перехід до кроку:' : 'Actieve stapsprong:'} <code>{evalPreview.gesprongenNaarStapId}</code>
                </span>
              )}
            </div>
            {voorbeeldResultaat && (
              <p role='status' aria-live='polite' style={{ marginTop: 8, color: voorbeeldResultaat.ok ? 'var(--ok, #15803d)' : 'var(--err, #b91c1c)' }}>
                <strong>{voorbeeldResultaat.bericht}</strong> — {voorbeeldResultaat.details}
              </p>
            )}
          </div>
          <iframe
            sandbox=''
            title={uk ? 'Попередній перегляд форми' : 'Formuliervoorbeeld'}
            className='sb-zandbak-frame'
            style={{ minHeight: 380, border: '1px solid var(--line)', borderRadius: 8 }}
            srcDoc={previewSrcDoc}
          />
        </div>
      )}

      {concept && tab === 'inzendingen' && (
        <div className='sb-nieuw-kaart'>
          <div className='sb-beheer-kop'>
            <h3><Inbox size={16} /> {uk ? 'Отримані заявки' : 'Inzendingen'} ({inzendingen.length})</h3>
            <div className='sb-boven-rechts'>
              <select
                className='sb-actie-select'
                value={inzStatusFilter}
                onChange={(e) => setInzStatusFilter(e.target.value as FormulierInzending['status'] | 'alle')}
              >
                <option value='alle'>{uk ? 'Усі' : 'Alle'}</option>
                <option value='nieuw'>{uk ? 'Нові' : 'Nieuw'}</option>
                <option value='gelezen'>{uk ? 'Прочитані' : 'Gelezen'}</option>
                <option value='afgehandeld'>{uk ? 'Опрацьовані' : 'Afgehandeld'}</option>
                <option value='spam'>{uk ? 'Спам' : 'Spam'}</option>
              </select>
              <button type='button' className='secondary' onClick={downloadInzendingenCsv}>
                <Download size={14} /> {uk ? 'Експорт CSV' : 'CSV exporteren'}
              </button>
            </div>
          </div>

          {inzendingen.length === 0 ? (
            <p>{uk ? 'Заявок для цього фільтра поки немає.' : 'Nog geen inzendingen voor dit filter.'}</p>
          ) : (
            <div className='sb-sites-rooster'>
              {inzendingen.map((inz) => (
                <article key={inz.id} className='sb-site-kaart'>
                  <div className='sb-site-kaart-kop'>
                    <div>
                      <strong>{inz.contact?.naam || inz.contact?.email || inz.id.slice(0, 8)}</strong>
                      <code>{inz.contact?.email || inz.bronPad}</code>
                    </div>
                    <span className='sb-status-pil'>{inz.status}</span>
                  </div>
                  <div className='sb-hulp-bruggen-rij'>
                    {inz.klantId ? (
                      <a
                        className='sb-brug-link'
                        data-brug-doel='crm-klant'
                        href={inz.klantHref || klantHrefVoor(inz.klantId)}
                      >
                        <Users size={13} aria-hidden='true' /> {uk ? 'Картка в CRM' : 'CRM-klantkaart'}
                      </a>
                    ) : (
                      <button
                        type='button'
                        className='secondary'
                        onClick={async () => {
                          setFout(null);
                          try {
                            await post('/api/owner/sitebouwer/formulieren/inzendingen/crm-sync', { inzendingId: inz.id });
                            await laadInzendingen();
                          } catch (err) {
                            setFout(err instanceof Error ? err.message : String(err));
                          }
                        }}
                      >
                        <Users size={13} aria-hidden='true' /> {taal === 'uk' ? 'Передати в CRM' : 'Naar CRM'}
                      </button>
                    )}
                    <a
                      className='sb-brug-link'
                      data-brug-doel='meldingencentrum'
                      href={inz.meldingHref || meldingHrefVoor(inz.meldingEventId)}
                    >
                      <Bell size={13} aria-hidden='true' /> {uk ? 'Центр сповіщень' : 'Meldingencentrum'}
                    </a>
                  </div>
                  <div className='sb-site-kaart-acties'>
                    <select
                      className='sb-actie-select'
                      value={inz.status}
                      onChange={async (e) => {
                        setFout(null);
                        try {
                          await post('/api/owner/sitebouwer/formulieren/inzendingen/status', {
                            inzendingId: inz.id,
                            status: e.target.value,
                          });
                          await laadInzendingen();
                        } catch (err) {
                          setFout(err instanceof Error ? err.message : String(err));
                        }
                      }}
                    >
                      <option value='nieuw'>{uk ? 'нова' : 'nieuw'}</option>
                      <option value='gelezen'>{uk ? 'прочитано' : 'gelezen'}</option>
                      <option value='afgehandeld'>{uk ? 'опрацьовано' : 'afgehandeld'}</option>
                      <option value='spam'>{uk ? 'спам' : 'spam'}</option>
                    </select>
                    <button
                      type='button'
                      className='secondary'
                      onClick={async () => {
                        setFout(null);
                        try {
                          await post('/api/owner/sitebouwer/formulieren/inzendingen/verwijderen', { inzendingId: inz.id });
                          await laadInzendingen();
                        } catch (err) {
                          setFout(err instanceof Error ? err.message : String(err));
                        }
                      }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
