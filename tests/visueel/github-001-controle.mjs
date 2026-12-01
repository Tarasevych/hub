// Відтворювана оглядачева перевірка вигляду, адаптивності та швидкодії GITHUB-001
// на стаціонарному (1440×900) та мобільному (390×844 із чотирикратним уповільненням процесора) профілях
// українською та нідерландською мовами у світлому й темному оформленні.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { createServer } from 'vite';

async function laadChromium() {
  try {
    const m = await import('playwright');
    return m.chromium;
  } catch {
    const basis = process.env.PLAYWRIGHT_CORE || '/home/antigravity/.local/share/e2e-tools/node_modules/playwright-core';
    const pad = /\.(m?js)$/.test(basis) ? basis : `${basis.replace(/\/+$/, '')}/index.mjs`;
    const m = await import(pad);
    return m.chromium;
  }
}

const schrijfRegel = (tekst) => process.stdout.write(tekst + '\n');

const nuIso = '2026-12-01T14:30:00Z';
const ruimteFeiten = {
  ruimte: 'technisch',
  bron: 'technische-kluis',
  etiket: { uk: 'Технічний простір', nl: 'Technische ruimte' },
};

const nepRepos = [
  {
    fullName: 'Tarasevych/hub',
    name: 'hub',
    description: 'Єдиний інтегрований робочий простір Mijn Ruimte',
    language: 'TypeScript',
    stars: 19,
    forks: 2,
    openIssues: 4,
    private: true,
    archived: false,
    pushedAt: nuIso,
    url: 'https://github.com/Tarasevych/hub',
    defaultBranch: 'integratie',
    fork: false,
    topics: ['mijn-ruimte', 'klimop', 'github-werkruimte'],
  },
  {
    fullName: 'Tarasevych/slimwoonbeheer',
    name: 'slimwoonbeheer',
    description: 'Розумне керування оселею та приладами',
    language: 'TypeScript',
    stars: 7,
    forks: 0,
    openIssues: 1,
    private: true,
    archived: false,
    pushedAt: '2026-11-28T09:15:00Z',
    url: 'https://github.com/Tarasevych/slimwoonbeheer',
    defaultBranch: 'voornaamst',
    fork: false,
    topics: ['domotica'],
  },
];

