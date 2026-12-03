// Повне модульне та інтеграційне випробування GITHUB-001:
//  1. Міграція 0348 (RLS + FORCE ROW LEVEL SECURITY), права ролей у rechten.sql та прапорець github-werkruimte-volledig;
//  2. Спільні контракти: глибокі посилання, розбір посилань #nr, класифікація листів, очищення недовіреного тексту та 7-рівнева матриця прав;
//  3. Серверні операції з живою базою PostgreSQL та імітатором офіційного REST/GraphQL API GitHub:
//     • ізоляція профілів облікових записів та білого списку сховищ між особистим (prive) і технічним (technisch) просторами;
//     • живий огляд workspace/overview, учасники й реальна зірочка сховища, статус гілки, історія файла;
//     • захист захищених гілок та заборона змін у .github/workflows під час перейменування файлів;
//     • запити на злиття (/samenvoegingen): редагування, чернетка ↔ готово (GraphQL), рецензенти, рядкові коментарі до коду, автозлиття;
//     • дошки й таблиці GitHub Projects v2 (GraphQL): читання полів/елементів, зміна статусу/дати, додавання об'єкта;
//     • редагування випусків та підготовка контексту приміток до випуску з відбитками SHA-256;
//  4. Живий робочий контекст ШІ (app.ai_gedeelde_context), дедуплікація подій у Календарі, ланцюжок з'єднувачів та адмін-огляд без таємниць;
//  5. Інструменти ШІ (connector-v2, ai-toegang, site-hulpmiddelen), спільний навик github-workspace-engineer та сувора мовна чистота.

import { existsSync, readFileSync } from 'node:fs';
import { setGithubDeps } from '../../backend/github-platform';
import {
  ghAccountProfielBewaren,
  ghAccountProfielenOverzicht,
  ghAccountProfielVerwijderen,
  ghBestandGeschiedenis,
  ghBestandHernoemen,
  ghMijlpaalOpslaan,
  ghMijlpalenLijst,
  ghProjectV2Detail,
  ghProjectV2ItemToevoegen,
  ghProjectV2ItemVeldBijwerken,
  ghRepoSamenwerking,
  ghSamenvoegingAutoMerge,
  ghSamenvoegingBeoordelaars,
  ghSamenvoegingBijwerken,
  ghSamenvoegingDraftWisselen,
  ghSamenvoegingInlineReactieMaken,
  ghSamenvoegingInlineReacties,
  ghTakStatus,
  ghToegestaneReposOpslaan,
  ghUitgaveBijwerken,
  ghUitgaveNotitiesContext,
  ghWerkruimteVolledigOverzicht,
  ghZakenGefilterd,
  isRepoToegestaanInRuimte,
} from '../../backend/github-werkruimte-uitbreiding';
import {
  ghAdminOverzicht,
  ghAiWerkcontextLezen,
  ghAiWerkcontextSync,
  ghConnectorenOverzicht,
} from '../../backend/github-bruggen';
import { SITE_TOOL_BY_NAME } from '../../backend/site-hulpmiddelen';
import { scopeVoorTool } from '../../shared/ai-toegang';
import { V2_OPTIES } from '../../shared/connector-v2/catalogus';
import { VLAG_UITLEG } from '../../shared/vlaggen';
import {
  GITHUB_VOLLEDIG_TOOL_NAMEN,
  GITHUB_VOLLEDIG_VLAG,
  GITHUB_WERKRUIMTE_TOOL_NAMEN,
  bouwGithubDiepeLink,
  bouwGithubToestemmingenMatrix,
  classificeerGithubMailMelding,
  haalVerwijzingenUitTekst,
  reinigOnvertrouwdeGithubTekst,
} from '../../shared/github-werkruimte';
import { checker } from './hulp/nep-google';

const VERBODEN_LETTERS = /[\u0401\u0451\u042a\u044a\u042b\u044b\u042d\u044d]/;

type Aanroep = { url: string; method: string; body?: any };

