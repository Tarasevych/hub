// SITEBOUWER-004 / SITEBOUWER-008 (Етап 4 + Трек 8A: SB-VNEXT-67, SB-VNEXT-68) — панель багатомовних
// відвідувацьких сайтів (hreflang + переклад сторінки), портативного пакета `.sitebouwer-bundel.zip`,
// експорту статичного HTML/CSS без JS-редактора та безпечного відкритого імпортера.
import { useState, type ChangeEvent } from 'react';
import { AlertTriangle, Check, Download, FileArchive, FileCode, Globe, Languages, Package, Upload } from 'lucide-react';
import type { AanbodKaartItem } from '../../shared/sitebouwer-aanbod-model';
import type { SiteAutomatisering } from '../../shared/sitebouwer-automatiseringen';
import type { BlogBericht } from '../../shared/sitebouwer-blog-en-formulieren-v2';
import {
  SITEBOUWER_BUNDEL_EXTENSIE,
  controleerNulEditorRuntimeInStatischeZip,
  maakNulJsStatischeSiteZipVanBundel,
  maakSiteBouwerBundelZip,
  type SiteBundelMediaInvoer,
  type SiteBundelSeoGeoData,
  type UitgepakteSiteBundel,
} from '../../shared/sitebouwer-bundel';
import type { CmsCollectie, CmsItem, SiteFormulierSchema } from '../../shared/sitebouwer-cms';
import {
  importeerSchoneHtmlNaarPagina,
  importeerSiteUitJson,
  importeerSiteUitZip,
  type ImportResultaat,
} from '../../shared/sitebouwer-import';
import {
  BEZOEKER_TALEN,
  TAAL_LABELS,
  bouwHreflangLinksHtml,
  bouwTaalWisselaarHtmlEnCss,
  vertaalPaginaStructuur,
  type BezoekerTaal,
  type MeertaligConfig,
  type SiteTaalVariant,
} from '../../shared/sitebouwer-meertalig';
import { SITEBOUWER_SCHEMA, maakId, normaliseerSlug, type BouwerTaal, type SiteDocument, type SitePagina } from '../../shared/sitebouwer-model';
import type { RedirectRegel } from '../../shared/sitebouwer-seo';

export interface SiteBundelExportGegevens {
  cmsCollecties?: readonly CmsCollectie[];
  cmsItems?: readonly CmsItem[];
  blogBerichten?: readonly BlogBericht[];
  formulieren?: readonly SiteFormulierSchema[];
  automatiseringen?: readonly SiteAutomatisering[];
  redirects?: readonly RedirectRegel[];
  seoGeo?: SiteBundelSeoGeoData;
  media?: readonly SiteBundelMediaInvoer[];
  aanbodItems?: readonly AanbodKaartItem[];
}

export interface BouwerMeertaligEnImportPaneelProps {
  taal: BouwerTaal;
  siteDoc: SiteDocument;
  actiefPagina: SitePagina;
  meertalig: MeertaligConfig;
  onWijzigMeertalig: (next: MeertaligConfig) => void;
  onImporteerDocument: (doc: SiteDocument) => void;
  onImporteerPagina?: (pagina: SitePagina) => void;
  bundelGegevens?: SiteBundelExportGegevens;
  onImporteerVolledigeBundel?: (bundel: UitgepakteSiteBundel) => void | Promise<void>;
  onImporteerBundel?: (bundel: UitgepakteSiteBundel) => void | Promise<void>;
  onVervangDocument?: (doc: SiteDocument) => void;
}

