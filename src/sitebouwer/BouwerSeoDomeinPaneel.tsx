// SITEBOUWER-001 + SITEBOUWER-008 — панель SEO/GEO (оцінка готовності, llms.txt, WebMCP),
// префіксні перенаправлення 301/302, власний код без тарифних обмежень, приватна аналітика, DSAR та домени.
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity, ArrowRight, Bot, Check, Code2, Download, ExternalLink, Globe, Link2, Plus, Search, ShieldCheck, Sparkles, Trash2, Wand2, X,
} from 'lucide-react';
import { api } from '../platform/client';
import type {
  BezoekStatistiekRij,
  DomeinKoppeling,
  DsarVerzoekUitkomst,
  VitrineSiteInstellingen,
} from '../../backend/sitebouwer-vitrine';
import type { BouwerTaal, SiteDocument, SitePagina } from '../../shared/sitebouwer-model';
import {
  SCHEMA_SOORTEN,
  bouwPaginaSeoMetaHtml,
  genereerSeoOptimalisatieVoorstellen,
  pasAlleSeoVoorstellenToe,
  pasSeoVoorstelToe,
  sanitiseerAangepasteCode,
  valideerRedirectRegel,
  type AangepasteCodeSlots,
  type RedirectRegel,
  type SchemaSoort,
  type SeoUitgebreid,
  type SeoVoorstel,
} from '../../shared/sitebouwer-seo';
import {
  berekenSeoGereedheidScore,
  bouwLlmsTxt,
  bouwRobotsTxt,
  bouwWebMcpManifest,
} from '../../shared/sitebouwer-fotostudio-en-geo';

export interface BouwerSeoDomeinPaneelProps {
  taal: BouwerTaal;
  tabContext: string;
  doc: SiteDocument;
  actiefPagina: SitePagina;
  runtimeOrigin?: string;
  onUpdatePagina: (patch: Partial<SitePagina>) => void;
  onSluiten?: () => void;
}

type PaneelTab = 'seo' | 'redirects' | 'code' | 'privacy' | 'domein';

