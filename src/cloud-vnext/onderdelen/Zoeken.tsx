// Cloud vNext — ZOEKEN (uitvoerder D, 29.10.2026): zoeken over de BESTAANDE globale zoekindex (backend/globaal-zoek.ts,
// POST /api/owner/zoek via src/zoek/zoek-api.ts), beperkt tot de twee cloudbronnen: 'cloud' (eigen bestanden: naam, tekst,
// OCR) en 'drive' (de Google Drive-projectie). GEEN eigen zoekmachine en GEEN verzonnen resultaten: alles komt uit de index,
// en de markering gebruikt de posities van de SERVER via stukkenUitPosities (tekstknopen + <mark>, nooit innerHTML).
// De stijl leunt op de gedeelde bouwstenen uit cloud-vnext.css (blok, knop, leeg, melding); de eigen regels hieronder zijn
// alleen lay-out met ontwerp-tokens. Overgangen: eigen bestand → sessionStorage 'cvn-open' + tabblad files;
// Drive-bestand → sessionStorage 'cvn-drive-open' ({ bestand, principal }) + tabblad google. Sinds ZOEKDIEP-001 (05.11.2026) staan
// de ids onder de namen van shared/zoek-diepe-link.ts (open_item_id, open_file_id + open_drive_principal); de server vertaalt oude routes.
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import {
  BrainCircuit, Briefcase, ExternalLink, File, FileArchive, FileCode, FileImage,
  FileMusic, FileSpreadsheet, FileText, FileVideo, Filter, Folder, Link2, Presentation, Search, StickyNote, X,
} from 'lucide-react';
import { bronStand, isAfgebroken, zoeken, type Gesloten, type ZoekBron, type ZoekBronStand, type ZoekTreffer, type ZoekUitkomst } from '../../zoek/zoek-api';
import { highlightParts, stukkenUitPosities } from '../../zoek/zoek-kern';
import { canonicalNavigationUrl } from '../../canoniek-navigatie';
import { useIsMaquette } from '../../thema/useThema';
import { BRON_STAND_NAAM } from '../../../shared/zoek-model';
import { DIEPE_PARAMS, diepeRoute } from '../../../shared/zoek-diepe-link';
import { CLOUD_VNEXT_LIMIETEN, cloudSoort, type CloudSoort } from '../../../shared/cloud-vnext-model';
import { CLOUD_BELANGRIJKHEID_LABEL, STANDAARD_CLOUD_CATEGORIEEN, type CloudBelangrijkheid } from '../../../shared/cloud-slimme-model';
import { cloudClient } from '../cloud-client';
import { bytesTekst, foutTekst, locale, tr, type Lang } from '../tekst';
import type { OnderdeelProps } from '../CloudPagina';

const PER_PAGINA = 20;
const FACET_LIMIET = 80;
const CLOUD_BRONNEN = ['cloud', 'drive'] as const;
type CloudBron = (typeof CLOUD_BRONNEN)[number];
const SOORT_ICOON: Record<CloudSoort, typeof File> = {
  afbeelding: FileImage,
  video: FileVideo,
  audio: FileMusic,
  document: FileText,
  werkblad: FileSpreadsheet,
  presentatie: Presentation,
  pdf: FileText,
  archief: FileArchive,
  code: FileCode,
  tekst: FileText,
  notitie: StickyNote,
  link: Link2,
  overig: File,
};

type SlimTreffer = {
  id: string;
  naam: string;
  mime: string;
  soort: string;
  bytes: number;
  zaakId: string | null;
  categorieId: string | null;
  belangrijkheid: CloudBelangrijkheid;
  bedragCenten: number | null;
  valuta: string;
  uitersteDatum: string | null;
  documentSoort: string | null;
  fragment: string;
  bijgewerktOp: string;
};

