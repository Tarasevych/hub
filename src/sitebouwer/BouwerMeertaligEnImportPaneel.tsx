// SITEBOUWER-004 (Етап 4) — панель багатомовних відвідувацьких сайтів (hreflang + переклад сторінки)
// та відкритий імпортер .zip / project.sitebouwer.json / статичного HTML із санітизацією небезпечних тегів.
import { useState, type ChangeEvent } from 'react';
import { AlertTriangle, Check, FileArchive, Globe, Languages, Upload } from 'lucide-react';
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

export interface BouwerMeertaligEnImportPaneelProps {
  taal: BouwerTaal;
  siteDoc: SiteDocument;
  actiefPagina: SitePagina;
  meertalig: MeertaligConfig;
  onWijzigMeertalig: (next: MeertaligConfig) => void;
  onImporteerDocument: (doc: SiteDocument) => void;
  onImporteerPagina?: (pagina: SitePagina) => void;
}

export default function BouwerMeertaligEnImportPaneel({
  taal,
  siteDoc,
  actiefPagina,
  meertalig,
  onWijzigMeertalig,
  onImporteerDocument,
  onImporteerPagina,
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
            <FileArchive size={14} /> {uk ? 'Імпорт ZIP / HTML' : 'Import ZIP / HTML'}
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
          <label className='sb-sjabloon-optie' style={{ cursor: 'pointer' }}>
            <strong><Upload size={15} /> {uk ? 'Імпорт із файлу (.zip, .json, .html)' : 'Importeren uit bestand (.zip, .json, .html)'}</strong>
            <span>
              {uk
                ? 'Автоматично відновлює project.sitebouwer.json або конвертує чистий HTML без скриптів.'
                : 'Herstelt project.sitebouwer.json of zet schone HTML om zonder scripts.'}
            </span>
            <input
              type='file'
              accept='.zip,.json,.html,.htm,application/zip,application/json,text/html'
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

              {importRes.doc && (
                <div className='sb-nieuw-acties'>
                  <span>
                    {uk
                      ? `Готово до імпорту: «${importRes.doc.site.titel}» (${importRes.doc.paginas.length} стор.)`
                      : `Klaar voor import: «${importRes.doc.site.titel}» (${importRes.doc.paginas.length} pag.)`}
                  </span>
                  <button
                    type='button'
                    className='primary'
                    onClick={() => importRes.doc && onImporteerDocument(importRes.doc)}
                  >
                    <Check size={14} /> {uk ? 'Застосувати проєкт' : 'Project toepassen'}
                  </button>
                </div>
              )}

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
