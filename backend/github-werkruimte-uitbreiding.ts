// Поглиблені серверні операції інтегрованого робочого простору GitHub (GITHUB-001):
//  • керування кількома збереженими обліковими записами, білим списком дозволених сховищ та 7-рівневою матрицею дозволів;
//  • живий зведений пульт Головного огляду з реальних джерел GitHub, спільного контексту ШІ та Календаря;
//  • учасники й дозволи сховищ, реальна позначка зірки, історія й безпечне перейменування файлів, стан гілок;
//  • етапи (milestones), виконавці й фільтри завдань;
//  • повне керування запитами на злиття (/samenvoegingen): редагування, закриття/відкриття, чернетка ↔ готово, рецензенти, рядкові коментарі, автозлиття;
//  • повноцінні дошки й таблиці GitHub Projects v2 (читання полів і елементів, зміна статусу/дати, додавання елементів);
//  • редагування й публікація випусків та підготовка контексту приміток до випуску з перевіркою контрольних сум.
// Verdiepte serverbewerkingen van de geïntegreerde GitHub-werkruimte met strikte ruimtescheiding en zonder geheime uitvoer.

import { alsGebruiker } from './ai-toestemmingen';
import { SERVICE_HOSTS } from './deployment-identiteit';
import { koppelingBewaren, koppelingLezen, koppelingenVanLade } from './github-koppeling-opslag';
import {
  ghAanroep,
  ghKoppeling,
  ghRepos,
  ghStatus,
  shapeCommit,
  shapeIssue,
  shapeRun,
  validRepo,
  wieUit,
  type GhResult,
  type GhWie,
} from './github-platform';
import { githubWeg } from './github-toegang';
import {
  bouwGithubDiepeLink,
  bouwGithubToestemmingenMatrix,
  haalVerwijzingenUitTekst,
  reinigOnvertrouwdeGithubTekst,
  veiligBestandPad,
  veiligTakNaam,
  type GithubAandachtItem,
  type GithubAccountProfiel,
  type GithubAgendaKoppelingRij,
  type GithubBestandGeschiedenisRij,
  type GithubDeelnemer,
  type GithubInlineReactie,
  type GithubMijlpaal,
  type GithubProjectV2Detail,
  type GithubProjectV2Item,
  type GithubProjectV2Veld,
  type GithubTakStatusSamenvatting,
  type GithubUitgave,
} from '../shared/github-werkruimte';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHA40_RE = /^[0-9a-f]{40}$/i;
const LOGIN_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const GQL_ID_RE = /^[A-Za-z0-9_=-]{4,140}$/;

const tekst = (v: unknown, max = 300): string =>
  typeof v === 'string' ? v.replace(/\u0000/g, '').trim().slice(0, max) : '';
const getal = (v: unknown): number => (Number.isFinite(Number(v)) ? Number(v) : 0);
const padSegmenten = (pad: string): string => pad.split('/').map(encodeURIComponent).join('/');

function profielUitRij(r: Record<string, unknown>): GithubAccountProfiel {
  const soortRuw = String(r.account_soort || 'User');
  const accountSoort = soortRuw === 'Organization' || soortRuw === 'Bot' ? soortRuw : 'User';
  const viaRuw = String(r.via || 'oauth');
  const via = viaRuw === 'app' || viaRuw === 'pat' ? viaRuw : 'oauth';
  return {
    id: String(r.id || ''),
    login: tekst(r.login, 80),
    naam: tekst(r.naam, 160),
    accountSoort,
    avatar: tekst(r.avatar_url, 500),
    via,
    scopes: Array.isArray(r.scopes) ? r.scopes.map((x) => tekst(x, 60)).filter(Boolean) : [],
    toegestaneRepos: Array.isArray(r.toegestane_repos) ? r.toegestane_repos.map((x) => validRepo(x)).filter(Boolean) : [],
    installatieId: getal(r.installatie_id),
    verlooptOp: r.verloopt_op ? new Date(String(r.verloopt_op)).getTime() : 0,
    actief: Boolean(r.actief),
    bijgewerktOp: r.bijgewerkt_op ? new Date(String(r.bijgewerkt_op)).toISOString() : new Date().toISOString(),
  };
}

/** Читає білий список дозволених сховищ поточного активного профілю простору (порожній масив = усі доступні за маркером). */
export async function leesToegestaneReposVoorRuimte(wie: GhWie): Promise<string[]> {
  const { userId, ruimte } = wieUit(wie);
  if (!userId) return [];
  try {
    return await alsGebruiker(userId, async (q) => {
      const r = await q(
        `SELECT toegestane_repos
           FROM app.github_account_profielen
          WHERE user_id = $1 AND ruimte = $2 AND actief = true
          ORDER BY bijgewerkt_op DESC
          LIMIT 1`,
        [userId, ruimte],
      );
      const ruw = r.rows[0]?.toegestane_repos;
      return Array.isArray(ruw) ? ruw.map((x: unknown) => validRepo(x)).filter(Boolean) : [];
    });
  } catch {
    return [];
  }
}

/** Перевіряє, чи дозволене сховище білим списком поточного простору. */
export async function isRepoToegestaanInRuimte(wie: GhWie, repo: string): Promise<boolean> {
  const lijst = await leesToegestaneReposVoorRuimte(wie);
  if (lijst.length === 0) return true;
  const doel = repo.toLowerCase();
  return lijst.some((r) => r.toLowerCase() === doel);
}

// ============================================================================
// 1. ОБЛІКОВІ ЗАПИСИ, ДОЗВОЛЕНІ СХОВИЩА ТА ЄДИНА МАТРИЦЯ ДОЗВОЛІВ (РОЗДІЛИ 3, 10)
// ============================================================================

export async function ghAccountProfielenOverzicht(
  wie: GhWie,
  opties: { isBeheerder?: boolean } = {},
): Promise<GhResult<any>> {
  const { userId, ruimte } = wieUit(wie);
  const [kopRes, weg, profielRijen, apparatenAantal] = await Promise.all([
    ghKoppeling(wie),
    githubWeg(userId, ruimte).catch(() => null),
    alsGebruiker(userId, async (q) => {
      try {
        const r = await q(
          `SELECT id, login, naam, account_soort, avatar_url, via, scopes, toegestane_repos, installatie_id, verloopt_op, actief, bijgewerkt_op
             FROM app.github_account_profielen
            WHERE user_id = $1 AND ruimte = $2
            ORDER BY actief DESC, bijgewerkt_op DESC
            LIMIT 20`,
          [userId, ruimte],
        );
        return r.rows as Array<Record<string, unknown>>;
      } catch {
        return [];
      }
    }),
    alsGebruiker(userId, async (q) => {
      try {
        const r = await q(
          `SELECT count(*)::int AS n FROM app.records WHERE tbl = 'mcp_devices' AND data->>'ownerUserId' = $1`,
          [userId],
        );
        return getal(r.rows[0]?.n);
      } catch {
        return 0;
      }
    }),
  ]);

  const kopData = kopRes.ok ? kopRes.data : { connected: false };
  const profielen = profielRijen.map(profielUitRij);
  const actiefProfiel = profielen.find((p) => p.actief) ?? null;
  const toegestaneRepos = actiefProfiel?.toegestaneRepos ?? [];
  const gekoppeld = Boolean(kopData?.connected);
  const via = (weg?.via || (kopData?.sleutel ? 'pat' : '')) as 'oauth' | 'app' | 'pat' | '';
  const scopes = Array.isArray(weg?.scopes) ? weg.scopes : [];
  const sleutelBijna =
    kopData?.sleutel?.staat === 'bijna' ||
    kopData?.sleutel?.staat === 'verlopen' ||
    (weg?.verlooptOp && weg.verlooptOp > 0 && weg.verlooptOp - Date.now() < 7 * 86_400_000);

  const toestemmingen = bouwGithubToestemmingenMatrix({
    gekoppeld,
    ruimte,
    via,
    scopes,
    toegestaneRepos,
    aiLezenActief: true,
    aiSchrijvenActief: true,
    browserActief: false,
    apparatenAantal,
    isBeheerder: Boolean(opties.isBeheerder),
    sleutelVerlooptBinnenkort: Boolean(sleutelBijna),
  });

  return {
    ok: true,
    data: {
      profielen,
      toegestaneRepos,
      toestemmingen,
      actieveLogin: tekst(kopData?.login, 80),
      actieveVia: via,
    },
    rate: kopRes.ok ? kopRes.rate : undefined,
  };
}