export default function BouwerSeoDomeinPaneel({
  taal,
  tabContext,
  doc,
  actiefPagina,
  runtimeOrigin,
  onUpdatePagina,
  onSluiten,
}: BouwerSeoDomeinPaneelProps) {
  const uk = taal === 'uk';
  const [tab, setTab] = useState<PaneelTab>('seo');
  const [laden, setLaden] = useState(false);
  const [fout, setFout] = useState<string | null>(null);
  const [melding, setMelding] = useState<string | null>(null);

  // Дані вітрини (перенаправлення + власні домени)
  const [redirects, setRedirects] = useState<RedirectRegel[]>([]);
  const [domeinen, setDomeinen] = useState<DomeinKoppeling[]>([]);

  // Форма перенаправлення
  const [vanPad, setVanPad] = useState('');
  const [naarPad, setNaarPad] = useState('');
  const [statusCode, setStatusCode] = useState<301 | 302>(301);
  const [taalCode, setTaalCode] = useState('');
  const [isPrefix, setIsPrefix] = useState(false);

  // Форма власного домену
  const [domeinHost, setDomeinHost] = useState('');
  const [isPrimair, setIsPrimair] = useState(true);

  // SEO «До / Після» і GEO
  const [voorstellen, setVoorstellen] = useState<SeoVoorstel[]>([]);
  const [toonMetaBron, setToonMetaBron] = useState(false);
  const [toonGeoBron, setToonGeoBron] = useState(false);

  // Власний код і robots.txt (без тарифних обмежень)
  const [codeHead, setCodeHead] = useState('');
  const [codeBodyStart, setCodeBodyStart] = useState('');
  const [codeBodyEnd, setCodeBodyEnd] = useState('');
  const [robotsSjabloon, setRobotsSjabloon] = useState('');
  const [codeOpslaanBezig, setCodeOpslaanBezig] = useState(false);

  // Приватна аналітика (без cookie та сирих IP) і DSAR
  const [statRijen, setStatRijen] = useState<BezoekStatistiekRij[]>([]);
  const [totaalBezoeken, setTotaalBezoeken] = useState(0);
  const [uniekeDagSessies, setUniekeDagSessies] = useState(0);
  const [statLaden, setStatLaden] = useState(false);
  const [dsarZoekterm, setDsarZoekterm] = useState('');
  const [dsarUitkomst, setDsarUitkomst] = useState<DsarVerzoekUitkomst | null>(null);
  const [dsarBezig, setDsarBezig] = useState(false);
  const [configOrigin, setConfigOrigin] = useState<string>('');

  useEffect(() => {
    if (runtimeOrigin) return;
    let actief = true;
    void api
      .get('/api/config')
      .then((res) => {
        if (!actief) return;
        const d = (res?.data || {}) as {
          publiekeBasisUrl?: string;
          publicBaseUrl?: string;
          siteOrigin?: string;
          origin?: string;
        };
        const gevonden = d.publiekeBasisUrl || d.publicBaseUrl || d.siteOrigin || d.origin || '';
        if (typeof gevonden === 'string' && gevonden.trim()) {
          setConfigOrigin(gevonden.trim().replace(/\/+$/, ''));
        }
      })
      .catch(() => {
        // Fallback op window.location.origin als /api/config niet beschikbaar is
      });
    return () => {
      actief = false;
    };
  }, [runtimeOrigin]);

  const seoExtra = useMemo(
    () => ({ ...actiefPagina.seo, ...(actiefPagina.seoUitgebreid ?? {}) }) as SitePagina['seo'] & SeoUitgebreid,
    [actiefPagina.seo, actiefPagina.seoUitgebreid],
  );
  const primaireHost = domeinen.find((d) => d.isPrimair)?.domeinHost || domeinen[0]?.domeinHost || '';
  const basisUrl = seoExtra.canonicalBaseUrl || (primaireHost ? `https://${primaireHost}` : '');
  const runtimeBasis = (
    runtimeOrigin
    || configOrigin
    || (typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '')
  ).replace(/\/+$/, '');
  const fallbackSiteBasis = runtimeBasis ? `${runtimeBasis}/s/${doc.site.slug}` : `/s/${doc.site.slug}`;
  const snippetBasis = basisUrl || fallbackSiteBasis;

  const laadOverzicht = useCallback(async () => {
    setLaden(true);
    setFout(null);
    try {
      const res = await api.post('/api/owner/sitebouwer/vitrine/overzicht', {
        siteId: doc.site.id,
        service: 'hub',
        tabContext,
      });
      const data = res.data as {
        ok?: boolean;
        redirects?: RedirectRegel[];
        domeinen?: DomeinKoppeling[];
        instellingen?: VitrineSiteInstellingen;
      };
      setRedirects(Array.isArray(data.redirects) ? data.redirects : []);
      setDomeinen(Array.isArray(data.domeinen) ? data.domeinen : []);
      if (data.instellingen) {
        setCodeHead(data.instellingen.aangepasteCode?.head ?? '');
        setCodeBodyStart(data.instellingen.aangepasteCode?.bodyStart ?? '');
        setCodeBodyEnd(data.instellingen.aangepasteCode?.bodyEnd ?? '');
        setRobotsSjabloon(data.instellingen.robotsTxt ?? '');
      }
    } catch {
      // У режимі автономного прев’ю не блокуємо локальне редагування SEO
    } finally {
      setLaden(false);
    }
  }, [doc.site.id, tabContext]);

  const laadStatistiek = useCallback(async () => {
    setStatLaden(true);
    setFout(null);
    try {
      const res = await api.post('/api/owner/sitebouwer/vitrine/statistiek/overzicht', {
        siteId: doc.site.id,
        dagen: 30,
        service: 'hub',
        tabContext,
      });
      const data = res.data as {
        rijen?: BezoekStatistiekRij[];
        totaalWeergaven?: number;
        totaalUniekeSessies?: number;
      };
      setStatRijen(Array.isArray(data.rijen) ? data.rijen : []);
      setTotaalBezoeken(Number(data.totaalWeergaven ?? 0));
      setUniekeDagSessies(Number(data.totaalUniekeSessies ?? 0));
    } catch {
      setStatRijen([]);
    } finally {
      setStatLaden(false);
    }
  }, [doc.site.id, tabContext]);

  useEffect(() => {
    void laadOverzicht();
  }, [laadOverzicht]);

  useEffect(() => {
    if (tab === 'privacy') {
      void laadStatistiek();
    }
  }, [tab, laadStatistiek]);

  useEffect(() => {
    setVoorstellen([]);
    setFout(null);
    setMelding(null);
  }, [actiefPagina.id]);

  const seoScore = useMemo(
    () => berekenSeoGereedheidScore(doc, actiefPagina, taal),
    [doc, actiefPagina, taal],
  );

  const liveMetaHtml = useMemo(
    () => bouwPaginaSeoMetaHtml({ doc, pagina: actiefPagina, seo: seoExtra, basisUrl }),
    [doc, actiefPagina, seoExtra, basisUrl],
  );

  const liveLlmsTxt = useMemo(
    () => bouwLlmsTxt(doc, { basisUrl: snippetBasis }),
    [doc, snippetBasis],
  );

  const liveMcpJson = useMemo(
    () => JSON.stringify(bouwWebMcpManifest(doc, { basisUrl: snippetBasis }), null, 2),
    [doc, snippetBasis],
  );

  const liveRobotsTxt = useMemo(
    () => bouwRobotsTxt({ basisUrl: snippetBasis, aangepasteRobotsTxt: robotsSjabloon }),
    [snippetBasis, robotsSjabloon],
  );

  const codeVoorbeeld = useMemo(
    () => sanitiseerAangepasteCode({ head: codeHead, bodyStart: codeBodyStart, bodyEnd: codeBodyEnd }),
    [codeHead, codeBodyStart, codeBodyEnd],
  );

  const patchSeo = (patch: Partial<SitePagina['seo'] & SeoUitgebreid>) => {
    const nextBasis: SitePagina['seo'] = { ...actiefPagina.seo };
    const nextExtra: SeoUitgebreid = { ...(actiefPagina.seoUitgebreid ?? {}) };
    if (patch.titel !== undefined) nextBasis.titel = patch.titel;
    if (patch.beschrijving !== undefined) nextBasis.beschrijving = patch.beschrijving;
    if (patch.noIndex !== undefined) nextBasis.noIndex = patch.noIndex;
    if (patch.schemaSoort !== undefined) nextExtra.schemaSoort = patch.schemaSoort;
    if (patch.ogType !== undefined) nextExtra.ogType = patch.ogType;
    if (patch.twitterCard !== undefined) nextExtra.twitterCard = patch.twitterCard;
    if (patch.ogImage !== undefined) nextExtra.ogImage = patch.ogImage;
    if (patch.canonicalBaseUrl !== undefined) nextExtra.canonicalBaseUrl = patch.canonicalBaseUrl;
    onUpdatePagina({
      seo: nextBasis,
      seoUitgebreid: nextExtra,
    });
  };

  const analyseerSeo = async () => {
    setFout(null);
    setMelding(null);
    try {
      const res = await api.post('/api/owner/sitebouwer/vitrine/seo/optimaliseren', {
        siteId: doc.site.id,
        paginaId: actiefPagina.id,
        pagina: actiefPagina,
        taal,
        toepassen: false,
        service: 'hub',
        tabContext,
      });
      const data = res.data as { voorstellen?: SeoVoorstel[] };
      setVoorstellen(Array.isArray(data.voorstellen) ? data.voorstellen : []);
    } catch {
      setVoorstellen(genereerSeoOptimalisatieVoorstellen(doc, actiefPagina, taal));
    }
  };

  const pasAlleToe = async () => {
    const lijst = voorstellen.length ? voorstellen : genereerSeoOptimalisatieVoorstellen(doc, actiefPagina, taal);
    if (!lijst.length) {
      setMelding(uk ? 'Сторінка вже відповідає ключовим вимогам SEO.' : 'De pagina voldoet al aan alle SEO-richtlijnen.');
      return;
    }
    const { pagina: bijgewerkt, toegepastAantal } = pasAlleSeoVoorstellenToe(actiefPagina, lijst);
    onUpdatePagina({ seo: bijgewerkt.seo, secties: bijgewerkt.secties });
    setVoorstellen([]);
    setMelding(
      uk
        ? `Застосовано ${toegepastAantal} SEO-покращень у один клік.`
        : `${toegepastAantal} SEO-verbeteringen met één klik toegepast.`,
    );
    try {
      await api.post('/api/owner/sitebouwer/vitrine/seo/optimaliseren', {
        siteId: doc.site.id,
        paginaId: actiefPagina.id,
        pagina: bijgewerkt,
        taal,
        toepassen: true,
        opslaan: false,
        service: 'hub',
        tabContext,
      });
    } catch {
      /* локально вже застосовано */
    }
  };

  const pasEenToe = (v: SeoVoorstel) => {
    const bijgewerkt = pasSeoVoorstelToe(actiefPagina, v);
    onUpdatePagina({ seo: bijgewerkt.seo, secties: bijgewerkt.secties });
    setVoorstellen((prev) => prev.filter((x) => x.id !== v.id));
  };

  const voegRedirectToe = async () => {
    setFout(null);
    setMelding(null);
    const lokaal = valideerRedirectRegel(
      { vanPad, naarPad, statusCode, taalCode, isPrefix, actief: true },
      redirects,
    );
    if (!lokaal.ok) {
      setFout(lokaal.fout[taal]);
      return;
    }
    try {
      const res = await api.post('/api/owner/sitebouwer/vitrine/redirect/opslaan', {
        siteId: doc.site.id,
        vanPad: lokaal.regel.vanPad,
        naarPad: lokaal.regel.naarPad,
        statusCode: lokaal.regel.statusCode,
        taalCode: lokaal.regel.taalCode,
        isPrefix: Boolean(lokaal.regel.isPrefix),
        actief: true,
        service: 'hub',
        tabContext,
      });
      const data = res.data as { regel: RedirectRegel };
      setRedirects((prev) => [...prev.filter((r) => r.vanPad !== data.regel.vanPad), data.regel]);
      setVanPad('');
      setNaarPad('');
      setIsPrefix(false);
      setMelding(uk ? 'Перенаправлення збережено.' : 'Omleiding opgeslagen.');
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    }
  };

  const slaInstellingenOp = async () => {
    setCodeOpslaanBezig(true);
    setFout(null);
    setMelding(null);
    try {
      const slots: AangepasteCodeSlots = codeVoorbeeld.slots;
      const res = await api.post('/api/owner/sitebouwer/vitrine/instellingen/opslaan', {
        siteId: doc.site.id,
        aangepasteCode: slots,
        robotsTxt: robotsSjabloon,
        service: 'hub',
        tabContext,
      });
      const data = res.data as { instellingen?: VitrineSiteInstellingen };
      if (data.instellingen) {
        setCodeHead(data.instellingen.aangepasteCode?.head ?? slots.head);
        setCodeBodyStart(data.instellingen.aangepasteCode?.bodyStart ?? slots.bodyStart);
        setCodeBodyEnd(data.instellingen.aangepasteCode?.bodyEnd ?? slots.bodyEnd);
        setRobotsSjabloon(data.instellingen.robotsTxt ?? robotsSjabloon);
      }
      setMelding(
        uk
          ? 'Користувацький код і шаблон robots.txt збережено.'
          : 'Aangepaste code en robots.txt-sjabloon opgeslagen.',
      );
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    } finally {
      setCodeOpslaanBezig(false);
    }
  };

  const voerDsarActieUit = async (actie: 'exporteren' | 'wissen') => {
    const zoekterm = dsarZoekterm.trim();
    if (!zoekterm) {
      setFout(
        uk
          ? 'Вкажіть електронну пошту контакту.'
          : 'Vul het e-mailadres van het contact in.',
      );
      return;
    }
    setDsarBezig(true);
    setFout(null);
    setMelding(null);
    try {
      const res = await api.post('/api/owner/sitebouwer/vitrine/privacy/dsar', {
        siteId: doc.site.id,
        actie,
        email: zoekterm,
        service: 'hub',
        tabContext,
      });
      const data = res.data as ({ ok?: boolean } & DsarVerzoekUitkomst);
      if (data && typeof data.gevondenAantal === 'number') {
        setDsarUitkomst(data);
        setMelding(
          actie === 'exporteren'
            ? (uk
              ? `Знайдено записів для експорту: ${data.gevondenAantal}.`
              : `${data.gevondenAantal} inzending(en) klaargezet voor export.`)
            : (uk
              ? `Видалено/анонімізовано записів контакту: ${data.verwijderdAantal ?? 0}.`
              : `${data.verwijderdAantal ?? 0} contactgegeven(s) gewist.`),
        );
      }
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    } finally {
      setDsarBezig(false);
    }
  };

  const downloadDsarJson = () => {
    if (!dsarUitkomst?.exportBundel) return;
    const blob = new Blob([JSON.stringify(dsarUitkomst.exportBundel, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dsar-${doc.site.slug}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const verwijderRedirect = async (redirectId: string) => {
    setFout(null);
    try {
      await api.post('/api/owner/sitebouwer/vitrine/redirect/verwijderen', {
        siteId: doc.site.id,
        redirectId,
        service: 'hub',
        tabContext,
      });
      setRedirects((prev) => prev.filter((r) => r.id !== redirectId));
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    }
  };

  const koppelDomeinNu = async () => {
    setFout(null);
    setMelding(null);
    if (!domeinHost.trim()) {
      setFout(uk ? 'Вкажіть доменне ім’я (наприклад, studio.example.com).' : 'Vul een domeinnaam in.');
      return;
    }
    try {
      const res = await api.post('/api/owner/sitebouwer/vitrine/domein/koppelen', {
        siteId: doc.site.id,
        domeinHost: domeinHost.trim(),
        isPrimair,
        service: 'hub',
        tabContext,
      });
      const data = res.data as { koppeling: DomeinKoppeling };
      setDomeinen((prev) => {
        const zonder = prev.filter((d) => d.id !== data.koppeling.id);
        return [data.koppeling, ...zonder.map((d) => (data.koppeling.isPrimair ? { ...d, isPrimair: false } : d))];
      });
      setDomeinHost('');
      setMelding(uk ? `Домен ${data.koppeling.domeinHost} прив’язано до сайту.` : `Domein ${data.koppeling.domeinHost} gekoppeld aan etalage.`);
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    }
  };

  const ontkoppelDomein = async (koppelingId: string) => {
    setFout(null);
    try {
      await api.post('/api/owner/sitebouwer/vitrine/domein/ontkoppelen', {
        siteId: doc.site.id,
        koppelingId,
        service: 'hub',
        tabContext,
      });
      setDomeinen((prev) => prev.filter((d) => d.id !== koppelingId));
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    }
  };

  const titelNu = actiefPagina.seo.titel || actiefPagina.titel || doc.site.titel;
  const beschrNu = actiefPagina.seo.beschrijving || doc.site.beschrijving;
  const snippetUrl = `${snippetBasis}${actiefPagina.pad === '/' ? '' : actiefPagina.pad}`;

  return (
    <aside className='sb-inspecteur' aria-label={uk ? 'SEO, перенаправлення та домен' : 'SEO, omleidingen en domein'}>
      <header className='sb-insp-kop'>
        <div>
          <strong>{uk ? 'SEO і домен сайту' : 'SEO & Etalage'}</strong>
          <small>{actiefPagina.pad}</small>
        </div>
        {onSluiten && (
          <button type='button' className='sb-icon-btn' aria-label={uk ? 'Закрити' : 'Sluiten'} onClick={onSluiten}>
            <X size={16} />
          </button>
        )}
      </header>

      <div className='sb-toevoegen-tabs'>
        <button type='button' className={tab === 'seo' ? 'is-actief' : ''} onClick={() => setTab('seo')}>
          <Search size={13} /> SEO/GEO
        </button>
        <button type='button' className={tab === 'redirects' ? 'is-actief' : ''} onClick={() => setTab('redirects')}>
          <Link2 size={13} /> 301/302
        </button>
        <button type='button' className={tab === 'code' ? 'is-actief' : ''} onClick={() => setTab('code')}>
          <Code2 size={13} /> {uk ? 'Код' : 'Code'}
        </button>
        <button type='button' className={tab === 'privacy' ? 'is-actief' : ''} onClick={() => setTab('privacy')}>
          <Activity size={13} /> {uk ? 'Статистика' : 'Statistiek'}
        </button>
        <button type='button' className={tab === 'domein' ? 'is-actief' : ''} onClick={() => setTab('domein')}>
          <Globe size={13} /> {uk ? 'Домен' : 'Domein'}
        </button>
      </div>

      {fout && <div className='sb-fout-strook'>{fout}</div>}
      {melding && <div className='sb-status-toast'><span>{melding}</span></div>}

      {tab === 'seo' && (
        <div className='sb-insp-veldengroep'>
          {/* Шкала готовності SEO + швидке автовиправлення */}
          <div className='sb-insp-werkblad-kaart sb-seo-score-kaart'>
            <div className='sb-insp-kop'>
              <strong>
                <Sparkles size={14} /> {uk ? `Готовність SEO: ${seoScore.scorePct}%` : `SEO-score: ${seoScore.scorePct}%`}
              </strong>
              <small>{seoScore.geslaagdAantal}/{seoScore.totaalAantal}</small>
            </div>
            <div className='sb-seo-score-balk' aria-hidden='true'>
              <div className='sb-seo-score-vulling' style={{ width: `${seoScore.scorePct}%` }} />
            </div>
            <ul className='sb-seo-score-lijst'>
              {seoScore.punten.map((p) => (
                <li key={p.id} className={p.geslaagd ? 'is-geslaagd' : 'is-nodig'}>
                  <span>{p.geslaagd ? '✓' : '•'} {p.label[taal]}</span>
                  {!p.geslaagd && <small>{p.detail[taal]}</small>}
                </li>
              ))}
            </ul>
            {seoScore.scorePct < 100 && (
              <button type='button' className='secondary small' onClick={() => void pasAlleToe()}>
                <Wand2 size={13} /> {uk ? 'Виправити автоматично' : 'Automatisch verbeteren'}
              </button>
            )}
          </div>

          {/* Живе прев’ю Google / OpenGraph */}
          <div className='sb-insp-werkblad-kaart'>
            <small>{uk ? 'Прев’ю у пошуку Google' : 'Google-voorbeeld'}</small>
            <strong style={{ color: '#1d4ed8', fontSize: '0.95rem' }}>{titelNu}</strong>
            <small style={{ color: '#15803d', wordBreak: 'break-all' }}>{snippetUrl}</small>
            <span style={{ fontSize: '0.8rem', opacity: 0.85 }}>{beschrNu || (uk ? 'Додайте опис для пошукової видачі…' : 'Voeg een omschrijving toe…')}</span>
          </div>

          <label>
            <span>{uk ? `SEO-заголовок (${titelNu.length}/60)` : `SEO-titel (${titelNu.length}/60)`}</span>
            <input
              value={actiefPagina.seo.titel || ''}
              placeholder={doc.site.titel}
              onChange={(e) => patchSeo({ titel: e.target.value })}
            />
          </label>

          <label>
            <span>{uk ? `Мета-опис (${beschrNu.length}/160)` : `Meta-omschrijving (${beschrNu.length}/160)`}</span>
            <input
              value={actiefPagina.seo.beschrijving || ''}
              placeholder={doc.site.beschrijving}
              onChange={(e) => patchSeo({ beschrijving: e.target.value })}
            />
          </label>

          <label>
            <span>{uk ? 'Тип розмітки Schema.org (JSON-LD)' : 'Schema.org-type (JSON-LD)'}</span>
            <select
              value={seoExtra.schemaSoort || 'WebSite'}
              onChange={(e) => patchSeo({ schemaSoort: e.target.value as SchemaSoort })}
            >
              {SCHEMA_SOORTEN.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </label>

          <div className='sb-insp-grid2'>
            <label>
              <span>OpenGraph</span>
              <select value={seoExtra.ogType || 'website'} onChange={(e) => patchSeo({ ogType: e.target.value })}>
                <option value='website'>website</option>
                <option value='article'>article</option>
                <option value='product'>product</option>
                <option value='profile'>profile</option>
              </select>
            </label>
            <label>
              <span>Twitter Card</span>
              <select
                value={seoExtra.twitterCard || 'summary_large_image'}
                onChange={(e) => patchSeo({ twitterCard: e.target.value as 'summary' | 'summary_large_image' })}
              >
                <option value='summary_large_image'>summary_large_image</option>
                <option value='summary'>summary</option>
              </select>
            </label>
          </div>

          <label>
            <span>{uk ? 'Зображення OpenGraph (https:// або /)' : 'OpenGraph-afbeelding'}</span>
            <input
              value={seoExtra.ogImage || ''}
              placeholder='https://example.com/cover.webp'
              onChange={(e) => patchSeo({ ogImage: e.target.value })}
            />
          </label>

          <label>
            <span>{uk ? 'Канонічна база (canonicalBaseUrl)' : 'Canonieke basis-URL'}</span>
            <input
              value={seoExtra.canonicalBaseUrl || ''}
              placeholder='https://studio.example.com'
              onChange={(e) => patchSeo({ canonicalBaseUrl: e.target.value })}
            />
          </label>

          <label className='sb-check'>
            <input
              type='checkbox'
              checked={Boolean(actiefPagina.seo.noIndex)}
              onChange={(e) => patchSeo({ noIndex: e.target.checked })}
            />
            <span>{uk ? 'Заборонити індексацію (noindex)' : 'Niet indexeren (noindex)'}</span>
          </label>

          {/* Оптимізатор «До / Після» в 1 клік */}
          <div className='sb-insp-werkblad-kaart'>
            <div className='sb-insp-kop'>
              <strong><Sparkles size={14} /> {uk ? 'Оптимізація SEO «До / Після»' : 'SEO-optimalisatie «Voor / Na»'}</strong>
              <button type='button' className='secondary small' onClick={() => void analyseerSeo()}>
                <Wand2 size={13} /> {uk ? 'Аналізувати' : 'Analyseren'}
              </button>
            </div>

            {voorstellen.length > 0 && (
              <>
                <button type='button' className='primary small' onClick={() => void pasAlleToe()}>
                  <Check size={13} /> {uk ? `Застосувати все (${voorstellen.length})` : `Alles toepassen (${voorstellen.length})`}
                </button>
                {voorstellen.map((v) => (
                  <div key={v.id} className='sb-audit-item'>
                    <strong>{v.label[taal]}</strong>
                    <small>{uk ? 'До:' : 'Voor:'} <code>{v.voor || '—'}</code></small>
                    <small>{uk ? 'Після:' : 'Na:'} <code>{v.na}</code></small>
                    <span>{v.reden[taal]}</span>
                    <button type='button' className='secondary small' onClick={() => pasEenToe(v)}>
                      {uk ? 'Застосувати це' : 'Toepassen'}
                    </button>
                  </div>
                ))}
              </>
            )}
          </div>

          <button type='button' className='sb-btn-ghost' onClick={() => setToonMetaBron((v) => !v)}>
            <Code2 size={14} /> {toonMetaBron ? (uk ? 'Сховати мета-теги і JSON-LD' : 'HTML/JSON-LD verbergen') : (uk ? 'Показати згенеровані мета-теги' : 'Meta-tags en JSON-LD bekijken')}
          </button>
          {toonMetaBron && (
            <pre style={{ margin: 0, padding: 8, borderRadius: 8, background: 'var(--surface)', border: '1px solid var(--line)', fontSize: '0.72rem', overflow: 'auto', maxHeight: 200 }}>
              {liveMetaHtml}
            </pre>
          )}

          <button type='button' className='sb-btn-ghost' onClick={() => setToonGeoBron((v) => !v)}>
            <Bot size={14} /> {toonGeoBron ? (uk ? 'Сховати llms.txt та WebMCP' : 'llms.txt en WebMCP verbergen') : (uk ? 'Показати llms.txt та WebMCP (GEO)' : 'Bekijk llms.txt en WebMCP (GEO)')}
          </button>
          {toonGeoBron && (
            <div className='sb-seo-geo-blok'>
              <small>/llms.txt</small>
              <pre>{liveLlmsTxt}</pre>
              <small>/.well-known/mcp.json</small>
              <pre>{liveMcpJson}</pre>
            </div>
          )}
        </div>
      )}

      {tab === 'redirects' && (
        <div className='sb-insp-veldengroep'>
          <p style={{ margin: 0, fontSize: '0.82rem', opacity: 0.85 }}>
            {uk
              ? 'Налаштуйте точкові й групові префіксні перенаправлення 301/302. Самопетлі та ланцюжки блокуються автоматично.'
              : 'Beheer 301/302-omleidingen en voorvoegselregels (/*). Zelflussen en ketens worden geweigerd.'}
          </p>
          <label>
            <span>{uk ? 'Зі шляху (/старий-шлях або /staryj-blog/*)' : 'Van pad (/oud-pad of /oud-blog/*)'}</span>
            <input value={vanPad} placeholder='/staryj-blog/*' onChange={(e) => setVanPad(e.target.value)} />
          </label>
          <label>
            <span>{uk ? 'На адресу (/новий або /blog/* або https://…)' : 'Naar pad (/nieuw, /blog/* of https://…)'}</span>
            <input value={naarPad} placeholder='/blog/*' onChange={(e) => setNaarPad(e.target.value)} />
          </label>
          <label className='sb-check'>
            <input type='checkbox' checked={isPrefix} onChange={(e) => setIsPrefix(e.target.checked)} />
            <span>
              {uk
                ? 'Групове перенаправлення за префіксом (/* → /*)'
                : 'Groepsomleiding op voorvoegsel (/* → /*)'}
            </span>
          </label>
          <div className='sb-insp-grid2'>
            <label>
              <span>{uk ? 'Код відповіді' : 'Statuscode'}</span>
              <select value={statusCode} onChange={(e) => setStatusCode(Number(e.target.value) === 302 ? 302 : 301)}>
                <option value={301}>301 (Permanent)</option>
                <option value={302}>302 (Tijdelijk)</option>
              </select>
            </label>
            <label>
              <span>{uk ? 'Мова (необов’язково)' : 'Taalcode (optioneel)'}</span>
              <input value={taalCode} placeholder='uk / nl' onChange={(e) => setTaalCode(e.target.value)} />
            </label>
          </div>
          <button type='button' className='primary' onClick={() => void voegRedirectToe()}>
            <Plus size={14} /> {uk ? 'Додати перенаправлення' : 'Omleiding toevoegen'}
          </button>

          {laden ? (
            <small>{uk ? 'Завантаження…' : 'Laden…'}</small>
          ) : redirects.length === 0 ? (
            <small>{uk ? 'Перенаправлень поки немає.' : 'Nog geen omleidingen.'}</small>
          ) : (
            redirects.map((r) => (
              <div key={r.id} className='sb-revisie-rij'>
                <div>
                  <strong>
                    {r.vanPad} <ArrowRight size={12} /> {r.naarPad}
                    {r.isPrefix && <span className='sb-seo-prefix-badge'>/*</span>}
                  </strong>
                  <small>HTTP {r.statusCode}{r.taalCode ? ` · ${r.taalCode}` : ''}</small>
                </div>
                <button
                  type='button'
                  className='sb-icon-btn'
                  aria-label={uk ? 'Видалити правило' : 'Omleiding verwijderen'}
                  onClick={() => void verwijderRedirect(r.id)}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'code' && (
        <div className='sb-insp-veldengroep'>
          <p style={{ margin: 0, fontSize: '0.82rem', opacity: 0.85 }}>
            {uk
              ? 'Безпечні слоти користувацького HTML/CSS та шаблон robots.txt — відкриті без обмежень.'
              : 'Veilige slots voor aangepaste HTML/CSS en robots.txt — zonder abonnementseisen.'}
          </p>
          <label>
            <span>{uk ? 'Слот <head> (meta, link, style)' : '<head>-slot (meta, link, style)'}</span>
            <textarea rows={3} value={codeHead} onChange={(e) => setCodeHead(e.target.value)} placeholder='<meta name="theme-color" content="#0f4c5c" />' />
          </label>
          <label>
            <span>{uk ? 'Початок <body>' : 'Begin van <body>'}</span>
            <textarea rows={2} value={codeBodyStart} onChange={(e) => setCodeBodyStart(e.target.value)} />
          </label>
          <label>
            <span>{uk ? 'Кінець <body>' : 'Einde van <body>'}</span>
            <textarea rows={2} value={codeBodyEnd} onChange={(e) => setCodeBodyEnd(e.target.value)} />
          </label>
          {codeVoorbeeld.waarschuwingen.length > 0 && (
            <small className='sb-seo-waarschuwing'>
              {uk
                ? `Автоматично вилучено небезпечних конструкцій: ${codeVoorbeeld.waarschuwingen.length} (${codeVoorbeeld.waarschuwingen.join(', ')}).`
                : `Automatisch verwijderde onveilige fragmenten: ${codeVoorbeeld.waarschuwingen.length} (${codeVoorbeeld.waarschuwingen.join(', ')}).`}
            </small>
          )}
          <label>
            <span>{uk ? 'Власний шаблон robots.txt (порожньо = стандарт)' : 'Aangepaste robots.txt (leeg = standaard)'}</span>
            <textarea rows={4} value={robotsSjabloon} onChange={(e) => setRobotsSjabloon(e.target.value)} placeholder={liveRobotsTxt} />
          </label>
          <button type='button' className='primary' disabled={codeOpslaanBezig} onClick={() => void slaInstellingenOp()}>
            <Check size={14} /> {uk ? 'Зберегти код і robots.txt' : 'Code en robots.txt opslaan'}
          </button>
        </div>
      )}

      {tab === 'privacy' && (
        <div className='sb-insp-veldengroep'>
          <div className='sb-insp-werkblad-kaart'>
            <div className='sb-insp-kop'>
              <strong><ShieldCheck size={14} /> {uk ? 'Приватна аналітика (0 cookie, без IP)' : 'Privacy-vriendelijke statistiek'}</strong>
              <button type='button' className='secondary small' onClick={() => void laadStatistiek()}>
                {uk ? 'Оновити' : 'Vernieuwen'}
              </button>
            </div>
            <small>
              {uk
                ? `Переглядів (30 дн.): ${totaalBezoeken} · Унікальних денних сесій: ${uniekeDagSessies}`
                : `Weergaven (30 d): ${totaalBezoeken} · Unieke dagsessies: ${uniekeDagSessies}`}
            </small>
            {statLaden ? (
              <small>{uk ? 'Завантаження…' : 'Laden…'}</small>
            ) : statRijen.length === 0 ? (
              <small>{uk ? 'Поки що немає зафіксованих візитів.' : 'Nog geen bezoekgegevens vastgelegd.'}</small>
            ) : (
              <div className='sb-privacy-tabel'>
                {statRijen.slice(0, 15).map((r, i) => (
                  <div key={`${r.dag}-${r.pad}-${i}`} className='sb-revisie-rij'>
                    <div>
                      <strong>{r.pad}</strong>
                      <small>{r.dag} · {r.apparaat} · {r.verwijzerDomein || (uk ? 'прямий перехід' : 'direct')}</small>
                    </div>
                    <span>{r.weergaven} ({r.uniekeSessies})</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className='sb-insp-werkblad-kaart sb-dsar-kaart'>
            <strong>{uk ? 'Запит суб’єкта даних (DSAR)' : 'Verzoek om inzage of wissing (DSAR)'}</strong>
            <label>
              <span>{uk ? 'Ел. пошта контакту' : 'E-mailadres van contact'}</span>
              <input
                value={dsarZoekterm}
                placeholder='olena@example.com'
                onChange={(e) => setDsarZoekterm(e.target.value)}
              />
            </label>
            <div className='sb-insp-grid2'>
              <button type='button' className='secondary' disabled={dsarBezig} onClick={() => void voerDsarActieUit('exporteren')}>
                <Download size={13} /> {uk ? 'Експорт JSON' : 'Exporteer JSON'}
              </button>
              <button type='button' className='secondary' disabled={dsarBezig} onClick={() => void voerDsarActieUit('wissen')}>
                <Trash2 size={13} /> {uk ? 'Видалити дані' : 'Gegevens wissen'}
              </button>
            </div>
            {dsarUitkomst?.exportBundel && (
              <div className='sb-seo-geo-blok'>
                <button type='button' className='sb-btn-ghost' onClick={downloadDsarJson}>
                  <Download size={13} /> {uk ? 'Завантажити файл DSAR' : 'DSAR-bestand downloaden'}
                </button>
                <pre>{JSON.stringify(dsarUitkomst.exportBundel, null, 2)}</pre>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'domein' && (
        <div className='sb-insp-veldengroep'>
          <div className='sb-insp-werkblad-kaart'>
            <small>{uk ? 'Системна адреса опублікованого сайту:' : 'Systeemadres etalage:'}</small>
            <a className='sb-link-btn' href={`/s/${doc.site.slug}`} target='_blank' rel='noreferrer'>
              <ExternalLink size={13} /> /s/{doc.site.slug}
            </a>
            <div className='sb-seo-geo-links'>
              <a href={`/s/${doc.site.slug}/sitemap_index.xml`} target='_blank' rel='noreferrer'>sitemap_index.xml</a>
              <a href={`/s/${doc.site.slug}/robots.txt`} target='_blank' rel='noreferrer'>robots.txt</a>
              <a href={`/s/${doc.site.slug}/llms.txt`} target='_blank' rel='noreferrer'>llms.txt</a>
              <a href={`/s/${doc.site.slug}/.well-known/mcp.json`} target='_blank' rel='noreferrer'>mcp.json</a>
              <a href={`/s/${doc.site.slug}/rss.xml`} target='_blank' rel='noreferrer'>rss.xml</a>
            </div>
          </div>

          <label>
            <span>{uk ? 'Власний домен або піддомен сайту' : 'Eigen domein of subdomein (etalage)'}</span>
            <input
              value={domeinHost}
              placeholder='studio.example.com'
              onChange={(e) => setDomeinHost(e.target.value)}
            />
          </label>
          <label className='sb-check'>
            <input type='checkbox' checked={isPrimair} onChange={(e) => setIsPrimair(e.target.checked)} />
            <span>{uk ? 'Основний домен (для canonical і sitemap.xml)' : 'Primair domein (voor canonical en sitemap.xml)'}</span>
          </label>
          <button type='button' className='primary' onClick={() => void koppelDomeinNu()}>
            <Globe size={14} /> {uk ? 'Прив’язати домен' : 'Domein koppelen'}
          </button>

          {domeinen.length === 0 ? (
            <small>{uk ? 'Власних доменів ще не прив’язано.' : 'Nog geen eigen domeinen gekoppeld.'}</small>
          ) : (
            domeinen.map((d) => (
              <div key={d.id} className='sb-revisie-rij'>
                <div>
                  <strong>{d.domeinHost}</strong>
                  <small>{d.status}{d.isPrimair ? (uk ? ' · основний' : ' · primair') : ''}</small>
                </div>
                <button
                  type='button'
                  className='sb-icon-btn'
                  aria-label={uk ? 'Відв’язати домен' : 'Domein ontkoppelen'}
                  onClick={() => void ontkoppelDomein(d.id)}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))
          )}
        </div>
      )}
    </aside>
  );
}