function installeerNepGithub(opties: { graphqlHandler?: (query: string, variables: Record<string, any>) => unknown } = {}) {
  const aanroepen: Aanroep[] = [];
  const antwoorden: Record<string, unknown | ((url: string, init?: RequestInit) => Response | unknown)> = {
    'GET /user': {
      login: 'pavlo-ontwikkelaar',
      name: 'Павло Розробник',
      type: 'User',
      avatar_url: 'https://avatars.githubusercontent.com/u/101?v=4',
      html_url: 'https://github.com/pavlo-ontwikkelaar',
      public_repos: 6,
      total_private_repos: 9,
      followers: 14,
    },
    'GET /user/repos': [
      {
        name: 'mijn-ruimte-kern',
        full_name: 'pavlo-ontwikkelaar/mijn-ruimte-kern',
        description: 'Ядро платформи',
        language: 'TypeScript',
        stargazers_count: 18,
        forks_count: 2,
        open_issues_count: 3,
        private: true,
        archived: false,
        fork: false,
        pushed_at: '2026-12-01T10:00:00Z',
        html_url: 'https://github.com/pavlo-ontwikkelaar/mijn-ruimte-kern',
        default_branch: 'main',
      },
      {
        name: 'open-hulp',
        full_name: 'pavlo-ontwikkelaar/open-hulp',
        description: 'Публічні утиліти',
        language: 'Rust',
        stargazers_count: 7,
        forks_count: 1,
        open_issues_count: 1,
        private: false,
        archived: false,
        fork: false,
        pushed_at: '2026-11-30T09:00:00Z',
        html_url: 'https://github.com/pavlo-ontwikkelaar/open-hulp',
        default_branch: 'main',
      },
    ],
    'GET /search/issues': (url: string) => {
      if (url.includes('is%3Apr')) {
        return {
          total_count: 1,
          items: [
            {
              number: 42,
              title: 'Інтеграція робочого простору GitHub',
              state: 'open',
              pull_request: { url: 'https://api.github.com/repos/pavlo-ontwikkelaar/mijn-ruimte-kern/pulls/42' },
              draft: false,
              user: { login: 'collega-dev' },
              comments: 2,
              labels: [{ name: 'пріоритет', color: '0ea5e9' }],
              updated_at: '2026-12-01T11:30:00Z',
              html_url: 'https://github.com/pavlo-ontwikkelaar/mijn-ruimte-kern/pull/42',
              repository_url: 'https://api.github.com/repos/pavlo-ontwikkelaar/mijn-ruimte-kern',
              body: 'Опис змін',
            },
          ],
        };
      }
      return {
        total_count: 1,
        items: [
          {
            number: 15,
            title: 'Перевірити мобільну верстку таблиці прав',
            state: 'open',
            draft: false,
            user: { login: 'pavlo-ontwikkelaar' },
            comments: 1,
            labels: [],
            updated_at: '2026-12-01T08:00:00Z',
            html_url: 'https://github.com/pavlo-ontwikkelaar/mijn-ruimte-kern/issues/15',
            repository_url: 'https://api.github.com/repos/pavlo-ontwikkelaar/mijn-ruimte-kern',
            body: 'Деталі завдання',
          },
        ],
      };
    },
    'GET /repos/pavlo-ontwikkelaar/mijn-ruimte-kern': {
      name: 'mijn-ruimte-kern',
      full_name: 'pavlo-ontwikkelaar/mijn-ruimte-kern',
      default_branch: 'main',
      private: true,
      permissions: { admin: true, maintain: true, push: true, triage: true, pull: true },
    },
    'GET /user/starred/pavlo-ontwikkelaar/mijn-ruimte-kern': () => new Response(null, { status: 204 }),
    'GET /repos/pavlo-ontwikkelaar/mijn-ruimte-kern/collaborators': [
      {
        login: 'pavlo-ontwikkelaar',
        avatar_url: 'https://avatars.githubusercontent.com/u/101?v=4',
        role_name: 'admin',
        permissions: { admin: true, maintain: true, push: true, triage: true, pull: true },
      },
      {
        login: 'collega-dev',
        avatar_url: 'https://avatars.githubusercontent.com/u/102?v=4',
        role_name: 'write',
        permissions: { admin: false, maintain: false, push: true, triage: true, pull: true },
      },
    ],
    'GET /repos/pavlo-ontwikkelaar/mijn-ruimte-kern/actions/runs': {
      total_count: 2,
      workflow_runs: [
        {
          id: 9001,
          name: 'Перевірка збирання',
          status: 'completed',
          conclusion: 'failure',
          head_branch: 'feature/test',
          event: 'pull_request',
          head_sha: '1111111111111111111111111111111111111111',
          updated_at: '2026-12-01T11:40:00Z',
          html_url: 'https://github.com/pavlo-ontwikkelaar/mijn-ruimte-kern/actions/runs/9001',
        },
        {
          id: 9002,
          name: 'Модульні тести',
          status: 'completed',
          conclusion: 'success',
          head_branch: 'main',
          event: 'push',
          head_sha: '2222222222222222222222222222222222222222',
          updated_at: '2026-12-01T11:20:00Z',
          html_url: 'https://github.com/pavlo-ontwikkelaar/mijn-ruimte-kern/actions/runs/9002',
        },
      ],
    },
    'GET /repos/pavlo-ontwikkelaar/mijn-ruimte-kern/commits': [
      {
        sha: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        commit: {
          message: 'Додано перевірку прав для #42 та GH-15',
          author: { name: 'Павло', date: '2026-12-01T10:15:00Z' },
        },
        author: { login: 'pavlo-ontwikkelaar' },
        html_url: 'https://github.com/pavlo-ontwikkelaar/mijn-ruimte-kern/commit/aaaaaaa',
      },
    ],
    'GET /repos/pavlo-ontwikkelaar/mijn-ruimte-kern/releases': [
      {
        id: 701,
        tag_name: 'v2.4.0',
        name: 'Випуск 2.4.0',
        body: 'Пакет mijn-ruimte.tar.gz: e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
        draft: false,
        prerelease: false,
        author: { login: 'pavlo-ontwikkelaar' },
        created_at: '2026-11-29T12:00:00Z',
        published_at: '2026-11-29T12:10:00Z',
        html_url: 'https://github.com/pavlo-ontwikkelaar/mijn-ruimte-kern/releases/tag/v2.4.0',
        assets: [
          {
            id: 88,
            name: 'mijn-ruimte.tar.gz',
            size: 1048576,
            download_count: 5,
            browser_download_url: 'https://github.com/pavlo-ontwikkelaar/mijn-ruimte-kern/releases/download/v2.4.0/mijn-ruimte.tar.gz',
            updated_at: '2026-11-29T12:10:00Z',
          },
        ],
      },
    ],
    'PATCH /repos/pavlo-ontwikkelaar/mijn-ruimte-kern/releases/701': (_u: string, init?: RequestInit) => {
      const b = JSON.parse(String(init?.body || '{}'));
      return {
        id: 701,
        tag_name: b.tag_name || 'v2.4.0',
        name: b.name || 'Випуск 2.4.0 (оновлено)',
        body: b.body || '',
        draft: Boolean(b.draft),
        prerelease: Boolean(b.prerelease),
        author: { login: 'pavlo-ontwikkelaar' },
        created_at: '2026-11-29T12:00:00Z',
        published_at: '2026-11-29T12:10:00Z',
        html_url: 'https://github.com/pavlo-ontwikkelaar/mijn-ruimte-kern/releases/tag/v2.4.0',
        assets: [],
      };
    },
    'GET /repos/pavlo-ontwikkelaar/mijn-ruimte-kern/branches/main': {
      name: 'main',
      protected: true,
      commit: {
        sha: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
        commit: {
          message: 'Базова фіксація',
          author: { name: 'Павло', date: '2026-12-01T09:00:00Z' },
          tree: { sha: 'cccccccccccccccccccccccccccccccccccccccc' },
        },
        author: { login: 'pavlo-ontwikkelaar' },
      },
    },
    'GET /repos/pavlo-ontwikkelaar/mijn-ruimte-kern/branches/feature/werk': {
      name: 'feature/werk',
      protected: false,
      commit: {
        sha: 'dddddddddddddddddddddddddddddddddddddddd',
        commit: {
          message: 'Робоча гілка',
          author: { name: 'Павло', date: '2026-12-01T11:00:00Z' },
          tree: { sha: 'eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee' },
        },
        author: { login: 'pavlo-ontwikkelaar' },
      },
    },
    'GET /repos/pavlo-ontwikkelaar/mijn-ruimte-kern/compare/main...feature/werk': {
      status: 'ahead',
      ahead_by: 2,
      behind_by: 0,
      total_commits: 2,
      commits: [
        {
          sha: 'dddddddddddddddddddddddddddddddddddddddd',
          commit: { message: 'Виправлення #15', author: { name: 'Павло', date: '2026-12-01T11:00:00Z' } },
          author: { login: 'pavlo-ontwikkelaar' },
          html_url: 'https://github.com/pavlo-ontwikkelaar/mijn-ruimte-kern/commit/ddddddd',
        },
      ],
      files: [],
    },
    'GET /repos/pavlo-ontwikkelaar/mijn-ruimte-kern/compare/v2.3.0...main': {
      status: 'ahead',
      ahead_by: 1,
      behind_by: 0,
      total_commits: 1,
      commits: [
        {
          sha: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
          commit: { message: 'Підготовка випуску (#42)', author: { name: 'Павло', date: '2026-12-01T10:00:00Z' } },
          author: { login: 'pavlo-ontwikkelaar' },
          html_url: 'https://github.com/pavlo-ontwikkelaar/mijn-ruimte-kern/commit/bbbbbbb',
        },
      ],
      files: [{ filename: 'src/GitHubWeergave.tsx', additions: 50, deletions: 4 }],
    },
    'GET /repos/pavlo-ontwikkelaar/mijn-ruimte-kern/pulls': [
      {
        number: 42,
        title: 'Інтеграція робочого простору GitHub',
        draft: false,
        base: { ref: 'main' },
        html_url: 'https://github.com/pavlo-ontwikkelaar/mijn-ruimte-kern/pull/42',
      },
    ],
    'GET /repos/pavlo-ontwikkelaar/mijn-ruimte-kern/contents/docs/oud.md': {
      name: 'oud.md',
      path: 'docs/oud.md',
      sha: 'ffffffffffffffffffffffffffffffffffffffff',
      size: 24,
    },
    'GET /repos/pavlo-ontwikkelaar/mijn-ruimte-kern/contents/docs/nieuw.md': () =>
      new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 }),
    'POST /repos/pavlo-ontwikkelaar/mijn-ruimte-kern/git/trees': {
      sha: '1212121212121212121212121212121212121212',
    },
    'POST /repos/pavlo-ontwikkelaar/mijn-ruimte-kern/git/commits': {
      sha: '3434343434343434343434343434343434343434',
    },
    'POST /repos/pavlo-ontwikkelaar/mijn-ruimte-kern/git/refs': {
      ref: 'refs/heads/feature/hernoem-doc',
      object: { sha: '3434343434343434343434343434343434343434' },
    },
    'POST /repos/pavlo-ontwikkelaar/mijn-ruimte-kern/pulls': {
      number: 43,
      html_url: 'https://github.com/pavlo-ontwikkelaar/mijn-ruimte-kern/pull/43',
    },
    'GET /repos/pavlo-ontwikkelaar/mijn-ruimte-kern/milestones': [
      {
        number: 1,
        title: 'Етап 1 · Ядро',
        description: 'Повна інтеграція',
        state: 'open',
        due_on: '2026-12-15T00:00:00Z',
        open_issues: 2,
        closed_issues: 5,
        html_url: 'https://github.com/pavlo-ontwikkelaar/mijn-ruimte-kern/milestone/1',
      },
    ],
    'POST /repos/pavlo-ontwikkelaar/mijn-ruimte-kern/milestones': (_u: string, init?: RequestInit) => {
      const b = JSON.parse(String(init?.body || '{}'));
      return {
        number: 2,
        title: b.title,
        description: b.description || '',
        state: 'open',
        due_on: b.due_on || null,
        open_issues: 0,
        closed_issues: 0,
        html_url: 'https://github.com/pavlo-ontwikkelaar/mijn-ruimte-kern/milestone/2',
      };
    },
    'GET /repos/pavlo-ontwikkelaar/mijn-ruimte-kern/issues': [
      {
        number: 15,
        title: 'Перевірити мобільну верстку таблиці прав',
        state: 'open',
        user: { login: 'pavlo-ontwikkelaar' },
        labels: [{ name: 'пріоритет', color: '0ea5e9' }],
        comments: 1,
        updated_at: '2026-12-01T08:00:00Z',
        html_url: 'https://github.com/pavlo-ontwikkelaar/mijn-ruimte-kern/issues/15',
        body: 'Опис',
      },
    ],
    'GET /repos/pavlo-ontwikkelaar/mijn-ruimte-kern/pulls/42': {
      number: 42,
      title: 'Інтеграція робочого простору GitHub',
      state: 'open',
      draft: false,
      head: { sha: '9999999999999999999999999999999999999999', ref: 'feature/github-001' },
      base: { ref: 'main' },
      html_url: 'https://github.com/pavlo-ontwikkelaar/mijn-ruimte-kern/pull/42',
    },
    'PATCH /repos/pavlo-ontwikkelaar/mijn-ruimte-kern/pulls/42': (_u: string, init?: RequestInit) => {
      const b = JSON.parse(String(init?.body || '{}'));
      return {
        number: 42,
        title: b.title || 'Інтеграція робочого простору GitHub',
        state: b.state || 'open',
        html_url: 'https://github.com/pavlo-ontwikkelaar/mijn-ruimte-kern/pull/42',
      };
    },
    'POST /repos/pavlo-ontwikkelaar/mijn-ruimte-kern/pulls/42/requested_reviewers': {
      requested_reviewers: [{ login: 'collega-dev' }],
    },
    'GET /repos/pavlo-ontwikkelaar/mijn-ruimte-kern/pulls/42/comments': [
      {
        id: 501,
        path: 'src/GitHubWeergave.tsx',
        line: 120,
        original_line: 118,
        side: 'RIGHT',
        body: 'Варто перевірити мобільний перенос рядків.',
        user: { login: 'collega-dev' },
        created_at: '2026-12-01T11:10:00Z',
        html_url: 'https://github.com/pavlo-ontwikkelaar/mijn-ruimte-kern/pull/42#discussion_r501',
      },
    ],
    'POST /repos/pavlo-ontwikkelaar/mijn-ruimte-kern/pulls/42/comments': (_u: string, init?: RequestInit) => {
      const b = JSON.parse(String(init?.body || '{}'));
      return {
        id: 502,
        path: b.path,
        line: b.line,
        side: b.side || 'RIGHT',
        body: b.body,
        user: { login: 'pavlo-ontwikkelaar' },
        created_at: '2026-12-01T12:00:00Z',
        html_url: 'https://github.com/pavlo-ontwikkelaar/mijn-ruimte-kern/pull/42#discussion_r502',
      };
    },
    'POST /graphql': (_u: string, init?: RequestInit) => {
      const payload = JSON.parse(String(init?.body || '{}'));
      const q = String(payload.query || '');
      const vars = payload.variables || {};
      if (opties.graphqlHandler) {
        const custom = opties.graphqlHandler(q, vars);
        if (custom !== undefined) return custom;
      }
      if (q.includes('pullRequest(number:')) {
        return { data: { repository: { pullRequest: { id: 'PR_kwDO_test42', isDraft: false } } } };
      }
      if (q.includes('convertPullRequestToDraft') || q.includes('markPullRequestReadyForReview')) {
        return { data: { convertPullRequestToDraft: { pullRequest: { isDraft: true } }, markPullRequestReadyForReview: { pullRequest: { isDraft: false } } } };
      }
      if (q.includes('enablePullRequestAutoMerge') || q.includes('disablePullRequestAutoMerge')) {
        return { data: { enablePullRequestAutoMerge: { pullRequest: { number: 42 } }, disablePullRequestAutoMerge: { pullRequest: { number: 42 } } } };
      }
      if (q.includes('... on ProjectV2')) {
        return {
          data: {
            node: {
              id: 'PVT_kwDO_proj1',
              number: 3,
              title: 'Дорожня карта Плющ',
              shortDescription: 'Планування випусків екосистеми',
              closed: false,
              url: 'https://github.com/users/pavlo-ontwikkelaar/projects/3',
              updatedAt: '2026-12-01T11:00:00Z',
              fields: {
                nodes: [
                  {
                    id: 'PVTF_status',
                    name: 'Status',
                    dataType: 'SINGLE_SELECT',
                    options: [
                      { id: 'OPT_todo', name: 'У черзі' },
                      { id: 'OPT_doing', name: 'У роботі' },
                      { id: 'OPT_done', name: 'Готово' },
                    ],
                  },
                  {
                    id: 'PVTF_datum',
                    name: 'Строк',
                    dataType: 'DATE',
                  },
                ],
              },
              items: {
                nodes: [
                  {
                    id: 'PVTI_item1',
                    type: 'PULL_REQUEST',
                    fieldValues: {
                      nodes: [
                        { name: 'У роботі', optionId: 'OPT_doing', field: { id: 'PVTF_status', name: 'Status' } },
                        { date: '2026-12-10', field: { id: 'PVTF_datum', name: 'Строк' } },
                      ],
                    },
                    content: {
                      id: 'PR_kwDO_test42',
                      number: 42,
                      title: 'Інтеграція робочого простору GitHub',
                      state: 'OPEN',
                      url: 'https://github.com/pavlo-ontwikkelaar/mijn-ruimte-kern/pull/42',
                      repository: { nameWithOwner: 'pavlo-ontwikkelaar/mijn-ruimte-kern' },
                      assignees: { nodes: [{ login: 'pavlo-ontwikkelaar' }] },
                      labels: { nodes: [{ name: 'пріоритет' }] },
                    },
                  },
                ],
              },
            },
          },
        };
      }
      if (q.includes('updateProjectV2ItemFieldValue')) {
        return { data: { updateProjectV2ItemFieldValue: { projectV2Item: { id: vars.itemId } } } };
      }
      if (q.includes('issueOrPullRequest(number:')) {
        return { data: { repository: { issueOrPullRequest: { id: 'I_kwDO_issue15' } } } };
      }
      if (q.includes('addProjectV2ItemById')) {
        return { data: { addProjectV2ItemById: { item: { id: 'PVTI_nieuw15' } } } };
      }
      return { data: {} };
    },
  };

  const fn = (async (urlIn: string, init?: RequestInit) => {
    const url = String(urlIn);
    const method = (init?.method || 'GET').toUpperCase();
    const body = typeof init?.body === 'string' && init.body ? JSON.parse(init.body) : undefined;
    aanroepen.push({ url, method, body });

    const padMetQuery = url.replace('https://api.github.com', '');
    const padZonderQuery = padMetQuery.split('?')[0];
    const sleutel =
      Object.keys(antwoorden).find((k) => k === `${method} ${padMetQuery}`) ||
      Object.keys(antwoorden).find((k) => k === `${method} ${padZonderQuery}`) ||
      Object.keys(antwoorden).find((k) => k === padMetQuery || k === padZonderQuery);

    if (!sleutel) return new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 });
    const ruw = antwoorden[sleutel];
    const uit = typeof ruw === 'function' ? (ruw as any)(url, init) : ruw;
    if (uit instanceof Response) return uit;
    if (uit === null) return new Response(null, { status: 204 });
    return new Response(JSON.stringify(uit), {
      status: 200,
      headers: { 'x-ratelimit-remaining': '4980', 'x-ratelimit-reset': '1800000000' },
    });
  }) as unknown as typeof fetch;

  setGithubDeps({ fetch: fn, token: async () => 'gho_kunstmatig_test_001' });
  return aanroepen;
}