// Lay-out met tokens (geen kleuren buiten de tokens; de mobiele verfijning staat in cloud-vnext-mobiel.css).
const S: Record<string, CSSProperties> = {
  balk: { display: 'flex', gap: 'var(--ruimte-2)', alignItems: 'center', flexWrap: 'wrap' },
  veldWrap: { position: 'relative', flex: '1 1 260px', minWidth: 0, display: 'flex', alignItems: 'center', gap: 6 },
  facetRaster: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 'var(--ruimte-2)', marginTop: 'var(--ruimte-2)', paddingTop: 'var(--ruimte-2)', borderTop: '1px solid var(--line)' },
  lijst: { listStyle: 'none', margin: 0, padding: 0, display: 'grid' },
  rij: { display: 'flex', gap: 'var(--ruimte-3)', alignItems: 'flex-start', width: '100%', textAlign: 'left', background: 'transparent', border: 0, borderTop: '1px solid var(--line)', borderRadius: 0, padding: '10px 2px', minHeight: 'var(--tik-hoogte)' },
  rijTekst: { display: 'grid', gap: 2, minWidth: 0, flex: 1 },
  meta: { color: 'var(--muted)', fontSize: 'var(--tekst-mini)', overflowWrap: 'anywhere' },
  fragment: { color: 'var(--muted)', overflowWrap: 'anywhere', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' },
  pct: { flex: 'none', color: 'var(--muted)', fontSize: 'var(--tekst-mini)', border: '1px solid var(--line)', borderRadius: 999, padding: '2px 8px', alignSelf: 'center' },
  ikoon: { flex: 'none', width: 36, height: 36, display: 'grid', placeItems: 'center', borderRadius: 'var(--straal-m)', background: 'var(--surface)', border: '1px solid var(--line)' },
  markering: { background: 'var(--accent-soft)', color: 'inherit', borderRadius: 3 },
  standen: { listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 4, justifyItems: 'center' },
  snelActies: { display: 'flex', gap: 6, flexWrap: 'wrap', paddingBottom: 8 },
};

/** Posities van de server (of de zoektermen als terugval) → tekstknopen met <mark>: geen innerHTML, geen HTML-opbouw. */
function Stuk({ tekst, posities, terms, maquette = false }: { tekst: string; posities: ReadonlyArray<[number, number]>; terms: readonly string[]; maquette?: boolean }): ReactNode {
  const stukken = posities.length ? stukkenUitPosities(tekst, posities) : highlightParts(tekst, terms);
  return <>{stukken.map((p, i) => (p.hit ? <mark key={i} className={maquette ? 'cvn-zoek-mark' : undefined} style={maquette ? undefined : S.markering}>{p.t}</mark> : <Fragment key={i}>{p.t}</Fragment>))}</>;
}

const bronLabel = (lang: Lang, bron: ZoekBron) => (bron === 'drive' ? 'Google Drive' : tr(lang, 'Мої файли', 'Mijn bestanden'));
const datumTekstMs = (lang: Lang, ms: number) => (ms > 0 ? new Date(ms).toLocaleDateString(locale(lang), { day: 'numeric', month: 'short', year: 'numeric' }) : '');
/** De URL van de volledige zoekpagina (hub › /zoek), met de huidige vraag als ?q=. */
function hubZoekUrl(lang: Lang, q: string): string {
  try { const u = new URL(canonicalNavigationUrl('hub', 'zoek', lang)); if (q) u.searchParams.set('q', q); return u.toString(); } catch { return ''; }
}

function bedragNaarCenten(invoer: string): number | undefined {
  const schoon = invoer.trim().replace(',', '.');
  if (!schoon) return undefined;
  const getal = Number(schoon);
  return Number.isFinite(getal) && getal >= 0 ? Math.round(getal * 100) : undefined;
}

