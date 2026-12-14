// SITEBOUWER-005 + SITEBOUWER-009 — кабінет сайтів у вкладці «Мій простір → Сайти»: 12 галузевих шаблонів,
// імпорт в один клік (.sitebouwer-bundel.zip / .zip / .json / HTML), відкриття студії, експорт портативного пакету й статичного ZIP.
import { useCallback, useEffect, useState, type ChangeEvent } from 'react';
import { Archive, Download, ExternalLink, Globe, Paintbrush, Plus, Rocket, Sparkles, Trash2, Upload } from 'lucide-react';
import BouwerStudio from './BouwerStudio';
import { siteBouwerKlant, type SiteSamenvatting } from './sitebouwer-client';
import './sitebouwer.css';
import { pakSiteBundelZipUit } from '../../shared/sitebouwer-bundel';
import { maakSiteZip } from '../../shared/sitebouwer-compiler';
import {
  importeerSchoneHtmlNaarPagina,
  importeerSiteUitJson,
  importeerSiteUitZip,
} from '../../shared/sitebouwer-import';
import {
  SITEBOUWER_SCHEMA,
  maakId,
  normaliseerSlug,
  type BouwerTaal,
  type SiteDocument,
  type SiteRevisieInfo,
} from '../../shared/sitebouwer-model';
import { BRAND_KITS, SITE_SJABLONEN, type SiteSjabloonId } from '../../shared/sitebouwer-sjablonen';

export interface SiteBouwerPaginaProps {
  lang: BouwerTaal;
  tabContext: string;
}

function base64NaarBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function bytesNaarBase64(bytes: Uint8Array): string {
  let bin = '';
  const blok = 0x8000;
  for (let i = 0; i < bytes.length; i += blok) {
    bin += String.fromCharCode(...bytes.subarray(i, i + blok));
  }
  return btoa(bin);
}