function maakApiAntwoord(pad) {
  if (pad === '/api/vlaggen' || pad === '/api/owner/vlaggen') {
    return { vlaggen: { 'github-werkruimte-volledig': true, 'integraties-catalogus-v2': true } };
  }
  if (pad === '/api/owner/ai/werkruimte/overzicht') {
    return { items: [{ sleutel: 'github-actieve-werkruimte', titel: 'Tarasevych/hub · #142', agent: 'antigravity', bijgewerktOp: Date.now() }] };
  }
  if (pad === '/api/owner/github/status') {
    return {
      connected: true,
      login: 'Tarasevych',
      name: 'Павло Тарасевич',
      avatar: '',
      url: 'https://github.com/Tarasevych',
      publicRepos: 8,
      privateRepos: 14,
      followers: 12,
      rate: { remaining: 4920, reset: Math.floor(Date.now() / 1000) + 3600 },
      ruimte: ruimteFeiten,
    };
  }
  if (pad === '/api/owner/github/koppeling') {
    return {
      connected: true,
      via: 'oauth',
      login: 'Tarasevych',
      name: 'Павло Тарасевич',
      publicRepos: 8,
      privateRepos: 14,
      scopes: ['repo', 'read:org', 'workflow', 'read:project', 'project'],
      oauthIngesteld: true,
      appIngesteld: true,
      sleutelInKluis: true,
      kluis: { ontgrendeld: true, aantalSleutels: 3 },
      rate: { remaining: 4920, reset: Math.floor(Date.now() / 1000) + 3600 },
      ruimte: ruimteFeiten,
    };
  }
  if (pad === '/api/owner/github/accounts/list') {
    return {
      actieveLogin: 'Tarasevych',
      actieveVia: 'oauth',
      toegestaneRepos: ['Tarasevych/hub', 'Tarasevych/slimwoonbeheer'],
      profielen: [
        {
          id: 'prof-tech-1',
          ruimte: 'technisch',
          label: 'Основний технічний профіль',
          login: 'Tarasevych',
          naam: 'Павло Тарасевич',
          avatarUrl: '',
          via: 'oauth',
          actief: true,
          toegestaneRepos: ['Tarasevych/hub', 'Tarasevych/slimwoonbeheer'],
          scopes: ['repo', 'read:org', 'workflow', 'read:project', 'project'],
          bijgewerktOp: Date.now() - 120_000,
        },
      ],
      toestemmingen: {
        via: 'oauth',
        login: 'Tarasevych',
        scopes: ['repo', 'read:org', 'workflow', 'read:project', 'project'],
        rijen: [
          {
            laag: 'github_account',
            titelUk: '1. Права облікового запису GitHub',
            titelNl: '1. GitHub-accountrechten',
            toelichtingUk: 'Власник сховищ Tarasevych/*',
            toelichtingNl: 'Eigenaar van opslagplaatsen Tarasevych/*',
            rechten: { lezen: 'toegestaan', schrijven: 'toegestaan', uitvoeren: 'toegestaan', samenvoegen: 'toegestaan', uitgeven: 'toegestaan' },
          },
          {
            laag: 'token_bereik',
            titelUk: '2. Права підключення OAuth / застосунку',
            titelNl: '2. Rechten van OAuth- / app-koppeling',
            toelichtingUk: 'Надані області: repo, workflow, project',
            toelichtingNl: 'Toegekende bereiken: repo, workflow, project',
            rechten: { lezen: 'toegestaan', schrijven: 'toegestaan', uitvoeren: 'toegestaan', samenvoegen: 'bevestiging', uitgeven: 'bevestiging' },
          },
          {
            laag: 'ai_toegang',
            titelUk: '6. Політика ШІ та захищених гілок',
            titelNl: '6. AI-beleid en beschermde takken',
            toelichtingUk: 'Зміни захищених гілок вимагають робочої гілки й підтвердження власника',
            toelichtingNl: 'Wijzigingen aan beschermde takken vereisen een werktak en goedkeuring',
            rechten: { lezen: 'toegestaan', schrijven: 'bevestiging', uitvoeren: 'bevestiging', samenvoegen: 'geblokkeerd', uitgeven: 'bevestiging' },
          },
        ],
        ontbrekend: [],
      },
      ruimte: ruimteFeiten,
    };
  }
  if (pad === '/api/owner/github/workspace/overview') {
    return {
      connected: true,
      focusRepo: 'Tarasevych/hub',
      openPulls: [
        {
          repo: 'Tarasevych/hub',
          number: 142,
          title: 'GITHUB-001 · Повна інтеграція робочого простору GitHub',
          state: 'open',
          isPull: true,
          draft: false,
          author: 'Tarasevych',
          comments: 2,
          labels: [{ name: 'github', color: '1f6feb' }],
          updatedAt: nuIso,
          url: 'https://github.com/Tarasevych/hub/pull/142',
          body: 'Повна інтеграція робочого простору GitHub у Mijn Ruimte.',
        },
      ],
      openIssues: [
        {
          repo: 'Tarasevych/hub',
          number: 138,
          title: 'Перевірка узгодженості сповіщень зі сховищами',
          state: 'open',
          isPull: false,
          draft: false,
          author: 'Tarasevych',
          comments: 1,
          labels: [{ name: 'github', color: '1f6feb' }],
          updatedAt: nuIso,
          url: 'https://github.com/Tarasevych/hub/issues/138',
          body: 'Опис задачі.',
        },
      ],
      controlesSamenvatting: { totaal: 4, mislukt: 0, wachtend: 0, geslaagd: 4 },
      recentCommits: [
        { sha: 'e1232a8cca16', message: 'GITHUB-001: Міграція та сервісні мости робочого простору', author: 'Павло Тарасевич', login: 'Tarasevych', date: nuIso, url: 'https://github.com/Tarasevych/hub/commit/e1232a8cca16' },
      ],
      recentReleases: [
        { id: 51, tagName: 'v2026.11.20', name: 'Випуск 2026.11.20', body: 'Перевірений випуск.', draft: false, prerelease: false, author: 'Tarasevych', createdAt: nuIso, publishedAt: '2026-11-20T14:10:41Z', url: 'https://github.com/Tarasevych/hub/releases/tag/v2026.11.20', assets: [] },
      ],
      aandacht: [
        {
          id: 'att-142',
          soort: 'open_pr',
          ernst: 'info',
          repo: 'Tarasevych/hub',
          nummer: 142,
          titelUk: 'Запит на злиття #142 очікує огляду власника',
          titelNl: 'Samenvoegingsverzoek #142 wacht op beoordeling',
          detail: 'Tarasevych/hub · гілка feature/github-001-20261201-135000',
          url: 'https://github.com/Tarasevych/hub/pull/142',
        },
      ],
      aiActiviteit: [
        { sleutel: 'github-actieve-werkruimte', titel: 'Tarasevych/hub · запит #142', agent: 'antigravity', bijgewerktOp: Date.now() - 45_000 },
      ],
      agendaKoppelingen: [
        { id: 'ag-1', fullName: 'Tarasevych/hub', soort: 'pull', nummer: 142, titel: 'Огляд і злиття GITHUB-001', vervaldatum: '2026-12-05', agendaEventId: 'ev-142', url: 'https://github.com/Tarasevych/hub/pull/142', bijgewerktOp: Date.now() },
      ],
      ruimte: ruimteFeiten,
    };
  }
  if (pad === '/api/owner/github/repos') {
    return { repos: nepRepos, hasMore: false, ruimte: ruimteFeiten };
  }
  if (pad === '/api/owner/github/repo') {
    return { repo: nepRepos[0], ruimte: ruimteFeiten };
  }
  if (pad === '/api/owner/github/readme') {
    return { name: 'README.md', text: '# Mijn Ruimte\n\nЄдиний інтегрований робочий простір.\n', truncated: false, url: 'https://github.com/Tarasevych/hub#readme', ruimte: ruimteFeiten };
  }
  if (pad === '/api/owner/github/repo/collaborators') {
    return {
      starred: true,
      deelnemers: [{ login: 'Tarasevych', avatar: '', roleName: 'admin', permissions: { admin: true, maintain: true, push: true, triage: true, pull: true } }],
      permissions: { admin: true, push: true, pull: true },
      ruimte: ruimteFeiten,
    };
  }
  if (pad === '/api/owner/github/activity') {
    return { events: [{ id: 'ev-1', type: 'PullRequestEvent', repo: 'Tarasevych/hub', createdAt: nuIso, summary: 'Відкрито запит на злиття #142' }], ruimte: ruimteFeiten };
  }
  if (pad === '/api/owner/github/branches') {
    return {
      defaultBranch: 'integratie',
      branches: [
        { name: 'integratie', sha: '8890f85a1c34', protected: true },
        { name: 'feature/github-001-20261201-135000', sha: 'e1232a8cca16', protected: false },
      ],
      ruimte: ruimteFeiten,
    };
  }
  if (pad === '/api/owner/github/issues') {
    return {
      items: [
        {
          number: 142,
          title: 'GITHUB-001 · Повна інтеграція робочого простору GitHub',
          state: 'open',
          isPull: true,
          draft: false,
          author: 'Tarasevych',
          comments: 2,
          labels: [{ name: 'github', color: '1f6feb' }],
          updatedAt: nuIso,
          url: 'https://github.com/Tarasevych/hub/pull/142',
          body: 'Повна інтеграція робочого простору GitHub у Mijn Ruimte.',
        },
      ],
      ruimte: ruimteFeiten,
    };
  }
  if (pad === '/api/owner/github/pull/detail') {
    return {
      number: 142,
      title: 'GITHUB-001 · Повна інтеграція робочого простору GitHub',
      state: 'open',
      merged: false,
      mergeable: true,
      draft: false,
      author: 'Tarasevych',
      avatar: '',
      body: 'Інтегрований робочий простір розробки та взаємодії ШІ.',
      headRef: 'feature/github-001-20261201-135000',
      headSha: 'e1232a8cca168637ba0fcdc7fde5084d47995564',
      baseRef: 'integratie',
      additions: 480,
      deletions: 24,
      changedFiles: 1,
      commits: 1,
      createdAt: nuIso,
      updatedAt: nuIso,
      mergedAt: '',
      url: 'https://github.com/Tarasevych/hub/pull/142',
      labels: [{ name: 'github', color: '1f6feb', description: 'Інтеграція GitHub' }],
      files: [
        {
          filename: 'backend/github-bruggen.ts',
          status: 'added',
          additions: 120,
          deletions: 0,
          changes: 120,
          patch: '@@ -0,0 +1,3 @@\n+export async function ghAiWerkcontextSync() {\n+  return { ok: true };\n+}',
        },
      ],
      reviews: [{ id: 10, author: 'Tarasevych', avatar: '', state: 'APPROVED', body: 'Перевірено за всіма критеріями.', submittedAt: nuIso }],
      comments: [{ id: 20, author: 'Tarasevych', avatar: '', body: 'Готово до фінального огляду.', createdAt: nuIso, updatedAt: nuIso, url: 'https://github.com/Tarasevych/hub/pull/142#issuecomment-20' }],
      checks: [{ id: 1, name: 'build-en-tests', status: 'completed', conclusion: 'success', url: 'https://github.com/Tarasevych/hub/runs/1' }],
      ruimte: ruimteFeiten,
    };
  }
  if (pad === '/api/owner/github/pull/inline-comments') {
    return { comments: [], ruimte: ruimteFeiten };
  }
  if (pad === '/api/owner/github/milestones') {
    return { milestones: [{ number: 1, title: 'Етап інтеграції GitHub', description: 'Повний робочий простір', state: 'open', openIssues: 1, closedIssues: 8, dueOn: '2026-12-10T00:00:00Z', url: 'https://github.com/Tarasevych/hub/milestone/1' }], ruimte: ruimteFeiten };
  }
  if (pad === '/api/owner/github/labels') {
    return { labels: [{ name: 'github', color: '1f6feb', description: 'Інтеграція GitHub' }], ruimte: ruimteFeiten };
  }
  if (pad === '/api/owner/github/projects') {
    return {
      projects: [
        { id: 'PVT_kwDO1', title: 'Дорожня карта Mijn Ruimte', description: 'План розвитку платформи', url: 'https://github.com/users/Tarasevych/projects/1', closed: false, updatedAt: nuIso, items: 1 },
      ],
      ruimte: ruimteFeiten,
    };
  }
  if (pad === '/api/owner/github/project/detail') {
    return {
      project: {
        id: 'PVT_kwDO1',
        number: 1,
        title: 'Дорожня карта Mijn Ruimte',
        shortDescription: 'Узгоджені задачі та випуски',
        url: 'https://github.com/users/Tarasevych/projects/1',
        closed: false,
        statusVeldId: 'PVTSSF_status',
        velden: [
          {
            id: 'PVTSSF_status',
            name: 'Статус',
            dataType: 'SINGLE_SELECT',
            options: [
              { id: 'opt_todo', name: 'До виконання' },
              { id: 'opt_bezig', name: 'У роботі' },
              { id: 'opt_klaar', name: 'Виконано' },
            ],
          },
          { id: 'PVTF_datum', name: 'Строк', dataType: 'DATE', options: [] },
        ],
        items: [
          {
            id: 'PVTI_1',
            type: 'PULL_REQUEST',
            number: 142,
            title: 'GITHUB-001 · Повна інтеграція робочого простору GitHub',
            url: 'https://github.com/Tarasevych/hub/pull/142',
            state: 'OPEN',
            repo: 'Tarasevych/hub',
            assignees: ['Tarasevych'],
            labels: ['github'],
            status: 'У роботі',
            statusOptionId: 'opt_bezig',
            prioriteit: 'Високий',
            iteratie: 'Спринт 12',
            vervaldatum: '2026-12-05',
          },
        ],
      },
      ruimte: ruimteFeiten,
    };
  }
  if (pad === '/api/owner/github/ai/sync-context') {
    return { ok: true, sleutel: 'github-actieve-werkruimte', bijgewerktOp: Date.now(), ruimte: ruimteFeiten };
  }
  if (pad === '/api/owner/github/mail/related') {
    return { beschikbaar: true, berichten: [{ id: 'm-1', van: 'notifications@github.com', onderwerp: '[Tarasevych/hub] Запит на злиття #142', datum: nuIso, gekoppeld: true }], ruimte: ruimteFeiten };
  }
  if (pad === '/api/owner/github/agenda/list') {
    return { items: [{ id: 'ag-1', fullName: 'Tarasevych/hub', soort: 'pull', nummer: 142, titel: 'Огляд і злиття GITHUB-001', vervaldatum: '2026-12-05', agendaEventId: 'ev-142', url: 'https://github.com/Tarasevych/hub/pull/142', bijgewerktOp: Date.now() }], ruimte: ruimteFeiten };
  }
  if (pad === '/api/owner/github/devices/overview') {
    return { apparaten: [{ id: 'dev-ubuntu-1', naam: 'Робоча станція розробника', platform: 'linux', status: 'online', toegestaneMappen: ['/home/beheer/hub'] }], gekoppeldeWerkmappen: [], recenteOpdrachten: [], ruimte: ruimteFeiten };
  }
  if (pad === '/api/owner/github/connectors/status') {
    return {
      standaardMcpUrl: 'https://api.githubcopilot.com/mcp/x/all',
      mcpIngeschakeld: true,
      geregistreerdeMcpServers: [{ id: 'mcp-gh-1', naam: 'GitHub MCP', url: 'https://api.githubcopilot.com/mcp/x/all', status: 'actief' }],
      browserExtensieOndersteund: true,
      aiToegangGebieden: ['github.read', 'github.write'],
      ruimte: ruimteFeiten,
    };
  }
  if (pad === '/api/owner/admin/github/overzicht') {
    return {
      observedAt: Date.now(),
      beschikbaarheid: {
        apiHost: 'api.github.com',
        githubDienstHost: 'github.tarasevych.com',
        authMethoden: {
          platformOauth: true,
          eigenOauthInKluis: true,
          githubAppInKluis: true,
          persoonlijkeSleutelInKluis: true,
          eenklikManifest: true,
          apparaatCode: true,
        },
      },
      statistiek: {
        totaalKoppelingen: 2,
        priveKoppelingen: 1,
        technischeKoppelingen: 1,
        profielenPerRuimte: [{ ruimte: 'technisch', via: 'oauth', n: 1 }],
        spiegelPerRuimte: [{ ruimte: 'technisch', repos: 2, webhooks: 2 }],
      },
      koppelingen: [
        { id: 'kop-tech', userId: 'eigenaar-1', ruimte: 'technisch', pad: 'oauth', login: 'Tarasevych', scopes: ['repo', 'workflow', 'project'], verlooptOp: 0, bijgewerktOp: Date.now() - 60_000 },
      ],
      uitrolOntvangst: { repo: 'Tarasevych/hub', webhookAan: true, webhookAutoOphalen: true, ontvangenAantal: 5 },
      recenteAudit: [
        { id: 'aud-1', userId: 'eigenaar-1', action: 'github.werkruimte.overzicht', outcome: 'ok', createdAt: Date.now() - 30_000 },
      ],
    };
  }
  return { ok: true, ruimte: ruimteFeiten };
}

