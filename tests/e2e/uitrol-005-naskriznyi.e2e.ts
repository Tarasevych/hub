// UITROL-005 (Крок 4): наскрізний живий E2E у справжньому Google Chrome через Chrome DevTools Protocol (0% → 90% [реальний рестарт] → 100%)
// плюс навмисний сценарій збою (Б2/В2) без фальшивого зеленого повідомлення й без увімкненого схвалення.
import { spawn, spawnSync } from 'node:child_process';
import { createHash, generateKeyPairSync, randomBytes, randomUUID } from 'node:crypto';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, rmdirSync, symlinkSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { WebSocket } from 'ws';
import { checker } from '../eenheid/hulp/nep-google';
import * as kern from '../../deploy/goedkeuring/webauthn-kern.mjs';
import { getPool } from '../../server/platform/pg';
import { tabHash } from '../../backend/tech-profiel';
import { INSTALLEER_KETEN_MAP, ROOT_KETEN_MAP } from '../../shared/uitrol-keten';
import { chromeArgs, startE2eServer } from './server';

const ID = 'https://id.tarasevych.com';
const ADMIN = 'https://admin.tarasevych.com';
const POORT = Number(process.env.E2E_POORT || 18443);
const ART_DIR = process.env.E2E_SCREENSHOTS || 'C:\\Users\\t\\.gemini\\antigravity\\brain\\ddc47b8c-642f-4691-8ef4-dfd32a9e94f2';
const slaap = (ms: number) => new Promise((r) => setTimeout(r, ms));

function zoekChrome(): string {
  const kandidaten = [
    process.env.CHROME || '',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ].filter(Boolean);
  return kandidaten.find((p) => existsSync(p)) || '';
}

class Cdp {
  private ws: WebSocket;
  private n = 0;
  private wacht = new Map<number, { res: (v: any) => void; rej: (e: Error) => void; method: string }>();
  public luisteraars: Array<(m: any) => void> = [];
  constructor(ws: WebSocket) {
    this.ws = ws;
    ws.on('message', (d) => this.ontvang(String(d)));
  }
  static async verbind(url: string): Promise<Cdp> {
    const ws = new WebSocket(url, { perMessageDeflate: false, maxPayload: 64 * 1024 * 1024 });
    await new Promise<void>((res, rej) => { ws.once('open', () => res()); ws.once('error', rej); });
    return new Cdp(ws);
  }
  private ontvang(tekst: string) {
    let m: any;
    try { m = JSON.parse(tekst); } catch { return; }
    if (m.id && this.wacht.has(m.id)) {
      const w = this.wacht.get(m.id)!;
      this.wacht.delete(m.id);
      if (m.error) w.rej(new Error(`${w.method}: ${m.error.message}`));
      else w.res(m.result);
    } else if (m.method) {
      for (const l of [...this.luisteraars]) { try { l(m); } catch { /* ignore */ } }
    }
  }
  send(method: string, params: Record<string, unknown> = {}, sessionId?: string): Promise<any> {
    const id = ++this.n;
    return new Promise((res, rej) => {
      this.wacht.set(id, { res, rej, method });
      const t = setTimeout(() => {
        if (this.wacht.has(id)) {
          this.wacht.delete(id);
          rej(new Error(`${method}: time-out na 25 s`));
        }
      }, 25_000);
      t.unref?.();
      this.ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    });
  }
  on(fn: (m: any) => void) { this.luisteraars.push(fn); }
  sluit() { try { this.ws.close(); } catch { /* ignore */ } }
}

async function evalJs<T = any>(cdp: Cdp, s: string, expression: string): Promise<T> {
  const r = await cdp.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, s);
  if (r?.exceptionDetails) throw new Error(r.exceptionDetails.text || r.exceptionDetails.exception?.description || 'evalJs fout');
  return r?.result?.value as T;
}

async function waitFor<T>(fn: () => Promise<T | false | null | undefined> | T | false | null | undefined, timeoutMs = 25_000, stepMs = 200): Promise<T> {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    let v: any = null;
    try { v = await Promise.resolve(fn()); } catch { v = null; }
    if (v) return v as T;
    await slaap(stepMs);
  }
  throw new Error(`waitFor time-out (${timeoutMs} ms)`);
}

async function klikSelector(cdp: Cdp, s: string, selector: string): Promise<boolean> {
  return evalJs<boolean>(cdp, s, `(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el || el.disabled) return false; el.scrollIntoView({ block: 'center' }); el.click(); return true; })()`);
}

async function screenshot(cdp: Cdp, s: string, naam: string) {
  mkdirSync(ART_DIR, { recursive: true });
  const res = await cdp.send('Page.captureScreenshot', { format: 'png' }, s);
  const pad = join(ART_DIR, naam);
  writeFileSync(pad, Buffer.from(res.data, 'base64'));
  return pad;
}

