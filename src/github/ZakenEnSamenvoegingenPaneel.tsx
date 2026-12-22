// Робочі поверхні задач (питання, мітки та міст із Дошкою завдань) і запитів на злиття
// (порівняння гілок, перевірки конвеєра, рецензії та підтверджене захищене злиття).
// Volledige werkvensters voor vraagstukken en samenvoegingsverzoeken in studio-opmaak.
import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft, ArrowRight, Bot, CalendarDays, CheckCircle2, CircleDot, Edit3, ExternalLink, FileDiff, Flag,
  GitBranch, GitMerge, GitPullRequest, KanbanSquare, Loader2, MessageSquare, MessageSquarePlus, PlayCircle,
  Plus, RefreshCw, Search, ShieldAlert, Sparkles, Tag, UserPlus, XCircle,
} from 'lucide-react';
import { emitCanonicalNotice } from '../canoniek-meldingen';
import { useIsMaquette } from '../thema/gebruikThema';
import type {
  GithubDeelnemer,
  GithubInlineReactie,
  GithubLabelInfo,
  GithubMijlpaal,
  GithubSamenvoegingDetail,
  GithubTakInfo,
  GithubZaakDetail,
} from '../../shared/github-werkruimte';
import {
  DiffWeergave, GhBezig, GhDialoog, GhMelding, ghFoutTekst, ghGeleden, ghPost,
  ghWerkstroomNaam, ghWerkstroomUitkomstLabel, useGhVraag,
  type GhZaakRij, type Tr,
} from './github-client';
import './github-werkstroom-maquette.css';

const STANDAARD_KLEUREN = ['0ea5e9', '10b981', 'f59e0b', 'ef4444', '8b5cf6', 'ec4899', '64748b'];

export type ZakenContextMelding = {
  zaakNummer?: number | null;
  zaakTitel?: string;
  samenvoegingNummer?: number | null;
  samenvoegingTitel?: string;
  mislukteControles?: string[];
};

function beoordelingStaatTekst(staat: string, tr: Tr): { label: string; toon: 'ok' | 'warn' | 'fout' | 'neutraal' } {
  const s = staat.toUpperCase();
  if (s === 'APPROVED') return { label: tr('Схвалено', 'Goedgekeurd'), toon: 'ok' };
  if (s === 'CHANGES_REQUESTED') return { label: tr('Запитано доопрацювання', 'Aanpassingen gevraagd'), toon: 'fout' };
  if (s === 'DISMISSED') return { label: tr('Відкликано', 'Ingetrokken'), toon: 'warn' };
  return { label: tr('Рецензія із зауваженням', 'Opmerking geplaatst'), toon: 'neutraal' };
}

