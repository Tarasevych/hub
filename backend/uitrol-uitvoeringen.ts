// Blijvende geschiedenis van uitrollen: stappen + logregels per run (app.uitrol_runs / app.uitrol_run_regels, migratie 0047).
//
// Root (deploy/uitrol/mijn-ruimte-uitrol.sh) schrijft in /var/lib/mijn-ruimte-uitrol-status (root:mijnruimte 0750):
//   stappen.jsonl        één regel per stap-overgang van een run (ontvangen, kopie, echtheid, inhoud, installeren, klaar)
//   runs/<run>.log       het doorlopende logboek van die run (controles + uitvoer van installeer-app.sh, geheimen gemaskeerd)
//   gebeurtenissen.jsonl uitkomsten (OK, INSTALLATIE_MISLUKT, weigeringen, SSH_OK, …) — ook van runs van vóór deze versie
//   diagnose.json        elke minuut: staat van path-unit, service, vergrendeling, inbox, schijf, journaal (deploy/uitrol/…-diagnose.sh)
// De app leest die bestanden alleen (nooit de 0700-werkmap van root), neemt ze op in de database en toont ze in Admin → «Оновлення».
// Daardoor overleeft de geschiedenis een volgende installatie, een SSH-installatie en het inkorten van de bestanden.
import { readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { getPool, poolUrl } from '../server/platform/pg';
import { parseRootGebeurtenissen, type RootGebeurtenis } from './server-beheer';
import { RUN_STIL_MINUTEN } from '../shared/uitrol-tijden';
import { stapDurenUitRegels, verwachtUitRuns, type VerwachtDuren } from '../shared/uitrol-duur';
import { INSTALLEER_KETEN_ONDERDELEN, ketenPctVoorSub, ketenSubVanRegel, type KetenSub } from '../shared/uitrol-keten';
import {
  extraheerGitMetadata,
  leegKetenDurenMs,
  normaliseerKetenDurenMs,
  type KetenDurenMs,
} from '../shared/uitrol-wachtrij';
import { slaGebeurtenisOp } from './meldingen-ecosysteem';
import { alsGebruiker } from './ai-toestemmingen';
import { releaseInfo } from './uitgave-info';

const statusDir = () => process.env.OPDRACHT_STATUS_DIR || '/var/lib/mijn-ruimte-uitrol-status';
const sys = () => getPool('systeem');

export const RUN_ID = /^\d{8}T\d{6}Z-[0-9a-f]{8}$/;
const STAPPEN = ['ontvangen', 'kopie', 'echtheid', 'inhoud', 'installeren', 'klaar'] as const;
export type Stap = (typeof STAPPEN)[number];
// «nazorg» (0062): terugdraaien door de bewaker na een storing; «opdracht»: terugdraaien via het dashboard. Beide komen uit TERUG_OK-gebeurtenissen van de installer.
const METHODEN = ['passkey', 'handtekening', 'gitops', 'opdracht', 'ssh', 'nazorg'] as const;
export type Methode = (typeof METHODEN)[number];
export type RunStaat = 'bezig' | 'klaar' | 'mislukt' | 'geweigerd' | 'afgebroken';
export const RUN_STATEN: readonly RunStaat[] = ['bezig', 'klaar', 'mislukt', 'geweigerd', 'afgebroken'];
export type Sub = KetenSub;
/** Een run zonder nieuwe stap- of logregel langer dan dit (en niet «bezig» volgens status.json) is vastgelopen. */
// 60 min (> systemd-limiet 45 min; een gestopte run meldt zichzelf via de trap als ONDERBROKEN): zie shared/uitrol-tijden.ts.

const tekst = (v: unknown, n: number) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').slice(0, n);
const iso = (v: unknown) => (v ? new Date(v as string).toISOString() : '');
const tijdOk = (v: string) => Number.isFinite(Date.parse(v));

type StapRegel = { run: string; tijd: string; versie: string; methode: Methode; stap: Stap; staat: 'bezig' | 'ok' | 'fout'; pct: number; uk: string; nl: string };
export type RunStap = { stap: Stap; staat: 'bezig' | 'ok' | 'fout'; pct: number; tijd: string; uk: string; nl: string };

export function parseStappen(raw: string): StapRegel[] {
  const uit: StapRegel[] = [];
  for (const regel of raw.split('\n')) {
    if (!regel.trim()) continue;
    try {
      const d = JSON.parse(regel) as Record<string, unknown>;
      const run = String(d.run || ''), stap = String(d.stap || ''), staat = String(d.staat || ''), methode = String(d.methode || '');
      if (!RUN_ID.test(run) || !(STAPPEN as readonly string[]).includes(stap) || !['bezig', 'ok', 'fout'].includes(staat) || !(METHODEN as readonly string[]).includes(methode)) continue;
      const tijd = tekst(d.tijd, 40);
      if (!tijdOk(tijd)) continue;
      const versie = /^\d{8}-\d{6}$/.test(String(d.versie || '')) ? String(d.versie) : '';
      const pct = Math.max(0, Math.min(100, Math.trunc(Number(d.pct) || 0)));
      uit.push({ run, tijd, versie, methode: methode as Methode, stap: stap as Stap, staat: staat as StapRegel['staat'], pct, uk: tekst(d.uk, 300), nl: tekst(d.nl, 300) });
    } catch { /* kapotte regel overslaan */ }
  }
  return uit;
}

/** Welk onderdeel van de installatie? Afgeleid van shared/uitrol-keten.ts. */
export function subVanRegel(regel: string): Sub | 'klaar' | '' {
  return ketenSubVanRegel(regel);
}
export function niveauVanRegel(regel: string): 'info' | 'ok' | 'warn' | 'error' {
  if (/FOUT|\berror\b|ERR!|mislukt|failed|GEWEIGERD|Traceback|exception/i.test(regel) && !/^\[installeer\] (actief|klaar)/.test(regel)) return 'error';
  if (/LET OP|\bwarn(ing)?\b|waarschuwing|automatisch terug/i.test(regel)) return 'warn';
  if (/^\[installeer\] (actief|klaar)|geldig|\bOK\b|gezond/i.test(regel)) return 'ok';
  return 'info';
}
const procentVoor = (sub: Sub): number => ketenPctVoorSub(sub);

async function leesTekst(naam: string): Promise<string> {
  try { return await readFile(path.join(statusDir(), naam), 'utf8'); } catch { return ''; }
}

/** Bouwt per run de samengevatte stappen. De laatste regel per stap telt; volgorde = eerste verschijning. */
export function samenvatRun(regels: StapRegel[]) {
  const per = new Map<Stap, RunStap>();
  for (const r of regels) per.set(r.stap, { stap: r.stap, staat: r.staat, pct: r.pct, tijd: r.tijd, uk: r.uk, nl: r.nl });
  const stappen = [...per.values()];
  const eerste = regels[0], laatste = regels[regels.length - 1];
  const fout = stappen.find((s) => s.staat === 'fout');
  const klaar = stappen.find((s) => s.stap === 'klaar' && s.staat === 'ok');
  const hoogste = Math.max(0, ...regels.filter((r) => r.staat !== 'fout').map((r) => r.pct));
  const staat: RunStaat = klaar ? 'klaar' : fout ? (fout.stap === 'installeren' ? 'mislukt' : 'geweigerd') : 'bezig';
  const bezigStap = [...stappen].reverse().find((s) => s.staat === 'bezig')?.stap || laatste.stap;
  return {
    methode: eerste.methode, versie: regels.find((r) => r.versie)?.versie || '', staat, stap: (fout?.stap || (klaar ? 'klaar' : bezigStap)) as Stap,
    pct: klaar ? 100 : hoogste, stappen, gestart: eerste.tijd, laatsteTijd: laatste.tijd, fout,
  };
}

const eindEvent = (events: RootGebeurtenis[], run: { versie: string; methode: Methode; gestart: string; laatsteTijd: string }) => {
  const van = Date.parse(run.gestart) - 5000, tot = Date.parse(run.laatsteTijd) + 180_000;
  return events.filter((g) => g.bron === 'uitrol' && g.tag === run.versie && (!g.herkomst || g.herkomst === run.methode)
    && Date.parse(g.tijd) >= van && Date.parse(g.tijd) <= tot && (g.code === 'OK' || g.code === 'INSTALLATIE_MISLUKT' || g.niveau !== 'info')).pop();
};

const belGemeldSleutels = new Set<string>();
const belGemeldInVlucht = new Set<string>();
let cachedEigenaarId = '';
let cachedEigenaarTijd = 0;

async function vindEigenaarIdVoorRuns(): Promise<string> {
  if (cachedEigenaarId && Date.now() - cachedEigenaarTijd < 60_000) return cachedEigenaarId;
  if (!poolUrl('systeem')) return '';
  try {
    const { rows } = await sys().query(
      `SELECT id
         FROM app.records
        WHERE tbl = 'users'
          AND data->>'role' = 'owner'
          AND COALESCE(data->>'status', '') NOT IN ('deleted', 'blocked')
        ORDER BY id ASC
        LIMIT 1`,
    );
    cachedEigenaarId = rows[0]?.id ? String(rows[0].id) : '';
    cachedEigenaarTijd = Date.now();
    return cachedEigenaarId;
  } catch {
    return '';
  }
}

async function uitrolRunBelMelden(invoer: {
  externeSleutel: string;
  bron: string;
  soort: 'uitrol.gestart' | 'uitrol.klaar' | 'uitrol.afgebroken' | 'uitrol.teruggedraaid' | 'uitrol.mislukt';
  ernst: 'info' | 'warning' | 'hoog' | 'kritiek';
  titel: string;
  bericht: string;
  runId: string;
  versie: string;
  meta?: Record<string, unknown>;
}): Promise<void> {
  if (belGemeldSleutels.has(invoer.externeSleutel) || belGemeldInVlucht.has(invoer.externeSleutel)) return;
  if (!poolUrl('systeem') && !poolUrl('app')) return;
  belGemeldInVlucht.add(invoer.externeSleutel);
  try {
    const eigenaarId = await vindEigenaarIdVoorRuns();
    if (!eigenaarId) return;
    const sleutel = `run:${invoer.runId}`;
    await slaGebeurtenisOp(
      { userId: eigenaarId, ruimte: 'technisch' },
      {
        externeSleutel: invoer.externeSleutel,
        kanaal: 'systeem',
        subdomein: 'admin',
        bron: invoer.bron,
        soort: invoer.soort,
        ernst: invoer.ernst,
        titel: invoer.titel,
        bericht: invoer.bericht,
        contextLabel: `Оновлення · ${invoer.versie || invoer.runId}`,
        link: `https://admin.tarasevych.com/updates?uitrol=${encodeURIComponent(sleutel)}`,
        meta: { uitrolSleutel: sleutel, runId: invoer.runId, versie: invoer.versie, ...(invoer.meta || {}) },
      },
    );
    belGemeldSleutels.add(invoer.externeSleutel);
    if (belGemeldSleutels.size > 1000) belGemeldSleutels.clear();
  } catch (err) {
    console.warn('[uitrol-runs] slaGebeurtenisOp waarschuwing:', (err as Error).message);
  } finally {
    belGemeldInVlucht.delete(invoer.externeSleutel);
  }
}

export type UitrolGestartOpruimQuery = (sql: string, params?: unknown[]) => Promise<{ rowCount?: number | null; rows?: Record<string, unknown>[] }>;

/**
 * EENHEID-002: закриває стартовий запис `uitrol:run:<id>:gestart` у `app.melding_ecosysteem_gebeurtenissen`
 * (`status = 'opgelost'`), коли запуск уже завершився (`staat !== 'bezig'`), а також прибирає завислі
 * стартові записи для вже завершених запусків у `app.uitrol_runs` або версій `<= actieveVersie`.
 */
export async function sluitUitrolGestartMeldingVoorRun(
  invoer: { eigenaarId: string; runId: string; klaarTijd?: string | null },
  voerUit?: (userId: string, fn: (q: UitrolGestartOpruimQuery) => Promise<number>) => Promise<number>,
): Promise<number> {
  if (!invoer.eigenaarId || !invoer.runId) return 0;
  const tijd = invoer.klaarTijd && tijdOk(invoer.klaarTijd) ? invoer.klaarTijd : new Date().toISOString();
  const runner = voerUit ?? ((uid, fn) => alsGebruiker(uid, (q) => fn(q as unknown as UitrolGestartOpruimQuery)));
  try {
    return await runner(invoer.eigenaarId, async (q) => {
      const r = await q(
        `UPDATE app.melding_ecosysteem_gebeurtenissen
            SET status = 'opgelost',
                bijgewerkt_op = GREATEST(bijgewerkt_op, $3::timestamptz)
          WHERE user_id = $1
            AND ruimte = 'technisch'
            AND externe_sleutel = ('uitrol:run:' || $2 || ':gestart')
            AND status <> 'opgelost'`,
        [invoer.eigenaarId, invoer.runId, tijd],
      );
      return Number(r.rowCount ?? 0);
    });
  } catch (err) {
    console.warn('[uitrol-runs] sluitUitrolGestartMeldingVoorRun waarschuwing:', (err as Error).message);
    return 0;
  }
}

export async function ruimVerouderdeUitrolGestartMeldingenOp(
  invoer: { eigenaarId: string; afgerondeRunIds: readonly string[]; actieveVersie?: string | null; ookWeesStartZonderActief?: boolean },
  voerUit?: (userId: string, fn: (q: UitrolGestartOpruimQuery) => Promise<number>) => Promise<number>,
): Promise<number> {
  if (!invoer.eigenaarId) return 0;
  const sleutels = invoer.afgerondeRunIds.filter(Boolean).map((id) => `uitrol:run:${id}:gestart`);
  const actieveV = String(invoer.actieveVersie ?? releaseInfo().versie ?? '').trim();
  const weesOpruimen = invoer.ookWeesStartZonderActief === true;
  if (!sleutels.length && !actieveV && !weesOpruimen) return 0;
  const runner = voerUit ?? ((uid, fn) => alsGebruiker(uid, (q) => fn(q as unknown as UitrolGestartOpruimQuery)));
  try {
    return await runner(invoer.eigenaarId, async (q) => {
      let totaal = 0;
      if (sleutels.length || actieveV) {
        const r = await q(
          `UPDATE app.melding_ecosysteem_gebeurtenissen
              SET status = 'opgelost',
                  bijgewerkt_op = GREATEST(bijgewerkt_op, now())
            WHERE user_id = $1
              AND ruimte = 'technisch'
              AND status NOT IN ('opgelost', 'archief')
              AND (bron = 'uitrol.gestart' OR COALESCE(meta->>'soort', '') = 'uitrol.gestart' OR externe_sleutel LIKE 'uitrol:run:%:gestart')
              AND (
                (cardinality($2::text[]) > 0 AND externe_sleutel = ANY($2::text[]))
                OR ($3::text <> '' AND COALESCE(meta->>'versie', '') <> '' AND (meta->>'versie') <= $3::text)
              )`,
          [invoer.eigenaarId, sleutels, actieveV],
        );
        totaal += Number(r.rowCount ?? 0);
      }
      if (weesOpruimen) {
        const rWees = await q(
          `UPDATE app.melding_ecosysteem_gebeurtenissen
              SET status = 'opgelost',
                  bijgewerkt_op = GREATEST(bijgewerkt_op, now())
            WHERE user_id = $1
              AND ruimte = 'technisch'
              AND status NOT IN ('opgelost', 'archief')
              AND (
                bron = 'uitrol.gestart'
                OR COALESCE(meta->>'soort', '') = 'uitrol.gestart'
                OR externe_sleutel LIKE 'uitrol:run:%:gestart'
                OR externe_sleutel LIKE 'uitrol:github:ophalen:%'
                OR bron = 'uitrol.wachtrij'
              )
              AND bijgewerkt_op < now() - interval '3 minutes'`,
          [invoer.eigenaarId],
        );
        totaal += Number(rWees.rowCount ?? 0);
      }
      return totaal;
    });
  } catch (err) {
    console.warn('[uitrol-runs] ruimVerouderdeUitrolGestartMeldingenOp waarschuwing:', (err as Error).message);
    return 0;
  }
}

let laatsteGestartOpruimMs = 0;

// ------------------------------------------------------------------------------------------------ opnemen (root → database)
const gezienLog = new Map<string, { size: number; mtimeMs: number }>();
// UITROL-004: уникаємо повного перечитування всіх runs/*.log (сотні МБ) і сотень послідовних SQL-запитів кожні 700 мс у простої.
let laatsteSyncDir = '';
let laatsteBestandenVinger = '';
let laatsteVolleSync = 0;
let heeftActieveRunInGeheugen = true;
const klaarRunVinger = new Map<string, string>();
const verwerkteEvents = new Set<string>();
let laatsteSync = 0;
let syncLoopt: Promise<void> | null = null;

async function statusBestandenVinger(dir: string): Promise<string> {
  const paden = ['stappen.jsonl', 'gebeurtenissen.jsonl', 'status.json', 'installeer.log', 'runs'];
  const delen = await Promise.all(
    paden.map((p) => stat(path.join(dir, p)).then((s) => `${p}:${s.size}:${Math.trunc(s.mtimeMs)}`).catch(() => `${p}:-`)),
  );
  return delen.join('|');
}

/** Alle nieuwe stappen, logregels en uitkomsten van root in de database zetten. Veilig om vaak aan te roepen (gedeeld, ≥ 700 ms apart). */
export function runsSynchroniseren(force = false): Promise<void> {
  if (syncLoopt) return force ? syncLoopt.then(() => runsSynchroniseren(true)) : syncLoopt;
  if (!force && Date.now() - laatsteSync < 700) return Promise.resolve();
  syncLoopt = (async () => {
    try { await synchroniseerEcht(force); laatsteSync = Date.now(); }
    catch (err) { console.error('[uitrol-runs] synchroniseren mislukt:', (err as Error).message); }
    finally { syncLoopt = null; }
  })();
  return syncLoopt;
}

async function synchroniseerEcht(force = false) {
  const dir = statusDir();
  if (dir !== laatsteSyncDir) {
    laatsteSyncDir = dir;
    laatsteBestandenVinger = '';
    laatsteVolleSync = 0;
    heeftActieveRunInGeheugen = true;
    gezienLog.clear();
    klaarRunVinger.clear();
    verwerkteEvents.clear();
  }
  const vingerVooraf = await statusBestandenVinger(dir);
  if (!force && !heeftActieveRunInGeheugen && vingerVooraf === laatsteBestandenVinger && Date.now() - laatsteVolleSync < 60_000) {
    return;
  }

  const [stappenRaw, eventsRaw, statusRaw] = await Promise.all([
    leesTekst('stappen.jsonl'),
    leesTekst('gebeurtenissen.jsonl'),
    leesTekst('status.json'),
  ]);
  const events = parseRootGebeurtenissen(eventsRaw);
  let statusBezig = '';
  try { const st = JSON.parse(statusRaw) as Record<string, string>; if (st.staat === 'bezig') statusBezig = String(st.versie || ''); } catch { /* geen status */ }

  const perRun = new Map<string, StapRegel[]>();
  for (const r of parseStappen(stappenRaw)) { const l = perRun.get(r.run); if (l) l.push(r); else perRun.set(r.run, [r]); }

  let nogBezig = Boolean(statusBezig);
  const afgerondeRuns: string[] = [];
  const afgerondeTelegram: Array<{
    versie: string;
    staat: RunStaat;
    methode: Methode;
    code: string;
    reden: string;
    diagnose: string[];
    klaarTijd: string;
  }> = [];
  for (const [id, regels] of perRun) {
    const s = samenvatRun(regels);
    const ev = eindEvent(events, s);
    let code = '', uk = '', nl = '';
    if (ev) { code = ev.code; uk = ev.uk; nl = ev.nl; }
    else if (s.fout) { uk = s.fout.uk; nl = s.fout.nl; code = s.staat === 'mislukt' ? 'INSTALLATIE_MISLUKT' : 'GEWEIGERD'; }
    else if (s.staat === 'klaar') { code = 'OK'; uk = s.stappen.find((x) => x.stap === 'klaar')?.uk || ''; nl = s.stappen.find((x) => x.stap === 'klaar')?.nl || ''; }
    let staat: RunStaat = s.staat;
    // Root meldt een onderbreking (SIGTERM/timeout) of een interne fout zelf (trap in mijn-ruimte-uitrol.sh): dat is «перервано», geen weigering.
    if (ev && (ev.code === 'AFGEBROKEN' || ev.code === 'ONDERBROKEN')) staat = 'afgebroken';
    const runSleutel = `${dir}|${id}`;
    const runVinger = `${staat}|${s.stap}|${s.pct}|${regels.length}|${s.laatsteTijd}|${code}|${ev?.reden || ''}`;
    if (!force && staat !== 'bezig' && klaarRunVinger.get(runSleutel) === runVinger) {
      continue;
    }
    // Een run zonder nieuwe regel (stap of log) die root niet meer als «bezig» meldt, is vastgelopen.
    const logTijd = staat === 'bezig'
      ? await stat(path.join(dir, 'runs', `${id}.log`)).then((x) => x.mtimeMs).catch(() => 0)
      : 0;
    const laatsteActiviteit = Math.max(Date.parse(s.laatsteTijd), logTijd);
    if (staat === 'bezig' && Date.now() - laatsteActiviteit > RUN_STIL_MINUTEN * 60_000 && statusBezig !== s.versie) {
      staat = 'afgebroken'; code = 'RUN_STIL';
      uk = 'Запуск зупинився без завершення (немає нових записів від сервера). Перегляньте журнал і діагностику.'; nl = 'De run is gestopt zonder einde (geen nieuwe regels van de server). Bekijk het logboek en de diagnose.';
    }
    if (staat === 'bezig') nogBezig = true;
    const klaarTijd = staat === 'bezig' ? null : (ev?.tijd || s.laatsteTijd);
    // Oorzaak (punt 6): de echte foutregel + context uit de gebeurtenis van root; blijft bij de run, ook als het logboek wordt ingekort.
    const reden = ev?.reden ? tekst(ev.reden, 400) : '';
    const contextLijst = (ev?.context || []).slice(0, 8).map((r) => tekst(r, 300));
    const context = JSON.stringify(contextLijst);
    const upd = await sys().query(`INSERT INTO app.uitrol_runs (id, methode, versie, staat, stap, pct, code, uk, nl, stappen, gestart_op, bijgewerkt_op, geeindigd_op, reden, context)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11, $12, $13, $14, $15::jsonb)
      ON CONFLICT (id) DO UPDATE SET methode = EXCLUDED.methode, versie = EXCLUDED.versie, staat = EXCLUDED.staat, stap = EXCLUDED.stap,
        pct = GREATEST(app.uitrol_runs.pct, EXCLUDED.pct), code = EXCLUDED.code, uk = EXCLUDED.uk, nl = EXCLUDED.nl, stappen = EXCLUDED.stappen,
        bijgewerkt_op = EXCLUDED.bijgewerkt_op, geeindigd_op = EXCLUDED.geeindigd_op, reden = EXCLUDED.reden, context = EXCLUDED.context
      WHERE app.uitrol_runs.staat IN ('bezig', 'afgebroken') OR app.uitrol_runs.stappen IS DISTINCT FROM EXCLUDED.stappen OR app.uitrol_runs.reden IS DISTINCT FROM EXCLUDED.reden
      RETURNING id, (xmax = 0) AS nieuw`,
      [id, s.methode, s.versie, staat, s.stap, s.pct, tekst(code, 40), tekst(uk, 300), tekst(nl, 300), JSON.stringify(s.stappen), s.gestart, s.laatsteTijd, klaarTijd, reden, context]);
    if (staat !== 'bezig') {
      klaarRunVinger.set(runSleutel, runVinger);
      if (klaarRunVinger.size > 500) klaarRunVinger.clear();
    }
    if (upd.rows[0] && upd.rows[0].nieuw && staat === 'bezig' && Date.now() - Date.parse(s.gestart) < 30 * 60_000) {
      await uitrolRunBelMelden({
        externeSleutel: `uitrol:run:${id}:gestart`,
        bron: 'uitrol.gestart',
        soort: 'uitrol.gestart',
        ernst: 'info',
        titel: `Розпочато встановлення ${s.versie || id} / Installatie ${s.versie || id} gestart`,
        bericht: uk || nl || `Запуск ${s.versie || id} (${s.methode}) розпочато на сервері.`,
        runId: id,
        versie: s.versie,
        meta: { methode: s.methode, stap: s.stap, pct: s.pct },
      });
    }
    if (upd.rows[0] && staat !== 'bezig') {
      afgerondeRuns.push(id);
      if (poolUrl('systeem') || poolUrl('app')) {
        const eigId = await vindEigenaarIdVoorRuns();
        if (eigId) await sluitUitrolGestartMeldingVoorRun({ eigenaarId: eigId, runId: id, klaarTijd });
      }
      if (klaarTijd && Date.now() - Date.parse(klaarTijd) < 30 * 60_000) {
        const isTerugdraai = code === 'TERUG_OK' || code === 'SSH_TERUG';
        const isKlaar = !isTerugdraai && staat === 'klaar';
        const isAfgebroken = !isTerugdraai && staat === 'afgebroken';
        await uitrolRunBelMelden({
          externeSleutel: `uitrol:run:${id}:${staat}:${code || 'eind'}`,
          bron: isTerugdraai
            ? 'uitrol.teruggedraaid'
            : isKlaar
              ? 'uitrol.klaar'
              : isAfgebroken
                ? 'uitrol.afgebroken'
                : 'uitrol.mislukt',
          soort: isTerugdraai
            ? 'uitrol.teruggedraaid'
            : isKlaar
              ? 'uitrol.klaar'
              : isAfgebroken
                ? 'uitrol.afgebroken'
                : 'uitrol.mislukt',
          ernst: isKlaar ? 'info' : isTerugdraai || isAfgebroken ? 'warning' : 'kritiek',
          titel: isTerugdraai
            ? `Виконано відкат випуску ${s.versie || id} / Terugdraaien van uitgave ${s.versie || id} uitgevoerd`
            : isKlaar
              ? `Оновлення ${s.versie || id} встановлено / Update ${s.versie || id} geïnstalleerd`
              : isAfgebroken
                ? `Встановлення ${s.versie || id} перервано / Installatie van ${s.versie || id} afgebroken`
                : `Помилка встановлення ${s.versie || id} / Installatie van ${s.versie || id} mislukt`,
          bericht: tekst(reden || uk || nl || code || staat, 400),
          runId: id,
          versie: s.versie,
          meta: { staat, code, methode: s.methode },
        });
        afgerondeTelegram.push({
          versie: s.versie,
          staat,
          methode: s.methode,
          code: tekst(code, 40),
          reden: reden || tekst(uk || nl, 300),
          diagnose: contextLijst.slice(0, 4),
          klaarTijd,
        });
      }
    }
  }

  await logregelsOpnemen(dir, force);
  await oudeUitkomstenOpnemen(events, perRun, dir, force);
  await voorstelKoppelen();
  await pakketKoppelen(events, dir, force);
  if ((force || afgerondeRuns.length > 0 || Date.now() - laatsteGestartOpruimMs > 5 * 60_000) && (poolUrl('systeem') || poolUrl('app'))) {
    laatsteGestartOpruimMs = Date.now();
    try {
      const eigId = await vindEigenaarIdVoorRuns();
      if (eigId) {
        const nietBezigRows = await sys()
          .query(`SELECT id FROM app.uitrol_runs WHERE staat <> 'bezig' ORDER BY gestart_op DESC LIMIT 200`)
          .then((r) => r.rows.map((x) => String(x.id)))
          .catch(() => afgerondeRuns);
        const samengevoegd = Array.from(new Set([...afgerondeRuns, ...nietBezigRows]));
        let ghActief = false;
        if (!nogBezig) {
          try {
            const ghMod = await import('./uitrol-github-ontvangen');
            ghActief = ghMod.leesActieveGithubDownloads(eigId).length > 0;
          } catch { ghActief = false; }
        }
        await ruimVerouderdeUitrolGestartMeldingenOp({
          eigenaarId: eigId,
          afgerondeRunIds: samengevoegd,
          actieveVersie: releaseInfo().versie || '',
          ookWeesStartZonderActief: !nogBezig && !ghActief,
        });
      }
    } catch {
      /* opruimen van verouderde uitrol.gestart is best-effort */
    }
  }
  heeftActieveRunInGeheugen = nogBezig;
  laatsteBestandenVinger = await statusBestandenVinger(dir);
  laatsteVolleSync = Date.now();
  if (afgerondeRuns.length) {
    try { const s = await import('./uitrol-stroom'); for (const id of afgerondeRuns) await s.stroomVastleggenVanRun(id); } catch (err) { console.error('[uitrol-runs] stroom-bewijs:', (err as Error).message); }
  }
  if (afgerondeTelegram.length) {
    for (const r of afgerondeTelegram) {
      const soort = r.code === 'TERUG_OK' || r.code === 'SSH_TERUG'
        ? 'teruggedraaid'
        : r.staat === 'klaar'
          ? 'geinstalleerd'
          : 'mislukt';
      void import('./uitrol-telegram').then((t) => t.stuurTelegramUitrolGebeurtenis({
        soort,
        versie: r.versie,
        methode: r.methode,
        code: r.code,
        reden: r.reden,
        diagnose: r.diagnose,
      })).catch(() => undefined);
    }
  }
}

/**
 * Het blijvend bewaarde archief (audit 18.10.2026, punt 4) bij de run zetten: root (OK) en de SSH-installer (SSH_OK) schrijven pad,
 * sha256 en grootte in de uitkomstregel. Daarna kan «Історія» «Завантажити цей випуск» aanbieden en kan de site op GitHub publiceren.
 * Nieuw archief gekoppeld en automatisch publiceren aan → de publicatie in de wachtrij (dynamische import: geen kringverwijzing).
 */
async function pakketKoppelen(events: RootGebeurtenis[], dir = statusDir(), force = false) {
  const nieuw: string[] = [];
  for (const g of events) {
    if (g.bron !== 'uitrol' || !g.pakketPad || !g.pakketSha256) continue;
    const evSleutel = `${dir}|pak|${g.id}|${g.code}|${g.pakketSha256}`;
    if (!force && verwerkteEvents.has(evSleutel)) continue;
    let r;
    if (g.code === 'SSH_OK') {
      r = await sys().query(`UPDATE app.uitrol_runs SET pakket_pad = $2, pakket_sha256 = $3, pakket_grootte = $4, pakket_geleverd_sha256 = $5, pakket_herkomst = $6
          WHERE id = $1 AND pakket_pad = '' RETURNING id`,
        [`ssh-${g.id}`, g.pakketPad, g.pakketSha256, g.pakketBytes || 0, g.geleverdSha256 || '', g.pakketHerkomst || '']);
    } else if (g.code === 'OK' && /^\d{8}-\d{6}$/.test(g.tag || '')) {
      r = await sys().query(`UPDATE app.uitrol_runs SET pakket_pad = $2, pakket_sha256 = $3, pakket_grootte = $4, pakket_geleverd_sha256 = $6, pakket_herkomst = $7
          WHERE id = (SELECT id FROM app.uitrol_runs WHERE versie = $1 AND staat = 'klaar' AND methode <> 'ssh' AND pakket_pad = ''
                      AND gestart_op <= $5::timestamptz + interval '1 minute' ORDER BY gestart_op DESC LIMIT 1) RETURNING id`,
        [g.tag, g.pakketPad, g.pakketSha256, g.pakketBytes || 0, g.tijd, g.geleverdSha256 || '', g.pakketHerkomst || '']);
    } else continue;
    verwerkteEvents.add(evSleutel);
    if (verwerkteEvents.size > 2000) verwerkteEvents.clear();
    for (const row of r.rows) nieuw.push(String(row.id));
  }
  if (!nieuw.length) return;
  try { const m = await import('./uitrol-github'); for (const id of nieuw) m.naInstallatie(id); } catch (err) { console.error('[uitrol-runs] github-wachtrij:', (err as Error).message); }
  try { const t = await import('./uitrol-telegram'); for (const id of nieuw) t.naInstallatieTelegram(id); } catch (err) { console.error('[uitrol-runs] telegram-wachtrij:', (err as Error).message); }
  try { const s = await import('./uitrol-stroom'); for (const id of nieuw) await s.stroomVastleggenVanRun(id); } catch (err) { console.error('[uitrol-runs] stroom-pakket:', (err as Error).message); }
}

/**
 * Het logboek van één run, zo leesbaar als het kan:
 *  1. runs/<run>.log (het eigen logboek van de run, door root geschreven);
 *  2. installeer.log (de staart van het logboek van de LAATSTE run) — vangnet voor het geval runs/<run>.log voor de app onleesbaar is
 *     (een oudere versie van het root-script maakte dat bestand met de groep root, waardoor de terminal op de site leeg bleef).
 *     Dit bestand telt alleen als het zelf bewijst bij deze run te horen: de eerste «[uitrol] run <id>»-regel moet dit id zijn.
 */
export async function leesRunLog(id: string): Promise<{ raw: string; size: number; mtimeMs: number; bron: 'run' | 'installeer' } | null> {
  const eigen = path.join(statusDir(), 'runs', `${id}.log`);
  try { const [raw, st] = [await readFile(eigen, 'utf8'), await stat(eigen)]; return { raw, size: st.size, mtimeMs: st.mtimeMs, bron: 'run' }; } catch { /* ontbreekt of onleesbaar: vangnet */ }
  const vangnet = path.join(statusDir(), 'installeer.log');
  try {
    const [raw, st] = [await readFile(vangnet, 'utf8'), await stat(vangnet)];
    const kop = /^\[uitrol\] run (\S+?):/m.exec(raw);
    if (!kop || kop[1] !== id) return null;
    return { raw, size: st.size, mtimeMs: st.mtimeMs, bron: 'installeer' };
  } catch { return null; }
}

async function logregelsOpnemen(dir = statusDir(), force = false) {
  let namen: string[] = [];
  try { namen = (await readdir(path.join(dir, 'runs'))).filter((n) => n.endsWith('.log') && RUN_ID.test(n.slice(0, -4))).map((n) => n.slice(0, -4)); } catch { /* map ontbreekt of onleesbaar */ }
  // Ook runs waarvan het eigen logboek niet leesbaar is (of nog niet bestaat) komen in aanmerking: lopende, of recent afgesloten zonder regels.
  const kandidaten = (await sys().query(`SELECT id FROM app.uitrol_runs WHERE methode <> 'ssh' AND (staat = 'bezig' OR (log_regels = 0 AND bijgewerkt_op > now() - interval '12 hours')) ORDER BY gestart_op DESC LIMIT 5`)).rows
    .map((r) => String(r.id)).filter((i) => RUN_ID.test(i));
  for (const id of new Set([...namen, ...kandidaten])) {
    const logSleutel = `${dir}|${id}`;
    // UITROL-004: перевіряємо stat(runs/<id>.log) ПЕРЕД readFile, щоб не читати в пам'ять мегабайти незмінених логів на кожній синхронізації.
    const eigenPad = path.join(dir, 'runs', `${id}.log`);
    const eigenSt = await stat(eigenPad).catch(() => null);
    if (eigenSt) {
      const vorig = gezienLog.get(logSleutel);
      if (!force && vorig && vorig.size === eigenSt.size && vorig.mtimeMs === eigenSt.mtimeMs) continue;
    }
    const log = await leesRunLog(id);
    if (!log) continue;
    const vorig = gezienLog.get(logSleutel);
    if (vorig && vorig.size === log.size && vorig.mtimeMs === log.mtimeMs) continue;
    const { rows } = await sys().query('SELECT log_regels, sub, pct, staat, stap FROM app.uitrol_runs WHERE id = $1', [id]);
    if (!rows[0]) continue; // run nog niet opgenomen (stappen volgen zo)
    const lijnen = log.raw.split('\n'); if (lijnen[lijnen.length - 1] === '') lijnen.pop();
    const al = Number(rows[0].log_regels);
    if (lijnen.length > al) {
      const nieuw = lijnen.slice(al, al + 2000);
      let sub = String(rows[0].sub || '') as Sub;
      let installatieKlaar = false;
      for (const l of nieuw) { const v = subVanRegel(l); if (v === 'klaar') installatieKlaar = true; else if (v) sub = v; }
      // Het logboek heeft geen tijdstempels. Wordt het live gevolgd (poll ≈ 1,5 s), dan is de opnametijd binnen ±2 s juist. Komt een run pas laat in beeld
      // (pagina later geopend, app herstart), dan zouden alle regels dezelfde tijd krijgen: dan verdelen we ze evenredig tussen de laatst bekende tijd
      // (of het begin van de run) en het tijdstip waarop root het bestand voor het laatst schreef.
      const van = Date.parse(String((await sys().query('SELECT COALESCE((SELECT max(tijd) FROM app.uitrol_run_regels WHERE run_id = $1), (SELECT gestart_op FROM app.uitrol_runs WHERE id = $1)) AS t', [id])).rows[0]?.t || ''));
      const tot = Math.min(Date.now(), log.mtimeMs);
      const nu = Date.now();
      const tijden = nieuw.map((_, i) => new Date(Number.isFinite(van) && tot - van > 3000 && nieuw.length > 1 && nu - tot > 3000 ? van + ((tot - van) * (i + 1)) / nieuw.length : nu).toISOString());
      await sys().query(`INSERT INTO app.uitrol_run_regels (run_id, nr, niveau, tekst, tijd)
        SELECT $1, n, l, t, w FROM unnest($2::int[], $3::text[], $4::text[], $5::timestamptz[]) AS x(n, l, t, w) ON CONFLICT DO NOTHING`,
      [id, nieuw.map((_, i) => al + i), nieuw.map((l) => niveauVanRegel(l)), nieuw.map((l) => tekst(l, 600)), tijden]);
      // Het percentage groeit met de onderdelen van de installatie, maar alleen zolang root de stap «installeren» als bezig meldt.
      const bezigInstalleren = rows[0].staat === 'bezig' && rows[0].stap === 'installeren';
      await sys().query(`UPDATE app.uitrol_runs SET log_regels = $2, sub = $3, pct = CASE WHEN $4::boolean THEN GREATEST(pct, $5::int) ELSE pct END,
        bijgewerkt_op = now() WHERE id = $1`,
      [id, al + nieuw.length, sub, bezigInstalleren && !installatieKlaar, procentVoor(sub)]);
    }
    gezienLog.set(logSleutel, { size: log.size, mtimeMs: log.mtimeMs });
  }
}

/**
 * Uitkomsten zonder stappen: SSH-installaties en runs van vóór deze versie van het root-script. Zo komt de geschiedenis die al in
 * gebeurtenissen.jsonl staat (laatste 500) vanzelf in de database. Nooit dubbel: bestaat er al een run met dezelfde versie en methode
 * binnen 15 minuten, dan is dat dezelfde uitrol.
 */
/** Waarde in goedgekeurd_door voor een installatie via SSH (de site toont daar «SSH, root, без passkey» met uitleg). */
export const SSH_ROOT_GOEDKEURING = 'ssh-root';
async function oudeUitkomstenOpnemen(events: RootGebeurtenis[], perRun: Map<string, StapRegel[]>, dir = statusDir(), force = false) {
  for (const g of events) {
    if (g.bron !== 'uitrol') continue;
    const tijd = g.tijd; if (!tijdOk(tijd)) continue;
    const evSleutel = `${dir}|oud|${g.id}|${g.code}|${tijd}`;
    if (!force && verwerkteEvents.has(evSleutel)) continue;
    // SSH-installatie/-terugdraaiing, en (0062) terugdraaien via dashboard (opdracht) of bewaker (nazorg): de installer schrijft TERUG_OK met die herkomst.
    // «besluit» (22.10.2026, §15): terugdraaien op een met passkey ondertekend besluit van de eigenaar — in de geschiedenis als methode 'opdracht', wie = 'passkey'.
    const terug = g.code === 'TERUG_OK' && (g.herkomst === 'opdracht' || g.herkomst === 'nazorg' || g.herkomst === 'besluit') ? (g.herkomst === 'besluit' ? 'opdracht' : g.herkomst) : '';
    if (g.code === 'SSH_OK' || g.code === 'SSH_TERUG' || terug) {
      const insOud = await sys().query(`INSERT INTO app.uitrol_runs (id, methode, versie, release, staat, stap, pct, code, uk, nl, stappen, bron_commit, wie, adres, gestart_op, bijgewerkt_op, geeindigd_op)
        VALUES ($1, $12, $2, $3, 'klaar', 'klaar', 100, $4, $5, $6, $7::jsonb, $8, $9, $10, $11, $11, $11) ON CONFLICT (id) DO NOTHING RETURNING id`,
      [`${terug || 'ssh'}-${g.id}`, g.pakket || '', g.release || g.tag || '', g.code, tekst(g.uk, 300), tekst(g.nl, 300),
        JSON.stringify([{ stap: 'klaar', staat: 'ok', pct: 100, tijd, uk: tekst(g.uk, 300), nl: tekst(g.nl, 300) }]), g.bronCommit || g.commit || '', g.wie || '', g.adres || '', tijd, terug || 'ssh']);
      // Pakketgegevens van een SSH-installatie (29.10.2026): wie voorbereidde, «SSH, root, zonder passkey», sha256 en grootte.
      if (g.code === 'SSH_OK' && (g.auteur || g.agent || g.goedkeuring || g.pakketSha256)) {
        await sys().query(`UPDATE app.uitrol_runs SET voorbereider = CASE WHEN voorbereider = '' THEN $2 ELSE voorbereider END,
            goedgekeurd_door = CASE WHEN goedgekeurd_door = '' THEN $3 ELSE goedgekeurd_door END,
            sha256 = CASE WHEN sha256 = '' THEN $4 ELSE sha256 END, bytes = CASE WHEN bytes = 0 THEN $5 ELSE bytes END WHERE id = $1`,
        [`ssh-${g.id}`, [g.auteur, g.agent].filter(Boolean).join(' · '), g.goedkeuring === 'ssh-root' ? SSH_ROOT_GOEDKEURING : '', g.pakketSha256 || '', g.pakketBytes || 0]);
      }
      verwerkteEvents.add(evSleutel);
      if (insOud.rows[0] && Date.now() - Date.parse(tijd) < 30 * 60_000) {
        const isTerug = g.code === 'SSH_TERUG' || Boolean(terug);
        const runOudId = `${terug || 'ssh'}-${g.id}`;
        const versieOud = g.pakket || g.release || g.tag || '';
        await uitrolRunBelMelden({
          externeSleutel: `uitrol:run:${runOudId}:${g.code}`,
          bron: isTerug ? 'uitrol.teruggedraaid' : 'uitrol.klaar',
          soort: isTerug ? 'uitrol.teruggedraaid' : 'uitrol.klaar',
          ernst: isTerug ? 'warning' : 'info',
          titel: isTerug
            ? `Виконано відкат випуску ${versieOud || runOudId} / Terugdraaien van uitgave ${versieOud || runOudId} uitgevoerd`
            : `Оновлення ${versieOud || runOudId} встановлено / Update ${versieOud || runOudId} geïnstalleerd`,
          bericht: tekst(g.uk || g.nl || '', 300),
          runId: runOudId,
          versie: versieOud,
          meta: { methode: terug || 'ssh', code: g.code },
        });
        void import('./uitrol-telegram').then((t) => t.stuurTelegramUitrolGebeurtenis({
          soort: isTerug ? 'teruggedraaid' : 'geinstalleerd',
          versie: versieOud,
          methode: terug || 'ssh',
          code: g.code,
          commit: g.bronCommit || g.commit || '',
          door: g.wie || '',
          reden: tekst(g.uk || g.nl || '', 300),
        })).catch(() => undefined);
      }
      continue;
    }
    const methode = g.herkomst && (METHODEN as readonly string[]).includes(g.herkomst) ? (g.herkomst as Methode) : null;
    if (!methode || methode === 'ssh') continue;
    const eind = g.code === 'OK' || g.code === 'INSTALLATIE_MISLUKT' || g.niveau !== 'info';
    if (!eind) continue;
    const versie = /^\d{8}-\d{6}$/.test(g.tag || '') ? (g.tag as string) : '';
    // Hoort deze uitkomst bij een run met stappen? Dan is die al opgenomen.
    const heeftRun = [...perRun.values()].some((r) => r[0].methode === methode && r[0].versie === versie && Math.abs(Date.parse(r[0].tijd) - Date.parse(tijd)) < 15 * 60_000);
    if (heeftRun) { verwerkteEvents.add(evSleutel); continue; }
    const staat: RunStaat = g.code === 'OK' ? 'klaar' : g.code === 'INSTALLATIE_MISLUKT' ? 'mislukt' : 'geweigerd';
    const dubbel = await sys().query(`SELECT 1 FROM app.uitrol_runs WHERE versie = $1 AND methode = $2 AND gestart_op BETWEEN $3::timestamptz - interval '15 minutes' AND $3::timestamptz + interval '15 minutes' LIMIT 1`, [versie, methode, tijd]);
    if (dubbel.rows[0]) { verwerkteEvents.add(evSleutel); continue; }
    const laatsteStap: Stap = staat === 'klaar' ? 'klaar' : staat === 'mislukt' ? 'installeren' : 'echtheid';
    await sys().query(`INSERT INTO app.uitrol_runs (id, methode, versie, staat, stap, pct, code, uk, nl, stappen, gestart_op, bijgewerkt_op, geeindigd_op)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11, $11, $11) ON CONFLICT (id) DO NOTHING`,
    [`ev-${g.id}`, methode, versie, staat, laatsteStap, staat === 'klaar' ? 100 : 0, g.code, tekst(g.uk, 300), tekst(g.nl, 300),
      JSON.stringify([{ stap: laatsteStap, staat: staat === 'klaar' ? 'ok' : 'fout', pct: staat === 'klaar' ? 100 : 0, tijd, uk: tekst(g.uk, 300), nl: tekst(g.nl, 300) }]), tijd]);
    verwerkteEvents.add(evSleutel);
  }
}

/** Pakketgegevens (sha256, commit, wie bereidde voor, wat veranderde) bij de run bewaren, zodat ze blijven staan als het voorstel wordt opgeruimd. */
async function voorstelKoppelen() {
  await sys().query(`WITH k AS (
      SELECT r.id AS rid, (SELECT v.id FROM app.uitrol_voorstellen v WHERE v.versie = r.versie AND v.beslist_op IS NOT NULL AND v.beslist_op <= r.gestart_op + interval '2 minutes'
                           ORDER BY v.beslist_op DESC LIMIT 1) AS vid
        FROM app.uitrol_runs r WHERE r.voorstel_id IS NULL AND r.methode = 'passkey' AND r.versie <> '')
    UPDATE app.uitrol_runs r SET voorstel_id = v.id, sha256 = v.sha256, bytes = v.bytes, bron_commit = COALESCE(v.bron_commit, r.bron_commit),
        voorbereider = v.voorbereider_label, goedgekeurd_door = COALESCE(v.beslist_door, ''), wijzigingen = left(v.wijzigingen, 8000)
      FROM k JOIN app.uitrol_voorstellen v ON v.id = k.vid WHERE r.id = k.rid`);
}

// ------------------------------------------------------------------------------------------------ lezen (API)
export type RunTelegramStand = {
  gearchiveerd: boolean;
  archiefId: string;
  status: string;
  chatId: string;
  messageThreadId: number | null;
  aantalDelen: number;
  manifestMsgId: number | null;
  voltooidOp: string;
};

const BUILD_ONDERDELEN = INSTALLEER_KETEN_ONDERDELEN.filter((o) => o.knoop === 'voorbereiding').map((o) => o.id);
const DB_ONDERDELEN = INSTALLEER_KETEN_ONDERDELEN.filter((o) => o.knoop === 'database').map((o) => o.id);
const ACTIVATE_ONDERDELEN = INSTALLEER_KETEN_ONDERDELEN.filter((o) => o.knoop === 'overschakelen' || o.knoop === 'gezondheid').map((o) => o.id);

function somOnderdelenMs(duren: Record<string, number>, ids: readonly string[]): number | null {
  let som = 0;
  let gevonden = false;
  for (const id of ids) {
    const val = duren[id];
    if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
      som += val;
      gevonden = true;
    }
  }
  return gevonden ? Math.round(som) : null;
}