/** Зберігає поточне дійсне підключення простору у таблицю профілів облікових записів (без повернення жодного маркера). */
export async function ghAccountProfielBewaren(wie: GhWie): Promise<GhResult<{ profiel: GithubAccountProfiel }>> {
  const { userId, ruimte } = wieUit(wie);
  const me = await ghAanroep(wie, '/user');
  if (!me.ok) return me;
  const login = tekst(me.data?.login, 80);
  if (!LOGIN_RE.test(login)) return { ok: false, error: 'GITHUB_LOGIN_ONGELDIG', status: 400 };

  const weg = await githubWeg(userId, ruimte).catch(() => null);
  const via: 'oauth' | 'app' | 'pat' = weg?.via === 'oauth' || weg?.via === 'app' ? weg.via : 'pat';
  const bewaardeKoppeling = via === 'oauth' || via === 'app' ? await koppelingLezen(userId, via, ruimte) : null;
  const scopes = weg?.scopes ?? [];
  const soortRuw = String(me.data?.type || 'User');
  const accountSoort = soortRuw === 'Organization' || soortRuw === 'Bot' ? soortRuw : 'User';
  const verlooptIso = bewaardeKoppeling?.verlooptOp && bewaardeKoppeling.verlooptOp > 0 ? new Date(bewaardeKoppeling.verlooptOp).toISOString() : null;

  const profiel = await alsGebruiker(userId, async (q) => {
    await q(`UPDATE app.github_account_profielen SET actief = false WHERE user_id = $1 AND ruimte = $2`, [userId, ruimte]);
    const r = await q(
      `INSERT INTO app.github_account_profielen
         (user_id, ruimte, login, naam, account_soort, avatar_url, via, scopes, token_zegel, vernieuwing_zegel, installatie_id, verloopt_op, actief, bijgewerkt_op)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::text[], $9, $10, $11, $12, true, now())
       ON CONFLICT (user_id, ruimte, login, via)
       DO UPDATE SET
         naam = EXCLUDED.naam,
         account_soort = EXCLUDED.account_soort,
         avatar_url = EXCLUDED.avatar_url,
         scopes = EXCLUDED.scopes,
         token_zegel = CASE WHEN EXCLUDED.token_zegel <> '' THEN EXCLUDED.token_zegel ELSE app.github_account_profielen.token_zegel END,
         vernieuwing_zegel = CASE WHEN EXCLUDED.vernieuwing_zegel <> '' THEN EXCLUDED.vernieuwing_zegel ELSE app.github_account_profielen.vernieuwing_zegel END,
         installatie_id = EXCLUDED.installatie_id,
         verloopt_op = EXCLUDED.verloopt_op,
         actief = true,
         bijgewerkt_op = now()
       RETURNING id, login, naam, account_soort, avatar_url, via, scopes, toegestane_repos, installatie_id, verloopt_op, actief, bijgewerkt_op`,
      [
        userId,
        ruimte,
        login,
        tekst(me.data?.name, 160),
        accountSoort,
        tekst(me.data?.avatar_url, 500),
        via,
        scopes,
        bewaardeKoppeling?.tokenZegel || '',
        bewaardeKoppeling?.verversZegel || '',
        bewaardeKoppeling?.installatie || 0,
        verlooptIso,
      ],
    );
    return profielUitRij(r.rows[0] as Record<string, unknown>);
  });

  return { ok: true, data: { profiel }, rate: me.rate };
}

/** Перемикає активний обліковий запис GitHub у межах поточного простору користувача. */
export async function ghAccountProfielWisselen(wie: GhWie, profielIdRuw: unknown): Promise<GhResult<{ profiel: GithubAccountProfiel }>> {
  const { userId, ruimte } = wieUit(wie);
  const profielId = tekst(profielIdRuw, 60);
  if (!UUID_RE.test(profielId)) return { ok: false, error: 'GITHUB_PROFIEL_ONGELDIG', status: 400 };

  const rij = await alsGebruiker(userId, async (q) => {
    const r = await q(
      `SELECT * FROM app.github_account_profielen WHERE id = $1::uuid AND user_id = $2 AND ruimte = $3 LIMIT 1`,
      [profielId, userId, ruimte],
    );
    return (r.rows[0] as Record<string, unknown> | undefined) ?? null;
  });
  if (!rij) return { ok: false, error: 'GITHUB_PROFIEL_NIET_GEVONDEN', status: 404 };

  const via = String(rij.via || 'oauth');
  if ((via === 'oauth' || via === 'app') && rij.token_zegel) {
    await koppelingBewaren(
      userId,
      via,
      {
        login: tekst(rij.login, 80),
        scopes: Array.isArray(rij.scopes) ? (rij.scopes as string[]) : [],
        tokenZegel: String(rij.token_zegel),
        verversZegel: String(rij.vernieuwing_zegel || ''),
        installatie: getal(rij.installatie_id),
        verlooptOp: rij.verloopt_op ? new Date(String(rij.verloopt_op)).getTime() : 0,
      },
      ruimte,
    );
  }

  const bijgewerkt = await alsGebruiker(userId, async (q) => {
    await q(`UPDATE app.github_account_profielen SET actief = (id = $1::uuid), bijgewerkt_op = CASE WHEN id = $1::uuid THEN now() ELSE bijgewerkt_op END WHERE user_id = $2 AND ruimte = $3`, [
      profielId,
      userId,
      ruimte,
    ]);
    const r = await q(
      `SELECT id, login, naam, account_soort, avatar_url, via, scopes, toegestane_repos, installatie_id, verloopt_op, actief, bijgewerkt_op
         FROM app.github_account_profielen WHERE id = $1::uuid AND user_id = $2 AND ruimte = $3`,
      [profielId, userId, ruimte],
    );
    return profielUitRij(r.rows[0] as Record<string, unknown>);
  });

  return { ok: true, data: { profiel: bijgewerkt } };
}

export async function ghAccountProfielVerwijderen(wie: GhWie, profielIdRuw: unknown): Promise<GhResult<{ verwijderd: boolean }>> {
  const { userId, ruimte } = wieUit(wie);
  const profielId = tekst(profielIdRuw, 60);
  if (!UUID_RE.test(profielId)) return { ok: false, error: 'GITHUB_PROFIEL_ONGELDIG', status: 400 };
  const verwijderd = await alsGebruiker(userId, async (q) => {
    const r = await q(`DELETE FROM app.github_account_profielen WHERE id = $1::uuid AND user_id = $2 AND ruimte = $3`, [profielId, userId, ruimte]);
    return (r.rowCount || 0) > 0;
  });
  return { ok: true, data: { verwijderd } };
}

/** Зберігає білий список дозволених сховищ для поточного простору користувача. */
export async function ghToegestaneReposOpslaan(wie: GhWie, reposRuw: unknown): Promise<GhResult<{ toegestaneRepos: string[] }>> {
  const { userId, ruimte } = wieUit(wie);
  const ruweLijst = Array.isArray(reposRuw) ? reposRuw : [];
  const schoneRepos = [...new Set(ruweLijst.map((x) => validRepo(x)).filter(Boolean))].slice(0, 200);

  const heeftActief = await alsGebruiker(userId, async (q) => {
    const r = await q(
      `UPDATE app.github_account_profielen
          SET toegestane_repos = $3::text[], bijgewerkt_op = now()
        WHERE user_id = $1 AND ruimte = $2 AND actief = true
        RETURNING id`,
      [userId, ruimte, schoneRepos],
    );
    return (r.rowCount || 0) > 0;
  });

  if (!heeftActief) {
    const bewaar = await ghAccountProfielBewaren(wie);
    if (bewaar.ok) {
      await alsGebruiker(userId, async (q) => {
        await q(
          `UPDATE app.github_account_profielen
              SET toegestane_repos = $3::text[], bijgewerkt_op = now()
            WHERE id = $1::uuid AND user_id = $2`,
          [bewaar.data.profiel.id, userId, schoneRepos],
        );
      });
    }
  }

  return { ok: true, data: { toegestaneRepos: schoneRepos } };
}

// ============================================================================
// 2. ГОЛОВНИЙ ЖИВИЙ ПУЛЬТ ОГЛЯДУ РОБОЧОГО ПРОСТОРУ (РОЗДІЛ 4.1)
// ============================================================================

