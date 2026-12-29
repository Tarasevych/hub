// SITEBOUWER-005 — кабінет сайтів у вкладці «Мій простір → Сайти»: 12 галузевих шаблонів,
// імпорт в один клік (.zip / .json / HTML), відкриття студії Wix Harmony, ZIP-експорт та публікація.
import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import { ArrowLeft, Download, ExternalLink, Globe, Monitor, Paintbrush, Plus, Rocket, Smartphone, Sparkles, Tablet, Trash2, Upload } from 'lucide-react';
import { canonicalNavigationUrl, type TargetService } from '../canoniek-navigatie';
import KeuzeMenu from '../ontwerp/KeuzeMenu';
import BouwerStudio from './BouwerWerkplaats';
import { siteBouwerKlant, type SiteSamenvatting } from './sitebouwer-client';
import './sitebouwer.css';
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

const LIVE_HOST_DOELEN: ReadonlyArray<{ id: string; dienst: TargetService; tab: string; uk: string; nl: string }> = [
  { id: 'hub/overview', dienst: 'hub', tab: 'overview', uk: 'Мій простір — Огляд', nl: 'Mijn Ruimte — Overzicht' },
  { id: 'hub/tasks', dienst: 'hub', tab: 'tasks', uk: 'Мій простір — Завдання', nl: 'Mijn Ruimte — Taken' },
  { id: 'hub/calendar', dienst: 'hub', tab: 'calendar', uk: 'Мій простір — Календар', nl: 'Mijn Ruimte — Agenda' },
  { id: 'hub/notes', dienst: 'hub', tab: 'notes', uk: 'Мій простір — Нотатки', nl: 'Mijn Ruimte — Notities' },
  { id: 'ai/workspace', dienst: 'ai', tab: 'workspace', uk: 'ШІ для вас — Робоча область', nl: 'AI voor u — Werkgebied' },
  { id: 'mail/inbox', dienst: 'mail', tab: 'inbox', uk: 'Пошта — Вхідні', nl: 'E-mail — Postvak IN' },
  { id: 'cloud/overview', dienst: 'cloud', tab: 'overview', uk: 'Хмара — Огляд', nl: 'Cloud — Overzicht' },
  { id: 'github/overview', dienst: 'github', tab: 'overview', uk: 'GitHub — Огляд', nl: 'GitHub — Overzicht' },
  { id: 'crm/overview', dienst: 'crm', tab: 'overview', uk: 'CRM — Огляд', nl: 'CRM — Overzicht' },
  { id: 'huis/overview', dienst: 'huis', tab: 'overview', uk: 'Розумний дім — Огляд', nl: 'Slim huis — Overzicht' },
  { id: 'identity/personalization', dienst: 'identity', tab: 'personalization', uk: 'Налаштування — Персоналізація', nl: 'Instellingen — Personalisatie' },
];