type RunVerrijkingExtra = {
  regels?: Array<{ tijd: string; tekst: string }>;
  voorstel?: {
    id?: string;
    aangemaaktOp?: string;
    bijgewerktOp?: string;
    beslistOp?: string;
    voorcontroleTijd?: string;
    pakketMeta?: unknown;
    wijzigingen?: string;
  } | null;
  preflightMs?: number | null;
};

function berekenRunKetenEnMeta(r: any, extra?: RunVerrijkingExtra): {
  ketenDurenMs: KetenDurenMs;
  ketenDetailDurenMs: {
    root: Record<'ontvangen' | 'kopie' | 'echtheid' | 'inhoud', number | null>;
    installeer: Record<string, number>;
    totaalMs: number | null;
  };
  gitBranch: string | null;
  taakId: string | null;
} {
  const stappen = Array.isArray(r.stappen) ? (r.stappen as RunStap[]) : [];
  const stapTijd = (naam: string): number => {
    const s = stappen.find((x) => x && x.stap === naam && x.tijd);
    const t = s ? Date.parse(String(s.tijd)) : NaN;
    return Number.isFinite(t) ? t : NaN;
  };
  const staat = String(r.staat || '');
  const tGestart = Date.parse(iso(r.gestart_op));
  const tEindRaw = r.geeindigd_op ? Date.parse(iso(r.geeindigd_op)) : staat === 'bezig' ? Date.now() : Date.parse(iso(r.bijgewerkt_op));
  const tEind = Number.isFinite(tEindRaw) ? tEindRaw : NaN;

  const tOntvangen = stapTijd('ontvangen');
  const tKopie = stapTijd('kopie');
  const tEchtheid = stapTijd('echtheid');
  const tInhoud = stapTijd('inhoud');
  const instStap = stappen.find((x) => x && x.stap === 'installeren');
  const tInstallerenEind = stapTijd('installeren');
  const tKlaar = stapTijd('klaar');

  // ВАЖЛИВО: r.stappen зберігає ОСТАННЮ подію кожного stap (тобто tInstallerenEind — час ЗАВЕРШЕННЯ встановлення, не початку!).
  // Початок етапу «installeren» беремо з першого [installeer]-запису в app.uitrol_run_regels, щоб час встановлення не затікав у rootInhoud/verifyMs.
  const eersteInstalleerRegel = extra?.regels?.find((reg) => /^\[installeer\]\s+/i.test(reg.tekst));
  const tInstalleerStartRegel = eersteInstalleerRegel ? Date.parse(eersteInstalleerRegel.tijd) : NaN;
  const tInstallerenStart = Number.isFinite(tInstalleerStartRegel)
    ? tInstalleerStartRegel
    : instStap?.staat === 'bezig' && Number.isFinite(tInstallerenEind)
      ? tInstallerenEind
      : NaN;

  const diff = (van: number, tot: number): number | null =>
    Number.isFinite(van) && Number.isFinite(tot) && tot >= van ? Math.round(tot - van) : null;

  const rootOntvangen = diff(tOntvangen, Number.isFinite(tKopie) ? tKopie : tEchtheid);
  const rootKopie = diff(tKopie, Number.isFinite(tEchtheid) ? tEchtheid : tInhoud);
  const rootEchtheid = diff(tEchtheid, Number.isFinite(tInhoud) ? tInhoud : tInstallerenStart);
  const inhoudEind = Number.isFinite(tInstallerenStart)
    ? tInstallerenStart
    : staat === 'geweigerd' && !Number.isFinite(tInstallerenEind)
      ? tEind
      : NaN;
  const rootInhoud = diff(tInhoud, inhoudEind);

  const instDuren = extra?.regels?.length
    ? stapDurenUitRegels(extra.regels, Number.isFinite(tKlaar) ? new Date(tKlaar).toISOString() : Number.isFinite(tEind) ? new Date(tEind).toISOString() : '')
    : {};

  const voorstel = extra?.voorstel || null;
  const vDuren = normaliseerKetenDurenMs((voorstel?.pakketMeta as { ketenDurenMs?: unknown } | undefined)?.ketenDurenMs);

  const transferDelen = [vDuren.transfer, rootOntvangen].filter((x): x is number => x !== null);
  const transferMs = transferDelen.length ? Math.round(transferDelen.reduce((a, b) => a + b, 0)) : null;

  const verifyDelen = [vDuren.verify, rootKopie, rootEchtheid, rootInhoud].filter((x): x is number => x !== null);
  const verifyMs = verifyDelen.length ? Math.round(verifyDelen.reduce((a, b) => a + b, 0)) : null;

  let approvalMs = vDuren.approval;
  if (approvalMs === null && voorstel?.beslistOp) {
    const beslistTs = Date.parse(voorstel.beslistOp);
    const refStr = voorstel.voorcontroleTijd || voorstel.aangemaaktOp || '';
    const refTs = Date.parse(refStr);
    if (Number.isFinite(beslistTs) && Number.isFinite(refTs) && beslistTs >= refTs) {
      approvalMs = Math.round(beslistTs - refTs);
    } else if (Number.isFinite(beslistTs) && Number.isFinite(tGestart) && tGestart >= beslistTs) {
      approvalMs = Math.round(tGestart - beslistTs);
    }
  }

  const buildMs = somOnderdelenMs(instDuren, BUILD_ONDERDELEN);
  const databaseMs = somOnderdelenMs(instDuren, DB_ONDERDELEN);
  let activateMs = somOnderdelenMs(instDuren, ACTIVATE_ONDERDELEN);
  if (activateMs === null && Number.isFinite(tKlaar) && extra?.regels?.length) {
    const actRegel = extra.regels.find((reg) => /^\[installeer\] stap: (?:activeren|gezondheid)\b/.test(reg.tekst));
    if (actRegel) {
      const tAct = Date.parse(actRegel.tijd);
      if (Number.isFinite(tAct) && tKlaar >= tAct) activateMs = Math.round(tKlaar - tAct);
    }
  }

  const ketenDurenMs: KetenDurenMs = {
    ...leegKetenDurenMs(),
    selected: vDuren.selected,
    preflight: vDuren.preflight ?? extra?.preflightMs ?? null,
    transfer: transferMs,
    verify: verifyMs,
    approval: approvalMs,
    build: buildMs,
    database: databaseMs,
    activate: activateMs,
  };

  const totaalMs = Number.isFinite(tGestart) && Number.isFinite(tEind) && tEind >= tGestart ? Math.round(tEind - tGestart) : null;
  const meta = extraheerGitMetadata({
    pakketMeta: voorstel?.pakketMeta,
    voorbereider: r.voorbereider,
    wijzigingen: r.wijzigingen || voorstel?.wijzigingen,
    context: r.context,
  });

  return {
    ketenDurenMs,
    ketenDetailDurenMs: {
      root: {
        ontvangen: rootOntvangen,
        kopie: rootKopie,
        echtheid: rootEchtheid,
        inhoud: rootInhoud,
      },
      installeer: instDuren,
      totaalMs,
    },
    gitBranch: meta.gitBranch,
    taakId: meta.taakId,
  };
}

