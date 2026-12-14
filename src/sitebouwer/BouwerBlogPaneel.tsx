// SITEBOUWER-009 (Блок 5) — панель вбудованого блогу: статті/чернетки, категорії, теги, автори,
// час читання, модерація коментарів, налаштування та інтеграція з Пропозиціями (Aanbod) і Бронюванням.
import { useCallback, useEffect, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Eye,
  Heart,
  MessageSquare,
  Plus,
  Rss,
  Save,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../platform/client';
import {
  STANDAARD_BLOG_INSTELLINGEN,
  berekenLeestijdMinuten,
  demoBlogBerichtenVoorSite,
  normaliseerBlogSlug,
  type BlogBericht,
  type BlogInstellingen,
  type BlogReactie,
  type BlogReactieStatus,
} from '../../shared/sitebouwer-blog';
import type { BouwerTaal } from '../../shared/sitebouwer-model';

export interface BouwerBlogPaneelProps {
  taal: BouwerTaal;
  tabContext: string;
  siteId: string;
  siteSlug?: string;
  onSluiten?: () => void;
}

type BlogTab = 'berichten' | 'reacties' | 'instellingen';

export default function BouwerBlogPaneel({
  taal,
  tabContext,
  siteId,
  siteSlug,
  onSluiten,
}: BouwerBlogPaneelProps) {
  const uk = taal === 'uk';
  const [tab, setTab] = useState<BlogTab>('berichten');
  const [berichten, setBerichten] = useState<BlogBericht[]>([]);
  const [reacties, setReacties] = useState<BlogReactie[]>([]);
  const [instellingen, setInstellingen] = useState<BlogInstellingen>(STANDAARD_BLOG_INSTELLINGEN);
  const [fout, setFout] = useState<string | null>(null);
  const [melding, setMelding] = useState<string | null>(null);

  // Редактор статті
  const [bewerkId, setBewerkId] = useState<string | undefined>(undefined);
  const [titel, setTitel] = useState('');
  const [slug, setSlug] = useState('');
  const [samenvatting, setSamenvatting] = useState('');
  const [inhoudHtml, setInhoudHtml] = useState('<p></p>');
  const [omslagUrl, setOmslagUrl] = useState('');
  const [auteurNaam, setAuteurNaam] = useState(uk ? 'Редакція' : 'Redactie');
  const [categorie, setCategorie] = useState('algemeen');
  const [tagsTekst, setTagsTekst] = useState('');
  const [aanbodTekst, setAanbodTekst] = useState('');
  const [afspraakSlug, setAfspraakSlug] = useState('');
  const [status, setStatus] = useState<'concept' | 'gepubliceerd'>('concept');
  const [zoek, setZoek] = useState('');

  const post = useCallback(
    async <T,>(pad: string, lichaam: Record<string, unknown> = {}): Promise<T> => {
      const res = await api.post(pad, { ...lichaam, service: 'hub', tabContext, siteId });
      return res.data as T;
    },
    [tabContext, siteId],
  );

  const laadOverzicht = useCallback(async () => {
    setFout(null);
    try {
      const res = await post<{
        ok: boolean;
        berichten: BlogBericht[];
        instellingen: BlogInstellingen;
        reacties: BlogReactie[];
      }>('/api/owner/sitebouwer/blog/overzicht', { zoek: zoek.trim() || undefined });
      setBerichten(res.berichten || []);
      setInstellingen(res.instellingen || STANDAARD_BLOG_INSTELLINGEN);
      setReacties(res.reacties || []);
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    }
  }, [post, zoek]);

  useEffect(() => {
    void laadOverzicht();
  }, [laadOverzicht]);

  const resetForm = () => {
    setBewerkId(undefined);
    setTitel('');
    setSlug('');
    setSamenvatting('');
    setInhoudHtml('<p></p>');
    setOmslagUrl('');
    setAuteurNaam(instellingen.auteurs[0] || (uk ? 'Редакція' : 'Redactie'));
    setCategorie(instellingen.categorieen[0] || 'algemeen');
    setTagsTekst('');
    setAanbodTekst('');
    setAfspraakSlug('');
    setStatus('concept');
  };

  const laadInForm = (b: BlogBericht) => {
    setBewerkId(b.id);
    setTitel(b.titel);
    setSlug(b.slug);
    setSamenvatting(b.samenvatting);
    setInhoudHtml(b.inhoudHtml);
    setOmslagUrl(b.omslagUrl);
    setAuteurNaam(b.auteurNaam);
    setCategorie(b.categorie);
    setTagsTekst(b.tags.join(', '));
    setAanbodTekst((b.aanbodSlugs || []).join(', '));
    setAfspraakSlug(b.afspraakSlug || '');
    setStatus(b.status);
  };

  const bewaarBericht = async (doelStatus?: 'concept' | 'gepubliceerd') => {
    if (!titel.trim()) return;
    setFout(null);
    setMelding(null);
    try {
      const tags = tagsTekst.split(',').map((s) => s.trim()).filter(Boolean);
      const aanbodSlugs = aanbodTekst.split(',').map((s) => s.trim()).filter(Boolean);
      const res = await post<{ ok: boolean; bericht: BlogBericht }>('/api/owner/sitebouwer/blog/bewaren', {
        berichtId: bewerkId,
        slug: slug.trim() || normaliseerBlogSlug(titel, 'bericht'),
        titel: titel.trim(),
        samenvatting: samenvatting.trim(),
        inhoudHtml,
        omslagUrl: omslagUrl.trim(),
        auteurNaam: auteurNaam.trim() || 'Редакція',
        categorie: categorie.trim() || 'algemeen',
        tags,
        aanbodSlugs,
        afspraakSlug: afspraakSlug.trim(),
        status: doelStatus ?? status,
      });
      await laadOverzicht();
      setBewerkId(res.bericht.id);
      setStatus(res.bericht.status);
      setMelding(uk ? 'Статтю збережено.' : 'Artikel opgeslagen.');
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    }
  };

  const zaaiDemoArtikelen = async () => {
    setFout(null);
    try {
      const demos = demoBlogBerichtenVoorSite(siteId, taal);
      for (const d of demos) {
        await post('/api/owner/sitebouwer/blog/bewaren', {
          slug: d.slug,
          titel: d.titel,
          samenvatting: d.samenvatting,
          inhoudHtml: d.inhoudHtml,
          auteurNaam: d.auteurNaam,
          categorie: d.categorie,
          tags: d.tags,
          status: 'gepubliceerd',
        }).catch(() => undefined);
      }
      await laadOverzicht();
      setMelding(uk ? 'Демо-статті блогу додано.' : 'Demo-blogartikelen toegevoegd.');
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    }
  };

  const wisselPublicatie = async (berichtId: string, actie: 'publiceer' | 'depubliceer') => {
    setFout(null);
    try {
      await post('/api/owner/sitebouwer/blog/publiceren', { berichtId, actie });
      await laadOverzicht();
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    }
  };

  const verwijderBericht = async (berichtId: string) => {
    setFout(null);
    try {
      await post('/api/owner/sitebouwer/blog/verwijderen', { berichtId });
      if (bewerkId === berichtId) resetForm();
      await laadOverzicht();
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    }
  };

  const modereerReactie = async (reactieId: string, nieuwStatus: BlogReactieStatus) => {
    setFout(null);
    try {
      await post('/api/owner/sitebouwer/blog/reacties/modereren', { reactieId, status: nieuwStatus });
      await laadOverzicht();
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    }
  };

  const bewaarInstellingenNu = async () => {
    setFout(null);
    setMelding(null);
    try {
      const res = await post<{ ok: boolean; instellingen: BlogInstellingen }>(
        '/api/owner/sitebouwer/blog/instellingen/bewaren',
        { instellingen },
      );
      setInstellingen(res.instellingen);
      setMelding(uk ? 'Налаштування блогу збережено.' : 'Bloginstellingen opgeslagen.');
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    }
  };

  const leestijd = berekenLeestijdMinuten(inhoudHtml);

  return (
    <section className='sb-beheer'>
      <header className='sb-beheer-kop'>
        <div>
          <h2><BookOpen size={20} /> {uk ? 'Вбудований блог і пропозиції' : 'Ingebouwde blog & aanbodkoppeling'}</h2>
          <p>
            {uk
              ? 'Статті, чернетки, категорії, теги, автори, час читання, коментарі з модерацією, RSS/Atom та переходи на Пропозиції й Бронювання.'
              : 'Artikelen, concepten, categorieën, tags, auteurs, leestijd, gemodereerde reacties, RSS/Atom en koppeling met Aanbod & Afspraak.'}
          </p>
        </div>
        <div className='sb-boven-rechts'>
          {siteSlug && (
            <a className='sb-btn-ghost' href={`/s/${encodeURIComponent(siteSlug)}/rss.xml`} target='_blank' rel='noreferrer'>
              <Rss size={14} /> RSS
            </a>
          )}
          <button type='button' className='secondary' onClick={() => void zaaiDemoArtikelen()}>
            <Plus size={14} /> {uk ? 'Демо-статті' : 'Demo-artikelen'}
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

      <div className='sb-insp-tabs'>
        <button type='button' className={tab === 'berichten' ? 'is-actief' : ''} onClick={() => setTab('berichten')}>
          <BookOpen size={14} /> {uk ? `Статті (${berichten.length})` : `Artikelen (${berichten.length})`}
        </button>
        <button type='button' className={tab === 'reacties' ? 'is-actief' : ''} onClick={() => setTab('reacties')}>
          <MessageSquare size={14} /> {uk ? `Коментарі (${reacties.length})` : `Reacties (${reacties.length})`}
        </button>
        <button type='button' className={tab === 'instellingen' ? 'is-actief' : ''} onClick={() => setTab('instellingen')}>
          <Settings size={14} /> {uk ? 'Налаштування блогу' : 'Bloginstellingen'}
        </button>
      </div>

      {tab === 'berichten' && (
        <div className='sb-nieuw-kaart'>
          <div className='sb-beheer-kop'>
            <h3>{bewerkId ? (uk ? 'Редагувати статтю' : 'Artikel bewerken') : (uk ? 'Нова стаття блогу' : 'Nieuw blogartikel')}</h3>
            <div className='sb-boven-rechts'>
              <span className='sb-status-pil'>{leestijd} {uk ? 'хв читання' : 'min leestijd'}</span>
              {bewerkId && (
                <button type='button' className='secondary' onClick={resetForm}>
                  {uk ? 'Нова стаття' : 'Nieuw artikel'}
                </button>
              )}
            </div>
          </div>

          <div className='sb-insp-grid2'>
            <label className='sb-veld'>
              <span>{uk ? 'Заголовок' : 'Titel'}</span>
              <input value={titel} onChange={(e) => setTitel(e.target.value)} />
            </label>
            <label className='sb-veld'>
              <span>{uk ? 'URL-slug (/post/...)' : 'URL-slug (/post/...)'}</span>
              <input value={slug} onChange={(e) => setSlug(e.target.value)} placeholder='mijn-artikel' />
            </label>
            <label className='sb-veld'>
              <span>{uk ? 'Автор' : 'Auteur'}</span>
              <input value={auteurNaam} onChange={(e) => setAuteurNaam(e.target.value)} />
            </label>
            <label className='sb-veld'>
              <span>{uk ? 'Категорія' : 'Categorie'}</span>
              <select value={categorie} onChange={(e) => setCategorie(e.target.value)}>
                {instellingen.categorieen.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </label>
            <label className='sb-veld'>
              <span>{uk ? 'Теги (через кому)' : 'Tags (komma-gescheiden)'}</span>
              <input value={tagsTekst} onChange={(e) => setTagsTekst(e.target.value)} placeholder='seo, ontwerp' />
            </label>
            <label className='sb-veld'>
              <span>{uk ? 'URL обкладинки' : 'Omslagafbeelding URL'}</span>
              <input value={omslagUrl} onChange={(e) => setOmslagUrl(e.target.value)} placeholder='https://...' />
            </label>
            <label className='sb-veld'>
              <span>{uk ? 'Прив’язані пропозиції (slug через кому)' : 'Gekoppeld aanbod (slugs)'}</span>
              <input value={aanbodTekst} onChange={(e) => setAanbodTekst(e.target.value)} placeholder='consult-30' />
            </label>
            <label className='sb-veld'>
              <span>{uk ? 'Slug сторінки бронювання (/afspraak/...)' : 'Afspraak-slug (/afspraak/...)'}</span>
              <input value={afspraakSlug} onChange={(e) => setAfspraakSlug(e.target.value)} placeholder='kennismaking' />
            </label>
          </div>

          <label className='sb-veld'>
            <span>{uk ? 'Короткий вступ' : 'Samenvatting'}</span>
            <input value={samenvatting} onChange={(e) => setSamenvatting(e.target.value)} />
          </label>

          <label className='sb-veld'>
            <span>{uk ? 'Текст статті (безпечний HTML)' : 'Artikelinhoud (veilige HTML)'}</span>
            <textarea rows={6} value={inhoudHtml} onChange={(e) => setInhoudHtml(e.target.value)} />
          </label>

          <div className='sb-nieuw-acties'>
            <button type='button' className='secondary' onClick={() => void bewaarBericht('concept')}>
              <Save size={14} /> {uk ? 'Зберегти чернетку' : 'Opslaan als concept'}
            </button>
            <button type='button' className='primary' onClick={() => void bewaarBericht('gepubliceerd')}>
              <CheckCircle2 size={14} /> {uk ? 'Опублікувати' : 'Publiceren'}
            </button>
          </div>

          <div className='sb-beheer-kop'>
            <h4>{uk ? 'Усі публікації' : 'Alle artikelen'}</h4>
            <input
              className='sb-zoek-invoer'
              value={zoek}
              onChange={(e) => setZoek(e.target.value)}
              placeholder={uk ? 'Пошук статей…' : 'Artikelen zoeken…'}
            />
          </div>

          <div className='sb-sites-rooster'>
            {berichten.map((b) => (
              <article key={b.id} className='sb-site-kaart'>
                <div className='sb-site-kaart-kop'>
                  <div>
                    <strong>{b.titel}</strong>
                    <code>/post/{b.slug}</code>
                  </div>
                  <span className={`sb-status-pil is-${b.status}`}>{b.status}</span>
                </div>
                <small>
                  {b.categorie} · {b.auteurNaam} · {b.leestijdMin} {uk ? 'хв' : 'min'} ·{' '}
                  <Eye size={12} aria-hidden='true' /> {b.weergaven} · <Heart size={12} aria-hidden='true' /> {b.likes}
                </small>
                <div className='sb-site-kaart-acties'>
                  <button type='button' className='secondary' onClick={() => laadInForm(b)}>
                    {uk ? 'Редагувати' : 'Bewerken'}
                  </button>
                  <button
                    type='button'
                    className='sb-btn-ghost'
                    onClick={() => void wisselPublicatie(b.id, b.status === 'gepubliceerd' ? 'depubliceer' : 'publiceer')}
                  >
                    {b.status === 'gepubliceerd' ? (uk ? 'У чернетку' : 'Naar concept') : (uk ? 'Опублікувати' : 'Publiceren')}
                  </button>
                  <button type='button' className='secondary' onClick={() => void verwijderBericht(b.id)}>
                    <Trash2 size={14} />
                  </button>
                </div>
              </article>
            ))}
          </div>
        </div>
      )}

      {tab === 'reacties' && (
        <div className='sb-nieuw-kaart'>
          <h3>{uk ? 'Модерація коментарів та оцінок' : 'Reactiemoderatie & beoordelingen'}</h3>
          {reacties.length === 0 ? (
            <p>{uk ? 'Коментарів поки що немає.' : 'Nog geen reacties ontvangen.'}</p>
          ) : (
            <div className='sb-sites-rooster'>
              {reacties.map((r) => (
                <article key={r.id} className='sb-site-kaart'>
                  <div className='sb-site-kaart-kop'>
                    <div>
                      <strong>{r.auteurNaam}</strong>
                      {r.beoordeling ? <code>{r.beoordeling} ★</code> : null}
                    </div>
                    <span className='sb-status-pil'>{r.status}</span>
                  </div>
                  <p>{r.inhoud}</p>
                  <div className='sb-site-kaart-acties'>
                    <button type='button' className='primary' onClick={() => void modereerReactie(r.id, 'goedgekeurd')}>
                      {uk ? 'Схвалити' : 'Goedkeuren'}
                    </button>
                    <button type='button' className='secondary' onClick={() => void modereerReactie(r.id, 'geweigerd')}>
                      {uk ? 'Відхилити' : 'Weigeren'}
                    </button>
                    <button type='button' className='secondary' onClick={() => void modereerReactie(r.id, 'spam')}>
                      Spam
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'instellingen' && (
        <div className='sb-nieuw-kaart'>
          <h3>{uk ? 'Налаштування коментарів, рубрик та авторів' : 'Instellingen voor reacties, categorieën & auteurs'}</h3>
          <div className='sb-insp-grid2'>
            <label className='sb-check'>
              <input
                type='checkbox'
                checked={instellingen.commentsEnabled}
                onChange={(e) => setInstellingen((p) => ({ ...p, commentsEnabled: e.target.checked }))}
              />
              <span>{uk ? 'Увімкнути коментарі' : 'Reacties inschakelen'}</span>
            </label>
            <label className='sb-check'>
              <input
                type='checkbox'
                checked={instellingen.anonymousComments}
                onChange={(e) => setInstellingen((p) => ({ ...p, anonymousComments: e.target.checked }))}
              />
              <span>{uk ? 'Дозволити анонімні коментарі' : 'Anonieme reacties toestaan'}</span>
            </label>
            <label className='sb-check'>
              <input
                type='checkbox'
                checked={instellingen.membersOnlyComments}
                onChange={(e) => setInstellingen((p) => ({ ...p, membersOnlyComments: e.target.checked }))}
              />
              <span>{uk ? 'Лише для авторизованих учасників' : 'Alleen voor ingelogde leden'}</span>
            </label>
            <label className='sb-check'>
              <input
                type='checkbox'
                checked={instellingen.ratingsEnabled}
                onChange={(e) => setInstellingen((p) => ({ ...p, ratingsEnabled: e.target.checked }))}
              />
              <span>{uk ? 'Дозволити оцінки (1–5 ★)' : 'Beoordelingen (1–5 ★) inschakelen'}</span>
            </label>
            <label className='sb-veld'>
              <span>{uk ? 'Категорії (через кому)' : 'Categorieën (komma-gescheiden)'}</span>
              <input
                value={instellingen.categorieen.join(', ')}
                onChange={(e) =>
                  setInstellingen((p) => ({
                    ...p,
                    categorieen: e.target.value.split(',').map((x) => x.trim()).filter(Boolean),
                  }))
                }
              />
            </label>
            <label className='sb-veld'>
              <span>{uk ? 'Автори (через кому)' : 'Auteurs (komma-gescheiden)'}</span>
              <input
                value={instellingen.auteurs.join(', ')}
                onChange={(e) =>
                  setInstellingen((p) => ({
                    ...p,
                    auteurs: e.target.value.split(',').map((x) => x.trim()).filter(Boolean),
                  }))
                }
              />
            </label>
          </div>
          <div className='sb-nieuw-acties'>
            <button type='button' className='primary' onClick={() => void bewaarInstellingenNu()}>
              <Save size={14} /> {uk ? 'Зберегти налаштування' : 'Instellingen opslaan'}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