export default function SiteBouwerPagina({ lang, tabContext }: SiteBouwerPaginaProps) {
  const uk = lang === 'uk';
  const [sites, setSites] = useState<SiteSamenvatting[]>([]);
  const [laden, setLaden] = useState(true);
  const [fout, setFout] = useState<string | null>(null);
  const [actiefStudio, setActiefStudio] = useState<{ doc: SiteDocument; revisies: SiteRevisieInfo[] } | null>(null);
  const [liveHostOpen, setLiveHostOpen] = useState(() => typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('sb_live') === '1');
  const [liveHostDoel, setLiveHostDoel] = useState('hub/overview');
  const [liveApparaat, setLiveApparaat] = useState<'telefoon' | 'tablet' | 'computer'>('computer');
  const autoOpenRef = useRef(false);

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

  const openSite = useCallback(async (siteId: string) => {
    setFout(null);
    try {
      const res = await siteBouwerKlant.laadSite(tabContext, siteId);
      setActiefStudio({ doc: res.doc, revisies: res.revisies });
      if (typeof window !== 'undefined') {
        const u = new URL(window.location.href);
        u.searchParams.set('sb_site', siteId);
        window.history.replaceState(null, '', u.toString());
      }
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    }
  }, [tabContext]);

  // Автоматичне відновлення відкритої студії після F5 (за ?sb_site=... або ?sb_voorbeeld=1)
  useEffect(() => {
    if (autoOpenRef.current || actiefStudio || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const doelSiteId = params.get('sb_site');
    if (doelSiteId) {
      autoOpenRef.current = true;
      void openSite(doelSiteId);
    } else if (params.get('sb_voorbeeld') === '1' && sites.length > 0) {
      autoOpenRef.current = true;
      void openSite(sites[0].id);
    }
  }, [actiefStudio, openSite, sites]);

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
      let doc: SiteDocument | undefined;
      const naam = bestand.name.toLowerCase();
      if (naam.endsWith('.zip')) {
        const bytes = new Uint8Array(await bestand.arrayBuffer());
        const res = importeerSiteUitZip(bytes, { standaardTitel: bestand.name.replace(/\.zip$/i, ''), taal: lang });
        if (!res.ok || !res.doc) throw new Error(res.fouten.join(', ') || 'ZIP_ONGELDIG');
        doc = res.doc;
      } else if (naam.endsWith('.json')) {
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
        throw new Error(uk ? 'Підтримуються лише файли .zip, .json або .html' : 'Alleen .zip, .json of .html worden ondersteund');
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
      const res = await siteBouwerKlant.laadSite(tabContext, siteId);
      const bytes = maakSiteZip(res.doc);
      const blob = new Blob([bytes as unknown as BlobPart], { type: 'application/zip' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${slug}-sitebouwer.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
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
        onTerug={() => {
          setActiefStudio(null);
          if (typeof window !== 'undefined') {
            const u = new URL(window.location.href);
            u.searchParams.delete('sb_site');
            u.searchParams.delete('sb_voorbeeld');
            u.searchParams.delete('sb_pad');
            window.history.replaceState(null, '', u.toString());
          }
          void herlaad();
        }}
      />
    );
  }

  if (liveHostOpen) {
    const gekozenDoel = LIVE_HOST_DOELEN.find((d) => d.id === liveHostDoel) || LIVE_HOST_DOELEN[0];
    const basisHref = canonicalNavigationUrl(gekozenDoel.dienst, gekozenDoel.tab, lang);
    const frameUrl = (() => {
      try {
        const u = new URL(basisHref, typeof window !== 'undefined' ? window.location.origin : 'https://hub.tarasevych.com');
        u.searchParams.set('sb_edit', '1');
        return u.toString();
      } catch {
        return '/?sb_edit=1';
      }
    })();
    return (
      <section className='sb-live-host-studio' data-sb-live-studio={liveApparaat}>
        <header className='sb-live-host-balk'>
          <button
            type='button'
            className='secondary'
            onClick={() => {
              setLiveHostOpen(false);
              if (typeof window !== 'undefined') {
                const u = new URL(window.location.href);
                u.searchParams.delete('sb_live');
                window.history.replaceState(null, '', u.toString());
              }
            }}
          >
            <ArrowLeft size={15} /> {uk ? 'До списку сайтів' : 'Terug naar sites'}
          </button>
          <div className='sb-live-host-kiezer'>
            <KeuzeMenu
              breed
              value={gekozenDoel.id}
              ariaLabel={uk ? 'Сторінка для редагування' : 'Te bewerken pagina'}
              onChange={setLiveHostDoel}
              options={LIVE_HOST_DOELEN.map((d) => ({ value: d.id, label: uk ? d.uk : d.nl }))}
            />
          </div>
          <div className='sb-live-host-apparaten' role='group' aria-label={uk ? 'Режим екрана' : 'Schermmodus'}>
            <button type='button' className={liveApparaat === 'telefoon' ? 'is-actief' : ''} aria-pressed={liveApparaat === 'telefoon'} onClick={() => setLiveApparaat('telefoon')}>
              <Smartphone size={15} /> <span>{uk ? 'Мобільний' : 'Mobiel'}</span>
            </button>
            <button type='button' className={liveApparaat === 'tablet' ? 'is-actief' : ''} aria-pressed={liveApparaat === 'tablet'} onClick={() => setLiveApparaat('tablet')}>
              <Tablet size={15} /> <span>{uk ? 'Планшет' : 'Tablet'}</span>
            </button>
            <button type='button' className={liveApparaat === 'computer' ? 'is-actief' : ''} aria-pressed={liveApparaat === 'computer'} onClick={() => setLiveApparaat('computer')}>
              <Monitor size={15} /> <span>{uk ? 'Комп’ютер' : 'Computer'}</span>
            </button>
          </div>
          <a className='secondary sb-link-btn' href={frameUrl} target='_blank' rel='noreferrer'>
            <ExternalLink size={14} /> {uk ? 'На весь екран' : 'Volledig scherm'}
          </a>
        </header>
        <div className='sb-live-host-canvas'>
          <div className={`sb-live-host-kader is-${liveApparaat}`}>
            <iframe
              key={`${gekozenDoel.id}:${lang}`}
              className='sb-live-host-frame'
              src={frameUrl}
              title={uk ? `Живий перегляд і редагування: ${gekozenDoel.uk}` : `Live voorvertoning en bewerking: ${gekozenDoel.nl}`}
            />
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className='sb-beheer'>
      <header className='sb-beheer-kop'>
        <div>
          <h2>{uk ? 'Конструктор сайтів і сторінок' : 'Site- en paginabouwer'}</h2>
          <p>
            {uk
              ? 'Створюйте власні сайти з 12 галузевих шаблонів, налаштовуйте CMS-колекції, форми, SEO й власні домени або імпортуйте .zip/.json/.html в один клік.'
              : 'Maak uw eigen sites vanuit 12 branchesjablonen, beheer CMS-collecties, formulieren, SEO en domeinen of importeer .zip/.json/.html met één klik.'}
          </p>
        </div>
        <div className='sb-site-kaart-acties'>
          <label className='secondary sb-import-knop'>
            <Upload size={15} /> {bezigImport ? (uk ? 'Імпорт…' : 'Importeren…') : (uk ? 'Імпортувати сайт (.zip / .json / HTML)' : 'Site importeren (.zip / .json / HTML)')}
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
              ? 'Відкрийте вбудоване живе вікно будь-якого піддомену чи сторінки нашого сайту з перемикачем мобільного, планшетного та комп’ютерного екрана й редагуйте тексти, кнопки, кольори та блоки прямо на місці.'
              : 'Open een ingebouwd live venster van elk subdomein of elke pagina van onze site met schakelaar voor mobiel, tablet en computer en bewerk teksten, knoppen, kleuren en blokken direct ter plekke.'}
          </p>
        </div>
        <button
          type='button'
          className='primary'
          onClick={() => {
            setLiveHostOpen(true);
            if (typeof window !== 'undefined') {
              const url = new URL(window.location.href);
              url.searchParams.set('sb_live', '1');
              window.history.replaceState(null, '', url.toString());
            }
          }}
        >
          <Rocket size={15} /> {uk ? 'Відкрити живий редактор сайту' : 'Live site-editor openen'}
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
          <p>{uk ? 'Натисніть «Створити сайт» або імпортуйте готовий .zip/.json/.html у студію SiteBouwer.' : 'Klik op «Nieuwe site» of importeer een bestaand .zip/.json/.html-pakket.'}</p>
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
                <button type='button' className='secondary' title={uk ? 'Експорт ZIP' : 'ZIP exporteren'} onClick={() => void downloadZip(s.id, s.slug)}>
                  <Download size={14} />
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