export async function main(): Promise<number> {
  const { check, einde } = checker('github-001-integratie-werkruimte');

  // ------------------------------------------------------------------
  // 1. Міграція 0348, права ролей та прапорець функції (VLAG-001)
  // ------------------------------------------------------------------
  const mig0348 = readFileSync('migrations/0348_github_werkruimte_volledig.sql', 'utf8');
  const rechtenSql = readFileSync('migrations/rechten.sql', 'utf8');
  check(
    'міграція 0348 створює всі 3 таблиці GITHUB-001 із примусовим RLS (ENABLE + FORCE ROW LEVEL SECURITY) та закріплена у rechten.sql',
    ['github_account_profielen', 'github_agenda_koppelingen', 'github_mail_koppelingen'].every(
      (tbl) =>
        mig0348.includes(`app.${tbl}`) &&
        new RegExp(`ALTER TABLE app\\.${tbl} ENABLE ROW LEVEL SECURITY`).test(mig0348) &&
        new RegExp(`ALTER TABLE app\\.${tbl} FORCE ROW LEVEL SECURITY`).test(mig0348) &&
        rechtenSql.includes(`app.${tbl}`),
    ),
  );

  const vlagDef = VLAG_UITLEG[GITHUB_VOLLEDIG_VLAG];
  check(
    'прапорець github-werkruimte-volledig зареєстрований у VLAG_UITLEG двома мовами і вставлений у міграцію 0348 зі станом false',
    Boolean(vlagDef && vlagDef.naam[0].length > 10 && vlagDef.naam[1].length > 10 && mig0348.includes("'github-werkruimte-volledig'") && mig0348.includes('false, false')),
  );

  // ------------------------------------------------------------------
  // 2. Спільні контракти: глибокі посилання, очищення та 7-рівнева матриця прав
  // ------------------------------------------------------------------
  const diepPr = bouwGithubDiepeLink({
    githubHost: 'github.voorbeeld.ua',
    afdeling: 'pulls',
    repo: 'pavlo-ontwikkelaar/mijn-ruimte-kern',
    nummer: 42,
  });
  const diepCode = bouwGithubDiepeLink({
    githubHost: 'github.voorbeeld.ua',
    afdeling: 'code',
    repo: 'pavlo-ontwikkelaar/mijn-ruimte-kern',
    tak: 'feature/werk',
    pad: '../geheim/sleutel',
  });
  check(
    'bouwGithubDiepeLink будує чисті глибокі посилання на /samenvoegingen і відкидає небезпечні шляхи traversal',
    diepPr === 'https://github.voorbeeld.ua/samenvoegingen?repo=pavlo-ontwikkelaar%2Fmijn-ruimte-kern&nr=42' &&
      diepCode === 'https://github.voorbeeld.ua/code?repo=pavlo-ontwikkelaar%2Fmijn-ruimte-kern&tak=feature%2Fwerk',
    `${diepPr} | ${diepCode}`,
  );

  const nrs = haalVerwijzingenUitTekst('Виправлено #42, закрито GH-15 та пов’язано pavlo/kern#108 (#42 дубль)');
  check(
    'haalVerwijzingenUitTekst витягує унікальні номери задач і запитів на злиття без дублікатів',
    JSON.stringify(nrs) === '[42,15,108]',
    JSON.stringify(nrs),
  );

  check(
    'classificeerGithubMailMelding розрізняє типи поштових сповіщень GitHub',
    classificeerGithubMailMelding('[repo] Review requested on PR #42', 'notifications@github.com') === 'review' &&
      classificeerGithubMailMelding('[repo] Run failed: CI - main', 'notifications@github.com') === 'ci' &&
      classificeerGithubMailMelding('[repo] Release v2.4.0', 'notifications@github.com') === 'release' &&
      classificeerGithubMailMelding('Re: [repo] Fix bug (PR #19)', 'notifications@github.com') === 'pull',
  );

  const nepToken = 'ghp_' + 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6';
  const geschoond = reinigOnvertrouwdeGithubTekst(`Зовнішній коментар із випадковим маркером ${nepToken} та нуль-байтом\u0000.`);
  check(
    'reinigOnvertrouwdeGithubTekst маскує випадкові секрети й видаляє нульові байти перед передаванням у контекст ШІ',
    !geschoond.includes(nepToken) && geschoond.includes('[ПРИХОВАНО_ТАЄМНИЦЮ]') && !geschoond.includes('\u0000'),
  );

  const matrixVol = bouwGithubToestemmingenMatrix({
    gekoppeld: true,
    ruimte: 'prive',
    via: 'oauth',
    scopes: ['repo'],
    toegestaneRepos: ['pavlo-ontwikkelaar/mijn-ruimte-kern'],
    aiLezenActief: true,
    aiSchrijvenActief: true,
    browserActief: false,
    apparatenAantal: 2,
    isBeheerder: true,
    sleutelVerlooptBinnenkort: true,
  });
  const aiRij = matrixVol.rijen.find((r) => r.laag === 'ai');
  check(
    'bouwGithubToestemmingenMatrix формує всі 7 рівнів прав, забороняє ШІ самостійне злиття та пояснює відсутні дозволи (read:org, read:project, termijn)',
    matrixVol.rijen.length === 7 &&
      aiRij?.rechten.samenvoegen === 'geweigerd' &&
      aiRij?.rechten.schrijven === 'met_bevestiging' &&
      matrixVol.ontbrekend.some((o) => o.code === 'read:org') &&
      matrixVol.ontbrekend.some((o) => o.code === 'read:project') &&
      matrixVol.ontbrekend.some((o) => o.code === 'termijn'),
  );

  // ------------------------------------------------------------------
  // 3. Серверні операції з PostgreSQL та імітатором GitHub REST / GraphQL
  // ------------------------------------------------------------------
  installeerNepGithub();
  try {
    const gebruikerA = 'gebruiker_gh001_a';
    const gebruikerB = 'gebruiker_gh001_b';
    const wiePrive = { userId: gebruikerA, ruimte: 'prive' as const };
    const wieTech = { userId: gebruikerA, ruimte: 'technisch' as const };
    const wieAnder = { userId: gebruikerB, ruimte: 'prive' as const };

    const heeftDb = Boolean(process.env.DATABASE_URL || process.env.DATABASE_URL_SYSTEM);
    if (heeftDb) {
      const bewaarPrive = await ghAccountProfielBewaren(wiePrive);
      await ghToegestaneReposOpslaan(wiePrive, ['pavlo-ontwikkelaar/mijn-ruimte-kern']);
      const lijstPrive = await ghAccountProfielenOverzicht(wiePrive, { isBeheerder: false });
      const lijstTech = await ghAccountProfielenOverzicht(wieTech, { isBeheerder: false });
      const lijstAnder = await ghAccountProfielenOverzicht(wieAnder, { isBeheerder: false });

      check(
        'профілі облікових записів і білий список дозволених сховищ суворо ізольовані між особистим (prive), технічним (technisch) просторами та різними користувачами (RLS)',
        bewaarPrive.ok &&
          lijstPrive.ok &&
          lijstPrive.data.profielen.length === 1 &&
          JSON.stringify(lijstPrive.data.toegestaneRepos) === '["pavlo-ontwikkelaar/mijn-ruimte-kern"]' &&
          lijstTech.ok &&
          lijstTech.data.profielen.length === 0 &&
          lijstAnder.ok &&
          lijstAnder.data.profielen.length === 0,
      );

      const toegestaanKern = await isRepoToegestaanInRuimte(wiePrive, 'pavlo-ontwikkelaar/mijn-ruimte-kern');
      const geweigerdAndere = await isRepoToegestaanInRuimte(wiePrive, 'pavlo-ontwikkelaar/open-hulp');
      const toegestaanInTech = await isRepoToegestaanInRuimte(wieTech, 'pavlo-ontwikkelaar/open-hulp');
      check(
        'білий список сховищ блокує сторонні сховища в особистому просторі, не обмежуючи ізольований технічний простір',
        toegestaanKern === true && geweigerdAndere === false && toegestaanInTech === true,
      );

      // Живий робочий контекст ШІ (app.ai_gedeelde_context) з ізоляцією просторів
      const syncPrive = await ghAiWerkcontextSync(wiePrive, {
        afdeling: 'pulls',
        repo: 'pavlo-ontwikkelaar/mijn-ruimte-kern',
        tak: 'feature/github-001',
        samenvoegingNummer: 42,
        samenvoegingTitel: 'Інтеграція робочого простору GitHub',
        mislukteControles: ['Перевірка збирання'],
      });
      const leesPriveCtx = await ghAiWerkcontextLezen(wiePrive, 'pavlo-ontwikkelaar/mijn-ruimte-kern');
      const leesTechCtx = await ghAiWerkcontextLezen(wieTech, 'pavlo-ontwikkelaar/mijn-ruimte-kern');
      check(
        'живий робочий контекст ШІ (github-actieve-werkruimte) зберігає відкритий PR і збійні перевірки тільки у власному просторі користувача',
        syncPrive.ok &&
          leesPriveCtx.ok &&
          Array.isArray(leesPriveCtx.data.items) &&
          leesPriveCtx.data.items.some(
            (it: any) =>
              it.sleutel === 'github-actieve-werkruimte' &&
              String(it.inhoud).includes('#42') &&
              String(it.inhoud).includes('Перевірка збирання'),
          ) &&
          leesTechCtx.ok &&
          Array.isArray(leesTechCtx.data.items) &&
          leesTechCtx.data.items.length === 0,
      );

      // Прибираємо білий список і тестовий профіль, щоб перевірити решту операцій
      await ghToegestaneReposOpslaan(wiePrive, []);
      await ghAccountProfielVerwijderen(wiePrive, bewaarPrive.data.profiel.id);
    }

    // Головний живий огляд робочого простору
    const overzicht = await ghWerkruimteVolledigOverzicht(wiePrive, 'pavlo-ontwikkelaar/mijn-ruimte-kern');
    check(
      'ghWerkruimteVolledigOverzicht збирає живі відкриті злиття, задачі, збійні перевірки, фіксації змін і випуски з реальних джерел',
      overzicht.ok &&
        overzicht.data.connected === true &&
        overzicht.data.openPulls.length === 1 &&
        overzicht.data.openIssues.length === 1 &&
        overzicht.data.controlesSamenvatting.mislukt === 1 &&
        overzicht.data.aandacht.some((a: any) => a.soort === 'ci_mislukt') &&
        overzicht.data.aandacht.some((a: any) => a.soort === 'beoordeling_gevraagd') &&
        overzicht.data.recentCommits[0]?.verwijzingen?.includes(42),
    );

    // Учасники й реальна зірочка сховища
    const collab = await ghRepoSamenwerking(wiePrive, 'pavlo-ontwikkelaar/mijn-ruimte-kern');
    check(
      'ghRepoSamenwerking повертає справжній стан зірочки, рівень прав та перелік учасників сховища',
      collab.ok &&
        collab.data.starred === true &&
        collab.data.permissions.admin === true &&
        collab.data.deelnemers.length === 2,
    );

    // Історія файла, статус гілки та захист захищених гілок і конвеєрів при перейменуванні
    const gesch = await ghBestandGeschiedenis(wiePrive, 'pavlo-ontwikkelaar/mijn-ruimte-kern', {
      path: 'docs/oud.md',
      ref: 'main',
    });
    const takSt = await ghTakStatus(wiePrive, 'pavlo-ontwikkelaar/mijn-ruimte-kern', {
      branch: 'feature/werk',
      base: 'main',
    });
    check(
      'ghBestandGeschiedenis і ghTakStatus повертають історію фіксацій та випередження/відставання гілки разом із відкритими PR',
      gesch.ok &&
        gesch.data.commits.length === 1 &&
        takSt.ok &&
        takSt.data.aheadBy === 2 &&
        takSt.data.openSamenvoegingen.length === 1,
    );

    const hernoemBeschermd = await ghBestandHernoemen(wiePrive, 'pavlo-ontwikkelaar/mijn-ruimte-kern', {
      oldPath: 'docs/oud.md',
      newPath: 'docs/nieuw.md',
      branch: 'main',
    });
    const hernoemWorkflow = await ghBestandHernoemen(wiePrive, 'pavlo-ontwikkelaar/mijn-ruimte-kern', {
      oldPath: 'docs/oud.md',
      newPath: '.github/workflows/gevaar.yml',
      branch: 'feature/werk',
    });
    const hernoemViaTak = await ghBestandHernoemen(wiePrive, 'pavlo-ontwikkelaar/mijn-ruimte-kern', {
      oldPath: 'docs/oud.md',
      newPath: 'docs/nieuw.md',
      branch: 'main',
      newBranch: 'feature/hernoem-doc',
      openPr: true,
    });
    check(
      'ghBestandHernoemen блокує пряму зміну захищеної гілки та .github/workflows, але безпечно виконує атомарне перейменування через нову гілку й PR',
      !hernoemBeschermd.ok &&
        hernoemBeschermd.error === 'GITHUB_BESCHERMDE_TAK_VERBODEN' &&
        !hernoemWorkflow.ok &&
        hernoemWorkflow.error === 'GITHUB_WERKSTROOM_PAD_BESCHERMD' &&
        hernoemViaTak.ok &&
        hernoemViaTak.data.tak === 'feature/hernoem-doc' &&
        hernoemViaTak.data.pullRequest?.number === 43,
    );

    // Етапи (milestones) та фільтри задач
    const mijlLijst = await ghMijlpalenLijst(wiePrive, 'pavlo-ontwikkelaar/mijn-ruimte-kern', 'open');
    const mijlNieuw = await ghMijlpaalOpslaan(wiePrive, 'pavlo-ontwikkelaar/mijn-ruimte-kern', {
      title: 'Етап 2 · Випуск',
      dueOn: '2026-12-25',
    });
    const zakenFilter = await ghZakenGefilterd(wiePrive, 'pavlo-ontwikkelaar/mijn-ruimte-kern', {
      state: 'open',
      labels: 'пріоритет',
    });
    check(
      'етапи (milestones) та розширене фільтрування задач працюють коректно',
      mijlLijst.ok && mijlLijst.data.milestones.length === 1 && mijlNieuw.ok && mijlNieuw.data.milestone.number === 2 && zakenFilter.ok && zakenFilter.data.items.length === 1,
    );

    // Повний цикл запитів на злиття (/samenvoegingen)
    const prUpd = await ghSamenvoegingBijwerken(wiePrive, 'pavlo-ontwikkelaar/mijn-ruimte-kern', 42, {
      title: 'Інтеграція робочого простору GitHub (перевірено)',
    });
    const prDraft = await ghSamenvoegingDraftWisselen(wiePrive, 'pavlo-ontwikkelaar/mijn-ruimte-kern', 42, true);
    const prRev = await ghSamenvoegingBeoordelaars(wiePrive, 'pavlo-ontwikkelaar/mijn-ruimte-kern', 42, {
      reviewers: ['collega-dev'],
    });
    const prInlineLijst = await ghSamenvoegingInlineReacties(wiePrive, 'pavlo-ontwikkelaar/mijn-ruimte-kern', 42);
    const prInlineNieuw = await ghSamenvoegingInlineReactieMaken(wiePrive, 'pavlo-ontwikkelaar/mijn-ruimte-kern', 42, {
      path: 'src/GitHubWeergave.tsx',
      line: 125,
      commitId: '9999999999999999999999999999999999999999',
      body: 'Виправлено у новій фіксації.',
    });
    const prAutoGeweigerd = await ghSamenvoegingAutoMerge(wiePrive, 'pavlo-ontwikkelaar/mijn-ruimte-kern', 42, {
      actief: true,
      mergeMethod: 'SQUASH',
    });
    const prAuto = await ghSamenvoegingAutoMerge(wiePrive, 'pavlo-ontwikkelaar/mijn-ruimte-kern', 42, {
      actief: true,
      bevestigd: true,
      mergeMethod: 'SQUASH',
    });
    check(
      'розширені операції запитів на злиття (/samenvoegingen) підтримують редагування, чернетку, рецензентів, рядкові коментарі до коду та автозлиття з обов’язковим підтвердженням',
      prUpd.ok &&
        prDraft.ok &&
        prDraft.data.draft === true &&
        prRev.ok &&
        prRev.data.requestedReviewers.includes('collega-dev') &&
        prInlineLijst.ok &&
        prInlineLijst.data.comments.length === 1 &&
        prInlineNieuw.ok &&
        prInlineNieuw.data.comment.id === 502 &&
        !prAutoGeweigerd.ok &&
        prAutoGeweigerd.error === 'GITHUB_BEVESTIGING_VEREIST' &&
        prAuto.ok &&
        prAuto.data.ingeschakeld === true,
    );

    // Дошки й таблиці GitHub Projects v2
    const projDet = await ghProjectV2Detail(wiePrive, 'PVT_kwDO_proj1');
    const projUpd = await ghProjectV2ItemVeldBijwerken(wiePrive, {
      projectId: 'PVT_kwDO_proj1',
      itemId: 'PVTI_item1',
      fieldId: 'PVTF_status',
      singleSelectOptionId: 'OPT_done',
    });
    const projAdd = await ghProjectV2ItemToevoegen(wiePrive, {
      projectId: 'PVT_kwDO_proj1',
      repo: 'pavlo-ontwikkelaar/mijn-ruimte-kern',
      number: 15,
    });
    check(
      'інтеграція GitHub Projects v2 читає поля й елементи дошки, оновлює статус та додає об’єкти зі сховища',
      projDet.ok &&
        projDet.data.project.items.length === 1 &&
        projDet.data.project.items[0].status === 'У роботі' &&
        projUpd.ok &&
        projAdd.ok &&
        projAdd.data.itemId === 'PVTI_nieuw15',
    );

    // Випуски та примітки з SHA-256
    const relUpd = await ghUitgaveBijwerken(wiePrive, 'pavlo-ontwikkelaar/mijn-ruimte-kern', 701, {
      name: 'Випуск 2.4.0 · Підтверджено',
      draft: false,
    });
    const relNotes = await ghUitgaveNotitiesContext(wiePrive, 'pavlo-ontwikkelaar/mijn-ruimte-kern', {
      tagName: 'v2.4.0',
      previousTag: 'v2.3.0',
      targetCommitish: 'main',
    });
    check(
      'редагування випусків та підготовка контексту приміток до випуску з витягом пов’язаних номерів (#42) працюють коректно',
      relUpd.ok &&
        relNotes.ok &&
        relNotes.data.bron === 'compare_commits' &&
        relNotes.data.body.includes('v2.4.0') &&
        relNotes.data.body.includes('#42'),
    );

    // Ланцюжок з'єднувачів та адміністративний нагляд
    const keten = await ghConnectorenOverzicht(wiePrive);
    check(
      'ghConnectorenOverzicht повертає 5-крокову ієрархію з’єднувачів та адресу офіційного сервера MCP GitHub',
      keten.ok &&
        keten.data.volgorde.length === 5 &&
        Array.isArray(keten.data.witteLijstHosts) &&
        keten.data.standaardMcpUrl === 'https://api.githubcopilot.com/mcp/x/all',
    );

    if (heeftDb) {
      const admin = await ghAdminOverzicht(gebruikerA);
      const adminJson = JSON.stringify(admin);
      check(
        'ghAdminOverzicht повертає статистику просторів і журнал аудиту без жодного витоку зашифрованих ключів чи маркерів',
        typeof admin.observedAt === 'number' &&
          Boolean(admin.beschikbaarheid) &&
          !adminJson.includes('tokenZegel') &&
          !adminJson.includes('gho_'),
      );
    }
  } finally {
    setGithubDeps(null);
  }

  // ------------------------------------------------------------------
  // 4. Перевірка 12 інструментів ШІ робочого простору GitHub та меж підтвердження
  // ------------------------------------------------------------------
  const alleGhTools = [...GITHUB_WERKRUIMTE_TOOL_NAMEN, ...GITHUB_VOLLEDIG_TOOL_NAMEN];
  const v2Map = new Map(V2_OPTIES.map((o) => [o.intern || o.id, o]));

  const schrijfTools = ['github_save_file', 'github_sync_mirror', 'github_review_pull', 'github_prepare_release'];
  const leesTools = [
    'github_list_branches',
    'github_list_tree',
    'github_read_file',
    'github_compare',
    'github_list_releases',
    'github_pull_detail',
    'github_issue_detail',
    'github_release_notes_context',
  ];

  check(
    'усі 12 інструментів ШІ робочого простору GitHub зареєстровані в site-hulpmiddelen, ai-toegang і connector-v2 двома мовами, а кожен інструмент запису вимагає підтвердження людини',
    alleGhTools.length === 12 &&
      alleGhTools.every((naam) => SITE_TOOL_BY_NAME.has(naam) && v2Map.has(naam) && Boolean(scopeVoorTool(naam))) &&
      leesTools.every((naam) => scopeVoorTool(naam) === 'github.read' && SITE_TOOL_BY_NAME.get(naam)?.write === false && v2Map.get(naam)?.soort === 'lezen') &&
      schrijfTools.every((naam) => scopeVoorTool(naam) === 'github.write' && SITE_TOOL_BY_NAME.get(naam)?.write === true && v2Map.get(naam)?.soort === 'schrijven') &&
      !SITE_TOOL_BY_NAME.has('github_merge_pull'),
  );

  // ------------------------------------------------------------------
  // 5. Навик github-workspace-engineer, відсутність console/password та мовна чистота
  // ------------------------------------------------------------------
  const skillPad = '.agents/skills/github-workspace-engineer/SKILL.md';
  const catalogusJson = JSON.parse(readFileSync('scripts/vaardigheden/catalogus.json', 'utf8'));
  check(
    'спільний навик github-workspace-engineer створений двома мовами та зареєстрований у scripts/vaardigheden/catalogus.json',
    existsSync(skillPad) &&
      readFileSync(skillPad, 'utf8').includes('## Українська (`uk`)') &&
      readFileSync(skillPad, 'utf8').includes('## Nederlands (`nl`)') &&
      Array.isArray(catalogusJson.vaardigheden) &&
      catalogusJson.vaardigheden.some((v: any) => v.naam === 'github-workspace-engineer'),
  );

  const bestandenOmTeToetsen = [
    'migrations/0348_github_werkruimte_volledig.sql',
    'shared/github-koppeling.ts',
    'shared/github-werkruimte.ts',
    'backend/github-werkruimte.ts',
    'backend/github-werkruimte-uitbreiding.ts',
    'backend/github-bruggen.ts',
    'src/GitHubWeergave.tsx',
    'src/github-weergave.css',
    'src/github/github-client.tsx',
    'src/github/GithubAiEnBruggenPaneel.tsx',
    'src/github/CodeEnBewerkerPaneel.tsx',
    'src/github/ZakenEnSamenvoegingenPaneel.tsx',
    'src/github/ActiesEnUitgavenPaneel.tsx',
    'src/integraties/GithubBeheerPaneel.tsx',
    '.agents/skills/github-workspace-engineer/SKILL.md',
  ];

  const geenConsoleOfWachtwoord = bestandenOmTeToetsen.every((pad) => {
    const inhoud = readFileSync(pad, 'utf8');
    return !/console\.(log|info|warn|error|debug)/.test(inhoud) && !/type=['"]password['"]/.test(inhoud);
  });
  const geenVerbodenLetters = bestandenOmTeToetsen.every((pad) => !VERBODEN_LETTERS.test(readFileSync(pad, 'utf8')));

  check(
    'жоден файл контуру GITHUB-001 не містить console.*, полів password або заборонених літер [ЁёЪъЫыЭэ]',
    geenConsoleOfWachtwoord && geenVerbodenLetters,
  );

  return einde();
}
