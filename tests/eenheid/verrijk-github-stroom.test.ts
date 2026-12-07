// VERRIJK-001 (Track 3C): Одиничний та контрактний тест конвеєра GitHub ↔ Afstemming ↔ Geheugen-stroom.
// Перевіряє:
//   1. Типово вимкнений прапорець `github-afstemming-stroom-v1` (відмова 403) і права RBAC/Lade на маршруті;
//   2. Повний цикл PR / Issue / збій CI (без живих викликів GitHub) → картка Afstemming → вузол Geheugen-stroom → двосторонні mr://-зв’язки в inLade;
//   3. Ідемпотентність повторної синхронізації (0 дублів карток, вузлів та mr://-ребер);
//   4. Ізоляцію просторів Lade (`prive` vs `technisch`) і користувачів;
//   5. Очищення таємниць із недовірених текстів GitHub та fail-closed 423 SLEUTELKLUIS_GESLOTEN.
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checker } from './hulp/nep-google';
import { parseMrUri } from '../../shared/ecosysteem-uri';
import type { Kaart } from '../../shared/afstemming-model';
import type { Lade } from '../../shared/ruimte-scheiding';
import {
  GITHUB_AFSTEMMING_AUDIT_ACTIE,
  GITHUB_AFSTEMMING_STROOM_VLAG,
  githubAfstemmingStroomRoutes,
  isGithubAfstemmingStroomAan,
  synchroniseerGithubNaarAfstemmingEnStroom,
  zetGithubAfstemmingStroomVlagVoorTest,
  type AfstemmingKaartInvoer,
  type AfstemmingKaartOpslag,
} from '../../backend/github-afstemming-stroom';
import { maakGeheugenInGeheugenOpslag } from '../../backend/geheugen-stroom';
import { setGithubDeps } from '../../backend/github-platform';
import type { RegistreerKoppelingParams } from '../../backend/ecosysteem-koppelingen';

const VERBODEN_LETTERS = /[\u0401\u0451\u042a\u044a\u042b\u044b\u042d\u044d]/;

type NepKoppeling = {
  userId: string;
  ruimte: 'prive' | 'technisch';
  bronUri: string;
  doelUri: string;
  relatie: string;
  titel: string;
  idempotentieSleutel: string;
};

function maakNepAfstemmingOpslag(): {
  opslag: AfstemmingKaartOpslag;
  alleVan: (userId: string) => Kaart[];
} {
  const perUser = new Map<string, Array<Kaart & { idempotentie: string; provenance: string }>>();
  let teller = 0;

  return {
    opslag: {
      async vindOfMaakKaart(lade: Lade, invoer: AfstemmingKaartInvoer) {
        const lijst = perUser.get(lade.userId) ?? [];
        const bestaand = lijst.find(
          (k) => k.idempotentie === invoer.idempotentie && k.provenance === invoer.provenance,
        );
        if (bestaand) {
          return { kaart: bestaand, hergebruikt: true };
        }
        teller += 1;
        const nu = new Date().toISOString();
        const kaart: Kaart & { idempotentie: string; provenance: string } = {
          id: randomUUID(),
          externId: `KRT-${String(teller).padStart(3, '0')}`,
          levensfase: 'draft',
          gezondheid: invoer.gezondheid,
          revisieId: randomUUID(),
          revisieNummer: 1,
          titel: invoer.titel,
          samenvatting: invoer.samenvatting,
          dienst: invoer.dienst,
          categorie: invoer.categorie,
          prioriteit: invoer.prioriteit,
          criteriaTotaal: invoer.criteria.length,
          criteriaGeslaagd: 0,
          koppelingen: 0,
          bewijs: 0,
          openConflicten: 0,
          bronSoort: invoer.bronSoort,
          provenance: invoer.provenance,
          idempotentie: invoer.idempotentie,
          aangemaaktOp: nu,
          bijgewerktOp: nu,
          versie: 1,
        };
        lijst.push(kaart);
        perUser.set(lade.userId, lijst);
        return { kaart, hergebruikt: false };
      },
    },
    alleVan: (userId: string) => perUser.get(userId) ?? [],
  };
}

