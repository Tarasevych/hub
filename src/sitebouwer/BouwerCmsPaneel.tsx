// SITEBOUWER-002 (Етап 2) — панель керування CMS-колекціями, 8 вертикалями Wix, записами (чернетка/публікація), CSV/JSON та репітерами.
import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Database,
  Download,
  Eye,
  LayoutGrid,
  Plus,
  Rocket,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { api } from '../platform/client';
import {
  CMS_VELD_LABELS_V2,
  CMS_VELD_SOORTEN,
  CMS_VELD_SOORTEN_V2,
  CMS_VERTICALEN,
  STANDAARD_CMS_RECHTEN,
  cmsVeldLabel,
  exporteerCmsCsv,
  exporteerCmsJson,
  normaliseerCmsSleutel,
  normaliseerCmsToegangNiveau,
  normaliseerVeldSleutel,
  renderCmsRepeaterHtml,
  type CmsCollectie,
  type CmsItem,
  type CmsItemStatus,
  type CmsRechten,
  type CmsRepeaterBinding,
  type CmsToegangsNiveau,
  type CmsVeld,
  type CmsVeldSoortElke,
  type CmsVerticalId,
} from '../../shared/sitebouwer-cms';
import { maakId, type BouwerTaal, type SiteThemaTokens } from '../../shared/sitebouwer-model';

export interface BouwerCmsPaneelProps {
  taal: BouwerTaal;
  tabContext: string;
  siteId: string;
  thema?: SiteThemaTokens;
  onPlaatsRepeater?: (binding: CmsRepeaterBinding, collectie: CmsCollectie, items: CmsItem[]) => void;
  onSluiten?: () => void;
}

type CmsTab = 'items' | 'schema' | 'verticalen' | 'repeater' | 'import';