function downloadZipBestand(bytes: Uint8Array, bestandsnaam: string): void {
  const kopie = new Uint8Array(bytes.byteLength);
  kopie.set(bytes);
  const blob = new Blob([kopie], { type: 'application/zip' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = bestandsnaam;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function formateerGrootteKb(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  return kb >= 1024 ? `${(kb / 1024).toFixed(2)} MB` : `${kb.toFixed(1)} KB`;
}

export default function BouwerMeertaligEnImportPaneel({
  taal,
  siteDoc,
  actiefPagina,
  meertalig,
  onWijzigMeertalig,
  onImporteerDocument,
  onImporteerPagina,
  bundelGegevens,
  onImporteerVolledigeBundel,
  onImporteerBundel,
  onVervangDocument,
}: BouwerMeertaligEnImportPaneelProps) {
  const uk = taal === 'uk';
  const [tab, setTab] = useState<'talen' | 'import'>('talen');
  const [doelTaal, setDoelTaal] = useState<BezoekerTaal>(
    meertalig.talen.find((t) => t !== meertalig.hoofdTaal)
      ?? BEZOEKER_TALEN.find((t) => t !== meertalig.hoofdTaal)
      ?? 'nl',
  );
  const [vertalingStatus, setVertalingStatus] = useState<string | null>(null);
  const [htmlInvoer, setHtmlInvoer] = useState('');
  const [importRes, setImportRes] = useState<ImportResultaat | null>(null);
  const [importPaginaPreview, setImportPaginaPreview] = useState<SitePagina | null>(null);
  const [importFout, setImportFout] = useState<string | null>(null);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [bezigBundel, setBezigBundel] = useState(false);

  const toggleTaal = (t: BezoekerTaal) => {
    if (t === meertalig.hoofdTaal) return;
    const bestaat = meertalig.talen.includes(t);
    const talen = bestaat
      ? meertalig.talen.filter((x) => x !== t)
      : [...meertalig.talen, t];
    onWijzigMeertalig({ ...meertalig, talen });
  };

  const vertaalActievePagina = () => {
    const res = vertaalPaginaStructuur(actiefPagina, meertalig.hoofdTaal, doelTaal);
    const bestaandVar: SiteTaalVariant = meertalig.varianten[doelTaal] ?? {
      taal: doelTaal,
      actief: true,
      siteTitel: siteDoc.site.titel,
      siteBeschrijving: siteDoc.site.beschrijving,
      paginas: {},
    };
    const nextVar: SiteTaalVariant = {
      ...bestaandVar,
      actief: true,
      paginas: {
        ...bestaandVar.paginas,
        [actiefPagina.id]: res.vertaling,
      },
    };
    const nextTalen = meertalig.talen.includes(doelTaal)
      ? meertalig.talen
      : [...meertalig.talen, doelTaal];
    onWijzigMeertalig({
      ...meertalig,
      talen: nextTalen,
      varianten: {
        ...meertalig.varianten,
        [doelTaal]: nextVar,
      },
    });
    setVertalingStatus(
      uk
        ? `Перенесено та підготовлено ${res.tekstLijst.length} текстових полів для «${TAAL_LABELS[doelTaal].naam}».`
        : `${res.tekstLijst.length} tekstvelden voorbereid voor «${TAAL_LABELS[doelTaal].naam}».`,
    );
  };

  const exporteerBundelZip = () => {
    setImportFout(null);
    const docMetTalen: SiteDocument = { ...siteDoc, talen: meertalig };
    const zipBytes = maakSiteBouwerBundelZip({
      doc: docMetTalen,
      cmsCollecties: bundelGegevens?.cmsCollecties,
      cmsItems: bundelGegevens?.cmsItems,
      blogBerichten: bundelGegevens?.blogBerichten,
      formulieren: bundelGegevens?.formulieren,
      automatiseringen: bundelGegevens?.automatiseringen,
      redirects: bundelGegevens?.redirects,
      seoGeo: bundelGegevens?.seoGeo,
      media: bundelGegevens?.media,
    });
    const slug = normaliseerSlug(siteDoc.site.slug || siteDoc.site.titel || 'site');
    const bestandsnaam = `${slug}${SITEBOUWER_BUNDEL_EXTENSIE}`;
    downloadZipBestand(zipBytes, bestandsnaam);
    setExportStatus(
      uk
        ? `Зібрано та завантажено портативний пакет «${bestandsnaam}» (${formateerGrootteKb(zipBytes.byteLength)}).`
        : `Draagbare bundel «${bestandsnaam}» gedownload (${formateerGrootteKb(zipBytes.byteLength)}).`,
    );
  };

  const downloadStatischeNulJsZip = () => {
    setImportFout(null);
    const docMetTalen: SiteDocument = { ...siteDoc, talen: meertalig };
    const zipBytes = maakNulJsStatischeSiteZipVanBundel({
      doc: docMetTalen,
      cmsCollecties: bundelGegevens?.cmsCollecties,
      cmsItems: bundelGegevens?.cmsItems,
      blogBerichten: bundelGegevens?.blogBerichten,
      formulieren: bundelGegevens?.formulieren,
      seoGeo: bundelGegevens?.seoGeo,
      aanbodItems: bundelGegevens?.aanbodItems,
    });
    const controle = controleerNulEditorRuntimeInStatischeZip(zipBytes);
    const slug = normaliseerSlug(siteDoc.site.slug || siteDoc.site.titel || 'site');
    const bestandsnaam = `${slug}-statisch.zip`;
    downloadZipBestand(zipBytes, bestandsnaam);
    if (!controle.ok) {
      setImportFout(
        uk
          ? `Попередження статичної збірки: ${controle.fouten.slice(0, 3).join(', ')}`
          : `Waarschuwing statische uitvoer: ${controle.fouten.slice(0, 3).join(', ')}`,
      );
      return;
    }
    setExportStatus(
      uk
        ? `Завантажено статичний сайт «${bestandsnaam}» (${controle.aantalHtmlPaginas} HTML-стор., 0 КБ JS редактора, ${formateerGrootteKb(zipBytes.byteLength)}).`
        : `Statische site «${bestandsnaam}» gedownload (${controle.aantalHtmlPaginas} HTML-pag., 0 KB editor-JS, ${formateerGrootteKb(zipBytes.byteLength)}).`,
    );
  };

  const pasVolledigeBundelToe = async (bundel: UitgepakteSiteBundel) => {
    if (!bundel.doc) return;
    setImportFout(null);
    setBezigBundel(true);
    try {
      const bundelHandler = onImporteerVolledigeBundel ?? onImporteerBundel;
      if (bundelHandler) {
        await bundelHandler(bundel);
      } else if (onVervangDocument) {
        onVervangDocument(bundel.doc);
      } else {
        onImporteerDocument(bundel.doc);
      }
      setExportStatus(
        uk
          ? `Пакет «${bundel.doc.site.titel}» успішно застосовано.`
          : `Bundel «${bundel.doc.site.titel}» toegepast.`,
      );
    } catch (err) {
      setImportFout(err instanceof Error ? err.message : String(err));
    } finally {
      setBezigBundel(false);
    }
  };

  const verwerkBestand = async (ev: ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    ev.target.value = '';
    if (!file) return;
    setImportFout(null);
    setImportRes(null);
    setImportPaginaPreview(null);

    try {
      const naam = file.name.toLowerCase();
      if (naam.endsWith('.zip')) {
        const buf = new Uint8Array(await file.arrayBuffer());
        const res = importeerSiteUitZip(buf, { taal });
        setImportRes(res);
        if (!res.ok) setImportFout(res.fouten.join(', '));
      } else if (naam.endsWith('.json')) {
        const tekst = await file.text();
        const res = importeerSiteUitJson(tekst);
        setImportRes(res);
        if (!res.ok) setImportFout(res.fouten.join(', '));
      } else {
        const html = await file.text();
        setHtmlInvoer(html);
        const { pagina, waarschuwingen } = importeerSchoneHtmlNaarPagina(html, {
          taal,
          thema: siteDoc.site.thema,
        });
        setImportPaginaPreview(pagina);
        setImportRes({ ok: true, bron: 'html', waarschuwingen, fouten: [] });
      }
    } catch (err) {
      setImportFout(err instanceof Error ? err.message : String(err));
    }
  };

  const parsePlakHtml = () => {
    setImportFout(null);
    setImportRes(null);
    if (!htmlInvoer.trim()) {
      setImportFout(uk ? 'Вставте HTML-код або виберіть файл.' : 'Plak HTML-code of kies een bestand.');
      return;
    }
    const { pagina, waarschuwingen } = importeerSchoneHtmlNaarPagina(htmlInvoer, {
      taal,
      thema: siteDoc.site.thema,
    });
    setImportPaginaPreview(pagina);
    setImportRes({ ok: true, bron: 'html', waarschuwingen, fouten: [] });
  };

  const hreflangPreview = bouwHreflangLinksHtml({
    talen: meertalig.talen,
    basisUrl: `https://example.com/s/${siteDoc.site.slug}`,
    paginaPad: actiefPagina.pad,
    hoofdTaal: meertalig.hoofdTaal,
  });
  const wisselaarPreview = bouwTaalWisselaarHtmlEnCss({
    actieveTaal: meertalig.hoofdTaal,
    beschikbareTalen: meertalig.talen,
  });

  return (
    <section className='sb-nieuw-kaart' aria-label={uk ? 'Багатомовність і відкритий імпорт' : 'Meertaligheid en open import'}>
      <header className='sb-beheer-kop'>
        <div>
          <h3><Globe size={18} /> {uk ? 'Мови сайту та відкритий імпорт' : 'Talen van de site & open import'}</h3>
          <p>
            {uk
              ? 'Налаштовуйте hreflang і переклади сторінок або імпортуйте будь-який .zip, .sitebouwer.json чи HTML без vendor lock-in.'
              : 'Beheer hreflang en paginavertalingen of importeer elk .zip-, .sitebouwer.json- of HTML-bestand zonder lock-in.'}
          </p>
        </div>
        <div className='sb-insp-tabs'>
          <button type='button' className={tab === 'talen' ? 'is-actief' : ''} onClick={() => setTab('talen')}>
            <Languages size={14} /> {uk ? `Мови (${meertalig.talen.length})` : `Talen (${meertalig.talen.length})`}
          </button>
          <button type='button' className={tab === 'import' ? 'is-actief' : ''} onClick={() => setTab('import')}>
            <FileArchive size={14} /> {uk ? 'Пакет і імпорт ZIP' : 'Bundel & import ZIP'}
          </button>
        </div>
      </header>

      {tab === 'talen' && (
        <div className='sb-insp-veldengroep'>
          <label>
            {uk ? 'Основна мова (x-default)' : 'Hoofdtaal (x-default)'}
            <select
              value={meertalig.hoofdTaal}
              onChange={(e) => {
                const hoofdTaal = e.target.value as BezoekerTaal;
                const talen = meertalig.talen.includes(hoofdTaal)
                  ? meertalig.talen
                  : [hoofdTaal, ...meertalig.talen];
                if (doelTaal === hoofdTaal) {
                  setDoelTaal(
                    talen.find((t) => t !== hoofdTaal)
                      ?? BEZOEKER_TALEN.find((t) => t !== hoofdTaal)
                      ?? 'en',
                  );
                }
                onWijzigMeertalig({ ...meertalig, hoofdTaal, talen });
              }}
            >
              {BEZOEKER_TALEN.map((t) => (
                <option key={t} value={t}>{TAAL_LABELS[t].kort} · {TAAL_LABELS[t].naam}</option>
              ))}
            </select>
          </label>

          <div className='sb-merk-chips'>
            {BEZOEKER_TALEN.map((t) => {
              const actief = meertalig.talen.includes(t);
              return (
                <button
                  key={t}
                  type='button'
                  className={actief ? 'is-actief' : ''}
                  disabled={t === meertalig.hoofdTaal}
                  onClick={() => toggleTaal(t)}
                >
                  {TAAL_LABELS[t].kort} · {TAAL_LABELS[t].naam}
                </button>
              );
            })}
          </div>

          <div className='sb-insp-grid2'>
            <label>
              {uk ? 'Цільова мова для перекладу сторінки' : 'Doeltaal voor paginavertaling'}
              <select value={doelTaal} onChange={(e) => setDoelTaal(e.target.value as BezoekerTaal)}>
                {BEZOEKER_TALEN.filter((t) => t !== meertalig.hoofdTaal).map((t) => (
                  <option key={t} value={t}>{TAAL_LABELS[t].kort} · {TAAL_LABELS[t].naam}</option>
                ))}
              </select>
            </label>
            <div style={{ display: 'flex', alignItems: 'flex-end' }}>
              <button type='button' className='primary' onClick={vertaalActievePagina}>
                <Languages size={14} /> {uk ? 'Перекласти поточну сторінку' : 'Huidige pagina vertalen'}
              </button>
            </div>
          </div>

          {vertalingStatus && (
            <div className='sb-sjabloon-optie is-actief'>
              <strong><Check size={14} /> {vertalingStatus}</strong>
            </div>
          )}

          <div className='sb-veld'>
            <small>{uk ? 'Автоматичні теги hreflang та перемикач мов' : 'Automatische hreflang-tags en taalwisselaar'}</small>
            <pre style={{ margin: 0, padding: '10px', borderRadius: '8px', background: 'var(--surface)', overflowX: 'auto', fontSize: '12px' }}>
              {`${hreflangPreview}\n\n${wisselaarPreview.html}`}
            </pre>
          </div>
        </div>
      )}

      {tab === 'import' && (
        <div className='sb-insp-veldengroep'>
          <div className='sb-sjabloon-optie'>
            <strong><Package size={15} /> {uk ? 'Експорт без прив’язки до постачальника' : 'Export zonder lock-in'}</strong>
            <span>
              {uk
                ? 'Завантажте повний портативний пакет проєкту (.sitebouwer-bundel.zip) для перенесення на власний сервер або чистий статичний HTML/CSS без JS-редактора.'
                : 'Download de volledige draagbare projectbundel (.sitebouwer-bundel.zip) voor verhuizing naar een eigen server of een zuiver statische HTML/CSS-export zonder editor-JS.'}
            </span>
            <div className='sb-nieuw-acties'>
              <button type='button' className='primary' onClick={exporteerBundelZip}>
                <Download size={14} /> {uk ? 'Експортувати .sitebouwer-bundel.zip' : 'Exporteer .sitebouwer-bundel.zip'}
              </button>
              <button type='button' className='secondary' onClick={downloadStatischeNulJsZip}>
                <FileCode size={14} /> {uk ? 'Статичний HTML/CSS ZIP (0 JS)' : 'Statische HTML/CSS ZIP (0 JS)'}
              </button>
            </div>
          </div>

          {exportStatus && (
            <div className='sb-sjabloon-optie is-actief'>
              <strong><Check size={14} /> {exportStatus}</strong>
            </div>
          )}

          <label className='sb-sjabloon-optie' style={{ cursor: 'pointer' }}>
            <strong><Upload size={15} /> {uk ? 'Імпорт із файлу (.sitebouwer-bundel.zip, .zip, .json, .html)' : 'Importeren uit bestand (.sitebouwer-bundel.zip, .zip, .json, .html)'}</strong>
            <span>
              {uk
                ? 'Автоматично розпізнає повний пакет .sitebouwer-bundel.zip, project.sitebouwer.json або чистий HTML без скриптів.'
                : 'Herkent automatisch .sitebouwer-bundel.zip, project.sitebouwer.json of schone HTML zonder scripts.'}
            </span>
            <input
              type='file'
              accept='.zip,.sitebouwer-bundel.zip,.json,.html,.htm,application/zip,application/json,text/html'
              onChange={(e) => void verwerkBestand(e)}
              style={{ display: 'none' }}
            />
          </label>

          <label className='sb-veld'>
            <small>{uk ? 'Або вставте HTML-код сторінки' : 'Of plak HTML-code van een pagina'}</small>
            <textarea
              rows={4}
              value={htmlInvoer}
              placeholder='<section><h1>...</h1><p>...</p></section>'
              onChange={(e) => setHtmlInvoer(e.target.value)}
            />
          </label>

          <div className='sb-nieuw-acties'>
            <button type='button' className='secondary' onClick={parsePlakHtml}>
              {uk ? 'Розібрати HTML безпечно' : 'HTML veilig ontleden'}
            </button>
          </div>

          {importFout && (
            <div className='sb-fout-strook' role='alert'>
              <AlertTriangle size={15} /> {importFout}
            </div>
          )}

          {importRes?.ok && (
            <div className='sb-sjabloon-optie is-actief'>
              {importRes.waarschuwingen.length > 0 && (
                <small>
                  {uk
                    ? `Очищено небезпечні фрагменти (${importRes.waarschuwingen.length}): ${importRes.waarschuwingen.slice(0, 4).join(', ')}`
                    : `Onveilige onderdelen gestript (${importRes.waarschuwingen.length}): ${importRes.waarschuwingen.slice(0, 4).join(', ')}`}
                </small>
              )}

              {importRes.doc && importRes.isBundel && importRes.bundel?.manifest ? (
                <div className='sb-insp-veldengroep'>
                  <strong>
                    {uk
                      ? `Портативний пакет: «${importRes.bundel.manifest.titel}» (${importRes.bundel.manifest.formaat})`
                      : `Draagbare bundel: «${importRes.bundel.manifest.titel}» (${importRes.bundel.manifest.formaat})`}
                  </strong>
                  <div className='sb-insp-grid2'>
                    <span>{uk ? `Сторінки: ${importRes.bundel.manifest.teller.paginas}` : `Pagina’s: ${importRes.bundel.manifest.teller.paginas}`}</span>
                    <span>{uk ? `Колекції CMS: ${importRes.bundel.manifest.teller.cmsCollecties}` : `CMS-collecties: ${importRes.bundel.manifest.teller.cmsCollecties}`}</span>
                    <span>{uk ? `Записи CMS: ${importRes.bundel.manifest.teller.cmsItems}` : `CMS-items: ${importRes.bundel.manifest.teller.cmsItems}`}</span>
                    <span>{uk ? `Статті блогу: ${importRes.bundel.manifest.teller.blogBerichten}` : `Blogberichten: ${importRes.bundel.manifest.teller.blogBerichten}`}</span>
                    <span>{uk ? `Форми: ${importRes.bundel.manifest.teller.formulieren}` : `Formulieren: ${importRes.bundel.manifest.teller.formulieren}`}</span>
                    <span>{uk ? `Автоматизації: ${importRes.bundel.manifest.teller.automatiseringen}` : `Automatiseringen: ${importRes.bundel.manifest.teller.automatiseringen}`}</span>
                    <span>{uk ? `Перенаправлення: ${importRes.bundel.manifest.teller.redirects}` : `Omleidingen: ${importRes.bundel.manifest.teller.redirects}`}</span>
                    <span>{uk ? `Медіафайли: ${importRes.bundel.manifest.teller.mediaBestanden}` : `Mediabestanden: ${importRes.bundel.manifest.teller.mediaBestanden}`}</span>
                  </div>
                  <div className='sb-nieuw-acties'>
                    <button
                      type='button'
                      className='primary'
                      disabled={bezigBundel}
                      onClick={() => importRes.bundel && void pasVolledigeBundelToe(importRes.bundel)}
                    >
                      <Check size={14} /> {uk ? 'Застосувати весь пакет' : 'Volledige bundel toepassen'}
                    </button>
                  </div>
                </div>
              ) : importRes.doc ? (
                <div className='sb-nieuw-acties'>
                  <span>
                    {uk
                      ? `Готово до імпорту: «${importRes.doc.site.titel}» (${importRes.doc.paginas.length} стор.)`
                      : `Klaar voor import: «${importRes.doc.site.titel}» (${importRes.doc.paginas.length} pag.)`}
                  </span>
                  <button
                    type='button'
                    className='primary'
                    onClick={() => importRes.doc && (onVervangDocument ?? onImporteerDocument)(importRes.doc)}
                  >
                    <Check size={14} /> {uk ? 'Застосувати проєкт' : 'Project toepassen'}
                  </button>
                </div>
              ) : null}

              {importPaginaPreview && (
                <div className='sb-nieuw-acties'>
                  <span>
                    {uk
                      ? `Сторінка «${importPaginaPreview.titel}» (${importPaginaPreview.secties.length} секц.)`
                      : `Pagina «${importPaginaPreview.titel}» (${importPaginaPreview.secties.length} secties)`}
                  </span>
                  {onImporteerPagina ? (
                    <button
                      type='button'
                      className='primary'
                      onClick={() => onImporteerPagina(importPaginaPreview)}
                    >
                      <Check size={14} /> {uk ? 'Додати сторінку в сайт' : 'Pagina toevoegen aan site'}
                    </button>
                  ) : (
                    <button
                      type='button'
                      className='primary'
                      onClick={() => onImporteerDocument({
                        schema: SITEBOUWER_SCHEMA,
                        site: {
                          id: maakId('site'),
                          slug: normaliseerSlug(importPaginaPreview.titel || siteDoc.site.slug),
                          titel: importPaginaPreview.titel || siteDoc.site.titel,
                          beschrijving: importPaginaPreview.seo.beschrijving || '',
                          taal,
                          status: 'concept',
                          thema: siteDoc.site.thema,
                          versie: 1,
                        },
                        paginas: [{ ...importPaginaPreview, pad: '/', isHome: true }],
                      })}
                    >
                      <Check size={14} /> {uk ? 'Імпортувати як новий сайт' : 'Importeren als nieuwe site'}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
