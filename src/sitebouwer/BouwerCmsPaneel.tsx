// SITEBOUWER-002 / SITEBOUWER-008 — панель керування безлімітними CMS-колекціями (16 типів полів),
// динамічними маршрутами, правами доступу, рушієм Блогу з модерацією коментарів, CSV/JSON та репітерами.
import { useCallback, useEffect, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Database,
  Download,
  Eye,
  LayoutGrid,
  MessageSquare,
  Plus,
  Rocket,
  Rss,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { api } from '../platform/client';
import {
  berekenLeestijdMinuten,
  genereerBlogAtomXml,
  genereerBlogRssXml,
  renderBlogBerichtHtml,
  renderBlogOverzichtHtml,
  type BlogBericht,
  type BlogBerichtStatus,
  type BlogReactie,
  type BlogReactieStatus,
} from '../../shared/sitebouwer-blog-en-formulieren-v2';
import {
  CMS_VELD_LABELS,
  CMS_VELD_SOORTEN,
  CMS_VERTICALEN,
  exporteerCmsCsv,
  exporteerCmsJson,
  normaliseerCmsSleutel,
  normaliseerDynamischeRoute,
  normaliseerVeldSleutel,
  renderCmsRepeaterHtml,
  type CmsCollectie,
  type CmsItem,
  type CmsItemStatus,
  type CmsRechten,
  type CmsRepeaterBinding,
  type CmsVeld,
  type CmsVeldSoort,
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

type CmsTab = 'items' | 'schema' | 'verticalen' | 'repeater' | 'import' | 'blog';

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

  // Редагування схеми полів, динамічного маршруту і прав доступу
  const [schemaVelden, setSchemaVelden] = useState<CmsVeld[]>([]);
  const [schemaRoute, setSchemaRoute] = useState('');
  const [schemaRechten, setSchemaRechten] = useState<CmsRechten>({
    lezen: 'iedereen',
    aanmaken: 'eigenaar',
    bewerken: 'eigenaar',
    verwijderen: 'eigenaar',
  });
  const [nieuwVeldLabel, setNieuwVeldLabel] = useState('');
  const [nieuwVeldSoort, setNieuwVeldSoort] = useState<CmsVeldSoort>('tekst');
  const [nieuwVeldOpties, setNieuwVeldOpties] = useState('');
  const [nieuwVeldDoel, setNieuwVeldDoel] = useState('');

  // Вбудований двигун Блогу (SB-VNEXT-49)
  const [blogBerichten, setBlogBerichten] = useState<BlogBericht[]>([]);
  const [blogReacties, setBlogReacties] = useState<BlogReactie[]>([]);
  const [bewerkBlogId, setBewerkBlogId] = useState<string | null>(null);
  const [bewerkBlogVersie, setBewerkBlogVersie] = useState<number>(1);
  const [blogTitel, setBlogTitel] = useState('');
  const [blogSlug, setBlogSlug] = useState('');
  const [blogCategorie, setBlogCategorie] = useState('');
  const [blogTags, setBlogTags] = useState('');
  const [blogAuteur, setBlogAuteur] = useState('');
  const [blogOmslag, setBlogOmslag] = useState('');
  const [blogSamenvatting, setBlogSamenvatting] = useState('');
  const [blogInhoud, setBlogInhoud] = useState('');
  const [blogStatus, setBlogStatus] = useState<BlogBerichtStatus>('concept');
  const [reactieStatusFilter, setReactieStatusFilter] = useState<BlogReactieStatus | 'alle'>('alle');
  const [blogVoorbeeldOpen, setBlogVoorbeeldOpen] = useState(false);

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

  const laadBlog = useCallback(async () => {
    try {
      const res = await post<{ ok: boolean; berichten: BlogBericht[]; reacties: BlogReactie[] }>(
        '/api/owner/sitebouwer/cms/blog/overzicht',
      );
      setBlogBerichten(res.berichten || []);
      setBlogReacties(res.reacties || []);
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    }
  }, [post]);

  useEffect(() => {
    void laadCollecties();
  }, [laadCollecties]);

  useEffect(() => {
    void laadItems();
  }, [laadItems]);

  useEffect(() => {
    if (tab === 'blog') void laadBlog();
  }, [tab, laadBlog]);

  useEffect(() => {
    if (actieveCollectie) {
      setSchemaVelden(actieveCollectie.velden);
      setSchemaRoute(actieveCollectie.dynamischeRoute || '');
      setSchemaRechten(actieveCollectie.rechten);
      const v0 = actieveCollectie.velden[0]?.sleutel ?? '';
      const vSub = actieveCollectie.velden.find((f) => f.soort === 'rijk_tekst' || f.sleutel === 'samenvatting')?.sleutel ?? '';
      const vImg = actieveCollectie.velden.find((f) => f.soort === 'afbeelding')?.sleutel ?? '';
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
      ...(nieuwVeldSoort === 'referentie' || nieuwVeldSoort === 'meervoudige_referentie'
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
        dynamischeRoute: normaliseerDynamischeRoute(schemaRoute),
        rechten: schemaRechten,
        velden: schemaVelden,
      });
      setCollecties((prev) => prev.map((c) => (c.id === res.collectie.id ? res.collectie : c)));
      setMelding(uk ? 'Схему колекції, маршрут і права доступу збережено.' : 'Collectieschema, route en rechten opgeslagen.');
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    }
  };

  const resetBlogForm = () => {
    setBewerkBlogId(null);
    setBewerkBlogVersie(1);
    setBlogTitel('');
    setBlogSlug('');
    setBlogCategorie('');
    setBlogTags('');
    setBlogAuteur('');
    setBlogOmslag('');
    setBlogSamenvatting('');
    setBlogInhoud('');
    setBlogStatus('concept');
  };

  const bewaarBlogPost = async () => {
    if (!blogTitel.trim()) {
      setFout(uk ? 'Вкажіть заголовок статті.' : 'Geef een artikeltitel op.');
      return;
    }
    setFout(null);
    setMelding(null);
    try {
      await post<{ ok: boolean; bericht: BlogBericht }>('/api/owner/sitebouwer/cms/blog/bewaren', {
        ...(bewerkBlogId ? { berichtId: bewerkBlogId, verwachteVersie: bewerkBlogVersie } : {}),
        titel: blogTitel.trim(),
        slug: blogSlug.trim() || undefined,
        categorie: blogCategorie.trim(),
        tags: blogTags.split(/[;,]/).map((s) => s.trim()).filter(Boolean),
        auteurNaam: blogAuteur.trim(),
        omslagMediaUrl: blogOmslag.trim(),
        samenvatting: blogSamenvatting.trim(),
        inhoudHtml: blogInhoud,
        status: blogStatus,
      });
      resetBlogForm();
      await laadBlog();
      setMelding(uk ? 'Статтю блогу збережено.' : 'Blogartikel opgeslagen.');
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    }
  };

  const modereerReactie = async (reactieId: string, status: BlogReactieStatus) => {
    setFout(null);
    try {
      await post('/api/owner/sitebouwer/cms/blog/reacties/modereren', { reactieId, status });
      await laadBlog();
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    }
  };

  const downloadBlogFeed = (formaat: 'rss' | 'atom') => {
    const inhoud = formaat === 'atom'
      ? genereerBlogAtomXml({ siteTitel: 'Блог сайту', siteUrl: window.location.origin, taal, berichten: blogBerichten })
      : genereerBlogRssXml({ siteTitel: 'Блог сайту', siteUrl: window.location.origin, taal, berichten: blogBerichten });
    const blob = new Blob([inhoud], { type: 'application/xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `blog-${formaat}.xml`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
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

  const blogPreviewSrcDoc = (() => {
    const geselecteerd = bewerkBlogId ? blogBerichten.find((b) => b.id === bewerkBlogId) : null;
    const htmlInhoud = geselecteerd
      ? renderBlogBerichtHtml(geselecteerd, blogReacties, { taal, thema, voorbeeldModus: true })
      : renderBlogOverzichtHtml(blogBerichten, { taal, thema, voorbeeldModus: true });
    return `<!DOCTYPE html><html lang="${taal}"><head><meta charset="utf-8"><style>body{margin:14px;font-family:system-ui,sans-serif;color:#0f172a;background:#fff}.sb-blog-rooster{display:grid;gap:14px}.sb-blog-kaart,.sb-blog-artikel{border:1px solid #e2e8f0;border-radius:10px;padding:14px;display:grid;gap:8px}.sb-blog-meta{display:flex;flex-wrap:wrap;gap:10px;font-size:12px;color:#475569}.sb-blog-tags{display:flex;flex-wrap:wrap;gap:6px}.sb-blog-tag,.sb-blog-cat{padding:2px 8px;border-radius:999px;background:#f1f5f9;font-size:12px}.sb-blog-omslag,.sb-blog-artikel-omslag{max-width:100%;max-height:220px;object-fit:cover;border-radius:8px}</style></head><body>${htmlInhoud}</body></html>`;
  })();

  const gefilterdeReacties = blogReacties.filter((r) => reactieStatusFilter === 'alle' || r.status === reactieStatusFilter);

  return (
    <section className='sb-beheer'>
      <header className='sb-beheer-kop'>
        <div>
          <h2><Database size={20} /> {uk ? 'Безлімітна CMS, динаміка та Блог' : 'Onbeperkt CMS, dynamiek & Blog'}</h2>
          <p>
            {uk
              ? 'Створюйте необмежені колекції (16 типів полів), налаштовуйте динамічні сторінки, права доступу та повноцінний Блог із модерацією коментарів.'
              : 'Maak onbeperkte collecties (16 veldtypes), configureer dynamische routes, toegangsrechten en het volledige Blog-systeem met reacties.'}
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
          <Sparkles size={14} /> {uk ? '8 галузевих пресетів' : '8 branchepresets'}
        </button>
        <button type='button' className={`sb-actie-btn ${tab === 'blog' ? 'is-actief' : ''}`} onClick={() => setTab('blog')}>
          <BookOpen size={14} /> {uk ? 'Блог і коментарі' : 'Blog & reacties'}
        </button>
      </div>

      {actieveCollectie && tab !== 'blog' && (
        <div className='sb-insp-tabs'>
          <button type='button' className={tab === 'items' ? 'is-actief' : ''} onClick={() => setTab('items')}>{uk ? 'Записи' : 'Items'}</button>
          <button type='button' className={tab === 'schema' ? 'is-actief' : ''} onClick={() => setTab('schema')}>{uk ? 'Схема полів (16)' : 'Schema (16)'}</button>
          <button type='button' className={tab === 'repeater' ? 'is-actief' : ''} onClick={() => setTab('repeater')}><LayoutGrid size={14} /> {uk ? 'Повторювач' : 'Repeater'}</button>
          <button type='button' className={tab === 'import' ? 'is-actief' : ''} onClick={() => setTab('import')}><Upload size={14} /> CSV / JSON</button>
        </div>
      )}

      {(tab === 'verticalen' || (!actieveCollectie && !laden && tab !== 'blog')) && (
        <div className='sb-nieuw-kaart'>
          <h3><Sparkles size={16} /> {uk ? 'Встановлення готових вертикалей у 1 клік' : 'Kant-en-klare branchepresets in 1 klik'}</h3>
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
                return (
                  <label key={v.id} className='sb-veld'>
                    <span>{v.label} ({CMS_VELD_LABELS[v.soort][taal]}){v.verplicht ? ' *' : ''}</span>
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
                    ) : v.soort === 'rijk_tekst' ? (
                      <textarea
                        rows={2}
                        value={String(val ?? '')}
                        onChange={(e) => setItemWaarden((p) => ({ ...p, [v.sleutel]: e.target.value }))}
                      />
                    ) : v.soort === 'galerij' ? (
                      <textarea
                        rows={2}
                        placeholder={uk ? 'Адреси зображень через крапку з комою (;)' : 'Afbeeldingsadressen gescheiden door ;'}
                        value={Array.isArray(val) ? val.join('; ') : String(val ?? '')}
                        onChange={(e) => setItemWaarden((p) => ({ ...p, [v.sleutel]: e.target.value }))}
                      />
                    ) : v.soort === 'json' ? (
                      <textarea
                        rows={3}
                        placeholder='{"sleutel": "waarde"}'
                        value={typeof val === 'object' && val !== null ? JSON.stringify(val, null, 2) : String(val ?? '')}
                        onChange={(e) => setItemWaarden((p) => ({ ...p, [v.sleutel]: e.target.value }))}
                      />
                    ) : (
                      <input
                        type={
                          v.soort === 'getal' || v.soort === 'prijs'
                            ? 'number'
                            : v.soort === 'datum'
                              ? 'date'
                              : v.soort === 'datum_tijd'
                                ? 'datetime-local'
                                : v.soort === 'email'
                                  ? 'email'
                                  : v.soort === 'url'
                                    ? 'url'
                                    : 'text'
                        }
                        value={
                          Array.isArray(val)
                            ? val.join('; ')
                            : v.soort === 'datum' && typeof val === 'string' && /^\d{4}-\d{2}-\d{2}/.test(val)
                              ? val.slice(0, 10)
                              : v.soort === 'datum_tijd' && typeof val === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(val)
                                ? val.slice(0, 16)
                                : String(val ?? '')
                        }
                        onChange={(e) => setItemWaarden((p) => ({ ...p, [v.sleutel]: e.target.value }))}
                      />
                    )}
                  </label>
                );
              })}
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
                      <code>{it.slug}</code>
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
          <h3>{uk ? 'Конструктор схеми полів (16 типів)' : 'Schemabouwer (16 veldtypes)'}</h3>
          <div className='sb-insp-grid2'>
            <label className='sb-veld'>
              <span>{uk ? 'Шаблон динамічного маршруту' : 'Dynamische route'}</span>
              <input
                value={schemaRoute}
                onChange={(e) => setSchemaRoute(e.target.value)}
                placeholder={`/${actieveCollectie.sleutel}/{slug}`}
              />
            </label>
            <label className='sb-veld'>
              <span><ShieldCheck size={13} /> {uk ? 'Хто може читати' : 'Leestoegang'}</span>
              <select
                value={schemaRechten.lezen}
                onChange={(e) => setSchemaRechten((r) => ({ ...r, lezen: e.target.value as CmsRechten['lezen'] }))}
              >
                <option value='iedereen'>{uk ? 'Усі відвідувачі' : 'Iedereen'}</option>
                <option value='ingelogd'>{uk ? 'Авторизовані користувачі' : 'Ingelogde gebruikers'}</option>
                <option value='eigenaar'>{uk ? 'Лише власник' : 'Alleen eigenaar'}</option>
              </select>
            </label>
            <label className='sb-veld'>
              <span>{uk ? 'Хто може створювати записи' : 'Aanmaakrechten'}</span>
              <select
                value={schemaRechten.aanmaken}
                onChange={(e) => setSchemaRechten((r) => ({ ...r, aanmaken: e.target.value as CmsRechten['aanmaken'] }))}
              >
                <option value='eigenaar'>{uk ? 'Лише власник' : 'Alleen eigenaar'}</option>
                <option value='ingelogd'>{uk ? 'Авторизовані користувачі' : 'Ingelogde gebruikers'}</option>
                <option value='iedereen'>{uk ? 'Усі відвідувачі' : 'Iedereen'}</option>
              </select>
            </label>
            <label className='sb-veld'>
              <span>{uk ? 'Хто може редагувати' : 'Bewerkrechten'}</span>
              <select
                value={schemaRechten.bewerken}
                onChange={(e) => setSchemaRechten((r) => ({ ...r, bewerken: e.target.value as CmsRechten['bewerken'] }))}
              >
                <option value='eigenaar'>{uk ? 'Лише власник' : 'Alleen eigenaar'}</option>
                <option value='auteur'>{uk ? 'Власник і автор' : 'Eigenaar & auteur'}</option>
                <option value='ingelogd'>{uk ? 'Авторизовані користувачі' : 'Ingelogde gebruikers'}</option>
              </select>
            </label>
          </div>
          <div className='sb-insp-veldengroep'>
            {schemaVelden.map((v, idx) => (
              <div key={v.id} className='sb-revisie-rij'>
                <div>
                  <strong>{v.label}</strong>
                  <small>{v.sleutel} · {CMS_VELD_LABELS[v.soort][taal]} {v.verplicht ? '· *' : ''}</small>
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
              <select value={nieuwVeldSoort} onChange={(e) => setNieuwVeldSoort(e.target.value as CmsVeldSoort)}>
                {CMS_VELD_SOORTEN.map((s) => (
                  <option key={s} value={s}>{CMS_VELD_LABELS[s][taal]}</option>
                ))}
              </select>
            </label>
            {nieuwVeldSoort === 'keuze' && (
              <label className='sb-veld'>
                <span>{uk ? 'Варіанти через кому' : 'Opties (komma-gescheiden)'}</span>
                <input value={nieuwVeldOpties} onChange={(e) => setNieuwVeldOpties(e.target.value)} placeholder='a, b, c' />
              </label>
            )}
            {(nieuwVeldSoort === 'referentie' || nieuwVeldSoort === 'meervoudige_referentie') && (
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
              <input type='number' min={1} max={50} value={repeaterLimiet} onChange={(e) => setRepeaterLimiet(Number(e.target.value) || 12)} />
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

      {tab === 'blog' && (
        <div className='sb-nieuw-kaart'>
          <div className='sb-beheer-kop'>
            <h3><BookOpen size={16} /> {uk ? 'Блог сайту: статті, RSS/Atom і модерація коментарів' : 'Siteblog: berichten, RSS/Atom en reactiemoderatie'}</h3>
            <div className='sb-boven-rechts'>
              <button type='button' className='secondary' onClick={() => setBlogVoorbeeldOpen((v) => !v)}>
                <Eye size={14} /> {uk ? 'Перегляд блогу' : 'Blogvoorbeeld'}
              </button>
              <button type='button' className='secondary' onClick={() => downloadBlogFeed('rss')}>
                <Rss size={14} /> RSS 2.0
              </button>
              <button type='button' className='secondary' onClick={() => downloadBlogFeed('atom')}>
                <Rss size={14} /> Atom
              </button>
            </div>
          </div>

          {blogVoorbeeldOpen && (
            <iframe
              sandbox=''
              title='Blog Preview'
              className='sb-zandbak-frame'
              style={{ minHeight: 280, border: '1px solid var(--line)', borderRadius: 8 }}
              srcDoc={blogPreviewSrcDoc}
            />
          )}

          <div className='sb-insp-veldengroep'>
            <h4>{bewerkBlogId ? (uk ? 'Редагувати статтю' : 'Artikel bewerken') : (uk ? 'Нова стаття блогу' : 'Nieuw blogartikel')}</h4>
            <div className='sb-insp-grid2'>
              <label className='sb-veld'>
                <span>{uk ? 'Заголовок статті *' : 'Artikeltitel *'}</span>
                <input value={blogTitel} onChange={(e) => setBlogTitel(e.target.value)} placeholder={uk ? 'Наприклад: Як вибрати палітру сайту' : 'Bijv. Een merkpalet kiezen'} />
              </label>
              <label className='sb-veld'>
                <span>{uk ? 'Коротке посилання (адреса)' : 'Kort adres (slug)'}</span>
                <input value={blogSlug} onChange={(e) => setBlogSlug(e.target.value)} placeholder='yak-vybraty-palitru' />
              </label>
              <label className='sb-veld'>
                <span>{uk ? 'Рубрика' : 'Categorie'}</span>
                <input value={blogCategorie} onChange={(e) => setBlogCategorie(e.target.value)} placeholder={uk ? 'Поради' : 'Tips'} />
              </label>
              <label className='sb-veld'>
                <span>{uk ? 'Мітки (через кому)' : 'Labels (komma-gescheiden)'}</span>
                <input value={blogTags} onChange={(e) => setBlogTags(e.target.value)} placeholder='дизайн, бренд, поради' />
              </label>
              <label className='sb-veld'>
                <span>{uk ? 'Автор' : 'Auteur'}</span>
                <input value={blogAuteur} onChange={(e) => setBlogAuteur(e.target.value)} placeholder={uk ? 'Редакція' : 'Redactie'} />
              </label>
              <label className='sb-veld'>
                <span>{uk ? 'Зображення обкладинки' : 'Omslagafbeelding'}</span>
                <input value={blogOmslag} onChange={(e) => setBlogOmslag(e.target.value)} placeholder='https://...' />
              </label>
              <label className='sb-veld'>
                <span>{uk ? 'Стан публікації' : 'Publicatiestatus'}</span>
                <select value={blogStatus} onChange={(e) => setBlogStatus(e.target.value === 'gepubliceerd' ? 'gepubliceerd' : 'concept')}>
                  <option value='concept'>{uk ? 'Чернетка' : 'Concept'}</option>
                  <option value='gepubliceerd'>{uk ? 'Опубліковано' : 'Gepubliceerd'}</option>
                </select>
              </label>
              <div className='sb-veld'>
                <span>{uk ? 'Розрахунковий час читання' : 'Geschatte leestijd'}</span>
                <strong>{berekenLeestijdMinuten(blogInhoud)} {uk ? 'хв' : 'min'}</strong>
              </div>
            </div>
            <label className='sb-veld'>
              <span>{uk ? 'Короткий опис' : 'Samenvatting'}</span>
              <input value={blogSamenvatting} onChange={(e) => setBlogSamenvatting(e.target.value)} />
            </label>
            <label className='sb-veld'>
              <span>{uk ? 'Текст статті (HTML безпечно очищується)' : 'Artikelinhoud (HTML wordt gesaneerd)'}</span>
              <textarea rows={5} value={blogInhoud} onChange={(e) => setBlogInhoud(e.target.value)} />
            </label>
            <div className='sb-nieuw-acties'>
              {bewerkBlogId && (
                <button type='button' className='secondary' onClick={resetBlogForm}>
                  {uk ? 'Скасувати' : 'Annuleren'}
                </button>
              )}
              <button type='button' className='primary' onClick={() => void bewaarBlogPost()}>
                <Plus size={14} /> {bewerkBlogId ? (uk ? 'Оновити статтю' : 'Artikel bijwerken') : (uk ? 'Зберегти статтю' : 'Artikel opslaan')}
              </button>
            </div>
          </div>

          <div className='sb-blog-lijst'>
            <h4>{uk ? 'Статті блогу' : 'Blogartikelen'} ({blogBerichten.length})</h4>
            <div className='sb-sites-rooster'>
              {blogBerichten.map((b) => (
                <article key={b.id} className='sb-site-kaart sb-blog-kaart'>
                  <div className='sb-site-kaart-kop'>
                    <div>
                      <strong>{b.titel}</strong>
                      <code>/bericht/{b.slug}</code>
                    </div>
                    <span className={`sb-status-pil is-${b.status}`}>
                      {b.status === 'gepubliceerd' ? (uk ? 'Опубліковано' : 'Gepubliceerd') : (uk ? 'Чернетка' : 'Concept')}
                    </span>
                  </div>
                  <small>
                    {b.categorie ? `${b.categorie} · ` : ''}{b.leestijdMin} {uk ? 'хв' : 'min'} · {uk ? 'Перегляди' : 'Weergaven'}: {b.weergaven} · ♥ {b.likes}
                  </small>
                  <div className='sb-site-kaart-acties'>
                    <button
                      type='button'
                      className='secondary'
                      onClick={() => {
                        setBewerkBlogId(b.id);
                        setBewerkBlogVersie(b.versie);
                        setBlogTitel(b.titel);
                        setBlogSlug(b.slug);
                        setBlogCategorie(b.categorie);
                        setBlogTags(b.tags.join(', '));
                        setBlogAuteur(b.auteurNaam);
                        setBlogOmslag(b.omslagMediaUrl);
                        setBlogSamenvatting(b.samenvatting);
                        setBlogInhoud(b.inhoudHtml);
                        setBlogStatus(b.status);
                      }}
                    >
                      {uk ? 'Змінити' : 'Bewerken'}
                    </button>
                    <button
                      type='button'
                      className='secondary'
                      onClick={async () => {
                        setFout(null);
                        try {
                          await post('/api/owner/sitebouwer/cms/blog/verwijderen', { berichtId: b.id });
                          await laadBlog();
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
          </div>

          <div className='sb-blog-reacties'>
            <div className='sb-beheer-kop'>
              <h4><MessageSquare size={15} /> {uk ? 'Модерація коментарів' : 'Reactiemoderatie'} ({gefilterdeReacties.length})</h4>
              <select
                className='sb-actie-select'
                value={reactieStatusFilter}
                onChange={(e) => setReactieStatusFilter(e.target.value as BlogReactieStatus | 'alle')}
              >
                <option value='alle'>{uk ? 'Усі' : 'Alle'}</option>
                <option value='in_afwachting'>{uk ? 'Очікують схвалення' : 'In afwachting'}</option>
                <option value='goedgekeurd'>{uk ? 'Схвалені' : 'Goedgekeurd'}</option>
                <option value='spam'>{uk ? 'Спам' : 'Spam'}</option>
              </select>
            </div>
            {gefilterdeReacties.length === 0 ? (
              <p>{uk ? 'Коментарів для цього фільтра поки немає.' : 'Nog geen reacties voor dit filter.'}</p>
            ) : (
              <div className='sb-sites-rooster'>
                {gefilterdeReacties.map((r) => (
                  <article key={r.id} className='sb-site-kaart'>
                    <div className='sb-site-kaart-kop'>
                      <div>
                        <strong>{r.auteurNaam}</strong>
                        {r.auteurEmail && <code>{r.auteurEmail}</code>}
                      </div>
                      <span className='sb-status-pil'>{r.status}</span>
                    </div>
                    <p>{r.inhoud}</p>
                    <div className='sb-site-kaart-acties'>
                      <button type='button' className='primary' onClick={() => void modereerReactie(r.id, 'goedgekeurd')}>
                        <CheckCircle2 size={14} /> {uk ? 'Схвалити' : 'Goedkeuren'}
                      </button>
                      <button type='button' className='secondary' onClick={() => void modereerReactie(r.id, 'spam')}>
                        {uk ? 'Спам' : 'Spam'}
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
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