export default function BouwerCmsPaneel({
  taal,
  tabContext,
  siteId,
  thema,
  onPlaatsRepeater,
  onSluiten,
}: BouwerCmsPaneelProps) {
  const uk = taal === 'uk';
  const [collecties, setCollecties] = useState<CmsCollectie[]>([]);
  const [actieveColId, setActieveColId] = useState<string>('');
  const [items, setItems] = useState<CmsItem[]>([]);
  const [alleItems, setAlleItems] = useState<CmsItem[]>([]);
  const [statusFilter, setStatusFilter] = useState<CmsItemStatus | 'alle'>('alle');
  const [zoekTekst, setZoekTekst] = useState('');
  const [tab, setTab] = useState<CmsTab>('items');
  const [laden, setLaden] = useState(false);
  const [fout, setFout] = useState<string | null>(null);
  const [melding, setMelding] = useState<string | null>(null);

  // Створення нової колекції
  const [nieuweColOpen, setNieuweColOpen] = useState(false);
  const [nieuweColNaam, setNieuweColNaam] = useState('');
  const [nieuweColSleutel, setNieuweColSleutel] = useState('');

  // Редагування схеми полів та прав доступу
  const [schemaVelden, setSchemaVelden] = useState<CmsVeld[]>([]);
  const [collectieRechten, setCollectieRechten] = useState<CmsRechten>(STANDAARD_CMS_RECHTEN);
  const [nieuwVeldLabel, setNieuwVeldLabel] = useState('');
  const [nieuwVeldSoort, setNieuwVeldSoort] = useState<CmsVeldSoortElke>('text');
  const [nieuwVeldOpties, setNieuwVeldOpties] = useState('');
  const [nieuwVeldDoel, setNieuwVeldDoel] = useState('');

  // Додавання/редагування запису
  const [bewerkItemId, setBewerkItemId] = useState<string | null>(null);
  const [itemWaarden, setItemWaarden] = useState<Record<string, unknown>>({});

  // Імпорт CSV / JSON
  const [importFormaat, setImportFormaat] = useState<'csv' | 'json'>('csv');
  const [importTekst, setImportTekst] = useState('');

  // Конфігуратор Repeater
  const [repeaterIndeling, setRepeaterIndeling] = useState<CmsRepeaterBinding['indeling']>('rooster');
  const [repeaterKolommen, setRepeaterKolommen] = useState(3);
  const [repeaterLimiet, setRepeaterLimiet] = useState(12);
  const [repeaterTitel, setRepeaterTitel] = useState('');
  const [repeaterTitelVeld, setRepeaterTitelVeld] = useState('');
  const [repeaterSubVeld, setRepeaterSubVeld] = useState('');
  const [repeaterImgVeld, setRepeaterImgVeld] = useState('');
  const [repeaterPrijsVeld, setRepeaterPrijsVeld] = useState('');

  const post = useCallback(
    async <T,>(pad: string, lichaam: Record<string, unknown> = {}): Promise<T> => {
      const res = await api.post(pad, { ...lichaam, service: 'hub', tabContext, siteId });
      return res.data as T;
    },
    [tabContext, siteId],
  );

  const actieveCollectie = collecties.find((c) => c.id === actieveColId) ?? null;

  const laadCollecties = useCallback(async () => {
    setLaden(true);
    setFout(null);
    try {
      const res = await post<{ ok: boolean; collecties: CmsCollectie[] }>('/api/owner/sitebouwer/cms/collecties/overzicht');
      const lijst = res.collecties || [];
      setCollecties(lijst);
      if (lijst.length > 0 && !lijst.some((c) => c.id === actieveColId)) {
        setActieveColId(lijst[0].id);
      } else if (lijst.length === 0) {
        setActieveColId('');
        setItems([]);
      }
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    } finally {
      setLaden(false);
    }
  }, [post, actieveColId]);

  const laadItems = useCallback(async () => {
    if (!actieveColId) {
      setItems([]);
      setAlleItems([]);
      return;
    }
    try {
      const [gefilterdRes, alleRes] = await Promise.all([
        post<{ ok: boolean; items: CmsItem[] }>('/api/owner/sitebouwer/cms/items/overzicht', {
          collectieId: actieveColId,
          status: statusFilter,
          zoek: zoekTekst.trim() || undefined,
        }),
        statusFilter !== 'alle' || zoekTekst.trim()
          ? post<{ ok: boolean; items: CmsItem[] }>('/api/owner/sitebouwer/cms/items/overzicht', {
              collectieId: actieveColId,
              status: 'alle',
            })
          : Promise.resolve(null),
      ]);
      const lijst = gefilterdRes.items || [];
      setItems(lijst);
      setAlleItems(alleRes ? alleRes.items || [] : lijst);
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    }
  }, [post, actieveColId, statusFilter, zoekTekst]);

  useEffect(() => {
    void laadCollecties();
  }, [laadCollecties]);

  useEffect(() => {
    void laadItems();
  }, [laadItems]);

  useEffect(() => {
    if (actieveCollectie) {
      setSchemaVelden(actieveCollectie.velden);
      setCollectieRechten(actieveCollectie.rechten || STANDAARD_CMS_RECHTEN);
      const v0 = actieveCollectie.velden[0]?.sleutel ?? '';
      const vSub = actieveCollectie.velden.find((f) => f.soort === 'rijk_tekst' || f.soort === 'richText' || f.sleutel === 'samenvatting')?.sleutel ?? '';
      const vImg = actieveCollectie.velden.find((f) => f.soort === 'afbeelding' || f.soort === 'mediaRef')?.sleutel ?? '';
      const vPrijs = actieveCollectie.velden.find((f) => f.soort === 'prijs')?.sleutel ?? '';
      setRepeaterTitel(actieveCollectie.naam);
      setRepeaterTitelVeld(v0);
      setRepeaterSubVeld(vSub);
      setRepeaterImgVeld(vImg);
      setRepeaterPrijsVeld(vPrijs);
    }
  }, [actieveCollectie]);

  const installeerVertical = async (verticalId: CmsVerticalId, overschrijf = false) => {
    setFout(null);
    setMelding(null);
    try {
      const res = await post<{ ok: boolean; collectie: CmsCollectie; items: CmsItem[] }>(
        '/api/owner/sitebouwer/cms/vertical/installeren',
        { verticalId, taal, overschrijf },
      );
      await laadCollecties();
      setActieveColId(res.collectie.id);
      setTab('items');
      setMelding(uk ? `Колекцію «${res.collectie.naam}» встановлено (${res.items.length} записів).` : `Collectie «${res.collectie.naam}» geïnstalleerd (${res.items.length} items).`);
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    }
  };

  const maakCollectieNu = async () => {
    if (!nieuweColNaam.trim()) return;
    setFout(null);
    try {
      const res = await post<{ ok: boolean; collectie: CmsCollectie }>('/api/owner/sitebouwer/cms/collecties/maken', {
        naam: nieuweColNaam.trim(),
        sleutel: normaliseerCmsSleutel(nieuweColSleutel || nieuweColNaam, 'collectie'),
        velden: [
          {
            id: maakId('fld'),
            sleutel: 'titel',
            label: uk ? 'Назва' : 'Titel',
            soort: 'tekst',
            verplicht: true,
          },
        ],
      });
      setNieuweColOpen(false);
      setNieuweColNaam('');
      setNieuweColSleutel('');
      await laadCollecties();
      setActieveColId(res.collectie.id);
      setTab('schema');
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    }
  };

  const voegVeldToe = () => {
    if (!nieuwVeldLabel.trim()) return;
    setFout(null);
    const opties = nieuwVeldSoort === 'keuze'
      ? nieuwVeldOpties.split(',').map((s) => s.trim()).filter(Boolean)
      : undefined;
    if (nieuwVeldSoort === 'keuze' && (!opties || opties.length === 0)) {
      setFout(uk ? 'Вкажіть хоча б один варіант через кому для списку вибору.' : 'Geef minstens één optie op (komma-gescheiden) voor een keuzelijst.');
      return;
    }
    const basisSleutel = normaliseerVeldSleutel(nieuwVeldLabel, `veld_${schemaVelden.length + 1}`);
    const bezetteSleutels = new Set(schemaVelden.map((f) => f.sleutel));
    let sleutel = basisSleutel;
    let teller = 2;
    while (bezetteSleutels.has(sleutel)) {
      sleutel = `${basisSleutel.slice(0, 42)}_${teller}`;
      teller += 1;
    }
    const veld: CmsVeld = {
      id: maakId('fld'),
      sleutel,
      label: nieuwVeldLabel.trim(),
      soort: nieuwVeldSoort,
      ...(opties ? { opties } : {}),
      ...(nieuwVeldSoort === 'referentie' || nieuwVeldSoort === 'meervoudige_referentie' || nieuwVeldSoort === 'reference' || nieuwVeldSoort === 'multiReference'
        ? { doelCollectie: normaliseerCmsSleutel(nieuwVeldDoel || 'collectie') }
        : {}),
      ...(nieuwVeldSoort === 'prijs' ? { valuta: 'EUR' } : {}),
    };
    setSchemaVelden((prev) => [...prev, veld]);
    setNieuwVeldLabel('');
    setNieuwVeldOpties('');
    setNieuwVeldDoel('');
  };

  const bewaarSchema = async () => {
    if (!actieveCollectie) return;
    setFout(null);
    try {
      const res = await post<{ ok: boolean; collectie: CmsCollectie }>('/api/owner/sitebouwer/cms/collecties/bewaren', {
        collectieId: actieveCollectie.id,
        verwachteVersie: actieveCollectie.versie,
        velden: schemaVelden,
        rechten: collectieRechten,
      });
      setCollecties((prev) => prev.map((c) => (c.id === res.collectie.id ? res.collectie : c)));
      setMelding(uk ? 'Схему та права доступу збережено.' : 'Collectieschema en rechten opgeslagen.');
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    }
  };

  const bewaarItemNu = async () => {
    if (!actieveCollectie) return;
    setFout(null);
    try {
      if (bewerkItemId) {
        const huidig = items.find((i) => i.id === bewerkItemId);
        if (!huidig) return;
        await post('/api/owner/sitebouwer/cms/items/bewaren', {
          collectieId: actieveCollectie.id,
          itemId: huidig.id,
          verwachteVersie: huidig.versie,
          waarden: itemWaarden,
        });
      } else {
        await post('/api/owner/sitebouwer/cms/items/maken', {
          collectieId: actieveCollectie.id,
          status: 'concept',
          waarden: itemWaarden,
        });
      }
      setBewerkItemId(null);
      setItemWaarden({});
      await laadItems();
      setMelding(uk ? 'Запис збережено як чернетку.' : 'Item opgeslagen als concept.');
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    }
  };

  const wisselPublicatie = async (itemIds: string[] | undefined, actie: 'publiceer' | 'depubliceer') => {
    if (!actieveCollectie) return;
    setFout(null);
    try {
      await post('/api/owner/sitebouwer/cms/items/publiceren', {
        collectieId: actieveCollectie.id,
        itemIds,
        actie,
      });
      await laadItems();
      setMelding(actie === 'publiceer' ? (uk ? 'Записи опубліковано.' : 'Items gepubliceerd.') : (uk ? 'Знято з публікації.' : 'Gedepubliceerd.'));
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    }
  };

  const importeerNu = async () => {
    if (!actieveCollectie || !importTekst.trim()) return;
    setFout(null);
    try {
      const res = await post<{ ok: boolean; aangemaakt: number; fouten: string[] }>(
        '/api/owner/sitebouwer/cms/items/importeren',
        { collectieId: actieveCollectie.id, formaat: importFormaat, inhoud: importTekst, standaardStatus: 'concept' },
      );
      await laadItems();
      setMelding(uk ? `Імпортовано: ${res.aangemaakt}. Помилок: ${res.fouten.length}.` : `Geïmporteerd: ${res.aangemaakt}. Fouten: ${res.fouten.length}.`);
      if (res.aangemaakt > 0) setImportTekst('');
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    }
  };

  const downloadExport = (formaat: 'csv' | 'json') => {
    if (!actieveCollectie) return;
    const bron = alleItems.length > 0 ? alleItems : items;
    const inhoud = formaat === 'csv' ? exporteerCmsCsv(actieveCollectie, bron) : exporteerCmsJson(actieveCollectie, bron);
    const blob = new Blob([inhoud], { type: formaat === 'csv' ? 'text/csv;charset=utf-8' : 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${actieveCollectie.sleutel}.${formaat}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  const huidigeBinding: CmsRepeaterBinding | null = actieveCollectie
    ? {
        id: maakId('rep'),
        collectieSleutel: actieveCollectie.sleutel,
        titel: repeaterTitel || actieveCollectie.naam,
        indeling: repeaterIndeling,
        kolommen: repeaterKolommen,
        limiet: repeaterLimiet,
        alleenGepubliceerd: true,
        veldMapping: {
          titelVeld: repeaterTitelVeld || undefined,
          subtekstVeld: repeaterSubVeld || undefined,
          afbeeldingVeld: repeaterImgVeld || undefined,
          prijsVeld: repeaterPrijsVeld || undefined,
        },
      }
    : null;

  const repeaterItemsBron = alleItems.length > 0 ? alleItems : items;
  const repeaterPreviewSrcDoc = actieveCollectie && huidigeBinding
    ? `<!DOCTYPE html><html lang="${taal}"><head><meta charset="utf-8"><style>body{margin:12px;font-family:system-ui,sans-serif;color:#0f172a;background:#fff}.sb-cms-kaart{border:1px solid #e2e8f0;border-radius:10px;padding:12px;display:grid;gap:6px}.sb-cms-badge{font-size:12px;color:#475569;font-weight:600}.sb-cms-titel{margin:0;font-size:16px}.sb-cms-tabel{width:100%;border-collapse:collapse}.sb-cms-tabel th,.sb-cms-tabel td{border:1px solid #e2e8f0;padding:6px 8px;text-align:left;font-size:13px}</style></head><body>${renderCmsRepeaterHtml(huidigeBinding, actieveCollectie, repeaterItemsBron, { taal, thema })}</body></html>`
    : '';

  return (
    <section className='sb-beheer'>
      <header className='sb-beheer-kop'>
        <div>
          <h2><Database size={20} /> {uk ? 'CMS-колекції та динамічні дані' : 'CMS-collecties & dynamische data'}</h2>
          <p>
            {uk
              ? 'Необмежені колекції й записи, 13 типів полів Blueprint, права доступу (publiek/lid/beheer), динамічні маршрути /{col}/{slug} і репітери.'
              : 'Onbeperkte collecties en items, 13 Blueprint-veldtypes, toegangsrechten (publiek/lid/beheer), dynamische routes /{col}/{slug} en repeaters.'}
          </p>
        </div>
        <div className='sb-boven-rechts'>
          <button type='button' className='sb-btn-ghost' onClick={() => setNieuweColOpen((v) => !v)}>
            <Plus size={15} /> {uk ? 'Нова колекція' : 'Nieuwe collectie'}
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

      {nieuweColOpen && (
        <div className='sb-nieuw-kaart'>
          <h3><Plus size={16} /> {uk ? 'Створити власну колекцію' : 'Eigen collectie aanmaken'}</h3>
          <div className='sb-insp-grid2'>
            <label className='sb-veld'>
              <span>{uk ? 'Назва колекції' : 'Collectienaam'}</span>
              <input value={nieuweColNaam} onChange={(e) => setNieuweColNaam(e.target.value)} placeholder={uk ? 'Наприклад: Команда' : 'Bijv. Teamleden'} />
            </label>
            <label className='sb-veld'>
              <span>{uk ? 'Системний ключ (латиницею)' : 'Sleutel'}</span>
              <input value={nieuweColSleutel} onChange={(e) => setNieuweColSleutel(e.target.value)} placeholder='team_leden' />
            </label>
          </div>
          <div className='sb-nieuw-acties'>
            <button type='button' className='secondary' onClick={() => setNieuweColOpen(false)}>{uk ? 'Скасувати' : 'Annuleren'}</button>
            <button type='button' className='primary' onClick={() => void maakCollectieNu()}>{uk ? 'Створити' : 'Aanmaken'}</button>
          </div>
        </div>
      )}

      <div className='sb-actiebalk'>
        {collecties.map((c) => (
          <button
            key={c.id}
            type='button'
            className={`sb-actie-btn ${c.id === actieveColId ? 'is-actief' : ''}`}
            onClick={() => setActieveColId(c.id)}
          >
            {c.naam} ({c.velden.length})
          </button>
        ))}
        <button type='button' className={`sb-actie-btn ${tab === 'verticalen' ? 'is-actief' : ''}`} onClick={() => setTab('verticalen')}>
          <Sparkles size={14} /> {uk ? '8 вертикалей Wix' : '8 Wix-presets'}
        </button>
      </div>

      {actieveCollectie && (
        <div className='sb-insp-tabs'>
          <button type='button' className={tab === 'items' ? 'is-actief' : ''} onClick={() => setTab('items')}>{uk ? 'Записи' : 'Items'}</button>
          <button type='button' className={tab === 'schema' ? 'is-actief' : ''} onClick={() => setTab('schema')}>{uk ? 'Схема полів' : 'Schema'}</button>
          <button type='button' className={tab === 'repeater' ? 'is-actief' : ''} onClick={() => setTab('repeater')}><LayoutGrid size={14} /> Repeater</button>
          <button type='button' className={tab === 'import' ? 'is-actief' : ''} onClick={() => setTab('import')}><Upload size={14} /> CSV / JSON</button>
        </div>
      )}

      {(tab === 'verticalen' || (!actieveCollectie && !laden)) && (
        <div className='sb-nieuw-kaart'>
          <h3><Sparkles size={16} /> {uk ? 'Встановлення готових вертикалей у 1 клік' : 'Kant-en-klare Wix-presets in 1 klik'}</h3>
          <div className='sb-sjabloon-rooster'>
            {CMS_VERTICALEN.map((ver) => {
              const bestaand = collecties.find((c) => c.sleutel === ver.sleutel);
              return (
                <div key={ver.id} className='sb-site-kaart'>
                  <strong>{ver.titel[taal]}</strong>
                  <p>{ver.omschrijving[taal]}</p>
                  {bestaand ? (
                    <div className='sb-site-kaart-acties'>
                      <button
                        type='button'
                        className='secondary'
                        onClick={() => { setActieveColId(bestaand.id); setTab('items'); }}
                      >
                        {uk ? 'Відкрити' : 'Openen'}
                      </button>
                      <button type='button' className='primary' onClick={() => void installeerVertical(ver.id, true)}>
                        <Rocket size={14} /> {uk ? 'Перевстановити' : 'Herinstalleren'}
                      </button>
                    </div>
                  ) : (
                    <button type='button' className='primary' onClick={() => void installeerVertical(ver.id, false)}>
                      <Rocket size={14} /> {uk ? 'Встановити в 1 клік' : 'In 1 klik installeren'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {tab === 'items' && actieveCollectie && (
        <div className='sb-nieuw-kaart'>
          <div className='sb-beheer-kop'>
            <h3>{actieveCollectie.naam} — {uk ? 'записи' : 'items'} ({items.length})</h3>
            <div className='sb-boven-rechts'>
              <input
                className='sb-zoek-invoer'
                value={zoekTekst}
                onChange={(e) => setZoekTekst(e.target.value)}
                placeholder={uk ? 'Пошук…' : 'Zoeken…'}
              />
              <select className='sb-actie-select' value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as CmsItemStatus | 'alle')}>
                <option value='alle'>{uk ? 'Усі статуси' : 'Alle statussen'}</option>
                <option value='concept'>{uk ? 'Чернетки' : 'Concept'}</option>
                <option value='gepubliceerd'>{uk ? 'Опубліковані' : 'Gepubliceerd'}</option>
              </select>
              <button type='button' className='sb-btn-pub' onClick={() => void wisselPublicatie(undefined, 'publiceer')}>
                <CheckCircle2 size={14} /> {uk ? 'Опублікувати всі' : 'Alles publiceren'}
              </button>
            </div>
          </div>

          <div className='sb-insp-veldengroep'>
            <h4>{bewerkItemId ? (uk ? 'Редагувати чернетку' : 'Concept bewerken') : (uk ? 'Новий запис' : 'Nieuw item')}</h4>
            <div className='sb-insp-grid2'>
              {actieveCollectie.velden.map((v) => {
                const val = itemWaarden[v.sleutel];
                const isRich = v.soort === 'rijk_tekst' || v.soort === 'richText';
                const isNum = v.soort === 'getal' || v.soort === 'prijs' || v.soort === 'number';
                const isDatum = v.soort === 'datum' || v.soort === 'dateTime';
                return (
                  <label key={v.id} className='sb-veld'>
                    <span>{v.label} ({cmsVeldLabel(v.soort, taal)}){v.verplicht ? ' *' : ''}</span>
                    {v.soort === 'boolean' ? (
                      <input
                        type='checkbox'
                        checked={Boolean(val)}
                        onChange={(e) => setItemWaarden((p) => ({ ...p, [v.sleutel]: e.target.checked }))}
                      />
                    ) : v.soort === 'keuze' ? (
                      <select
                        value={String(val ?? '')}
                        onChange={(e) => setItemWaarden((p) => ({ ...p, [v.sleutel]: e.target.value }))}
                      >
                        <option value=''>—</option>
                        {(v.opties || []).map((o) => <option key={o} value={o}>{o}</option>)}
                      </select>
                    ) : isRich || v.soort === 'json' ? (
                      <textarea
                        rows={2}
                        value={v.soort === 'json' && typeof val === 'object' && val !== null ? JSON.stringify(val) : String(val ?? '')}
                        onChange={(e) => setItemWaarden((p) => ({ ...p, [v.sleutel]: e.target.value }))}
                      />
                    ) : (
                      <input
                        type={isNum ? 'number' : isDatum ? 'date' : v.soort === 'email' ? 'email' : v.soort === 'url' ? 'url' : 'text'}
                        value={
                          Array.isArray(val)
                            ? val.join('; ')
                            : isDatum && typeof val === 'string' && /^\d{4}-\d{2}-\d{2}/.test(val)
                              ? val.slice(0, 10)
                              : String(val ?? '')
                        }
                        onChange={(e) => setItemWaarden((p) => ({ ...p, [v.sleutel]: e.target.value }))}
                      />
                    )}
                  </label>
                );
              })}
              <label className='sb-veld'>
                <span>{uk ? 'Доступ до запису' : 'Itemtoegang'}</span>
                <select
                  value={normaliseerCmsToegangNiveau(itemWaarden._toegang ?? 'publiek')}
                  onChange={(e) => setItemWaarden((p) => ({ ...p, _toegang: e.target.value as CmsToegangsNiveau }))}
                >
                  <option value='publiek'>{uk ? 'Публічний (publiek)' : 'Publiek'}</option>
                  <option value='lid'>{uk ? 'Учасники (lid)' : 'Alleen leden (lid)'}</option>
                  <option value='beheer'>{uk ? 'Лише власник (beheer)' : 'Alleen beheer'}</option>
                </select>
              </label>
            </div>
            <div className='sb-nieuw-acties'>
              {bewerkItemId && (
                <button type='button' className='secondary' onClick={() => { setBewerkItemId(null); setItemWaarden({}); }}>
                  {uk ? 'Скасувати' : 'Annuleren'}
                </button>
              )}
              <button type='button' className='primary' onClick={() => void bewaarItemNu()}>
                <Plus size={14} /> {bewerkItemId ? (uk ? 'Зберегти чернетку' : 'Concept opslaan') : (uk ? 'Додати запис' : 'Item toevoegen')}
              </button>
            </div>
          </div>

          <div className='sb-sites-rooster'>
            {items.map((it) => {
              const eersteVeld = actieveCollectie.velden[0]?.sleutel;
              const kop = eersteVeld ? String(it.waarden[eersteVeld] ?? it.slug) : it.slug;
              return (
                <article key={it.id} className='sb-site-kaart'>
                  <div className='sb-site-kaart-kop'>
                    <div>
                      <strong>{kop || it.slug}</strong>
                      <code>/{actieveCollectie.sleutel}/{it.slug}</code>
                    </div>
                    <span className={`sb-status-pil is-${it.status}`}>
                      {it.status === 'gepubliceerd' ? (uk ? 'Опубліковано' : 'Gepubliceerd') : (uk ? 'Чернетка' : 'Concept')}
                    </span>
                  </div>
                  <div className='sb-site-kaart-acties'>
                    <button
                      type='button'
                      className='secondary'
                      onClick={() => { setBewerkItemId(it.id); setItemWaarden(it.waarden); }}
                    >
                      {uk ? 'Змінити' : 'Bewerken'}
                    </button>
                    <button
                      type='button'
                      className='sb-btn-ghost'
                      onClick={() => void wisselPublicatie([it.id], it.status === 'gepubliceerd' ? 'depubliceer' : 'publiceer')}
                    >
                      {it.status === 'gepubliceerd' ? (uk ? 'У чернетку' : 'Naar concept') : (uk ? 'Опублікувати' : 'Publiceren')}
                    </button>
                    <button
                      type='button'
                      className='secondary'
                      title={uk ? 'Видалити' : 'Verwijderen'}
                      onClick={async () => {
                        setFout(null);
                        try {
                          await post('/api/owner/sitebouwer/cms/items/verwijderen', { collectieId: actieveCollectie.id, itemId: it.id });
                          await laadItems();
                        } catch (err) {
                          setFout(err instanceof Error ? err.message : String(err));
                        }
                      }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}

      {tab === 'schema' && actieveCollectie && (
        <div className='sb-nieuw-kaart'>
          <h3>{uk ? 'Конструктор схеми полів (13 типів Blueprint) та права доступу' : 'Schemabouwer (13 Blueprint-types) & rechten'}</h3>
          <div className='sb-insp-grid2'>
            <label className='sb-veld'>
              <span>{uk ? 'Право перегляду колекції' : 'Leesrecht collectie'}</span>
              <select
                value={normaliseerCmsToegangNiveau(collectieRechten.lezen)}
                onChange={(e) => setCollectieRechten((p) => ({ ...p, lezen: e.target.value as CmsRechten['lezen'] }))}
              >
                <option value='publiek'>{uk ? 'Публічний (publiek)' : 'Publiek'}</option>
                <option value='lid'>{uk ? 'Лише авторизовані (lid)' : 'Alleen leden (lid)'}</option>
                <option value='beheer'>{uk ? 'Лише адміністратор (beheer)' : 'Alleen beheer'}</option>
              </select>
            </label>
            <label className='sb-veld'>
              <span>{uk ? 'Право створення записів' : 'Aanmaakrecht'}</span>
              <select
                value={normaliseerCmsToegangNiveau(collectieRechten.aanmaken)}
                onChange={(e) => setCollectieRechten((p) => ({ ...p, aanmaken: e.target.value as CmsRechten['aanmaken'] }))}
              >
                <option value='beheer'>{uk ? 'Лише адміністратор (beheer)' : 'Alleen beheer'}</option>
                <option value='lid'>{uk ? 'Учасники (lid)' : 'Leden (lid)'}</option>
                <option value='publiek'>{uk ? 'Публічно (publiek)' : 'Publiek'}</option>
              </select>
            </label>
          </div>
          <div className='sb-insp-veldengroep'>
            {schemaVelden.map((v, idx) => (
              <div key={v.id} className='sb-revisie-rij'>
                <div>
                  <strong>{v.label}</strong>
                  <small>{v.sleutel} · {cmsVeldLabel(v.soort, taal)} ({v.soort}) {v.verplicht ? '· *' : ''}</small>
                </div>
                <div className='sb-boven-rechts'>
                  <label className='sb-check'>
                    <input
                      type='checkbox'
                      checked={Boolean(v.verplicht)}
                      onChange={(e) => setSchemaVelden((prev) => prev.map((x, i) => (i === idx ? { ...x, verplicht: e.target.checked } : x)))}
                    />
                    <span>{uk ? 'Обов’язкове' : 'Verplicht'}</span>
                  </label>
                  <button
                    type='button'
                    className='secondary'
                    onClick={() => setSchemaVelden((prev) => prev.filter((_, i) => i !== idx))}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className='sb-insp-grid2'>
            <label className='sb-veld'>
              <span>{uk ? 'Назва нового поля' : 'Veldlabel'}</span>
              <input value={nieuwVeldLabel} onChange={(e) => setNieuwVeldLabel(e.target.value)} />
            </label>
            <label className='sb-veld'>
              <span>{uk ? 'Тип поля' : 'Veldtype'}</span>
              <select value={nieuwVeldSoort} onChange={(e) => setNieuwVeldSoort(e.target.value as CmsVeldSoortElke)}>
                <optgroup label={uk ? 'Blueprint v2 (13 типів)' : 'Blueprint v2 (13 types)'}>
                  {CMS_VELD_SOORTEN_V2.map((s) => (
                    <option key={s} value={s}>{CMS_VELD_LABELS_V2[s][taal]} ({s})</option>
                  ))}
                </optgroup>
                <optgroup label={uk ? 'Класичні v1 (11 типів)' : 'Klassiek v1 (11 types)'}>
                  {CMS_VELD_SOORTEN.map((s) => (
                    <option key={s} value={s}>{cmsVeldLabel(s, taal)} ({s})</option>
                  ))}
                </optgroup>
              </select>
            </label>
            {nieuwVeldSoort === 'keuze' && (
              <label className='sb-veld'>
                <span>{uk ? 'Варіанти через кому' : 'Opties (komma-gescheiden)'}</span>
                <input value={nieuwVeldOpties} onChange={(e) => setNieuwVeldOpties(e.target.value)} placeholder='a, b, c' />
              </label>
            )}
            {(nieuwVeldSoort === 'referentie' || nieuwVeldSoort === 'meervoudige_referentie' || nieuwVeldSoort === 'reference' || nieuwVeldSoort === 'multiReference') && (
              <label className='sb-veld'>
                <span>{uk ? 'Ключ цільової колекції' : 'Doelcollectie-sleutel'}</span>
                <input value={nieuwVeldDoel} onChange={(e) => setNieuwVeldDoel(e.target.value)} placeholder='winkel_producten' />
              </label>
            )}
          </div>
          <div className='sb-nieuw-acties'>
            <button type='button' className='secondary' onClick={voegVeldToe}><Plus size={14} /> {uk ? 'Додати поле' : 'Veld toevoegen'}</button>
            <button type='button' className='primary' onClick={() => void bewaarSchema()}>{uk ? 'Зберегти схему' : 'Schema opslaan'}</button>
          </div>
        </div>
      )}

      {tab === 'repeater' && actieveCollectie && huidigeBinding && (
        <div className='sb-nieuw-kaart'>
          <h3><LayoutGrid size={16} /> {uk ? 'Конфігуратор Repeater' : 'Repeater-configurator'}</h3>
          <div className='sb-insp-grid2'>
            <label className='sb-veld'>
              <span>{uk ? 'Макет' : 'Indeling'}</span>
              <select value={repeaterIndeling} onChange={(e) => setRepeaterIndeling(e.target.value as CmsRepeaterBinding['indeling'])}>
                <option value='rooster'>{uk ? 'Сітка' : 'Rooster'}</option>
                <option value='kaarten'>{uk ? 'Картки' : 'Kaarten'}</option>
                <option value='lijst'>{uk ? 'Список' : 'Lijst'}</option>
                <option value='tabel'>{uk ? 'Таблиця' : 'Tabel'}</option>
              </select>
            </label>
            <label className='sb-veld'>
              <span>{uk ? 'Колонки' : 'Kolommen'}</span>
              <input type='number' min={1} max={4} value={repeaterKolommen} onChange={(e) => setRepeaterKolommen(Number(e.target.value) || 3)} />
            </label>
            <label className='sb-veld'>
              <span>{uk ? 'Ліміт записів' : 'Limiet'}</span>
              <input type='number' min={1} value={repeaterLimiet} onChange={(e) => setRepeaterLimiet(Number(e.target.value) || 12)} />
            </label>
            <label className='sb-veld'>
              <span>{uk ? 'Поле заголовка' : 'Titelveld'}</span>
              <select value={repeaterTitelVeld} onChange={(e) => setRepeaterTitelVeld(e.target.value)}>
                <option value=''>—</option>
                {actieveCollectie.velden.map((v) => <option key={v.id} value={v.sleutel}>{v.label}</option>)}
              </select>
            </label>
          </div>
          <div>
            <small><Eye size={13} /> {uk ? 'Попередній перегляд (тільки опубліковані записи):' : 'Voorbeeld (alleen gepubliceerde items):'}</small>
            <iframe
              sandbox=''
              title='CMS Repeater Preview'
              className='sb-zandbak-frame'
              style={{ minHeight: 240, border: '1px solid var(--line)', borderRadius: 8 }}
              srcDoc={repeaterPreviewSrcDoc}
            />
          </div>
          {onPlaatsRepeater && (
            <div className='sb-nieuw-acties'>
              <button type='button' className='primary' onClick={() => onPlaatsRepeater(huidigeBinding, actieveCollectie, repeaterItemsBron)}>
                <Plus size={14} /> {uk ? 'Додати Repeater на сторінку' : 'Repeater op pagina plaatsen'}
              </button>
            </div>
          )}
        </div>
      )}

      {tab === 'import' && actieveCollectie && (
        <div className='sb-nieuw-kaart'>
          <h3><Upload size={16} /> {uk ? 'Імпорт та експорт (CSV / JSON)' : 'Import & export (CSV / JSON)'}</h3>
          <div className='sb-site-kaart-acties'>
            <button type='button' className='secondary' onClick={() => downloadExport('csv')}>
              <Download size={14} /> {uk ? 'Експорт CSV (безпечний)' : 'CSV exporteren'}
            </button>
            <button type='button' className='secondary' onClick={() => downloadExport('json')}>
              <Download size={14} /> {uk ? 'Експорт JSON' : 'JSON exporteren'}
            </button>
          </div>
          <label className='sb-veld'>
            <span>{uk ? 'Формат імпорту' : 'Importformaat'}</span>
            <select value={importFormaat} onChange={(e) => setImportFormaat(e.target.value === 'json' ? 'json' : 'csv')}>
              <option value='csv'>CSV</option>
              <option value='json'>JSON</option>
            </select>
          </label>
          <label className='sb-veld'>
            <span>{uk ? 'Вставте CSV або JSON' : 'Plak CSV of JSON'}</span>
            <textarea rows={6} value={importTekst} onChange={(e) => setImportTekst(e.target.value)} />
          </label>
          <div className='sb-nieuw-acties'>
            <button type='button' className='primary' onClick={() => void importeerNu()}>
              <Upload size={14} /> {uk ? 'Імпортувати записи' : 'Items importeren'}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