const runUit = (r: any, tg?: RunTelegramStand | null, extra?: RunVerrijkingExtra) => {
  const keten = berekenRunKetenEnMeta(r, extra);
  return {
    id: String(r.id), methode: String(r.methode) as Methode, versie: String(r.versie), release: String(r.release || ''), staat: String(r.staat) as RunStaat,
    stap: String(r.stap), sub: String(r.sub || ''), pct: Number(r.pct), code: String(r.code), uk: String(r.uk), nl: String(r.nl), stappen: (r.stappen || []) as RunStap[],
    voorstelId: r.voorstel_id ? String(r.voorstel_id) : '', sha256: String(r.sha256 || ''), bytes: Number(r.bytes || 0), commit: String(r.bron_commit || ''),
    voorbereider: String(r.voorbereider || ''), goedgekeurdDoor: String(r.goedgekeurd_door || ''), wijzigingen: String(r.wijzigingen || ''), wie: String(r.wie || ''), adres: String(r.adres || ''),
    logRegels: Number(r.log_regels || 0), gestart: iso(r.gestart_op), bijgewerkt: iso(r.bijgewerkt_op), geeindigd: iso(r.geeindigd_op),
    reden: String(r.reden || ''), context: (Array.isArray(r.context) ? r.context : []).map(String) as string[],
    // Archief (punt 4): alleen of het er is, de sha256 en de grootte — nooit het pad op de server.
    // 29.10.2026: sha256 van het geleverde archief en de herkomst van het bewaarde bestand ('' = oude rij, onbekend).
    pakket: { bewaard: Boolean(r.pakket_pad), sha256: String(r.pakket_sha256 || ''), grootte: Number(r.pakket_grootte || 0), geleverdSha256: String(r.pakket_geleverd_sha256 || ''), herkomst: String(r.pakket_herkomst || '') as '' | 'geleverd' | 'opnieuw-ingepakt' },
    github: { url: String(r.github_release_url || ''), fout: String(r.github_fout || ''), pogingen: Number(r.github_pogingen || 0), op: iso(r.github_op) },
    telegram: tg || null,
    ketenDurenMs: keten.ketenDurenMs,
    ketenDetailDurenMs: keten.ketenDetailDurenMs,
    gitBranch: keten.gitBranch,
    taakId: keten.taakId,
  };
};
export type RunUit = ReturnType<typeof runUit>;