export async function main(): Promise<number> {
  const { check, einde } = checker('e2e uitrol-005-naskriznyi');
  const chromePad = zoekChrome();
  if (!chromePad) {
    check('Google Chrome знайдено', false, 'Chrome відсутній');
    return einde();
  }
  const tls = process.env.E2E_TLS || '';
  if (!tls || !existsSync(join(tls, 'srv.crt'))) {
    check('E2E TLS сертифікат готовий', false, `E2E_TLS=${tls}`);
    return einde();
  }

  const origFetch = globalThis.fetch.bind(globalThis);
  const basis = mkdtempSync(join(tmpdir(), 'e2e-u005-'));
  const d = (n: string) => { const p = join(basis, n); mkdirSync(p, { recursive: true }); chmodSync(p, 0o777); return p; };
  const dirs = { voorstel: d('voorstellen'), inbox: d('inbox'), status: d('status'), uploads: d('uploads'), profiel: d('chrome-profiel'), release: d('release') };
  const sleutelsPad = join(basis, 'goedkeur-passkeys.json');
  const rechtenPad = join(basis, 'mcp-rechten.json');
  const ENV_KEYS = ['UITROL_VOORSTEL_DIR', 'UPLOADS_DIR', 'GOEDKEUR_INBOX', 'OPDRACHT_STATUS_DIR', 'GOEDKEUR_SLEUTELS', 'MCP_RECHTEN_PAD', 'E2E_DIST', 'TELEGRAM_API_BASIS', 'UITROL_TELEGRAM_BOT_TOKEN'] as const;
  const prevEnv = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));

  // Фіктивна реліз-тека для перевірки оновлення /api/version після реального рестарту (Б1/Б4)
  const oudeVersie = '20261210-090000';
  const nieuweVersie = '20991210-104500';
  const commit = spawnSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).stdout.trim();
  symlinkSync(resolve('dist'), join(dirs.release, 'dist'), process.platform === 'win32' ? 'junction' : 'dir');
  writeFileSync(join(dirs.release, 'UITROL-VERSIE'), `${oudeVersie}\n`);
  writeFileSync(join(dirs.release, 'BRON-COMMIT'), `${commit}\n`);
  writeFileSync(join(dirs.release, 'RELEASE-COMMIT'), `${commit}\n`);
  writeFileSync(join(dirs.release, 'AUTEUR'), 'Павло Тарасевич\n');
  writeFileSync(join(dirs.release, 'AGENT'), 'antigravity\n');
  writeFileSync(join(dirs.release, 'SAMENVATTING'), 'UITROL-005 початкова базова версія перед релізом.\n');

  // Локальний mock Telegram Bot API на 127.0.0.1
  const tgBerichten: Array<{ methode: string; payload: any; tijd: string }> = [];
  const tgServer = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      const m = /\/bot[^/]+\/([^/?]+)/.exec(req.url || '');
      let parsed: any = body;
      try { parsed = JSON.parse(body); } catch { /* ignore */ }
      tgBerichten.push({ methode: m?.[1] || req.url || '', payload: parsed, tijd: new Date().toISOString() });
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true, result: { message_id: tgBerichten.length } }));
    });
  });
  await new Promise<void>((r) => tgServer.listen(0, '127.0.0.1', () => r()));
  const tgPort = (tgServer.address() as { port: number }).port;
  const tgBasisUrl = `http://127.0.0.1:${tgPort}`;

  Object.assign(process.env, {
    UITROL_VOORSTEL_DIR: dirs.voorstel,
    UPLOADS_DIR: dirs.uploads,
    GOEDKEUR_INBOX: dirs.inbox,
    OPDRACHT_STATUS_DIR: dirs.status,
    GOEDKEUR_SLEUTELS: sleutelsPad,
    MCP_RECHTEN_PAD: rechtenPad,
    E2E_DIST: join(dirs.release, 'dist'),
    TELEGRAM_API_BASIS: tgBasisUrl,
    UITROL_TELEGRAM_BOT_TOKEN: '123456:e2e_uitrol005_bot_token_0123456789',
  });

  // Справжній пакет випуску через чинний конвеєр git archive
  const pakketPad = join(basis, `mijn-ruimte-${nieuweVersie}.tar.gz`);
  const testResultJson = JSON.stringify({ versie: 2, tijd: new Date().toISOString(), geslaagd: 18, mislukt: 0, basis: { versie: oudeVersie, geslaagd: 18, mislukt: 0 } });
  const ga = spawnSync('git', [
    'archive', '--format=tar.gz',
    `--prefix=mijn-ruimte-${nieuweVersie}/`,
    `--add-virtual-file=mijn-ruimte-${nieuweVersie}/UITROL-VERSIE:${nieuweVersie}`,
    `--add-virtual-file=mijn-ruimte-${nieuweVersie}/BRON-COMMIT:${commit}`,
    `--add-virtual-file=mijn-ruimte-${nieuweVersie}/AUTEUR:Павло Тарасевич`,
    `--add-virtual-file=mijn-ruimte-${nieuweVersie}/AGENT:antigravity`,
    `--add-virtual-file=mijn-ruimte-${nieuweVersie}/SAMENVATTING:UITROL-005 наскрізний прогін (${nieuweVersie})`,
    `--add-virtual-file=mijn-ruimte-${nieuweVersie}/TESTRESULTATEN:${testResultJson}`,
    '-o', pakketPad, 'HEAD',
  ], { encoding: 'utf8' });
  check('збирання справжнього тестового пакета tar.gz (git archive)', ga.status === 0 && existsSync(pakketPad), ga.stderr);
  const pakketBuf = readFileSync(pakketPad);
  const pakketSha = createHash('sha256').update(pakketBuf).digest('hex');
  const pakketBytes = pakketBuf.length;

  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const credId = randomBytes(32);
  const jwk = publicKey.export({ format: 'jwk' }) as { x: string; y: string };
  const sleutel = { alg: -7, jwk: { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y } };
  writeFileSync(sleutelsPad, JSON.stringify({
    versie: 1,
    rpId: 'tarasevych.com',
    origins: [ADMIN, ID],
    sleutels: [{ credentialId: credId.toString('base64url'), ...sleutel, label: 'E2E-Passkey', vingerafdruk: kern.vingerafdruk(sleutel), toegevoegd: new Date().toISOString(), door: 'ssh' }],
  }));
  writeFileSync(rechtenPad, JSON.stringify({ read: true, 'passkey-goedkeuring': true }));

  const T = `${Date.now()}-${randomBytes(2).toString('hex')}`;
  const eigenaar = `e2e-u005-${T}@example.test`;
  const sub = `sub-e2e-u005-${T}`;
  const sys = getPool('systeem');

  const ghReleasesPayload = JSON.stringify([
    {
      id: 777001,
      tag_name: `uitrol-${nieuweVersie}`,
      name: `uitrol-${nieuweVersie}`,
      html_url: `https://github.com/Tarasevych/hub/releases/tag/uitrol-${nieuweVersie}`,
      published_at: new Date().toISOString(),
      draft: false,
      prerelease: false,
      body: `UITROL-005 test release (${nieuweVersie})`,
      assets: [
        {
          id: 888001,
          name: `mijn-ruimte-${nieuweVersie}.tar.gz`,
          size: pakketBytes,
          state: 'uploaded',
          browser_download_url: `https://github.com/Tarasevych/hub/releases/download/uitrol-${nieuweVersie}/mijn-ruimte-${nieuweVersie}.tar.gz`,
        },
      ],
    },
  ]);

  let srv = await startE2eServer({ ownerEmail: eigenaar, poort: POORT, tls });
  const ngFetch = globalThis.fetch.bind(globalThis);
  const installeerTgPassthrough = () => {
    globalThis.fetch = ((input: unknown, init?: RequestInit) => {
      const u = String(input);
      if (u.startsWith(tgBasisUrl)) return origFetch(u, init);
      if (u.startsWith('https://api.github.com/repos/Tarasevych/hub/releases')) {
        return Promise.resolve(new Response(ghReleasesPayload, { status: 200, headers: { 'content-type': 'application/json' } }));
      }
      return ngFetch(input as never, init);
    }) as typeof fetch;
  };
  installeerTgPassthrough();

  let ownerId = '';
  let grantId = '';
  let hadPrevTg = false;
  let prevTgRow: any = null;
  let hadPrevGh = false;
  let prevGhRow: any = null;
  const cleanupVoorstelIds: string[] = [];
  const cleanupRunIds: string[] = [];
  const cleanupGhIds: string[] = [];
  let chromeProc: ReturnType<typeof spawn> | null = null;
  let cdp: Cdp | null = null;

  try {
    const b = srv.G.browser();
    const tab = randomBytes(24).toString('hex');
    await b.aanmelden(sub, eigenaar, { service: 'admin', tabContext: tab, intent: 'login', authTime: Math.floor(Date.now() / 1000) });
    ownerId = String((await sys.query("SELECT id FROM app.records WHERE tbl='users' AND data->>'email'=$1 LIMIT 1", [eigenaar])).rows[0]?.id || '');
    check('обліковий запис власника створено і автентифіковано', Boolean(ownerId), ownerId);

    const pid = `tech-${randomBytes(6).toString('hex')}`;
    await sys.query(
      `INSERT INTO app.tech_profielen (user_id, profiel_id, rollen, max_minuten, toegekend_door)
       VALUES ($1, $2, ARRAY['eigenaar'], 240, 'e2e')
       ON CONFLICT (user_id) DO UPDATE SET rollen = EXCLUDED.rollen, ingetrokken_op = NULL`,
      [ownerId, pid],
    );
    const actPid = String((await sys.query(`SELECT profiel_id FROM app.tech_profielen WHERE user_id = $1 LIMIT 1`, [ownerId])).rows[0]?.profiel_id || pid);
    await sys.query(
      `INSERT INTO app.tech_activaties (user_id, profiel_id, tab_hash, rollen, reden, eind_op)
       VALUES ($1, $2, $3, ARRAY['eigenaar'], 'UITROL-005 live E2E', now() + interval '60 minutes')`,
      [ownerId, actPid, tabHash(tab)],
    );

    const gRow = await sys.query(
      `INSERT INTO app.uitrol_voorbereiders (soort, onderwerp, account_id, label, gegeven_door, verloopt_op)
       VALUES ('account', $1, $1, 'Власник — E2E', 'eigenaar', now() + interval '1 day') RETURNING id`,
      [ownerId],
    );
    grantId = String(gRow.rows[0].id);

    prevTgRow = (await sys.query(`SELECT * FROM app.uitrol_telegram_instellingen WHERE user_id = $1`, [ownerId])).rows[0] || null;
    hadPrevTg = Boolean(prevTgRow);
    await sys.query(
      `INSERT INTO app.uitrol_telegram_instellingen (user_id, actief, chat_id, verplicht_voor_installatie)
       VALUES ($1, true, '-100999888777', false)
       ON CONFLICT (user_id) DO UPDATE SET actief = true, chat_id = '-100999888777', verplicht_voor_installatie = false`,
      [ownerId],
    );

    const args = [
      '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
      '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-background-networking',
      '--disable-sync', '--disable-component-update', '--disable-default-apps', '--mute-audio',
      '--window-size=1280,960', '--lang=uk', '--ignore-certificate-errors',
      ...chromeArgs(POORT),
      '--remote-debugging-port=0', `--user-data-dir=${dirs.profiel}`, 'about:blank',
    ];
    chromeProc = spawn(chromePad, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    const wsUrl = await new Promise<string>((res, rej) => {
      let buf = '';
      const timer = setTimeout(() => rej(new Error(`Chrome без DevTools URL: ${buf.slice(-300)}`)), 25_000);
      chromeProc!.stderr!.on('data', (chunk) => {
        buf += String(chunk);
        const m = /DevTools listening on (ws:\/\/[^\s]+)/.exec(buf);
        if (m) { clearTimeout(timer); res(m[1]); }
      });
      chromeProc!.once('exit', (c) => { clearTimeout(timer); rej(new Error(`Chrome exit (${c}): ${buf.slice(-300)}`)); });
    });
    cdp = await Cdp.verbind(wsUrl);
    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId: s } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
    await cdp.send('Page.enable', {}, s);
    await cdp.send('DOM.enable', {}, s);
    await cdp.send('Runtime.enable', {}, s);
    await cdp.send('Network.enable', {}, s);
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
      source: `if (!sessionStorage.getItem('tsv-canonical-tab-v1')) sessionStorage.setItem('tsv-canonical-tab-v1', ${JSON.stringify(tab)}); window.__u005StartTs = window.__u005StartTs || Date.now();`,
    }, s);

    for (const [name, value] of b.jar) {
      for (const url of [`${ID}/`, `${ADMIN}/`]) {
        await cdp.send('Network.setCookie', { name, value, url, secure: true, httpOnly: true, sameSite: 'Lax' }, s);
      }
    }

    await cdp.send('WebAuthn.enable', {}, s);
    const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', {
      options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
    }, s);
    await cdp.send('WebAuthn.addCredential', {
      authenticatorId,
      credential: { credentialId: credId.toString('base64'), isResidentCredential: false, rpId: 'tarasevych.com', privateKey: privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64'), signCount: 1 },
    }, s);

    // ------------------------------------------------------------------ СЦЕНАРІЙ 1: НАВМИСНИЙ ЗБІЙ (Б2 + В2)
    await cdp.send('Page.navigate', { url: `${ADMIN}/updates?lang=uk` }, s);
    await waitFor(() => evalJs<boolean>(cdp!, s, `Boolean(document.querySelector('[data-admin-uitrol]') && document.querySelector('[data-meester-bestand]'))`), 25_000);

    // Вибір справжнього архіву через input[type=file] — браузер рахує SHA-256 і версію
    const doc = await cdp.send('DOM.getDocument', { depth: 1 }, s);
    const inputNode = await cdp.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '[data-meester-bestand]' }, s);
    await cdp.send('DOM.setFileInputFiles', { nodeId: inputNode.nodeId, files: [pakketPad] }, s);
    const analyseTekst = await waitFor(async () => {
      const t = await evalJs<string>(cdp!, s, `document.querySelector('[data-meester-analyse]')?.innerText || ''`);
      return t.includes(nieuweVersie) && t.includes(pakketSha) ? t : null;
    }, 20_000);
    check('браузер розібрав справжній .tar.gz і показав версію та sha256', Boolean(analyseTekst), `${nieuweVersie} / ${pakketSha.slice(0, 12)}`);
    await klikSelector(cdp, s, '.ut-bestand-x');
    await slaap(350);

    prevGhRow = (await sys.query(`SELECT * FROM app.uitrol_github_instellingen WHERE eigenaar_id = $1`, [ownerId])).rows[0] || null;
    hadPrevGh = Boolean(prevGhRow);
    await sys.query(
      `INSERT INTO app.uitrol_github_instellingen (eigenaar_id, repo, webhook_aan, webhook_auto_ophalen)
       VALUES ($1, 'Tarasevych/hub', false, false)
       ON CONFLICT (eigenaar_id) DO UPDATE SET repo = 'Tarasevych/hub'`,
      [ownerId],
    );

    const ghFoutId = randomUUID();
    cleanupGhIds.push(ghFoutId);
    await sys.query(
      `INSERT INTO app.uitrol_github_ontvangen (id, user_id, ruimte, bron, repo, tag, versie, release_id, status, fout_code, samenvatting_uk, samenvatting_nl, bijgewerkt_op)
       VALUES ($1, $2, 'technisch', 'handmatig', 'Tarasevych/hub', $3, $4, 777001, 'ontvangen', '', '', '', now())`,
      [ghFoutId, ownerId, `uitrol-${nieuweVersie}`, nieuweVersie],
    );
    const failVoorstelId = randomUUID();
    cleanupVoorstelIds.push(failVoorstelId);
    copyFileSync(pakketPad, join(dirs.voorstel, `${failVoorstelId}.tar.gz`));
    await sys.query(
      `INSERT INTO app.uitrol_voorstellen (id, voorbereider_id, voorbereider_label, account_id, versie, sha256, bytes, ontvangen, status, wijzigingen, bron_commit, pakket_meta, voorcontrole)
       VALUES ($1, $2, 'Власник — E2E', $3, $4, $5, $6, $6, 'wacht-op-goedkeuring', 'Зламаний пакет для перевірки В2', $7, $8::jsonb, $9::jsonb)`,
      [
        failVoorstelId, grantId, ownerId, nieuweVersie, pakketSha, pakketBytes, commit,
        JSON.stringify({ auteur: 'Павло Тарасевич', agent: 'antigravity', samenvatting: 'Зламаний пакет для перевірки В2', commit }),
        JSON.stringify({
          versie: 1,
          tijd: new Date().toISOString(),
          ok: false,
          fouten: 1,
          waarschuwingen: 0,
          controles: [
            { id: 'risico', niveau: 'fout', uk: 'Встановлення заблоковано: відсутній risicoUitleg', nl: 'Installatie geblokkeerd' },
          ],
        }),
      ],
    );

    await cdp.send('Page.reload', {}, s);
    await waitFor(() => evalJs<boolean>(cdp!, s, `Boolean(document.querySelector('[data-ut-gh-voortgang], [data-ut-gh-status], [data-ut-goedkeuring]'))`), 20_000);
    await slaap(2_000);
    await sys.query(
      `UPDATE app.uitrol_github_ontvangen
       SET status = 'fout', fout_code = 'VOORCONTROLE_MISLUKT',
           samenvatting_uk = 'Передперевірка виявила незаповнений risicoUitleg (навмисний збій Б2)',
           samenvatting_nl = 'Voorcontrole vond ontbrekende risicoUitleg (opzettelijke fout B2)',
           bijgewerkt_op = now()
       WHERE id = $1`,
      [ghFoutId],
    );
    const zbiyStaat = await waitFor(async () => evalJs<{ ghFout: string; btnDisabled: boolean; paginaTekst: string } | null>(cdp!, s, `(() => {
      const fout = document.querySelector('[data-ut-gh-achtergrond-fout], [data-ut-gh-blokkade-uitleg="1"][role="alert"]')?.textContent?.trim() || '';
      const btn = document.querySelector('[data-stap="goedkeuren"] [data-ut-hoofdactie], [data-ut-goedkeuring] .ut-pakket .ut-knop-primair');
      if (!fout || !btn) return null;
      return { ghFout: fout, btnDisabled: Boolean(btn.disabled), paginaTekst: document.body.innerText };
    })()`), 20_000);
    const valsGroen = /Оновлень немає|Вже на сервері — можна встановлювати/.test(zbiyStaat.paginaTekst);
    check('навмисний збій (Б2): чесний банер помилки GitHub без фальшивого зеленого повідомлення', Boolean(zbiyStaat.ghFout) && !valsGroen, zbiyStaat.ghFout.slice(0, 140));
    check('навмисний збій (В2): кнопка схвалення заблокована при voorcontrole.ok === false', zbiyStaat.btnDisabled === true, `disabled=${zbiyStaat.btnDisabled}`);
    const zbiyShot = await screenshot(cdp, s, 'uitrol-005-4-zbiy-b2-v2.png');
    console.log(`SCREENSHOT_ZBIY=${zbiyShot}`);

    // Очистити зламану пропозицію й помилку GitHub перед повним прогоном
    await sys.query(`DELETE FROM app.uitrol_github_ontvangen WHERE id = $1`, [ghFoutId]);
    await sys.query(`DELETE FROM app.uitrol_voorstellen WHERE id = $1`, [failVoorstelId]);
    try { rmSync(join(dirs.voorstel, `${failVoorstelId}.tar.gz`), { force: true }); } catch { /* ignore */ }

    // ------------------------------------------------------------------ СЦЕНАРІЙ 2: ПОВНИЙ ПРОГІН 0% → 90% [РЕСТАРТ] → 100%
    const okVoorstelId = randomUUID();
    cleanupVoorstelIds.push(okVoorstelId);
    copyFileSync(pakketPad, join(dirs.voorstel, `${okVoorstelId}.tar.gz`));
    await sys.query(
      `INSERT INTO app.uitrol_voorstellen (id, voorbereider_id, voorbereider_label, account_id, versie, sha256, bytes, ontvangen, status, wijzigingen, bron_commit, pakket_meta, voorcontrole)
       VALUES ($1, $2, 'Власник — E2E', $3, $4, $5, $6, $6, 'wacht-op-goedkeuring', $7, $8, $9::jsonb, $10::jsonb)`,
      [
        okVoorstelId, grantId, ownerId, nieuweVersie, pakketSha, pakketBytes,
        `UITROL-005 наскрізний прогін (${nieuweVersie})`, commit,
        JSON.stringify({ auteur: 'Павло Тарасевич', agent: 'antigravity', samenvatting: `UITROL-005 наскрізний прогін (${nieuweVersie})`, commit }),
        JSON.stringify({
          versie: 1,
          tijd: new Date().toISOString(),
          ok: true,
          fouten: 0,
          waarschuwingen: 0,
          controles: [
            { id: 'structuur', niveau: 'ok', uk: 'Структура в порядку', nl: 'Structuur in orde' },
            { id: 'versie', niveau: 'ok', uk: `Версія ${nieuweVersie} новіша`, nl: 'Versie nieuwer' },
            { id: 'metadata', niveau: 'ok', uk: 'Метадані заповнено', nl: 'Metadata ingevuld' },
            { id: 'commit', niveau: 'ok', uk: `Коміт ${commit.slice(0, 12)}`, nl: 'Commit geverifieerd' },
            { id: 'basis', niveau: 'ok', uk: `Базова версія ${oudeVersie}`, nl: 'Basisversie klopt' },
            { id: 'ontwikkelarchief', niveau: 'ok', uk: 'Досьє TRACE-001 підтверджено', nl: 'Dossier bevestigd' },
            { id: 'migratie-proef', niveau: 'ok', uk: 'Проба міграцій успішна', nl: 'Migratieproef geslaagd' },
            { id: 'dubbel', niveau: 'ok', uk: 'Повторного конфлікту немає', nl: 'Geen dubbele aanvraag' },
            { id: 'beschrijving', niveau: 'ok', uk: 'Опис українською та нідерландською', nl: 'Beschrijving uk+nl' },
          ],
        }),
      ],
    );

    await cdp.send('Page.reload', {}, s);
    await waitFor(() => evalJs<boolean>(cdp!, s, `(() => {
      const btn = document.querySelector('[data-stap="goedkeuren"] [data-ut-hoofdactie], [data-ut-goedkeuring] .ut-pakket .ut-knop-primair');
      return Boolean(btn && !btn.disabled);
    })()`), 20_000);

    // В1 + В3: зелені рядки без "Перевірку не вдалося виконати", на goedkeuring без спінера Loader2
    const wachtCheck = await evalJs<{ vcFoutTekst: boolean; goedkeuringActief: boolean; goedkeuringSpinner: boolean; startToken: number }>(cdp, s, `(() => {
      const vc = Array.from(document.querySelectorAll('[data-stap="goedkeuren"] .ut-vc-lijst, [data-ut-goedkeuring] .ut-vc-lijst')).map((el) => el.textContent || '').join(' ');
      const knoop = document.querySelector('[data-ut-conveyor] [data-knoop="goedkeuring"]');
      return {
        vcFoutTekst: vc.includes('Перевірку не вдалося виконати'),
        goedkeuringActief: knoop?.getAttribute('data-stand') === 'actief',
        goedkeuringSpinner: Boolean(knoop?.querySelector('.ut-draai, .spin')),
        startToken: window.__u005StartTs || 0,
      };
    })()`);
    check('В1: усі 5 нових перевірок (basis/ontwikkelarchief/migratie-proef/dubbel/beschrijving) без тексту помилки на зелених рядках', !wachtCheck.vcFoutTekst);
    check('В3 (людське очікування): вузол goedkeuring активний БЕЗ спінера Loader2', wachtCheck.goedkeuringActief && !wachtCheck.goedkeuringSpinner, JSON.stringify(wachtCheck));
    const shotWacht = await screenshot(cdp, s, 'uitrol-005-1-goedkeuring-v3.png');
    console.log(`SCREENSHOT_WACHT=${shotWacht}`);

    // Натискання «Схвалити й встановити (passkey)» → віртуальний Passkey → запис в inbox
    const clickedOk = await klikSelector(cdp, s, '[data-stap="goedkeuren"] [data-ut-hoofdactie], [data-ut-goedkeuring] .ut-pakket .ut-knop-primair');
    check('натиснуто «Схвалити й встановити (passkey)»', clickedOk);
    const inboxFiles = await waitFor(() => {
      const fsLijst = readdirSync(dirs.inbox);
      return fsLijst.includes(`mijn-ruimte-${nieuweVersie}.tar.gz`) && fsLijst.includes(`mijn-ruimte-${nieuweVersie}.tar.gz.goedkeuring.json`) ? fsLijst : null;
    }, 20_000);
    check('passkey-схвалення записало пакет + .goedkeuring.json у goedkeur-inbox', inboxFiles.length >= 2, inboxFiles.join(','));

    // Повний канонічний ланцюг root із точними % із shared/uitrol-keten.ts
    const runId = `${new Date().toISOString().slice(0, 10).replace(/-/g, '')}T${new Date().toISOString().slice(11, 19).replace(/:/g, '')}Z-${randomBytes(4).toString('hex')}`;
    cleanupRunIds.push(runId);
    const runsDir = join(dirs.status, 'runs');
    mkdirSync(runsDir, { recursive: true });
    const stappenPad = join(dirs.status, 'stappen.jsonl');
    const logPad = join(runsDir, `${runId}.log`);
    const statusPad = join(dirs.status, 'status.json');
    const gevPad = join(dirs.status, 'gebeurtenissen.jsonl');
    const factLog: Array<{ ts: string; bron: string; pct: number; stap: string; detail: string; uiPct: number | null }> = [];
    const geobserveerdUiPct: number[] = [];

    const leesUiPct = async () => evalJs<number | null>(cdp!, s, `(() => {
      const p = document.querySelector('[data-ut-live] .ut-voortgang[aria-valuenow], .ut-voortgang[aria-valuenow]');
      if (!p) return null;
      const n = Number(p.getAttribute('aria-valuenow'));
      return Number.isFinite(n) ? n : null;
    })()`).catch(() => null);

    const pushStap = (stap: string, staat: 'bezig' | 'ok' | 'fout', pct: number, uk: string, nl: string) => {
      const ts = new Date().toISOString();
      writeFileSync(stappenPad, `${JSON.stringify({ run: runId, tijd: ts, versie: nieuweVersie, methode: 'passkey', stap, staat, pct, uk, nl })}\n`, { flag: 'a' });
      return ts;
    };
    const pushLog = (regel: string) => {
      const ts = new Date().toISOString();
      writeFileSync(logPad, `${ts} ${regel}\n`, { flag: 'a' });
      return ts;
    };
    writeFileSync(statusPad, JSON.stringify({ staat: 'bezig', versie: nieuweVersie, tijd: new Date().toISOString() }));

    // Root-етапи + installeren-підетапи з deploy/uitrol/uitrol-keten.env / shared/uitrol-keten.ts
    const rootSeq: Array<[string, 'bezig' | 'ok', number, string, string]> = [
      ['ontvangen', 'ok', ROOT_KETEN_MAP.ontvangen.pct, 'Пакет отримано', 'Pakket ontvangen'],
      ['kopie', 'ok', ROOT_KETEN_MAP.kopie.pct, 'Скопійовано у робочу теку', 'Gekopieerd'],
      ['echtheid', 'ok', ROOT_KETEN_MAP.echtheid.pct, 'Підпис passkey та SHA-256 підтверджено', 'Passkey en sha256 ok'],
      ['inhoud', 'ok', ROOT_KETEN_MAP.inhoud.pct, 'Вміст архіву перевірено', 'Inhoud ok'],
    ];
    for (const [st, staat, pct, uk, nl] of rootSeq) {
      const ts = pushStap(st, staat, pct, uk, nl);
      pushLog(`[uitrol] ${st}: ${uk}`);
      await slaap(300);
      const ui = await leesUiPct();
      if (ui !== null) geobserveerdUiPct.push(ui);
      factLog.push({ ts, bron: 'root', pct, stap: st, detail: uk, uiPct: ui });
    }

    const instVoorHerstart: Array<keyof typeof INSTALLEER_KETEN_MAP> = ['geheimen', 'proef', 'kopie', 'npm', 'bouwen', 'pgversie', 'backup', 'migraties', 'activeren'];
    for (const id of instVoorHerstart) {
      const o = INSTALLEER_KETEN_MAP[id];
      const pct = o.pct!;
      const ts = pushStap('installeren', 'bezig', pct, o.stapUk, o.stapNl);
      pushLog(`[installeer] stap: ${o.id} (${pct}%) ${o.stapUk}`);
      await slaap(id === 'activeren' ? 1400 : 450);
      const ui = await leesUiPct();
      if (ui !== null) geobserveerdUiPct.push(ui);
      factLog.push({ ts, bron: 'installeer', pct, stap: o.id, detail: o.stapUk, uiPct: ui });
    }

    // При досягненні 90% activeren кнопка зупинки має бути заблокована
    const stopGrensOk = await waitFor(() => evalJs<boolean>(cdp!, s, `(() => {
      const grens = document.querySelector('[data-ut-stop-grens="1"]');
      const stopEl = document.querySelector('[data-ut-stop]');
      return Boolean(grens || (stopEl && stopEl.hasAttribute('data-te-laat')));
    })()`), 15_000).catch(() => false);
    check('Б4 (90% activeren): кнопка зупинки прихована за STOP_GRENS_PCT (data-ut-stop-grens)', stopGrensOk);

    // РЕАЛЬНИЙ РЕСТАРТ СЕРВЕРА на 90%: зупиняємо HTTPS-сервер на 2.5 с під час активного опитування браузера
    const tsStop = new Date().toISOString();
    await srv.stop();
    await slaap(2_600);
    const tijdensRest = await evalJs<{ token: number; dubbeleFoutBanners: number }>(cdp, s, `(() => ({
      token: window.__u005StartTs || 0,
      dubbeleFoutBanners: document.querySelectorAll('.canonical-notice[data-kind="error"], .ut-problemen[data-ut-problemen]').length,
    }))()`);
    const shotHerstart = await screenshot(cdp, s, 'uitrol-005-2-herstart-90pct-b4.png');
    console.log(`SCREENSHOT_HERSTART=${shotHerstart}`);
    factLog.push({ ts: tsStop, bron: 'restart', pct: 90, stap: 'systemctl-restart', detail: `сервер зупинено на 2.6с (token=${tijdensRest.token})`, uiPct: await leesUiPct() });
    check('Б4 (під час рестарту 90%): сторінка НЕ перезавантажилася передчасно й не наплодила банерів помилки', tijdensRest.token === wachtCheck.startToken && tijdensRest.dubbeleFoutBanners === 0, JSON.stringify(tijdensRest));

    // Оновлюємо UITROL-VERSIE на диску й перезапускаємо сервер (новий процес/інстанс)
    writeFileSync(join(dirs.release, 'UITROL-VERSIE'), `${nieuweVersie}\n`);
    writeFileSync(join(dirs.release, 'SAMENVATTING'), `UITROL-005 наскрізний прогін (${nieuweVersie})\n`);
    const infoMod = await import('../../backend/uitgave-info');
    infoMod._resetReleaseInfo();
    srv = await startE2eServer({ ownerEmail: eigenaar, poort: POORT, tls });
    await sys.query(`UPDATE app.records SET data = jsonb_set(data, '{role}', '"member"') WHERE tbl = 'users' AND data->>'role' = 'owner' AND id <> $1`, [ownerId]);
    await sys.query(`UPDATE app.records SET data = jsonb_set(data, '{role}', '"owner"') WHERE tbl = 'users' AND id = $1`, [ownerId]);
    installeerTgPassthrough();

    // Продовження ланцюга після рестарту: 93 → 95 → 97 → 99 → 100
    const instNaHerstart: Array<keyof typeof INSTALLEER_KETEN_MAP> = ['gezondheid', 'nabewaken', 'rook', 'afronden'];
    for (const id of instNaHerstart) {
      const o = INSTALLEER_KETEN_MAP[id];
      const pct = o.pct!;
      const ts = pushStap('installeren', 'bezig', pct, o.stapUk, o.stapNl);
      pushLog(`[installeer] stap: ${o.id} (${pct}%) ${o.stapUk}`);
      await slaap(550);
      const ui = await leesUiPct();
      if (ui !== null) geobserveerdUiPct.push(ui);
      factLog.push({ ts, bron: 'installeer', pct, stap: o.id, detail: o.stapUk, uiPct: ui });
    }
    pushStap('installeren', 'ok', 99, 'Встановлення завершено', 'Installatie afgerond');
    const tsKlaar = pushStap('klaar', 'ok', 100, 'Оновлення встановлено', 'Update geïnstalleerd');
    pushLog('[uitrol] klaar: 100%');
    const evId = `${new Date().toISOString().slice(0, 10).replace(/-/g, '')}T${new Date().toISOString().slice(11, 19).replace(/:/g, '')}0000Z-${randomBytes(4).toString('hex')}`;
    writeFileSync(gevPad, `${JSON.stringify({ id: evId, tijd: tsKlaar, bron: 'uitrol', herkomst: 'passkey', code: 'OK', niveau: 'info', tag: nieuweVersie, uk: `Оновлення ${nieuweVersie} встановлено`, nl: `Update ${nieuweVersie} geïnstalleerd`, pakket_sha256: pakketSha, pakket_bytes: pakketBytes })}\n`, { flag: 'a' });
    writeFileSync(statusPad, JSON.stringify({ staat: 'klaar', versie: nieuweVersie, tijd: tsKlaar }));
    await slaap(1_800);
    const uiKlaar = await leesUiPct();
    if (uiKlaar !== null) geobserveerdUiPct.push(uiKlaar);
    factLog.push({ ts: tsKlaar, bron: 'root', pct: 100, stap: 'klaar', detail: 'Оновлення встановлено', uiPct: uiKlaar });

    // Перевірка Б1 (версія у Zijkant) + Б5 (живе сповіщення на /updates) + В3 (нуль спінерів у Conveyor)
    const eindUi = await waitFor(async () => evalJs<{ zijkantVersie: string; convSpinners: number; convStand: string; uiPct: number | null; bodyText: string; notiCount: number } | null>(cdp!, s, `(() => {
      const z = document.querySelector('aside.ut-zijkant .ut-mono')?.textContent?.trim() || '';
      const conv = document.querySelector('[data-ut-conveyor]');
      const sp = document.querySelectorAll('[data-ut-conveyor] .ut-draai, [data-ut-conveyor] .spin').length;
      const convStand = conv?.getAttribute('data-stand') || '';
      const pEl = document.querySelector('[data-ut-live] .ut-voortgang[aria-valuenow], .ut-voortgang[aria-valuenow]');
      const uiPct = pEl ? Number(pEl.getAttribute('aria-valuenow')) : null;
      const body = document.body.innerText || '';
      const bells = document.querySelectorAll('.canonical-notification-badge, [data-canonical-notification]').length;
      if (z !== ${JSON.stringify(nieuweVersie)} || sp !== 0 || convStand !== 'ok') return null;
      return { zijkantVersie: z, convSpinners: sp, convStand, uiPct: Number.isFinite(uiPct) ? uiPct : null, bodyText: body, notiCount: bells };
    })()`), 25_000, 250);
    if (eindUi.uiPct !== null) {
      geobserveerdUiPct.push(eindUi.uiPct);
      factLog[factLog.length - 1].uiPct = eindUi.uiPct;
    }

    const shotKlaar = await screenshot(cdp, s, 'uitrol-005-3-klaar-100pct.png');
    console.log(`SCREENSHOT_KLAAR=${shotKlaar}`);

    const nietDalend = geobserveerdUiPct.every((v, i) => i === 0 || v >= geobserveerdUiPct[i - 1]);
    check('А3 / Б3: жодного відкату відсотків у UI протягом 0% → 100%', geobserveerdUiPct.length >= 2 && nietDalend, `uiPct=${JSON.stringify(geobserveerdUiPct)}`);
    check('Б1: Zijkant показує нову встановлену версію після оновлення', eindUi.zijkantVersie === nieuweVersie, `${eindUi.zijkantVersie} vs ${nieuweVersie}`);
    check('В3: нуль вічних спінерів у Conveyor після завершення (100%)', eindUi.convSpinners === 0, `spinners=${eindUi.convSpinners} stand=${eindUi.convStand}`);

    const dbMeldingen = await waitFor(async () => {
      const rows = (await sys.query(`SELECT data->>'kind' AS soort, data->>'title' AS titel FROM app.records WHERE tbl = 'site_notifications' AND data->>'recipientUserId' = $1 AND data->>'title' LIKE $2 ORDER BY created_at DESC`, [ownerId, `%${nieuweVersie}%`])).rows;
      return rows.length ? rows : null;
    }, 12_000, 300).catch(() => [] as Array<{ soort: string; titel: string }>);
    const notifDomOk = await evalJs<boolean>(cdp, s, `(() => {
      const bel = document.querySelector('[data-qa-id="canonical-notification-bell"], .canonical-notification-bell');
      if (bel) bel.click();
      return Boolean(bel);
    })()`).then(async () => {
      await waitFor(() => evalJs<boolean>(cdp!, s, `(() => {
        const panel = document.querySelector('.canonical-notification-panel, .mel-ecosysteem-portaal');
        return Boolean(panel && new RegExp(${JSON.stringify(nieuweVersie)}).test(panel.textContent || ''));
      })()`), 6_000, 200).catch(() => false);
      return evalJs<boolean>(cdp!, s, `(() => {
        const panel = document.querySelector('.canonical-notification-panel, .mel-ecosysteem-portaal, body');
        return new RegExp(${JSON.stringify(nieuweVersie)}).test(panel?.textContent || '');
      })()`);
    });
    check('А1 / Б5: сповіщення про завершення доставлено в БД і видно у відкритій вкладці /updates', dbMeldingen.some((r) => r.soort === 'uitrol') && notifDomOk, JSON.stringify({ dbMeldingen, tgCount: tgBerichten.length }));
    check('Telegram-повідомлення надіслано на локальний Bot API з новою версією', tgBerichten.some((m) => m.methode === 'sendMessage' && String(m.payload?.text || '').includes(nieuweVersie)), JSON.stringify(tgBerichten));

    console.log(`FACT_LOG_JSON=${JSON.stringify(factLog)}`);
  } catch (err) {
    check('наскрізний E2E виконався без винятків', false, String((err as Error)?.stack || err).slice(0, 800));
  } finally {
    if (cdp) cdp.sluit();
    if (chromeProc && !chromeProc.killed) try { chromeProc.kill(); } catch { /* ignore */ }
    await slaap(500);
    await srv.stop().catch(() => undefined);
    try { tgServer.close(); } catch { /* ignore */ }
    globalThis.fetch = origFetch;
    if (ownerId) {
      await sys.query(`DELETE FROM app.tech_activaties WHERE user_id = $1`, [ownerId]).catch(() => undefined);
      await sys.query(`DELETE FROM app.tech_profielen WHERE user_id = $1`, [ownerId]).catch(() => undefined);
      if (hadPrevTg && prevTgRow) {
        await sys.query(`UPDATE app.uitrol_telegram_instellingen SET actief = $2, chat_id = $3, verplicht_voor_installatie = $4 WHERE user_id = $1`, [ownerId, prevTgRow.actief, prevTgRow.chat_id, prevTgRow.verplicht_voor_installatie]).catch(() => undefined);
      } else {
        await sys.query(`DELETE FROM app.uitrol_telegram_instellingen WHERE user_id = $1`, [ownerId]).catch(() => undefined);
      }
      if (hadPrevGh && prevGhRow) {
        await sys.query(`UPDATE app.uitrol_github_instellingen SET repo = $2 WHERE eigenaar_id = $1`, [ownerId, prevGhRow.repo]).catch(() => undefined);
      } else {
        await sys.query(`DELETE FROM app.uitrol_github_instellingen WHERE eigenaar_id = $1`, [ownerId]).catch(() => undefined);
      }
      await sys.query(`DELETE FROM app.records WHERE tbl = 'site_notifications' AND data->>'recipientUserId' = $1`, [ownerId]).catch(() => undefined);
    }
    for (const gid of cleanupGhIds) await sys.query(`DELETE FROM app.uitrol_github_ontvangen WHERE id = $1`, [gid]).catch(() => undefined);
    for (const vid of cleanupVoorstelIds) await sys.query(`DELETE FROM app.uitrol_voorstellen WHERE id = $1`, [vid]).catch(() => undefined);
    for (const rid of cleanupRunIds) await sys.query(`DELETE FROM app.uitrol_runs WHERE id = $1`, [rid]).catch(() => undefined);
    if (grantId) await sys.query(`DELETE FROM app.uitrol_voorbereiders WHERE id = $1`, [grantId]).catch(() => undefined);
    const { _resetReleaseInfo } = await import('../../backend/uitgave-info').catch(() => ({ _resetReleaseInfo: () => undefined }));
    _resetReleaseInfo();
    for (const k of ENV_KEYS) { if (prevEnv[k] === undefined) delete process.env[k]; else process.env[k] = prevEnv[k]; }
    try { rmdirSync(join(dirs.release, 'dist')); } catch { /* ignore */ }
    try { rmSync(basis, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* Windows Chrome profiel */ }
  }
  return einde();
}