function mediaanEnSpreiding(waarden) {
  const gesorteerd = [...waarden].sort((a, b) => a - b);
  const mid = Math.floor(gesorteerd.length / 2);
  const mediaan = gesorteerd.length % 2 === 1 ? gesorteerd[mid] : Math.round((gesorteerd[mid - 1] + gesorteerd[mid]) / 2);
  const spreiding = Math.round((gesorteerd[gesorteerd.length - 1] - gesorteerd[0]) / 2);
  return { mediaan, spreiding, min: gesorteerd[0], max: gesorteerd[gesorteerd.length - 1] };
}

const uitvoer = 'uitvoer/github-001';
await mkdir(uitvoer, { recursive: true });

const chromium = await laadChromium();
const server = await createServer({
  logLevel: 'error',
  optimizeDeps: { entries: ['tests/visueel/github-001-werkruimte.html'] },
  server: { host: '127.0.0.1', port: 0 },
});

let browser;
try {
  await server.listen();
  const oorsprong = 'http://127.0.0.1:' + server.httpServer.address().port;
  browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });

  const fouten = [];
  const metingen = [];

  const profielen = [
    { naam: 'bureaublad-uk-licht', width: 1440, height: 900, taal: 'uk', thema: 'light', cpu: 1 },
    { naam: 'bureaublad-uk-donker', width: 1440, height: 900, taal: 'uk', thema: 'dark', cpu: 1 },
    { naam: 'bureaublad-nl-licht', width: 1440, height: 900, taal: 'nl', thema: 'light', cpu: 1 },
    { naam: 'bureaublad-nl-donker', width: 1440, height: 900, taal: 'nl', thema: 'dark', cpu: 1 },
    { naam: 'telefoon-uk-licht-4x', width: 390, height: 844, taal: 'uk', thema: 'light', cpu: 4 },
    { naam: 'telefoon-uk-donker-4x', width: 390, height: 844, taal: 'uk', thema: 'dark', cpu: 4 },
    { naam: 'telefoon-nl-licht-4x', width: 390, height: 844, taal: 'nl', thema: 'light', cpu: 4 },
    { naam: 'telefoon-nl-donker-4x', width: 390, height: 844, taal: 'nl', thema: 'dark', cpu: 4 },
  ];

  const context = await browser.newContext({
    reducedMotion: 'reduce',
    viewport: { width: 1440, height: 900 },
  });

  await context.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.startsWith('/api/')) {
      return route.fulfill({ json: maakApiAntwoord(url.pathname) });
    }
    return url.origin === oorsprong ? route.continue() : route.abort();
  });

  const page = await context.newPage();
  page.on('pageerror', (fout) => fouten.push(fout.message));
  const cdp = await context.newCDPSession(page);

  const openDeel = async ({ deel, taal, thema, width, height, cpu }) => {
    await page.setViewportSize({ width, height });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu });
    const params = new URLSearchParams({
      deel,
      lang: taal,
      thema,
      repo: 'Tarasevych/hub',
      nr: '142',
    });
    const t0 = performance.now();
    await page.goto(`${oorsprong}/tests/visueel/github-001-werkruimte.html?${params}`, {
      waitUntil: 'domcontentloaded',
      timeout: 90_000,
    });
    if (deel === 'pulls') {
      await page.locator(':text("GITHUB-001 · Повна інтеграція робочого простору GitHub"):visible').first().waitFor({ timeout: 45_000 });
    } else if (deel === 'overview') {
      await page.locator(`:text("${taal === 'nl' ? 'Vraagt nu aandacht' : 'Потребує уваги зараз'}"):visible`).first().waitFor({ timeout: 45_000 });
    } else if (deel === 'accounts') {
      await page.locator(`:text("${taal === 'nl' ? 'Uniforme 7-laagse GitHub-rechtenmatrix in Mijn Ruimte' : 'Єдина 7-рівнева матриця дозволів GitHub у Моєму просторі'}"):visible`).first().waitFor({ timeout: 45_000 });
    } else if (deel === 'projects') {
      await page.locator(':text("Дорожня карта Mijn Ruimte"):visible').first().waitFor({ timeout: 45_000 });
    } else if (deel === 'admin') {
      await page.locator(':text("Tarasevych"):visible').first().waitFor({ timeout: 45_000 });
    }
    const duurMs = Math.round(performance.now() - t0);
    const afmetingen = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    assert(
      afmetingen.scrollWidth <= afmetingen.innerWidth + 1,
      `Горизонтальне переповнення (${deel}, ${width}px, ${taal}, ${thema}): scrollWidth=${afmetingen.scrollWidth} > innerWidth=${afmetingen.innerWidth}`,
    );
    return { duurMs, ...afmetingen };
  };

  // Прогрівання клієнтського пакета Vite перед замірами швидкодії
  await openDeel({ deel: 'pulls', taal: 'uk', thema: 'light', width: 1440, height: 900, cpu: 1 });

  // 1. Перевірка всіх 8 обов'язкових профілів на ключовому маршруті злиттів (/samenvoegingen -> pulls)
  for (const p of profielen) {
    const r = await openDeel({ deel: 'pulls', ...p });
    await page.screenshot({ path: `${uitvoer}/pulls-${p.naam}.png`, fullPage: false });
    metingen.push({ scherm: 'pulls', profiel: p.naam, width: p.width, cpu: p.cpu, taal: p.taal, thema: p.thema, duurMs: r.duurMs, scrollWidth: r.scrollWidth, innerWidth: r.innerWidth });
    schrijfRegel(`OK pulls · ${p.naam} · ${r.duurMs} мс · ширина ${r.scrollWidth}/${r.innerWidth} px`);
  }

  // 2. Повторювані заміри на умовно повільному телефоні (390×844, CPU 4x) для обчислення медіани та похибки
  const telefoonMonsters = [];
  for (let i = 0; i < 3; i += 1) {
    const r = await openDeel({ deel: 'pulls', taal: 'uk', thema: 'dark', width: 390, height: 844, cpu: 4 });
    telefoonMonsters.push(r.duurMs);
  }
  const telStat = mediaanEnSpreiding(telefoonMonsters);
  schrijfRegel(`STAT телефон 390×844 CPU 4x (pulls): медіана ${telStat.mediaan} мс ± ${telStat.spreiding} мс (вибірка: ${telefoonMonsters.join(', ')} мс)`);

  // 3. Перевірка решти нових розділів робочого простору (overview, accounts, projects з дошкою й таблицею, admin) на телефоні та комп'ютері
  for (const deel of ['overview', 'accounts', 'projects', 'admin']) {
    const rDesk = await openDeel({ deel, taal: 'uk', thema: 'light', width: 1440, height: 900, cpu: 1 });
    if (deel === 'projects') {
      await page.getByRole('button', { name: 'Відкрити дошку' }).first().click();
      await page.getByText('Дошка за станами').first().waitFor({ timeout: 15_000 });
      await page.getByRole('button', { name: 'Таблиця' }).first().click();
      await page.getByText('Пріоритет / Ітерація').first().waitFor({ timeout: 15_000 });
    }
    await page.screenshot({ path: `${uitvoer}/${deel}-1440-uk.png`, fullPage: false });
    const rMob = await openDeel({ deel, taal: 'nl', thema: 'dark', width: 390, height: 844, cpu: 4 });
    await page.screenshot({ path: `${uitvoer}/${deel}-390-nl.png`, fullPage: false });
    metingen.push(
      { scherm: deel, profiel: 'bureaublad-1440-uk', width: 1440, cpu: 1, taal: 'uk', thema: 'light', duurMs: rDesk.duurMs, scrollWidth: rDesk.scrollWidth, innerWidth: rDesk.innerWidth },
      { scherm: deel, profiel: 'telefoon-390-nl-4x', width: 390, cpu: 4, taal: 'nl', thema: 'dark', duurMs: rMob.duurMs, scrollWidth: rMob.scrollWidth, innerWidth: rMob.innerWidth },
    );
    schrijfRegel(`OK ${deel} · комп'ютер ${rDesk.duurMs} мс (${rDesk.scrollWidth}/${rDesk.innerWidth}px) · телефон 4x ${rMob.duurMs} мс (${rMob.scrollWidth}/${rMob.innerWidth}px)`);
  }

  assert.deepEqual(fouten, [], `Помилки виконання сторінки: ${fouten.join('; ')}`);

  await writeFile(
    `${uitvoer}/metingen.json`,
    JSON.stringify({ taak: 'GITHUB-001', tijd: new Date().toISOString(), telefoonPulls4x: { monstersMs: telefoonMonsters, ...telStat }, metingen, paginaFouten: fouten }, null, 2),
  );
  schrijfRegel('OK усі 8 профілів оформлення й мов, проєктні дошки, матриця дозволів, живий огляд, панель адміністратора та 0 помилок виконання');
} finally {
  await browser?.close();
  await server.close();
}