async function haalRunVerrijking(rows: any[]): Promise<Map<string, RunVerrijkingExtra>> {
  const map = new Map<string, RunVerrijkingExtra>();
  if (!rows.length || !poolUrl('systeem')) return map;
  const runIds = [...new Set(rows.map((r) => String(r.id || '')).filter(Boolean))];
  const voorstelIds = [...new Set(rows.map((r) => String(r.voorstel_id || '')).filter(Boolean))];
  const versies = [...new Set(rows.map((r) => String(r.versie || '')).filter(Boolean))];

  const [regelsRes, voorstellenRes] = await Promise.all([
    sys().query(
      `SELECT run_id, tijd, tekst
         FROM app.uitrol_run_regels
        WHERE run_id = ANY($1::text[])
          AND tekst LIKE '[installeer] stap: %'
        ORDER BY run_id, nr ASC`,
      [runIds],
    ).catch(() => ({ rows: [] as Array<{ run_id: string; tijd: unknown; tekst: string }> })),
    voorstelIds.length || versies.length
      ? sys().query(
          `SELECT id, versie, aangemaakt_op, bijgewerkt_op, beslist_op, voorcontrole, pakket_meta, wijzigingen
             FROM app.uitrol_voorstellen
            WHERE ($1::text[] <> '{}'::text[] AND id::text = ANY($1::text[]))
               OR ($2::text[] <> '{}'::text[] AND versie = ANY($2::text[]))
            ORDER BY (beslist_op IS NOT NULL) DESC, aangemaakt_op DESC`,
          [voorstelIds, versies],
        ).catch(() => ({ rows: [] as any[] }))
      : Promise.resolve({ rows: [] as any[] }),
  ]);

  const regelsPerRun = new Map<string, Array<{ tijd: string; tekst: string }>>();
  for (const reg of regelsRes.rows) {
    const rid = String(reg.run_id || '');
    const t = iso(reg.tijd);
    if (!rid || !t) continue;
    const arr = regelsPerRun.get(rid) || [];
    arr.push({ tijd: t, tekst: String(reg.tekst || '') });
    regelsPerRun.set(rid, arr);
  }

  const voorstelOpId = new Map<string, NonNullable<RunVerrijkingExtra['voorstel']>>();
  const voorstelOpVersie = new Map<string, NonNullable<RunVerrijkingExtra['voorstel']>>();
  for (const v of voorstellenRes.rows) {
    const item: NonNullable<RunVerrijkingExtra['voorstel']> = {
      id: String(v.id || ''),
      aangemaaktOp: iso(v.aangemaakt_op),
      bijgewerktOp: iso(v.bijgewerkt_op),
      beslistOp: iso(v.beslist_op),
      voorcontroleTijd: typeof v.voorcontrole?.tijd === 'string' ? v.voorcontrole.tijd : undefined,
      pakketMeta: v.pakket_meta || null,
      wijzigingen: String(v.wijzigingen || ''),
    };
    if (item.id && !voorstelOpId.has(item.id)) voorstelOpId.set(item.id, item);
    const ver = String(v.versie || '');
    if (ver && !voorstelOpVersie.has(ver)) voorstelOpVersie.set(ver, item);
  }

  for (const r of rows) {
    const rid = String(r.id || '');
    const vid = r.voorstel_id ? String(r.voorstel_id) : '';
    const ver = String(r.versie || '');
    map.set(rid, {
      regels: regelsPerRun.get(rid) || [],
      voorstel: (vid ? voorstelOpId.get(vid) : undefined) || (ver ? voorstelOpVersie.get(ver) : undefined) || null,
    });
  }
  return map;
}