function ZakenOnderdeel({
  repo,
  tr,
  isMaquette,
  beginNummer = null,
  onContextWijzig,
  onVraagAi,
}: {
  repo: string;
  tr: Tr;
  isMaquette: boolean;
  beginNummer?: number | null;
  onContextWijzig?: (ctx: ZakenContextMelding) => void;
  onVraagAi?: (vraag: string) => void;
}) {
  const [statusFilter, setStatusFilter] = useState<'open' | 'closed'>('open');
  const [labelFilter, setLabelFilter] = useState('');
  const [uitvoerderFilter, setUitvoerderFilter] = useState('');
  const [mijlpaalFilter, setMijlpaalFilter] = useState('');
  const [zoekTekst, setZoekTekst] = useState('');
  const [gekozenNr, setGekozenNr] = useState<number | null>(beginNummer);
  const [mobielPaneel, setMobielPaneel] = useState<'lijst' | 'detail'>(beginNummer ? 'detail' : 'lijst');

  // Діалоги створення нової задачі, керування мітками та етапами сховища
  const [nieuwOpen, setNieuwOpen] = useState(false);
  const [nieuwTitel, setNieuwTitel] = useState('');
  const [nieuwTekst, setNieuwTekst] = useState('');
  const [nieuwMijlpaal, setNieuwMijlpaal] = useState('');
  const [nieuwUitvoerder, setNieuwUitvoerder] = useState('');
  const [actieBezig, setActieBezig] = useState(false);
  const [actieFout, setActieFout] = useState('');
  const [actieOk, setActieOk] = useState('');

  const [etiketOpen, setEtiketOpen] = useState(false);
  const [etiketNaam, setEtiketNaam] = useState('');
  const [etiketKleur, setEtiketKleur] = useState('0ea5e9');
  const [etiketOmschrijving, setEtiketOmschrijving] = useState('');

  const [mijlpaalOpen, setMijlpaalOpen] = useState(false);
  const [mpTitel, setMpTitel] = useState('');
  const [mpOmschrijving, setMpOmschrijving] = useState('');
  const [mpDatum, setMpDatum] = useState('');

  // Редагування опису та коментарі в обраній задачі
  const [bewerkOpen, setBewerkOpen] = useState(false);
  const [bewerkTitel, setBewerkTitel] = useState('');
  const [bewerkLijf, setBewerkLijf] = useState('');
  const [reactieTekst, setReactieTekst] = useState('');

  useEffect(() => {
    setGekozenNr(beginNummer ?? null);
    setMobielPaneel(beginNummer ? 'detail' : 'lijst');
    setBewerkOpen(false);
    setActieFout('');
    setActieOk('');
  }, [repo, beginNummer]);

  const heeftExtraFilter = Boolean(labelFilter || uitvoerderFilter || mijlpaalFilter);
  const lijstVraag = useGhVraag<{ items: GhZaakRij[] }>(
    heeftExtraFilter ? 'issues/filter' : 'issues',
    repo
      ? heeftExtraFilter
        ? {
            repo,
            state: statusFilter,
            ...(labelFilter ? { label: labelFilter } : {}),
            ...(uitvoerderFilter ? { assignee: uitvoerderFilter } : {}),
            ...(mijlpaalFilter ? { milestone: mijlpaalFilter } : {}),
          }
        : { repo, state: statusFilter, kind: 'issue' }
      : null,
    tr,
    [repo, statusFilter, labelFilter, uitvoerderFilter, mijlpaalFilter],
  );

  const etikettenVraag = useGhVraag<{ labels: GithubLabelInfo[] }>(
    'labels',
    repo ? { repo } : null,
    tr,
    [repo],
  );

  const mijlpalenVraag = useGhVraag<{ milestones: GithubMijlpaal[] }>(
    'milestones/list',
    repo ? { repo, state: 'all' } : null,
    tr,
    [repo],
  );

  const deelnemersVraag = useGhVraag<{ starred: boolean; deelnemers: GithubDeelnemer[]; permissions: Record<string, boolean> }>(
    'repo/collaborators',
    repo ? { repo } : null,
    tr,
    [repo],
  );

  const detailVraag = useGhVraag<GithubZaakDetail>(
    'issue/detail',
    repo && gekozenNr ? { repo, number: gekozenNr } : null,
    tr,
    [repo, gekozenNr],
  );

  useEffect(() => {
    onContextWijzig?.({
      zaakNummer: gekozenNr,
      zaakTitel: detailVraag.data?.title || '',
      samenvoegingNummer: null,
      samenvoegingTitel: '',
      mislukteControles: [],
    });
  }, [gekozenNr, detailVraag.data?.title, onContextWijzig]);

  const gefilterd = useMemo(() => {
    const q = zoekTekst.trim().toLowerCase();
    return (lijstVraag.data?.items ?? []).filter((z) => {
      if (!q) return true;
      const lbl = z.labels.map((l) => l.name).join(' ');
      return `${z.number} ${z.title} ${z.author} ${lbl}`.toLowerCase().includes(q);
    });
  }, [lijstVraag.data, zoekTekst]);

  const kiesZaak = (nummer: number) => {
    setGekozenNr(nummer);
    setBewerkOpen(false);
    setActieFout('');
    setActieOk('');
    setMobielPaneel('detail');
  };

  const maakZaak = async () => {
    setActieBezig(true);
    setActieFout('');
    try {
      const rijk = Boolean(nieuwMijlpaal || nieuwUitvoerder);
      const uit = await ghPost<{ number: number; url: string }>(rijk ? 'issue/create-rich' : 'issue/create', {
        repo,
        title: nieuwTitel.trim(),
        body: nieuwTekst.trim(),
        ...(nieuwMijlpaal ? { milestone: Number(nieuwMijlpaal) } : {}),
        ...(nieuwUitvoerder ? { assignees: [nieuwUitvoerder] } : {}),
      });
      emitCanonicalNotice({
        text: tr(`Задачу #${uit.number} створено у ${repo}`, `Vraagstuk #${uit.number} aangemaakt in ${repo}`),
        kind: 'success',
        source: 'github',
      });
      setNieuwTitel('');
      setNieuwTekst('');
      setNieuwMijlpaal('');
      setNieuwUitvoerder('');
      setNieuwOpen(false);
      lijstVraag.herlaad();
      setGekozenNr(uit.number);
      setMobielPaneel('detail');
    } catch (e) {
      setActieFout(ghFoutTekst(e, tr));
    } finally {
      setActieBezig(false);
    }
  };

  const slaMijlpaalOp = async (patch?: { number: number; state: 'open' | 'closed' }) => {
    setActieBezig(true);
    setActieFout('');
    try {
      await ghPost(
        'milestones/save',
        patch
          ? { repo, ...patch }
          : {
              repo,
              title: mpTitel.trim(),
              description: mpOmschrijving.trim(),
              ...(mpDatum ? { dueOn: new Date(mpDatum).toISOString() } : {}),
            },
      );
      if (!patch) {
        setMpTitel('');
        setMpOmschrijving('');
        setMpDatum('');
      }
      mijlpalenVraag.herlaad();
    } catch (e) {
      setActieFout(ghFoutTekst(e, tr));
    } finally {
      setActieBezig(false);
    }
  };

  const planZaakInAgenda = async (titel: string, nummer: number, soort: 'issue' | 'milestone', datumIso?: string) => {
    setActieBezig(true);
    setActieFout('');
    setActieOk('');
    try {
      const verval = datumIso || new Date(Date.now() + 3 * 86_400_000).toISOString();
      const tijdzone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Brussels';
      await ghPost('agenda/plan', {
        repo,
        bronSoort: soort,
        number: nummer,
        titel,
        vervaldatum: verval,
        tijdzone,
      });
      setActieOk(tr('Строк додано до Календаря вашого простору.', 'Vervaldatum toegevoegd aan de Agenda van uw ruimte.'));
    } catch (e) {
      setActieFout(ghFoutTekst(e, tr));
    } finally {
      setActieBezig(false);
    }
  };

  const maakEtiket = async () => {
    setActieBezig(true);
    setActieFout('');
    try {
      await ghPost('label/create', {
        repo,
        name: etiketNaam.trim(),
        color: etiketKleur.replace(/^#/, ''),
        description: etiketOmschrijving.trim(),
      });
      setEtiketNaam('');
      setEtiketOmschrijving('');
      etikettenVraag.herlaad();
    } catch (e) {
      setActieFout(ghFoutTekst(e, tr));
    } finally {
      setActieBezig(false);
    }
  };

  const werkZaakBij = async (patch: Record<string, unknown>) => {
    if (!gekozenNr) return;
    setActieBezig(true);
    setActieFout('');
    try {
      await ghPost('issue/update', { repo, number: gekozenNr, ...patch });
      setBewerkOpen(false);
      detailVraag.herlaad();
      lijstVraag.herlaad();
    } catch (e) {
      setActieFout(ghFoutTekst(e, tr));
    } finally {
      setActieBezig(false);
    }
  };

  const plaatsReactie = async () => {
    if (!gekozenNr || !reactieTekst.trim()) return;
    setActieBezig(true);
    setActieFout('');
    try {
      await ghPost('issue/comment', { repo, number: gekozenNr, body: reactieTekst.trim() });
      setReactieTekst('');
      detailVraag.herlaad();
    } catch (e) {
      setActieFout(ghFoutTekst(e, tr));
    } finally {
      setActieBezig(false);
    }
  };

  const stuurNaarBord = async () => {
    if (!gekozenNr) return;
    setActieBezig(true);
    setActieFout('');
    try {
      await ghPost('brug/bord', { repo, number: gekozenNr });
      emitCanonicalNotice({
        text: tr(`Задачу #${gekozenNr} додано й зв’язано з Дошкою завдань`, `Vraagstuk #${gekozenNr} gekoppeld aan het Takenbord`),
        kind: 'success',
        source: 'github',
      });
      detailVraag.herlaad();
    } catch (e) {
      setActieFout(ghFoutTekst(e, tr));
    } finally {
      setActieBezig(false);
    }
  };

  if (!repo) {
    return (
      <section className={`gh-card${isMaquette ? ' is-maquette' : ''}`} data-mq-paneel="zaken">
        <p className="gh-empty">{tr('Оберіть сховище вгорі сторінки, щоб працювати із задачами та мітками.', 'Kies bovenaan een opslagplaats om met vraagstukken en etiketten te werken.')}</p>
      </section>
    );
  }

  const z = gekozenNr ? detailVraag.data : null;
  const alleEtiketten = etikettenVraag.data?.labels ?? [];
  const alleMijlpalen = mijlpalenVraag.data?.milestones ?? [];
  const alleDeelnemers = deelnemersVraag.data?.deelnemers ?? [];
  const actieveNamen = new Set((z?.labels ?? []).map((l) => l.name));
  const actieveUitvoerders = new Set(z?.assignees ?? []);

  return (
    <div className={`gh-werkruimte-zaken${isMaquette ? ' is-maquette' : ''}`} data-mq-paneel="zaken" data-mq-soort="issues">
      <section className="gh-card gh-werkbalk">
        <div className="gh-werkbalk-groep">
          <div className="gh-segment" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={statusFilter === 'open'}
              className={statusFilter === 'open' ? 'is-on' : ''}
              onClick={() => setStatusFilter('open')}
            >
              <CircleDot size={14} /> {tr('Відкриті', 'Open')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={statusFilter === 'closed'}
              className={statusFilter === 'closed' ? 'is-on' : ''}
              onClick={() => setStatusFilter('closed')}
            >
              <CheckCircle2 size={14} /> {tr('Закриті', 'Gesloten')}
            </button>
          </div>

          <label className="gh-search">
            <Search size={14} />
            <input name='gh_zakenens_zoekTekst_1'
              value={zoekTekst}
              onChange={(e) => setZoekTekst(e.target.value)}
              placeholder={tr('Пошук серед задач…', 'Zoeken in vraagstukken…')}
              aria-label={tr('Пошук задач', 'Vraagstukken zoeken')}
            />
          </label>

          {alleEtiketten.length > 0 ? (
            <select name='gh_zakenens_labelFilter_2' value={labelFilter} onChange={(e) => setLabelFilter(e.target.value)} aria-label={tr('Фільтр за міткою', 'Filter op etiket')}>
              <option value="">{tr('Усі мітки', 'Alle etiketten')}</option>
              {alleEtiketten.map((l) => (
                <option key={l.name} value={l.name}>{l.name}</option>
              ))}
            </select>
          ) : null}

          {alleMijlpalen.length > 0 ? (
            <select name='gh_zakenens_mijlpaalFilter_3' value={mijlpaalFilter} onChange={(e) => setMijlpaalFilter(e.target.value)} aria-label={tr('Фільтр за етапом', 'Filter op mijlpaal')}>
              <option value="">{tr('Усі етапи', 'Alle mijlpalen')}</option>
              {alleMijlpalen.map((m) => (
                <option key={m.number} value={String(m.number)}>{m.title}</option>
              ))}
            </select>
          ) : null}

          {alleDeelnemers.length > 0 ? (
            <select name='gh_zakenens_uitvoerderFilter_4' value={uitvoerderFilter} onChange={(e) => setUitvoerderFilter(e.target.value)} aria-label={tr('Фільтр за виконавцем', 'Filter op uitvoerder')}>
              <option value="">{tr('Усі виконавці', 'Alle uitvoerders')}</option>
              {alleDeelnemers.map((d) => (
                <option key={d.login} value={d.login}>@{d.login}</option>
              ))}
            </select>
          ) : null}
        </div>

        <div className="gh-werkbalk-groep">
          <button type="button" className="gh-btn" onClick={() => setMijlpaalOpen(true)}>
            <Flag size={14} /> {tr('Етапи', 'Mijlpalen')} ({alleMijlpalen.filter((m) => m.state === 'open').length})
          </button>
          <button type="button" className="gh-btn" onClick={() => setEtiketOpen(true)}>
            <Tag size={14} /> {tr('Мітки', 'Etiketten')} ({etikettenVraag.data?.labels.length ?? 0})
          </button>
          <button type="button" className="gh-btn gh-primary" onClick={() => setNieuwOpen(true)}>
            <Plus size={14} /> {tr('Нова задача', 'Nieuw vraagstuk')}
          </button>
          <button type="button" className="gh-icon" onClick={lijstVraag.herlaad} aria-label={tr('Оновити список задач', 'Lijst vernieuwen')} title={tr('Оновити список задач', 'Lijst vernieuwen')}>
            <RefreshCw size={15} />
          </button>
        </div>
      </section>

      {actieFout ? <GhMelding soort="error">{actieFout}</GhMelding> : null}
      {actieOk ? <GhMelding soort="ok">{actieOk}</GhMelding> : null}

      <div className="gh-mobiel-wissel">
        <button
          type="button"
          className={`gh-btn${mobielPaneel === 'lijst' ? ' gh-primary' : ''}`}
          onClick={() => setMobielPaneel('lijst')}
        >
          <CircleDot size={14} /> {tr('Список задач', 'Vraagstukken')} ({gefilterd.length})
        </button>
        <button
          type="button"
          className={`gh-btn${mobielPaneel === 'detail' ? ' gh-primary' : ''}`}
          onClick={() => setMobielPaneel('detail')}
        >
          <MessageSquare size={14} /> {gekozenNr ? `#${gekozenNr}` : tr('Обговорення', 'Gesprek')}
        </button>
      </div>

      <div className="gh-split gh-mq-zaken-split" data-mobiel-paneel={mobielPaneel}>
        {/* Ліва колонка: список задач сховища */}
        <section className={`gh-card gh-split-lijst gh-mq-lijst-kolom${mobielPaneel !== 'lijst' ? ' is-verborgen-mobiel' : ''}`}>
          <header className="gh-mq-kolom-kop">
            <span className="gh-mq-kolom-titel">
              {statusFilter === 'open' ? tr('Відкриті задачі', 'Openstaande vraagstukken') : tr('Закриті задачі', 'Gesloten vraagstukken')}
            </span>
            <span className="gh-chip gh-mq-mono-pil">{gefilterd.length}</span>
          </header>

          {lijstVraag.fout ? (
            <GhMelding soort="error">{lijstVraag.fout}</GhMelding>
          ) : lijstVraag.laden ? (
            <GhBezig tr={tr} />
          ) : gefilterd.length === 0 ? (
            <p className="gh-empty">{tr('Задач за цим фільтром немає.', 'Geen vraagstukken gevonden voor dit filter.')}</p>
          ) : (
            <ul className="gh-list gh-mq-zaken-lijst">
              {gefilterd.map((item) => {
                const isGekozen = gekozenNr === item.number;
                const staatSoort = item.state === 'open' ? 'open' : 'gesloten';
                return (
                  <li key={item.number}>
                    <button
                      type="button"
                      className={`gh-item gh-item-knop gh-mq-zaak-rij${isGekozen ? ' is-actief' : ''}`}
                      data-zaak-staat={staatSoort}
                      aria-current={isGekozen ? 'true' : undefined}
                      onClick={() => kiesZaak(item.number)}
                    >
                      <span className={`gh-mq-staat-teken is-${staatSoort}`}>
                        {item.state === 'open' ? (
                          <CircleDot size={15} className="gh-ok" />
                        ) : (
                          <CheckCircle2 size={15} className="gh-muted" />
                        )}
                      </span>
                      <span className="gh-item-main">
                        <span className="gh-mq-rij-boven">
                          <span className="gh-mq-nr">#{item.number}</span>{' '}
                          <strong>{item.title}</strong>
                        </span>
                        <span className="gh-sub">
                          @{item.author} · {ghGeleden(item.updatedAt, tr)}
                          {item.comments ? ` · ${item.comments} 💬` : ''}
                          {item.milestone?.title ? ` · 🏁 ${item.milestone.title}` : ''}
                        </span>
                        {item.labels.length > 0 ? (
                          <span className="gh-labels">
                            {item.labels.map((l) => (
                              <span key={l.name} className="gh-label" style={{ borderColor: `#${l.color || '64748b'}` }}>
                                <span className="gh-kleur-stip" style={{ background: `#${l.color || '64748b'}` }} />
                                {l.name}
                              </span>
                            ))}
                          </span>
                        ) : null}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Права колонка: глибока картка обговорення обраної задачі */}
        <section className={`gh-card gh-werkvenster gh-split-detail gh-mq-gesprek-kaart${mobielPaneel !== 'detail' ? ' is-verborgen-mobiel' : ''}`}>
          <div className="gh-mobiel-terug-rij">
            <button type="button" className="gh-btn" onClick={() => setMobielPaneel('lijst')}>
              <ArrowLeft size={14} /> {tr('До списку задач', 'Terug naar vraagstukken')}
            </button>
          </div>

          {!gekozenNr ? (
            <div className="gh-mq-leeg-detail">
              <div className="gh-mq-leeg-icoon">
                <CircleDot size={22} />
              </div>
              <h4>{tr('Оберіть задачу зі списку ліворуч', 'Kies links een vraagstuk')}</h4>
              <p className="gh-sub">
                {tr(
                  'Тут відкриється повний опис, перемикання міток і виконавців, зв’язок із Дошкою завдань, Календарем та хронологічна стрічка обговорення.',
                  'Hier verschijnen de beschrijving, etiketten, uitvoerders, koppeling met het Takenbord en de chronologische gespreksstroom.',
                )}
              </p>
              <div className="gh-actions">
                {gefilterd.length > 0 ? (
                  <button type="button" className="gh-btn" onClick={() => kiesZaak(gefilterd[0].number)}>
                    {tr(`Відкрити #${gefilterd[0].number}`, `Open #${gefilterd[0].number}`)}
                  </button>
                ) : null}
                <button type="button" className="gh-btn gh-primary" onClick={() => setNieuwOpen(true)}>
                  <Plus size={14} /> {tr('Нова задача', 'Nieuw vraagstuk')}
                </button>
              </div>
            </div>
          ) : detailVraag.fout ? (
            <GhMelding soort="error">{detailVraag.fout}</GhMelding>
          ) : detailVraag.laden || !z ? (
            <GhBezig tr={tr} />
          ) : (
            <div className="gh-zaak-inhoud">
              <header className="gh-detail-head gh-mq-detail-bovenbalk">
                <div className="gh-mq-kop-anker">
                  <span className={`gh-staat ${z.state === 'open' ? 'tone-ok' : 'tone-neutraal'}`}>
                    {z.state === 'open' ? <CircleDot size={14} /> : <CheckCircle2 size={14} />}
                    {z.state === 'open' ? tr('Відкрита', 'Open') : tr('Закрита', 'Gesloten')}
                  </span>
                  <span className="gh-mq-kop-nr">#{z.number}</span>
                </div>
                <div className="gh-actions">
                  {onVraagAi ? (
                    <button
                      type="button"
                      className="gh-btn"
                      onClick={() =>
                        onVraagAi(
                          tr(
                            `Проаналізуй задачу #${z.number} («${z.title}») у сховищі ${repo} та запропонуй покроковий план реалізації.`,
                            `Analyseer vraagstuk #${z.number} («${z.title}») in ${repo} en stel een stappenplan op.`,
                          ),
                        )
                      }
                    >
                      <Bot size={14} /> {tr('Розібрати з ШІ', 'Analyseren met AI')}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="gh-btn"
                    disabled={actieBezig}
                    onClick={() => void planZaakInAgenda(`Задача #${z.number}: ${z.title}`, z.number, 'issue')}
                  >
                    <CalendarDays size={14} /> {tr('У Календар', 'Naar Agenda')}
                  </button>
                  <button type="button" className="gh-btn" disabled={actieBezig} onClick={() => void stuurNaarBord()}>
                    <KanbanSquare size={14} />
                    {z.bordItemId
                      ? tr('Оновити картку на Дошці', 'Bordkaart bijwerken')
                      : tr('Перенести на Дошку завдань', 'Naar Takenbord sturen')}
                  </button>
                  <a className="gh-btn" href={z.url} target="_blank" rel="noopener noreferrer">
                    <ExternalLink size={14} /> GitHub
                  </a>
                </div>
              </header>

              <div className="gh-zaak-kop">
                <div className="gh-zaak-titelrij">
                  <h3>{z.title}</h3>
                </div>
                <div className="gh-facts">
                  <span className="gh-mq-auteur-pil">@{z.author}</span>
                  <span>{ghGeleden(z.createdAt, tr)}</span>
                  {z.assignees.length > 0 ? (
                    <span className="gh-chip">
                      <UserPlus size={12} /> {z.assignees.map((a) => `@${a}`).join(', ')}
                    </span>
                  ) : null}
                  {z.bordItemId ? (
                    <span className="gh-chip gh-mq-bord-chip">
                      <KanbanSquare size={12} /> {tr('Зв’язано з Дошкою завдань', 'Gekoppeld aan Takenbord')}
                    </span>
                  ) : null}
                </div>
              </div>

              {bewerkOpen ? (
                <div className="gh-form gh-subkaart">
                  <input name='gh_zakenens_bewerkTitel_5'
                    value={bewerkTitel}
                    onChange={(e) => setBewerkTitel(e.target.value)}
                    aria-label={tr('Заголовок задачі', 'Titel van vraagstuk')}
                  />
                  <textarea name='gh_zakenens_bewerkLijf_6'
                    rows={6}
                    value={bewerkLijf}
                    onChange={(e) => setBewerkLijf(e.target.value)}
                    aria-label={tr('Опис задачі', 'Beschrijving van vraagstuk')}
                  />
                  <div className="gh-actions">
                    <button
                      type="button"
                      className="gh-btn gh-primary"
                      disabled={actieBezig || bewerkTitel.trim().length < 3}
                      onClick={() => void werkZaakBij({ title: bewerkTitel.trim(), body: bewerkLijf })}
                    >
                      {tr('Зберегти зміни', 'Wijzigingen opslaan')}
                    </button>
                    <button type="button" className="gh-btn" onClick={() => setBewerkOpen(false)}>
                      {tr('Скасувати', 'Annuleren')}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="gh-subkaart gh-mq-beschrijving-kaart">
                  <pre className="gh-readme">{z.body || tr('Опис не вказано.', 'Geen beschrijving opgegeven.')}</pre>
                  <div className="gh-actions">
                    <button
                      type="button"
                      className="gh-btn"
                      onClick={() => {
                        setBewerkTitel(z.title);
                        setBewerkLijf(z.body);
                        setBewerkOpen(true);
                      }}
                    >
                      <Edit3 size={14} /> {tr('Редагувати опис', 'Beschrijving bewerken')}
                    </button>
                    <button
                      type="button"
                      className="gh-btn"
                      disabled={actieBezig}
                      onClick={() => void werkZaakBij({ state: z.state === 'open' ? 'closed' : 'open' })}
                    >
                      {z.state === 'open'
                        ? tr('Закрити задачу', 'Vraagstuk sluiten')
                        : tr('Відкрити знову', 'Opnieuw openen')}
                    </button>
                  </div>
                </div>
              )}

              {/* Швидке перемикання міток та виконавців задачі */}
              {(alleEtiketten.length > 0 || alleDeelnemers.length > 0) ? (
                <div className="gh-koppel-blok">
                  {alleEtiketten.length > 0 ? (
                    <>
                      <h4><Tag size={14} /> {tr('Мітки цієї задачі', 'Etiketten van dit vraagstuk')}</h4>
                      <div className="gh-labels">
                        {alleEtiketten.map((lbl) => {
                          const aan = actieveNamen.has(lbl.name);
                          return (
                            <button
                              key={lbl.name}
                              type="button"
                              className={`gh-label-knop${aan ? ' is-actief' : ''}`}
                              style={{ borderColor: `#${lbl.color}` }}
                              disabled={actieBezig}
                              onClick={() => {
                                const volgende = aan
                                  ? [...actieveNamen].filter((n) => n !== lbl.name)
                                  : [...actieveNamen, lbl.name];
                                void werkZaakBij({ labels: volgende });
                              }}
                            >
                              <span className="gh-kleur-stip" style={{ background: `#${lbl.color}` }} />
                              {lbl.name}
                            </button>
                          );
                        })}
                      </div>
                    </>
                  ) : null}

                  {alleDeelnemers.length > 0 ? (
                    <>
                      <h4><UserPlus size={14} /> {tr('Виконавці задачі', 'Uitvoerders')}</h4>
                      <div className="gh-labels">
                        {alleDeelnemers.map((d) => {
                          const aan = actieveUitvoerders.has(d.login);
                          return (
                            <button
                              key={d.login}
                              type="button"
                              className={`gh-label-knop${aan ? ' is-actief' : ''}`}
                              disabled={actieBezig}
                              onClick={() => {
                                const volgende = aan
                                  ? [...actieveUitvoerders].filter((u) => u !== d.login)
                                  : [...actieveUitvoerders, d.login];
                                void werkZaakBij({ assignees: volgende });
                              }}
                            >
                              @{d.login}
                            </button>
                          );
                        })}
                      </div>
                    </>
                  ) : null}
                </div>
              ) : null}

              {/* Хронологічна стрічка коментарів */}
              <div className="gh-koppel-blok">
                <h4><MessageSquare size={15} /> {tr('Обговорення', 'Gesprek')} ({z.comments.length})</h4>
                {z.comments.length === 0 ? (
                  <p className="gh-sub">{tr('Коментарів ще немає.', 'Nog geen reacties.')}</p>
                ) : (
                  <ul className="gh-reactie-lijst gh-mq-tijdlijn">
                    {z.comments.map((c) => (
                      <li key={c.id} className="gh-reactie">
                        <header>
                          <span className="gh-mq-reactie-auteur">
                            <span className="gh-mq-monogram" aria-hidden="true">
                              {(c.author || '?').slice(0, 2).toUpperCase()}
                            </span>
                            <strong>@{c.author}</strong>
                          </span>
                          <span className="gh-sub">{ghGeleden(c.createdAt, tr)}</span>
                        </header>
                        <pre className="gh-readme">{c.body}</pre>
                      </li>
                    ))}
                  </ul>
                )}

                <div className="gh-form gh-mq-reactie-formulier">
                  <textarea name='gh_zakenens_reactieTekst_7'
                    rows={3}
                    value={reactieTekst}
                    onChange={(e) => setReactieTekst(e.target.value)}
                    placeholder={tr('Напишіть коментар до задачі…', 'Schrijf een reactie op dit vraagstuk…')}
                    aria-label={tr('Текст коментаря', 'Reactietekst')}
                  />
                  <div className="gh-actions">
                    <button
                      type="button"
                      className="gh-btn gh-primary"
                      disabled={actieBezig || !reactieTekst.trim()}
                      onClick={() => void plaatsReactie()}
                    >
                      {actieBezig ? <Loader2 size={14} className="gh-spin" /> : <MessageSquarePlus size={14} />}
                      {tr('Додати коментар', 'Reactie plaatsen')}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Діалог: створення нової задачі */}
      <GhDialoog
        open={nieuwOpen}
        titel={tr(`Нова задача у ${repo}`, `Nieuw vraagstuk in ${repo}`)}
        onSluit={() => setNieuwOpen(false)}
        tr={tr}
      >
        <div className="gh-form">
          <input name='gh_zakenens_nieuwTitel_8'
            value={nieuwTitel}
            onChange={(e) => setNieuwTitel(e.target.value)}
            placeholder={tr('Короткий і зрозумілий заголовок задачі', 'Korte en duidelijke titel van het vraagstuk')}
            aria-label={tr('Заголовок нової задачі', 'Titel van nieuw vraagstuk')}
          />
          <textarea name='gh_zakenens_nieuwTekst_9'
            rows={5}
            value={nieuwTekst}
            onChange={(e) => setNieuwTekst(e.target.value)}
            placeholder={tr('Детальний опис, кроки відтворення або очікуваний результат…', 'Uitgebreide beschrijving, stappen of verwacht resultaat…')}
            aria-label={tr('Опис нової задачі', 'Beschrijving van nieuw vraagstuk')}
          />
          <div className="gh-vergelijk-kop">
            {alleMijlpalen.length > 0 ? (
              <label className="gh-veld-inline">
                <span>{tr('Етап:', 'Mijlpaal:')}</span>
                <select name="gh_zakenens_nieuwMijlpaal_10" value={nieuwMijlpaal} onChange={(e) => setNieuwMijlpaal(e.target.value)}>
                  <option value="">{tr('Без етапу', 'Geen mijlpaal')}</option>
                  {alleMijlpalen.filter((m) => m.state === 'open').map((m) => (
                    <option key={m.number} value={String(m.number)}>{m.title}</option>
                  ))}
                </select>
              </label>
            ) : null}
            {alleDeelnemers.length > 0 ? (
              <label className="gh-veld-inline">
                <span>{tr('Виконавець:', 'Uitvoerder:')}</span>
                <select name="gh_zakenens_nieuwUitvoerder_11" value={nieuwUitvoerder} onChange={(e) => setNieuwUitvoerder(e.target.value)}>
                  <option value="">{tr('Не призначено', 'Niet toegewezen')}</option>
                  {alleDeelnemers.map((d) => (
                    <option key={d.login} value={d.login}>@{d.login}</option>
                  ))}
                </select>
              </label>
            ) : null}
          </div>
          <div className="gh-actions">
            <button
              type="button"
              className="gh-btn gh-primary"
              disabled={actieBezig || nieuwTitel.trim().length < 3}
              onClick={() => void maakZaak()}
            >
              {actieBezig ? <Loader2 size={14} className="gh-spin" /> : <Plus size={14} />}
              {tr('Створити задачу на GitHub', 'Vraagstuk aanmaken op GitHub')}
            </button>
          </div>
        </div>
      </GhDialoog>

      {/* Діалог: керування етапами сховища */}
      <GhDialoog
        open={mijlpaalOpen}
        breed
        titel={tr(`Етапи планування у ${repo}`, `Mijlpalen van ${repo}`)}
        onSluit={() => setMijlpaalOpen(false)}
        tr={tr}
      >
        <div className="gh-form">
          <h4>{tr('Створити новий етап', 'Nieuwe mijlpaal aanmaken')}</h4>
          <div className="gh-vergelijk-kop">
            <input name='gh_zakenens_mpTitel_12'
              value={mpTitel}
              onChange={(e) => setMpTitel(e.target.value)}
              placeholder={tr('Назва етапу (наприклад, Етап 1 · Ядро)', 'Titel van de mijlpaal')}
              aria-label={tr('Назва етапу', 'Titel van de mijlpaal')}
            />
            <label className="gh-veld-inline">
              <span>{tr('Кінцевий строк:', 'Vervaldatum:')}</span>
              <input name="gh_zakenens_mpDatum_13" type="date" value={mpDatum} onChange={(e) => setMpDatum(e.target.value)} />
            </label>
          </div>
          <input name='gh_zakenens_mpOmschrijving_14'
            value={mpOmschrijving}
            onChange={(e) => setMpOmschrijving(e.target.value)}
            placeholder={tr('Короткий зміст етапу (необов’язково)', 'Korte omschrijving (optioneel)')}
            aria-label={tr('Опис етапу', 'Omschrijving van mijlpaal')}
          />
          <div className="gh-actions">
            <button
              type="button"
              className="gh-btn gh-primary"
              disabled={actieBezig || !mpTitel.trim()}
              onClick={() => void slaMijlpaalOp()}
            >
              <Plus size={14} /> {tr('Додати етап', 'Mijlpaal toevoegen')}
            </button>
          </div>
        </div>

        <div className="gh-koppel-blok">
          <h4>{tr('Наявні етапи', 'Bestaande mijlpalen')} ({alleMijlpalen.length})</h4>
          {alleMijlpalen.length === 0 ? (
            <p className="gh-sub">{tr('Етапів у цьому сховищі ще не створено.', 'Nog geen mijlpalen in deze opslagplaats.')}</p>
          ) : (
            <ul className="gh-list">
              {alleMijlpalen.map((mp) => (
                <li key={mp.number} className="gh-item">
                  <Flag size={15} className={mp.state === 'open' ? 'gh-ok' : 'gh-muted'} />
                  <span className="gh-item-main">
                    <strong>{mp.title}</strong>
                    <span className="gh-sub">
                      {tr(`відкрито: ${mp.openIssues} · закрито: ${mp.closedIssues}`, `open: ${mp.openIssues} · gesloten: ${mp.closedIssues}`)}
                      {mp.dueOn ? ` · ${new Date(mp.dueOn).toLocaleDateString()}` : ''}
                    </span>
                  </span>
                  <div className="gh-actions">
                    {mp.dueOn ? (
                      <button
                        type="button"
                        className="gh-btn"
                        disabled={actieBezig}
                        onClick={() => void planZaakInAgenda(`Етап: ${mp.title}`, mp.number, 'milestone', mp.dueOn)}
                      >
                        <CalendarDays size={13} /> {tr('У Календар', 'Naar Agenda')}
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="gh-btn"
                      disabled={actieBezig}
                      onClick={() => void slaMijlpaalOp({ number: mp.number, state: mp.state === 'open' ? 'closed' : 'open' })}
                    >
                      {mp.state === 'open' ? tr('Закрити', 'Sluiten') : tr('Відкрити', 'Openen')}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </GhDialoog>

      {/* Діалог: керування мітками сховища */}
      <GhDialoog
        open={etiketOpen}
        titel={tr('Мітки сховища', 'Etiketten van de opslagplaats')}
        onSluit={() => setEtiketOpen(false)}
        tr={tr}
      >
        <div className="gh-form">
          <h4>{tr('Створити нову мітку', 'Nieuw etiket aanmaken')}</h4>
          <input name='gh_zakenens_etiketNaam_15'
            value={etiketNaam}
            onChange={(e) => setEtiketNaam(e.target.value)}
            placeholder={tr('Назва мітки (наприклад, пріоритет)', 'Etiketnaam (bijvoorbeeld prioriteit)')}
            aria-label={tr('Назва мітки', 'Etiketnaam')}
          />
          <input name='gh_zakenens_etiketOmschrijving_16'
            value={etiketOmschrijving}
            onChange={(e) => setEtiketOmschrijving(e.target.value)}
            placeholder={tr('Коротке пояснення (необов’язково)', 'Korte toelichting (optioneel)')}
            aria-label={tr('Пояснення мітки', 'Toelichting van etiket')}
          />
          <div className="gh-kleur-kiezer">
            {STANDAARD_KLEUREN.map((kl) => (
              <button
                key={kl}
                type="button"
                className={`gh-kleur-knop${etiketKleur === kl ? ' is-actief' : ''}`}
                style={{ background: `#${kl}` }}
                onClick={() => setEtiketKleur(kl)}
                aria-label={`#${kl}`}
              />
            ))}
          </div>
          <div className="gh-actions">
            <button
              type="button"
              className="gh-btn gh-primary"
              disabled={actieBezig || !etiketNaam.trim()}
              onClick={() => void maakEtiket()}
            >
              <Plus size={14} /> {tr('Додати мітку', 'Etiket toevoegen')}
            </button>
          </div>
        </div>

        <div className="gh-koppel-blok">
          <h4>{tr('Наявні мітки', 'Bestaande etiketten')}</h4>
          <div className="gh-labels">
            {(etikettenVraag.data?.labels ?? []).map((l) => (
              <span key={l.name} className="gh-label" style={{ borderColor: `#${l.color}` }}>
                <span className="gh-kleur-stip" style={{ background: `#${l.color}` }} /> {l.name}
              </span>
            ))}
          </div>
        </div>
      </GhDialoog>
    </div>
  );
}

function SamenvoegingenOnderdeel({
  tab,
  repo,
  tr,
  isMaquette,
  beginNummer = null,
  onContextWijzig,
  onVraagAi,
  onGaNaarActies,
}: {
  tab: string;
  repo: string;
  tr: Tr;
  isMaquette: boolean;
  beginNummer?: number | null;
  onContextWijzig?: (ctx: ZakenContextMelding) => void;
  onVraagAi?: (vraag: string) => void;
  onGaNaarActies?: () => void;
}) {
  const [statusFilter, setStatusFilter] = useState<'open' | 'closed'>('open');
  const [zoekTekst, setZoekTekst] = useState('');
  const [gekozenNr, setGekozenNr] = useState<number | null>(beginNummer);
  const [mobielPaneel, setMobielPaneel] = useState<'lijst' | 'detail'>(beginNummer ? 'detail' : 'lijst');
  const [onderdeel, setOnderdeel] = useState<'gesprek' | 'controles' | 'bestanden'>('gesprek');

  // Створення нового запиту на злиття
  const [nieuwOpen, setNieuwOpen] = useState(false);
  const [basisTak, setBasisTak] = useState('');
  const [kopTak, setKopTak] = useState('');
  const [nieuwTitel, setNieuwTitel] = useState('');
  const [nieuwTekst, setNieuwTekst] = useState('');
  const [alsConcept, setAlsConcept] = useState(false);

  // Редагування заголовка, опису й цільової гілки та призначення рецензентів
  const [bewerkOpen, setBewerkOpen] = useState(false);
  const [bewerkTitel, setBewerkTitel] = useState('');
  const [bewerkTekst, setBewerkTekst] = useState('');
  const [bewerkBasis, setBewerkBasis] = useState('');
  const [beoordelaarLogin, setBeoordelaarLogin] = useState('');
  const [toegevraagdeBeoordelaars, setToegevraagdeBeoordelaars] = useState<string[]>([]);

  // Рецензування, автозлиття та захищене злиття гілок
  const [beoordelingTekst, setBeoordelingTekst] = useState('');
  const [beoordelingVorm, setBeoordelingVorm] = useState<'COMMENT' | 'APPROVE' | 'REQUEST_CHANGES'>('COMMENT');
  const [samenvoegMethode, setSamenvoegMethode] = useState<'squash' | 'merge' | 'rebase'>('squash');
  const [samenvoegTitel, setSamenvoegTitel] = useState('');
  const [samenvoegBevestigd, setSamenvoegBevestigd] = useState(false);
  const [autoMergeBevestigd, setAutoMergeBevestigd] = useState(false);
  const [actieBezig, setActieBezig] = useState(false);
  const [actieFout, setActieFout] = useState('');
  const [actieOk, setActieOk] = useState('');

  useEffect(() => {
    setGekozenNr(beginNummer ?? null);
    setMobielPaneel(beginNummer ? 'detail' : 'lijst');
    setBewerkOpen(false);
    setActieFout('');
    setActieOk('');
  }, [repo, beginNummer]);

  const lijstVraag = useGhVraag<{ items: GhZaakRij[] }>(
    'issues',
    repo ? { repo, state: statusFilter, kind: 'pr' } : null,
    tr,
    [repo, statusFilter],
  );

  const takkenVraag = useGhVraag<{ defaultBranch: string; branches: GithubTakInfo[] }>(
    'branches',
    repo && (nieuwOpen || bewerkOpen) ? { repo } : null,
    tr,
    [repo, nieuwOpen, bewerkOpen],
  );

  const deelnemersVraag = useGhVraag<{ starred: boolean; deelnemers: GithubDeelnemer[]; permissions: Record<string, boolean> }>(
    'repo/collaborators',
    repo && gekozenNr ? { repo } : null,
    tr,
    [repo, Boolean(gekozenNr)],
  );

  const detailVraag = useGhVraag<GithubSamenvoegingDetail>(
    'pull/detail',
    repo && gekozenNr ? { repo, number: gekozenNr } : null,
    tr,
    [repo, gekozenNr],
  );

  const inlineVraag = useGhVraag<{ comments: GithubInlineReactie[] }>(
    'pull/inline-comments',
    repo && gekozenNr && onderdeel === 'bestanden' ? { repo, number: gekozenNr } : null,
    tr,
    [repo, gekozenNr, onderdeel],
  );

  const gefilterd = useMemo(() => {
    const q = zoekTekst.trim().toLowerCase();
    return (lijstVraag.data?.items ?? []).filter((p) => !q || `${p.number} ${p.title} ${p.author}`.toLowerCase().includes(q));
  }, [lijstVraag.data, zoekTekst]);

  const pr = gekozenNr ? detailVraag.data : null;

  useEffect(() => {
    const mislukt = pr ? pr.checks.filter((c) => c.conclusion === 'failure').map((c) => c.name) : [];
    onContextWijzig?.({
      zaakNummer: null,
      zaakTitel: '',
      samenvoegingNummer: gekozenNr,
      samenvoegingTitel: pr?.title || '',
      mislukteControles: mislukt,
    });
  }, [gekozenNr, pr, onContextWijzig]);

  // Хронологічна стрічка рецензій та коментарів до запиту на злиття
  const tijdlijnItems = useMemo(() => {
    if (!pr) return [];
    const uit: Array<{
      sleutel: string;
      soort: 'review' | 'comment';
      author: string;
      tijd: string;
      body: string;
      reviewState?: string;
    }> = [];
    for (const rv of pr.reviews) {
      uit.push({
        sleutel: `rv-${rv.id}`,
        soort: 'review',
        author: rv.author,
        tijd: rv.submittedAt,
        body: rv.body,
        reviewState: rv.state,
      });
    }
    for (const cm of pr.comments) {
      uit.push({
        sleutel: `cm-${cm.id}`,
        soort: 'comment',
        author: cm.author,
        tijd: cm.createdAt,
        body: cm.body,
      });
    }
    uit.sort((a, b) => (Date.parse(a.tijd || '') || 0) - (Date.parse(b.tijd || '') || 0));
    return uit;
  }, [pr]);

  const kiesPr = (nummer: number) => {
    setGekozenNr(nummer);
    setSamenvoegBevestigd(false);
    setAutoMergeBevestigd(false);
    setBewerkOpen(false);
    setActieFout('');
    setActieOk('');
    setMobielPaneel('detail');
  };

  const openNieuwDialoog = () => {
    setActieFout('');
    setNieuwTitel('');
    setNieuwTekst('');
    setAlsConcept(false);
    setNieuwOpen(true);
  };

  useEffect(() => {
    if (!nieuwOpen || !takkenVraag.data) return;
    const std = takkenVraag.data.defaultBranch || 'main';
    if (!basisTak) setBasisTak(std);
    if (!kopTak) {
      const ander = takkenVraag.data.branches.find((b) => b.name !== std);
      setKopTak(ander?.name || std);
    }
  }, [nieuwOpen, takkenVraag.data, basisTak, kopTak]);

  const maakSamenvoeging = async () => {
    setActieBezig(true);
    setActieFout('');
    try {
      const uit = await ghPost<{ number: number; url: string }>('pull/create', {
        repo,
        title: nieuwTitel.trim(),
        body: nieuwTekst.trim(),
        base: basisTak,
        head: kopTak,
        draft: alsConcept,
      });
      emitCanonicalNotice({
        text: tr(`Запит на злиття #${uit.number} створено`, `Samenvoegingsverzoek #${uit.number} aangemaakt`),
        kind: 'success',
        source: 'github',
      });
      setNieuwOpen(false);
      lijstVraag.herlaad();
      setGekozenNr(uit.number);
      setMobielPaneel('detail');
    } catch (e) {
      setActieFout(ghFoutTekst(e, tr));
    } finally {
      setActieBezig(false);
    }
  };

  const werkPrBij = async (patch: Record<string, unknown>) => {
    if (!gekozenNr) return;
    setActieBezig(true);
    setActieFout('');
    setActieOk('');
    try {
      await ghPost('pull/update', { repo, number: gekozenNr, ...patch });
      setBewerkOpen(false);
      setActieOk(tr('Запит на злиття оновлено.', 'Samenvoegingsverzoek bijgewerkt.'));
      detailVraag.herlaad();
      lijstVraag.herlaad();
    } catch (e) {
      setActieFout(ghFoutTekst(e, tr));
    } finally {
      setActieBezig(false);
    }
  };

  const wisselConceptStaat = async (naarDraft: boolean) => {
    if (!gekozenNr) return;
    setActieBezig(true);
    setActieFout('');
    setActieOk('');
    try {
      await ghPost('pull/draft', { repo, number: gekozenNr, draft: naarDraft });
      setActieOk(
        naarDraft
          ? tr('Запит переведено у стан чернетки.', 'Samenvoegingsverzoek omgezet naar concept.')
          : tr('Запит позначено як готовий до перегляду.', 'Samenvoegingsverzoek gemarkeerd als gereed voor beoordeling.'),
      );
      detailVraag.herlaad();
      lijstVraag.herlaad();
    } catch (e) {
      setActieFout(ghFoutTekst(e, tr));
    } finally {
      setActieBezig(false);
    }
  };

  const beheerBeoordelaar = async (login: string, actie: 'toevoegen' | 'verwijderen') => {
    if (!gekozenNr || !login.trim()) return;
    setActieBezig(true);
    setActieFout('');
    setActieOk('');
    try {
      const uit = await ghPost<{ requestedReviewers: string[] }>('pull/reviewers', {
        repo,
        number: gekozenNr,
        reviewers: [login.trim().replace(/^@/, '')],
        actie,
      });
      setToegevraagdeBeoordelaars(uit.requestedReviewers ?? []);
      setBeoordelaarLogin('');
      setActieOk(
        actie === 'verwijderen'
          ? tr(`Рецензента @${login.replace(/^@/, '')} знято.`, `Beoordelaar @${login.replace(/^@/, '')} verwijderd.`)
          : tr(`Запитано рецензію у @${login.replace(/^@/, '')}.`, `Beoordeling gevraagd aan @${login.replace(/^@/, '')}.`),
      );
    } catch (e) {
      setActieFout(ghFoutTekst(e, tr));
    } finally {
      setActieBezig(false);
    }
  };

  const plaatsInlineReactie = async (pad: string, regel: number, kant: 'LEFT' | 'RIGHT', tekst: string) => {
    if (!gekozenNr || !pr?.headSha) return;
    setActieFout('');
    try {
      await ghPost('pull/inline-comment', {
        repo,
        number: gekozenNr,
        path: pad,
        line: regel,
        side: kant,
        body: tekst,
        commitId: pr.headSha,
      });
      inlineVraag.herlaad();
    } catch (e) {
      setActieFout(ghFoutTekst(e, tr));
      throw e;
    }
  };

  const schakelAutoMerge = async (actief: boolean) => {
    if (!gekozenNr) return;
    setActieBezig(true);
    setActieFout('');
    setActieOk('');
    try {
      await ghPost('pull/automerge', {
        repo,
        number: gekozenNr,
        actief,
        mergeMethod: samenvoegMethode.toUpperCase(),
        bevestigd: autoMergeBevestigd,
      });
      setActieOk(
        actief
          ? tr('Увімкнено автоматичне злиття після успішного завершення всіх обов’язкових перевірок.', 'Automatisch samenvoegen na verplichte controles ingeschakeld.')
          : tr('Автоматичне злиття вимкнено.', 'Automatisch samenvoegen uitgeschakeld.'),
      );
    } catch (e) {
      setActieFout(ghFoutTekst(e, tr));
    } finally {
      setActieBezig(false);
    }
  };

  const planPrHerinnering = async () => {
    if (!gekozenNr || !pr) return;
    setActieBezig(true);
    setActieFout('');
    setActieOk('');
    try {
      const tijdzone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Brussels';
      await ghPost('agenda/plan', {
        repo,
        bronSoort: 'pull',
        number: gekozenNr,
        titel: `Перегляд запиту на злиття #${gekozenNr}: ${pr.title}`,
        vervaldatum: new Date(Date.now() + 86_400_000).toISOString(),
        tijdzone,
      });
      setActieOk(tr('Нагадування про перегляд запиту додано у Календар.', 'Beoordelingsherinnering toegevoegd aan de Agenda.'));
    } catch (e) {
      setActieFout(ghFoutTekst(e, tr));
    } finally {
      setActieBezig(false);
    }
  };

  const dienBeoordelingIn = async () => {
    if (!gekozenNr) return;
    setActieBezig(true);
    setActieFout('');
    try {
      await ghPost('pull/review', {
        repo,
        number: gekozenNr,
        event: beoordelingVorm,
        body: beoordelingTekst.trim(),
      });
      setBeoordelingTekst('');
      detailVraag.herlaad();
    } catch (e) {
      setActieFout(ghFoutTekst(e, tr));
    } finally {
      setActieBezig(false);
    }
  };

  const voerSamenvoegingUit = async () => {
    if (!gekozenNr || !pr) return;
    setActieBezig(true);
    setActieFout('');
    try {
      await ghPost('pull/merge', {
        repo,
        number: gekozenNr,
        mergeMethod: samenvoegMethode,
        commitTitle: samenvoegTitel.trim() || `${pr.title} (#${pr.number})`,
        sha: pr.headSha,
        bevestigd: samenvoegBevestigd,
      });
      emitCanonicalNotice({
        text: tr(`Запит на злиття #${gekozenNr} успішно злито`, `Samenvoegingsverzoek #${gekozenNr} is samengevoegd`),
        kind: 'success',
        source: 'github',
      });
      setSamenvoegBevestigd(false);
      detailVraag.herlaad();
      lijstVraag.herlaad();
    } catch (e) {
      setActieFout(ghFoutTekst(e, tr));
    } finally {
      setActieBezig(false);
    }
  };

  if (tab !== 'pulls') return null;

  if (!repo) {
    return (
      <section className={`gh-card${isMaquette ? ' is-maquette' : ''}`} data-mq-paneel="zaken">
        <p className="gh-empty">{tr('Оберіть сховище вгорі сторінки, щоб працювати із запитами на злиття.', 'Kies bovenaan een opslagplaats om met samenvoegingsverzoeken te werken.')}</p>
      </section>
    );
  }

  const controlesGeslaagd = pr ? pr.checks.filter((c) => c.conclusion === 'success').length : 0;
  const controlesMislukt = pr ? pr.checks.filter((c) => c.conclusion === 'failure').length : 0;
  const alleDeelnemers = deelnemersVraag.data?.deelnemers ?? [];

  return (
    <div className={`gh-werkruimte-zaken${isMaquette ? ' is-maquette' : ''}`} data-mq-paneel="zaken" data-mq-soort="pulls">
      <section className="gh-card gh-werkbalk">
        <div className="gh-werkbalk-groep">
          <div className="gh-segment" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={statusFilter === 'open'}
              className={statusFilter === 'open' ? 'is-on' : ''}
              onClick={() => setStatusFilter('open')}
            >
              <GitPullRequest size={14} /> {tr('Відкриті', 'Open')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={statusFilter === 'closed'}
              className={statusFilter === 'closed' ? 'is-on' : ''}
              onClick={() => setStatusFilter('closed')}
            >
              <GitMerge size={14} /> {tr('Закриті та злиті', 'Gesloten en samengevoegd')}
            </button>
          </div>

          <label className="gh-search">
            <Search size={14} />
            <input name='gh_zakenens_zoekTekst_17'
              value={zoekTekst}
              onChange={(e) => setZoekTekst(e.target.value)}
              placeholder={tr('Пошук запитів на злиття…', 'Samenvoegingsverzoeken zoeken…')}
              aria-label={tr('Пошук запитів на злиття', 'Samenvoegingsverzoeken zoeken')}
            />
          </label>
        </div>

        <div className="gh-werkbalk-groep">
          <button type="button" className="gh-btn gh-primary" onClick={openNieuwDialoog}>
            <Plus size={14} /> {tr('Новий запит на злиття', 'Nieuw samenvoegingsverzoek')}
          </button>
          <button type="button" className="gh-icon" onClick={lijstVraag.herlaad} aria-label={tr('Оновити запити на злиття', 'Vernieuwen')} title={tr('Оновити запити на злиття', 'Vernieuwen')}>
            <RefreshCw size={15} />
          </button>
        </div>
      </section>

      {actieFout ? <GhMelding soort="error">{actieFout}</GhMelding> : null}
      {actieOk ? <GhMelding soort="ok">{actieOk}</GhMelding> : null}

      <div className="gh-mobiel-wissel">
        <button
          type="button"
          className={`gh-btn${mobielPaneel === 'lijst' ? ' gh-primary' : ''}`}
          onClick={() => setMobielPaneel('lijst')}
        >
          <GitPullRequest size={14} /> {tr('Список запитів', 'Verzoeken')} ({gefilterd.length})
        </button>
        <button
          type="button"
          className={`gh-btn${mobielPaneel === 'detail' ? ' gh-primary' : ''}`}
          onClick={() => setMobielPaneel('detail')}
        >
          <GitMerge size={14} /> {gekozenNr ? `#${gekozenNr}` : tr('Огляд і злиття', 'Beoordeling')}
        </button>
      </div>

      <div className="gh-split gh-mq-zaken-split" data-mobiel-paneel={mobielPaneel}>
        {/* Ліва колонка: список запитів на злиття */}
        <section className={`gh-card gh-split-lijst gh-mq-lijst-kolom${mobielPaneel !== 'lijst' ? ' is-verborgen-mobiel' : ''}`}>
          <header className="gh-mq-kolom-kop">
            <span className="gh-mq-kolom-titel">
              {statusFilter === 'open'
                ? tr('Активні запити на злиття', 'Openstaande verzoeken')
                : tr('Закриті й злиті запити', 'Afgeronde verzoeken')}
            </span>
            <span className="gh-chip gh-mq-mono-pil">{gefilterd.length}</span>
          </header>

          {lijstVraag.fout ? (
            <GhMelding soort="error">{lijstVraag.fout}</GhMelding>
          ) : lijstVraag.laden ? (
            <GhBezig tr={tr} />
          ) : gefilterd.length === 0 ? (
            <p className="gh-empty">{tr('Запитів на злиття за цим фільтром немає.', 'Geen samenvoegingsverzoeken gevonden.')}</p>
          ) : (
            <ul className="gh-list gh-mq-zaken-lijst">
              {gefilterd.map((p) => {
                const isGekozen = gekozenNr === p.number;
                const staatSoort = p.draft ? 'concept' : p.state === 'open' ? 'open' : 'samengevoegd';
                return (
                  <li key={p.number}>
                    <button
                      type="button"
                      className={`gh-item gh-item-knop gh-mq-zaak-rij${isGekozen ? ' is-actief' : ''}`}
                      data-zaak-staat={staatSoort}
                      aria-current={isGekozen ? 'true' : undefined}
                      onClick={() => kiesPr(p.number)}
                    >
                      <span className={`gh-mq-staat-teken is-${staatSoort}`}>
                        {p.state === 'open' ? (
                          <GitPullRequest size={15} className={p.draft ? 'gh-muted' : 'gh-ok'} />
                        ) : (
                          <GitMerge size={15} className="gh-mq-merge-kleur" />
                        )}
                      </span>
                      <span className="gh-item-main">
                        <span className="gh-mq-rij-boven">
                          <span className="gh-mq-nr">#{p.number}</span>{' '}
                          <strong>{p.title}</strong>
                          {p.draft ? <>{' '}<span className="gh-chip gh-mq-concept-pil">{tr('чернетка', 'concept')}</span></> : null}
                        </span>
                        <span className="gh-sub">
                          @{p.author} · {ghGeleden(p.updatedAt, tr)}
                          {p.comments ? ` · ${p.comments} 💬` : ''}
                        </span>
                        {p.labels.length > 0 ? (
                          <span className="gh-labels">
                            {p.labels.map((l) => (
                              <span key={l.name} className="gh-label" style={{ borderColor: `#${l.color || '64748b'}` }}>
                                <span className="gh-kleur-stip" style={{ background: `#${l.color || '64748b'}` }} />
                                {l.name}
                              </span>
                            ))}
                          </span>
                        ) : null}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Права колонка: картка огляду гілок, рецензій, перевірок конвеєра та злиття */}
        <section className={`gh-card gh-werkvenster gh-split-detail gh-mq-gesprek-kaart${mobielPaneel !== 'detail' ? ' is-verborgen-mobiel' : ''}`}>
          <div className="gh-mobiel-terug-rij">
            <button type="button" className="gh-btn" onClick={() => setMobielPaneel('lijst')}>
              <ArrowLeft size={14} /> {tr('До списку запитів на злиття', 'Terug naar samenvoegingsverzoeken')}
            </button>
          </div>

          {!gekozenNr ? (
            <div className="gh-mq-leeg-detail">
              <div className="gh-mq-leeg-icoon">
                <GitPullRequest size={22} />
              </div>
              <h4>{tr('Оберіть запит на злиття ліворуч', 'Kies links een samenvoegingsverzoek')}</h4>
              <p className="gh-sub">
                {tr(
                  'Переглядайте гілки джерела й призначення, хронологію рецензій, перевірки конвеєра, порядкові зміни файлів із рядковими зауваженнями та виконуйте захищене злиття.',
                  'Bekijk brontak en doeltak, beoordelingen, controles, bestandsverschillen met regelreacties en voer een bevestigde samenvoeging uit.',
                )}
              </p>
              <div className="gh-actions">
                {gefilterd.length > 0 ? (
                  <button type="button" className="gh-btn" onClick={() => kiesPr(gefilterd[0].number)}>
                    {tr(`Відкрити #${gefilterd[0].number}`, `Open #${gefilterd[0].number}`)}
                  </button>
                ) : null}
                <button type="button" className="gh-btn gh-primary" onClick={openNieuwDialoog}>
                  <Plus size={14} /> {tr('Новий запит на злиття', 'Nieuw samenvoegingsverzoek')}
                </button>
              </div>
            </div>
          ) : detailVraag.fout ? (
            <GhMelding soort="error">{detailVraag.fout}</GhMelding>
          ) : detailVraag.laden || !pr ? (
            <GhBezig tr={tr} />
          ) : (
            <div className="gh-zaak-inhoud">
              <header className="gh-detail-head gh-mq-detail-bovenbalk">
                <div className="gh-mq-kop-anker">
                  <span
                    className={`gh-staat ${
                      pr.merged
                        ? 'tone-ok gh-mq-staat-samengevoegd'
                        : pr.draft
                          ? 'tone-waarschuwing'
                          : pr.state === 'open'
                            ? 'tone-ok'
                            : 'tone-neutraal'
                    }`}
                  >
                    {pr.merged ? <GitMerge size={14} /> : <GitPullRequest size={14} />}
                    {pr.merged
                      ? tr('Злито', 'Samengevoegd')
                      : pr.draft
                        ? tr('Чернетка', 'Concept')
                        : pr.state === 'open'
                          ? tr('Відкрито', 'Open')
                          : tr('Закрито', 'Gesloten')}
                  </span>
                  <span className="gh-mq-kop-nr">#{pr.number}</span>
                </div>
                <div className="gh-actions">
                  {onVraagAi ? (
                    <button
                      type="button"
                      className="gh-btn"
                      onClick={() =>
                        onVraagAi(
                          tr(
                            `Проаналізуй запит на злиття #${pr.number} («${pr.title}») у сховищі ${repo}: підсумуй зміни, ризики та рекомендації рецензента.`,
                            `Analyseer samenvoegingsverzoek #${pr.number} («${pr.title}») in ${repo}: vat wijzigingen, risico’s en aanbevelingen samen.`,
                          ),
                        )
                      }
                    >
                      <Sparkles size={14} /> {tr('Аналіз ШІ', 'AI-analyse')}
                    </button>
                  ) : null}
                  <button type="button" className="gh-btn" disabled={actieBezig} onClick={() => void planPrHerinnering()}>
                    <CalendarDays size={14} /> {tr('У Календар', 'Naar Agenda')}
                  </button>
                  {!pr.merged && pr.state === 'open' ? (
                    <button
                      type="button"
                      className="gh-btn"
                      disabled={actieBezig}
                      onClick={() => void wisselConceptStaat(!pr.draft)}
                    >
                      {pr.draft ? tr('Позначити готовим до перегляду', 'Gereed voor beoordeling') : tr('У чернетку', 'Naar concept')}
                    </button>
                  ) : null}
                  <a className="gh-btn" href={pr.url} target="_blank" rel="noopener noreferrer">
                    <ExternalLink size={14} /> GitHub
                  </a>
                </div>
              </header>

              <div className="gh-zaak-kop">
                <div className="gh-zaak-titelrij">
                  <h3>{pr.title}</h3>
                </div>
                <div className="gh-mq-tak-stroom">
                  <span className="gh-mq-auteur-pil">@{pr.author}</span>
                  <span className="gh-mq-tak-capsule" title={tr('Гілка джерела змін', 'Brontak')}>
                    <GitBranch size={13} />
                    <code>{pr.headRef}</code>
                  </span>
                  <ArrowRight size={14} className="gh-mq-tak-pijl" aria-hidden="true" />
                  <span className="gh-mq-tak-capsule is-doel" title={tr('Цільова гілка злиття', 'Doeltak')}>
                    <GitBranch size={13} />
                    <code>{pr.baseRef}</code>
                  </span>
                  <span className="gh-mq-diff-stat">
                    <span className="gh-ok">+{pr.additions}</span>
                    <span className="gh-bad">−{pr.deletions}</span>
                  </span>
                  <span className="gh-chip gh-mq-mono-pil">{pr.changedFiles} {tr('файлів', 'bestanden')}</span>
                  <span className="gh-chip gh-mq-mono-pil">{pr.commits} {tr('фіксацій', 'vastleggingen')}</span>
                </div>
              </div>

              <div className="gh-segment" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={onderdeel === 'gesprek'}
                  className={onderdeel === 'gesprek' ? 'is-on' : ''}
                  onClick={() => setOnderdeel('gesprek')}
                >
                  <MessageSquare size={14} /> {tr('Обговорення й рецензії', 'Gesprek en beoordelingen')} ({pr.comments.length + pr.reviews.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={onderdeel === 'controles'}
                  className={onderdeel === 'controles' ? 'is-on' : ''}
                  onClick={() => setOnderdeel('controles')}
                >
                  <CheckCircle2 size={14} /> {tr('Перевірки конвеєра', 'CI-controles')} ({pr.checks.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={onderdeel === 'bestanden'}
                  className={onderdeel === 'bestanden' ? 'is-on' : ''}
                  onClick={() => setOnderdeel('bestanden')}
                >
                  <FileDiff size={14} /> {tr('Змінені файли', 'Gewijzigde bestanden')} ({pr.files.length})
                </button>
              </div>

              {onderdeel === 'gesprek' ? (
                <>
                  {bewerkOpen ? (
                    <div className="gh-form gh-subkaart">
                      <input name='gh_zakenens_bewerkTitel_18'
                        value={bewerkTitel}
                        onChange={(e) => setBewerkTitel(e.target.value)}
                        aria-label={tr('Заголовок запиту на злиття', 'Titel van samenvoegingsverzoek')}
                      />
                      <label className="gh-veld-inline">
                        <span>{tr('Цільова гілка (база):', 'Doeltak (basis):')}</span>
                        <select name="gh_zakenens_bewerkBasis_19" value={bewerkBasis} onChange={(e) => setBewerkBasis(e.target.value)}>
                          <option value={pr.baseRef}>{pr.baseRef}</option>
                          {(takkenVraag.data?.branches ?? [])
                            .filter((b) => b.name !== pr.baseRef)
                            .map((b) => <option key={b.name} value={b.name}>{b.name}</option>)}
                        </select>
                      </label>
                      <textarea name='gh_zakenens_bewerkTekst_20'
                        rows={5}
                        value={bewerkTekst}
                        onChange={(e) => setBewerkTekst(e.target.value)}
                        aria-label={tr('Опис запиту на злиття', 'Beschrijving van samenvoegingsverzoek')}
                      />
                      <div className="gh-actions">
                        <button
                          type="button"
                          className="gh-btn gh-primary"
                          disabled={actieBezig || bewerkTitel.trim().length < 3}
                          onClick={() => void werkPrBij({ title: bewerkTitel.trim(), body: bewerkTekst, base: bewerkBasis || pr.baseRef })}
                        >
                          {tr('Зберегти зміни', 'Wijzigingen opslaan')}
                        </button>
                        <button type="button" className="gh-btn" onClick={() => setBewerkOpen(false)}>
                          {tr('Скасувати', 'Annuleren')}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="gh-subkaart gh-mq-beschrijving-kaart">
                      <pre className="gh-readme">{pr.body || tr('Опис не вказано.', 'Geen toelichting opgegeven.')}</pre>
                      {!pr.merged ? (
                        <div className="gh-actions">
                          <button
                            type="button"
                            className="gh-btn"
                            onClick={() => {
                              setBewerkTitel(pr.title);
                              setBewerkTekst(pr.body);
                              setBewerkBasis(pr.baseRef);
                              setBewerkOpen(true);
                            }}
                          >
                            <Edit3 size={14} /> {tr('Редагувати опис і базу', 'Beschrijving en basis bewerken')}
                          </button>
                          <button
                            type="button"
                            className="gh-btn"
                            disabled={actieBezig}
                            onClick={() => void werkPrBij({ state: pr.state === 'open' ? 'closed' : 'open' })}
                          >
                            {pr.state === 'open' ? tr('Закрити без злиття', 'Sluiten zonder samenvoegen') : tr('Відкрити знову', 'Opnieuw openen')}
                          </button>
                        </div>
                      ) : null}
                    </div>
                  )}

                  {/* Блок призначення рецензентів */}
                  {!pr.merged && pr.state === 'open' ? (
                    <div className="gh-koppel-blok">
                      <h4><UserPlus size={14} /> {tr('Рецензенти запиту на злиття', 'Beoordelaars van dit samenvoegingsverzoek')}</h4>
                      {toegevraagdeBeoordelaars.length > 0 ? (
                        <div className="gh-labels">
                          {toegevraagdeBeoordelaars.map((rv) => (
                            <button
                              key={rv}
                              type="button"
                              className="gh-label-knop is-actief"
                              disabled={actieBezig}
                              onClick={() => void beheerBeoordelaar(rv, 'verwijderen')}
                              title={tr('Натисніть, щоб зняти запит рецензії', 'Klik om beoordelingsverzoek in te trekken')}
                            >
                              @{rv} ×
                            </button>
                          ))}
                        </div>
                      ) : null}
                      <div className="gh-veld-rij">
                        {alleDeelnemers.length > 0 ? (
                          <select name='gh_zakenens_beoordelaarLogin_21' value={beoordelaarLogin} onChange={(e) => setBeoordelaarLogin(e.target.value)} aria-label={tr('Обрати рецензента', 'Beoordelaar kiezen')}>
                            <option value="">{tr('— Оберіть учасника сховища —', '— Kies deelnemer —')}</option>
                            {alleDeelnemers
                              .filter((d) => d.login !== pr.author)
                              .map((d) => <option key={d.login} value={d.login}>@{d.login} ({d.roleName})</option>)}
                          </select>
                        ) : (
                          <input name='gh_zakenens_beoordelaarLogin_22'
                            value={beoordelaarLogin}
                            onChange={(e) => setBeoordelaarLogin(e.target.value)}
                            placeholder={tr('Логін рецензента на GitHub', 'GitHub-gebruikersnaam van beoordelaar')}
                            aria-label={tr('Логін рецензента', 'Beoordelaar')}
                          />
                        )}
                        <button
                          type="button"
                          className="gh-btn"
                          disabled={actieBezig || !beoordelaarLogin.trim()}
                          onClick={() => void beheerBeoordelaar(beoordelaarLogin, 'toevoegen')}
                        >
                          <UserPlus size={14} /> {tr('Запитати рецензію', 'Beoordeling vragen')}
                        </button>
                      </div>
                    </div>
                  ) : null}

                  {/* Швидка смуга стану перевірок конвеєра прямо в обговоренні */}
                  {pr.checks.length > 0 ? (
                    <div className="gh-mq-controle-samenvatting">
                      <div className="gh-mq-controle-kop">
                        {controlesMislukt > 0 ? (
                          <XCircle size={16} className="gh-bad" />
                        ) : controlesGeslaagd === pr.checks.length ? (
                          <CheckCircle2 size={16} className="gh-ok" />
                        ) : (
                          <Loader2 size={16} className="gh-spin gh-mq-accent-icoon" />
                        )}
                        <strong>
                          {controlesMislukt > 0
                            ? tr(`Збійних перевірок: ${controlesMislukt} з ${pr.checks.length}`, `Mislukte controles: ${controlesMislukt} van ${pr.checks.length}`)
                            : controlesGeslaagd === pr.checks.length
                              ? tr(`Усі перевірки пройдено (${controlesGeslaagd}/${pr.checks.length})`, `Alle controles geslaagd (${controlesGeslaagd}/${pr.checks.length})`)
                              : tr(`Виконуються перевірки (${controlesGeslaagd}/${pr.checks.length})`, `Controles bezig (${controlesGeslaagd}/${pr.checks.length})`)}
                        </strong>
                      </div>
                      <div className="gh-actions">
                        {controlesMislukt > 0 && onVraagAi ? (
                          <button
                            type="button"
                            className="gh-btn"
                            onClick={() =>
                              onVraagAi(
                                tr(
                                  `У запиті на злиття #${pr.number} сховища ${repo} впали перевірки: ${pr.checks.filter((c) => c.conclusion === 'failure').map((c) => c.name).join(', ')}. Знайди причину збою в журналах і запропонуй виправлення.`,
                                  `In samenvoegingsverzoek #${pr.number} van ${repo} faalden controles. Onderzoek de logboeken en stel een herstel voor.`,
                                ),
                              )
                            }
                          >
                            <Bot size={14} /> {tr('Пояснити збій з ШІ', 'Fout verklaren met AI')}
                          </button>
                        ) : null}
                        <button type="button" className="gh-btn" onClick={() => setOnderdeel('controles')}>
                          {tr('Переглянути перевірки', 'Controles openen')}
                        </button>
                      </div>
                    </div>
                  ) : null}

                  {/* Хронологічна стрічка рецензій та коментарів */}
                  {tijdlijnItems.length > 0 ? (
                    <div className="gh-koppel-blok">
                      <h4><MessageSquare size={15} /> {tr('Хронологія рецензій та коментарів', 'Chronologie van beoordelingen en reacties')} ({tijdlijnItems.length})</h4>
                      <ul className="gh-reactie-lijst gh-mq-tijdlijn">
                        {tijdlijnItems.map((item) => {
                          const staat = item.soort === 'review' ? beoordelingStaatTekst(item.reviewState || '', tr) : null;
                          return (
                            <li key={item.sleutel} className="gh-reactie" data-tijdlijn-soort={item.soort} data-review-toon={staat?.toon}>
                              <header>
                                <span className="gh-mq-reactie-auteur">
                                  <span className="gh-mq-monogram" aria-hidden="true">
                                    {(item.author || '?').slice(0, 2).toUpperCase()}
                                  </span>
                                  <strong>@{item.author}</strong>
                                  {staat ? (
                                    <span className={`gh-chip gh-mq-beoordeling-pil is-${staat.toon}`}>
                                      {staat.label}
                                    </span>
                                  ) : null}
                                </span>
                                <span className="gh-sub">{ghGeleden(item.tijd, tr)}</span>
                              </header>
                              {item.body ? <pre className="gh-readme">{item.body}</pre> : null}
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  ) : null}

                  {/* Картка подання рецензії або зауваження */}
                  <div className="gh-koppel-blok">
                    <h4>{tr('Залишити рецензію або відгук', 'Beoordeling of opmerking plaatsen')}</h4>
                    <div className="gh-form gh-mq-reactie-formulier">
                      <div className="gh-keuze-rij gh-mq-review-keuzes">
                        {([
                          ['COMMENT', tr('Залишити зауваження', 'Opmerking plaatsen')],
                          ['APPROVE', tr('Схвалити зміни', 'Wijzigingen goedkeuren')],
                          ['REQUEST_CHANGES', tr('Запросити доопрацювання', 'Aanpassingen vragen')],
                        ] as const).map(([code, naam]) => (
                          <label key={code} className={`gh-radio gh-mq-keuze-kaart${beoordelingVorm === code ? ' is-gekozen' : ''}`}>
                            <input
                              type="radio"
                              name="gh-review-soort"
                              checked={beoordelingVorm === code}
                              onChange={() => setBeoordelingVorm(code)}
                            />
                            <span>{naam}</span>
                          </label>
                        ))}
                      </div>
                      <textarea name='gh_zakenens_beoordelingTekst_23'
                        rows={3}
                        value={beoordelingTekst}
                        onChange={(e) => setBeoordelingTekst(e.target.value)}
                        placeholder={tr('Висновок рецензії або коментар до змін…', 'Toelichting bij uw beoordeling…')}
                        aria-label={tr('Текст рецензії', 'Beoordelingstekst')}
                      />
                      <div className="gh-actions">
                        <button
                          type="button"
                          className="gh-btn gh-primary"
                          disabled={actieBezig || (beoordelingVorm !== 'APPROVE' && !beoordelingTekst.trim())}
                          onClick={() => void dienBeoordelingIn()}
                        >
                          {actieBezig ? <Loader2 size={14} className="gh-spin" /> : <MessageSquarePlus size={14} />}
                          {tr('Надіслати рецензію', 'Beoordeling verzenden')}
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Студійний блок захищеного схвалення, автозлиття й злиття гілок */}
                  {pr.state === 'open' && !pr.merged ? (
                    <div className="gh-vastleg-kaart gh-mq-samenvoeg-paneel" data-mergebaar={pr.mergeable === false ? 'conflict' : 'klaar'}>
                      <div className="gh-detail-head">
                        <h4><GitMerge size={16} /> {tr('Захищене злиття гілок', 'Beveiligd samenvoegen van takken')}</h4>
                        <span className="gh-chip gh-mq-mono-pil">{String(pr.headSha || '').slice(0, 7)}</span>
                      </div>
                      {pr.mergeable === false ? (
                        <GhMelding soort="error">
                          {tr('GitHub повідомляє про конфлікт злиття між гілками. Розв’яжіть конфлікти у вебредакторі або на пристрої.', 'GitHub meldt een samenvoegconflict tussen deze takken. Los het conflict eerst op.')}
                        </GhMelding>
                      ) : null}
                      <div className="gh-form">
                        <label className="gh-veld-inline">
                          <span>{tr('Спосіб злиття:', 'Samenvoegmethode:')}</span>
                          <select name='gh_zakenens_samenvoegMethode_24'
                            value={samenvoegMethode}
                            onChange={(e) => setSamenvoegMethode(e.target.value as 'squash' | 'merge' | 'rebase')}
                          >
                            <option value="squash">{tr('Зі стисненням в одну фіксацію', 'Samenpersen tot één vastlegging')}</option>
                            <option value="merge">{tr('Звичайне злиття зі збереженням історії', 'Samenvoegvastlegging behouden')}</option>
                            <option value="rebase">{tr('Лінійне перенесення фіксацій', 'Lineair herplaatsen')}</option>
                          </select>
                        </label>
                        <input name='gh_zakenens_samenvoegTitel_25'
                          value={samenvoegTitel}
                          onChange={(e) => setSamenvoegTitel(e.target.value)}
                          placeholder={`${pr.title} (#${pr.number})`}
                          aria-label={tr('Заголовок фіксації злиття', 'Titel van samenvoegvastlegging')}
                        />
                        <label className="gh-radio gh-mq-bevestig-rij">
                          <input name="gh_zakenens_samenvoegBevestigd_26"
                            type="checkbox"
                            checked={samenvoegBevestigd}
                            onChange={(e) => setSamenvoegBevestigd(e.target.checked)}
                          />
                          <span>
                            <ShieldAlert size={14} />{' '}
                            {tr(
                              `Підтверджую злиття гілки «${pr.headRef}» у «${pr.baseRef}»`,
                              `Ik bevestig het samenvoegen van «${pr.headRef}» in «${pr.baseRef}»`,
                            )}
                          </span>
                        </label>
                        <div className="gh-actions">
                          <button
                            type="button"
                            className="gh-btn gh-primary"
                            disabled={actieBezig || !samenvoegBevestigd || pr.mergeable === false || pr.draft}
                            onClick={() => void voerSamenvoegingUit()}
                          >
                            {actieBezig ? <Loader2 size={14} className="gh-spin" /> : <GitMerge size={14} />}
                            {tr('Виконати злиття на GitHub', 'Samenvoegen uitvoeren op GitHub')}
                          </button>
                        </div>

                        <div className="gh-koppel-blok">
                          <label className="gh-radio">
                            <input name="gh_zakenens_autoMergeBevestigd_27"
                              type="checkbox"
                              checked={autoMergeBevestigd}
                              onChange={(e) => setAutoMergeBevestigd(e.target.checked)}
                            />
                            <span>
                              {tr(
                                'Підтверджую ввімкнення офіційного автозлиття GitHub після успішного завершення всіх обов’язкових перевірок',
                                'Ik bevestig automatisch samenvoegen zodra alle verplichte controles slagen',
                              )}
                            </span>
                          </label>
                          <div className="gh-actions">
                            <button
                              type="button"
                              className="gh-btn"
                              disabled={actieBezig || !autoMergeBevestigd}
                              onClick={() => void schakelAutoMerge(true)}
                            >
                              {tr('Увімкнути автозлиття', 'Automatisch samenvoegen inschakelen')}
                            </button>
                            <button
                              type="button"
                              className="gh-btn"
                              disabled={actieBezig || !autoMergeBevestigd}
                              onClick={() => void schakelAutoMerge(false)}
                            >
                              {tr('Вимкнути автозлиття', 'Automatisch samenvoegen uitschakelen')}
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  ) : null}
                </>
              ) : onderdeel === 'controles' ? (
                pr.checks.length === 0 ? (
                  <p className="gh-empty">{tr('Для цієї фіксації перевірок конвеєра не знайдено.', 'Geen CI-controles gevonden voor deze vastlegging.')}</p>
                ) : (
                  <div className="gh-vergelijk-inhoud">
                    <div className="gh-mq-controle-samenvatting">
                      <div className="gh-mq-controle-kop">
                        <CheckCircle2 size={16} className={controlesMislukt > 0 ? 'gh-bad' : 'gh-ok'} />
                        <strong>
                          {tr(
                            `Успішних: ${controlesGeslaagd} · збійних: ${controlesMislukt} · усього: ${pr.checks.length}`,
                            `Geslaagd: ${controlesGeslaagd} · mislukt: ${controlesMislukt} · totaal: ${pr.checks.length}`,
                          )}
                        </strong>
                      </div>
                      <div className="gh-actions">
                        {onGaNaarActies ? (
                          <button type="button" className="gh-btn" onClick={onGaNaarActies}>
                            <PlayCircle size={13} /> {tr('Журнали конвеєрів', 'Werkstroomlogboeken')}
                          </button>
                        ) : null}
                        <span className="gh-chip gh-mq-mono-pil">{String(pr.headSha || '').slice(0, 7)}</span>
                      </div>
                    </div>
                    <ul className="gh-list gh-mq-controles-lijst">
                      {pr.checks.map((ch) => {
                        const staat = ch.conclusion === 'success' ? 'ok' : ch.conclusion === 'failure' ? 'fout' : 'bezig';
                        return (
                          <li key={ch.id} className="gh-item gh-mq-controle-rij" data-controle-staat={staat}>
                            {ch.conclusion === 'success' ? (
                              <CheckCircle2 size={16} className="gh-ok" />
                            ) : ch.conclusion === 'failure' ? (
                              <XCircle size={16} className="gh-bad" />
                            ) : (
                              <Loader2 size={16} className="gh-spin gh-mq-accent-icoon" />
                            )}
                            <span className="gh-item-main">
                              <strong>{ghWerkstroomNaam(ch.name, tr)}</strong>
                              <span className="gh-sub">{ghWerkstroomUitkomstLabel(ch.conclusion || ch.status, tr)}</span>
                            </span>
                            <div className="gh-actions">
                              {ch.conclusion === 'failure' && onVraagAi ? (
                                <button
                                  type="button"
                                  className="gh-btn"
                                  onClick={() =>
                                    onVraagAi(
                                      tr(
                                        `Поясни причину збою перевірки «${ch.name}» у запиті на злиття #${pr.number} сховища ${repo}.`,
                                        `Verklaar de oorzaak van de mislukte controle «${ch.name}» in samenvoegingsverzoek #${pr.number} van ${repo}.`,
                                      ),
                                    )
                                  }
                                >
                                  <Bot size={13} /> {tr('ШІ', 'AI')}
                                </button>
                              ) : null}
                              {ch.url ? (
                                <a className="gh-btn" href={ch.url} target="_blank" rel="noopener noreferrer">
                                  <ExternalLink size={13} /> {tr('Деталі', 'Details')}
                                </a>
                              ) : null}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )
              ) : (
                <div className="gh-vergelijk-inhoud">
                  <p className="gh-sub">
                    {tr(
                      'Натисніть «+» біля будь-якого рядка коду нижче, щоб залишити точкове рядкове зауваження рецензії.',
                      'Klik op «+» naast een coderegel om een gerichte regelopmerking te plaatsen.',
                    )}
                  </p>
                  {pr.files.map((f) => (
                    <details key={f.filename} className="gh-diff-bestand" open={pr.files.length <= 5}>
                      <summary>
                        <code>{f.filename}</code>
                        <span className="gh-mq-diff-stat">
                          <span className="gh-ok">+{f.additions}</span>
                          <span className="gh-bad">−{f.deletions}</span>
                        </span>
                      </summary>
                      <DiffWeergave
                        patch={f.patch}
                        tr={tr}
                        bestandPad={f.filename}
                        inlineReacties={inlineVraag.data?.comments ?? []}
                        onPlaatsInlineReactie={(regel, kant, tekst) => plaatsInlineReactie(f.filename, regel, kant, tekst)}
                      />
                    </details>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Діалог: створення нового запиту на злиття */}
      <GhDialoog
        open={nieuwOpen}
        titel={tr(`Новий запит на злиття у ${repo}`, `Nieuw samenvoegingsverzoek in ${repo}`)}
        onSluit={() => setNieuwOpen(false)}
        tr={tr}
      >
        <div className="gh-form">
          <div className="gh-vergelijk-kop">
            <label className="gh-veld-inline">
              <span>{tr('Куди зливаємо (база):', 'Doeltak (basis):')}</span>
              <select name="gh_zakenens_basisTak_28" value={basisTak} onChange={(e) => setBasisTak(e.target.value)}>
                {(takkenVraag.data?.branches ?? []).map((b) => (
                  <option key={b.name} value={b.name}>{b.name}</option>
                ))}
              </select>
            </label>
            <label className="gh-veld-inline">
              <span>{tr('Звідки зміни (гілка):', 'Brontak (wijzigingen):')}</span>
              <select name="gh_zakenens_kopTak_29" value={kopTak} onChange={(e) => setKopTak(e.target.value)}>
                {(takkenVraag.data?.branches ?? []).map((b) => (
                  <option key={b.name} value={b.name}>{b.name}</option>
                ))}
              </select>
            </label>
          </div>
          <input name='gh_zakenens_nieuwTitel_30'
            value={nieuwTitel}
            onChange={(e) => setNieuwTitel(e.target.value)}
            placeholder={tr('Заголовок запиту на злиття', 'Titel van het samenvoegingsverzoek')}
            aria-label={tr('Заголовок запиту на злиття', 'Titel van het samenvoegingsverzoek')}
          />
          <textarea name='gh_zakenens_nieuwTekst_31'
            rows={5}
            value={nieuwTekst}
            onChange={(e) => setNieuwTekst(e.target.value)}
            placeholder={tr('Що зроблено, що перевірено та на що звернути увагу…', 'Samenvatting van de wijzigingen en controles…')}
            aria-label={tr('Опис запиту на злиття', 'Beschrijving van het samenvoegingsverzoek')}
          />
          <label className="gh-radio">
            <input name="gh_zakenens_alsConcept_32" type="checkbox" checked={alsConcept} onChange={(e) => setAlsConcept(e.target.checked)} />
            <span>{tr('Створити як чернетку (ще в роботі)', 'Aanmaken als concept (nog in bewerking)')}</span>
          </label>
          <div className="gh-actions">
            <button
              type="button"
              className="gh-btn gh-primary"
              disabled={actieBezig || nieuwTitel.trim().length < 3 || !basisTak || !kopTak || basisTak === kopTak}
              onClick={() => void maakSamenvoeging()}
            >
              {actieBezig ? <Loader2 size={14} className="gh-spin" /> : <GitPullRequest size={14} />}
              {tr('Створити запит на злиття', 'Samenvoegingsverzoek openen')}
            </button>
          </div>
        </div>
      </GhDialoog>
    </div>
  );
}

export default function ZakenEnSamenvoegingenPaneel({
  tab,
  repo,
  tr,
  beginNummer = null,
  onContextWijzig,
  onVraagAi,
  onGaNaarActies,
}: {
  tab: string;
  repo: string;
  tr: Tr;
  beginNummer?: number | null;
  onContextWijzig?: (ctx: ZakenContextMelding) => void;
  onVraagAi?: (vraag: string) => void;
  onGaNaarActies?: () => void;
}) {
  const isMaquette = useIsMaquette();
  if (tab === 'pulls') {
    return (
      <SamenvoegingenOnderdeel
        tab={tab}
        repo={repo}
        tr={tr}
        isMaquette={isMaquette}
        beginNummer={beginNummer}
        onContextWijzig={onContextWijzig}
        onVraagAi={onVraagAi}
        onGaNaarActies={onGaNaarActies}
      />
    );
  }
  return (
    <ZakenOnderdeel
      repo={repo}
      tr={tr}
      isMaquette={isMaquette}
      beginNummer={beginNummer}
      onContextWijzig={onContextWijzig}
      onVraagAi={onVraagAi}
    />
  );
}