function slaBestandOp(bytes: Uint8Array, naam: string, mime = 'application/zip'): void {
  const blob = new Blob([bytes as unknown as BlobPart], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = naam;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export default function SiteBouwerPagina({ lang, tabContext }: SiteBouwerPaginaProps) {
  const uk = lang === 'uk';
  const [sites, setSites] = useState<SiteSamenvatting[]>([]);
  const [laden, setLaden] = useState(true);
  const [fout, setFout] = useState<string | null>(null);
  const [actiefStudio, setActiefStudio] = useState<{
    doc: SiteDocument;
    revisies: SiteRevisieInfo[];
    signature?: string;
  } | null>(null);

  // Майстер створення нового сайту (12 шаблонів × 6 бренд-наборів)
  const [nieuwOpen, setNieuwOpen] = useState(false);
  const [titel, setTitel] = useState('');
  const [sjabloonId, setSjabloonId] = useState<SiteSjabloonId>('zakelijk');
  const [merkId, setMerkId] = useState<string>(BRAND_KITS[0].merkId);
  const [bezigMaken, setBezigMaken] = useState(false);
  const [bezigImport, setBezigImport] = useState(false);

  const herlaad = useCallback(async () => {
    setLaden(true);
    setFout(null);
    try {
      const r = await siteBouwerKlant.overzicht(tabContext);
      setSites(r.sites || []);
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    } finally {
      setLaden(false);
    }
  }, [tabContext]);

  useEffect(() => { void herlaad(); }, [herlaad]);

  const openSite = async (siteId: string) => {
    setFout(null);
    try {
      const res = await siteBouwerKlant.laadSite(tabContext, siteId);
      setActiefStudio({ doc: res.doc, revisies: res.revisies, signature: res.signature });
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    }
  };

  const maakSiteNu = async () => {
    setBezigMaken(true);
    setFout(null);
    try {
      const res = await siteBouwerKlant.maakSite(tabContext, {
        titel: titel.trim() || (uk ? 'Мій новий сайт' : 'Mijn nieuwe site'),
        sjabloonId,
        merkId,
        taal: lang,
      });
      setNieuwOpen(false);
      setTitel('');
      setActiefStudio({ doc: res.doc, revisies: [] });
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    } finally {
      setBezigMaken(false);
    }
  };

  const importeerBestand = async (ev: ChangeEvent<HTMLInputElement>) => {
    const bestand = ev.target.files?.[0];
    ev.target.value = '';
    if (!bestand) return;
    setBezigImport(true);
    setFout(null);
    try {
      const naam = bestand.name.toLowerCase();
      if (naam.endsWith('.zip')) {
        const bytes = new Uint8Array(await bestand.arrayBuffer());
        const bundelCheck = pakSiteBundelZipUit(bytes);
        if (naam.endsWith('.sitebouwer-bundel.zip') || bundelCheck.ok) {
          const ant = await siteBouwerKlant.bundelImporteren(tabContext, {
            zipBase64: bytesNaarBase64(bytes),
          });
          setActiefStudio({ doc: ant.doc, revisies: [] });
          return;
        }
        const res = importeerSiteUitZip(bytes, { standaardTitel: bestand.name.replace(/\.zip$/i, ''), taal: lang });
        if (!res.ok || !res.doc) throw new Error(res.fouten.join(', ') || 'ZIP_ONGELDIG');
        const opgeslagen = await siteBouwerKlant.importeerSite(tabContext, res.doc);
        setActiefStudio({ doc: opgeslagen.doc, revisies: [] });
        return;
      }

      let doc: SiteDocument | undefined;
      if (naam.endsWith('.json')) {
        const tekst = await bestand.text();
        const res = importeerSiteUitJson(tekst);
        if (!res.ok || !res.doc) throw new Error(res.fouten.join(', ') || 'JSON_ONGELDIG');
        doc = res.doc;
      } else if (naam.endsWith('.html') || naam.endsWith('.htm')) {
        const html = await bestand.text();
        const titelBasis = bestand.name.replace(/\.html?$/i, '') || (uk ? 'Імпортований сайт' : 'Geïmporteerde site');
        const { pagina } = importeerSchoneHtmlNaarPagina(html, { pad: '/', titel: titelBasis, taal: lang, isHome: true });
        doc = {
          schema: SITEBOUWER_SCHEMA,
          site: {
            id: maakId('site'),
            slug: normaliseerSlug(titelBasis),
            titel: pagina.titel || titelBasis,
            beschrijving: pagina.seo.beschrijving || '',
            taal: lang,
            status: 'concept',
            thema: BRAND_KITS[0],
            versie: 1,
          },
          paginas: [pagina],
        };
      } else {
        throw new Error(uk ? 'Підтримуються лише файли .sitebouwer-bundel.zip, .zip, .json або .html' : 'Alleen .sitebouwer-bundel.zip, .zip, .json of .html worden ondersteund');
      }
      const opgeslagen = await siteBouwerKlant.importeerSite(tabContext, doc);
      setActiefStudio({ doc: opgeslagen.doc, revisies: [] });
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    } finally {
      setBezigImport(false);
    }
  };

  const downloadZip = async (siteId: string, slug: string) => {
    setFout(null);
    try {
      try {
        const res = await siteBouwerKlant.statischExporteren(tabContext, { siteId, inclusiefConcept: true });
        slaBestandOp(base64NaarBytes(res.dataBase64), res.bestandsnaam || `${slug}-statisch.zip`);
        return;
      } catch {
        const res = await siteBouwerKlant.laadSite(tabContext, siteId);
        const bytes = maakSiteZip(res.doc);
        slaBestandOp(bytes, `${slug}-sitebouwer.zip`);
      }
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    }
  };

  const downloadBundel = async (siteId: string, slug: string) => {
    setFout(null);
    try {
      const res = await siteBouwerKlant.bundelExporteren(tabContext, siteId);
      slaBestandOp(base64NaarBytes(res.dataBase64), res.bestandsnaam || `${slug}.sitebouwer-bundel.zip`);
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    }
  };

  if (actiefStudio) {
    return (
      <BouwerStudio
        taal={lang}
        tabContext={tabContext}
        startDoc={actiefStudio.doc}
        startRevisies={actiefStudio.revisies}
        startSiteSignature={actiefStudio.signature}
        onTerug={() => { setActiefStudio(null); void herlaad(); }}
      />
    );
  }

  return (
    <section className='sb-beheer'>
      <header className='sb-beheer-kop'>
        <div>
          <h2>{uk ? 'Конструктор сайтів і сторінок' : 'Site- en paginabouwer'}</h2>
          <p>
            {uk
              ? 'Створюйте власні сайти з 12 галузевих шаблонів, налаштовуйте CMS-колекції, блог, форми, автоматизації, SEO й власні домени або імпортуйте .sitebouwer-bundel.zip / .zip / .json / HTML.'
              : 'Maak uw eigen sites vanuit 12 branchesjablonen, beheer CMS-collecties, blog, formulieren, automatiseringen, SEO en domeinen of importeer .sitebouwer-bundel.zip / .zip / .json / HTML.'}
          </p>
        </div>
        <div className='sb-site-kaart-acties'>
          <label className='secondary sb-import-knop'>
            <Upload size={15} /> {bezigImport ? (uk ? 'Імпорт…' : 'Importeren…') : (uk ? 'Імпортувати сайт (.bundel.zip / .zip / .json / HTML)' : 'Site importeren (.bundel.zip / .zip / .json / HTML)')}
            <input
              type='file'
              accept='.zip,.json,.html,.htm'
              disabled={bezigImport}
              onChange={(e) => void importeerBestand(e)}
              hidden
            />
          </label>
          <button type='button' className='primary' onClick={() => setNieuwOpen((v) => !v)}>
            <Plus size={16} /> {uk ? 'Створити сайт' : 'Nieuwe site'}
          </button>
        </div>
      </header>

      {fout && <div className='sb-fout-strook'>{fout}</div>}

      <div className='sb-host-hero-kaart'>
        <div>
          <h3><Sparkles size={17} /> {uk ? 'Живий редактор нашого сайту (Mijn Ruimte наживо)' : 'Live editor van onze eigen site (Mijn Ruimte)'}</h3>
          <p>
            {uk
              ? 'Редагуйте прямо на місці тексти, кнопки, кольори, картки, розташування блоків і додавайте нові секції, форми чи ШІ-віджети безпосередньо на будь-яку сторінку нашого сайту — або натисніть «Редактор сайту» у верхній панелі будь-якої сторінки.'
              : 'Bewerk teksten, knoppen, kleuren, kaarten, posities en voeg direct nieuwe secties, formulieren, eigen pagina’s of AI-widgets toe op elke pagina van onze site — of klik op «Site-editor» in de bovenbalk.'}
          </p>
        </div>
        <button
          type='button'
          className='primary'
          onClick={() => {
            window.dispatchEvent(new CustomEvent('sb:host-editor-open'));
            if (typeof window !== 'undefined') {
              const url = new URL(window.location.href);
              if (url.pathname === '/sites') url.pathname = '/';
              url.searchParams.set('sb_edit', '1');
              url.searchParams.set('tab', 'overview');
              window.location.assign(url.toString());
            }
          }}
        >
          <Rocket size={15} /> {uk ? 'Редагувати наш сайт наживо' : 'Onze site live bewerken'}
        </button>
      </div>

      {nieuwOpen && (
        <div className='sb-nieuw-kaart'>
          <h3><Sparkles size={16} /> {uk ? 'Новий сайт із шаблону (12 галузей)' : 'Nieuwe site vanuit sjabloon (12 branches)'}</h3>
          <label className='sb-veld'>
            <span>{uk ? 'Назва сайту' : 'Naam van de site'}</span>
            <input
              value={titel}
              placeholder={uk ? 'Наприклад: Студія кераміки або Особисте портфоліо' : 'Bijv. Keramiekstudio of Mijn portfolio'}
              onChange={(e) => setTitel(e.target.value)}
            />
          </label>

          <div className='sb-sjabloon-rooster'>
            {SITE_SJABLONEN.map((sj) => (
              <button
                key={sj.id}
                type='button'
                className={`sb-sjabloon-optie ${sjabloonId === sj.id ? 'is-actief' : ''}`}
                onClick={() => { setSjabloonId(sj.id); setMerkId(sj.standaardMerkId); }}
              >
                <small className='sb-sjabloon-cat'>{sj.categorie[lang]}</small>
                <strong>{sj.titel[lang]}</strong>
                <span>{sj.beschrijving[lang]}</span>
              </button>
            ))}
          </div>

          <div className='sb-merk-kiezer'>
            <span><Paintbrush size={14} /> {uk ? 'Палітра бренду:' : 'Merkset:'}</span>
            <div className='sb-merk-chips'>
              {BRAND_KITS.map((k) => (
                <button
                  key={k.merkId}
                  type='button'
                  className={merkId === k.merkId ? 'is-actief' : ''}
                  onClick={() => setMerkId(k.merkId)}
                >
                  <i style={{ background: k.primair }} /> {k.naam.split('·')[uk ? 0 : 1]?.trim() || k.naam}
                </button>
              ))}
            </div>
          </div>

          <div className='sb-nieuw-acties'>
            <button type='button' className='secondary' onClick={() => setNieuwOpen(false)}>{uk ? 'Скасувати' : 'Annuleren'}</button>
            <button type='button' className='primary' disabled={bezigMaken} onClick={() => void maakSiteNu()}>
              <Rocket size={15} /> {bezigMaken ? (uk ? 'Створюю…' : 'Aanmaken…') : (uk ? 'Відкрити в редакторі' : 'Openen in editor')}
            </button>
          </div>
        </div>
      )}

      {laden ? (
        <div className='sb-laden'>{uk ? 'Завантаження ваших сайтів…' : 'Sites laden…'}</div>
      ) : sites.length === 0 ? (
        <div className='sb-leeg-kaart'>
          <Globe size={28} />
          <strong>{uk ? 'Ще немає жодного сайту' : 'Nog geen sites'}</strong>
          <p>{uk ? 'Натисніть «Створити сайт» або імпортуйте готовий .sitebouwer-bundel.zip / .zip / .json / .html.' : 'Klik op «Nieuwe site» of importeer een bestaand .sitebouwer-bundel.zip / .zip / .json / .html-pakket.'}</p>
        </div>
      ) : (
        <div className='sb-sites-rooster'>
          {sites.map((s) => (
            <article key={s.id} className='sb-site-kaart'>
              <div className='sb-site-kaart-kop'>
                <div>
                  <strong>{s.titel}</strong>
                  <code>/s/{s.slug}</code>
                </div>
                <span className={`sb-status-pil is-${s.status}`}>
                  {s.status === 'gepubliceerd' ? (uk ? 'Опубліковано' : 'Gepubliceerd') : (uk ? 'Чернетка' : 'Concept')}
                </span>
              </div>
              {s.beschrijving && <p>{s.beschrijving}</p>}
              <div className='sb-site-kaart-acties'>
                <button type='button' className='primary' onClick={() => void openSite(s.id)}>
                  {uk ? 'Редагувати в студії' : 'Bewerken in studio'}
                </button>
                {s.heeftPublicatie && (
                  <a className='secondary sb-link-btn' href={`/s/${s.slug}`} target='_blank' rel='noreferrer'>
                    <ExternalLink size={14} /> {uk ? 'Відкрити' : 'Openen'}
                  </a>
                )}
                <button type='button' className='secondary' title={uk ? 'Експорт статичного HTML/CSS/JS ZIP' : 'Statisch HTML/CSS/JS ZIP exporteren'} onClick={() => void downloadZip(s.id, s.slug)}>
                  <Download size={14} />
                </button>
                <button type='button' className='secondary' title={uk ? 'Портативний пакет (.sitebouwer-bundel.zip)' : 'Draagbare bundel (.sitebouwer-bundel.zip)'} onClick={() => void downloadBundel(s.id, s.slug)}>
                  <Archive size={14} />
                </button>
                <button
                  type='button'
                  className='secondary'
                  title={uk ? 'Видалити сайт' : 'Verwijderen'}
                  onClick={async () => {
                    setFout(null);
                    try {
                      await siteBouwerKlant.verwijderSite(tabContext, s.id);
                      void herlaad();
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
    </section>
  );
}