async function haalTelegramStandVoorVersies(versies: string[]): Promise<Map<string, RunTelegramStand>> {
  const uniek = [...new Set(versies.filter(Boolean))];
  const map = new Map<string, RunTelegramStand>();
  if (!uniek.length) return map;
  try {
    const { rows } = await sys().query(
      `SELECT id, versie, status, chat_id, message_thread_id, aantal_delen, manifest_msg_id, voltooid_op, aangemaakt_op
         FROM app.uitrol_telegram_archief
        WHERE versie = ANY($1::text[])
        ORDER BY (status = 'voltooid') DESC, aangemaakt_op DESC`,
      [uniek],
    );
    for (const r of rows) {
      const v = String(r.versie || '');
      if (!v || map.has(v)) continue;
      map.set(v, {
        gearchiveerd: r.status === 'voltooid',
        archiefId: String(r.id || ''),
        status: String(r.status || ''),
        chatId: String(r.chat_id || ''),
        messageThreadId: r.message_thread_id != null ? Number(r.message_thread_id) : null,
        aantalDelen: Number(r.aantal_delen || 1),
        manifestMsgId: r.manifest_msg_id != null ? Number(r.manifest_msg_id) : null,
        voltooidOp: iso(r.voltooid_op || r.aangemaakt_op),
      });
    }
  } catch { /* таблиця необов'язкова */ }
  return map;
}

