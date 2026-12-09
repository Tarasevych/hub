// SITEBOUWER-001 (Етап 3) — панель SEO, Google/OpenGraph прев’ю, JSON-LD, оптимізатор «До / Після»,
// менеджер перенаправлень 301/302 та прив’язка власних доменів (DOMEIN-001 vitrine).
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight, Check, Code2, ExternalLink, Globe, Link2, Plus, Search, Sparkles, Trash2, Wand2, X,
} from 'lucide-react';
import { api } from '../platform/client';
import type { DomeinKoppeling } from '../../backend/sitebouwer-vitrine';
import type { BouwerTaal, SiteDocument, SitePagina } from '../../shared/sitebouwer-model';
import {
  SCHEMA_SOORTEN,
  bouwPaginaSeoMetaHtml,
  genereerSeoOptimalisatieVoorstellen,
  pasAlleSeoVoorstellenToe,
  pasSeoVoorstelToe,
  valideerRedirectRegel,
  type RedirectRegel,
  type SchemaSoort,
  type SeoUitgebreid,
  type SeoVoorstel,
} from '../../shared/sitebouwer-seo';

export interface BouwerSeoDomeinPaneelProps {
  taal: BouwerTaal;
  tabContext: string;
  doc: SiteDocument;
  actiefPagina: SitePagina;
  onUpdatePagina: (patch: Partial<SitePagina>) => void;
  onSluiten?: () => void;
}

type PaneelTab = 'seo' | 'redirects' | 'domein';

export default function BouwerSeoDomeinPaneel({
  taal,
  tabContext,
  doc,
  actiefPagina,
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

  // Форма власного домену
  const [domeinHost, setDomeinHost] = useState('');
  const [isPrimair, setIsPrimair] = useState(true);

  // SEO «До / Після»
  const [voorstellen, setVoorstellen] = useState<SeoVoorstel[]>([]);
  const [toonMetaBron, setToonMetaBron] = useState(false);

  const seoExtra = useMemo(
    () => ({ ...actiefPagina.seo, ...(actiefPagina.seoUitgebreid ?? {}) }) as SitePagina['seo'] & SeoUitgebreid,
    [actiefPagina.seo, actiefPagina.seoUitgebreid],
  );
  const primaireHost = domeinen.find((d) => d.isPrimair)?.domeinHost || domeinen[0]?.domeinHost || '';
  const basisUrl = seoExtra.canonicalBaseUrl || (primaireHost ? `https://${primaireHost}` : '');

  const laadOverzicht = useCallback(async () => {
    setLaden(true);
    setFout(null);
    try {
      const res = await api.post('/api/owner/sitebouwer/vitrine/overzicht', {
        siteId: doc.site.id,
        service: 'hub',
        tabContext,
      });
      const data = res.data as { ok?: boolean; redirects?: RedirectRegel[]; domeinen?: DomeinKoppeling[] };
      setRedirects(Array.isArray(data.redirects) ? data.redirects : []);
      setDomeinen(Array.isArray(data.domeinen) ? data.domeinen : []);
    } catch {
      // У режимі автономного прев’ю не блокуємо локальне редагування SEO
    } finally {
      setLaden(false);
    }
  }, [doc.site.id, tabContext]);

  useEffect(() => {
    void laadOverzicht();
  }, [laadOverzicht]);

  useEffect(() => {
    setVoorstellen([]);
    setFout(null);
    setMelding(null);
  }, [actiefPagina.id]);

  const liveMetaHtml = useMemo(
    () => bouwPaginaSeoMetaHtml({ doc, pagina: actiefPagina, seo: seoExtra, basisUrl }),
    [doc, actiefPagina, seoExtra, basisUrl],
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
      { vanPad, naarPad, statusCode, taalCode, actief: true },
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
        actief: true,
        service: 'hub',
        tabContext,
      });
      const data = res.data as { regel: RedirectRegel };
      setRedirects((prev) => [...prev.filter((r) => r.vanPad !== data.regel.vanPad), data.regel]);
      setVanPad('');
      setNaarPad('');
      setMelding(uk ? 'Перенаправлення збережено.' : 'Omleiding opgeslagen.');
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    }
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
      setMelding(uk ? `Домен ${data.koppeling.domeinHost} прив’язано до вітрини.` : `Domein ${data.koppeling.domeinHost} gekoppeld aan etalage.`);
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
  const snippetUrl = `${basisUrl || `https://tarasevych.com/s/${doc.site.slug}`}${actiefPagina.pad === '/' ? '' : actiefPagina.pad}`;

  return (
    <aside className='sb-inspecteur' aria-label={uk ? 'SEO, перенаправлення та домен' : 'SEO, omleidingen en domein'}>
      <header className='sb-insp-kop'>
        <div>
          <strong>{uk ? 'SEO і вітрина' : 'SEO & Etalage'}</strong>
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
          <Search size={13} /> SEO
        </button>
        <button type='button' className={tab === 'redirects' ? 'is-actief' : ''} onClick={() => setTab('redirects')}>
          <Link2 size={13} /> 301/302
        </button>
        <button type='button' className={tab === 'domein' ? 'is-actief' : ''} onClick={() => setTab('domein')}>
          <Globe size={13} /> {uk ? 'Домен' : 'Domein'}
        </button>
      </div>

      {fout && <div className='sb-fout-strook'>{fout}</div>}
      {melding && <div className='sb-status-toast'><span>{melding}</span></div>}

      {tab === 'seo' && (
        <div className='sb-insp-veldengroep'>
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
        </div>
      )}

      {tab === 'redirects' && (
        <div className='sb-insp-veldengroep'>
          <p style={{ margin: 0, fontSize: '0.82rem', opacity: 0.85 }}>
            {uk
              ? 'Налаштуйте перенаправлення 301/302. Самопетлі та ланцюжки блокуються автоматично.'
              : 'Beheer 301/302-omleidingen. Zelflussen en ketens worden automatisch geweigerd.'}
          </p>
          <label>
            <span>{uk ? 'Зі шляху (/старий-шлях)' : 'Van pad (/oud-pad)'}</span>
            <input value={vanPad} placeholder='/oud' onChange={(e) => setVanPad(e.target.value)} />
          </label>
          <label>
            <span>{uk ? 'На адресу (/новий або https://…)' : 'Naar pad (/nieuw of https://…)'}</span>
            <input value={naarPad} placeholder='/nieuw' onChange={(e) => setNaarPad(e.target.value)} />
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
                  <strong>{r.vanPad} <ArrowRight size={12} /> {r.naarPad}</strong>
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

      {tab === 'domein' && (
        <div className='sb-insp-veldengroep'>
          <div className='sb-insp-werkblad-kaart'>
            <small>{uk ? 'Системна адреса вітрини:' : 'Systeemadres etalage:'}</small>
            <a className='sb-link-btn' href={`/s/${doc.site.slug}`} target='_blank' rel='noreferrer'>
              <ExternalLink size={13} /> /s/{doc.site.slug}
            </a>
          </div>

          <label>
            <span>{uk ? 'Власний домен або піддомен (DOMEIN-001 vitrine)' : 'Eigen domein of subdomein (vitrine)'}</span>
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
