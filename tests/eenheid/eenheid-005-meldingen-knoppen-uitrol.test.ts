// Регресійні випробування EENHEID-005 (вади 1–4):
//   1. Відсутність горизонтальної прокрутки та зсуву на 61 px у розгорнутому спливному сповіщенні (.canonical-notification-toast.mr-toast.expanded).
//   2. Відсутність накладання тексту в кнопках з піктограмою та прямим текстом (:has(> svg:only-child) без line-height:0).
//   3. Зупинка фонових завантажень старих/відхилених/дзеркальних оновлень, автоочищення поглинутих архівів і прибирання фантомної капсули.
//   4. Захист від повторних спливних сповіщень про давні події при перегонах prive/tech потоків і збереження справжньої мітки часу createdAt.
//   5. Дотримання Мовного закону (movnyi-zakon) і переносів рядків LF у всіх змінених файлах EENHEID-005.

import { execFileSync } from 'node:child_process';
import { createHmac, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { checker } from './hulp/nep-google';
import { taalwetOvertreding } from '../../shared/vaardigheden-ecosysteem';
import { detecteerLiveVoortgang } from '../../shared/meldingen-puls/kern';
import type { MeldingEcosysteemGebeurtenis } from '../../shared/meldingen-ecosysteem/model';
import {
  hervatbareVoorstellen,
  laatstGeladenHervatbaarVoorstel,
  type HervatVoorstel,
} from '../../shared/uitrol-hervatten';
import { getPool } from '../../server/platform/pg';
import {
  githubOntvangstInstellen,
  setUitrolGithubOntvangenDeps,
  verwerkGithubUitrolWebhook,
} from '../../backend/uitrol-github-ontvangen';
import { sluitIngehaaldeVoorstellen } from '../../backend/uitrol-goedkeuring';

const lees = (rel: string) => readFileSync(padVan(rel), 'utf8');
const padVan = (rel: string) => path.resolve(process.cwd(), rel);

const maakVoorstel = (o: Partial<HervatVoorstel> & { id: string; status: string }): HervatVoorstel => ({
  versie: '20270102-100000',
  bytes: 2048,
  sha256: 'a'.repeat(64),
  aangemaaktOp: '2027-01-02T08:00:00.000Z',
  uitkomstCode: 'INSTALLATIE_MISLUKT',
  uitkomst: null,
  pakketAanwezig: true,
  ...o,
});

export async function main(): Promise<number> {
  const { check, einde } = checker('eenheid-005-meldingen-knoppen-uitrol');

  // ---------------------------------------------------------------- 1. Вада 1: CSS спливного сповіщення без 61px переповнення
  const meldingCss = lees('src/canoniek-meldingencentrum.css');
  check(
    '1.1: .canonical-notification-toast має overflow-x:hidden і не містить широкого >div>span',
    meldingCss.includes('overflow-x:hidden;')
      && !meldingCss.includes('.canonical-notification-toast>div>span')
      && !meldingCss.includes('.canonical-notification-toast.expanded>div>span')
      && meldingCss.includes('.canonical-notification-toast>.canonical-notification-toast-tekst>.canonical-notification-toast-titel')
      && meldingCss.includes('.canonical-notification-toast.expanded>.canonical-notification-toast-tekst>.canonical-notification-toast-titel'),
  );
  check(
    '1.2: .mr-sr і close-sr використовують clip-path:inset(50%) із left:0;top:0 та не ламають темні акценти жорстким #04161d',
    meldingCss.includes('clip-path:inset(50%)')
      && meldingCss.includes('left:0;top:0')
      && !meldingCss.includes('html.theme-dark .mr-toast .mr-toast-hoofd{color:#04161d}'),
  );

  // ---------------------------------------------------------------- 2. Вада 2: Кнопки з піктограмами без line-height:0 на :has(> svg:only-child)
  const sluitCss = lees('src/platform/sluitknop.css');
  const aanmeldCss = lees('src/aanmeld-vnext/aanmeld-vnext.css');
  const catalogusTsx = lees('src/aanmeld-vnext/onderdelen/AanbiederCatalogus.tsx');
  check(
    '2.1: sluitknop.css більше не задає line-height:0 та inline-grid на :where(button, a, summary):where(:has(> svg:only-child))',
    sluitCss.includes(':where(button, a, summary):where(:has(> svg:only-child)){display:inline-flex;align-items:center;justify-content:center}')
      && !/:where\(button,\s*a,\s*summary\):where\(:has\(>\s*svg:only-child\)\)\{[^}]*line-height:\s*0/.test(sluitCss),
  );
  check(
    '2.2: AanbiederCatalogus і aanmeld-vnext.css мають безпечне вирівнювання .amv-melding, line-height >= 1.25 та <span> всередині кнопки admin/sso',
    aanmeldCss.includes('flex-wrap: wrap;')
      && aanmeldCss.includes('line-height: 1.25;')
      && /<a className='amv-knop is-klein' href=\{adminSsoAdres\(lang\)\}>\s*<ExternalLink[^\n]*\/>\s*<span>/.test(catalogusTsx),
  );

  // ---------------------------------------------------------------- 3. Вада 3: Фільтр архівів, інтервал опитування і гасіння фантомної капсули
  const lijst = [
    maakVoorstel({ id: 'v-oud', versie: '20270101-163000', status: 'mislukt', uitkomstCode: 'GESTOPT', bijgewerktOp: '2027-01-01T16:35:00.000Z' }),
    maakVoorstel({ id: 'v-actief', versie: '20270102-093203', status: 'afgebroken', uitkomstCode: 'GESTOPT', bijgewerktOp: '2027-01-02T09:33:00.000Z' }),
    maakVoorstel({ id: 'v-vc', versie: '20270102-110000', status: 'afgebroken', uitkomstCode: 'VOORCONTROLE_MISLUKT', bijgewerktOp: '2027-01-02T11:01:00.000Z' }),
    maakVoorstel({ id: 'v-nieuw', versie: '20270102-120000', status: 'mislukt', uitkomstCode: 'INSTALLATIE_MISLUKT', bijgewerktOp: '2027-01-02T12:05:00.000Z' }),
  ];
  check(
    '3.1: hervatbareVoorstellen(lijst) зберігає 1-аргументний контракт, а з actieveVersie виключає <= actieveVersie та VOORCONTROLE_MISLUKT',
    hervatbareVoorstellen(lijst).length === 4
      && hervatbareVoorstellen(lijst, '20270102-093203').map((v) => v.id).join(',') === 'v-nieuw'
      && laatstGeladenHervatbaarVoorstel(lijst, '20270102-093203')?.id === 'v-nieuw'
      && laatstGeladenHervatbaarVoorstel(lijst.slice(0, 3), '20270102-093203') === undefined,
  );

  const nu = Date.parse('2027-01-02T12:00:00.000Z');
  const stroom: MeldingEcosysteemGebeurtenis[] = [
    {
      id: 'ev-uitrol',
      userId: 'u-1',
      ruimte: 'technisch',
      externeSleutel: 'uitrol:run:20270101T163000Z-aaaa:gestart',
      kanaal: 'systeem',
      subdomein: 'admin',
      bron: 'uitrol.gestart',
      prioriteit: 'info',
      ernst: 'info',
      titel: 'Розпочато встановлення 20270101-163000',
      bericht: 'Запуск',
      uitleg: '',
      contextLabel: 'Оновлення',
      link: 'https://admin.tarasevych.com/updates',
      status: 'nieuw',
      gelezenOp: null,
      uitgesteldTot: null,
      reactie: null,
      bijlagen: [],
      acties: [],
      meta: { soort: 'uitrol.gestart', versie: '20270101-163000' },
      aangemaaktOp: nu - 120_000,
      bijgewerktOp: nu - 60_000,
    },
    {
      id: 'ev-google',
      userId: 'u-1',
      ruimte: 'prive',
      externeSleutel: 'google:sync:1',
      kanaal: 'systeem',
      subdomein: 'mail',
      bron: 'google.sync',
      prioriteit: 'info',
      ernst: 'info',
      titel: 'Триває синхронізація пошти',
      bericht: 'Оновлення скриньки',
      uitleg: '',
      contextLabel: 'Пошта',
      link: 'https://mail.tarasevych.com/',
      status: 'nieuw',
      gelezenOp: null,
      uitgesteldTot: null,
      reactie: null,
      bijlagen: [],
      acties: [],
      meta: { voortgangPct: 42 },
      aangemaaktOp: nu - 60_000,
      bijgewerktOp: nu - 30_000,
    },
  ];
  const zonderServerUitrol = detecteerLiveVoortgang([stroom[0]], 'uk', nu, {
    actieveVersie: '20270101-000000',
    geenActieveUitrolOpServer: true,
  });
  const googleWelZichtbaar = detecteerLiveVoortgang([stroom[0], stroom[1]], 'uk', nu, {
    actieveVersie: '20270101-000000',
    geenActieveUitrolOpServer: true,
  });
  check(
    '3.2: detecteerLiveVoortgang прибирає фантомну капсулу uitrol.*, коли сервер підтвердив відсутність оновлення, не чіпаючи інші процеси',
    zonderServerUitrol === null && googleWelZichtbaar?.id === 'ev-google',
  );

  const oplaadSrc = lees('src/uitrol/Oplaad.tsx');
  const bandBeheerSrc = lees('src/platform/uitrol-achtergrond-beheer.ts');
  check(
    '3.3: Oplaad.tsx опитує GitHub лише на вкладці github та передає actieveVersie; uitrol-achtergrond-beheer має 300_000 мс у простої',
    oplaadSrc.includes("if (bronTab !== 'github' || ghInitGedaan.current) return;")
      && oplaadSrc.includes('hervatbareVoorstellen(data.voorstellen, actieveVersie)')
      && bandBeheerSrc.includes('300_000'),
  );

  // ---------------------------------------------------------------- 4. Вада 4: Роздільні потоки, поріг 120_000 мс та збереження createdAt
  const meldTypesSrc = lees('src/canoniek-meldingen.ts');
  const centrumSrc = lees('src/CanoniekMeldingencentrum.tsx');
  const activiteitSrc = lees('src/connector-activiteit.ts');
  const bandSrc = lees('src/platform/UitrolAchtergrondBand.tsx');
  check(
    '4.1: збережено { actieveVersie: bekendeActieveVersie }, додано createdAt, розділено priveServerKnown/techServerKnown та поріг VERS_SERVER_TOAST_VENSTER_MS = 120_000',
    meldTypesSrc.includes('createdAt?: number;')
      && centrumSrc.includes('{ actieveVersie: bekendeActieveVersie }')
      && centrumSrc.includes('priveServerKnown')
      && centrumSrc.includes('techServerKnown')
      && centrumSrc.includes('VERS_SERVER_TOAST_VENSTER_MS = 120_000')
      && centrumSrc.includes('createdAt: gebeurtenisTijd')
      && centrumSrc.includes('...(item.createdAt > 0 ? { createdAt: item.createdAt } : {})')
      && activiteitSrc.includes('createdAt: gebeurtenisTijd')
      && bandSrc.includes('GEMELD_SLEUTEL')
      && bandSrc.includes('...(runEindeTijd ? { createdAt: runEindeTijd } : {})'),
  );

  // ---------------------------------------------------------------- 5. Мовний закон і LF-переноси по змінених файлах
  const gewijzigdeBestanden = [
    'src/canoniek-meldingencentrum.css',
    'src/platform/sluitknop.css',
    'src/aanmeld-vnext/aanmeld-vnext.css',
    'src/aanmeld-vnext/onderdelen/AanbiederCatalogus.tsx',
    'shared/uitrol-hervatten.ts',
    'shared/meldingen-puls/kern.ts',
    'src/uitrol/Oplaad.tsx',
    'src/platform/uitrol-achtergrond-beheer.ts',
    'backend/uitrol-uitvoeringen.ts',
    'backend/uitrol-github-ontvangen.ts',
    'backend/uitrol-goedkeuring.ts',
    'src/canoniek-meldingen.ts',
    'src/CanoniekMeldingencentrum.tsx',
    'src/connector-activiteit.ts',
    'src/platform/UitrolAchtergrondBand.tsx',
    'tests/eenheid/eenheid-005-meldingen-knoppen-uitrol.test.ts',
  ];
  let crlfFouten = 0;
  const taalOvertredingen: string[] = [];
  const ruRe = /[\u0451\u044a\u044b\u044d\u0401\u042a\u042b\u042d]/;
  for (const pad of gewijzigdeBestanden) {
    const inh = lees(pad);
    if (inh.includes('\r\n') || inh.charCodeAt(0) === 0xfeff) crlfFouten += 1;
    if (ruRe.test(inh)) taalOvertredingen.push(`${pad}: заборонені символи кирилиці`);
  }
  const nieuwTestBestand = lees('tests/eenheid/eenheid-005-meldingen-knoppen-uitrol.test.ts');
  if (taalwetOvertreding(nieuwTestBestand)) {
    taalOvertredingen.push('tests/eenheid/eenheid-005-meldingen-knoppen-uitrol.test.ts: порушення movnyi-zakon');
  }
  if (existsSync(padVan('.git'))) {
    try {
      const diffUit = execFileSync('git', ['diff', '--unified=0', '--', ...gewijzigdeBestanden], { encoding: 'utf8' });
      const toegevoegd = diffUit
        .split('\n')
        .filter((r) => r.startsWith('+') && !r.startsWith('+++'))
        .map((r) => r.slice(1))
        .join('\n');
      if (taalwetOvertreding(toegevoegd)) {
        taalOvertredingen.push('git diff (+): виявлено порушення movnyi-zakon у доданих рядках');
      }
    } catch { /* git недоступний */ }
  }
  check(
    '5.1: усі змінені файли EENHEID-005 мають чистий LF без BOM і 0 порушень Мовного закону',
    crlfFouten === 0 && taalOvertredingen.length === 0,
    taalOvertredingen.join('; '),
  );

  // ---------------------------------------------------------------- 6. Жива PostgreSQL 18.6 перевірка (webhook-дзеркало + sluitIngehaaldeVoorstellen)
  if (process.env.DATABASE_URL) {
    const sys = getPool('systeem');
    const eigenaarId = randomUUID();
    const voorbereiderId = randomUUID();
    const basisTmp = existsSync('T:\\mijn-ruimte\\tijdelijke-bestanden') ? 'T:\\mijn-ruimte\\tijdelijke-bestanden' : tmpdir();
    const testDir = mkdtempSync(path.join(basisTmp, 'eenheid-005-uitrol-'));
    const vOud = '20270102-053251';
    const vActief = '20270102-093203';
    const runId = `20270102T093203Z-${randomUUID().slice(0, 8)}`;
    const voorstelWachtId = randomUUID();
    const voorstelVcId = randomUUID();
    const ghOntvangstId = randomUUID();
    const prevVoorstelDir = process.env.UITROL_VOORSTEL_DIR;
    const prevVaultKey = process.env.OWNER_VAULT_ENCRYPTION_KEY_V1;
    process.env.UITROL_VOORSTEL_DIR = testDir;
    process.env.OWNER_VAULT_ENCRYPTION_KEY_V1 = 'f'.repeat(64);
    try {
      mkdirSync(testDir, { recursive: true });
      writeFileSync(path.join(testDir, `${voorstelWachtId}.tar.gz`), 'wacht-archief\n', 'utf8');
      writeFileSync(path.join(testDir, `${voorstelVcId}.tar.gz`), 'vc-archief\n', 'utf8');
      writeFileSync(path.join(testDir, `gh-${ghOntvangstId}.deel`), 'oud-deel\n', 'utf8');

      await sys.query(
        `INSERT INTO app.records (tbl, id, data, created_at, updated_at)
         VALUES ('users', $1, $2::jsonb, now(), now())
         ON CONFLICT (tbl, id) DO NOTHING`,
        [eigenaarId, JSON.stringify({ email: `${eigenaarId}@tarasevych.com`, role: 'owner', name: 'Test Власник' })],
      );
      await sys.query(
        `INSERT INTO app.uitrol_voorbereiders (id, soort, onderwerp, account_id, label, gegeven_door, verloopt_op)
         VALUES ($1, 'account', $2, $2, 'Test', $2, now() + interval '1 day')`,
        [voorbereiderId, eigenaarId],
      );
      await sys.query(
        `INSERT INTO app.uitrol_runs (id, versie, release, bron_commit, methode, staat, stap, sub, pct, uk, nl, wie, gestart_op, bijgewerkt_op, geeindigd_op)
         VALUES ($1, $2, $2, $3, 'passkey', 'klaar', 'klaar', '', 100, 'Готово', 'Klaar', 'eigenaar', now(), now(), now())`,
        [runId, vActief, '5'.repeat(40)],
      );
      await sys.query(
        `INSERT INTO app.uitrol_github_publicaties (run_id, versie, repo, tag, uitkomst, url, door)
         VALUES ($1, $2, 'Tarasevych/hub-e5', $3, 'ok', 'https://github.com/Tarasevych/hub-e5/releases/tag/uitrol-test', 'automatisch')`,
        [runId, vActief, `uitrol-${vActief}`],
      );
      await sys.query(
        `INSERT INTO app.uitrol_voorstellen (id, account_id, voorbereider_id, voorbereider_label, versie, bytes, sha256, ontvangen, status, uitkomst_code, bijgewerkt_op)
         VALUES
           ($1, $5, $8, 'test', $2, 14, $6, 14, 'wacht-op-goedkeuring', '', now()),
           ($3, $5, $8, 'test', $4, 11, $7, 11, 'afgebroken', 'VOORCONTROLE_MISLUKT', now() - interval '7 hours')`,
        [voorstelWachtId, vOud, voorstelVcId, '20270102-111111', eigenaarId, 'c'.repeat(64), 'd'.repeat(64), voorbereiderId],
      );
      await sys.query(
        `INSERT INTO app.uitrol_github_ontvangen (id, user_id, ruimte, bron, repo, tag, versie, release_id, status)
         VALUES ($1, $2, 'technisch', 'handmatig', 'Tarasevych/hub-e5', $3, $3, 999001, 'ontvangen')`,
        [ghOntvangstId, eigenaarId, vOud],
      );
      await sys.query(
        `INSERT INTO app.uitrol_release_wijzigingen (versie, voorstel_id, herkomst_kanaal, status)
         VALUES ($1, $2, 'site', 'wacht'), ($3, '', 'site', 'wacht')
         ON CONFLICT (versie) DO UPDATE SET status = 'wacht'`,
        [vOud, voorstelWachtId, vActief],
      );

      // 6a. Вебхук не повинен запускати fetch для власного дзеркала uitrol-*
      let fetchAangeroepen = false;
      const whInst = await githubOntvangstInstellen(
        { id: eigenaarId, email: `${eigenaarId}@tarasevych.com` },
        { repo: 'Tarasevych/hub-e5', webhookAan: true, webhookAutoOphalen: true, genereerGeheim: true },
      );
      setUitrolGithubOntvangenDeps({
        fetch: async () => {
          fetchAangeroepen = true;
          return new Response('unexpected', { status: 500 });
        },
      });
      const whPayload = JSON.stringify({
        action: 'published',
        repository: { full_name: 'Tarasevych/hub-e5' },
        release: {
          id: 888,
          draft: false,
          tag_name: `uitrol-${vActief}`,
          assets: [{ id: 889, name: `mijn-ruimte-${vActief}.tar.gz`, url: 'https://api.github.com/repos/Tarasevych/hub-e5/releases/assets/889' }],
        },
      });
      const whSig = `sha256=${createHmac('sha256', whInst.eenmaligWebhookGeheim || '').update(whPayload, 'utf8').digest('hex')}`;
      const whOut = await verwerkGithubUitrolWebhook({
        handtekening: whSig,
        gebeurtenis: 'release',
        leveringId: `deliv-e5-${randomUUID()}`,
        rauwLichaam: whPayload,
      });
      check(
        '6.1 (PG 18.6): verwerkGithubUitrolWebhook ігнорує власне дзеркало з uitrol_github_publicaties без жодного fetch',
        whOut.ok && whOut.resultaat.overgeslagen === true && !fetchAangeroepen,
        JSON.stringify(whOut),
      );

      // 6b. sluitIngehaaldeVoorstellen очищує файли на диску, закриває wacht, .deel та release_wijzigingen без порушення CHECK 0304
      const ingehaaldVersies = await sluitIngehaaldeVoorstellen(vActief);
      const vr = (await sys.query(`SELECT id, status FROM app.uitrol_voorstellen WHERE id = ANY($1::uuid[])`, [[voorstelWachtId, voorstelVcId]])).rows;
      const gh = (await sys.query(`SELECT status, fout_code FROM app.uitrol_github_ontvangen WHERE id = $1`, [ghOntvangstId])).rows[0];
      const rw = (await sys.query(`SELECT versie, status FROM app.uitrol_release_wijzigingen WHERE versie = ANY($1::text[])`, [[vOud, vActief]])).rows;
      const rwMap = new Map(rw.map((r) => [String(r.versie), String(r.status)]));
      const wachtRow = vr.find((x) => String(x.id) === voorstelWachtId);
      check(
        '6.2 (PG 18.6): sluitIngehaaldeVoorstellen переводить wacht у ingehaald, видаляє .tar.gz (зокрема VOORCONTROLE_MISLUKT) і gh-*.deel, узгоджує release_wijzigingen',
        ingehaaldVersies.includes(vOud)
          && wachtRow?.status === 'ingehaald'
          && !existsSync(path.join(testDir, `${voorstelWachtId}.tar.gz`))
          && !existsSync(path.join(testDir, `${voorstelVcId}.tar.gz`))
          && !existsSync(path.join(testDir, `gh-${ghOntvangstId}.deel`))
          && gh?.status === 'overgeslagen'
          && rwMap.get(vActief) === 'geinstalleerd'
          && rwMap.get(vOud) === 'mislukt',
        JSON.stringify({ ingehaaldVersies, wachtRow, gh, rw }),
      );
    } finally {
      setUitrolGithubOntvangenDeps(null);
      if (prevVoorstelDir === undefined) delete process.env.UITROL_VOORSTEL_DIR;
      else process.env.UITROL_VOORSTEL_DIR = prevVoorstelDir;
      if (prevVaultKey === undefined) delete process.env.OWNER_VAULT_ENCRYPTION_KEY_V1;
      else process.env.OWNER_VAULT_ENCRYPTION_KEY_V1 = prevVaultKey;
      await sys.query(`DELETE FROM app.uitrol_release_wijzigingen WHERE versie = ANY($1::text[])`, [[vOud, vActief]]).catch(() => undefined);
      await sys.query(`DELETE FROM app.uitrol_github_ontvangen WHERE user_id = $1`, [eigenaarId]).catch(() => undefined);
      await sys.query(`DELETE FROM app.uitrol_github_webhook_leveringen WHERE user_id = $1`, [eigenaarId]).catch(() => undefined);
      await sys.query(`DELETE FROM app.uitrol_github_instellingen WHERE eigenaar_id = $1`, [eigenaarId]).catch(() => undefined);
      await sys.query(`DELETE FROM app.uitrol_github_publicaties WHERE run_id = $1`, [runId]).catch(() => undefined);
      await sys.query(`DELETE FROM app.uitrol_voorstellen WHERE id = ANY($1::uuid[])`, [[voorstelWachtId, voorstelVcId]]).catch(() => undefined);
      await sys.query(`DELETE FROM app.uitrol_voorbereiders WHERE id = $1`, [voorbereiderId]).catch(() => undefined);
      await sys.query(`DELETE FROM app.uitrol_runs WHERE id = $1`, [runId]).catch(() => undefined);
      await sys.query(`DELETE FROM app.records WHERE tbl = 'users' AND id = $1`, [eigenaarId]).catch(() => undefined);
      rmSync(testDir, { recursive: true, force: true });
    }
  }

  return einde();
}