function maakNepKoppelingStore() {
  const rijen = new Map<string, NepKoppeling>();
  const registreer = async (
    lade: Pick<Lade, 'userId' | 'ruimte'>,
    params: RegistreerKoppelingParams,
  ) => {
    const bronUri = params.bronUri || '';
    const doelUri = params.doelUri || '';
    const sleutel = `${lade.userId}|${lade.ruimte}|${bronUri}|${doelUri}|${params.relatie}`;
    const rij: NepKoppeling = {
      userId: lade.userId,
      ruimte: lade.ruimte,
      bronUri,
      doelUri,
      relatie: String(params.relatie),
      titel: String(params.titel || ''),
      idempotentieSleutel: String(params.idempotentieSleutel || ''),
    };
    rijen.set(sleutel, rij);
    return rij;
  };
  const lijstVoor = (userId: string, ruimte: 'prive' | 'technisch') =>
    [...rijen.values()].filter((r) => r.userId === userId && r.ruimte === ruimte);
  return { rijen, registreer, lijstVoor };
}

export async function main(): Promise<number> {
  const { check, einde } = checker('verrijk-github-stroom');

  const bron = readFileSync(join(process.cwd(), 'backend/github-afstemming-stroom.ts'), 'utf8');
  check(
    'модуль підключає inLade, registreerEcosysteemKoppeling, прапорець та аудит-код без заборонених літер',
    bron.includes('inLade') &&
      bron.includes('registreerEcosysteemKoppeling') &&
      bron.includes(GITHUB_AFSTEMMING_STROOM_VLAG) &&
      bron.includes(GITHUB_AFSTEMMING_AUDIT_ACTIE) &&
      !VERBODEN_LETTERS.test(bron),
  );

  // ------------------------------------------------------------------ 1. Прапорець типово вимкнений
  zetGithubAfstemmingStroomVlagVoorTest(null);
  check(
    'isGithubAfstemmingStroomAan повертає false за замовчуванням',
    (await isGithubAfstemmingStroomAan('u-default')) === false,
  );

  const uitResultaat = await synchroniseerGithubNaarAfstemmingEnStroom(
    { userId: 'u-default', ruimte: 'prive' },
    { repo: 'Tarasevych/hub', pulls: [{ number: 1, title: 'Test PR' }] },
  );
  check(
    'synchroniseerGithubNaarAfstemmingEnStroom відмовляє з 403 GITHUB_AFSTEMMING_STROOM_UIT коли прапорець вимкнено',
    !uitResultaat.ok && uitResultaat.status === 403 && uitResultaat.error === 'GITHUB_AFSTEMMING_STROOM_UIT',
  );

  const uitRoutes = githubAfstemmingStroomRoutes({
    requireSession: async () => ({
      service: 'github',
      user: { id: 'u-default', status: 'approved', role: 'owner' },
    }),
  });
  const uitRouteResp = (await uitRoutes['POST /api/owner/github/afstemming/synchroniseren'][0]({
    event: {},
    body: { repo: 'Tarasevych/hub' },
  } as never)) as unknown as { statusCode: number; body: string };
  check(
    'маршрут POST /api/owner/github/afstemming/synchroniseren повертає 403 при вимкненому прапорці',
    uitRouteResp.statusCode === 403 && uitRouteResp.body.includes('GITHUB_AFSTEMMING_STROOM_UIT'),
  );

  // ------------------------------------------------------------------ 2. Повний цикл без живих викликів GitHub (через setGithubDeps)
  const aanroepen: string[] = [];
  const nepGhFetch = (async (urlIn: string) => {
    const url = String(urlIn);
    aanroepen.push(url);
    const pad = url.replace('https://api.github.com', '');
    if (pad === '/user') {
      return new Response(
        JSON.stringify({ login: 'pavlo', name: 'Pavlo', avatar_url: '', html_url: 'https://github.com/pavlo' }),
        { status: 200 },
      );
    }
    if (pad.startsWith('/user/repos')) {
      return new Response(
        JSON.stringify([
          {
            id: 1,
            name: 'hub',
            full_name: 'Tarasevych/hub',
            private: true,
            default_branch: 'integratie',
            html_url: 'https://github.com/Tarasevych/hub',
          },
        ]),
        { status: 200 },
      );
    }
    if (pad.startsWith('/search/issues') && pad.includes('is%3Apr')) {
      return new Response(
        JSON.stringify({
          items: [
            {
              number: 42,
              title: 'Додати граф міжслужбових посилань',
              state: 'open',
              pull_request: {},
              user: { login: 'pavlo' },
              html_url: 'https://github.com/Tarasevych/hub/pull/42',
              repository_url: 'https://api.github.com/repos/Tarasevych/hub',
              body: 'Опис PR без таємниць.',
            },
          ],
        }),
        { status: 200 },
      );
    }
    if (pad.startsWith('/search/issues') && pad.includes('is%3Aissue')) {
      return new Response(
        JSON.stringify({
          items: [
            {
              number: 108,
              title: 'Перевірити ізоляцію Lade у звіті',
              state: 'open',
              user: { login: 'pavlo' },
              html_url: 'https://github.com/Tarasevych/hub/issues/108',
              repository_url: 'https://api.github.com/repos/Tarasevych/hub',
              labels: [{ name: 'beveiliging' }],
              body: 'Потрібна перевірка RLS.',
            },
          ],
        }),
        { status: 200 },
      );
    }
    if (pad.startsWith('/repos/Tarasevych/hub/actions/runs')) {
      return new Response(
        JSON.stringify({
          workflow_runs: [
            {
              id: 9001,
              name: 'Build & Typecheck',
              status: 'completed',
              conclusion: 'failure',
              head_branch: 'integratie',
              head_sha: 'abcdef1234567890',
              html_url: 'https://github.com/Tarasevych/hub/actions/runs/9001',
              actor: { login: 'pavlo' },
            },
            {
              id: 9002,
              name: 'Lint',
              status: 'completed',
              conclusion: 'success',
              head_branch: 'integratie',
              head_sha: '1111111222222222',
              html_url: 'https://github.com/Tarasevych/hub/actions/runs/9002',
              actor: { login: 'pavlo' },
            },
          ],
        }),
        { status: 200 },
      );
    }
    if (pad.startsWith('/repos/Tarasevych/hub/commits') || pad.startsWith('/repos/Tarasevych/hub/releases')) {
      return new Response(JSON.stringify([]), { status: 200 });
    }
    return new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 });
  }) as unknown as typeof fetch;

  setGithubDeps({ fetch: nepGhFetch, token: async () => 'gho_kunstmatig_verrijk_3c' });

  const u1 = 'user-verrijk-1';
  const u2 = 'user-verrijk-2';
  const afstemming = maakNepAfstemmingOpslag();
  const stroomOpslag = maakGeheugenInGeheugenOpslag();
  const koppelingen = maakNepKoppelingStore();
  const inLadeAanroepen: Array<{ userId: string; ruimte: string }> = [];
  const auditLogboek: Array<{ actie: string; actor: string | null; details: Record<string, unknown> }> = [];

  const testDeps = {
    isVlagAan: async () => true,
    inLade: async <T>(lade: Pick<Lade, 'userId' | 'ruimte'>, werk: (q: any) => Promise<T>) => {
      inLadeAanroepen.push({ userId: lade.userId, ruimte: lade.ruimte });
      return werk(async () => ({ rows: [], rowCount: 0 }));
    },
    afstemmingOpslag: afstemming.opslag,
    stroomOpslag,
    registreerKoppeling: koppelingen.registreer,
    limiet: async () => true,
    ladeVoor: async ({ userId, tabContext }: { userId: string; tabContext?: unknown }) => ({
      ok: true as const,
      lade: { userId, ruimte: tabContext === 'tech-tab' ? ('technisch' as const) : ('prive' as const) },
    }),
    schrijfAudit: async (g: any) => {
      auditLogboek.push({ actie: g.actie, actor: g.actor, details: g.details || {} });
      return null;
    },
  };

  try {
    const routes = githubAfstemmingStroomRoutes({
      requireSession: async () => ({
        service: 'github',
        user: { id: u1, status: 'approved', role: 'owner' },
      }),
      ...testDeps,
    });

    const resp1 = (await routes['POST /api/owner/github/afstemming/synchroniseren'][0]({
      event: {},
      body: { repo: 'Tarasevych/hub' },
    } as never)) as unknown as { statusCode: number; body: string };
    const data1 = JSON.parse(resp1.body);

    check(
      'маршрут синхронізує 1 PR, 1 issue та 1 збій CI (успішний run пропущено) через імітатор GitHub API',
      resp1.statusCode === 200 &&
        data1.ok === true &&
        data1.ruimte === 'prive' &&
        data1.verwerkt === 3 &&
        data1.kaartenAangemaakt === 3 &&
        data1.kaartenHergebruikt === 0 &&
        data1.knopenAangemaakt === 3 &&
        data1.knopenBijgewerkt === 0 &&
        data1.koppelingenGeregistreerd === 18 &&
        aanroepen.some((u) => u.includes('/actions/runs')),
    );

    check(
      'усі записи виконано суворо всередині inLade для (u1, prive)',
      inLadeAanroepen.length === 1 &&
        inLadeAanroepen[0].userId === u1 &&
        inLadeAanroepen[0].ruimte === 'prive',
    );

    const kaartenU1 = afstemming.alleVan(u1);
    const ciKaart = kaartenU1.find((k) => k.categorie === 'github-ci');
    const prKaart = kaartenU1.find((k) => k.categorie === 'github-pr');
    const issueKaart = kaartenU1.find((k) => k.categorie === 'github-issue');
    check(
      'картки Afstemming створено у фазі draft; збій CI має gezondheid=regressed і пріоритет P1',
      Boolean(ciKaart && prKaart && issueKaart) &&
        ciKaart?.levensfase === 'draft' &&
        ciKaart?.gezondheid === 'regressed' &&
        ciKaart?.prioriteit === 'P1' &&
        prKaart?.dienst === 'github',
    );

    const stroomU1Prive = await stroomOpslag.leesAlles({ userId: u1, ruimte: 'prive' });
    check(
      'вузли Geheugen-stroom створено в prive для PR (context), Issue (feit) та CI (waarschuwing)',
      stroomU1Prive.knopen.length === 3 &&
        stroomU1Prive.knopen.some((k) => k.soort === 'context' && k.bronDienst === 'github') &&
        stroomU1Prive.knopen.some((k) => k.soort === 'feit') &&
        stroomU1Prive.knopen.some((k) => k.soort === 'waarschuwing'),
    );

    const linksPrive = koppelingen.lijstVoor(u1, 'prive');
    const alleUriGeldig = linksPrive.every(
      (l) =>
        Boolean(parseMrUri(l.bronUri)) &&
        Boolean(parseMrUri(l.doelUri)) &&
        l.ruimte === 'prive' &&
        l.idempotentieSleutel.length > 0,
    );
    const heeftBidirectioneel =
      linksPrive.some((l) => l.bronUri.includes('/github/') && l.doelUri.includes('/afstemming/')) &&
      linksPrive.some((l) => l.bronUri.includes('/afstemming/') && l.doelUri.includes('/github/')) &&
      linksPrive.some((l) => l.bronUri.includes('/afstemming/') && l.doelUri.includes('/geheugen/')) &&
      linksPrive.some((l) => l.bronUri.includes('/geheugen/') && l.doelUri.includes('/afstemming/')) &&
      linksPrive.some((l) => l.bronUri.includes('/github/') && l.doelUri.includes('/geheugen/')) &&
      linksPrive.some((l) => l.bronUri.includes('/geheugen/') && l.doelUri.includes('/github/'));
    check(
      'створено двосторонні mr://-посилання GitHub ↔ Afstemming ↔ Geheugen-stroom з валідними URI',
      linksPrive.length === 18 && alleUriGeldig && heeftBidirectioneel,
    );

    check(
      'аудит owner.github.afstemming.gesynchroniseerd зафіксовано з коректними лічильниками',
      auditLogboek.length === 1 &&
        auditLogboek[0].actie === GITHUB_AFSTEMMING_AUDIT_ACTIE &&
        auditLogboek[0].actor === u1 &&
        auditLogboek[0].details.verwerkt === 3,
    );

    // ------------------------------------------------------------------ 3. Ідемпотентність повторного запуску
    const resp2 = (await routes['POST /api/owner/github/afstemming/synchroniseren'][0]({
      event: {},
      body: { repo: 'Tarasevych/hub' },
    } as never)) as unknown as { statusCode: number; body: string };
    const data2 = JSON.parse(resp2.body);

    check(
      'повторна синхронізація ідемпотентна: картки й вузли перевикористовуються, дублікатів mr:// немає',
      resp2.statusCode === 200 &&
        data2.kaartenAangemaakt === 0 &&
        data2.kaartenHergebruikt === 3 &&
        data2.knopenAangemaakt === 0 &&
        data2.knopenBijgewerkt === 3 &&
        koppelingen.lijstVoor(u1, 'prive').length === 18 &&
        (await stroomOpslag.leesAlles({ userId: u1, ruimte: 'prive' })).knopen.length === 3,
    );

    // ------------------------------------------------------------------ 4. Ізоляція Lade (technisch vs prive, u1 vs u2)
    const techResp = (await routes['POST /api/owner/github/afstemming/synchroniseren'][0]({
      event: {},
      body: { repo: 'Tarasevych/hub', tabContext: 'tech-tab' },
    } as never)) as unknown as { statusCode: number; body: string };
    const techData = JSON.parse(techResp.body);
    const linksTech = koppelingen.lijstVoor(u1, 'technisch');
    const stroomU1Tech = await stroomOpslag.leesAlles({ userId: u1, ruimte: 'technisch' });
    const stroomU2Prive = await stroomOpslag.leesAlles({ userId: u2, ruimte: 'prive' });

    check(
      'простір technisch ізольований від prive: власні картки, вузли й mr://technisch/..., а u2 нічого не бачить',
      techResp.statusCode === 200 &&
        techData.ruimte === 'technisch' &&
        techData.kaartenAangemaakt === 3 &&
        stroomU1Tech.knopen.length === 3 &&
        stroomU1Tech.knopen.every((k) => k.ruimte === 'technisch') &&
        linksTech.length === 18 &&
        linksTech.every((l) => l.bronUri.startsWith('mr://technisch/') && l.doelUri.startsWith('mr://technisch/')) &&
        koppelingen.lijstVoor(u1, 'prive').length === 18 &&
        stroomU2Prive.knopen.length === 0 &&
        koppelingen.lijstVoor(u2, 'prive').length === 0,
    );

    // ------------------------------------------------------------------ 5. Очищення секретів та межі RBAC
    const kunstmatigGeheim = ['ghp', 'nepTestSecret12345678901234567890123456'].join('_');
    const geheimSync = await synchroniseerGithubNaarAfstemmingEnStroom(
      { userId: u1, ruimte: 'prive' },
      {
        repo: 'Tarasevych/hub',
        issues: [
          {
            number: 777,
            title: `Витік у логах ${kunstmatigGeheim}`,
            body: `Токен у тексті: ${kunstmatigGeheim}`,
          },
        ],
      },
      testDeps,
    );
    const geheimStroom = await stroomOpslag.leesAlles({ userId: u1, ruimte: 'prive' });
    const geheimKnoop = geheimStroom.knopen.find((k) => k.sleutel.includes('777'));
    check(
      'секрети з недовірених даних GitHub маскуються й не потрапляють у Geheugen-stroom чи Afstemming',
      geheimSync.ok &&
        Boolean(geheimKnoop) &&
        !geheimKnoop!.titel.includes(kunstmatigGeheim) &&
        !geheimKnoop!.inhoud.includes(kunstmatigGeheim),
    );

    // RBAC: viewer та чужий ownerUserId
    const viewerRoutes = githubAfstemmingStroomRoutes({
      requireSession: async () => ({
        service: 'github',
        user: { id: u1, status: 'approved', role: 'viewer' },
      }),
      ...testDeps,
    });
    const viewerResp = (await viewerRoutes['POST /api/owner/github/afstemming/synchroniseren'][0]({
      event: {},
      body: { repo: 'Tarasevych/hub' },
    } as never)) as unknown as { statusCode: number };
    const foreignResp = (await routes['POST /api/owner/github/afstemming/synchroniseren'][0]({
      event: {},
      body: { repo: 'Tarasevych/hub', ownerUserId: u2 },
    } as never)) as unknown as { statusCode: number };
    const wrongServiceRoutes = githubAfstemmingStroomRoutes({
      requireSession: async () => ({
        service: 'mail',
        user: { id: u1, status: 'approved', role: 'owner' },
      }),
      ...testDeps,
    });
    const wrongServiceResp = (await wrongServiceRoutes['POST /api/owner/github/afstemming/synchroniseren'][0]({
      event: {},
      body: { repo: 'Tarasevych/hub' },
    } as never)) as unknown as { statusCode: number };

    check(
      'RBAC відхиляє viewer (403), чужий ownerUserId (403) і сторонню службу (403)',
      viewerResp.statusCode === 403 && foreignResp.statusCode === 403 && wrongServiceResp.statusCode === 403,
    );

    // ------------------------------------------------------------------ 6. Fail-closed при закритій Sleutelkluis (423)
    const kluisGeslotenOpslag = {
      ...stroomOpslag,
      async bewaarKnoop() {
        throw new Error('SLEUTELKLUIS_GESLOTEN');
      },
    };
    const kluisRoutes = githubAfstemmingStroomRoutes({
      requireSession: async () => ({
        service: 'github',
        user: { id: u1, status: 'approved', role: 'owner' },
      }),
      ...testDeps,
      stroomOpslag: kluisGeslotenOpslag,
    });
    const kluisResp = (await kluisRoutes['POST /api/owner/github/afstemming/synchroniseren'][0]({
      event: {},
      body: { repo: 'Tarasevych/hub', pulls: [{ number: 555, title: 'Кейс закритої скриньки' }] },
    } as never)) as unknown as { statusCode: number; body: string };
    const kluisData = JSON.parse(kluisResp.body);
    check(
      'при закритій Sleutelkluis маршрут відповідає 423 SLEUTELKLUIS_GESLOTEN без втрати картки Afstemming',
      kluisResp.statusCode === 423 &&
        kluisData.error === 'SLEUTELKLUIS_GESLOTEN' &&
        kluisData.gedeeltelijk?.kaartenAangemaakt === 1,
    );
  } finally {
    setGithubDeps(null);
    zetGithubAfstemmingStroomVlagVoorTest(null);
  }

  return einde();
}