export async function ghWerkruimteVolledigOverzicht(wie: GhWie, gekozenRepoRuw?: unknown): Promise<GhResult<any>> {
  const { userId, ruimte } = wieUit(wie);
  const st = await ghStatus(wie);
  if (!st.ok) return st;
  if (!st.data?.connected) {
    return {
      ok: true,
      data: {
        connected: false,
        openPulls: [],
        openIssues: [],
        recentRuns: [],
        recentCommits: [],
        recentReleases: [],
        aandacht: [],
        aiActiviteit: [],
        agendaKoppelingen: [],
      },
    };
  }

  const login = tekst(st.data.login, 60);
  const host = SERVICE_HOSTS.github;
  const reposRes = await ghRepos(wie, { page: 1, sort: 'pushed' });
  const repos = reposRes.ok ? (reposRes.data.repos as any[]) : [];
  const archiefSet = new Set(
    repos.filter((r) => Boolean(r?.archived)).map((r) => String(r.fullName || '').toLowerCase()),
  );
  const actieveRepos = repos.filter((r) => !r?.archived);
  const focusRepo = validRepo(gekozenRepoRuw) || actieveRepos[0]?.fullName || repos[0]?.fullName || '';

  const [openPrZoek, openIssueZoek, runsRes, commitsRes, releasesRes, dbGegevens] = await Promise.all([
    LOGIN_RE.test(login)
      ? ghAanroep(wie, `/search/issues?q=${encodeURIComponent(`is:pr is:open archived:false involves:${login}`)}&sort=updated&per_page=8`)
      : Promise.resolve({ ok: false as const, error: 'SKIP', status: 400 }),
    LOGIN_RE.test(login)
      ? ghAanroep(wie, `/search/issues?q=${encodeURIComponent(`is:issue is:open archived:false involves:${login}`)}&sort=updated&per_page=8`)
      : Promise.resolve({ ok: false as const, error: 'SKIP', status: 400 }),
    focusRepo ? ghAanroep(wie, `/repos/${focusRepo}/actions/runs?per_page=10`) : Promise.resolve({ ok: false as const, error: 'SKIP', status: 400 }),
    focusRepo ? ghAanroep(wie, `/repos/${focusRepo}/commits?per_page=8`) : Promise.resolve({ ok: false as const, error: 'SKIP', status: 400 }),
    focusRepo ? ghAanroep(wie, `/repos/${focusRepo}/releases?per_page=5`) : Promise.resolve({ ok: false as const, error: 'SKIP', status: 400 }),
    alsGebruiker(userId, async (q) => {
      const [aiR, agR] = await Promise.all([
        q(
          `SELECT sleutel, titel, bron_agent, (extract(epoch FROM bijgewerkt_op) * 1000)::bigint AS bijgewerkt
             FROM app.ai_gedeelde_context
            WHERE user_id = $1 AND ruimte = $2 AND (bron_dienst = 'github' OR sleutel LIKE 'github-%')
            ORDER BY bijgewerkt_op DESC
            LIMIT 8`,
          [userId, ruimte],
        ).catch(() => ({ rows: [] as any[] })),
        q(
          `SELECT id, sleutel, bron_soort, full_name, nummer, titel, vervaldatum, tijdzone, agenda_id, event_id, event_bron, doel_url, bijgewerkt_op
             FROM app.github_agenda_koppelingen
            WHERE user_id = $1 AND ruimte = $2
            ORDER BY vervaldatum ASC
            LIMIT 10`,
          [userId, ruimte],
        ).catch(() => ({ rows: [] as any[] })),
      ]);
      return { aiRijen: aiR.rows, agendaRijen: agR.rows };
    }).catch(() => ({ aiRijen: [] as any[], agendaRijen: [] as any[] })),
  ]);

  const mapZoekItem = (i: any, isPull: boolean) => {
    const repoPad = tekst(i.repository_url, 240).replace(/^https:\/\/api\.github\.com\/repos\//, '');
    return {
      ...shapeIssue(i),
      isPull,
      repo: validRepo(repoPad) || focusRepo,
    };
  };

  const openPulls = (openPrZoek.ok ? ((openPrZoek.data?.items ?? []) as any[]).map((i) => mapZoekItem(i, true)) : [])
    .filter((i) => !archiefSet.has(String(i.repo || '').toLowerCase()));
  const openIssues = (openIssueZoek.ok ? ((openIssueZoek.data?.items ?? []) as any[]).map((i) => mapZoekItem(i, false)) : [])
    .filter((i) => !archiefSet.has(String(i.repo || '').toLowerCase()));
  const recentRuns = runsRes.ok ? ((runsRes.data?.workflow_runs ?? []) as any[]).map(shapeRun) : [];
  const recentCommits = commitsRes.ok
    ? ((commitsRes.data ?? []) as any[]).map((c) => {
        const sc = shapeCommit(c);
        return { ...sc, verwijzingen: haalVerwijzingenUitTekst(c?.commit?.message ?? sc.message) };
      })
    : [];
  const recentReleases: GithubUitgave[] = releasesRes.ok
    ? ((releasesRes.data ?? []) as any[]).slice(0, 5).map((r) => ({
        id: getal(r.id),
        tagName: tekst(r.tag_name, 100),
        name: tekst(r.name || r.tag_name, 160),
        body: tekst(r.body, 2000),
        draft: Boolean(r.draft),
        prerelease: Boolean(r.prerelease),
        author: tekst(r.author?.login, 60),
        createdAt: tekst(r.created_at, 40),
        publishedAt: tekst(r.published_at, 40),
        url: tekst(r.html_url, 240),
        assets: Array.isArray(r.assets)
          ? r.assets.slice(0, 10).map((a: any) => ({
              id: getal(a.id),
              name: tekst(a.name, 140),
              size: getal(a.size),
              downloadCount: getal(a.download_count),
              downloadUrl: tekst(a.browser_download_url, 300),
              updatedAt: tekst(a.updated_at, 40),
            }))
          : [],
      }))
    : [];

  const agendaKoppelingen: GithubAgendaKoppelingRij[] = dbGegevens.agendaRijen.map((r: any) => ({
    id: String(r.id),
    sleutel: tekst(r.sleutel, 200),
    bronSoort: (['issue', 'pull', 'milestone', 'release'].includes(String(r.bron_soort)) ? r.bron_soort : 'issue') as GithubAgendaKoppelingRij['bronSoort'],
    fullName: tekst(r.full_name, 140),
    nummer: getal(r.nummer),
    titel: tekst(r.titel, 300),
    vervaldatum: r.vervaldatum ? new Date(String(r.vervaldatum)).toISOString() : '',
    tijdzone: tekst(r.tijdzone || 'Europe/Brussels', 80),
    agendaId: tekst(r.agenda_id || 'primary', 240),
    eventId: tekst(r.event_id, 240),
    eventBron: (['google', 'caldav', 'ics', 'lokaal'].includes(String(r.event_bron)) ? r.event_bron : 'google') as GithubAgendaKoppelingRij['eventBron'],
    doelUrl: tekst(r.doel_url, 500),
    bijgewerktOp: r.bijgewerkt_op ? new Date(String(r.bijgewerkt_op)).toISOString() : '',
  }));

  const aandacht: GithubAandachtItem[] = [];
  for (const run of recentRuns.filter((r: any) => r.conclusion === 'failure').slice(0, 4)) {
    aandacht.push({
      id: `ci-${run.id}`,
      soort: 'ci_mislukt',
      prioriteit: 'hoog',
      repo: focusRepo,
      titelUk: `Невдалий запуск перевірки «${run.name}» (${run.branch})`,
      titelNl: `Mislukte controle «${run.name}» (${run.branch})`,
      detail: `${focusRepo} · ${run.sha}`,
      doelTab: 'actions',
      href: bouwGithubDiepeLink({ githubHost: host, afdeling: 'actions', repo: focusRepo }),
    });
  }
  for (const pr of openPulls.slice(0, 4)) {
    aandacht.push({
      id: `pr-${pr.repo}-${pr.number}`,
      soort: pr.author && pr.author !== login ? 'beoordeling_gevraagd' : 'samenvoeging_open',
      prioriteit: pr.author && pr.author !== login ? 'hoog' : 'normaal',
      repo: pr.repo,
      nummer: pr.number,
      titelUk:
        pr.author && pr.author !== login
          ? `Очікує вашого перегляду: #${pr.number} ${pr.title}`
          : `Відкритий запит на злиття: #${pr.number} ${pr.title}`,
      titelNl:
        pr.author && pr.author !== login
          ? `Wacht op uw beoordeling: #${pr.number} ${pr.title}`
          : `Open samenvoegingsverzoek: #${pr.number} ${pr.title}`,
      detail: `${pr.repo} · @${pr.author}`,
      doelTab: 'pulls',
      href: bouwGithubDiepeLink({ githubHost: host, afdeling: 'pulls', repo: pr.repo, nummer: pr.number }),
    });
  }
  const nuMs = Date.now();
  for (const ag of agendaKoppelingen) {
    const t = Date.parse(ag.vervaldatum);
    if (Number.isFinite(t) && t - nuMs <= 3 * 86_400_000 && t - nuMs >= -7 * 86_400_000) {
      aandacht.push({
        id: `ag-${ag.id}`,
        soort: 'vervaldatum_nabij',
        prioriteit: t < nuMs ? 'kritiek' : 'hoog',
        repo: ag.fullName,
        nummer: ag.nummer || undefined,
        titelUk: `${t < nuMs ? 'Прострочено строк' : 'Наближається строк'}: ${ag.titel}`,
        titelNl: `${t < nuMs ? 'Vervaldatum verstreken' : 'Vervaldatum nadert'}: ${ag.titel}`,
        detail: `${ag.fullName}${ag.nummer ? ` #${ag.nummer}` : ''}`,
        doelTab: ag.bronSoort === 'pull' ? 'pulls' : ag.bronSoort === 'release' ? 'releases' : 'issues',
        href: ag.doelUrl || bouwGithubDiepeLink({ githubHost: host, afdeling: ag.bronSoort === 'pull' ? 'pulls' : 'issues', repo: ag.fullName, nummer: ag.nummer || null }),
      });
    }
  }

  const wachtendeControles = recentRuns.filter((r: any) => r.status === 'in_progress' || r.status === 'queued' || r.status === 'waiting');
  const mislukteControles = recentRuns.filter((r: any) => r.conclusion === 'failure');

  return {
    ok: true,
    data: {
      connected: true,
      focusRepo,
      account: st.data,
      reposCount: repos.length,
      openPulls,
      openIssues,
      controlesSamenvatting: {
        totaal: recentRuns.length,
        mislukt: mislukteControles.length,
        wachtend: wachtendeControles.length,
        geslaagd: recentRuns.filter((r: any) => r.conclusion === 'success').length,
      },
      recentRuns,
      recentCommits,
      recentReleases,
      aandacht,
      aiActiviteit: dbGegevens.aiRijen.map((r: any) => ({
        sleutel: tekst(r.sleutel, 120),
        titel: tekst(r.titel, 200),
        agent: tekst(r.bron_agent || 'assistent', 60),
        bijgewerktOp: Number(r.bijgewerkt || 0),
      })),
      agendaKoppelingen,
    },
    rate: st.rate,
  };
}

// ============================================================================
// 3. СХОВИЩА: УЧАСНИКИ, ДОЗВОЛИ ТА РЕАЛЬНА ЗІРКА (РОЗДІЛ 4.2)
// ============================================================================

export async function ghRepoSamenwerking(wie: GhWie, repoRuw: unknown): Promise<GhResult<{ starred: boolean; deelnemers: GithubDeelnemer[]; permissions: Record<string, boolean> }>> {
  const repo = validRepo(repoRuw);
  if (!repo) return { ok: false, error: 'GITHUB_REPO_INVALID', status: 400 };
  if (!(await isRepoToegestaanInRuimte(wie, repo))) return { ok: false, error: 'GITHUB_REPO_NIET_IN_LIJST', status: 403 };

  const [infoRes, sterRes, collabRes] = await Promise.all([
    ghAanroep(wie, `/repos/${repo}`),
    ghAanroep(wie, `/user/starred/${repo}`),
    ghAanroep(wie, `/repos/${repo}/collaborators?per_page=30`),
  ]);

  if (!infoRes.ok) return infoRes;
  const p = infoRes.data?.permissions || {};
  const permissions = {
    admin: Boolean(p.admin),
    maintain: Boolean(p.maintain),
    push: Boolean(p.push),
    triage: Boolean(p.triage),
    pull: p.pull !== false,
  };

  const deelnemers: GithubDeelnemer[] = collabRes.ok && Array.isArray(collabRes.data)
    ? collabRes.data.slice(0, 30).map((d: any) => ({
        login: tekst(d.login, 60),
        avatar: tekst(d.avatar_url, 240),
        roleName: tekst(d.role_name || (d.permissions?.admin ? 'admin' : d.permissions?.push ? 'write' : 'read'), 40),
        permissions: {
          admin: Boolean(d.permissions?.admin),
          maintain: Boolean(d.permissions?.maintain),
          push: Boolean(d.permissions?.push),
          triage: Boolean(d.permissions?.triage),
          pull: d.permissions?.pull !== false,
        },
      }))
    : [];

  return {
    ok: true,
    data: {
      starred: sterRes.ok,
      deelnemers,
      permissions,
    },
    rate: infoRes.rate,
  };
}

// ============================================================================
// 4. ФАЙЛИ, КОД, ГІЛКИ ТА ФІКСАЦІЇ ЗМІН (РОЗДІЛИ 4.3, 4.4, 4.5)
// ============================================================================

export async function ghBestandGeschiedenis(
  wie: GhWie,
  repoRuw: unknown,
  invoer: Record<string, unknown>,
): Promise<GhResult<{ path: string; ref: string; commits: GithubBestandGeschiedenisRij[] }>> {
  const repo = validRepo(repoRuw);
  if (!repo) return { ok: false, error: 'GITHUB_REPO_INVALID', status: 400 };
  const pad = veiligBestandPad(invoer.path);
  if (!pad) return { ok: false, error: 'GITHUB_PAD_ONGELDIG', status: 400 };
  const ref = veiligTakNaam(invoer.ref) || '';
  const query = `/repos/${repo}/commits?path=${encodeURIComponent(pad)}&per_page=25${ref ? `&sha=${encodeURIComponent(ref)}` : ''}`;
  const res = await ghAanroep(wie, query);
  if (!res.ok) return res;
  const commits: GithubBestandGeschiedenisRij[] = ((res.data ?? []) as any[]).map((c) => {
    const bericht = tekst(c.commit?.message, 400);
    return {
      sha: tekst(c.sha, 40),
      shortSha: tekst(c.sha, 40).slice(0, 7),
      message: bericht.split('\n')[0] || '',
      author: tekst(c.commit?.author?.name || c.author?.login, 80),
      date: tekst(c.commit?.author?.date, 40),
      url: tekst(c.html_url, 240),
      verwijzingen: haalVerwijzingenUitTekst(bericht),
    };
  });
  return { ok: true, data: { path: pad, ref, commits }, rate: res.rate };
}

/**
 * Безпечне перейменування або переміщення файла в одній атомарній фіксації змін через Git Data API.
 * Якщо цільова гілка захищена і не обрано нову робочу гілку, операція чесно відхиляється з GITHUB_BESCHERMDE_TAK_VERBODEN,
 * пропонуючи створити робочу гілку й запит на злиття.
 */
export async function ghBestandHernoemen(
  wie: GhWie,
  repoRuw: unknown,
  invoer: Record<string, unknown>,
): Promise<GhResult<{ oudPad: string; nieuwPad: string; tak: string; commitSha: string; pullRequest?: { number: number; url: string } }>> {
  const repo = validRepo(repoRuw);
  if (!repo) return { ok: false, error: 'GITHUB_REPO_INVALID', status: 400 };
  if (!(await isRepoToegestaanInRuimte(wie, repo))) return { ok: false, error: 'GITHUB_REPO_NIET_IN_LIJST', status: 403 };

  const oudPad = veiligBestandPad(invoer.oldPath);
  const nieuwPad = veiligBestandPad(invoer.newPath);
  if (!oudPad || !nieuwPad || oudPad === nieuwPad) return { ok: false, error: 'GITHUB_PAD_ONGELDIG', status: 400 };
  if (/^\.github\/(workflows|actions)(\/|$)/i.test(oudPad) || /^\.github\/(workflows|actions)(\/|$)/i.test(nieuwPad)) {
    return { ok: false, error: 'GITHUB_WERKSTROOM_PAD_BESCHERMD', status: 403 };
  }

  const basisTak = veiligTakNaam(invoer.branch);
  if (!basisTak) return { ok: false, error: 'GITHUB_TAK_ONGELDIG', status: 400 };
  const nieuweTak = invoer.newBranch ? veiligTakNaam(invoer.newBranch) : '';
  if (invoer.newBranch && !nieuweTak) return { ok: false, error: 'GITHUB_NIEUWE_TAK_ONGELDIG', status: 400 };

  const takInfo = await ghAanroep(wie, `/repos/${repo}/branches/${padSegmenten(basisTak)}`);
  if (!takInfo.ok) return takInfo;
  if (takInfo.data?.protected && !nieuweTak) {
    return { ok: false, error: 'GITHUB_BESCHERMDE_TAK_VERBODEN', status: 409 };
  }

  const baseSha = tekst(takInfo.data?.commit?.sha, 40);
  const baseTreeSha = tekst(takInfo.data?.commit?.commit?.tree?.sha, 40);
  if (!SHA40_RE.test(baseSha)) return { ok: false, error: 'GITHUB_COMMIT_SHA_ONTBREEKT', status: 502 };

  let treeRoot = baseTreeSha;
  if (!SHA40_RE.test(treeRoot)) {
    const commitRes = await ghAanroep(wie, `/repos/${repo}/git/commits/${baseSha}`);
    if (!commitRes.ok) return commitRes;
    treeRoot = tekst(commitRes.data?.tree?.sha, 40);
  }

  const oudBestand = await ghAanroep(wie, `/repos/${repo}/contents/${padSegmenten(oudPad)}?ref=${encodeURIComponent(basisTak)}`);
  if (!oudBestand.ok) return oudBestand;
  const blobSha = tekst(oudBestand.data?.sha, 40);
  if (!SHA40_RE.test(blobSha)) return { ok: false, error: 'GITHUB_BESTAND_SHA_ONTBREEKT', status: 400 };

  const doelBestaat = await ghAanroep(wie, `/repos/${repo}/contents/${padSegmenten(nieuwPad)}?ref=${encodeURIComponent(basisTak)}`);
  if (doelBestaat.ok) return { ok: false, error: 'GITHUB_DOELPAD_BESTAAT_AL', status: 409 };

  const nieuweTree = await ghAanroep(wie, `/repos/${repo}/git/trees`, {
    method: 'POST',
    body: {
      base_tree: treeRoot,
      tree: [
        { path: oudPad, mode: '100644', type: 'blob', sha: null },
        { path: nieuwPad, mode: '100644', type: 'blob', sha: blobSha },
      ],
    },
  });
  if (!nieuweTree.ok) return nieuweTree;

  const bericht = tekst(invoer.message, 240) || `Перейменування ${oudPad} → ${nieuwPad}`;
  const nieuweCommit = await ghAanroep(wie, `/repos/${repo}/git/commits`, {
    method: 'POST',
    body: {
      message: bericht,
      tree: tekst(nieuweTree.data?.sha, 40),
      parents: [baseSha],
    },
  });
  if (!nieuweCommit.ok) return nieuweCommit;
  const commitSha = tekst(nieuweCommit.data?.sha, 40);

  const doelTak = nieuweTak || basisTak;
  if (nieuweTak) {
    const refMaken = await ghAanroep(wie, `/repos/${repo}/git/refs`, {
      method: 'POST',
      body: { ref: `refs/heads/${nieuweTak}`, sha: commitSha },
    });
    if (!refMaken.ok) return refMaken.error === 'GITHUB_ERROR_422' ? { ok: false, error: 'GITHUB_TAK_BESTAAT_AL', status: 409 } : refMaken;
  } else {
    const refUpd = await ghAanroep(wie, `/repos/${repo}/git/refs/heads/${padSegmenten(basisTak)}`, {
      method: 'PATCH',
      body: { sha: commitSha },
    });
    if (!refUpd.ok) return refUpd;
  }

  let pullRequest: { number: number; url: string } | undefined;
  if (nieuweTak && invoer.openPr !== false) {
    const prRes = await ghAanroep(wie, `/repos/${repo}/pulls`, {
      method: 'POST',
      body: {
        title: tekst(invoer.prTitle, 200) || bericht,
        head: nieuweTak,
        base: basisTak,
        body: tekst(invoer.prBody, 4000),
      },
    });
    if (prRes.ok) {
      pullRequest = { number: getal(prRes.data?.number), url: tekst(prRes.data?.html_url, 240) };
    }
  }

  return {
    ok: true,
    data: { oudPad, nieuwPad, tak: doelTak, commitSha, ...(pullRequest ? { pullRequest } : {}) },
    rate: nieuweCommit.rate,
  };
}

export async function ghTakStatus(
  wie: GhWie,
  repoRuw: unknown,
  invoer: Record<string, unknown>,
): Promise<GhResult<GithubTakStatusSamenvatting>> {
  const repo = validRepo(repoRuw);
  if (!repo) return { ok: false, error: 'GITHUB_REPO_INVALID', status: 400 };
  const tak = veiligTakNaam(invoer.branch);
  if (!tak) return { ok: false, error: 'GITHUB_TAK_ONGELDIG', status: 400 };

  const repoRes = await ghAanroep(wie, `/repos/${repo}`);
  if (!repoRes.ok) return repoRes;
  const standaard = veiligTakNaam(invoer.base) || tekst(repoRes.data?.default_branch, 100) || 'main';
  const eigenaar = repo.split('/')[0];

  const [takRes, cmpRes, prRes] = await Promise.all([
    ghAanroep(wie, `/repos/${repo}/branches/${padSegmenten(tak)}`),
    tak !== standaard
      ? ghAanroep(wie, `/repos/${repo}/compare/${padSegmenten(standaard)}...${padSegmenten(tak)}`)
      : Promise.resolve({ ok: true as const, data: { ahead_by: 0, behind_by: 0, status: 'identical' } }),
    ghAanroep(wie, `/repos/${repo}/pulls?state=open&head=${encodeURIComponent(`${eigenaar}:${tak}`)}&per_page=5`),
  ]);

  if (!takRes.ok) return takRes;
  const c = takRes.data?.commit;
  return {
    ok: true,
    data: {
      branch: tak,
      baseBranch: standaard,
      protected: Boolean(takRes.data?.protected),
      aheadBy: cmpRes.ok ? getal(cmpRes.data?.ahead_by) : 0,
      behindBy: cmpRes.ok ? getal(cmpRes.data?.behind_by) : 0,
      status: cmpRes.ok ? tekst(cmpRes.data?.status, 40) : 'unknown',
      laatsteCommit: c
        ? {
            sha: tekst(c.sha, 40),
            shortSha: tekst(c.sha, 40).slice(0, 7),
            message: tekst(c.commit?.message, 240).split('\n')[0] || '',
            author: tekst(c.commit?.author?.name || c.author?.login, 80),
            date: tekst(c.commit?.author?.date, 40),
          }
        : null,
      openSamenvoegingen:
        prRes.ok && Array.isArray(prRes.data)
          ? prRes.data.map((p: any) => ({
              number: getal(p.number),
              title: tekst(p.title, 200),
              draft: Boolean(p.draft),
              baseRef: tekst(p.base?.ref, 80),
              url: tekst(p.html_url, 240),
            }))
          : [],
    },
    rate: takRes.rate,
  };
}

// ============================================================================
// 5. ЗАВДАННЯ ТА ЕТАПИ (РОЗДІЛ 4.6)
// ============================================================================

const shapeMijlpaal = (m: any): GithubMijlpaal => ({
  number: getal(m.number),
  title: tekst(m.title, 200),
  description: tekst(m.description, 1000),
  state: m.state === 'closed' ? 'closed' : 'open',
  dueOn: tekst(m.due_on, 40),
  openIssues: getal(m.open_issues),
  closedIssues: getal(m.closed_issues),
  url: tekst(m.html_url, 240),
});

export async function ghMijlpalenLijst(wie: GhWie, repoRuw: unknown, stateRuw?: unknown): Promise<GhResult<{ milestones: GithubMijlpaal[] }>> {
  const repo = validRepo(repoRuw);
  if (!repo) return { ok: false, error: 'GITHUB_REPO_INVALID', status: 400 };
  const state = ['open', 'closed', 'all'].includes(String(stateRuw)) ? String(stateRuw) : 'open';
  const res = await ghAanroep(wie, `/repos/${repo}/milestones?state=${state}&sort=due_on&direction=asc&per_page=40`);
  if (!res.ok) return res;
  return {
    ok: true,
    data: { milestones: ((res.data ?? []) as any[]).map(shapeMijlpaal) },
    rate: res.rate,
  };
}

export async function ghMijlpaalOpslaan(wie: GhWie, repoRuw: unknown, invoer: Record<string, unknown>): Promise<GhResult<{ milestone: GithubMijlpaal }>> {
  const repo = validRepo(repoRuw);
  if (!repo) return { ok: false, error: 'GITHUB_REPO_INVALID', status: 400 };
  if (!(await isRepoToegestaanInRuimte(wie, repo))) return { ok: false, error: 'GITHUB_REPO_NIET_IN_LIJST', status: 403 };
  const nr = Math.floor(Number(invoer.number) || 0);
  const title = tekst(invoer.title, 200);
  if (!nr && !title) return { ok: false, error: 'GITHUB_TITEL_VERPLICHT', status: 400 };

  const payload: Record<string, unknown> = {};
  if (title) payload.title = title;
  if (typeof invoer.description === 'string') payload.description = tekst(invoer.description, 1000);
  if (invoer.state === 'open' || invoer.state === 'closed') payload.state = invoer.state;
  if (invoer.dueOn !== undefined) {
    const d = tekst(invoer.dueOn, 40);
    payload.due_on = d ? new Date(d).toISOString() : null;
  }

  const res = nr > 0
    ? await ghAanroep(wie, `/repos/${repo}/milestones/${nr}`, { method: 'PATCH', body: payload })
    : await ghAanroep(wie, `/repos/${repo}/milestones`, { method: 'POST', body: payload });
  if (!res.ok) return res;
  return { ok: true, data: { milestone: shapeMijlpaal(res.data) }, rate: res.rate };
}

export async function ghZakenGefilterd(wie: GhWie, repoRuw: unknown, invoer: Record<string, unknown>): Promise<GhResult<{ items: any[] }>> {
  const repo = validRepo(repoRuw);
  if (!repo) return { ok: false, error: 'GITHUB_REPO_INVALID', status: 400 };
  const state = ['open', 'closed', 'all'].includes(String(invoer.state)) ? String(invoer.state) : 'open';
  const sort = ['created', 'updated', 'comments'].includes(String(invoer.sort)) ? String(invoer.sort) : 'updated';
  const params = new URLSearchParams({ state, sort, direction: 'desc', per_page: '40' });
  const label = tekst(invoer.label, 80);
  const assignee = tekst(invoer.assignee, 60);
  const milestone = tekst(invoer.milestone, 20);
  if (label) params.set('labels', label);
  if (assignee) params.set('assignee', assignee);
  if (milestone && (/^\d+$/.test(milestone) || milestone === '*' || milestone === 'none')) params.set('milestone', milestone);

  const res = await ghAanroep(wie, `/repos/${repo}/issues?${params.toString()}`);
  if (!res.ok) return res;
  const items = ((res.data ?? []) as any[])
    .filter((i) => !i.pull_request)
    .map((i) => ({
      ...shapeIssue(i),
      isPull: false,
      milestone: i.milestone ? shapeMijlpaal(i.milestone) : null,
      verwijzingen: haalVerwijzingenUitTekst(i.body),
    }));
  return { ok: true, data: { items }, rate: res.rate };
}

export async function ghZaakMakenUitgebreid(wie: GhWie, repoRuw: unknown, invoer: Record<string, unknown>): Promise<GhResult<any>> {
  const repo = validRepo(repoRuw);
  if (!repo) return { ok: false, error: 'GITHUB_REPO_INVALID', status: 400 };
  if (!(await isRepoToegestaanInRuimte(wie, repo))) return { ok: false, error: 'GITHUB_REPO_NIET_IN_LIJST', status: 403 };
  const title = tekst(invoer.title, 240);
  if (!title) return { ok: false, error: 'GITHUB_ISSUE_INVALID', status: 400 };
  const payload: Record<string, unknown> = {
    title,
    body: tekst(invoer.body, 16_000),
  };
  if (Array.isArray(invoer.labels)) {
    payload.labels = invoer.labels.map((l) => tekst(l, 60)).filter(Boolean).slice(0, 20);
  }
  if (Array.isArray(invoer.assignees)) {
    payload.assignees = invoer.assignees.map((a) => tekst(a, 60)).filter((a) => LOGIN_RE.test(a)).slice(0, 10);
  }
  if (Number.isInteger(Number(invoer.milestone)) && Number(invoer.milestone) > 0) {
    payload.milestone = Number(invoer.milestone);
  }
  const res = await ghAanroep(wie, `/repos/${repo}/issues`, { method: 'POST', body: payload });
  if (!res.ok) return res;
  return {
    ok: true,
    data: {
      number: getal(res.data?.number),
      title: tekst(res.data?.title, 240),
      url: tekst(res.data?.html_url, 240),
    },
    rate: res.rate,
  };
}

// ============================================================================
// 6. ЗАПИТИ НА ЗЛИТТЯ / SAMENVOEGINGEN (РОЗДІЛ 4.7)
// ============================================================================

/** Редагування заголовка, опису, цільової гілки, закриття/відкриття та міток/виконавців запиту на злиття. */
export async function ghSamenvoegingBijwerken(
  wie: GhWie,
  repoRuw: unknown,
  nummerRuw: unknown,
  invoer: Record<string, unknown>,
): Promise<GhResult<any>> {
  const repo = validRepo(repoRuw);
  const nr = Math.floor(Number(nummerRuw) || 0);
  if (!repo || nr <= 0) return { ok: false, error: 'GITHUB_PR_ONGELDIG', status: 400 };
  if (!(await isRepoToegestaanInRuimte(wie, repo))) return { ok: false, error: 'GITHUB_REPO_NIET_IN_LIJST', status: 403 };

  const prPatch: Record<string, unknown> = {};
  if (typeof invoer.title === 'string' && invoer.title.trim()) prPatch.title = tekst(invoer.title, 240);
  if (typeof invoer.body === 'string') prPatch.body = tekst(invoer.body, 30_000);
  if (invoer.state === 'open' || invoer.state === 'closed') prPatch.state = invoer.state;
  if (typeof invoer.base === 'string' && veiligTakNaam(invoer.base)) prPatch.base = veiligTakNaam(invoer.base);

  let laatsteRes: GhResult<any> | null = null;
  if (Object.keys(prPatch).length > 0) {
    laatsteRes = await ghAanroep(wie, `/repos/${repo}/pulls/${nr}`, { method: 'PATCH', body: prPatch });
    if (!laatsteRes.ok) return laatsteRes;
  }

  const issuePatch: Record<string, unknown> = {};
  if (Array.isArray(invoer.labels)) {
    issuePatch.labels = invoer.labels.map((l) => tekst(l, 60)).filter(Boolean).slice(0, 20);
  }
  if (Array.isArray(invoer.assignees)) {
    issuePatch.assignees = invoer.assignees.map((a) => tekst(a, 60)).filter((a) => LOGIN_RE.test(a)).slice(0, 10);
  }
  if (invoer.milestone !== undefined) {
    issuePatch.milestone = invoer.milestone === null || invoer.milestone === '' ? null : Math.floor(Number(invoer.milestone)) || null;
  }
  if (Object.keys(issuePatch).length > 0) {
    const ir = await ghAanroep(wie, `/repos/${repo}/issues/${nr}`, { method: 'PATCH', body: issuePatch });
    if (!ir.ok) return ir;
    if (!laatsteRes) laatsteRes = ir;
  }

  if (!laatsteRes) return { ok: false, error: 'GITHUB_LEGE_WIJZIGING', status: 400 };
  return {
    ok: true,
    data: {
      number: nr,
      state: tekst(laatsteRes.data?.state, 20),
      title: tekst(laatsteRes.data?.title, 240),
      url: tekst(laatsteRes.data?.html_url, 240),
    },
    rate: laatsteRes.rate,
  };
}

/** Переведення запиту на злиття між станами «Чернетка» (Draft) та «Готово до перегляду» (Ready for review) через GraphQL API. */
export async function ghSamenvoegingDraftWisselen(
  wie: GhWie,
  repoRuw: unknown,
  nummerRuw: unknown,
  naarDraft: boolean,
): Promise<GhResult<{ number: number; draft: boolean }>> {
  const repo = validRepo(repoRuw);
  const nr = Math.floor(Number(nummerRuw) || 0);
  if (!repo || nr <= 0) return { ok: false, error: 'GITHUB_PR_ONGELDIG', status: 400 };
  if (!(await isRepoToegestaanInRuimte(wie, repo))) return { ok: false, error: 'GITHUB_REPO_NIET_IN_LIJST', status: 403 };

  const [owner, name] = repo.split('/');
  const idQuery = await ghAanroep(wie, '', {
    graphql: `query($owner: String!, $name: String!, $nr: Int!) {
      repository(owner: $owner, name: $name) {
        pullRequest(number: $nr) { id isDraft }
      }
    }`,
    variables: { owner, name, nr },
  });
  if (!idQuery.ok) return idQuery;
  const prId = tekst(idQuery.data?.data?.repository?.pullRequest?.id, 120);
  if (!GQL_ID_RE.test(prId)) return { ok: false, error: 'GITHUB_PR_NIET_GEVONDEN', status: 404 };

  const mutatie = naarDraft
    ? `mutation($prId: ID!) { convertPullRequestToDraft(input: { pullRequestId: $prId }) { pullRequest { number isDraft } } }`
    : `mutation($prId: ID!) { markPullRequestReadyForReview(input: { pullRequestId: $prId }) { pullRequest { number isDraft } } }`;

  const mutRes = await ghAanroep(wie, '', { graphql: mutatie, variables: { prId } });
  if (!mutRes.ok) return mutRes;
  const prNode = naarDraft
    ? mutRes.data?.data?.convertPullRequestToDraft?.pullRequest
    : mutRes.data?.data?.markPullRequestReadyForReview?.pullRequest;
  return {
    ok: true,
    data: { number: nr, draft: Boolean(prNode?.isDraft ?? naarDraft) },
    rate: mutRes.rate,
  };
}

/** Запит або зняття рецензентів запиту на злиття. */
export async function ghSamenvoegingBeoordelaars(
  wie: GhWie,
  repoRuw: unknown,
  nummerRuw: unknown,
  invoer: Record<string, unknown>,
): Promise<GhResult<{ requestedReviewers: string[] }>> {
  const repo = validRepo(repoRuw);
  const nr = Math.floor(Number(nummerRuw) || 0);
  if (!repo || nr <= 0) return { ok: false, error: 'GITHUB_PR_ONGELDIG', status: 400 };
  if (!(await isRepoToegestaanInRuimte(wie, repo))) return { ok: false, error: 'GITHUB_REPO_NIET_IN_LIJST', status: 403 };

  const reviewers = (Array.isArray(invoer.reviewers) ? invoer.reviewers : [])
    .map((r) => tekst(r, 60))
    .filter((r) => LOGIN_RE.test(r))
    .slice(0, 15);
  if (!reviewers.length) return { ok: false, error: 'GITHUB_BEOORDELAARS_LEEG', status: 400 };

  const verwijderen = invoer.actie === 'verwijderen';
  const res = await ghAanroep(wie, `/repos/${repo}/pulls/${nr}/requested_reviewers`, {
    method: verwijderen ? 'DELETE' : 'POST',
    body: { reviewers },
  });
  if (!res.ok) return res;
  const huidige = Array.isArray(res.data?.requested_reviewers)
    ? res.data.requested_reviewers.map((u: any) => tekst(u.login, 60)).filter(Boolean)
    : [];
  return { ok: true, data: { requestedReviewers: huidige }, rate: res.rate };
}

/** Читання та додавання рядкових коментарів до коду в запиті на злиття. */
export async function ghSamenvoegingInlineReacties(
  wie: GhWie,
  repoRuw: unknown,
  nummerRuw: unknown,
): Promise<GhResult<{ comments: GithubInlineReactie[] }>> {
  const repo = validRepo(repoRuw);
  const nr = Math.floor(Number(nummerRuw) || 0);
  if (!repo || nr <= 0) return { ok: false, error: 'GITHUB_PR_ONGELDIG', status: 400 };
  const res = await ghAanroep(wie, `/repos/${repo}/pulls/${nr}/comments?per_page=80`);
  if (!res.ok) return res;
  const comments: GithubInlineReactie[] = ((res.data ?? []) as any[]).map((c) => ({
    id: getal(c.id),
    path: tekst(c.path, 400),
    line: Number.isFinite(Number(c.line ?? c.original_line)) ? Number(c.line ?? c.original_line) : null,
    author: tekst(c.user?.login, 60),
    avatar: tekst(c.user?.avatar_url, 240),
    body: tekst(c.body, 8000),
    createdAt: tekst(c.created_at, 40),
    updatedAt: tekst(c.updated_at, 40),
    url: tekst(c.html_url, 240),
  }));
  return { ok: true, data: { comments }, rate: res.rate };
}

export async function ghSamenvoegingInlineReactieMaken(
  wie: GhWie,
  repoRuw: unknown,
  nummerRuw: unknown,
  invoer: Record<string, unknown>,
): Promise<GhResult<{ comment: GithubInlineReactie }>> {
  const repo = validRepo(repoRuw);
  const nr = Math.floor(Number(nummerRuw) || 0);
  if (!repo || nr <= 0) return { ok: false, error: 'GITHUB_PR_ONGELDIG', status: 400 };
  if (!(await isRepoToegestaanInRuimte(wie, repo))) return { ok: false, error: 'GITHUB_REPO_NIET_IN_LIJST', status: 403 };

  const pad = veiligBestandPad(invoer.path);
  const body = tekst(invoer.body, 8000);
  const line = Math.floor(Number(invoer.line) || 0);
  const commitId = tekst(invoer.commitId, 40);
  if (!pad || !body || line <= 0 || !SHA40_RE.test(commitId)) {
    return { ok: false, error: 'GITHUB_INLINE_REACTIE_ONGELDIG', status: 400 };
  }

  const res = await ghAanroep(wie, `/repos/${repo}/pulls/${nr}/comments`, {
    method: 'POST',
    body: {
      body,
      commit_id: commitId,
      path: pad,
      line,
      side: invoer.side === 'LEFT' ? 'LEFT' : 'RIGHT',
    },
  });
  if (!res.ok) return res;
  return {
    ok: true,
    data: {
      comment: {
        id: getal(res.data?.id),
        path: tekst(res.data?.path, 400),
        line: Number.isFinite(Number(res.data?.line)) ? Number(res.data.line) : line,
        author: tekst(res.data?.user?.login, 60),
        avatar: tekst(res.data?.user?.avatar_url, 240),
        body: tekst(res.data?.body, 8000),
        createdAt: tekst(res.data?.created_at, 40),
        updatedAt: tekst(res.data?.updated_at, 40),
        url: tekst(res.data?.html_url, 240),
      },
    },
    rate: res.rate,
  };
}

/**
 * Увімкнення або вимкнення офіційного автоматичного злиття GitHub після проходження обов'язкових перевірок.
 * Вимагає явного підтвердження користувача (`bevestigd: true`). Якщо у налаштуваннях сховища вимкнено `allow_auto_merge`,
 * чесно повертає `GITHUB_AUTOMERGE_NIET_INGESCHAKELD`.
 */
export async function ghSamenvoegingAutoMerge(
  wie: GhWie,
  repoRuw: unknown,
  nummerRuw: unknown,
  invoer: Record<string, unknown>,
): Promise<GhResult<{ ingeschakeld: boolean }>> {
  const repo = validRepo(repoRuw);
  const nr = Math.floor(Number(nummerRuw) || 0);
  if (!repo || nr <= 0) return { ok: false, error: 'GITHUB_PR_ONGELDIG', status: 400 };
  if (invoer.bevestigd !== true) return { ok: false, error: 'GITHUB_BEVESTIGING_VEREIST', status: 400 };
  if (!(await isRepoToegestaanInRuimte(wie, repo))) return { ok: false, error: 'GITHUB_REPO_NIET_IN_LIJST', status: 403 };

  const [owner, name] = repo.split('/');
  const qRes = await ghAanroep(wie, '', {
    graphql: `query($owner: String!, $name: String!, $nr: Int!) {
      repository(owner: $owner, name: $name) {
        autoMergeAllowed
        pullRequest(number: $nr) { id }
      }
    }`,
    variables: { owner, name, nr },
  });
  if (!qRes.ok) return qRes;
  const repoNode = qRes.data?.data?.repository;
  const prId = tekst(repoNode?.pullRequest?.id, 120);
  if (!GQL_ID_RE.test(prId)) return { ok: false, error: 'GITHUB_PR_NIET_GEVONDEN', status: 404 };

  const aanzetten = invoer.actief !== false;
  if (aanzetten && repoNode?.autoMergeAllowed === false) {
    return { ok: false, error: 'GITHUB_AUTOMERGE_NIET_INGESCHAKELD', status: 409 };
  }

  const methodeRuw = String(invoer.mergeMethod || 'SQUASH').toUpperCase();
  const mergeMethod = methodeRuw === 'MERGE' || methodeRuw === 'REBASE' ? methodeRuw : 'SQUASH';

  const mutRes = aanzetten
    ? await ghAanroep(wie, '', {
        graphql: `mutation($prId: ID!, $methode: PullRequestMergeMethod!) {
          enablePullRequestAutoMerge(input: { pullRequestId: $prId, mergeMethod: $methode }) {
            pullRequest { number }
          }
        }`,
        variables: { prId, methode: mergeMethod },
      })
    : await ghAanroep(wie, '', {
        graphql: `mutation($prId: ID!) {
          disablePullRequestAutoMerge(input: { pullRequestId: $prId }) {
            pullRequest { number }
          }
        }`,
        variables: { prId },
      });

  if (!mutRes.ok) return mutRes;
  return { ok: true, data: { ingeschakeld: aanzetten }, rate: mutRes.rate };
}

// ============================================================================
// 7. ДОШКИ ТА ТАБЛИЦІ GITHUB PROJECTS V2 (РОЗДІЛ 4.8)
// ============================================================================

export async function ghProjectV2Detail(wie: GhWie, projectIdRuw: unknown): Promise<GhResult<{ project: GithubProjectV2Detail }>> {
  const projectId = tekst(projectIdRuw, 120);
  if (!GQL_ID_RE.test(projectId)) return { ok: false, error: 'GITHUB_PROJECT_ID_ONGELDIG', status: 400 };

  const res = await ghAanroep(wie, '', {
    graphql: `query($id: ID!) {
      node(id: $id) {
        ... on ProjectV2 {
          id
          number
          title
          shortDescription
          closed
          url
          updatedAt
          fields(first: 30) {
            nodes {
              ... on ProjectV2Field { id name dataType }
              ... on ProjectV2SingleSelectField { id name dataType options { id name } }
              ... on ProjectV2IterationField { id name dataType configuration { iterations { id title } } }
            }
          }
          items(first: 60) {
            nodes {
              id
              type
              fieldValues(first: 15) {
                nodes {
                  ... on ProjectV2ItemFieldSingleSelectValue { name optionId field { ... on ProjectV2FieldCommon { id name } } }
                  ... on ProjectV2ItemFieldTextValue { text field { ... on ProjectV2FieldCommon { id name } } }
                  ... on ProjectV2ItemFieldNumberValue { number field { ... on ProjectV2FieldCommon { id name } } }
                  ... on ProjectV2ItemFieldDateValue { date field { ... on ProjectV2FieldCommon { id name } } }
                  ... on ProjectV2ItemFieldIterationValue { title field { ... on ProjectV2FieldCommon { id name } } }
                }
              }
              content {
                ... on Issue {
                  id number title state url
                  repository { nameWithOwner }
                  assignees(first: 5) { nodes { login } }
                  labels(first: 6) { nodes { name } }
                }
                ... on PullRequest {
                  id number title state url
                  repository { nameWithOwner }
                  assignees(first: 5) { nodes { login } }
                  labels(first: 6) { nodes { name } }
                }
                ... on DraftIssue {
                  id title
                  assignees(first: 5) { nodes { login } }
                }
              }
            }
          }
        }
      }
    }`,
    variables: { id: projectId },
  });

  if (!res.ok) {
    return res.error === 'GITHUB_GRAPHQL_ERROR' ? { ok: false, error: 'GITHUB_PROJECTS_SCOPE', status: 403 } : res;
  }
  const p = res.data?.data?.node;
  if (!p?.id) return { ok: false, error: 'GITHUB_PROJECT_NIET_GEVONDEN', status: 404 };

  const velden: GithubProjectV2Veld[] = ((p.fields?.nodes ?? []) as any[])
    .filter((f) => f && f.id && f.name)
    .map((f) => ({
      id: tekst(f.id, 120),
      name: tekst(f.name, 100),
      dataType: tekst(f.dataType || 'TEXT', 40),
      options: Array.isArray(f.options)
        ? f.options.map((o: any) => ({ id: tekst(o.id, 120), name: tekst(o.name, 100) }))
        : Array.isArray(f.configuration?.iterations)
          ? f.configuration.iterations.map((it: any) => ({ id: tekst(it.id, 120), name: tekst(it.title, 100) }))
          : [],
    }));

  const statusVeld = velden.find((v) => v.name.toLowerCase() === 'status' && v.dataType === 'SINGLE_SELECT') ?? velden.find((v) => v.dataType === 'SINGLE_SELECT');

  const items: GithubProjectV2Item[] = ((p.items?.nodes ?? []) as any[])
    .filter((n) => n && n.id)
    .map((item) => {
      const veldWaarden: Record<string, string> = {};
      let status = '';
      let statusOptionId = '';
      let prioriteit = '';
      let vervaldatum = '';
      let iteratie = '';

      for (const fv of (item.fieldValues?.nodes ?? []) as any[]) {
        const vNaam = tekst(fv?.field?.name, 100);
        if (!vNaam) continue;
        const vId = tekst(fv?.field?.id, 120);
        const waarde =
          fv.name !== undefined
            ? tekst(fv.name, 120)
            : fv.text !== undefined
              ? tekst(fv.text, 240)
              : fv.date !== undefined
                ? tekst(fv.date, 40)
                : fv.title !== undefined
                  ? tekst(fv.title, 120)
                  : fv.number !== undefined
                    ? String(fv.number)
                    : '';
        veldWaarden[vNaam] = waarde;
        if ((statusVeld && vId === statusVeld.id) || vNaam.toLowerCase() === 'status') {
          status = waarde;
          statusOptionId = tekst(fv.optionId, 120);
        } else if (/priorit|пріоритет/i.test(vNaam)) {
          prioriteit = waarde;
        } else if (fv.date !== undefined || /due|date|строк|термін/i.test(vNaam)) {
          vervaldatum = waarde;
        } else if (fv.title !== undefined || /iterat|sprint/i.test(vNaam)) {
          iteratie = waarde;
        }
      }

      const c = item.content || {};
      return {
        id: tekst(item.id, 120),
        contentId: tekst(c.id, 120),
        type: tekst(item.type, 40),
        number: Number.isFinite(Number(c.number)) ? Number(c.number) : null,
        repo: tekst(c.repository?.nameWithOwner, 140),
        title: tekst(c.title || '(Без назви)', 240),
        state: tekst(c.state || 'OPEN', 30),
        url: tekst(c.url, 240),
        assignees: Array.isArray(c.assignees?.nodes) ? c.assignees.nodes.map((a: any) => tekst(a.login, 60)).filter(Boolean) : [],
        labels: Array.isArray(c.labels?.nodes) ? c.labels.nodes.map((l: any) => tekst(l.name, 60)).filter(Boolean) : [],
        status,
        statusOptionId,
        prioriteit,
        vervaldatum,
        iteratie,
        veldWaarden,
      };
    });

  return {
    ok: true,
    data: {
      project: {
        id: tekst(p.id, 120),
        number: getal(p.number),
        title: tekst(p.title, 160),
        shortDescription: tekst(p.shortDescription, 400),
        closed: Boolean(p.closed),
        url: tekst(p.url, 240),
        updatedAt: tekst(p.updatedAt, 40),
        statusVeldId: statusVeld?.id || '',
        velden,
        items,
      },
    },
    rate: res.rate,
  };
}

/** Оновлення значення поля елемента на дошці/таблиці GitHub Projects v2 (статус, дата строку, текст або число). */
export async function ghProjectV2ItemVeldBijwerken(wie: GhWie, invoer: Record<string, unknown>): Promise<GhResult<{ itemId: string }>> {
  const projectId = tekst(invoer.projectId, 120);
  const itemId = tekst(invoer.itemId, 120);
  const fieldId = tekst(invoer.fieldId, 120);
  if (!GQL_ID_RE.test(projectId) || !GQL_ID_RE.test(itemId) || !GQL_ID_RE.test(fieldId)) {
    return { ok: false, error: 'GITHUB_PROJECT_VELD_ONGELDIG', status: 400 };
  }

  let value: Record<string, unknown> | null = null;
  if (typeof invoer.singleSelectOptionId === 'string' && GQL_ID_RE.test(invoer.singleSelectOptionId)) {
    value = { singleSelectOptionId: invoer.singleSelectOptionId };
  } else if (typeof invoer.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(invoer.date)) {
    value = { date: invoer.date };
  } else if (typeof invoer.text === 'string') {
    value = { text: tekst(invoer.text, 500) };
  } else if (typeof invoer.number === 'number' && Number.isFinite(invoer.number)) {
    value = { number: invoer.number };
  }
  if (!value) return { ok: false, error: 'GITHUB_PROJECT_WAARDE_ONGELDIG', status: 400 };

  const res = await ghAanroep(wie, '', {
    graphql: `mutation($projectId: ID!, $itemId: ID!, $fieldId: ID!, $value: ProjectV2FieldValue!) {
      updateProjectV2ItemFieldValue(input: { projectId: $projectId, itemId: $itemId, fieldId: $fieldId, value: $value }) {
        projectV2Item { id }
      }
    }`,
    variables: { projectId, itemId, fieldId, value },
  });
  if (!res.ok) return res;
  return { ok: true, data: { itemId }, rate: res.rate };
}

/** Додає наявне завдання або запит на злиття до проєкту GitHub Projects v2. */
export async function ghProjectV2ItemToevoegen(wie: GhWie, invoer: Record<string, unknown>): Promise<GhResult<{ itemId: string }>> {
  const projectId = tekst(invoer.projectId, 120);
  const repo = validRepo(invoer.repo);
  const nr = Math.floor(Number(invoer.number) || 0);
  if (!GQL_ID_RE.test(projectId) || !repo || nr <= 0) {
    return { ok: false, error: 'GITHUB_PROJECT_TOEVOEGEN_ONGELDIG', status: 400 };
  }

  const [owner, name] = repo.split('/');
  const qRes = await ghAanroep(wie, '', {
    graphql: `query($owner: String!, $name: String!, $nr: Int!) {
      repository(owner: $owner, name: $name) {
        issueOrPullRequest(number: $nr) {
          ... on Issue { id }
          ... on PullRequest { id }
        }
      }
    }`,
    variables: { owner, name, nr },
  });
  if (!qRes.ok) return qRes;
  const contentId = tekst(qRes.data?.data?.repository?.issueOrPullRequest?.id, 120);
  if (!GQL_ID_RE.test(contentId)) return { ok: false, error: 'GITHUB_OBJECT_NIET_GEVONDEN', status: 404 };

  const mutRes = await ghAanroep(wie, '', {
    graphql: `mutation($projectId: ID!, $contentId: ID!) {
      addProjectV2ItemById(input: { projectId: $projectId, contentId: $contentId }) {
        item { id }
      }
    }`,
    variables: { projectId, contentId },
  });
  if (!mutRes.ok) return mutRes;
  return { ok: true, data: { itemId: tekst(mutRes.data?.data?.addProjectV2ItemById?.item?.id, 120) }, rate: mutRes.rate };
}

// ============================================================================
// 8. ВИПУСКИ: РЕДАГУВАННЯ, ПУБЛІКАЦІЯ ЧЕРНЕТОК ТА КОНТЕКСТ ПРИМІТОК (РОЗДІЛ 4.10)
// ============================================================================

export async function ghUitgaveBijwerken(
  wie: GhWie,
  repoRuw: unknown,
  releaseIdRuw: unknown,
  invoer: Record<string, unknown>,
): Promise<GhResult<{ release: GithubUitgave }>> {
  const repo = validRepo(repoRuw);
  const releaseId = Math.floor(Number(releaseIdRuw) || 0);
  if (!repo || releaseId <= 0) return { ok: false, error: 'GITHUB_UITGAVE_ONGELDIG', status: 400 };
  if (!(await isRepoToegestaanInRuimte(wie, repo))) return { ok: false, error: 'GITHUB_REPO_NIET_IN_LIJST', status: 403 };

  const payload: Record<string, unknown> = {};
  if (typeof invoer.tagName === 'string' && veiligTakNaam(invoer.tagName)) payload.tag_name = veiligTakNaam(invoer.tagName);
  if (typeof invoer.name === 'string') payload.name = tekst(invoer.name, 160);
  if (typeof invoer.body === 'string') payload.body = tekst(invoer.body, 40_000);
  if (typeof invoer.draft === 'boolean') payload.draft = invoer.draft;
  if (typeof invoer.prerelease === 'boolean') payload.prerelease = invoer.prerelease;
  if (typeof invoer.targetCommitish === 'string' && veiligTakNaam(invoer.targetCommitish)) payload.target_commitish = veiligTakNaam(invoer.targetCommitish);

  const res = await ghAanroep(wie, `/repos/${repo}/releases/${releaseId}`, { method: 'PATCH', body: payload });
  if (!res.ok) return res;
  const r = res.data || {};
  return {
    ok: true,
    data: {
      release: {
        id: getal(r.id),
        tagName: tekst(r.tag_name, 100),
        name: tekst(r.name || r.tag_name, 160),
        body: tekst(r.body, 40_000),
        draft: Boolean(r.draft),
        prerelease: Boolean(r.prerelease),
        author: tekst(r.author?.login, 60),
        createdAt: tekst(r.created_at, 40),
        publishedAt: tekst(r.published_at, 40),
        url: tekst(r.html_url, 240),
        assets: Array.isArray(r.assets)
          ? r.assets.map((a: any) => ({
              id: getal(a.id),
              name: tekst(a.name, 140),
              size: getal(a.size),
              downloadCount: getal(a.download_count),
              downloadUrl: tekst(a.browser_download_url, 300),
              updatedAt: tekst(a.updated_at, 40),
            }))
          : [],
      },
    },
    rate: res.rate,
  };
}

/** Збирає фіксації змін і злиті PR між двома тегами/гілками та формує структуровану чернетку приміток до випуску. */
export async function ghUitgaveNotitiesContext(wie: GhWie, repoRuw: unknown, invoer: Record<string, unknown>): Promise<GhResult<any>> {
  const repo = validRepo(repoRuw);
  if (!repo) return { ok: false, error: 'GITHUB_REPO_INVALID', status: 400 };
  const tagName = veiligTakNaam(invoer.tagName || invoer.head) || 'HEAD';
  const previousTag = veiligTakNaam(invoer.previousTag || invoer.base) || '';
  const targetCommitish = veiligTakNaam(invoer.targetCommitish) || 'main';

  const genRes = await ghAanroep(wie, `/repos/${repo}/releases/generate-notes`, {
    method: 'POST',
    body: {
      tag_name: tagName === 'HEAD' ? `v-${Date.now()}` : tagName,
      target_commitish: targetCommitish,
      ...(previousTag ? { previous_tag_name: previousTag } : {}),
    },
  });

  if (genRes.ok) {
    return {
      ok: true,
      data: {
        repo,
        tagName,
        previousTag,
        name: reinigOnvertrouwdeGithubTekst(genRes.data?.name, 200),
        body: reinigOnvertrouwdeGithubTekst(genRes.data?.body, 16_000),
        bron: 'github_generate_notes',
      },
      rate: genRes.rate,
    };
  }

  if (previousTag && tagName) {
    const cmp = await ghAanroep(wie, `/repos/${repo}/compare/${padSegmenten(previousTag)}...${padSegmenten(targetCommitish)}`);
    if (cmp.ok) {
      const commits = ((cmp.data?.commits ?? []) as any[]).slice(0, 40).map((c) => {
        const msg = reinigOnvertrouwdeGithubTekst(c.commit?.message, 200).split('\n')[0];
        return `- ${msg} (${tekst(c.sha, 40).slice(0, 7)})`;
      });
      return {
        ok: true,
        data: {
          repo,
          tagName,
          previousTag,
          name: tagName,
          body: `## Зміни у випуску ${tagName}\n\n${commits.join('\n')}`,
          bron: 'compare_commits',
        },
        rate: cmp.rate,
      };
    }
  }

  return genRes;
}
