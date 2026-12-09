// SITEBOUWER-001 (Етап 1) — кабінет сайтів у вкладці «Мій простір → Сайти»: створення з шаблону, відкриття студії, ZIP-експорт та публікація.
import { useCallback, useEffect, useState } from 'react';
import { Download, ExternalLink, Globe, Paintbrush, Plus, Rocket, Sparkles, Trash2 } from 'lucide-react';
import BouwerStudio from './BouwerStudio';
import { siteBouwerKlant, type SiteSamenvatting } from './sitebouwer-client';
import './sitebouwer.css';
import { maakSiteZip } from '../../shared/sitebouwer-compiler';
import type { BouwerTaal, SiteDocument, SiteRevisieInfo } from '../../shared/sitebouwer-model';
import { BRAND_KITS, SITE_SJABLONEN, type SiteSjabloonDef } from '../../shared/sitebouwer-sjablonen';

export interface SiteBouwerPaginaProps {
  lang: BouwerTaal;
  tabContext: string;
}

export default function SiteBouwerPagina({ lang, tabContext }: SiteBouwerPaginaProps) {
  const uk = lang === 'uk';
  const [sites, setSites] = useState<SiteSamenvatting[]>([]);
  const [laden, setLaden] = useState(true);
  const [fout, setFout] = useState<string | null>(null);
  const [actiefStudio, setActiefStudio] = useState<{ doc: SiteDocument; revisies: SiteRevisieInfo[] } | null>(null);

  // Майстер створення нового сайту
  const [nieuwOpen, setNieuwOpen] = useState(false);
  const [titel, setTitel] = useState('');
  const [sjabloonId, setSjabloonId] = useState<SiteSjabloonDef['id']>('zakelijk');
  const [merkId, setMerkId] = useState<string>(BRAND_KITS[0].merkId);
  const [bezigMaken, setBezigMaken] = useState(false);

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
    const res = await siteBouwerKlant.laadSite(tabContext, siteId);
    setActiefStudio({ doc: res.doc, revisies: res.revisies });
  };

  const maakSiteNu = async () => {
    setBezigMaken(true);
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

  const downloadZip = async (siteId: string, slug: string) => {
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
  };

  if (actiefStudio) {
    return (
      <BouwerStudio
        taal={lang}
        tabContext={tabContext}
        startDoc={actiefStudio.doc}
        startRevisies={actiefStudio.revisies}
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
              ? 'Створюйте власні сайти, перетягуйте елементи в один клік, генеруйте блоки за описом ШІ та вивантажуйте автономний ZIP без прив’язки до хмари.'
              : 'Maak uw eigen sites, versleep elementen met één klik, genereer blokken met AI en exporteer een zelfstandig ZIP-pakket zonder vendor lock-in.'}
          </p>
        </div>
        <button type='button' className='primary' onClick={() => setNieuwOpen((v) => !v)}>
          <Plus size={16} /> {uk ? 'Створити сайт' : 'Nieuwe site'}
        </button>
      </header>

      {fout && <div className='sb-fout-strook'>{fout}</div>}

      {nieuwOpen && (
        <div className='sb-nieuw-kaart'>
          <h3><Sparkles size={16} /> {uk ? 'Новий сайт із шаблону' : 'Nieuwe site vanuit sjabloon'}</h3>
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
          <p>{uk ? 'Натисніть «Створити сайт», щоб відкрити візуальну студію у стилі Wix Harmony.' : 'Klik op «Nieuwe site» om de visuele studio te openen.'}</p>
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
                    await siteBouwerKlant.verwijderSite(tabContext, s.id);
                    void herlaad();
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