export default function Zoeken({ lang, naarTab }: OnderdeelProps) {
  const isMaquette = useIsMaquette();
  const [q, setQ] = useState('');
  const [aan, setAan] = useState<Record<CloudBron, boolean>>({ cloud: true, drive: true });
  const [uit, setUit] = useState<ZoekUitkomst | null>(null);
  const [items, setItems] = useState<ZoekTreffer[]>([]);
  const [bezig, setBezig] = useState(false);
  const [fout, setFout] = useState('');
  const [standen, setStanden] = useState<ZoekBronStand[]>([]);
  const [gesloten, setGesloten] = useState<Gesloten[]>([]);

  // Фасетна панель реквізитів розумного простору (L1-084)
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [instelling, setInstelling] = useState('');
  const [categorieId, setCategorieId] = useState('');
  const [zaakId, setZaakId] = useState('');
  const [valuta, setValuta] = useState('');
  const [bedragMin, setBedragMin] = useState('');
  const [bedragMax, setBedragMax] = useState('');
  const [belangrijkheid, setBelangrijkheid] = useState('');
  const [heeftTermijn, setHeeftTermijn] = useState(false);
  const [beschikbareZaken, setBeschikbareZaken] = useState<Array<{ id: string; titel: string }>>([]);
  const [slimTreffers, setSlimTreffers] = useState<SlimTreffer[]>([]);
  const [slimBezig, setSlimBezig] = useState(false);

  const veldRef = useRef<HTMLInputElement>(null);
  const afbrekerRef = useRef<AbortController | null>(null);
  const klaarVoorRef = useRef('');

  const actief = useMemo(() => CLOUD_BRONNEN.filter((b) => aan[b]), [aan]);
  const terms = useMemo(() => q.trim().split(/\s+/).filter((w) => w.length >= 2), [q]);
  const schoon = q.trim().slice(0, CLOUD_VNEXT_LIMIETEN.zoekMax);

  const heeftFacetFilter = Boolean(
    instelling.trim() || categorieId || zaakId || valuta || bedragMin.trim() || bedragMax.trim() || belangrijkheid || heeftTermijn,
  );

  useEffect(() => { veldRef.current?.focus(); }, []);
  // Stand van de index per bron (eerlijk geteld door de server) + keuzelijst van actieve Zaken — één keer bij openen.
  useEffect(() => {
    let leeft = true;
    bronStand().then(({ standen: st, gesloten: g }) => {
      if (!leeft) return;
      setStanden(st.filter((s) => s.bron === 'cloud' || s.bron === 'drive'));
      setGesloten(g.filter((x) => x.dienst === 'cloud'));
    }).catch(() => undefined);
    cloudClient.zaken({ actie: 'lijst' }).then((res) => {
      if (!leeft) return;
      const lijst = Array.isArray(res.zaken) ? res.zaken : [];
      setBeschikbareZaken(lijst.map((z: Record<string, unknown>) => ({ id: String(z.id || ''), titel: String(z.titel || '') })).filter((z) => z.id));
    }).catch(() => undefined);
    return () => { leeft = false; };
  }, []);

  const voerSlimFacetten = useCallback(async (vraag: string) => {
    if (!aan.cloud) { setSlimTreffers([]); return; }
    if (!heeftFacetFilter && vraag.length < 2) { setSlimTreffers([]); return; }
    setSlimBezig(true);
    try {
      const minC = bedragNaarCenten(bedragMin);
      const maxC = bedragNaarCenten(bedragMax);
      const res = await cloudClient.zoekenSlim({
        q: vraag,
        ...(instelling.trim() ? { instelling: instelling.trim() } : {}),
        ...(categorieId ? { categorieId } : {}),
        ...(zaakId ? { zaakId } : {}),
        ...(valuta ? { valuta } : {}),
        ...(minC !== undefined ? { bedragMinCenten: minC } : {}),
        ...(maxC !== undefined ? { bedragMaxCenten: maxC } : {}),
        ...(belangrijkheid ? { belangrijkheid } : {}),
        ...(heeftTermijn ? { heeftTermijn: true } : {}),
      });
      const rijen = Array.isArray(res.resultaten) ? (res.resultaten as SlimTreffer[]) : [];
      setSlimTreffers(rijen);
    } catch {
      setSlimTreffers([]);
    } finally {
      setSlimBezig(false);
    }
  }, [aan.cloud, heeftFacetFilter, instelling, categorieId, zaakId, valuta, bedragMin, bedragMax, belangrijkheid, heeftTermijn]);

  const voer = useCallback(async (vraag: string, pagina: number, bijvoegen: boolean) => {
    if (vraag.length < 2 || !actief.length) return;     // de server eist ≥ 2 tekens; zonder bron is er niets te vragen
    klaarVoorRef.current = `${vraag}|${actief.join()}|${pagina}`;
    afbrekerRef.current?.abort();
    const afbreker = new AbortController(); afbrekerRef.current = afbreker;
    setBezig(true); setFout('');
    try {
      const antwoord = await zoeken({ q: vraag, bronnen: actief, pagina, perPagina: PER_PAGINA, facets: false }, { signal: afbreker.signal });
      // Gordel: ook al filtert de server op `bronnen`, hier nooit iets tonen dat geen cloudbron is.
      const eigen = antwoord.items.filter((r) => (actief as readonly string[]).includes(r.bron));
      setUit(antwoord);
      setGesloten(antwoord.gesloten.filter((x) => x.dienst === 'cloud'));
      setItems((oud) => {
        const basis = bijvoegen ? oud : [];
        const gezien = new Set(basis.map((r) => `${r.bron}:${r.id}`));
        return [...basis, ...eigen.filter((r) => !gezien.has(`${r.bron}:${r.id}`))];
      });
      setBezig(false);
    } catch (e) {
      if (isAfgebroken(e)) return;                      // vervangen door een nieuwer verzoek: geen fout tonen
      setBezig(false); setItems([]); setUit(null);
      setFout(String((e as { message?: string })?.message || 'FOUT').slice(0, 80));
    }
  }, [actief]);

  // 300 ms na de laatste toetsaanslag (Enter zoekt meteen, Escape wist).
  useEffect(() => {
    if (schoon.length < 2 || !actief.length) {
      afbrekerRef.current?.abort(); setUit(null); setItems([]); setFout(''); setBezig(false); klaarVoorRef.current = '';
      return;
    }
    const sleutel = `${schoon}|${actief.join()}|1`;
    if (klaarVoorRef.current === sleutel) return;       // Enter was sneller dan de timer: niet dubbel vragen
    const t = window.setTimeout(() => { void voer(schoon, 1, false); }, 300);
    return () => window.clearTimeout(t);
  }, [schoon, actief, voer]);

  useEffect(() => {
    if (!heeftFacetFilter && schoon.length < 2) {
      setSlimTreffers([]);
      return;
    }
    const t = window.setTimeout(() => { void voerSlimFacetten(schoon); }, 300);
    return () => window.clearTimeout(t);
  }, [schoon, heeftFacetFilter, voerSlimFacetten]);

  const openTreffer = useCallback((r: ZoekTreffer) => {
    const params = (diepeRoute(r.route, r.soort)?.params || {}) as Record<string, string>;
    if (r.bron === 'drive') {
      const driveId = params[DIEPE_PARAMS.bestand] || '';
      if (driveId) { try { sessionStorage.setItem('cvn-drive-open', JSON.stringify({ bestand: driveId, principal: params[DIEPE_PARAMS.drivePrincipal] || '' })); } catch { /* opslag dicht (privévenster): gewoon navigeren */ } }
      naarTab('google');
      return;
    }
    const itemId = params[DIEPE_PARAMS.item] || r.id.split(':')[0];
    try { sessionStorage.setItem('cvn-open', itemId); } catch { /* opslag dicht: gewoon navigeren */ }
    naarTab('files');
  }, [naarTab]);

  const openEigenBestand = useCallback((bestandId: string) => {
    try { sessionStorage.setItem('cvn-open', bestandId); } catch { /* opslag dicht */ }
    naarTab('files');
  }, [naarTab]);

  const openZaakVanuitZoek = useCallback((doelZaakId: string) => {
    try { sessionStorage.setItem('cvn-zaak-open', doelZaakId); } catch { /* opslag dicht */ }
    naarTab('workspaces');
  }, [naarTab]);

  const openAiVanuitZoek = useCallback((bestandId: string) => {
    try { sessionStorage.setItem('cvn-ai-bron', bestandId); } catch { /* opslag dicht */ }
    naarTab('assistant');
  }, [naarTab]);

  const wisFacetFilters = () => {
    setInstelling('');
    setCategorieId('');
    setZaakId('');
    setValuta('');
    setBedragMin('');
    setBedragMax('');
    setBelangrijkheid('');
    setHeeftTermijn(false);
  };

  const driveStand = standen.find((s) => s.bron === 'drive');
  const totaal = uit?.totaal ?? 0;
  const meerMogelijk = uit !== null && items.length < totaal && items.length > 0;
  const zoektNu = schoon.length >= 2 && actief.length > 0;

  return (
    <>
      <section className='cvn-blok' aria-label={tr(lang, 'Пошук у хмарі', 'Zoeken in de cloud')}>
        <form role='search' className={isMaquette ? 'cvn-zoek-balk' : undefined} style={isMaquette ? undefined : S.balk} data-cvn-zoek-balk='' onSubmit={(e) => { e.preventDefault(); if (schoon.length >= 2) void voer(schoon, 1, false); if (heeftFacetFilter || schoon.length >= 2) void voerSlimFacetten(schoon); }}>
          <div className={isMaquette ? 'cvn-zoek-veld-wrap' : undefined} style={isMaquette ? undefined : S.veldWrap}>
            <input
              ref={veldRef} type='search' enterKeyHint='search' autoComplete='off' value={q} maxLength={CLOUD_VNEXT_LIMIETEN.zoekMax}
              className={isMaquette ? 'cvn-zoek-veld' : undefined}
              style={isMaquette ? undefined : { flex: 1, minWidth: 0 }} data-cvn-zoek-veld=''
              aria-label={tr(lang, 'Пошук у файлах', 'Zoeken in bestanden')}
              placeholder={tr(lang, 'Знайти файл, текст, установу, суму, фото…', 'Zoek een bestand, tekst, instelling, bedrag, foto…')}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') { e.preventDefault(); if (schoon.length >= 2) void voer(schoon, 1, false); if (heeftFacetFilter || schoon.length >= 2) void voerSlimFacetten(schoon); }
                if (e.key === 'Escape') { setQ(''); afbrekerRef.current?.abort(); setUit(null); setItems([]); setFout(''); veldRef.current?.focus(); }
              }}
            />
            {q ? <button type='button' className='cvn-icoonknop' aria-label={tr(lang, 'Очистити', 'Wissen')} onClick={() => { setQ(''); veldRef.current?.focus(); }}><X aria-hidden='true' /></button> : null}
          </div>
          {CLOUD_BRONNEN.map((b) => {
            const st = standen.find((s) => s.bron === b);
            return (
              <button key={b} type='button' className={`cvn-knop is-klein${aan[b] ? ' is-actief' : ''}`}
                aria-pressed={aan[b]} data-cvn-zoek-bron={b}
                onClick={() => setAan((v) => ({ ...v, [b]: !v[b] }))}>
                {bronLabel(lang, b)}{st && st.aantal > 0 ? ` · ${st.aantal}` : ''}
              </button>
            );
          })}
          <button
            type='button'
            className={`cvn-knop is-klein${filtersOpen || heeftFacetFilter ? ' is-actief' : ''}`}
            aria-expanded={filtersOpen}
            data-cvn-zoek-facet-knop=''
            onClick={() => setFiltersOpen((v) => !v)}
          >
            <Filter aria-hidden='true' />
            {tr(lang, 'Реквізити та фільтри', 'Kenmerken en filters')}
          </button>
        </form>

        {filtersOpen || heeftFacetFilter ? (
          <div style={S.facetRaster} data-cvn-zoek-facetten=''>
            <label>
              <span className='cvn-hint'>{tr(lang, 'Установа або відправник', 'Instelling of afzender')}</span>
              <input
                type='text'
                value={instelling}
                maxLength={FACET_LIMIET}
                placeholder={tr(lang, 'Напр. CM, KBC, Дія…', 'Bijv. CM, KBC, Diia…')}
                onChange={(e) => setInstelling(e.target.value)}
              />
            </label>
            <label>
              <span className='cvn-hint'>{tr(lang, 'Життєва категорія', 'Levenscategorie')}</span>
              <select value={categorieId} onChange={(e) => setCategorieId(e.target.value)}>
                <option value=''>{tr(lang, 'Усі категорії', 'Alle categorieën')}</option>
                {STANDAARD_CLOUD_CATEGORIEEN.map((cat) => (
                  <option key={cat.id} value={cat.id}>{cat.naam[lang]}</option>
                ))}
              </select>
            </label>
            <label>
              <span className='cvn-hint'>{tr(lang, 'Справа (досьє)', 'Zaak (dossier)')}</span>
              <select value={zaakId} onChange={(e) => setZaakId(e.target.value)}>
                <option value=''>{tr(lang, 'Будь-яка справа', 'Elke zaak')}</option>
                {beschikbareZaken.map((z) => (
                  <option key={z.id} value={z.id}>{z.titel}</option>
                ))}
              </select>
            </label>
            <label>
              <span className='cvn-hint'>{tr(lang, 'Валюта', 'Valuta')}</span>
              <select value={valuta} onChange={(e) => setValuta(e.target.value)}>
                <option value=''>{tr(lang, 'Будь-яка', 'Elke valuta')}</option>
                <option value='EUR'>EUR (€)</option>
                <option value='UAH'>UAH (₴)</option>
                <option value='USD'>USD ($)</option>
              </select>
            </label>
            <label>
              <span className='cvn-hint'>{tr(lang, 'Сума від', 'Bedrag vanaf')}</span>
              <input type='text' inputMode='decimal' value={bedragMin} placeholder='0.00' onChange={(e) => setBedragMin(e.target.value)} />
            </label>
            <label>
              <span className='cvn-hint'>{tr(lang, 'Сума до', 'Bedrag tot')}</span>
              <input type='text' inputMode='decimal' value={bedragMax} placeholder='9999.00' onChange={(e) => setBedragMax(e.target.value)} />
            </label>
            <label>
              <span className='cvn-hint'>{tr(lang, 'Важливість', 'Belangrijkheid')}</span>
              <select value={belangrijkheid} onChange={(e) => setBelangrijkheid(e.target.value)}>
                <option value=''>{tr(lang, 'Усі рівні', 'Alle niveaus')}</option>
                {(['dringend', 'belangrijk', 'aandacht', 'gewoon'] as const).map((b) => (
                  <option key={b} value={b}>{CLOUD_BELANGRIJKHEID_LABEL[b][lang]}</option>
                ))}
              </select>
            </label>
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8, flexWrap: 'wrap' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <input type='checkbox' checked={heeftTermijn} onChange={(e) => setHeeftTermijn(e.target.checked)} />
                <span>{tr(lang, 'З кінцевим строком', 'Met vervaldatum')}</span>
              </label>
              {heeftFacetFilter ? (
                <button type='button' className='cvn-knop is-klein is-stil' onClick={wisFacetFilters}>
                  {tr(lang, 'Скинути фільтри', 'Filters wissen')}
                </button>
              ) : null}
            </div>
          </div>
        ) : null}

        {!actief.length ? <p className='cvn-hint'>{tr(lang, 'Оберіть принаймні одне джерело, щоб шукати.', 'Kies minstens één bron om te zoeken.')}</p> : null}
        {q.length > 0 && schoon.length < 2 && !heeftFacetFilter ? <p className='cvn-hint'>{tr(lang, 'Введіть щонайменше 2 символи.', 'Typ minstens 2 tekens.')}</p> : null}
        {bezig || slimBezig ? <p className='cvn-hint' role='status' aria-busy='true'>{tr(lang, 'Шукаємо…', 'Zoeken…')}</p> : null}
        {!bezig && uit && zoektNu ? (
          <p className='cvn-hint' role='status'>
            {totaal} {tr(lang, 'результатів', 'resultaten')} · {Math.round(uit.duurMs)} {tr(lang, 'мс', 'ms')}
            {uit.bron === 'live' ? tr(lang, ' · поки без індексу (прямий перегляд)', ' · nog zonder index (directe blik)') : ''}
          </p>
        ) : null}
      </section>

      {gesloten.length > 0 ? (
        <p className='cvn-melding is-info' role='status'>
          {gesloten.map((g) => (lang === 'uk' ? g.uitleg.uk : g.uitleg.nl) || g.code).join(' ')}
        </p>
      ) : null}

      {fout ? (
        <div className='cvn-melding is-fout' role='alert' data-cvn-zoek-fout={fout}>
          <span>{foutTekst(lang, fout)}</span>
          <button type='button' className='cvn-knop is-klein' onClick={() => { if (schoon.length >= 2) void voer(schoon, 1, false); }}>{tr(lang, 'Спробувати ще раз', 'Opnieuw proberen')}</button>
          <a className='cvn-knop is-klein' href={hubZoekUrl(lang, schoon)}>{tr(lang, 'Відкрити повний пошук', 'Volledig zoeken openen')}</a>
        </div>
      ) : null}

      {uit?.verzwakt && items.length > 0 ? <p className='cvn-melding is-info' role='status'>{tr(lang, 'Точних збігів мало — показано часткові збіги.', 'Weinig exacte treffers — gedeeltelijke treffers worden getoond.')}</p> : null}

      {heeftFacetFilter && slimTreffers.length > 0 ? (
        <section className='cvn-blok' aria-label={tr(lang, 'Збіги за реквізитами документів', 'Treffers op documentkenmerken')}>
          <h3>{tr(lang, `Збіги за реквізитами (${slimTreffers.length})`, `Treffers op kenmerken (${slimTreffers.length})`)}</h3>
          <ul className={isMaquette ? 'cvn-zoek-lijst' : undefined} style={isMaquette ? undefined : S.lijst}>
            {slimTreffers.map((st) => {
              const Ikoon = SOORT_ICOON[cloudSoort(st.mime, st.naam)] || File;
              const bedragTekst = st.bedragCenten !== null ? `${(st.bedragCenten / 100).toFixed(2)} ${st.valuta || 'EUR'}` : '';
              const catNaam = st.categorieId ? STANDAARD_CLOUD_CATEGORIEEN.find((c) => c.id === st.categorieId)?.naam[lang] || st.categorieId : '';
              return (
                <li key={`slim:${st.id}`}>
                  <div style={S.rij}>
                    <span style={S.ikoon} aria-hidden='true'><Ikoon /></span>
                    <div style={S.rijTekst}>
                      <strong style={{ overflowWrap: 'anywhere' }}>{st.naam}</strong>
                      {st.fragment ? <span style={S.fragment}>{st.fragment}</span> : null}
                      <span style={S.meta}>
                        {bytesTekst(lang, st.bytes)}
                        {catNaam ? ` · ${catNaam}` : ''}
                        {bedragTekst ? ` · ${bedragTekst}` : ''}
                        {st.uitersteDatum ? ` · ${tr(lang, 'строк', 'vervaldatum')}: ${st.uitersteDatum}` : ''}
                      </span>
                      <div style={S.snelActies}>
                        <button type='button' className='cvn-knop is-klein' onClick={() => openEigenBestand(st.id)}>
                          {tr(lang, 'Відкрити файл', 'Bestand openen')}
                        </button>
                        {st.zaakId ? (
                          <button type='button' className='cvn-knop is-klein' onClick={() => openZaakVanuitZoek(st.zaakId!)}>
                            <Briefcase aria-hidden='true' />{tr(lang, 'До Справи', 'Naar Zaak')}
                          </button>
                        ) : null}
                        <button type='button' className='cvn-knop is-klein is-stil' onClick={() => openAiVanuitZoek(st.id)}>
                          <BrainCircuit aria-hidden='true' />{tr(lang, 'Запитати ШІ', 'Vraag aan AI')}
                        </button>
                      </div>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      {!zoektNu && !heeftFacetFilter && !fout ? (
        <section className='cvn-leeg' data-cvn-zoek-leeg='start'>
          <Search aria-hidden='true' />
          <p className='cvn-hint'>{tr(lang,
            'Шукає у назвах, тексті та розпізнаному вмісті (OCR) ваших файлів і у файлах Google Drive. Індекс оновлюється приблизно кожні 5 хвилин, тому щойно додані файли з’являються з невеликою затримкою.',
            'Zoekt in namen, tekst en herkende inhoud (OCR) van uw bestanden en in Google Drive. De index wordt ongeveer elke 5 minuten ververst; net toegevoegde bestanden verschijnen dus met een kleine vertraging.')}</p>
          {standen.length > 0 ? (
            <ul className={isMaquette ? 'cvn-zoek-standen' : undefined} style={isMaquette ? undefined : S.standen}>
              {standen.map((s) => (
                <li key={s.bron} className='cvn-hint'>
                  {bronLabel(lang, s.bron)}: {tr(lang, BRON_STAND_NAAM[s.stand].uk, BRON_STAND_NAAM[s.stand].nl)}
                  {s.aantal > 0 ? ` · ${s.aantal} ${tr(lang, 'об’єктів', 'objecten')}` : ''}
                  {s.stand === 'indexeert' ? ` (${s.voortgang}%)` : ''}
                </li>
              ))}
            </ul>
          ) : null}
          {driveStand?.stand === 'niet_gekoppeld' ? (
            <button type='button' className='cvn-knop' onClick={() => naarTab('accounts')}>{tr(lang, 'Google Drive не підключено — відкрити інтеграції', 'Google Drive is niet gekoppeld — integraties openen')}</button>
          ) : null}
          <a className='cvn-knop is-stil' href={hubZoekUrl(lang, '')}>{tr(lang, 'Шукати всюди (пошта, сторінки, GitHub…)', 'Overal zoeken (mail, pagina’s, GitHub…)')}<ExternalLink aria-hidden='true' /></a>
        </section>
      ) : null}

      {((zoektNu && !bezig && !fout && uit && items.length === 0) || (heeftFacetFilter && !zoektNu && !slimBezig && slimTreffers.length === 0)) ? (
        <section className='cvn-leeg' data-cvn-zoek-leeg='geen'>
          <Search aria-hidden='true' />
          <p>{schoon ? tr(lang, `Нічого не знайдено для «${schoon}».`, `Niets gevonden voor “${schoon}”.`) : tr(lang, 'За вибраними фільтрами реквізитів нічого не знайдено.', 'Niets gevonden voor de gekozen kenmerkfilters.')}</p>
          <p className='cvn-hint'>{tr(lang, 'Щойно завантажені файли індексуються до 5 хвилин. Спробуйте інше слово або повний пошук.', 'Net geüploade bestanden worden binnen zo’n 5 minuten geïndexeerd. Probeer een ander woord of het volledige zoeken.')}</p>
          <a className='cvn-knop' href={hubZoekUrl(lang, schoon)}>{tr(lang, 'Шукати всюди', 'Overal zoeken')}</a>
        </section>
      ) : null}

      {items.length > 0 ? (
        <section className='cvn-blok' aria-label={tr(lang, 'Результати пошуку', 'Zoekresultaten')}>
          <ul className={isMaquette ? 'cvn-zoek-lijst' : undefined} style={isMaquette ? undefined : S.lijst}>
            {items.map((r) => {
              const mime = typeof r.extra.mime === 'string' ? r.extra.mime : '';
              const naam = typeof r.extra.bestandsnaam === 'string' && r.extra.bestandsnaam ? r.extra.bestandsnaam : r.titel;
              const Ikoon = r.soort === 'map' ? Folder : SOORT_ICOON[cloudSoort(mime, naam)];
              const titel = r.titels[lang] || r.titel || naam || '—';
              const snippet = r.fragment.tekst && r.fragment.bron !== 'titel' ? r.fragment : null;
              const datum = datumTekstMs(lang, r.bijgewerktOp);
              const eigenBestandId = r.bron === 'cloud' ? ((diepeRoute(r.route, r.soort)?.params as Record<string, string> | undefined)?.[DIEPE_PARAMS.item] || r.id.split(':')[0]) : '';
              return (
                <li key={`${r.bron}:${r.id}`}>
                  <button type='button' className={isMaquette ? 'cvn-zoek-rij' : undefined} style={isMaquette ? undefined : S.rij} data-cvn-zoek-resultaat={`${r.bron}:${r.id}`} onClick={() => openTreffer(r)}>
                    <span className={isMaquette ? 'cvn-zoek-ikoon' : undefined} style={isMaquette ? undefined : S.ikoon} aria-hidden='true'><Ikoon /></span>
                    <span className={isMaquette ? 'cvn-zoek-rij-tekst' : undefined} style={isMaquette ? undefined : S.rijTekst}>
                      <strong className={isMaquette ? 'cvn-zoek-titel' : undefined} style={isMaquette ? undefined : { overflowWrap: 'anywhere' }}><Stuk tekst={titel} posities={r.fragment.bron === 'titel' ? r.fragment.posities : []} terms={terms} maquette={isMaquette} /></strong>
                      {snippet ? <span className={isMaquette ? 'cvn-zoek-fragment' : undefined} style={isMaquette ? undefined : S.fragment}><Stuk tekst={snippet.tekst} posities={snippet.posities} terms={terms} maquette={isMaquette} /></span>
                        : r.omschrijving ? <span className={isMaquette ? 'cvn-zoek-fragment' : undefined} style={isMaquette ? undefined : S.fragment}><Stuk tekst={r.omschrijving} posities={[]} terms={terms} maquette={isMaquette} /></span> : null}
                      <span className={isMaquette ? 'cvn-zoek-meta' : undefined} style={isMaquette ? undefined : S.meta}>
                        {bronLabel(lang, r.bron)}{r.pad ? ` · ${r.pad}` : ''}{datum ? ` · ${datum}` : ''}
                      </span>
                    </span>
                    <span className={isMaquette ? 'cvn-zoek-pct' : undefined} style={isMaquette ? undefined : S.pct} title={tr(lang, 'Відповідність запиту (0–100) відносно найкращого результату цього пошуку', 'Overeenkomst met de vraag (0–100) t.o.v. het beste resultaat van deze zoekopdracht')}>{r.percent}%</span>
                  </button>
                  {eigenBestandId ? (
                    <div style={S.snelActies}>
                      <button type='button' className='cvn-knop is-klein is-stil' onClick={() => openAiVanuitZoek(eigenBestandId)}>
                        <BrainCircuit aria-hidden='true' />{tr(lang, 'Запитати ШІ', 'Vraag aan AI')}
                      </button>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
          {meerMogelijk ? (
            <button type='button' className='cvn-knop' disabled={bezig} onClick={() => { void voer(schoon, (uit?.pagina || 1) + 1, true); }}>
              {tr(lang, 'Показати ще', 'Meer tonen')} ({items.length}/{totaal})
            </button>
          ) : null}
        </section>
      ) : null}
    </>
  );
}