export type RunFilter = { q?: unknown; staat?: unknown; methode?: unknown; van?: unknown; tot?: unknown; pagina?: unknown; perPagina?: unknown };
const lijst = (v: unknown, toegestaan: readonly string[]) => (Array.isArray(v) ? v : typeof v === 'string' && v ? v.split(',') : []).map(String).filter((x) => toegestaan.includes(x));
const datumOk = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}(T[\d:.]+Z?)?$/.test(v) && Number.isFinite(Date.parse(v)) ? v : '');

export async function runsLijst(f: RunFilter) {
  await runsSynchroniseren();
  const staten = lijst(f.staat, RUN_STATEN), methoden = lijst(f.methode, METHODEN);
  const q = tekst(f.q, 80).trim(), van = datumOk(f.van), tot = datumOk(f.tot);
  const perPagina = Math.max(5, Math.min(50, Math.trunc(Number(f.perPagina) || 15)));
  const pagina = Math.max(1, Math.min(10_000, Math.trunc(Number(f.pagina) || 1)));
  const waar: string[] = []; const p: unknown[] = [];
  const bind = (v: unknown) => { p.push(v); return `$${p.length}`; };
  if (methoden.length) waar.push(`methode = ANY(${bind(methoden)}::text[])`);
  if (van) waar.push(`gestart_op >= ${bind(van)}::timestamptz`);
  if (tot) waar.push(`gestart_op < (${bind(tot)}::timestamptz + interval '1 day')`);
  if (q) {
    const l = bind(`%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
    waar.push(`(versie ILIKE ${l} OR release ILIKE ${l} OR bron_commit ILIKE ${l} OR wie ILIKE ${l} OR voorbereider ILIKE ${l} OR code ILIKE ${l} OR uk ILIKE ${l} OR nl ILIKE ${l} OR wijzigingen ILIKE ${l} OR sha256 ILIKE ${l})`);
  }
  const basis = waar.length ? `WHERE ${waar.join(' AND ')}` : '';
  const tellers = (await sys().query(`SELECT staat, count(*)::int AS n FROM app.uitrol_runs ${basis} GROUP BY staat`, p)).rows as Array<{ staat: string; n: number }>;
  const metStaat = staten.length ? `${basis ? `${basis} AND` : 'WHERE'} staat = ANY(${bind(staten)}::text[])` : basis;
  const totaal = Number((await sys().query(`SELECT count(*)::int AS n FROM app.uitrol_runs ${metStaat}`, p)).rows[0].n);
  const { rows } = await sys().query(`SELECT * FROM app.uitrol_runs ${metStaat} ORDER BY gestart_op DESC, id DESC LIMIT ${bind(perPagina)} OFFSET ${bind((pagina - 1) * perPagina)}`, p);
  const [tgMap, extraMap] = await Promise.all([
    haalTelegramStandVoorVersies(rows.map((r) => String(r.versie || ''))),
    haalRunVerrijking(rows),
  ]);
  return { totaal, pagina, perPagina, paginas: Math.max(1, Math.ceil(totaal / perPagina)), runs: rows.map((r) => runUit(r, tgMap.get(String(r.versie || '')) || null, extraMap.get(String(r.id || '')))), tellers: Object.fromEntries(tellers.map((t) => [t.staat, t.n])) };
}

export async function runDetail(id: unknown) {
  await runsSynchroniseren();
  const rid = String(id || '');
  if (!/^[A-Za-z0-9T:.-]{3,80}$/.test(rid)) return null;
  const { rows } = await sys().query('SELECT * FROM app.uitrol_runs WHERE id = $1', [rid]);
  if (!rows[0]) return null;
  const [tgMap, extraMap] = await Promise.all([
    haalTelegramStandVoorVersies([String(rows[0].versie || '')]),
    haalRunVerrijking([rows[0]]),
  ]);
  const run = runUit(rows[0], tgMap.get(String(rows[0].versie || '')) || null, extraMap.get(String(rows[0].id || '')));
  const ev = parseRootGebeurtenissen(await leesTekst('gebeurtenissen.jsonl'));
  const van = Date.parse(run.gestart) - 60_000, tot = Date.parse(run.geeindigd || run.bijgewerkt) + 180_000;
  const gebeurtenissen = run.methode === 'ssh' ? [] : ev.filter((g) => g.bron === 'uitrol' && (!run.versie || g.tag === run.versie) && Date.parse(g.tijd) >= van && Date.parse(g.tijd) <= tot)
    .map((g) => ({ id: g.id, tijd: g.tijd, code: g.code, niveau: g.niveau, uk: g.uk, nl: g.nl }));
  return { run, gebeurtenissen };
}

export async function runRegels(id: unknown, na: unknown, limiet = 400) {
  const rid = String(id || '');
  const sinds = Math.max(-1, Math.min(1_000_000, Math.trunc(Number(na ?? -1)) || -1));
  const { rows } = await sys().query(`SELECT nr, tijd, niveau, tekst FROM app.uitrol_run_regels WHERE run_id = $1 AND nr > $2 ORDER BY nr LIMIT $3`, [rid, sinds, Math.max(1, Math.min(2000, limiet))]);
  return rows.map((r) => ({ nr: Number(r.nr), tijd: iso(r.tijd), niveau: String(r.niveau) as 'info' | 'ok' | 'warn' | 'error', tekst: String(r.tekst) }));
}

/** Aantal regels per live-aanroep; de browser haalt bij een volle pagina meteen de volgende op (geen wachttijd van een pollinterval). */
export const LIVE_PAGINA = 2000;
// UITROL-002: gebruikelijke duur per installer-onderdeel en van het hele pakket — mediaan van de laatste vijf geslaagde installaties
// (geen ssh, geen terugdraaiingen). De terminal toont ernaast «зазвичай ≈ …»; zonder geschiedenis toont hij alleen wat verstreek.
let verwachtCache: { tijd: number; waarde: VerwachtDuren } | null = null;
export async function verwachteDuren(): Promise<VerwachtDuren> {
  if (verwachtCache && Date.now() - verwachtCache.tijd < 300_000) return verwachtCache.waarde;
  const runs = (await sys().query(`SELECT id, gestart_op, geeindigd_op FROM app.uitrol_runs WHERE staat = 'klaar' AND methode <> 'ssh' AND code NOT IN ('TERUG_OK', 'SSH_TERUG')
      AND geeindigd_op IS NOT NULL AND log_regels > 0 ORDER BY gestart_op DESC LIMIT 5`)).rows;
  const uit: Array<{ duren: Record<string, number>; totaalMs: number }> = [];
  for (const r of runs) {
    const regels = (await sys().query(`SELECT tijd, tekst FROM app.uitrol_run_regels WHERE run_id = $1 AND tekst LIKE '[installeer] stap: %' ORDER BY nr`, [r.id])).rows.map((x) => ({ tijd: iso(x.tijd), tekst: String(x.tekst) }));
    const totaalMs = Date.parse(iso(r.geeindigd_op)) - Date.parse(iso(r.gestart_op));
    if (Number.isFinite(totaalMs) && totaalMs > 0) uit.push({ duren: stapDurenUitRegels(regels, iso(r.geeindigd_op)), totaalMs });
  }
  const waarde = verwachtUitRuns(uit);
  verwachtCache = { tijd: Date.now(), waarde };
  return waarde;
}
/** Eén poll voor de levende kaart: de gekozen (of lopende, of laatste) run met de nieuwe logregels sinds `na`. */
export async function liveStand(runId: unknown, na: unknown) {
  await runsSynchroniseren();
  // UITROL-005 (А4): живий огляд має негайно фіналізувати завершені пропозиції, не чекаючи повного overzicht().
  await import('./uitrol-goedkeuring').then((m) => m.rootUitkomstenOpnemen()).catch(() => undefined);
  let id = String(runId || '');
  if (!id) {
    const bezig = (await sys().query(`SELECT id FROM app.uitrol_runs WHERE staat = 'bezig' ORDER BY gestart_op DESC LIMIT 1`)).rows[0];
    if (bezig) {
      id = String(bezig.id);
    } else {
      // UITROL-005 (А4): якщо щойно схвалена пропозиція чекає старту root, НЕ показуємо старий завершений run.
      const goed = (await sys().query(
        `SELECT id, versie, beslist_op, beslist_door FROM app.uitrol_voorstellen WHERE status = 'goedgekeurd' ORDER BY beslist_op DESC LIMIT 1`,
      )).rows[0];
      if (goed) {
        return {
          run: null,
          regels: [] as Awaited<ReturnType<typeof runRegels>>,
          nu: new Date().toISOString(),
          wachtOpRoot: {
            id: String(goed.id),
            versie: String(goed.versie || ''),
            beslistOp: iso(goed.beslist_op),
            beslistDoor: String(goed.beslist_door || ''),
          },
        };
      }
      id = String((await sys().query('SELECT id FROM app.uitrol_runs ORDER BY gestart_op DESC LIMIT 1')).rows[0]?.id || '');
    }
  }
  if (!id) return { run: null, regels: [] as Awaited<ReturnType<typeof runRegels>>, nu: new Date().toISOString() };
  const { rows } = await sys().query('SELECT * FROM app.uitrol_runs WHERE id = $1', [id]);
  if (!rows[0]) return { run: null, regels: [], nu: new Date().toISOString() };
  const [tgMap, extraMap] = await Promise.all([
    haalTelegramStandVoorVersies([String(rows[0].versie || '')]),
    haalRunVerrijking([rows[0]]),
  ]);
  return { run: runUit(rows[0], tgMap.get(String(rows[0].versie || '')) || null, extraMap.get(String(rows[0].id || ''))), regels: await runRegels(id, na, LIVE_PAGINA), nu: new Date().toISOString(), verwacht: await verwachteDuren().catch(() => null) };
}

export type Diagnose = { tijd: string; leeftijdSec: number; gezond: boolean; problemen: Array<{ code: string; uk: string; nl: string }>; [k: string]: unknown };
/** diagnose.json van root + wat de app zelf ziet (wanneer root voor het laatst een stap schreef, of de statusmap leesbaar is). */
export async function diagnose() {
  let root: Diagnose | null = null;
  try {
    const d = JSON.parse(await readFile(path.join(statusDir(), 'diagnose.json'), 'utf8')) as Diagnose;
    root = { ...d, leeftijdSec: Math.max(0, Math.round((Date.now() - Date.parse(String(d.tijd))) / 1000)) };
  } catch { root = null; }
  let mapOk = true; let stappenTijd = '';
  try { await stat(statusDir()); } catch { mapOk = false; }
  const regels = parseStappen(await leesTekst('stappen.jsonl'));
  if (regels.length) stappenTijd = regels[regels.length - 1].tijd;
  const wacht = (await sys().query(`SELECT id, versie, beslist_op FROM app.uitrol_voorstellen WHERE status = 'goedgekeurd' ORDER BY beslist_op ASC`)).rows
    .map((r) => ({ id: String(r.id), versie: String(r.versie), beslist: iso(r.beslist_op), seconden: Math.max(0, Math.round((Date.now() - new Date(r.beslist_op).getTime()) / 1000)) }));
  return { root, app: { statusMapLeesbaar: mapOk, laatsteStapTijd: stappenTijd, wachtOpRoot: wacht } };
}
