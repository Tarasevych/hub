// Updates goedkeuren met de passkey van de eigenaar (zie deploy/RUNBOOK-VEILIGE-UITROL.md §13).
//
//  1. Een VOORBEREIDER (account, agenttoken tvh_… of MCP-koppeling met een geldige grant uit app.uitrol_voorbereiders) uploadt een
//     pakket in stukken + metadata (wie, commit, wijzigingen, tests). Het komt in de uploads-map van de app met status
//     'wacht-op-goedkeuring' en installeert niets.
//  2. De EIGENAAR opent Admin → «Оновлення» / «Updates» en drukt «Схвалити й встановити». De browser maakt een WebAuthn-assertie
//     (userVerification=required) over een challenge = hash(voorstel-id, versie, sha256, nonce, vervaltijd ≤ 5 min), eenmalig.
//  3. De app controleert de assertie vooraf (snelle melding), kopieert het pakket naar de goedkeur-inbox met een .goedkeuring.json
//     en tikt `aanvraag` aan. Root (mijn-ruimte-goedkeuring.path) controleert ALLES opnieuw tegen de root-sleutels
//     /etc/mijn-ruimte/goedkeur-passkeys.json en de eigen sha256 van zijn kopie; pas dan installeer-app.sh (gezondheid + rollback).
//     Een gecompromitteerde app kan dus niets goedkeuren: zonder de passkey van de eigenaar weigert root.
//  4. Passkeys: elke gebruiker registreert ze zelf in Instellingen → «Способи входу» (backend/toegangssleutels.ts, rpId tarasevych.com).
//     Alleen de eigenaar kan bij een eigen passkey «Може схвалювати оновлення сервера» aanvragen: dan schrijft de app een
//     aanmelding in de goedkeur-inbox. De allereerste wordt via SSH bevestigd (`mijn-ruimte-passkey toevoegen <vingerafdruk>`);
//     volgende met een assertie van een al bekende passkey; intrekken idem. Root beslist, de app vraagt alleen.
// Een agent kan voorbereiden en de stand lezen, NOOIT goedkeuren.
import { createHash, randomBytes } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { copyFile, mkdir, open, readFile, readdir, rename, rm, stat, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import * as kern from '../deploy/goedkeuring/webauthn-kern.mjs';
import { error, isOwnerEmail, json } from '../server/platform';
import { auditToevoegen } from '../server/platform/audit';
import { rateLimit } from '../server/platform/beveiliging';
import { alsSysteem } from '../server/platform/context';
import { db } from '../server/platform/db';
import { getPool, poolUrl } from '../server/platform/pg';
import type { RouterMiddleware } from '../server/platform/router';
import { GOEDGEKEURD_WACHT_MINUTEN } from '../shared/uitrol-tijden';
import { bronCommit } from '../shared/bron-commit';
import { meld, meldingenSluiten } from './melder';
import { slaGebeurtenisOp } from './meldingen-ecosysteem';
import { alsGebruiker } from './ai-toestemmingen';
import { huidigeNamens } from './mcp-namens';
import { ruimteOf } from '../shared/ai-ruimte';
import { zonderGeheim } from '../shared/mcp-klant-model';
import { V2_AGENTEN, isAgentSlug } from '../shared/connector-v2/agenten';
import { parseRootGebeurtenissen, toonbareInstallaties } from './server-beheer';
import { pakketVoorcontrole } from './uitrol-voorcontrole';
import { geinstalleerdeRelease, vraagtRisicoBevestiging } from './uitrol-risico';
import { VereistenFout, proefAanvragen, proefVoorArchief, standaardOmgeving, vereistenStand, vereistenStarten } from './uitrol-vereisten';
import { afwijzingOpGithub, uitrolArchiefToken } from './uitrol-github';
import { ONTWIKKELARCHIEF_REPO } from '../shared/ontwikkelarchief';
import { releaseInfo } from './uitgave-info';
import { diagnose, liveStand, runDetail, runRegels, runsLijst, runsSynchroniseren } from './uitrol-uitvoeringen';
import { huidigeStand } from './uitrol-bron';
import { agentAudit } from './agent-audit';
import { PogingFout, pogingMelden, pogingServerMelden, pogingenLijst } from './uitrol-pogingen';
import { POGING_LIMIETEN } from '../shared/uitrol-pogingen';
import { HERVAT_LIMIETEN, HERVAT_STATUSSEN, pakketBewarenNaUitkomst } from '../shared/uitrol-hervatten';
import { p } from '../shared/hulpmiddel-teksten';
import { ToegangFout, gebruikVastleggen, redenVan, viaAppIngetrokken, wijzigingVastleggen } from './toegang-context';
import {
  bouwCumulatieveWachtrij,
  extraheerGitMetadata,
  isGrantUitgeput,
  normaliseerGrantRechten,
  normaliseerKetenDurenMs,
  rechtenSamenvatting,
  resterendAantal,
  type KetenDurenMs,
  type LimietModus,
  type ToegangNiveau,
} from '../shared/uitrol-wachtrij';
import {
  actieveSleutelStand,
  SleutelFout,
  sleutelAanmaken,
  sleutelIntrekken,
  sleutelRoteren,
  sleutelsLijst,
  sleutelSynchroniseren,
} from './uitrol-sleutels';
import {
  releaseSelectiefAanvragen,
  releasesRegisterLijst,
  releaseVergelijkEnPlan,
  releaseWijzigingVastleggen,
  SelectiefFout,
} from './uitrol-selectief-terugdraaien';
import { evalueerDrieFactoren, normaliseerHerkomst, type HerkomstKanaal } from '../shared/uitrol-drie-factoren';
import {
  VerdeeldeOpslagFout,
  verdeeldeOpslagControleer,
  verdeeldeOpslagKnoopOpslaan,
  verdeeldeOpslagKnoopVerwijderen,
  verdeeldeOpslagManifest,
  verdeeldeOpslagOefenHerstel,
  verdeeldeOpslagOverzicht,
} from './verdeelde-opslag-beheer';
import {
  UitrolOpmerkingFout,
  opmerkingAanwezigheidBijwerken,
  opmerkingBewerken,
  opmerkingConceptOpslaan,
  opmerkingenEscalatieControle,
  opmerkingenExporteren,
  opmerkingenLijst,
  opmerkingenZoeken,
  opmerkingGeheimTonen,
  opmerkingGelezenExporteren,
  opmerkingGelezenMarkeren,
  opmerkingHerschrijvenMetAi,
  opmerkingModeratieUitvoeren,
  opmerkingPlaatsen,
  opmerkingReactieWisselen,
  opmerkingVastzetten,
  opmerkingVersiesLijst,
  verwerkGeplandeUitrolOpmerkingen,
  opmerkingVerwijderen,
  verkennenArtefactAanpassen,
  verkennenArtefactenLijst,
  verkennenArtefactOpslaan,
  verkennenArtefactVerwijderen,
} from './uitrol-opmerkingen';

export const UITROL_LIMIETEN = Object.freeze({
  maxBytes: 300 * 1024 * 1024,
  maxStuk: 512 * 1024,
  voorbereiderMaxDagen: 30,
  /** «Tot intrekking»: geen einddatum. In de database een vaste verre datum + vlag `onbepaald` (migratie 0052). */
  onbepaaldToegestaan: true,
  voorstelWachtDagen: 7,
  uploadUren: 24,
  openPerVoorbereider: 15,
  uitdagingMs: 5 * 60 * 1000,
  wachtendeAanmeldingen: 5,
});
export type Soort = 'account' | 'agenttoken' | 'mcp-koppeling' | 'agent';
export type Onderwerp = { soort: Soort; id: string; accountId: string };
export const SOORTEN: readonly Soort[] = ['account', 'agenttoken', 'mcp-koppeling', 'agent'];

// ------------------------------------------------------------------------------------------------ paden (tests: omgeving)
const voorstelDir = () => process.env.UITROL_VOORSTEL_DIR || path.join(process.env.UPLOADS_DIR || '/srv/data/uploads', 'uitrol-voorstellen');
const goedkeurInbox = () => process.env.GOEDKEUR_INBOX || '/srv/mijn-ruimte/goedkeur-inbox';
const sleutelsPad = () => process.env.GOEDKEUR_SLEUTELS || '/etc/mijn-ruimte/goedkeur-passkeys.json';
const rechtenPad = () => process.env.MCP_RECHTEN_PAD || '/etc/mijn-ruimte/mcp-rechten.json';
const statusDir = () => process.env.OPDRACHT_STATUS_DIR || '/var/lib/mijn-ruimte-uitrol-status';
const pakketPad = (id: string) => path.join(voorstelDir(), `${id}.tar.gz`);
const sys = () => getPool('systeem');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const VERSIE = /^[0-9]{8}-[0-9]{6}$/;
const SHA = /^[0-9a-f]{64}$/;
const iso = (v: unknown) => (v ? new Date(v as string).toISOString() : '');
/** Vaste «einde» van een grant zonder termijn (migratie 0052: CHECK onbepaald ⇒ verloopt_op = deze datum). */
export const ONBEPAALD_EINDE = '9999-12-31T00:00:00.000Z';
const tekst = (v: unknown, n: number) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').slice(0, n);
const nonceNieuw = () => randomBytes(32).toString('base64url');

export class UitrolFout extends Error { constructor(public code: string, public status = 400) { super(code); } }
function fout(code: string, status = 400): never { throw new UitrolFout(code, status); }

async function auditeer(ownerId: string | null, actorId: string | null, action: string, result: string, details: Record<string, unknown>) {
  // Een mislukte auditregel mag de actie zelf niet breken, maar mag ook nooit stil verdwijnen: altijd in het servicelogboek.
  await auditToevoegen({ ownerId, actorId, action, type: 'beveiliging', result, details, service: 'admin' })
    .catch((err) => { console.error(`[uitrol-goedkeuring] AUDIT MISLUKT (${action}):`, (err as Error).message); });
}

const preflightTijden = new Map<string, { gestartMs: number; duurMs: number | null }>();
const PREFLIGHT_VENSTER_MS = 2 * 60 * 60_000;

function registreerPreflightStart(accountId: string) {
  const uid = String(accountId || '').trim();
  if (!uid) return;
  preflightTijden.set(uid, { gestartMs: Date.now(), duurMs: null });
}

function registreerPreflightEind(accountId: string) {
  const uid = String(accountId || '').trim();
  if (!uid) return;
  const huidig = preflightTijden.get(uid);
  if (!huidig) return;
  if (huidig.duurMs === null) {
    huidig.duurMs = Math.max(1, Date.now() - huidig.gestartMs);
  }
}

function neemPreflightDuurMs(accountId: string): number | null {
  const uid = String(accountId || '').trim();
  if (!uid) return null;
  const huidig = preflightTijden.get(uid);
  if (!huidig) return null;
  if (Date.now() - huidig.gestartMs > PREFLIGHT_VENSTER_MS) {
    preflightTijden.delete(uid);
    return null;
  }
  if (typeof huidig.duurMs === 'number' && Number.isFinite(huidig.duurMs)) {
    return Math.max(0, Math.round(huidig.duurMs));
  }
  return Math.max(1, Date.now() - huidig.gestartMs);
}

async function uitrolGoedkeuringBelMelden(invoer: {
  eigenaarId: string;
  externeSleutel: string;
  bron: string;
  soort: string;
  ernst: 'info' | 'waarschuwing' | 'kritiek';
  titel: string;
  bericht: string;
  uitrolSleutel: string;
  meta?: Record<string, unknown>;
}) {
  if (!poolUrl('systeem') && !poolUrl('app')) return;
  const uid = String(invoer.eigenaarId || '').trim();
  if (!uid) return;
  const link = `https://admin.tarasevych.com/updates?uitrol=${encodeURIComponent(invoer.uitrolSleutel)}`;
  await slaGebeurtenisOp(
    { userId: uid, ruimte: 'technisch' },
    {
      externeSleutel: invoer.externeSleutel,
      kanaal: 'systeem',
      subdomein: 'admin',
      bron: invoer.bron,
      soort: invoer.soort,
      ernst: invoer.ernst,
      titel: invoer.titel,
      bericht: invoer.bericht,
      contextLabel: 'Admin · Оновлення',
      link,
      meta: { uitrolSleutel: invoer.uitrolSleutel, ...(invoer.meta || {}) },
    },
  ).catch((err) => {
    console.warn('[uitrol-goedkeuring] slaGebeurtenisOp waarschuwing:', (err as Error).message);
  });
}

// ------------------------------------------------------------------------------------------------ root-bestanden (alleen lezen)
export async function leesSleutels() {
  try { return kern.normaliseerSleutelbestand(JSON.parse(await readFile(sleutelsPad(), 'utf8'))); }
  catch { return kern.normaliseerSleutelbestand({}); }
}
export async function schakelaarAan(): Promise<boolean> {
  try { return JSON.parse(await readFile(rechtenPad(), 'utf8'))['passkey-goedkeuring'] === true; } catch { return false; }
}

// ------------------------------------------------------------------------------------------------ voorbereiders (grants)
const grantUit = (r: any) => {
  const toegangNiveau: ToegangNiveau = r.toegang_niveau === 'installeren' ? 'installeren' : 'uploaden';
  const limietModus: LimietModus = (['periode', 'eenmalig', 'aantal', 'bevestiging_per_keer'].includes(String(r.limiet_modus || ''))
    ? String(r.limiet_modus)
    : 'periode') as LimietModus;
  const maxAantal = r.max_aantal === null || r.max_aantal === undefined ? null : Number(r.max_aantal);
  const gebruiktAantal = Number(r.gebruikt_aantal || 0);
  const bevestigingPerKeer = r.bevestiging_per_keer === true || limietModus === 'bevestiging_per_keer';
  const uitgeput = isGrantUitgeput({ limietModus, maxAantal, gebruiktAantal });
  return {
    id: String(r.id), soort: r.soort as Soort, onderwerp: String(r.onderwerp), accountId: String(r.account_id), label: String(r.label),
    gegevenDoor: String(r.gegeven_door), gegevenOp: iso(r.gegeven_op), verlooptOp: iso(r.verloopt_op), ingetrokkenOp: iso(r.ingetrokken_op),
    onbepaald: r.onbepaald === true, bron: (r.bron === 'ai-beleid' ? 'ai-beleid' : 'handmatig') as 'ai-beleid' | 'handmatig',
    toegangNiveau, limietModus, maxAantal, gebruiktAantal, bevestigingPerKeer,
    status: r.ingetrokken_op ? 'ingetrokken' : new Date(r.verloopt_op).getTime() <= Date.now() ? 'verlopen' : uitgeput ? 'uitgeput' : 'actief',
  };
};

/** Geldige grant voor een van de onderwerpen (in volgorde: specifiek eerst), en het account is nog in orde (niet geblokkeerd). */
export async function actieveGrant(onderwerpen: Onderwerp[]) {
  for (const o of onderwerpen) {
    if (!SOORTEN.includes(o.soort) || !o.id || !o.accountId) continue;
    const { rows } = await sys().query(
      `SELECT g.* FROM app.uitrol_voorbereiders g
         LEFT JOIN app.records r ON r.tbl = 'users' AND r.id = g.account_id
        WHERE g.soort = $1 AND g.onderwerp = $2 AND g.account_id = $3 AND g.ingetrokken_op IS NULL AND g.verloopt_op > now()
          AND (g.max_aantal IS NULL OR g.gebruikt_aantal < g.max_aantal)
          AND r.id IS NOT NULL AND COALESCE(r.data->>'status', '') NOT IN ('blocked', 'rejected', 'deleted')
          AND COALESCE((r.data->>'retiredAt')::numeric, 0) = 0
          AND NOT EXISTS (SELECT 1 FROM app.user_ai_settings s WHERE s.user_id = g.account_id AND s.blocked_at IS NOT NULL)
        ORDER BY g.verloopt_op DESC LIMIT 1`, [o.soort, o.id, o.accountId]);
    if (rows[0]) return grantUit(rows[0]);
  }
  return null;
}

/** Атомарне зарахування однієї використаної спроби дозволу (для режимів «один раз» та «кількість разів»). */
export async function verbruiktGrantEenheid(grantId: string): Promise<{ gebruiktAantal: number; maxAantal: number | null; uitgeput: boolean } | null> {
  if (!UUID.test(String(grantId || ''))) return null;
  try {
    const { rows } = await sys().query(
      `UPDATE app.uitrol_voorbereiders
          SET gebruikt_aantal = COALESCE(gebruikt_aantal, 0) + 1
        WHERE id = $1 AND ingetrokken_op IS NULL
        RETURNING gebruikt_aantal, max_aantal, limiet_modus`,
      [grantId],
    );
    if (!rows[0]) return null;
    const gebruiktAantal = Number(rows[0].gebruikt_aantal || 0);
    const maxAantal = rows[0].max_aantal === null || rows[0].max_aantal === undefined ? null : Number(rows[0].max_aantal);
    const limietModus = (rows[0].limiet_modus || 'periode') as LimietModus;
    return { gebruiktAantal, maxAantal, uitgeput: isGrantUitgeput({ limietModus, maxAantal, gebruiktAantal }) };
  } catch {
    return null;
  }
}

async function onderwerpControleren(soort: Soort, onderwerp: string, eigenaarId = ''): Promise<{ id: string; accountId: string; label: string }> {
  if (soort === 'account') {
    const { rows } = await sys().query(`SELECT id, data->>'email' AS email, data->>'name' AS name, data->>'status' AS status, data->>'role' AS role FROM app.records
      WHERE tbl = 'users' AND (id = $1 OR lower(data->>'email') = lower($1)) LIMIT 2`, [onderwerp]);
    if (rows.length !== 1) fout('ONDERWERP_ONBEKEND', 404);
    const u = rows[0];
    if (u.status !== 'approved' && u.role !== 'owner') fout('ACCOUNT_NIET_GOEDGEKEURD', 409);
    return { id: String(u.id), accountId: String(u.id), label: tekst(u.email || u.name || u.id, 80) };
  }
  // Per agent (claude, gpt, …): geldt voor elke koppeling van die agent in de technische ruimte van DIT account; overleeft opnieuw verbinden.
  if (soort === 'agent') {
    if (!isAgentSlug(onderwerp)) fout('ONDERWERP_ONBEKEND', 404);
    return { id: onderwerp, accountId: eigenaarId, label: tekst(V2_AGENTEN.find((a) => a.slug === onderwerp)?.naam || onderwerp, 80) };
  }
  // Updates voorbereiden raakt de server: alleen een token of koppeling uit de TECHNISCHE ruimte (0042) komt in aanmerking.
  // Een privéverbinding krijgt dit recht nooit, ook niet van de eigenaar — zo kan een AI in de accountruimte de site niet raken.
  if (soort === 'agenttoken') {
    const { rows } = await sys().query(`SELECT id, user_id, name, prefix, ruimte FROM app.mcp_console_tokens WHERE id::text = $1 AND revoked_at IS NULL AND expires_at > now()`, [onderwerp]);
    if (!rows[0]) fout('ONDERWERP_ONBEKEND', 404);
    if (ruimteOf(rows[0].ruimte) !== 'technisch') fout('RUIMTE_PRIVE', 409);
    return { id: String(rows[0].id), accountId: String(rows[0].user_id), label: tekst(`${rows[0].name} (${rows[0].prefix}…)`, 80) };
  }
  const { rows } = await sys().query(`SELECT id, user_id, client_name, ruimte FROM app.mcp_oauth_tokens WHERE id::text = $1 AND revoked_at IS NULL AND refresh_expires_at > now()`, [onderwerp]);
  if (!rows[0]) fout('ONDERWERP_ONBEKEND', 404);
  if (ruimteOf(rows[0].ruimte) !== 'technisch') fout('RUIMTE_PRIVE', 409);
  return { id: String(rows[0].id), accountId: String(rows[0].user_id), label: tekst(rows[0].client_name || 'MCP', 80) };
}

const SOORT_TEKST: Record<Soort, string> = { account: 'account', agenttoken: 'agenttoken', 'mcp-koppeling': 'mcp-koppeling', agent: 'agent' };
/** Termijn als korte tekst voor het journaal («30 dagen», «tot intrekking»). */
const termijnTekst = (dagen: number | null) => (dagen === null ? 'tot intrekking (zonder einddatum)' : `${dagen} dagen`);

export async function grantGeven(
  door: { id: string; email?: string },
  input: {
    soort?: unknown;
    onderwerp?: unknown;
    dagen?: unknown;
    label?: unknown;
    onbepaald?: unknown;
    toegangNiveau?: unknown;
    limietModus?: unknown;
    maxAantal?: unknown;
    bevestigingPerKeer?: unknown;
  },
  opties: { bron?: 'handmatig' | 'ai-beleid' } = {},
) {
  const soort = String(input.soort || '') as Soort;
  if (!SOORTEN.includes(soort)) fout('SOORT_ONGELDIG');
  // «Tot intrekking»: expliciet true (geen "1"/"ja" raden). Dan telt `dagen` niet.
  const onbepaald = input.onbepaald === true;
  const dagen = onbepaald ? null : Number(input.dagen ?? 7);
  if (!onbepaald && (!Number.isInteger(dagen) || (dagen as number) < 1 || (dagen as number) > UITROL_LIMIETEN.voorbereiderMaxDagen)) fout('DUUR_ONGELDIG');
  const rechtenNorm = normaliseerGrantRechten({
    toegangNiveau: input.toegangNiveau,
    limietModus: input.limietModus,
    maxAantal: input.maxAantal,
    bevestigingPerKeer: input.bevestigingPerKeer,
  });
  if (!rechtenNorm.ok) fout(rechtenNorm.code);
  const rechten = rechtenNorm.waarde;
  const o = await onderwerpControleren(soort, tekst(input.onderwerp, 200).trim(), door.id);
  const label = tekst(input.label, 80).trim() || o.label;
  const bron = opties.bron === 'ai-beleid' ? 'ai-beleid' : 'handmatig';
  const { rows } = await sys().query(
    `INSERT INTO app.uitrol_voorbereiders (soort, onderwerp, account_id, label, gegeven_door, verloopt_op, onbepaald, bron, toegang_niveau, limiet_modus, max_aantal, gebruikt_aantal, bevestiging_per_keer)
     VALUES ($1, $2, $3, $4, $5, CASE WHEN $7::boolean THEN timestamptz '9999-12-31 00:00:00+00' ELSE now() + make_interval(days => $6::int) END, $7::boolean, $8, $9, $10, $11, 0, $12::boolean) RETURNING *`,
    [soort, o.id, o.accountId, label, door.email || door.id, dagen ?? 0, onbepaald, bron, rechten.toegangNiveau, rechten.limietModus, rechten.maxAantal, rechten.bevestigingPerKeer],
  );
  const samNl = rechtenSamenvatting('nl', rechten);
  const samUk = rechtenSamenvatting('uk', rechten);
  await auditeer(door.id, door.id, 'uitrol_voorbereider_gegeven', 'success', { soort, onderwerp: o.id, account: o.accountId, label, dagen, onbepaald, ...rechten });
  // Vaste vorm voor «wie gaf wie wat»: ook in het journaal van het getroffen account, als dat een ander account is.
  const naTekst = `${samNl.niveau} (${samNl.beperking}) — ${termijnTekst(dagen)}`;
  await agentAudit({ ownerId: door.id, actor: { id: door.id, email: door.email }, action: 'agent.grant.gegeven', target: { type: SOORT_TEKST[soort], id: o.id, label }, agent: soort === 'agent' ? o.id : null,
    before: 'geen recht', after: naTekst, reason: '', extra: { grantId: String(rows[0].id), onbepaald, dagen, account: o.accountId, ...rechten } });
  if (o.accountId !== door.id) await agentAudit({ ownerId: o.accountId, actor: { id: door.id, email: door.email }, action: 'agent.grant.gegeven', target: { type: SOORT_TEKST[soort], id: o.id, label }, agent: null,
    before: 'geen recht', after: naTekst, reason: '', extra: { grantId: String(rows[0].id), onbepaald, dagen, ...rechten } });
  // UI-014: «rechten verleend» kwam nooit in het meldingencentrum (alleen intrekken). Nu wel: wie, wat, hoe lang, waar intrekken.
  const termijnUk = onbepaald ? 'до відкликання' : `на ${dagen} дн.`, termijnNl = onbepaald ? 'tot intrekking' : `voor ${dagen} d`;
  await meld(o.accountId, 'security', 'Право готувати оновлення надано / Recht om updates voor te bereiden gegeven',
    `${door.email || 'Власник'} надав право «${label}» (${samUk.niveau}; ${samUk.beperking}) ${termijnUk}. / ${door.email || 'De eigenaar'} gaf het recht «${label}» (${samNl.niveau}; ${samNl.beperking}) ${termijnNl}.`,
    'https://admin.tarasevych.com/updates');
  return grantUit(rows[0]);
}

/**
 * Гнучка зміна прав агента (UPD-010): рівень доступу (завантаження чи делеговане встановлення),
 * режим обмеження (період / одноразово / визначена кількість / підтвердження щоразу), лічильник і термін.
 * Вимагає посиленого підтвердження власника на рівні маршруту (sterk: true).
 */
export async function grantRechtenWijzigen(
  door: { id: string; email?: string },
  id: unknown,
  input: {
    toegangNiveau?: unknown;
    limietModus?: unknown;
    maxAantal?: unknown;
    bevestigingPerKeer?: unknown;
    resetTeller?: unknown;
    dagen?: unknown;
    onbepaald?: unknown;
    reden?: unknown;
  },
) {
  if (!UUID.test(String(id || ''))) fout('NIET_GEVONDEN', 404);
  const vorige = (await sys().query('SELECT * FROM app.uitrol_voorbereiders WHERE id = $1', [String(id)])).rows[0];
  if (!vorige || vorige.ingetrokken_op) fout('NIET_GEVONDEN', 404);
  const rechtenNorm = normaliseerGrantRechten({
    toegangNiveau: input.toegangNiveau !== undefined ? input.toegangNiveau : vorige.toegang_niveau,
    limietModus: input.limietModus !== undefined ? input.limietModus : vorige.limiet_modus,
    maxAantal: input.maxAantal !== undefined ? input.maxAantal : (input.limietModus === 'periode' || input.limietModus === 'bevestiging_per_keer' ? null : vorige.max_aantal),
    gebruiktAantal: input.resetTeller === true ? 0 : Number(vorige.gebruikt_aantal || 0),
    bevestigingPerKeer: input.bevestigingPerKeer !== undefined ? input.bevestigingPerKeer : vorige.bevestiging_per_keer,
  });
  if (!rechtenNorm.ok) fout(rechtenNorm.code);
  const nieuw = rechtenNorm.waarde;

  const wijzigTermijn = input.dagen !== undefined || input.onbepaald !== undefined;
  let onbepaald = vorige.onbepaald === true;
  let dagen: number | null = null;
  if (wijzigTermijn) {
    onbepaald = input.onbepaald === true;
    dagen = onbepaald ? null : Number(input.dagen ?? 7);
    if (!onbepaald && (!Number.isInteger(dagen) || (dagen as number) < 1 || (dagen as number) > UITROL_LIMIETEN.voorbereiderMaxDagen)) fout('DUUR_ONGELDIG');
  }

  const { rows } = await sys().query(
    `UPDATE app.uitrol_voorbereiders
        SET toegang_niveau = $2,
            limiet_modus = $3,
            max_aantal = $4,
            gebruikt_aantal = $5,
            bevestiging_per_keer = $6::boolean,
            onbepaald = CASE WHEN $7::boolean THEN $8::boolean ELSE onbepaald END,
            gegeven_op = CASE WHEN $7::boolean AND NOT $8::boolean THEN now() ELSE gegeven_op END,
            verloopt_op = CASE
              WHEN NOT $7::boolean THEN verloopt_op
              WHEN $8::boolean THEN timestamptz '9999-12-31 00:00:00+00'
              ELSE now() + make_interval(days => $9::int)
            END
      WHERE id = $1 AND ingetrokken_op IS NULL
      RETURNING *`,
    [String(id), nieuw.toegangNiveau, nieuw.limietModus, nieuw.maxAantal, nieuw.gebruiktAantal, nieuw.bevestigingPerKeer, wijzigTermijn, onbepaald, dagen ?? 0],
  );
  if (!rows[0]) fout('NIET_GEVONDEN', 404);

  const voorSam = rechtenSamenvatting('nl', grantUit(vorige));
  const naSam = rechtenSamenvatting('nl', grantUit(rows[0]));
  const naSamUk = rechtenSamenvatting('uk', grantUit(rows[0]));
  const label = String(rows[0].label || '');
  await auditeer(door.id, door.id, 'uitrol_voorbereider_rechten_gewijzigd', 'success', {
    id: String(id), label, voor: voorSam, na: naSam, ...nieuw,
  });
  await agentAudit({
    ownerId: door.id,
    actor: { id: door.id, email: door.email },
    action: 'agent.grant.rechten',
    target: { type: SOORT_TEKST[rows[0].soort as Soort], id: String(rows[0].onderwerp), label },
    agent: rows[0].soort === 'agent' ? String(rows[0].onderwerp) : null,
    before: `${voorSam.niveau} (${voorSam.beperking})`,
    after: `${naSam.niveau} (${naSam.beperking})`,
    reason: tekst(input.reden, 300),
    extra: { grantId: String(id), ...nieuw },
  });
  await meld(
    String(rows[0].account_id),
    'security',
    'Права агента на оновлення змінено / Updaterechten van agent gewijzigd',
    `${door.email || 'Власник'} оновив права для «${label}»: ${naSamUk.niveau} (${naSamUk.beperking}). / ${door.email || 'De eigenaar'} wijzigde de rechten van «${label}»: ${naSam.niveau} (${naSam.beperking}).`,
    'https://admin.tarasevych.com/updates',
  ).catch(() => undefined);
  return grantUit(rows[0]);
}
/**
 * Termijn van een bestaand recht wijzigen (verlengen, inkorten of «tot intrekking»). Het getroffen/actieve recht blijft dezelfde rij,
 * dus ook de geschiedenis (wie gaf het ooit) blijft. Altijd in het journaal met vóór/na.
 */
export async function grantTermijn(door: { id: string; email?: string }, id: unknown, input: { dagen?: unknown; onbepaald?: unknown; reden?: unknown }) {
  if (!UUID.test(String(id || ''))) fout('NIET_GEVONDEN', 404);
  const onbepaald = input.onbepaald === true;
  const dagen = onbepaald ? null : Number(input.dagen);
  if (!onbepaald && (!Number.isInteger(dagen) || (dagen as number) < 1 || (dagen as number) > UITROL_LIMIETEN.voorbereiderMaxDagen)) fout('DUUR_ONGELDIG');
  const vorige = (await sys().query('SELECT * FROM app.uitrol_voorbereiders WHERE id = $1', [String(id)])).rows[0];
  if (!vorige || vorige.ingetrokken_op) fout('NIET_GEVONDEN', 404);
  // De databasecontrole eist: einddatum ≤ gegeven_op + 30 dagen. Een nieuwe termijn telt daarom vanaf NU: gegeven_op schuift mee
  // (de oorspronkelijke gever blijft in `gegeven_door`, de eerste datum in het journaal en in de vóór/na-regel).
  const { rows } = await sys().query(`UPDATE app.uitrol_voorbereiders SET onbepaald = $2::boolean,
      gegeven_op = CASE WHEN $2::boolean THEN gegeven_op ELSE now() END,
      verloopt_op = CASE WHEN $2::boolean THEN timestamptz '9999-12-31 00:00:00+00' ELSE now() + make_interval(days => $3::int) END
    WHERE id = $1 AND ingetrokken_op IS NULL RETURNING *`, [String(id), onbepaald, dagen ?? 0]);
  if (!rows[0]) fout('NIET_GEVONDEN', 404);
  const voor = vorige.onbepaald ? 'tot intrekking' : `tot ${iso(vorige.verloopt_op)}`;
  const na = onbepaald ? 'tot intrekking' : `tot ${iso(rows[0].verloopt_op)} (${dagen} dagen)`;
  await agentAudit({ ownerId: door.id, actor: { id: door.id, email: door.email }, action: 'agent.grant.termijn', target: { type: SOORT_TEKST[rows[0].soort as Soort], id: String(rows[0].onderwerp), label: String(rows[0].label || '') },
    agent: rows[0].soort === 'agent' ? String(rows[0].onderwerp) : null, before: voor, after: na, reason: tekst(input.reden, 300), extra: { grantId: String(id) } });
  // TOEGANG-001: een termijnwijziging kwam alleen in het journaal, niet in het meldingencentrum. Nu wel (getroffen account = account van het recht).
  const label = String(rows[0].label || '');
  const totUk = onbepaald ? 'до відкликання (без терміну)' : `на ${dagen} дн., до ${iso(rows[0].verloopt_op).slice(0, 10)}`;
  const totNl = onbepaald ? 'tot intrekking (zonder termijn)' : `voor ${dagen} d, tot ${iso(rows[0].verloopt_op).slice(0, 10)}`;
  await meld(String(rows[0].account_id), 'security', 'Термін права готувати оновлення змінено / Termijn van het recht om updates voor te bereiden gewijzigd',
    `${door.email || 'Власник'} змінив термін права «${label}»: ${totUk}. Було: ${voor}. / ${door.email || 'De eigenaar'} wijzigde de termijn van «${label}»: ${totNl}. Was: ${voor}.`,
    'https://admin.tarasevych.com/updates').catch(() => undefined);
  return grantUit(rows[0]);
}
/**
 * Recht «updates voorbereiden» intrekken (§13.10): altijd met een reden (≥ 10 tekens) en — via de route — een sterke step-up.
 * Nooit stil: het getroffen account krijgt een melding «Це були ви?»-stijl met een link naar de wijziging, en de wijziging
 * (wie, sessie, apparaat, IP-hash, waarom) staat in zijn geschiedenis en journaal (audit met ownerId = dat account).
 */
export async function grantIntrekken(door: { id: string; email?: string }, id: unknown, meta: { reden?: unknown; auth?: Parameters<typeof wijzigingVastleggen>[0]['auth'] } = {}) {
  if (!UUID.test(String(id || ''))) fout('NIET_GEVONDEN', 404);
  let reden: string;
  try { reden = redenVan(meta.reden); } catch (e) { fout((e as ToegangFout).code || 'REDEN_TE_KORT'); }
  const { rows } = await sys().query(`UPDATE app.uitrol_voorbereiders SET ingetrokken_op = now(), ingetrokken_door = $2 WHERE id = $1 AND ingetrokken_op IS NULL RETURNING *`, [String(id), door.email || door.id]);
  if (!rows[0]) fout('NIET_GEVONDEN', 404);
  // Lopende uploads van deze voorbereider stoppen en залишкові .tar.gz/.deel-файли видаляти; wat al wacht, blijft zichtbaar voor de eigenaar.
  const afgebroken = await sys().query(`UPDATE app.uitrol_voorstellen SET status = 'afgebroken', bijgewerkt_op = now() WHERE voorbereider_id = $1 AND status = 'uploaden' RETURNING id`, [String(id)]);
  for (const r of afgebroken.rows) {
    await rm(pakketPad(String(r.id)), { force: true }).catch(() => undefined);
    await rm(`${pakketPad(String(r.id))}.deel`, { force: true }).catch(() => undefined);
  }
  const getroffen = String(rows[0].account_id);
  const wijziging = await wijzigingVastleggen({ userId: getroffen, actor: door, soort: 'voorbereider-ingetrokken', sleutel: String(id), label: String(rows[0].label || ''), reden: reden!, auth: meta.auth });
  const details = { id: String(id), soort: rows[0].soort, onderwerp: rows[0].onderwerp, label: String(rows[0].label || ''), reden: reden!, wijziging, door: door.email || door.id };
  await auditeer(door.id, door.id, 'uitrol_voorbereider_ingetrokken', 'success', details);
  if (getroffen !== door.id) await auditeer(getroffen, door.id, 'uitrol_voorbereider_ingetrokken', 'success', details);
  const gt = { type: SOORT_TEKST[rows[0].soort as Soort], id: String(rows[0].onderwerp), label: String(rows[0].label || '') };
  const ag = rows[0].soort === 'agent' ? String(rows[0].onderwerp) : null;
  const voorTxt = rows[0].onbepaald ? 'mag updates voorbereiden — tot intrekking' : `mag updates voorbereiden — tot ${iso(rows[0].verloopt_op)}`;
  await agentAudit({ ownerId: door.id, actor: { id: door.id, email: door.email }, action: 'agent.grant.ingetrokken', target: gt, agent: ag, before: voorTxt, after: 'geen recht', reason: reden!, extra: { grantId: String(id), wijziging, account: getroffen } });
  if (getroffen !== door.id) await agentAudit({ ownerId: getroffen, actor: { id: door.id, email: door.email }, action: 'agent.grant.ingetrokken', target: gt, agent: null, before: voorTxt, after: 'geen recht', reason: reden!, extra: { grantId: String(id), wijziging } });
  await meld(getroffen, 'security_warning', 'Право готувати оновлення відкликано / Recht om updates voor te bereiden ingetrokken',
    `${door.email || 'Власник'} відкликав право «${String(rows[0].label || '')}». Причина: «${reden!}». Якщо це несподівано — перегляньте зміну. / ${door.email || 'De eigenaar'} heeft het recht «${String(rows[0].label || '')}» ingetrokken. Reden: «${reden!}». Onverwacht? Bekijk de wijziging.`,
    `https://id.tarasevych.com/methods?wijziging=${wijziging}`);
  return grantUit(rows[0]);
}
export { fotoVeilig, kiesAccountFoto } from '../shared/uitrol-manifest';
import { fotoVeilig, kiesAccountFoto } from '../shared/uitrol-manifest';
export type EigenaarKaart = { naam: string; email: string; foto: string };
/** Naam, e-mail en foto per account-id, voor kaarten met een echt gezicht in plaats van een monogram. */
export async function eigenaren(ids: string[]): Promise<Map<string, EigenaarKaart>> {
  const uniek = [...new Set(ids.filter(Boolean))]; const kaart = new Map<string, EigenaarKaart>();
  if (!uniek.length) return kaart;
  try {
    const { rows } = await sys().query(`SELECT id, data->>'name' AS name, data->>'email' AS email, data->>'picture' AS picture, data->>'customPhoto' AS "customPhoto", data->>'customPicture' AS "customPicture", data->>'providerPicture' AS "providerPicture" FROM app.records WHERE tbl = 'users' AND id::text = ANY($1::text[])`, [uniek]);
    for (const r of rows) kaart.set(String(r.id), { naam: tekst(r.name || '', 120), email: tekst(r.email || '', 120), foto: kiesAccountFoto(r) });
  } catch { /* zonder gezicht valt de kaart terug op een monogram */ }
  return kaart;
}
export async function grantsLijst() {
  const { rows } = await sys().query('SELECT * FROM app.uitrol_voorbereiders ORDER BY gegeven_op DESC LIMIT 100');
  const lijst = rows.map(grantUit);
  const wie = await eigenaren(lijst.filter((g) => g.status === 'actief').map((g) => g.accountId));
  return lijst.map((g) => ({ ...g, eigenaar: wie.get(g.accountId) || null }));
}
/** Keuzelijsten voor «Кому дозволено»: goedgekeurde accounts, actieve agenttokens en MCP-koppelingen — alleen uit de technische ruimte. */
/** Hoeveel accounts de keuzelijst hoogstens toont. Met meer accounts is ZOEKEN de weg — zie `kandidaten()`. */
const KANDIDATEN_MAX = 200;

/**
 * Accounts voor «Кому дозволено». Tot 20.10.2026 stond hier een kale `ORDER BY email LIMIT 200`: op een server met meer dan
 * 200 goedgekeurde mensen viel iedereen achteraan het alfabet er STIL uit, en de eigenaar kon die persoon geen recht geven
 * zonder te begrijpen waarom hij niet in de lijst stond. Nu: `zoek` filtert op e-mail en naam (server-side, dus ook buiten de
 * eerste 200), en het scherm krijgt `accountsTotaal`/`accountsAfgekapt` zodat het eerlijk kan zeggen «200 van de 289 — zoek op
 * adres». De grens zelf blijft: een keuzelijst van duizenden namen helpt niemand.
 */
async function kandidaten(zoek = '') {
  const term = tekst(zoek, 120).trim();
  const waar = `tbl = 'users' AND (data->>'status' = 'approved' OR data->>'role' = 'owner') AND COALESCE((data->>'retiredAt')::numeric, 0) = 0`;
  const filter = term ? ` AND (data->>'email' ILIKE $1 OR data->>'name' ILIKE $1)` : '';
  const args = term ? [`%${term.replace(/[%_\\]/g, (c) => `\\${c}`)}%`] : [];
  const accountsTotaal = Number((await sys().query(`SELECT count(*)::int AS n FROM app.records WHERE ${waar}${filter}`, args)).rows[0]?.n || 0);
  const accounts = (await sys().query(`SELECT id, data->>'email' AS email, data->>'name' AS name, data->>'picture' AS picture, data->>'customPhoto' AS "customPhoto", data->>'customPicture' AS "customPicture", data->>'providerPicture' AS "providerPicture" FROM app.records
    WHERE ${waar}${filter} ORDER BY data->>'email' LIMIT ${KANDIDATEN_MAX}`, args)).rows
    .map((r) => ({ id: String(r.id), label: tekst(r.email || r.name || r.id, 80), naam: tekst(r.name || '', 120), foto: kiesAccountFoto(r) }));
  const tokens = (await sys().query(`SELECT t.id, t.name, t.prefix, r.data->>'email' AS email FROM app.mcp_console_tokens t LEFT JOIN app.records r ON r.tbl = 'users' AND r.id = t.user_id
    WHERE t.revoked_at IS NULL AND t.expires_at > now() AND t.ruimte = 'technisch' ORDER BY t.created_at DESC LIMIT 100`)).rows
    .map((r) => ({ id: String(r.id), label: tekst(`${r.name} (${r.prefix}…) · ${r.email || ''}`, 120) }));
  let koppelingen: Array<{ id: string; label: string }> = [];
  try {
    koppelingen = (await sys().query(`SELECT o.id, o.client_name, r.data->>'email' AS email FROM app.mcp_oauth_tokens o LEFT JOIN app.records r ON r.tbl = 'users' AND r.id = o.user_id
      WHERE o.revoked_at IS NULL AND o.refresh_expires_at > now() AND o.ruimte = 'technisch' ORDER BY o.created_at DESC LIMIT 100`)).rows
      .map((r) => ({ id: String(r.id), label: tekst(`${r.client_name || 'MCP'} · ${r.email || ''}`, 120) }));
  } catch { koppelingen = []; }
  const agents = V2_AGENTEN.map((a) => ({ id: a.slug, label: a.naam }));
  // Waarom een lijst leeg kan zijn: een privéverbinding (accountruimte) komt nooit in aanmerking. Tellen en tonen, zodat het scherm kan uitleggen
  // «er zijn 2 verbindingen, maar in de privéruimte» in plaats van een lege keuzelijst.
  let uitgesloten = { koppelingenPrive: 0, tokensPrive: 0 };
  try {
    uitgesloten = {
      koppelingenPrive: Number((await sys().query(`SELECT count(*)::int AS n FROM app.mcp_oauth_tokens WHERE revoked_at IS NULL AND refresh_expires_at > now() AND ruimte <> 'technisch'`)).rows[0]?.n || 0),
      tokensPrive: Number((await sys().query(`SELECT count(*)::int AS n FROM app.mcp_console_tokens WHERE revoked_at IS NULL AND expires_at > now() AND ruimte <> 'technisch'`)).rows[0]?.n || 0),
    };
  } catch { /* alleen uitleg; mag nooit het overzicht breken */ }
  return { accounts, accountsTotaal, accountsAfgekapt: accountsTotaal > accounts.length, accountsZoek: term, agenttokens: tokens, koppelingen, agents, uitgesloten };
}

// ------------------------------------------------------------------------------------------------ voorstellen (voorbereiden)
/**
 * UITROL-002: `pakketAanwezig` — ligt het archief van een technisch mislukte poging nog op de server (zelfde grootte)? Alleen de server
 * stelt dit vast (stat op zijn eigen map); de browser toont dan «Продовжити без завантаження». Nooit voor lopende of geïnstalleerde rijen.
 */
async function metPakketAanwezig<T extends { id: string; status: string; bytes: number }>(lijst: T[]): Promise<Array<T & { pakketAanwezig: boolean }>> {
  return Promise.all(lijst.map(async (v) => ({ ...v, pakketAanwezig: HERVAT_STATUSSEN.has(v.status) && !!(await stat(pakketPad(v.id)).then((s) => s.isFile() && s.size === v.bytes).catch(() => false)) })));
}
const voorstelUit = (r: any) => {
  const pakketMeta = r.pakket_meta && typeof r.pakket_meta === 'object' ? (r.pakket_meta as Record<string, unknown>) : null;
  const gitMeta = extraheerGitMetadata({
    pakketMeta,
    voorbereider: r.voorbereider_label,
    wijzigingen: r.wijzigingen,
  });
  return {
    id: String(r.id), versie: String(r.versie), status: String(r.status), bytes: Number(r.bytes), sha256: String(r.sha256), ontvangen: Number(r.ontvangen),
    voorbereider: String(r.voorbereider_label), voorbereiderId: String(r.voorbereider_id), commit: r.bron_commit ? String(r.bron_commit) : '',
    wijzigingen: String(r.wijzigingen || ''), tests: r.tests || {}, diffSamenvatting: String(r.diff_samenvatting || ''),
    aangemaaktOp: iso(r.aangemaakt_op), bijgewerktOp: iso(r.bijgewerkt_op), beslistOp: iso(r.beslist_op), beslistDoor: r.beslist_door ? String(r.beslist_door) : '',
    uitkomstCode: r.uitkomst_code ? String(r.uitkomst_code) : '', uitkomst: r.uitkomst || null,
    ingehaaldDoor: r.ingehaald_door_versie ? String(r.ingehaald_door_versie) : '',
    voorcontrole: r.voorcontrole || null, pakketMeta,
    ketenDurenMs: normaliseerKetenDurenMs(pakketMeta?.ketenDurenMs),
    gitBranch: gitMeta.gitBranch,
    taakId: gitMeta.taakId,
  };
};
function testsSchoon(v: unknown) {
  const t = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const getal = (x: unknown) => (Number.isInteger(Number(x)) && Number(x) >= 0 && Number(x) < 1e6 ? Number(x) : null);
  return { geslaagd: getal(t.passed ?? t.geslaagd), mislukt: getal(t.failed ?? t.mislukt), samenvatting: tekst(t.summary ?? t.samenvatting, 2000) };
}

export async function voorstelBegin(onderwerpen: Onderwerp[], a: Record<string, unknown>) {
  const grant = await actieveGrant(onderwerpen);
  if (!grant) fout('GEEN_VOORBEREIDER_GRANT', 403);
  // Eerst afgebroken/verlaten uploads opruimen: die tellen anders mee voor «TE_VEEL_OPEN» en houden een versienummer vast.
  await opruimenVoorstellen();
  const versie = String(a.version ?? a.versie ?? '');
  const bytes = Number(a.bytes);
  const sha = String(a.sha256 || '').toLowerCase();
  if (!VERSIE.test(versie)) fout('VERSIE_ONGELDIG');
  if (!Number.isSafeInteger(bytes) || bytes <= 0 || bytes > UITROL_LIMIETEN.maxBytes) fout('GROOTTE_ONGELDIG');
  if (!SHA.test(sha)) fout('SHA256_ONGELDIG');
  // Wat de voorbereider opgeeft is alleen een voorlopige waarde; na de voorcontrole telt BRON-COMMIT uit het pakket zelf (regel 3).
  const commitRuw = String(a.commit || '').trim();
  const commit = /^[0-9a-f]{7,64}$/i.test(commitRuw) ? commitRuw.toLowerCase() : bronCommit(commitRuw).waarde;
  if (commitRuw && !commit) fout('COMMIT_ONGELDIG');
  const limiet = await rateLimit(`uitrol-voorstel:${grant!.id}`, 10, 3600);
  if (!limiet.ok) fout('RATE_LIMITED', 429);
  const open = Number((await sys().query(`SELECT count(*)::int AS n FROM app.uitrol_voorstellen WHERE voorbereider_id = $1 AND status IN ('uploaden', 'wacht-op-goedkeuring')`, [grant!.id])).rows[0].n);
  if (open >= UITROL_LIMIETEN.openPerVoorbereider) fout('TE_VEEL_OPEN', 409);
  let row;
  try {
    row = (await sys().query(`INSERT INTO app.uitrol_voorstellen (versie, bytes, sha256, voorbereider_id, voorbereider_label, account_id, bron_commit, wijzigingen, tests, diff_samenvatting)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10) RETURNING *`,
      [versie, bytes, sha, grant!.id, grant!.label, grant!.accountId, commit || null, tekst(a.changelog ?? a.wijzigingen, 8000), JSON.stringify(testsSchoon(a.tests)), tekst(a.diff_summary ?? a.diffSamenvatting, 8000)])).rows[0];
  } catch (err) {
    if (String((err as { code?: string }).code) === '23505') fout('VERSIE_BESTAAT_AL', 409);
    throw err;
  }
  await mkdir(voorstelDir(), { recursive: true, mode: 0o750 });
  await writeFile(`${pakketPad(row.id)}.deel`, Buffer.alloc(0), { mode: 0o640 });
  await auditeer(grant!.accountId, grant!.accountId, 'uitrol_voorstel_begonnen', 'success', { voorstel: row.id, versie, bytes, sha256: sha, voorbereider: grant!.label, soort: grant!.soort });
  return { id: String(row.id), versie, maxStuk: UITROL_LIMIETEN.maxStuk, status: 'uploaden' };
}

async function eigenVoorstel(onderwerpen: Onderwerp[], id: unknown) {
  if (!UUID.test(String(id || ''))) fout('NIET_GEVONDEN', 404);
  const grant = await actieveGrant(onderwerpen);
  if (!grant) fout('GEEN_VOORBEREIDER_GRANT', 403);
  const { rows } = await sys().query('SELECT * FROM app.uitrol_voorstellen WHERE id = $1 AND voorbereider_id = $2', [String(id), grant!.id]);
  if (!rows[0]) fout('NIET_GEVONDEN', 404);
  return { grant: grant!, row: rows[0] };
}

export async function voorstelStuk(onderwerpen: Onderwerp[], a: Record<string, unknown>) {
  const { row } = await eigenVoorstel(onderwerpen, a.id);
  if (row.status !== 'uploaden') fout('STATUS_ONGELDIG', 409);
  const data = String(a.data || '');
  if (!/^[A-Za-z0-9+/=_-]+$/.test(data)) fout('DATA_ONGELDIG');
  const buf = Buffer.from(data, data.includes('-') || data.includes('_') ? 'base64url' : 'base64');
  if (!buf.length || buf.length > UITROL_LIMIETEN.maxStuk) fout('STUK_TE_GROOT');
  const offset = a.offset === undefined ? Number(row.ontvangen) : Number(a.offset);
  if (offset !== Number(row.ontvangen)) fout('OFFSET_ONJUIST', 409);
  if (offset + buf.length > Number(row.bytes)) fout('TE_VEEL_DATA');
  const fh = await open(`${pakketPad(row.id)}.deel`, 'r+');
  try { await fh.write(buf, 0, buf.length, offset); } finally { await fh.close(); }
  const upd = await sys().query(`UPDATE app.uitrol_voorstellen SET ontvangen = $3, bijgewerkt_op = now() WHERE id = $1 AND ontvangen = $2 AND status = 'uploaden' RETURNING ontvangen`, [row.id, offset, offset + buf.length]);
  if (!upd.rows[0]) fout('OFFSET_ONJUIST', 409);
  return { id: String(row.id), ontvangen: offset + buf.length, bytes: Number(row.bytes) };
}

async function sha256Bestand(p: string) {
  const h = createHash('sha256');
  await new Promise<void>((resolve, reject) => { createReadStream(p).on('data', (c) => h.update(c)).on('end', () => resolve()).on('error', reject); });
  return h.digest('hex');
}

export async function voorstelKlaar(onderwerpen: Onderwerp[], a: Record<string, unknown>) {
  const { grant, row } = await eigenVoorstel(onderwerpen, a.id);
  if (row.status !== 'uploaden') fout('STATUS_ONGELDIG', 409);
  const deel = `${pakketPad(row.id)}.deel`;
  const st = await stat(deel).catch(() => null);
  if (!st || st.size !== Number(row.bytes) || Number(row.ontvangen) !== Number(row.bytes)) fout('ONVOLLEDIG', 409);
  const fh = await open(deel, 'r');
  const kop = Buffer.alloc(2);
  try { await fh.read(kop, 0, 2, 0); } finally { await fh.close(); }
  if (kop[0] !== 0x1f || kop[1] !== 0x8b) { await afbreken(row.id, 'GEEN_GZIP'); fout('GEEN_GZIP'); }
  if ((await sha256Bestand(deel)) !== row.sha256) { await afbreken(row.id, 'SHA256_VERSCHILT'); fout('SHA256_VERSCHILT'); }
  return afrondenNaUpload(grant, row, deel);
}

/**
 * Na een volledige, sha256-gelijke upload (of een hervatting met een bewaard archief): voorcontrole, dan «wacht-op-goedkeuring».
 * `hervatVan` = het mislukte voorstel waarvan het archief werd hergebruikt (alleen voor audit en melding).
 */
type GrantRij = NonNullable<Awaited<ReturnType<typeof actieveGrant>>>;
async function afrondenNaUpload(grant: GrantRij, row: any, deel: string, hervatVan?: { id: string; code: string }) {
  // Voorcontrole (statisch, nooit code uit het pakket uitvoeren): zie backend/uitrol-voorcontrole.ts. Een fout houdt het pakket buiten de goedkeuring.
  let toegepast: Set<string> | null = null;
  try { toegepast = new Set((await sys().query('SELECT version FROM app.schema_migrations')).rows.map((r: { version: string }) => String(r.version))); } catch { toegepast = null; }
  let archiefToken: string | undefined;
  try { archiefToken = await uitrolArchiefToken(grant.accountId); } catch { /* Geen kluis: een publiek dossier kan nog bevestigd worden. */ }
  // UITROL-001: de proef van vóór het uploaden (zelfde sha256) wordt aan dit archief gebonden: de SQL in het archief moet gelijk zijn aan de geprobeerde.
  const proef = proefVoorArchief(String(row.sha256));
  let bekendeInstallaties: Array<{ versie: string; commit: string; beschrijvingHash: string }> = [];
  try {
    const { beschrijvingHash } = await import('./uitrol-voorcontrole');
    bekendeInstallaties = (await sys().query(`SELECT versie, bron_commit, pakket_meta FROM app.uitrol_voorstellen WHERE status = 'geinstalleerd' ORDER BY bijgewerkt_op DESC LIMIT 20`)).rows
      .map((r: any) => ({ versie: String(r.versie), commit: r.bron_commit ? String(r.bron_commit) : '', beschrijvingHash: r.pakket_meta?.manifest ? beschrijvingHash(r.pakket_meta.manifest) : '' }));
  } catch { bekendeInstallaties = []; }
  const vcStartMs = Date.now();
  const vc = await pakketVoorcontrole(deel, { versie: String(row.versie), bekendeInstallaties, actieveVersie: releaseInfo().versie || undefined, actieveCommit: releaseInfo().commit || undefined, toegepasteMigraties: toegepast, tests: row.tests || null, archiefToken, proef, geinstalleerd: geinstalleerdeRelease() });
  const vcEndMs = Date.now();
  const aangemaaktMs = Date.parse(String(row.aangemaakt_op || ''));
  const vorigeMeta = row.pakket_meta && typeof row.pakket_meta === 'object' ? (row.pakket_meta as Record<string, unknown>) : null;
  const vorigeKeten = normaliseerKetenDurenMs(vorigeMeta?.ketenDurenMs);
  const transferMs = hervatVan
    ? vorigeKeten.transfer
    : Number.isFinite(aangemaaktMs) && vcStartMs >= aangemaaktMs
      ? Math.max(0, vcStartMs - aangemaaktMs)
      : null;
  const verifyMs = Math.max(1, vcEndMs - vcStartMs);
  const preflightMs = neemPreflightDuurMs(grant.accountId);
  const ketenDurenMs: KetenDurenMs = {
    ...vorigeKeten,
    ...(preflightMs !== null ? { preflight: preflightMs } : {}),
    ...(transferMs !== null ? { transfer: transferMs } : {}),
    verify: verifyMs,
  };
  const gitMeta = extraheerGitMetadata({
    pakketMeta: vc.meta,
    manifest: vc.meta.manifest,
    voorbereider: grant.label,
    wijzigingen: vc.meta.samenvatting || row.wijzigingen,
  });
  const verrijktMeta: Record<string, unknown> = {
    ...vc.meta,
    gitBranch: gitMeta.gitBranch,
    taakId: gitMeta.taakId,
    ketenDurenMs,
  };
  const voorstelSleutel = `voorstel:${String(row.id)}`;
  const voorstelLink = `https://admin.tarasevych.com/updates?uitrol=${encodeURIComponent(voorstelSleutel)}`;
  // De beschrijving komt uit het pakket zelf (SAMENVATTING): wat de voorbereider bij het begin opgaf, is niet leidend.
  const beschrijving = vc.meta.samenvatting.slice(0, 8000);
  if (!vc.resultaat.ok) {
    const foutLijst = vc.resultaat.controles.filter((c) => c.niveau === 'fout');
    await sys().query(`UPDATE app.uitrol_voorstellen SET voorcontrole = $2::jsonb, pakket_meta = $3::jsonb WHERE id = $1`, [row.id, JSON.stringify(vc.resultaat), JSON.stringify(verrijktMeta)]);
    await copyFile(deel, pakketPad(row.id)).catch(() => undefined);
    await afbreken(row.id, 'VOORCONTROLE_MISLUKT');
    await auditeer(grant.accountId, grant.accountId, 'uitrol_voorstel_voorcontrole_mislukt', 'denied', { voorstel: row.id, versie: row.versie, fouten: foutLijst.map((c) => c.id), voorbereider: grant.label });
    // UI-014: een geweigerd pakket (o.a. «versie niet nieuwer») gaf geen melding; nu wel, met de controles die faalden.
    await meld(grant.accountId, 'uitrol.mislukt', `Пакет ${tekst(row.versie, 40)} відхилено перевіркою / Pakket ${tekst(row.versie, 40)} geweigerd door de controle`,
      `Не пройшли перевірки: ${foutLijst.map((c) => c.id).join(', ').slice(0, 300)}. Завантажив: «${grant.label}». / Niet geslaagd: ${foutLijst.map((c) => c.id).join(', ').slice(0, 300)}. Geüpload door: «${grant.label}».`,
      voorstelLink);
    await uitrolGoedkeuringBelMelden({
      eigenaarId: grant.accountId,
      externeSleutel: `uitrol:voorstel:${String(row.id)}:voorcontrole_mislukt`,
      bron: 'uitrol.voorstel.voorcontrole_mislukt',
      soort: 'uitrol.mislukt',
      ernst: 'kritiek',
      titel: `Пакет ${tekst(row.versie, 40)} відхилено перевіркою / Pakket ${tekst(row.versie, 40)} geweigerd`,
      bericht: `Не пройшли перевірки: ${foutLijst.map((c) => c.id).join(', ').slice(0, 260)}. Завантажив: «${grant.label}».`,
      uitrolSleutel: voorstelSleutel,
      meta: { voorstelId: String(row.id), versie: String(row.versie), fouten: foutLijst.map((c) => c.id) },
    });
    await import('./uitrol-stroom').then((m) => m.stroomVastleggenVanVoorstel(String(row.id), 'voorcontrole-mislukt', grant.accountId)).catch(() => undefined);
    void import('./uitrol-telegram').then((m) => m.stuurTelegramUitrolGebeurtenis({
      soort: 'voorcontrole_mislukt',
      eigenaarId: grant.accountId,
      versie: String(row.versie),
      voorbereider: grant.label,
      auteur: String(vc.meta.auteur || ''),
      agent: String(vc.meta.agent || ''),
      commit: String(vc.meta.commit || row.bron_commit || ''),
      fouten: foutLijst.map((c) => `${c.id}${c.uk ? ` — ${c.uk}` : ''}`),
    })).catch(() => undefined);
    return { id: String(row.id), versie: String(row.versie), status: 'afgebroken', code: 'VOORCONTROLE_MISLUKT', voorcontrole: vc.resultaat, ketenDurenMs, ...gitMeta };
  }
  await rename(deel, pakketPad(row.id));
  await sys().query(`UPDATE app.uitrol_voorstellen SET status = 'wacht-op-goedkeuring', bijgewerkt_op = now(), voorcontrole = $2::jsonb, pakket_meta = $3::jsonb,
    wijzigingen = CASE WHEN length($4) >= 20 THEN $4 ELSE wijzigingen END, bron_commit = COALESCE(NULLIF($5, ''), bron_commit)
    WHERE id = $1 AND status = 'uploaden'`, [row.id, JSON.stringify(vc.resultaat), JSON.stringify(verrijktMeta), beschrijving, vc.meta.commit]);
  await verbruiktGrantEenheid(grant.id);
  const manifestObj = (vc.meta.manifest || null) as Record<string, any> | null;
  let tgDrieFactoren: { volledig?: boolean; aantalOk?: number; totaal?: number } | null = null;
  const tgMigraties = Array.isArray(manifestObj?.migraties) ? manifestObj.migraties.map(String) : [];
  const tgWijzUk = String(manifestObj?.titel?.uk || manifestObj?.samenvatting?.uk || beschrijving || row.wijzigingen || '').slice(0, 500);
  const tgWijzNl = String(manifestObj?.titel?.nl || manifestObj?.samenvatting?.nl || beschrijving || row.wijzigingen || '').slice(0, 500);
  // UPD-011: записуємо джерело оновлення, 3-чинникову оцінку та реєстр змін випуску для прозорого контролю й вибіркового відкликання.
  try {
    const sleutel = await actieveSleutelStand(grant.accountId, grant.soort === 'agent' ? grant.onderwerp : undefined);
    const kanaal: HerkomstKanaal = grant.soort === 'mcp-koppeling' || grant.soort === 'agent' || grant.soort === 'agenttoken'
      ? 'mcp'
      : String(grant.label || '').toLowerCase().includes('github') ? 'github' : 'site';
    const traceOk = vc.resultaat.controles.some((c) => c.id === 'ontwikkelarchief' && c.niveau === 'ok');
    const drieFactoren = sleutel?.drieFactoren || evalueerDrieFactoren({
      githubKoppeling: vc.meta.ontwikkelArchiefUrl ? ONTWIKKELARCHIEF_REPO : '',
      githubGeverifieerd: traceOk,
      traceOk,
      mcpKoppelingId: grant.soort === 'mcp-koppeling' ? grant.onderwerp : '',
      mcpAgentSlug: grant.soort === 'agent' ? grant.onderwerp : vc.meta.agent || '',
      mcpGeverifieerd: kanaal === 'mcp',
      regelsGeldig: true,
      siteAccountActief: true,
      siteGrantActief: true,
      siteSleutelActief: Boolean(sleutel),
      siteToegangNiveau: grant.toegangNiveau,
    });
    tgDrieFactoren = { volledig: drieFactoren.volledig, aantalOk: drieFactoren.aantalOk, totaal: 3 };
    await sys().query(
      `UPDATE app.uitrol_voorstellen
          SET herkomst_kanaal = $2, herkomst_sleutel_id = $3, drie_factoren = $4::jsonb
        WHERE id = $1`,
      [row.id, kanaal, sleutel?.id || '', JSON.stringify(drieFactoren)],
    ).catch(() => undefined);
    await releaseWijzigingVastleggen({
      versie: String(row.versie),
      voorstelId: String(row.id),
      commitSha: String(vc.meta.commit || row.bron_commit || ''),
      herkomstKanaal: normaliseerHerkomst(kanaal),
      herkomstSleutelId: sleutel?.id || '',
      auteur: String(vc.meta.auteur || manifestObj?.auteur || grant.label || ''),
      agent: String(vc.meta.agent || ''),
      taakId: String(manifestObj?.taakId || ''),
      samenvattingUk: tgWijzUk,
      samenvattingNl: tgWijzNl,
      drieFactoren,
      bestanden: Array.isArray(manifestObj?.bestanden) ? manifestObj.bestanden : [],
      migraties: tgMigraties,
      commits: vc.meta.commit ? [vc.meta.commit] : [],
      status: 'wacht',
    });
  } catch { /* не блокуємо основний потік, якщо міграція 0304 ще не застосована */ }
  await auditeer(grant.accountId, grant.accountId, hervatVan ? 'uitrol_voorstel_hervat' : 'uitrol_voorstel_klaar', 'success', { voorstel: row.id, versie: row.versie, sha256: row.sha256, voorbereider: grant.label, ...(hervatVan ? { hervatVan: hervatVan.id, vorigeCode: hervatVan.code } : {}) });
  // UI-014: nieuw pakket wacht op goedkeuring → melding (vroeger alleen zichtbaar als men zelf /updates opende).
  await meld(grant.accountId, 'uitrol', `Оновлення ${tekst(row.versie, 40)} чекає схвалення / Update ${tekst(row.versie, 40)} wacht op goedkeuring`,
    `Завантажив: «${grant.label}». Перевірку пройдено. Схвалити чи відхилити — на сторінці оновлень (з passkey). / Geüpload door: «${grant.label}». Controle geslaagd. Goedkeuren of afwijzen op de updatepagina (met passkey).`,
    voorstelLink);
  await uitrolGoedkeuringBelMelden({
    eigenaarId: grant.accountId,
    externeSleutel: `uitrol:voorstel:${String(row.id)}:wacht`,
    bron: 'uitrol.voorstel.wacht',
    soort: 'uitrol.wacht',
    ernst: 'waarschuwing',
    titel: `Оновлення ${tekst(row.versie, 40)} чекає схвалення / Update ${tekst(row.versie, 40)} wacht op goedkeuring`,
    bericht: `Завантажив: «${grant.label}». Передпускову перевірку пройдено; потрібне схвалення passkey.`,
    uitrolSleutel: voorstelSleutel,
    meta: { voorstelId: String(row.id), versie: String(row.versie), sha256: String(row.sha256), voorbereider: grant.label },
  });
  await import('./uitrol-stroom').then((m) => m.stroomVastleggenVanVoorstel(String(row.id), 'klaar', grant.accountId)).catch(() => undefined);
  void import('./uitrol-telegram').then((m) => m.stuurTelegramUitrolGebeurtenis({
    soort: 'voorstel_klaar',
    eigenaarId: grant.accountId,
    versie: String(row.versie),
    auteur: String(vc.meta.auteur || manifestObj?.auteur || ''),
    agent: String(vc.meta.agent || ''),
    voorbereider: grant.label,
    commit: String(vc.meta.commit || row.bron_commit || ''),
    wijzigingenUk: tgWijzUk,
    wijzigingenNl: tgWijzNl,
    migraties: tgMigraties,
    drieFactoren: tgDrieFactoren,
  })).catch(() => undefined);
  return { id: String(row.id), versie: String(row.versie), status: 'wacht-op-goedkeuring', voorcontrole: vc.resultaat, ketenDurenMs, ...gitMeta, ...(hervatVan ? { hervat: true, hervatVan: hervatVan.id } : {}) };
}

/** UITROL-009: спільна реєстрація локально перевіреного .tar.gz пакета (Telegram-бот або відновлення архіву) як пропозиції з VOORCONTROLE. */
export async function registreerLokaalPakketAlsVoorstel(invoer: {
  eigenaarId: string;
  versie: string;
  bronPad: string;
  sha256?: string;
  voorbereiderLabel: string;
  kanaal: HerkomstKanaal | 'telegram';
  sleutelId?: string;
  bestandsnaam?: string;
  selectedMs?: number | null;
  transferMs?: number | null;
  herkomstBron?: string;
  bestaandeLiveToestaan?: boolean;
  onderdrukEcosysteemMelding?: boolean;
}) {
  const versie = String(invoer.versie || '').trim();
  if (!VERSIE.test(versie)) fout('VERSIE_ONGELDIG', 400);
  const st = await stat(invoer.bronPad).catch(() => null);
  if (!st || !st.isFile() || st.size < 32 || st.size > UITROL_LIMIETEN.maxBytes) fout('GROOTTE_ONGELDIG', 400);
  const fh = await open(invoer.bronPad, 'r');
  const kop = Buffer.alloc(2);
  try { await fh.read(kop, 0, 2, 0); } finally { await fh.close(); }
  if (kop[0] !== 0x1f || kop[1] !== 0x8b) fout('GEEN_GZIP', 400);

  const sha256 = invoer.sha256 && SHA.test(invoer.sha256.toLowerCase())
    ? invoer.sha256.toLowerCase()
    : await sha256Bestand(invoer.bronPad);

  let toegepast: Set<string> | null = null;
  try { toegepast = new Set((await sys().query('SELECT version FROM app.schema_migrations')).rows.map((r: { version: string }) => String(r.version))); } catch { toegepast = null; }
  const archiefToken = await uitrolArchiefToken(invoer.eigenaarId).catch(() => undefined);
  const proef = proefVoorArchief(sha256);
  let bekendeInstallaties: Array<{ versie: string; commit: string; beschrijvingHash: string }> = [];
  try {
    const { beschrijvingHash } = await import('./uitrol-voorcontrole');
    bekendeInstallaties = (await sys().query(`SELECT versie, bron_commit, pakket_meta FROM app.uitrol_voorstellen WHERE status = 'geinstalleerd' ORDER BY bijgewerkt_op DESC LIMIT 20`)).rows
      .map((r: any) => ({ versie: String(r.versie), commit: r.bron_commit ? String(r.bron_commit) : '', beschrijvingHash: r.pakket_meta?.manifest ? beschrijvingHash(r.pakket_meta.manifest) : '' }));
  } catch { bekendeInstallaties = []; }

  const vcStartMs = Date.now();
  const vc = await pakketVoorcontrole(invoer.bronPad, {
    versie,
    bekendeInstallaties,
    actieveVersie: releaseInfo().versie || undefined,
    actieveCommit: releaseInfo().commit || undefined,
    toegepasteMigraties: toegepast,
    archiefToken,
    proef,
    geinstalleerd: geinstalleerdeRelease(),
  });
  const vcEndMs = Date.now();

  const uRes = await sys().query(`SELECT data->>'email' AS email FROM app.records WHERE tbl = 'users' AND id = $1 LIMIT 1`, [invoer.eigenaarId]).catch(() => ({ rows: [] as any[] }));
  const ownerEmailLabel = tekst(uRes.rows[0]?.email || 'eigenaar', 80);
  const gRes = await sys().query(
    `SELECT id FROM app.uitrol_voorbereiders WHERE soort = 'account' AND onderwerp = $1 AND account_id = $1 AND ingetrokken_op IS NULL AND verloopt_op > now() ORDER BY verloopt_op DESC LIMIT 1`,
    [invoer.eigenaarId],
  ).catch(() => ({ rows: [] as any[] }));
  let grantId = gRes.rows[0] ? String(gRes.rows[0].id) : '';
  if (!grantId) {
    const insG = await sys().query(
      `INSERT INTO app.uitrol_voorbereiders (soort, onderwerp, account_id, label, gegeven_door, verloopt_op, onbepaald, bron)
       VALUES ('account', $1, $1, $2, 'telegram-bot', now() + interval '7 days', false, 'handmatig') RETURNING id`,
      [invoer.eigenaarId, ownerEmailLabel],
    );
    grantId = String(insG.rows[0].id);
  }

  const voorbereiderLabel = tekst(invoer.voorbereiderLabel, 80);
  const beschrijving = (vc.meta.samenvatting || '').slice(0, 8000);
  const commit = vc.meta.commit && /^[0-9a-f]{7,64}$/i.test(vc.meta.commit) ? vc.meta.commit.toLowerCase() : null;
  const gitMeta = extraheerGitMetadata({
    pakketMeta: vc.meta,
    manifest: vc.meta.manifest,
    voorbereider: voorbereiderLabel,
    wijzigingen: beschrijving,
  });
  const preflightMs = neemPreflightDuurMs(invoer.eigenaarId);
  const ketenDurenMs: KetenDurenMs = normaliseerKetenDurenMs({
    selected: typeof invoer.selectedMs === 'number' && Number.isFinite(invoer.selectedMs) ? invoer.selectedMs : null,
    preflight: preflightMs,
    transfer: typeof invoer.transferMs === 'number' && Number.isFinite(invoer.transferMs) ? invoer.transferMs : null,
    verify: Math.max(1, vcEndMs - vcStartMs),
  });
  const verrijktMeta: Record<string, unknown> = {
    ...vc.meta,
    gitBranch: gitMeta.gitBranch,
    taakId: gitMeta.taakId,
    ketenDurenMs,
    ...(invoer.herkomstBron ? { herkomstBron: invoer.herkomstBron } : {}),
  };

  const nieuwStatus: 'wacht-op-goedkeuring' | 'afgebroken' = vc.resultaat.ok ? 'wacht-op-goedkeuring' : 'afgebroken';
  const uitkomstCode = vc.resultaat.ok ? '' : 'VOORCONTROLE_MISLUKT';

  const best = await sys().query(
    `SELECT id, status FROM app.uitrol_voorstellen
      WHERE versie = $1
      ORDER BY (status IN ('goedgekeurd', 'wacht-op-goedkeuring', 'uploaden', 'geinstalleerd')) DESC, bijgewerkt_op DESC
      LIMIT 1`,
    [versie],
  ).catch(() => ({ rows: [] as any[] }));

  let voorstelId = '';
  const bestRij = best.rows[0] as { id?: string; status?: string } | undefined;
  if (bestRij?.status === 'goedgekeurd') {
    fout('UITROL_BEZIG', 409);
  }
  if (bestRij && (bestRij.status === 'uploaden' || bestRij.status === 'wacht-op-goedkeuring')) {
    voorstelId = String(bestRij.id);
    await sys().query(
      `UPDATE app.uitrol_voorstellen
          SET status = $2, bytes = $3, sha256 = $4, ontvangen = $3, voorbereider_label = $5,
              bron_commit = COALESCE($6, bron_commit), wijzigingen = CASE WHEN length($7) >= 20 THEN $7 ELSE wijzigingen END,
              uitkomst_code = $8, voorcontrole = $9::jsonb, pakket_meta = $10::jsonb, bijgewerkt_op = now()
        WHERE id = $1`,
      [voorstelId, nieuwStatus, st.size, sha256, voorbereiderLabel, commit, beschrijving, uitkomstCode, JSON.stringify(vc.resultaat), JSON.stringify(verrijktMeta)],
    );
  } else if (bestRij?.status === 'geinstalleerd' && vc.resultaat.ok) {
    if (invoer.bestaandeLiveToestaan) {
      voorstelId = String(bestRij.id);
    } else {
      fout('VERSIE_BESTAAT_AL', 409);
    }
  } else {
    try {
      const insV = await sys().query(
        `INSERT INTO app.uitrol_voorstellen
           (versie, status, bytes, sha256, ontvangen, voorbereider_id, voorbereider_label, account_id, bron_commit, wijzigingen, tests, diff_samenvatting, uitkomst_code, voorcontrole, pakket_meta)
         VALUES ($1, $2, $3, $4, $3, $5, $6, $7, $8, $9, '{}'::jsonb, '', $10, $11::jsonb, $12::jsonb)
         RETURNING id`,
        [versie, nieuwStatus, st.size, sha256, grantId, voorbereiderLabel, invoer.eigenaarId, commit, beschrijving, uitkomstCode, JSON.stringify(vc.resultaat), JSON.stringify(verrijktMeta)],
      );
      voorstelId = String(insV.rows[0].id);
    } catch (err) {
      if (String((err as { code?: string }).code) === '23505') fout('VERSIE_BESTAAT_AL', 409);
      throw err;
    }
  }

  await mkdir(voorstelDir(), { recursive: true, mode: 0o750 });
  if (!(bestRij?.status === 'geinstalleerd' && vc.resultaat.ok)) {
    await copyFile(invoer.bronPad, pakketPad(voorstelId));
  }

  const sleutel = await actieveSleutelStand(invoer.eigenaarId).catch(() => null);
  const manifestObj = (vc.meta.manifest || null) as Record<string, any> | null;
  const tgMigraties = Array.isArray(manifestObj?.migraties) ? manifestObj.migraties.map(String) : [];
  const tgWijzUk = String(manifestObj?.titel?.uk || manifestObj?.samenvatting?.uk || beschrijving || '').slice(0, 500);
  const tgWijzNl = String(manifestObj?.titel?.nl || manifestObj?.samenvatting?.nl || beschrijving || '').slice(0, 500);
  const traceOk = vc.resultaat.controles.some((c) => c.id === 'ontwikkelarchief' && c.niveau === 'ok');
  const effectiefKanaal: HerkomstKanaal = invoer.kanaal === 'telegram' ? 'site' : normaliseerHerkomst(invoer.kanaal);
  const drieFactoren = sleutel?.drieFactoren || evalueerDrieFactoren({
    githubKoppeling: vc.meta.ontwikkelArchiefUrl ? ONTWIKKELARCHIEF_REPO : '',
    githubGeverifieerd: traceOk,
    traceOk,
    mcpKoppelingId: '',
    mcpAgentSlug: vc.meta.agent || '',
    mcpGeverifieerd: effectiefKanaal === 'mcp',
    regelsGeldig: true,
    siteAccountActief: true,
    siteGrantActief: true,
    siteSleutelActief: Boolean(sleutel),
    siteToegangNiveau: 'uploaden',
  });
  await sys().query(
    `UPDATE app.uitrol_voorstellen
        SET herkomst_kanaal = $2, herkomst_sleutel_id = $3, drie_factoren = $4::jsonb
      WHERE id = $1`,
    [voorstelId, effectiefKanaal, invoer.sleutelId || sleutel?.id || '', JSON.stringify(drieFactoren)],
  ).catch(() => undefined);

  if (vc.resultaat.ok) {
    try {
      await releaseWijzigingVastleggen({
        versie,
        voorstelId,
        commitSha: commit || undefined,
        herkomstKanaal: effectiefKanaal,
        herkomstSleutelId: invoer.sleutelId || sleutel?.id || '',
        auteur: String(vc.meta.auteur || manifestObj?.auteur || voorbereiderLabel),
        agent: String(vc.meta.agent || ''),
        taakId: String(gitMeta.taakId || ''),
        samenvattingUk: tgWijzUk,
        samenvattingNl: tgWijzNl,
        drieFactoren,
        bestanden: Array.isArray(manifestObj?.bestanden) ? manifestObj.bestanden : [],
        migraties: tgMigraties,
        commits: commit ? [commit] : [],
        status: 'wacht',
      });
    } catch { /* необов’язково */ }
  }

  await import('./uitrol-stroom').then((m) => m.stroomVastleggenVanVoorstel(
    voorstelId,
    vc.resultaat.ok ? 'klaar' : 'voorcontrole-mislukt',
    invoer.eigenaarId,
  )).catch(() => undefined);

  const voorstelSleutel = `voorstel:${voorstelId}`;
  const link = `https://admin.tarasevych.com/updates?uitrol=${encodeURIComponent(voorstelSleutel)}`;
  if (vc.resultaat.ok) {
    await meld(invoer.eigenaarId, 'uitrol', `Оновлення ${versie} чекає схвалення / Update ${versie} wacht op goedkeuring`,
      `Джерело: «${voorbereiderLabel}». Перевірку пройдено. / Bron: «${voorbereiderLabel}». Controle geslaagd.`, link).catch(() => undefined);
    if (!invoer.onderdrukEcosysteemMelding) {
      await uitrolGoedkeuringBelMelden({
        eigenaarId: invoer.eigenaarId,
        externeSleutel: `uitrol:voorstel:${voorstelId}:wacht`,
        bron: 'uitrol.voorstel.wacht',
        soort: 'uitrol.wacht',
        ernst: 'waarschuwing',
        titel: `Оновлення ${versie} чекає схвалення / Update ${versie} wacht op goedkeuring`,
        bericht: `Джерело: «${voorbereiderLabel}». Передпускову перевірку пройдено; потрібне схвалення passkey.`,
        uitrolSleutel: voorstelSleutel,
        meta: { voorstelId, versie, sha256, kanaal: invoer.kanaal },
      });
    }
  } else {
    const foutLijst = vc.resultaat.controles.filter((c) => c.niveau === 'fout').map((c) => c.id);
    await meld(invoer.eigenaarId, 'uitrol.mislukt', `Пакет ${versie} відхилено перевіркою / Pakket ${versie} geweigerd door de controle`,
      `Джерело: «${voorbereiderLabel}». Не пройшли перевірки: ${foutLijst.join(', ').slice(0, 260)}. / Bron: «${voorbereiderLabel}». Mislukt: ${foutLijst.join(', ').slice(0, 260)}.`,
      link).catch(() => undefined);
    if (!invoer.onderdrukEcosysteemMelding) {
      await uitrolGoedkeuringBelMelden({
        eigenaarId: invoer.eigenaarId,
        externeSleutel: `uitrol:voorstel:${voorstelId}:voorcontrole_mislukt`,
        bron: 'uitrol.voorstel.voorcontrole_mislukt',
        soort: 'uitrol.mislukt',
        ernst: 'kritiek',
        titel: `Пакет ${versie} відхилено перевіркою / Pakket ${versie} geweigerd`,
        bericht: `Джерело: «${voorbereiderLabel}». Помилки: ${foutLijst.join(', ').slice(0, 240)}.`,
        uitrolSleutel: voorstelSleutel,
        meta: { voorstelId, versie, sha256, kanaal: invoer.kanaal, fouten: foutLijst },
      });
    }
  }

  return {
    ok: vc.resultaat.ok,
    voorstelId,
    voorstelSleutel,
    versie,
    status: nieuwStatus,
    bytes: st.size,
    sha256,
    bestandsnaam: invoer.bestandsnaam || `mijn-ruimte-${versie}.tar.gz`,
    voorcontrole: vc.resultaat,
    pakketMeta: verrijktMeta,
    ketenDurenMs,
    ...gitMeta,
  };
}
/**
 * UITROL-002: hervatten zonder upload. De voorbereider koos hetzelfde bestand (de browser rekende de sha256 lokaal uit) en het archief
 * van een eerdere, technisch mislukte poging ligt nog op de server. Dan: een NIEUW voorstel (de geschiedenis houdt de mislukte rij),
 * het bewaarde bestand wordt gekopieerd, de server berekent de sha256 van die kopie OPNIEUW (niets uit het verzoek wordt vertrouwd)
 * en daarna loopt alles als na een gewone upload: voorcontrole, wacht-op-goedkeuring, passkey. Alleen het eigen voorstel (grant).
 */
export async function voorstelHervat(onderwerpen: Onderwerp[], a: Record<string, unknown>) {
  const { grant, row: oud } = await eigenVoorstel(onderwerpen, a.id);
  if (!HERVAT_STATUSSEN.has(String(oud.status))) fout('STATUS_ONGELDIG', 409);
  const sha = String(a.sha256 || '').toLowerCase();
  if (!SHA.test(sha) || sha !== String(oud.sha256)) fout('SHA256_VERSCHILT', 409);
  const limiet = await rateLimit(`uitrol-voorstel:${grant.id}`, 10, 3600);
  if (!limiet.ok) fout('RATE_LIMITED', 429);
  await opruimenVoorstellen();
  const bron = pakketPad(String(oud.id));
  const st = await stat(bron).catch(() => null);
  if (!st || !st.isFile() || st.size !== Number(oud.bytes)) fout('PAKKET_NIET_AANWEZIG', 409);
  if ((await sha256Bestand(bron)) !== String(oud.sha256)) { await rm(bron, { force: true }); fout('PAKKET_GEWIJZIGD', 409); }
  const open = Number((await sys().query(`SELECT count(*)::int AS n FROM app.uitrol_voorstellen WHERE voorbereider_id = $1 AND status IN ('uploaden', 'wacht-op-goedkeuring')`, [grant.id])).rows[0].n);
  if (open >= UITROL_LIMIETEN.openPerVoorbereider) fout('TE_VEEL_OPEN', 409);
  let row;
  try {
    row = (await sys().query(`INSERT INTO app.uitrol_voorstellen (versie, bytes, sha256, ontvangen, voorbereider_id, voorbereider_label, account_id, bron_commit, wijzigingen, tests, diff_samenvatting)
      VALUES ($1, $2, $3, $2, $4, $5, $6, $7, $8, $9::jsonb, $10) RETURNING *`,
      [oud.versie, Number(oud.bytes), oud.sha256, grant.id, grant.label, grant.accountId, oud.bron_commit || null, String(oud.wijzigingen || ''), JSON.stringify(oud.tests || {}), String(oud.diff_samenvatting || '')])).rows[0];
  } catch (err) {
    if (String((err as { code?: string }).code) === '23505') fout('VERSIE_BESTAAT_AL', 409);
    throw err;
  }
  const deel = `${pakketPad(row.id)}.deel`;
  await copyFile(bron, deel);
  await auditeer(grant.accountId, grant.accountId, 'uitrol_voorstel_begonnen', 'success', { voorstel: row.id, versie: row.versie, bytes: Number(row.bytes), sha256: row.sha256, voorbereider: grant.label, soort: grant.soort, hervatVan: String(oud.id), ...(a.parallelOpmerking ? { parallelOpmerking: String(a.parallelOpmerking).slice(0, 500) } : {}) });
  const uitslag = await afrondenNaUpload(grant, row, deel, { id: String(oud.id), code: String(oud.uitkomst_code || '') });
  // Коментар власника зберігається разом із записом і показується в історії (раніше потрапляв лише до журналу аудиту).
  if (a.parallelOpmerking) {
    await sys().query(`UPDATE app.uitrol_voorstellen SET uitkomst = COALESCE(uitkomst, '{}'::jsonb) || $2::jsonb WHERE id = $1`,
      [row.id, JSON.stringify({ opmerking: String(a.parallelOpmerking).trim().slice(0, 500), keuze: 'parallel', opmerkingDoor: grant.label })]).catch(() => undefined);
  }
  return uitslag;
}
/** UITROL-002: het bewaarde archief van een mislukte poging alsnog weghalen (eigen voorstel). De rij en de geschiedenis blijven. */
export async function voorstelPakketVerwijderen(onderwerpen: Onderwerp[], a: Record<string, unknown>) {
  // Het archief hoort bij het account, niet alleen bij het huidige recht: oudere pogingen van hetzelfde account moeten ook weg kunnen
  // (anders 404 NIET_GEVONDEN voor een archief dat de lijst wel toont). Een al verwijderd archief is geen fout.
  const id = String(a.id || '');
  if (!UUID.test(id)) fout('NIET_GEVONDEN', 404);
  const grant = await actieveGrant(onderwerpen);
  if (!grant) fout('GEEN_VOORBEREIDER_GRANT', 403);
  const { rows } = await sys().query(
    `SELECT v.* FROM app.uitrol_voorstellen v JOIN app.uitrol_voorbereiders g ON g.id = v.voorbereider_id WHERE v.id = $1 AND g.account_id = $2`, [id, grant!.accountId]);
  const row = rows[0];
  if (!row) return { id, pakketAanwezig: false }; // niet van dit account: niets aanraken
  if (!HERVAT_STATUSSEN.has(String(row.status))) fout('STATUS_ONGELDIG', 409);
  await rm(pakketPad(String(row.id)), { force: true });
  await auditeer(grant!.accountId, grant!.accountId, 'uitrol_voorstel_pakket_verwijderd', 'success', { voorstel: row.id, versie: row.versie, sha256: row.sha256, voorbereider: grant!.label });
  return { id: String(row.id), pakketAanwezig: false };
}
async function afbreken(id: string, code: string) {
  const { rows } = await sys().query(`UPDATE app.uitrol_voorstellen SET status = 'afgebroken', uitkomst_code = $2, bijgewerkt_op = now() WHERE id = $1 RETURNING versie`, [id, code]);
  await rm(`${pakketPad(id)}.deel`, { force: true });
  if (rows[0]) await wachtMeldingSluiten(rows[0].versie);
}
/** UITROL-001: «Оновлення X чекає схвалення» та «Випуск X із GitHub готовий до схвалення» hoort weg zodra X is goedgekeurd of niet meer wacht (goedgekeurd, geïnstalleerd, afgewezen, gestopt, mislukt, geannuleerd). */
export async function wachtMeldingSluiten(versie: unknown) {
  const v = tekst(versie, 40);
  if (!v) return;
  await meldingenSluiten('uitrol', `${v} чекає схвалення`);
  await meldingenSluiten('uitrol', `Випуск ${v} із GitHub готовий до схвалення`);
  await meldingenSluiten('uitrol', `підготував випуск ${v}`);
}
export async function voorstelAnnuleren(onderwerpen: Onderwerp[], a: Record<string, unknown>) {
  const { row } = await eigenVoorstel(onderwerpen, a.id);
  if (!['uploaden', 'wacht-op-goedkeuring'].includes(row.status)) fout('STATUS_ONGELDIG', 409);
  await sys().query(`UPDATE app.uitrol_voorstellen SET status = 'afgebroken', uitkomst_code = 'GEANNULEERD', bijgewerkt_op = now() WHERE id = $1`, [row.id]);
  await rm(`${pakketPad(row.id)}.deel`, { force: true }); await rm(pakketPad(row.id), { force: true });
  await wachtMeldingSluiten(row.versie);
  return { id: String(row.id), status: 'afgebroken' };
}
/**
 * De browser meldt dat een poging afbrak (eigenaar 20.10.2026). Alleen wie ECHT mag voorbereiden komt hier binnen (dezelfde
 * grantcontrole als «voorstel/begin»); de frequentie- en veldlimieten en het merkteken «gemeld door de browser» staan in
 * backend/uitrol-pogingen.ts. Een poging van iemand anders melden kan niet: het voorstel moet van de eigen grant zijn.
 */
export async function voorstelPogingAfgebroken(onderwerpen: Onderwerp[], a: Record<string, unknown>) {
  const grant = await actieveGrant(onderwerpen);
  if (!grant) fout('GEEN_VOORBEREIDER_GRANT', 403);
  try { return await pogingMelden({ id: grant!.id, label: grant!.label, accountId: grant!.accountId }, a); }
  catch (err) { if (err instanceof PogingFout) fout(err.code, err.status); throw err; }
}

function schrobInstallatieRegel(regel: string): string {
  return zonderGeheim(regel)
    .replace(/\b(token|secret|password|wachtwoord|geheim|sleutel|api[_-]?key)\s*[:=]\s*[^\s,;]+/gi, '$1=***')
    .slice(0, 400);
}

export async function voorstelStatus(onderwerpen: Onderwerp[], a: Record<string, unknown>) {
  await synchroniseer();
  const grant = await actieveGrant(onderwerpen);
  if (!grant) fout('GEEN_VOORBEREIDER_GRANT', 403);
  const agentOnd = onderwerpen.find((o) => o.soort === 'agent' && o.accountId === grant.accountId);
  const namensAgent = huidigeNamens()?.agent;
  const actieveAgentSlug =
    (agentOnd?.id && isAgentSlug(agentOnd.id) ? agentOnd.id : '')
    || (grant.soort === 'agent' && isAgentSlug(grant.onderwerp) ? grant.onderwerp : '')
    || (isAgentSlug(namensAgent) ? String(namensAgent) : '');

  const specifiekeParen: Array<[string, string]> = [[grant.soort, grant.onderwerp]];
  for (const o of onderwerpen) {
    if (o.accountId !== grant.accountId || !o.id) continue;
    if (o.soort === 'account' && grant.soort !== 'account') continue;
    if (!specifiekeParen.some(([s, id]) => s === o.soort && id === o.id)) {
      specifiekeParen.push([o.soort, o.id]);
    }
  }
  const soortenLijst = specifiekeParen.map(([s]) => s);
  const onderwerpenLijst = specifiekeParen.map(([, id]) => id);
  const doelVoorstelId = a.id ? String(a.id) : '';
  const { rows } = await sys().query(
    `SELECT v.*
       FROM app.uitrol_voorstellen v
      WHERE (
              v.voorbereider_id IN (
                SELECT g.id
                  FROM app.uitrol_voorbereiders g
                 WHERE g.account_id = $1
                   AND (
                         (g.soort, g.onderwerp) IN (SELECT * FROM unnest($2::text[], $3::text[]))
                         OR ($4::text <> '' AND g.soort = 'agent' AND g.onderwerp = $4)
                         OR ($4::text <> '' AND g.soort = 'mcp-koppeling' AND g.onderwerp IN (
                               SELECT o.id::text FROM app.mcp_oauth_tokens o WHERE o.user_id = $1 AND o.agent = $4
                             ))
                       )
              )
              OR ($4::text <> '' AND v.account_id = $1 AND (
                    COALESCE(v.pakket_meta->>'mcpAgentSlug', '') = $4
                    OR lower(COALESCE(v.pakket_meta->>'agent', '')) = $4
                  ))
            )
        AND ($5::text = '' OR v.id::text = $5)
      ORDER BY v.aangemaakt_op DESC
      LIMIT 20`,
    [grant.accountId, soortenLijst, onderwerpenLijst, actieveAgentSlug, doelVoorstelId],
  );
  let wachtrij: Array<{ id: string; versie: string; rang: number; isLaatste: boolean; omvatVersies: string[] }> = [];
  try {
    const wachtRows = (await sys().query(`SELECT id, versie, status, aangemaakt_op, voorbereider_label FROM app.uitrol_voorstellen WHERE status = 'wacht-op-goedkeuring' ORDER BY versie DESC LIMIT 30`)).rows;
    wachtrij = bouwCumulatieveWachtrij(wachtRows.map((r) => ({
      id: String(r.id), versie: String(r.versie), status: String(r.status), aangemaaktOp: iso(r.aangemaakt_op), voorbereider: String(r.voorbereider_label || ''),
    }))).map((item) => ({
      id: item.voorstel.id, versie: item.voorstel.versie, rang: item.rang, isLaatste: item.isLaatste, omvatVersies: item.omvatVersies,
    }));
  } catch { /* кумулятивна черга необов'язкова при старому макеті БД */ }
  let drieFactorenStand: unknown = null;
  let releasesRegister: Array<{ versie: string; status: string; herkomstKanaal: string; commitSha: string; agent: string; bestandenAantal: number; ingetrokkenReden: string }> = [];
  try {
    const sl = await actieveSleutelStand(grant.accountId, actieveAgentSlug || undefined);
    if (sl) drieFactorenStand = { sleutelId: sl.id, prefix: sl.prefix, toegangNiveau: sl.toegangNiveau, drieFactoren: sl.drieFactoren, toegangOordeel: sl.toegangOordeel };
    const reg = await releasesRegisterLijst(20);
    releasesRegister = reg.releases.map((r) => ({
      versie: r.versie,
      status: r.status,
      herkomstKanaal: r.herkomstKanaal,
      commitSha: r.commitSha,
      agent: r.agent,
      bestandenAantal: r.bestanden.length,
      ingetrokkenReden: r.ingetrokkenReden,
    }));
  } catch { /* опційно */ }

  const voorstellen = rows
    .map(voorstelUit)
    .map(({ uitkomst: u, ...v }) => ({
      ...v,
      opmerking: String((u as { opmerking?: unknown } | null)?.opmerking || ''),
      opmerkingDoor: String((u as { opmerkingDoor?: unknown } | null)?.opmerkingDoor || ''),
    }));

  // EENHEID-003: живий супровід усіх етапів оновлення в реальному часі (ті самі джерела, що й на admin.tarasevych.com/updates).
  const [standNu, rootStatusRauw, actieveGithubDownloads, laatsteRunRes] = await Promise.all([
    huidigeStand({ vers: false }).catch(() => ({ versie: '', commit: '', staat: '', methode: '', tijd: '' })),
    readFile(path.join(statusDir(), 'status.json'), 'utf8').then((s) => JSON.parse(s) as Record<string, unknown>).catch(() => null),
    import('./uitrol-github-ontvangen').then((m) => m.leesActieveGithubDownloads(grant.accountId)).catch(() => []),
    sys().query(
      `SELECT id, versie, release, staat, stap, sub, pct, code, uk, nl, gestart_op, bijgewerkt_op, geeindigd_op
         FROM app.uitrol_runs
        ORDER BY (staat = 'bezig') DESC, gestart_op DESC
        LIMIT 1`,
    ).catch(() => ({ rows: [] as Array<Record<string, unknown>> })),
  ]);
  const relFallback = releaseInfo();
  const actieveVersie = standNu.versie || relFallback.versie || '';
  const actieveCommit = standNu.commit || relFallback.commit || '';

  const laatsteRun = laatsteRunRes.rows[0] || null;
  let laatsteRegels: Array<{ nr: number; tijd: string; niveau: string; tekst: string }> = [];
  if (laatsteRun?.id) {
    const rRes = await sys().query(
      `SELECT nr, tijd, niveau, tekst
         FROM (
           SELECT nr, tijd, niveau, tekst
             FROM app.uitrol_run_regels
            WHERE run_id = $1
            ORDER BY nr DESC
            LIMIT 25
         ) sub
        ORDER BY nr ASC`,
      [String(laatsteRun.id)],
    ).catch(() => ({ rows: [] as Array<Record<string, unknown>> }));
    laatsteRegels = rRes.rows.map((r) => ({
      nr: Number(r.nr),
      tijd: iso(r.tijd),
      niveau: String(r.niveau || 'info'),
      tekst: schrobInstallatieRegel(String(r.tekst || '')),
    }));
  }
  if (laatsteRegels.length === 0) {
    const logStaart = await readFile(path.join(statusDir(), 'installeer.log'), 'utf8').catch(() => '');
    if (logStaart) {
      const lijnen = logStaart.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(-25);
      laatsteRegels = lijnen.map((l, idx) => ({
        nr: idx + 1,
        tijd: '',
        niveau: 'info',
        tekst: schrobInstallatieRegel(l),
      }));
    }
  }

  const statusJson = rootStatusRauw && typeof rootStatusRauw === 'object'
    ? {
        staat: tekst(rootStatusRauw.staat, 40),
        versie: tekst(rootStatusRauw.versie, 40),
        code: tekst(rootStatusRauw.code, 40),
        uk: tekst(rootStatusRauw.uk, 300),
        nl: tekst(rootStatusRauw.nl, 300),
        tijd: tekst(rootStatusRauw.tijd, 40),
      }
    : null;

  const runStaatRaw = String(laatsteRun?.staat || statusJson?.staat || '');
  const installatieStaat: 'bezig' | 'klaar' | 'mislukt' | 'geweigerd' | 'afgebroken' | 'geen' =
    (['bezig', 'klaar', 'mislukt', 'geweigerd', 'afgebroken'] as const).includes(runStaatRaw as never)
      ? (runStaatRaw as 'bezig' | 'klaar' | 'mislukt' | 'geweigerd' | 'afgebroken')
      : 'geen';

  const laatsteWachtend = voorstellen.find((v) => v.status === 'wacht-op-goedkeuring');
  const wachtOpGoedkeuringUrl = laatsteWachtend
    ? `https://admin.tarasevych.com/updates?uitrol=voorstel:${laatsteWachtend.id}`
    : null;

  const liveBegeleiding = {
    actieveVersie,
    actieveCommit,
    actieveGithubDownloads: actieveGithubDownloads.map((d) => ({
      ontvangstId: d.ontvangstId,
      repo: d.repo,
      tag: d.tag,
      versie: d.versie,
      assetNaam: d.assetNaam,
      fase: d.fase,
      substap: d.substap,
      substapUk: d.substapUk,
      substapNl: d.substapNl,
      pct: d.pct,
      ontvangenBytes: d.ontvangenBytes,
      totaalBytes: d.totaalBytes,
      voorstelId: d.voorstelId,
    })),
    actieveInstallatie: {
      staat: installatieStaat,
      runId: laatsteRun ? String(laatsteRun.id || '') : null,
      versie: laatsteRun ? String(laatsteRun.versie || laatsteRun.release || '') : (statusJson?.versie || ''),
      stap: laatsteRun ? String(laatsteRun.stap || '') : '',
      sub: laatsteRun ? String(laatsteRun.sub || '') : '',
      pct: laatsteRun ? Number(laatsteRun.pct ?? (installatieStaat === 'klaar' ? 100 : 0)) : (installatieStaat === 'klaar' ? 100 : 0),
      code: laatsteRun ? String(laatsteRun.code || '') : (statusJson?.code || ''),
      uk: laatsteRun ? String(laatsteRun.uk || '') : (statusJson?.uk || ''),
      nl: laatsteRun ? String(laatsteRun.nl || '') : (statusJson?.nl || ''),
      gestartOp: laatsteRun ? iso(laatsteRun.gestart_op) : '',
      bijgewerktOp: laatsteRun ? iso(laatsteRun.bijgewerkt_op) : (statusJson?.tijd || ''),
      geeindigdOp: laatsteRun ? iso(laatsteRun.geeindigd_op) : '',
      statusJson,
      laatsteRegels,
    },
    wachtOpGoedkeuringUrl,
  };

  return {
    grantVerloopt: grant.verlooptOp,
    rechten: {
      toegangNiveau: grant.toegangNiveau,
      limietModus: grant.limietModus,
      maxAantal: grant.maxAantal,
      gebruiktAantal: grant.gebruiktAantal,
      resterend: resterendAantal(grant),
      bevestigingPerKeer: grant.bevestigingPerKeer,
    },
    drieFactorenStand,
    releasesRegister,
    wachtrij,
    voorstellen,
    liveBegeleiding,
  };
}

/**
 * UPD-010: після успішного встановлення новішої версії автоматично закриває всі старіші очікувані пропозиції
 * у кумулятивній черзі як поглинуті (`ingehaald`), прибирає їхні тимчасові архіви та закриває сповіщення.
 */
export async function sluitIngehaaldeVoorstellen(geinstalleerdeVersie: string): Promise<string[]> {
  if (!VERSIE.test(String(geinstalleerdeVersie || ''))) return [];
  const tijd = new Date().toISOString();
  const uk = `Включено у встановлену новішу версію ${geinstalleerdeVersie} і закрито автоматично.`;
  const nl = `Opgenomen in de geïnstalleerde nieuwere versie ${geinstalleerdeVersie} en automatisch afgesloten.`;
  try {
    const { rows } = await sys().query(
      `UPDATE app.uitrol_voorstellen
          SET status = 'ingehaald',
              ingehaald_door_versie = $1,
              uitkomst_code = 'INGEHAALD_DOOR_NIEUWERE',
              uitkomst = $2::jsonb,
              bijgewerkt_op = now()
        WHERE (
          (status = 'wacht-op-goedkeuring' AND versie <= $1)
          OR (status = 'uploaden' AND versie <> '' AND versie <= $1 AND bijgewerkt_op < now() - interval '2 minutes')
        )
        RETURNING id, versie, account_id`,
      [geinstalleerdeVersie, JSON.stringify({ uk, nl, ingehaaldDoor: geinstalleerdeVersie, tijd })],
    );
    for (const r of rows) {
      await rm(pakketPad(String(r.id)), { force: true }).catch(() => undefined);
      await rm(`${pakketPad(String(r.id))}.deel`, { force: true }).catch(() => undefined);
      await wachtMeldingSluiten(r.versie);
      if (r.account_id) {
        const sl = `voorstel:${String(r.id)}`;
        await uitrolGoedkeuringBelMelden({
          eigenaarId: String(r.account_id),
          externeSleutel: `uitrol:voorstel:${String(r.id)}:ingehaald`,
          bron: 'uitrol.voorstel.ingehaald',
          soort: 'uitrol.klaar',
          ernst: 'info',
          titel: `Пропозицію ${String(r.versie)} включено до ${geinstalleerdeVersie} / Voorstel ${String(r.versie)} opgenomen in ${geinstalleerdeVersie}`,
          bericht: uk,
          uitrolSleutel: sl,
          meta: { voorstelId: String(r.id), versie: String(r.versie), ingehaaldDoor: geinstalleerdeVersie },
        });
      }
    }
    // EENHEID-005: видаляємо старі/непридатні архіви на диску для будь-яких HERVAT_STATUSSEN (зокрема 20270102-053251 / VOORCONTROLE_MISLUKT або <= активної версії).
    const oudeHervat = await sys().query(
      `SELECT id FROM app.uitrol_voorstellen
        WHERE status = ANY($1::text[])
          AND ((versie <> '' AND versie <= $2) OR (uitkomst_code = 'VOORCONTROLE_MISLUKT' AND bijgewerkt_op < now() - interval '6 hours'))`,
      [[...HERVAT_STATUSSEN], geinstalleerdeVersie],
    ).catch(() => ({ rows: [] as any[] }));
    for (const r of oudeHervat.rows) {
      await rm(pakketPad(String(r.id)), { force: true }).catch(() => undefined);
      await rm(`${pakketPad(String(r.id))}.deel`, { force: true }).catch(() => undefined);
    }
    // Закриваємо завислі записи отримання з GitHub і видаляємо їхні .deel-файли.
    const oudeGh = await sys().query(
      `UPDATE app.uitrol_github_ontvangen
          SET status = 'overgeslagen',
              fout_code = CASE WHEN fout_code = '' THEN 'INGEHAALD_DOOR_NIEUWERE' ELSE fout_code END,
              bijgewerkt_op = now()
        WHERE status = 'ontvangen'
          AND ((versie <> '' AND versie <= $1) OR aangemaakt_op < now() - interval '30 minutes')
        RETURNING id`,
      [geinstalleerdeVersie],
    ).catch(() => ({ rows: [] as any[] }));
    for (const r of oudeGh.rows) {
      await rm(path.join(voorstelDir(), `gh-${String(r.id)}.deel`), { force: true }).catch(() => undefined);
    }
    // Узгоджуємо реєстр змін (app.uitrol_release_wijzigingen): версії <= активної не повинні зависати в 'wacht' (у межах CHECK міграції 0304).
    await sys().query(
      `UPDATE app.uitrol_release_wijzigingen w
          SET status = CASE
                WHEN w.versie = $1
                  OR EXISTS (SELECT 1 FROM app.uitrol_runs r WHERE r.versie = w.versie AND r.staat = 'klaar')
                  OR EXISTS (SELECT 1 FROM app.uitrol_voorstellen v WHERE v.versie = w.versie AND v.status = 'geinstalleerd')
                THEN 'geinstalleerd'
                WHEN EXISTS (SELECT 1 FROM app.uitrol_voorstellen v WHERE v.versie = w.versie AND v.status = 'afgewezen')
                THEN 'afgewezen'
                ELSE 'mislukt'
              END,
              geinstalleerd_op = CASE
                WHEN w.versie = $1
                  OR EXISTS (SELECT 1 FROM app.uitrol_runs r WHERE r.versie = w.versie AND r.staat = 'klaar')
                  OR EXISTS (SELECT 1 FROM app.uitrol_voorstellen v WHERE v.versie = w.versie AND v.status = 'geinstalleerd')
                THEN COALESCE(w.geinstalleerd_op, now())
                ELSE w.geinstalleerd_op
              END,
              bijgewerkt_op = now()
        WHERE w.status = 'wacht' AND w.versie <> '' AND w.versie <= $1`,
      [geinstalleerdeVersie],
    ).catch(() => undefined);
    return rows.map((r) => String(r.versie));
  } catch {
    return [];
  }
}

/** Stand van root (status.json van de passkey-uitrol) overnemen; verlopen en onvoltooide voorstellen opruimen. */
// UITROL-003: не ганяємо 30 запитів закриття сповіщень і масове прибирання БД на кожному опитуванні overzicht().
const geslotenWachtVersies = new Set<string>();
let laatsteOpruimSyncMs = 0;
const OPRUIM_INTERVAL_MS = 15_000;
const laatsteBeleidSyncVingerafdruk = new Map<string, string>();

export async function synchroniseer(forceer = false) {
  try {
    const st = JSON.parse(await readFile(path.join(statusDir(), 'status.json'), 'utf8')) as Record<string, string>;
    const stTijdMs = Date.parse(String(st?.tijd || ''));
    if (st && st.methode === 'passkey' && VERSIE.test(String(st.versie || '')) && Number.isFinite(stTijdMs)) {
      const nieuw = st.staat === 'klaar' ? 'geinstalleerd' : st.staat === 'geweigerd' ? 'geweigerd' : st.staat === 'mislukt' ? 'mislukt' : '';
      if (nieuw) {
        // UITROL-005 (А2): застарілий status.json (tijd < beslist_op - 2 с) не може закрити щойно схвалену спробу тієї ж версії.
        // UITROL-005 (А1): закриття йде через єдиний фіналізатор voorstelAfrondenMetUitkomst(), щоб ніколи не губити сповіщення.
        const { rows } = await sys().query(
          `SELECT id, versie, beslist_door FROM app.uitrol_voorstellen
            WHERE versie = $1 AND status = 'goedgekeurd' AND (beslist_op IS NULL OR beslist_op <= $2::timestamptz)`,
          [st.versie, new Date(stTijdMs + 2000).toISOString()],
        );
        for (const r of rows) {
          await voorstelAfrondenMetUitkomst(r, nieuw, {
            code: tekst(st.code || (nieuw === 'geinstalleerd' ? 'OK' : 'INSTALLATIE_MISLUKT'), 40),
            uk: tekst(st.uk, 300),
            nl: tekst(st.nl, 300),
            tijd: tekst(st.tijd, 40),
          });
        }
      }
    }
  } catch { /* nog geen status */ }
  await stopVerzoekOpruimen();
  await runsSynchroniseren();
  await rootUitkomstenOpnemen();
  await verwerkGeplandeUitrolOpmerkingen().catch(() => undefined);
  const nu = Date.now();
  if (forceer || nu - laatsteOpruimSyncMs >= OPRUIM_INTERVAL_MS) {
    laatsteOpruimSyncMs = nu;
    await opruimenVoorstellen();
    try {
      const { rows: nietMeerWachtend } = await sys().query(
        `SELECT DISTINCT versie FROM app.uitrol_voorstellen WHERE status IN ('goedgekeurd', 'geinstalleerd') AND bijgewerkt_op > now() - interval '24 hours' LIMIT 15`,
      );
      const nieuwTeSluiten = nietMeerWachtend.map((r) => String(r.versie || '')).filter((v) => v && !geslotenWachtVersies.has(v));
      if (nieuwTeSluiten.length) {
        await Promise.all(nieuwTeSluiten.map((v) => wachtMeldingSluiten(v).then(() => { geslotenWachtVersies.add(v); })));
        if (geslotenWachtVersies.size > 200) geslotenWachtVersies.clear();
      }
    } catch { /* необов'язково */ }
    await sys().query(`DELETE FROM app.goedkeur_uitdagingen WHERE verloopt_ms < (extract(epoch FROM now()) * 1000)::bigint - 86400000`);
  }
}

/**
 * Verlopen wachtende voorstellen en verlaten uploads afsluiten. Een upload zonder voortgang (geen stuk in UPLOAD_STIL_MINUTEN) of ouder
 * dan uploadUren is dood: hij houdt anders een plek van «openPerVoorbereider» en zijn versienummer vast.
 */
const UPLOAD_STIL_MINUTEN = POGING_LIMIETEN.stilMinuten;
export async function opruimenVoorstellen() {
  const verlopen = await sys().query(`UPDATE app.uitrol_voorstellen SET status = 'verlopen', bijgewerkt_op = now()
    WHERE status = 'wacht-op-goedkeuring' AND aangemaakt_op < now() - make_interval(days => $1) RETURNING id`, [UITROL_LIMIETEN.voorstelWachtDagen]);
  // Een upload die niemand afmaakte: hij wordt 'afgebroken' MET een uitkomstcode die de site in mensentaal kan uitleggen
  // (shared/uitrol-codes.ts: UPLOAD_STIL / UPLOAD_TE_OUD) én hij laat een spoor in app.uitrol_pogingen na, gemeld_door = 'server'.
  // Zonder dat spoor verdween deze afbreking volledig uit de geschiedenis en bleef het pakket een plek van «TE_VEEL_OPEN» bezetten.
  const half = await sys().query(`UPDATE app.uitrol_voorstellen SET status = 'afgebroken', uitkomst_code = CASE WHEN aangemaakt_op < now() - make_interval(hours => $1) THEN 'UPLOAD_TE_OUD' ELSE 'UPLOAD_STIL' END, bijgewerkt_op = now()
    WHERE status = 'uploaden' AND (aangemaakt_op < now() - make_interval(hours => $1) OR bijgewerkt_op < now() - make_interval(mins => $2))
    RETURNING id, versie, sha256, bytes, ontvangen, uitkomst_code, voorbereider_id, voorbereider_label, account_id`, [UITROL_LIMIETEN.uploadUren, UPLOAD_STIL_MINUTEN]);
  for (const r of half.rows) await pogingServerMelden({ ...r, code: String(r.uitkomst_code || 'UPLOAD_NIET_VOLTOOID') });
  for (const r of [...verlopen.rows, ...half.rows]) { await rm(pakketPad(r.id), { force: true }); await rm(`${pakketPad(r.id)}.deel`, { force: true }); }
  // UITROL-002: een archief dat na een technische fout bleef liggen, gaat na bewaarDagen alsnog weg (schijfruimte; en een week later
  // is er meestal een nieuwere release). De rij blijft: de geschiedenis verandert niet, alleen `pakketAanwezig` wordt false.
  const oudeArchieven = await sys().query(`SELECT id FROM app.uitrol_voorstellen WHERE status = ANY($1::text[]) AND bijgewerkt_op < now() - make_interval(days => $2)`, [[...HERVAT_STATUSSEN], HERVAT_LIMIETEN.bewaarDagen]);
  for (const r of oudeArchieven.rows) await rm(pakketPad(String(r.id)), { force: true });
  const actieveVersie = (await huidigeStand({ vers: false }).then((s) => s.versie).catch(() => '')) || releaseInfo().versie || '';
  if (VERSIE.test(actieveVersie)) {
    await sluitIngehaaldeVoorstellen(actieveVersie);
  }
}

/**
 * «Goedgekeurd» is een tussenstand: root beslist. Het uitkomstkanaal is gebeurtenissen.jsonl (alle recente regels, niet alleen het laatste
 * status.json), gekoppeld op versie en pas na het goedkeurmoment. Zonder uitkomst na GOEDGEKEURD_WACHT_MINUTEN sluiten we het voorstel af als
 * «verlopen» (GEEN_UITKOMST): een installatie via SSH wijzigt het voorstel bewust niet, dat staat dan apart in de geschiedenis.
 */
// 50 min (> systemd-limiet 45 min van het root-script): zie shared/uitrol-tijden.ts voor het waarom.
async function voorstelAfrondenMetUitkomst(
  v: { id: unknown; versie?: unknown; beslist_door?: unknown },
  nieuw: 'geinstalleerd' | 'mislukt' | 'geweigerd' | 'verlopen',
  uitkomst: { code: string; uk: string; nl: string; tijd: string },
) {
  const upd = await sys().query(
    `UPDATE app.uitrol_voorstellen
        SET status = $2,
            uitkomst_code = $3,
            uitkomst = COALESCE(uitkomst, '{}'::jsonb) || $4::jsonb,
            bijgewerkt_op = now()
      WHERE id = $1 AND status = 'goedgekeurd'
      RETURNING id, versie, beslist_door`,
    [String(v.id), nieuw, tekst(uitkomst.code, 40), JSON.stringify({ uk: tekst(uitkomst.uk, 300), nl: tekst(uitkomst.nl, 300), tijd: tekst(uitkomst.tijd, 40) })],
  );
  const row = upd.rows[0];
  if (!row) return;
  if (!pakketBewarenNaUitkomst(nieuw, uitkomst.code)) await rm(pakketPad(String(row.id)), { force: true }).catch(() => undefined);
  await wachtMeldingSluiten(row.versie);
  geslotenWachtVersies.add(String(row.versie));
  if (nieuw === 'mislukt' || nieuw === 'verlopen') await meldMislukt(row, uitkomst.uk, uitkomst.nl);
  if (nieuw === 'geinstalleerd') {
    await sluitIngehaaldeVoorstellen(String(row.versie));
    await meldGeinstalleerd(row);
  }
}

export async function rootUitkomstenOpnemen() {
  const { rows: open } = await sys().query(`SELECT id, versie, beslist_op, beslist_door FROM app.uitrol_voorstellen WHERE status = 'goedgekeurd'`);
  if (!open.length) return;
  let ruw = '';
  try { ruw = await readFile(path.join(statusDir(), 'gebeurtenissen.jsonl'), 'utf8'); } catch { ruw = ''; }
  const events = parseRootGebeurtenissen(ruw).filter((g) => g.bron === 'uitrol' && g.herkomst === 'passkey');
  let bezigVersie = '';
  let bezigTijdMs = 0;
  try {
    const st = JSON.parse(await readFile(path.join(statusDir(), 'status.json'), 'utf8')) as Record<string, string>;
    if (st.staat === 'bezig') {
      bezigVersie = String(st.versie || '');
      bezigTijdMs = Date.parse(String(st.tijd || '')) || 0;
    }
  } catch { /* geen status */ }
  for (const v of open) {
    const sinds = v.beslist_op ? new Date(v.beslist_op).getTime() : 0;
    // 1. Een run met stappen (root schrijft ze sinds deze versie) is de betrouwbaarste bron: hij zegt ook wanneer root BEZIG is.
    const run = sinds ? (await sys().query(`SELECT staat, code, uk, nl, geeindigd_op FROM app.uitrol_runs WHERE methode = 'passkey' AND versie = $1 AND gestart_op >= $2 ORDER BY gestart_op DESC LIMIT 1`, [v.versie, new Date(sinds - 5000)])).rows[0] : null;
    if (run && run.staat === 'bezig') continue;
    if (run) {
      const nieuwRun = run.staat === 'klaar' ? 'geinstalleerd' : run.staat === 'geweigerd' ? 'geweigerd' : 'mislukt';
      await voorstelAfrondenMetUitkomst(v, nieuwRun, {
        code: tekst(run.code || (run.staat === 'klaar' ? 'OK' : 'INSTALLATIE_MISLUKT'), 40),
        uk: tekst(run.uk, 300),
        nl: tekst(run.nl, 300),
        tijd: tekst(iso(run.geeindigd_op), 40),
      });
      continue;
    }
    // 2. Zonder run (root-script van vóór deze versie): de uitkomstregels in gebeurtenissen.jsonl.
    const eind = events.filter((g) => g.tag === v.versie && Date.parse(g.tijd) >= sinds - 5000 && (g.code === 'OK' || g.code === 'INSTALLATIE_MISLUKT' || g.niveau !== 'info')).pop();
    let nieuw: 'geinstalleerd' | 'mislukt' | 'geweigerd' | 'verlopen' | '' = ''; let code = ''; let uk = ''; let nl = ''; let tijd = '';
    if (eind) {
      nieuw = eind.code === 'OK' ? 'geinstalleerd' : eind.code === 'INSTALLATIE_MISLUKT' ? 'mislukt' : 'geweigerd';
      code = eind.code; uk = eind.uk; nl = eind.nl; tijd = eind.tijd;
    } else if (sinds && Date.now() - sinds > GOEDGEKEURD_WACHT_MINUTEN * 60_000 && !(bezigVersie === v.versie && (!bezigTijdMs || bezigTijdMs >= sinds - 2000))) {
      nieuw = 'verlopen'; code = 'GEEN_UITKOMST'; tijd = new Date().toISOString();
      uk = 'Сервер (root) не почав обробку після схвалення й не залишив жодного запису. Відкрийте вкладку «Діагностика» — там видно, на якому місці ланцюжок обірвався. Якщо ви встановили цей пакет через SSH — дивіться історію; інакше завантажте пакет знову.';
      nl = 'De server (root) begon na de goedkeuring niet met verwerken en liet geen enkele regel achter. Open het tabblad «Діагностика»: daar staat waar de keten stokt. Is dit pakket via SSH geïnstalleerd, zie de geschiedenis; anders upload het opnieuw.';
    }
    if (!nieuw) continue;
    await voorstelAfrondenMetUitkomst(v, nieuw, { code, uk, nl, tijd });
  }
}
/**
 * Mislukte (of zonder uitkomst afgesloten) installatie → melding «uitrol.mislukt» aan wie goedkeurde (18.10.2026). Technisch en kritiek
 * (shared/melding-soorten.ts): alleen zichtbaar met een technisch profiel; geluid/opduiken mag uit, verbergen niet. Nooit fataal.
 */
/** UI-014: geslaagde installatie → melding «uitrol» (geregistreerde soort) aan wie goedkeurde. Nooit fataal. */
async function meldGeinstalleerd(v: { id?: unknown; versie?: unknown; beslist_door?: unknown }) {
  try {
    const wie = String(v.beslist_door || '').trim();
    if (!wie) return;
    const { rows } = await sys().query(`SELECT id FROM app.records WHERE tbl = 'users' AND (id = $1 OR lower(data->>'email') = lower($1)) ORDER BY (data->>'role') = 'owner' DESC LIMIT 1`, [wie]);
    if (!rows[0]) return;
    const eigenaarId = String(rows[0].id);
    const versie = tekst(v.versie, 40);
    const voorstelId = v.id ? String(v.id) : '';
    const sleutel = voorstelId ? `voorstel:${voorstelId}` : versie;
    const link = `https://admin.tarasevych.com/updates?uitrol=${encodeURIComponent(sleutel)}`;
    await releaseWijzigingVastleggen({ versie, status: 'geinstalleerd', geinstalleerdOp: new Date().toISOString() }).catch(() => undefined);
    await meld(eigenaarId, 'uitrol', `Оновлення ${versie} встановлено / Update ${versie} geïnstalleerd`,
      `Схвалив: ${wie}. Якщо щось не так — на сторінці оновлень є відкат. / Goedgekeurd door: ${wie}. Gaat er iets mis: op de updatepagina kunt u terugdraaien.`, link);
    await uitrolGoedkeuringBelMelden({
      eigenaarId,
      externeSleutel: `uitrol:voorstel:${voorstelId || versie}:klaar`,
      bron: 'uitrol.voorstel.geinstalleerd',
      soort: 'uitrol.klaar',
      ernst: 'info',
      titel: `Оновлення ${versie} встановлено / Update ${versie} geïnstalleerd`,
      bericht: `Схвалив: ${wie}. Якщо щось піде не так, на сторінці оновлень доступний відкат.`,
      uitrolSleutel: sleutel,
      meta: { ...(voorstelId ? { voorstelId } : {}), versie, door: wie },
    });
  } catch (err) { console.error('[uitrol-goedkeuring] melding geslaagde uitrol:', (err as Error).message); }
}
async function meldMislukt(v: { id?: unknown; versie?: unknown; beslist_door?: unknown }, uk: string, nl: string) {
  try {
    const wie = String(v.beslist_door || '').trim();
    if (!wie) return;
    const { rows } = await sys().query(`SELECT id FROM app.records WHERE tbl = 'users' AND (id = $1 OR lower(data->>'email') = lower($1)) ORDER BY (data->>'role') = 'owner' DESC LIMIT 1`, [wie]);
    if (!rows[0]) return;
    const eigenaarId = String(rows[0].id);
    const versie = tekst(v.versie, 40);
    const voorstelId = v.id ? String(v.id) : '';
    const sleutel = voorstelId ? `voorstel:${voorstelId}` : versie;
    const link = `https://admin.tarasevych.com/updates?uitrol=${encodeURIComponent(sleutel)}`;
    await meld(eigenaarId, 'uitrol.mislukt', `Оновлення ${versie} не встановлено / Update ${versie} niet geïnstalleerd`,
      `${tekst(uk, 300) || 'Встановлення не вдалося.'} / ${tekst(nl, 300) || 'De installatie is mislukt.'}`, link);
    await uitrolGoedkeuringBelMelden({
      eigenaarId,
      externeSleutel: `uitrol:voorstel:${voorstelId || versie}:mislukt`,
      bron: 'uitrol.voorstel.mislukt',
      soort: 'uitrol.mislukt',
      ernst: 'kritiek',
      titel: `Оновлення ${versie} не встановлено / Update ${versie} niet geïnstalleerd`,
      bericht: `${tekst(uk, 300) || 'Встановлення не вдалося.'}`,
      uitrolSleutel: sleutel,
      meta: { ...(voorstelId ? { voorstelId } : {}), versie, door: wie },
    });
  } catch (err) { console.error('[uitrol-goedkeuring] melding mislukte uitrol:', (err as Error).message); }
}

// ------------------------------------------------------------------------------------------------ challenges
export async function uitdagingMaken(userId: string, doel: 'registreren' | kern.Doel, onderwerp: string, velden: Record<string, unknown> = {}) {
  const nonce = nonceNieuw();
  const verloopt = Date.now() + UITROL_LIMIETEN.uitdagingMs - 2000;
  const uitdaging = doel === 'registreren' ? nonce : kern.uitdagingVoor(doel, { ...velden, nonce, verloopt } as never);
  const { rows } = await sys().query(`INSERT INTO app.goedkeur_uitdagingen (user_id, doel, onderwerp, nonce, uitdaging, verloopt_ms) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
    [userId, doel, onderwerp, nonce, uitdaging, verloopt]);
  return { id: String(rows[0].id), nonce, verloopt, uitdaging };
}
/** Eenmalig verbruiken (atomisch). Ook bij een fout daarna is de challenge op. */
export async function uitdagingVerbruiken(userId: string, id: unknown, doel: string) {
  if (!UUID.test(String(id || ''))) fout('UITDAGING_ONGELDIG', 403);
  const { rows } = await sys().query(`UPDATE app.goedkeur_uitdagingen SET gebruikt_op = now()
    WHERE id = $1 AND user_id = $2 AND doel = $3 AND gebruikt_op IS NULL AND verloopt_ms > (extract(epoch FROM now()) * 1000)::bigint
    RETURNING onderwerp, nonce, uitdaging, verloopt_ms`, [String(id), userId, doel]);
  if (!rows[0]) fout('UITDAGING_ONGELDIG', 403);
  return { onderwerp: String(rows[0].onderwerp), nonce: String(rows[0].nonce), uitdaging: String(rows[0].uitdaging), verloopt: Number(rows[0].verloopt_ms) };
}
export function assertieUit(v: unknown): kern.Assertie {
  const a = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const s = (x: unknown, n: number) => { const t = String(x ?? ''); if (!t || t.length > n || !/^[A-Za-z0-9_-]+$/.test(t)) fout('ASSERTIE_ONGELDIG'); return t; };
  return { credentialId: s(a.credentialId, 1400), clientDataJSON: s(a.clientDataJSON, 8192), authenticatorData: s(a.authenticatorData, 8192), signature: s(a.signature, 2048) };
}
export const assertieOpties = (uitdaging: string, b: Awaited<ReturnType<typeof leesSleutels>>) => ({
  challenge: uitdaging, rpId: b.rpId, timeout: 120000, userVerification: 'required',
  allowCredentials: b.sleutels.map((s) => ({ type: 'public-key', id: s.credentialId })),
});

// ------------------------------------------------------------------------------------------------ goedkeuren / afwijzen (eigenaar)
type Eigenaar = { id: string; email?: string };
export async function goedkeurUitdaging(eigenaar: Eigenaar, voorstelId: unknown, risicoBevestigd?: unknown) {
  if (!(await schakelaarAan())) fout('PASSKEY_GOEDKEURING_UIT', 409);
  const b = await leesSleutels();
  if (!b.sleutels.length) fout('GEEN_PASSKEY', 409);
  if (!UUID.test(String(voorstelId || ''))) fout('NIET_GEVONDEN', 404);
  const { rows } = await sys().query('SELECT * FROM app.uitrol_voorstellen WHERE id = $1', [String(voorstelId)]);
  const v = rows[0];
  if (!v) fout('NIET_GEVONDEN', 404);
  if (v.status !== 'wacht-op-goedkeuring') fout('STATUS_ONGELDIG', 409);
  // SEC-PAKKET-001: rode vlaggen vragen een aparte bevestiging, al vóór de passkey-vraag (червоні прапорці — окреме підтвердження).
  if (vraagtRisicoBevestiging(v.voorcontrole) && risicoBevestigd !== true) fout('RISICO_NIET_BEVESTIGD', 409);
  const tgBlok = await import('./uitrol-telegram').then((m) => m.controleerTelegramBlokkade(eigenaar.id));
  if (tgBlok.geblokkeerd) fout('TELEGRAM_ARCHIEF_VEREIST', 409);
  const u = await uitdagingMaken(eigenaar.id, 'goedkeuren', String(v.id), { voorstelId: String(v.id), versie: String(v.versie), sha256: String(v.sha256) });
  return { uitdagingId: u.id, verloopt: u.verloopt, publicKey: assertieOpties(u.uitdaging, b), voorstel: { id: String(v.id), versie: String(v.versie), sha256: String(v.sha256) } };
}

// UITROL-002 (eigenaar 16.11.2026, «захист від дурака»): twee beheerders op twee apparaten mogen elkaars installatie niet in de weg
// zitten. Root voert sowieso maar één uitrol tegelijk uit (vergrendeling in mijn-ruimte-uitrol.sh), maar een tweede goedkeuring zou
// in de inbox wachten en METEEN na de eerste starten — zonder dat iemand de uitkomst van de eerste zag. Daarom weigert de site een
// goedkeuring zolang er een run bezig is of een goedgekeurd pakket op root wacht (UITROL_BEZIG, met wie/wat/wanneer). Uploaden en
// controleren mag wél: dat raakt de lopende installatie niet.
export type LopendeInstallatie = { soort: 'run' | 'goedgekeurd'; id: string; versie: string; wie: string; adres: string; sinds: string };
export async function lopendeInstallatie(): Promise<LopendeInstallatie | null> {
  const run = (await sys().query(`SELECT id, versie, wie, adres, gestart_op FROM app.uitrol_runs WHERE staat = 'bezig' AND methode <> 'ssh' AND bijgewerkt_op > now() - interval '3 hours' ORDER BY gestart_op DESC LIMIT 1`)).rows[0];
  if (run) return { soort: 'run', id: String(run.id), versie: String(run.versie || ''), wie: String(run.wie || ''), adres: String(run.adres || ''), sinds: new Date(run.gestart_op).toISOString() };
  const g = (await sys().query(`SELECT id, versie, beslist_door, beslist_op FROM app.uitrol_voorstellen WHERE status = 'goedgekeurd' ORDER BY beslist_op DESC LIMIT 1`)).rows[0];
  if (g) return { soort: 'goedgekeurd', id: String(g.id), versie: String(g.versie || ''), wie: String(g.beslist_door || ''), adres: '', sinds: new Date(g.beslist_op).toISOString() };
  return null;
}

export async function markUitrolSiteNotificationsRead(userId: string, email?: string): Promise<number> {
  const uid = String(userId || '').trim();
  const rawEmail = String(email || '').trim();
  const emailLower = rawEmail.toLowerCase();
  if (!uid && !emailLower) return 0;
  try {
    return await alsSysteem(async () => {
      const MAX_SCAN = 2000;
      const PAGE_SIZE = 200;
      const CHUNK_SIZE = 500;
      const candidates = new Map<string, Record<string, unknown>>();

      const verzamelMetFilter = async (filter: Record<string, unknown>) => {
        let nextToken: string | undefined;
        let scanned = 0;
        do {
          const res = await db.list<Record<string, unknown>>('site_notifications', {
            filter,
            limit: PAGE_SIZE,
            nieuwsteEerst: true,
            ...(nextToken ? { nextToken } : {}),
          });
          for (const item of res.items) {
            const id = String(item.id ?? '').trim();
            if (id && !candidates.has(id)) candidates.set(id, item);
          }
          scanned += res.items.length;
          nextToken = res.nextToken;
        } while (nextToken && scanned < MAX_SCAN);
      };

      if (uid) {
        await verzamelMetFilter({ recipientUserId: uid, read: false });
      }
      if (emailLower) {
        await verzamelMetFilter({ recipientEmail: emailLower, read: false });
        if (rawEmail && rawEmail !== emailLower) {
          await verzamelMetFilter({ recipientEmail: rawEmail, read: false });
        }
      }

      const now = Date.now();
      const updates: Array<{ id: string; record: Record<string, unknown> }> = [];
      for (const [id, item] of candidates.entries()) {
        const recUid = String(item.recipientUserId ?? '').trim();
        const recEmail = String(item.recipientEmail ?? '').trim().toLowerCase();
        const ontvangerMatch = (uid && recUid === uid) || (emailLower && recEmail === emailLower);
        if (!ontvangerMatch) continue;
        const kind = String(item.kind ?? '').trim();
        const link = String(item.link ?? '').trim();
        const isUitrol =
          kind === 'uitrol'
          || kind === 'uitrol.mislukt'
          || link.includes('admin.tarasevych.com/updates')
          || link.startsWith('/updates');
        if (!isUitrol) continue;
        const { id: _id, ...rest } = item;
        updates.push({ id, record: { ...rest, read: true, readAt: now } });
      }

      let gemarkeerd = 0;
      const markedSiteKeys: string[] = [];
      for (let i = 0; i < updates.length; i += CHUNK_SIZE) {
        const batch = updates.slice(i, i + CHUNK_SIZE);
        const results = await db.update('site_notifications', batch);
        batch.forEach((b, idx) => {
          if (results[idx]) {
            gemarkeerd += 1;
            markedSiteKeys.push(`site_notif:${b.id}`);
          }
        });
      }
      if (uid && (poolUrl('app') || poolUrl('systeem'))) {
        try {
          const ecoRes = await alsGebruiker(uid, (q) =>
            q(
              `UPDATE app.melding_ecosysteem_gebeurtenissen
                  SET status = CASE WHEN status = 'nieuw' THEN 'gelezen' ELSE status END,
                      gelezen_op = COALESCE(gelezen_op, now()),
                      afgeleverd_op = COALESCE(afgeleverd_op, now()),
                      bijgewerkt_op = now()
                WHERE user_id = $1
                  AND (status = 'nieuw' OR gelezen_op IS NULL)
                  AND (
                    externe_sleutel = ANY($2::text[])
                    OR bron LIKE 'uitrol%'
                    OR bron = 'updates'
                    OR COALESCE(meta->>'soort', '') LIKE 'uitrol%'
                    OR externe_sleutel LIKE 'uitrol%'
                    OR (bron = 'systeem' AND (subdomein = 'admin' OR meta::text LIKE '%/updates%' OR context_label ILIKE '%uitrol%' OR context_label ILIKE '%оновлен%'))
                  )`,
              [uid, markedSiteKeys],
            ),
          );
          gemarkeerd += ecoRes.rowCount ?? 0;
        } catch {
          /* ізольоване тестове середовище без PostgreSQL працює лише через db.update */
        }
      }
      return gemarkeerd;
    });
  } catch (err) {
    console.error('[uitrol-goedkeuring] markUitrolSiteNotificationsRead mislukt:', (err as Error).message);
    return 0;
  }
}

export async function goedkeuren(eigenaar: Eigenaar, input: { id?: unknown; uitdagingId?: unknown; assertie?: unknown; risicoBevestigd?: unknown }) {
  const assertie = assertieUit(input.assertie);
  const u = await uitdagingVerbruiken(eigenaar.id, input.uitdagingId, 'goedkeuren');
  if (u.onderwerp !== String(input.id || '')) fout('UITDAGING_ONGELDIG', 403);
  if (!(await schakelaarAan())) fout('PASSKEY_GOEDKEURING_UIT', 409);
  const { rows } = await sys().query('SELECT * FROM app.uitrol_voorstellen WHERE id = $1', [u.onderwerp]);
  const v = rows[0];
  if (!v || v.status !== 'wacht-op-goedkeuring') fout('STATUS_ONGELDIG', 409);
  const risicoVraag = vraagtRisicoBevestiging(v.voorcontrole);
  if (risicoVraag && input.risicoBevestigd !== true) fout('RISICO_NIET_BEVESTIGD', 409);
  if (await lopendeInstallatie()) fout('UITROL_BEZIG', 409);
  const wachtrijInst = await import('./uitrol-wachtrij-beheer').then((m) => m.leesWachtrijInstellingen()).catch(() => null);
  if (wachtrijInst?.items) {
    const itemInst =
      wachtrijInst.items[`voorstel:${String(v.id)}`] ||
      wachtrijInst.items[String(v.id)] ||
      wachtrijInst.items[String(v.versie || '')];
    if (itemInst?.geblokkeerd) fout('WACHTRIJ_GEBLOKKEERD', 409);
  }
  const tgBlok = await import('./uitrol-telegram').then((m) => m.controleerTelegramBlokkade(eigenaar.id));
  if (tgBlok.geblokkeerd) fout('TELEGRAM_ARCHIEF_VEREIST', 409);
  // Opnieuw uitrekenen uit de HUIDIGE gegevens: een gewijzigd voorstel (andere sha/versie) past niet meer bij de challenge.
  const verwacht = kern.uitdagingVoor('goedkeuren', { voorstelId: String(v.id), versie: String(v.versie), sha256: String(v.sha256), nonce: u.nonce, verloopt: u.verloopt });
  const b = await leesSleutels();
  const r = kern.verifieerAssertie({ assertie, verwachteUitdaging: verwacht, rpId: b.rpId, origins: b.origins, sleutels: b.sleutels });
  if (!r.ok) {
    await auditeer(eigenaar.id, eigenaar.id, 'uitrol_voorstel_goedkeuring_geweigerd', 'denied', { voorstel: String(v.id), versie: String(v.versie), code: r.code });
    fout(`PASSKEY_${r.code}`, 403);
  }
  if (!(await controleerEnWerkPasskeyTellerBij(eigenaar.id, r.vingerafdruk, r.signCount))) {
    await auditeer(eigenaar.id, eigenaar.id, 'uitrol_voorstel_goedkeuring_geweigerd', 'denied', { voorstel: String(v.id), versie: String(v.versie), code: 'TELLER_TERUG' });
    fout('PASSKEY_TELLER_TERUG', 403);
  }
  // Het pakket nog eens tegen de vastgelegde sha256 houden (root doet dat straks op zijn eigen kopie).
  if ((await sha256Bestand(pakketPad(String(v.id))).catch(() => '')) !== String(v.sha256)) fout('PAKKET_GEWIJZIGD', 409);
  const inbox = goedkeurInbox();
  // UITROL-005 (А8): прибрати старий stop.json перед записом нового схвалення, щоб він не зірвав щойно схвалений запуск.
  await rm(path.join(inbox, 'stop.json'), { force: true }).catch(() => undefined);
  const naam = `mijn-ruimte-${v.versie}.tar.gz`;
  const tmp = path.join(inbox, `.${naam}.${randomBytes(4).toString('hex')}.deel`);
  await copyFile(pakketPad(String(v.id)), tmp);
  await writeFile(path.join(inbox, `${naam}.goedkeuring.json`), JSON.stringify({
    doel: 'goedkeuren', voorstelId: String(v.id), versie: String(v.versie), sha256: String(v.sha256), nonce: u.nonce, verloopt: u.verloopt, assertie,
    ...(risicoVraag && input.risicoBevestigd === true ? { risicoBevestigd: true } : {}),
  }) + '\n', { mode: 0o640 });
  await rename(tmp, path.join(inbox, naam));
  await writeFile(path.join(inbox, 'aanvraag'), `${new Date().toISOString()} ${v.versie}\n`, { mode: 0o640 });
  const omvatRows = await sys().query(
    `SELECT versie FROM app.uitrol_voorstellen WHERE status = 'wacht-op-goedkeuring' AND id <> $1 AND versie < $2 ORDER BY versie ASC`,
    [String(v.id), String(v.versie)],
  ).catch(() => ({ rows: [] as Array<{ versie: string }> }));
  const omvatVersies = omvatRows.rows.map((x) => String(x.versie));
  const basisMeta = v.pakket_meta && typeof v.pakket_meta === 'object' ? (v.pakket_meta as Record<string, unknown>) : {};
  const vcTijdRaw = (v.voorcontrole && typeof v.voorcontrole === 'object' ? (v.voorcontrole as Record<string, unknown>).tijd : undefined) ?? '';
  const klaarTijdMs = Date.parse(String(vcTijdRaw || v.bijgewerkt_op || v.aangemaakt_op || ''));
  const goedkeurDuren: KetenDurenMs = normaliseerKetenDurenMs({
    ...normaliseerKetenDurenMs(basisMeta.ketenDurenMs),
    ...(Number.isFinite(klaarTijdMs) && Date.now() >= klaarTijdMs ? { approval: Date.now() - klaarTijdMs } : {}),
  });
  await sys().query(
    `UPDATE app.uitrol_voorstellen
        SET status = 'goedgekeurd',
            beslist_op = now(),
            beslist_door = $2,
            pakket_meta = jsonb_set(COALESCE(pakket_meta, '{}'::jsonb), '{ketenDurenMs}', $3::jsonb, true),
            bijgewerkt_op = now()
      WHERE id = $1`,
    [String(v.id), eigenaar.email || eigenaar.id, JSON.stringify(goedkeurDuren)],
  );
  await wachtMeldingSluiten(v.versie);
  for (const ov of omvatVersies) await wachtMeldingSluiten(ov);
  await auditeer(eigenaar.id, eigenaar.id, 'uitrol_voorstel_goedgekeurd', 'success', { voorstel: String(v.id), versie: String(v.versie), sha256: String(v.sha256), passkey: r.vingerafdruk.slice(0, 16), voorbereider: String(v.voorbereider_label), ...(omvatVersies.length ? { omvatVersies } : {}), ...(risicoVraag ? { rodeVlaggenBevestigd: (v.voorcontrole?.controles?.find((c: { id: string }) => c.id === 'risico')?.details?.length ?? 0) } : {}) });
  await passkeyGebruikVoorVingerafdruk(eigenaar.id, r.vingerafdruk, 'uitrol-goedkeuren', 'admin');
  await import('./uitrol-stroom').then((m) => m.stroomVastleggenVanVoorstel(String(v.id), 'goedgekeurd', eigenaar.id)).catch(() => undefined);
  await uitrolGoedkeuringBelMelden({
    eigenaarId: eigenaar.id,
    externeSleutel: `uitrol:voorstel:${String(v.id)}:goedgekeurd`,
    bron: 'uitrol.voorstel.goedgekeurd',
    soort: 'uitrol.goedgekeurd',
    ernst: 'info',
    titel: `Схвалено оновлення ${String(v.versie)} / Update ${String(v.versie)} goedgekeurd`,
    bericht: `Підтвердив passkey: ${eigenaar.email || eigenaar.id}. Пакет передано на встановлення.`,
    uitrolSleutel: `voorstel:${String(v.id)}`,
    meta: { voorstelId: String(v.id), versie: String(v.versie), omvatVersies },
  });
  void import('./uitrol-telegram').then((m) => m.stuurTelegramUitrolGebeurtenis({
    soort: 'goedgekeurd',
    eigenaarId: eigenaar.id,
    versie: String(v.versie),
    door: eigenaar.email || eigenaar.id,
    voorbereider: String(v.voorbereider_label || ''),
    commit: String(v.bron_commit || ''),
    omvatVersies,
  })).catch(() => undefined);
  await markUitrolSiteNotificationsRead(eigenaar.id, eigenaar.email);
  return { id: String(v.id), versie: String(v.versie), status: 'goedgekeurd', ...(omvatVersies.length ? { omvatVersies } : {}) };
}

/**
 * SEC-PAKKET-001 (власник, 16.11.2026): «той, хто відхиляє, має написати причину, яка зберігається з історією й публікується
 * автоматично, включаючи дані облікового запису того, хто відхилив; коментар має бути, навіть якщо одним словом».
 * Тому: причина обов'язкова (≥ 2 знаки, не лише пробіли й розділові знаки), ≤ 500. Разом із нею в записі пропозиції (uitkomst)
 * зберігаються ім'я, e-mail та id облікового запису й час. Публікується автоматично: історія оновлень, журнал аудиту, потік розгортання
 * і центр сповіщень — того, хто відхилив, і автора пакета (облікового запису, що його завантажив), якщо це інша людина.
 * Afwijzen vraagt altijd een reden (ook één woord); reden + account worden bewaard en automatisch gemeld (geschiedenis, audit, stroom, meldingen).
 */
export const AFWIJS_REDEN_MIN = 2;
export const AFWIJS_REDEN_MAX = 500;
export function afwijsReden(v: unknown): string {
  const r = (typeof v === 'string' ? v : '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  if ([...r.replace(/[^\p{L}\p{N}]/gu, '')].length < AFWIJS_REDEN_MIN) fout('AFWIJS_REDEN_VEREIST', 400);
  if ([...r].length > AFWIJS_REDEN_MAX) fout('AFWIJS_REDEN_TE_LANG', 400);
  return r;
}
export async function afwijzen(eigenaar: Eigenaar, id: unknown, redenRuw: unknown) {
  if (!UUID.test(String(id || ''))) fout('NIET_GEVONDEN', 404);
  const reden = afwijsReden(redenRuw);
  const kaart = (await eigenaren([eigenaar.id])).get(eigenaar.id);
  const door = { id: eigenaar.id, email: tekst(kaart?.email || eigenaar.email || '', 120), naam: tekst(kaart?.naam || '', 120) };
  const wieTekst = [door.naam, door.email].filter(Boolean).join(', ') || door.id;
  const tijd = new Date().toISOString();
  const uitkomst = { reden, door, tijd, uk: `Відхилено: ${reden} (відхилив ${wieTekst})`, nl: `Afgewezen: ${reden} (afgewezen door ${wieTekst})` };
  const { rows } = await sys().query(`UPDATE app.uitrol_voorstellen SET status = 'afgewezen', beslist_op = now(), beslist_door = $2, uitkomst_code = 'AFGEWEZEN', uitkomst = $3::jsonb, bijgewerkt_op = now()
    WHERE id = $1 AND status IN ('uploaden', 'wacht-op-goedkeuring') RETURNING *`, [String(id), door.email || door.id, JSON.stringify(uitkomst)]);
  if (!rows[0]) fout('STATUS_ONGELDIG', 409);
  const v = rows[0]; const versie = tekst(v.versie, 40);
  await rm(pakketPad(String(id)), { force: true }); await rm(`${pakketPad(String(id))}.deel`, { force: true });
  await auditeer(eigenaar.id, eigenaar.id, 'uitrol_voorstel_afgewezen', 'success', { voorstel: String(id), versie, reden, door, voorbereider: tekst(v.voorbereider_label, 120) });
  await wachtMeldingSluiten(v.versie);
  // Автоматична публікація: центр сповіщень того, хто відхилив, і автора пакета. Automatisch melden aan beslisser en maker.
  const titel = `Оновлення ${versie} відхилено / Update ${versie} afgewezen`;
  const voorstelSleutel = `voorstel:${String(id)}`;
  const afwijsLink = `https://admin.tarasevych.com/updates?uitrol=${encodeURIComponent(voorstelSleutel)}`;
  const tekstMelding = `Причина: «${reden}». Відхилив: ${wieTekst}. Автор: «${tekst(v.voorbereider_label, 80)}». / Reden: «${reden}». Afgewezen door: ${wieTekst}. Maker: «${tekst(v.voorbereider_label, 80)}».`;
  const ontvangers = [...new Set([eigenaar.id, String(v.account_id ?? '')].map((x) => x.trim()).filter((x) => x && x !== 'null'))];
  for (const ontvanger of ontvangers) {
    await meld(ontvanger, 'uitrol', titel, tekstMelding, afwijsLink).catch((err) => console.error('[uitrol-goedkeuring] melding afwijzing:', (err as Error).message));
    await uitrolGoedkeuringBelMelden({
      eigenaarId: ontvanger,
      externeSleutel: `uitrol:voorstel:${String(id)}:afgewezen:${ontvanger}`,
      bron: 'uitrol.voorstel.afgewezen',
      soort: 'uitrol.afgewezen',
      ernst: 'waarschuwing',
      titel,
      bericht: `Причина: «${reden}». Відхилив: ${wieTekst}.`,
      uitrolSleutel: voorstelSleutel,
      meta: { voorstelId: String(id), versie, reden, door: wieTekst },
    });
  }
  await import('./uitrol-stroom').then((m) => m.stroomVastleggenVanVoorstel(String(id), 'afgewezen', eigenaar.id)).catch(() => undefined);
  // Автоматично й на GitHub (власник 16.11.2026: «GitHub також джерело»): коментар до коміту пакета. Результат — у записі пропозиції.
  const github = await afwijzingOpGithub(eigenaar.id, { versie, commit: String(v.bron_commit || ''), reden, naam: door.naam, email: door.email, tijd }, ONTWIKKELARCHIEF_REPO)
    .catch(() => ({ stand: 'fout' as const, code: 'GITHUB_ONBEKEND' }));
  await sys().query(`UPDATE app.uitrol_voorstellen SET uitkomst = uitkomst || jsonb_build_object('github', $2::jsonb) WHERE id = $1`, [String(id), JSON.stringify(github)]).catch(() => undefined);
  await auditeer(eigenaar.id, eigenaar.id, 'uitrol_afwijzing_github', github.stand === 'ok' ? 'success' : 'failure', { voorstel: String(id), versie, ...github });
  void import('./uitrol-telegram').then((m) => m.stuurTelegramUitrolGebeurtenis({
    soort: 'afgewezen',
    eigenaarId: eigenaar.id,
    versie,
    door: wieTekst,
    voorbereider: tekst(v.voorbereider_label, 80),
    commit: String(v.bron_commit || ''),
    reden,
  })).catch(() => undefined);
  await markUitrolSiteNotificationsRead(eigenaar.id, eigenaar.email);
  return { id: String(id), status: 'afgewezen', reden, door, github };
}

// ------------------------------------------------------------------------------------------------ stoppen (UITROL-001)
/**
 * «Зупинити встановлення»: de eigenaar (step-up + reden) vraagt root een goedgekeurde installatie te stoppen.
 *   • Ligt het pakket nog in de inbox en is er geen run bezig: pakket + goedkeuring uit de inbox, voorstel «afgebroken GESTOPT»
 *     (root krijgt dan niets meer te zien). Voor de zekerheid ligt er óók een stop.json: pakte root het pakket net op, dan stopt hij zelf.
 *   • Loopt de run al: alleen $INBOX/stop.json {doel:"stoppen", versie, run, voorstelId, tijd, door, reden}. Root honoreert dat tot vóór
 *     het overschakelen (< 90 %) → uitkomst «mislukt GESTOPT»; daarna logt root STOP_TE_LAAT en beslissen gezondheidscontrole en
 *     automatische terugdraai. Een stopverzoek kan nooit iets installeren of omzetten: het ergste is een afgebroken installatie.
 * Зупинка: до перемикання — root перериває встановлення; після — запит лише фіксується, вирішують перевірка здоров’я та відкат.
 */
export async function stoppen(eigenaar: Eigenaar, input: { id?: unknown; versie?: unknown; reden?: unknown }) {
  const reden = redenVan(input.reden);
  const id = String(input.id || ''); const versieIn = String(input.versie || '');
  const { rows } = UUID.test(id)
    ? await sys().query(`SELECT * FROM app.uitrol_voorstellen WHERE id = $1 AND status = 'goedgekeurd'`, [id])
    : VERSIE.test(versieIn) ? await sys().query(`SELECT * FROM app.uitrol_voorstellen WHERE versie = $1 AND status = 'goedgekeurd' ORDER BY beslist_op DESC LIMIT 1`, [versieIn]) : { rows: [] as Array<Record<string, unknown>> };
  const v = rows[0];
  if (!v) fout('STATUS_ONGELDIG', 409);
  const versie = String(v.versie);
  const run = (await sys().query(`SELECT id, staat, pct FROM app.uitrol_runs WHERE methode = 'passkey' AND versie = $1 ORDER BY gestart_op DESC LIMIT 1`, [versie])).rows[0] as { id: string; staat: string; pct: number } | undefined;
  const bezig = !!run && run.staat === 'bezig';
  const pct = bezig ? Number(run!.pct) || 0 : 0;
  const inbox = goedkeurInbox();
  const naam = `mijn-ruimte-${versie}.tar.gz`;
  const door = eigenaar.email || eigenaar.id;
  const verzoek = { doel: 'stoppen', versie, run: bezig ? run!.id : '', voorstelId: String(v.id), tijd: new Date().toISOString(), door: tekst(door, 120), reden: tekst(reden, 300) };
  const tmp = path.join(inbox, `.stop.${randomBytes(4).toString('hex')}.tmp`);
  await writeFile(tmp, JSON.stringify(verzoek) + '\n', { mode: 0o640 });
  await rename(tmp, path.join(inbox, 'stop.json'));
  let modus: 'inbox' | 'lopend' | 'te-laat' = bezig ? (pct >= 90 ? 'te-laat' : 'lopend') : 'inbox';
  if (!bezig) {
    // Nog niet opgepakt: pakket weg uit de inbox (root ziet dan niets meer) en het voorstel meteen afsluiten.
    let lagErNog = false;
    try { await unlink(path.join(inbox, naam)); lagErNog = true; } catch { /* al weg: root heeft het (net) opgepakt */ }
    await rm(path.join(inbox, `${naam}.goedkeuring.json`), { force: true });
    await rm(pakketPad(String(v.id)), { force: true });
    if (!lagErNog && !run) modus = 'lopend'; // root kopieerde het al maar schreef nog geen stap: stop.json vangt het op
    const uk = `Встановлення ${versie} зупинено власником (${door}) ще до початку: ${reden}. Нічого не змінено.`;
    const nl = `Installatie van ${versie} door de eigenaar (${door}) gestopt vóór het begin: ${reden}. Er is niets gewijzigd.`;
    if (lagErNog) await sys().query(`UPDATE app.uitrol_voorstellen SET status = 'afgebroken', uitkomst_code = 'GESTOPT', uitkomst = $2::jsonb, bijgewerkt_op = now() WHERE id = $1 AND status = 'goedgekeurd'`,
      [String(v.id), JSON.stringify({ uk: tekst(uk, 300), nl: tekst(nl, 300), reden: tekst(reden, 500), door: tekst(door, 120), tijd: verzoek.tijd })]);
  }
  await wachtMeldingSluiten(versie);
  await auditeer(eigenaar.id, eigenaar.id, 'uitrol_stop_aangevraagd', 'success', { voorstel: String(v.id), versie, modus, pct, reden: tekst(reden, 200), run: run?.id || '' });
  await uitrolGoedkeuringBelMelden({
    eigenaarId: eigenaar.id,
    externeSleutel: `uitrol:${run ? `run:${run.id}` : `voorstel:${String(v.id)}`}:gestopt`,
    bron: 'uitrol.voorstel.gestopt',
    soort: 'uitrol.afgebroken',
    ernst: 'waarschuwing',
    titel: `Зупинено встановлення ${versie} / Installatie ${versie} gestopt`,
    bericht: `Режим: ${modus}. Причина: ${tekst(reden, 260)}.`,
    uitrolSleutel: run ? `run:${run.id}` : `voorstel:${String(v.id)}`,
    meta: { voorstelId: String(v.id), runId: run?.id || '', versie, modus, pct },
  });
  void import('./uitrol-telegram').then((m) => m.stuurTelegramUitrolGebeurtenis({
    soort: 'gestopt',
    eigenaarId: eigenaar.id,
    versie,
    door: tekst(door, 120),
    code: modus,
    reden: tekst(reden, 300),
  })).catch(() => undefined);
  return { id: String(v.id), versie, modus, pct, run: run?.id || '' };
}
/** stop.json dat niemand meer leest (root negeert na 1 u sowieso; de versie wacht niet meer) opruimen, zodat het nooit blijft slingeren. */
async function stopVerzoekOpruimen() {
  const f = path.join(goedkeurInbox(), 'stop.json');
  try {
    const st = await stat(f);
    if (Date.now() - st.mtimeMs < 10 * 60_000) return;
    const d = JSON.parse(await readFile(f, 'utf8')) as { versie?: string };
    const { rows } = await sys().query(`SELECT 1 FROM app.uitrol_voorstellen WHERE versie = $1 AND status = 'goedgekeurd'`, [String(d.versie || '')]);
    if (!rows.length) await unlink(f);
  } catch { /* geen stop.json of niet van ons */ }
}

// ------------------------------------------------------------------------------------------------ passkeys van de eigenaar
type Aanmelding = { bestand: string; vingerafdruk: string; credentialId: string; alg: number; jwk: kern.Jwk; label: string; aangemaakt: string };
const AANMELDING = /^sleutel-aanmelding-[0-9a-f]{64}\.json$/;
export async function wachtendeAanmeldingen(): Promise<Aanmelding[]> {
  let namen: string[] = [];
  try { namen = (await readdir(goedkeurInbox())).filter((n) => AANMELDING.test(n)).sort(); } catch { return []; }
  const uit: Aanmelding[] = [];
  for (const naam of namen) {
    try {
      const d = JSON.parse(await readFile(path.join(goedkeurInbox(), naam), 'utf8'));
      uit.push({ bestand: naam, vingerafdruk: kern.vingerafdruk({ alg: d.alg, jwk: d.jwk }), credentialId: String(d.credentialId), alg: d.alg, jwk: d.jwk, label: tekst(d.label, 60), aangemaakt: tekst(d.aangemaakt, 40) });
    } catch { /* ongeldig */ }
  }
  return uit;
}

/**
 * Aanmelding van een (al door de app geverifieerde) passkey van de eigenaar voor root: `sleutel-aanmelding-<vingerafdruk>.json`
 * in de goedkeur-inbox. Root rekent de vingerafdruk zelf uit en voegt hem alleen toe via SSH (eerste) of met een assertie van een
 * sleutel die al in het root-bestand staat. Hoogstens UITROL_LIMIETEN.wachtendeAanmeldingen tegelijk (oudste valt weg).
 */
export async function aanmeldingSchrijven(eigenaar: Eigenaar, sleutel: { credentialId: string; alg: number; jwk: kern.Jwk; label: string; aaguid?: string }) {
  const fp = kern.vingerafdruk({ alg: sleutel.alg, jwk: sleutel.jwk });
  const b = await leesSleutels();
  if (b.sleutels.some((s) => s.vingerafdruk === fp || s.credentialId === sleutel.credentialId)) fout('PASSKEY_BESTAAT_AL', 409);
  const inbox = goedkeurInbox();
  const oud = (await wachtendeAanmeldingen()).filter((w) => w.vingerafdruk !== fp);
  for (const w of oud.slice(0, Math.max(0, oud.length - (UITROL_LIMIETEN.wachtendeAanmeldingen - 1)))) await rm(path.join(inbox, w.bestand), { force: true });
  const label = tekst(sleutel.label, 60).trim() || 'passkey';
  await writeFile(path.join(inbox, `sleutel-aanmelding-${fp}.json`), JSON.stringify({
    credentialId: sleutel.credentialId, alg: sleutel.alg, jwk: sleutel.jwk, label, aangemaakt: new Date().toISOString(), aaguid: sleutel.aaguid || '', vingerafdruk: fp,
  }) + '\n', { mode: 0o640 });
  await auditeer(eigenaar.id, eigenaar.id, 'uitrol_passkey_aangemeld', 'success', { vingerafdruk: fp, label, eerste: b.sleutels.length === 0 });
  return { vingerafdruk: fp, kort: kern.vingerafdrukKort(fp), label, eerste: b.sleutels.length === 0, sshOpdracht: sshOpdracht(fp) };
}
export const sshOpdracht = (fp: string) => `sudo mijn-ruimte-passkey toevoegen ${fp.slice(0, 32)}`;

export async function aanmeldingIntrekken(eigenaar: Eigenaar, fp: unknown) {
  const v = String(fp || '');
  if (!SHA.test(v)) fout('NIET_GEVONDEN', 404);
  await rm(path.join(goedkeurInbox(), `sleutel-aanmelding-${v}.json`), { force: true });
  await auditeer(eigenaar.id, eigenaar.id, 'uitrol_passkey_aanmelding_ingetrokken', 'success', { vingerafdruk: v });
  return { ok: true };
}

export async function sleutelUitdaging(eigenaar: Eigenaar, doel: 'sleutel-toevoegen' | 'sleutel-verwijderen', fp: unknown) {
  const v = String(fp || '');
  if (!SHA.test(v)) fout('NIET_GEVONDEN', 404);
  const b = await leesSleutels();
  if (!b.sleutels.length) fout(doel === 'sleutel-toevoegen' ? 'EERSTE_VIA_SSH' : 'GEEN_PASSKEY', 409);
  if (doel === 'sleutel-toevoegen' && !(await wachtendeAanmeldingen()).some((w) => w.vingerafdruk === v)) fout('NIET_GEVONDEN', 404);
  if (doel === 'sleutel-verwijderen' && !b.sleutels.some((s) => s.vingerafdruk === v)) fout('NIET_GEVONDEN', 404);
  const u = await uitdagingMaken(eigenaar.id, doel, v, { vingerafdruk: v });
  return { uitdagingId: u.id, verloopt: u.verloopt, publicKey: assertieOpties(u.uitdaging, b) };
}

export async function sleutelVerzoek(eigenaar: Eigenaar, doel: 'sleutel-toevoegen' | 'sleutel-verwijderen', input: { uitdagingId?: unknown; assertie?: unknown }) {
  const assertie = assertieUit(input.assertie);
  const u = await uitdagingVerbruiken(eigenaar.id, input.uitdagingId, doel);
  // Via de app ingetrokken: root neemt die sleutel alleen nog via SSH terug (OPNIEUW_VIA_SSH); niet doen alsof het zo kan.
  if (doel === 'sleutel-toevoegen' && (await viaAppIngetrokken(eigenaar.id)).has(u.onderwerp)) fout('OPNIEUW_VIA_SSH', 409);
  const b = await leesSleutels();
  const verwacht = kern.uitdagingVoor(doel, { vingerafdruk: u.onderwerp, nonce: u.nonce, verloopt: u.verloopt });
  const r = kern.verifieerAssertie({ assertie, verwachteUitdaging: verwacht, rpId: b.rpId, origins: b.origins, sleutels: b.sleutels });
  if (!r.ok) { await auditeer(eigenaar.id, eigenaar.id, `uitrol_passkey_${doel === 'sleutel-toevoegen' ? 'toevoegen' : 'verwijderen'}_geweigerd`, 'denied', { code: r.code }); fout(`PASSKEY_${r.code}`, 403); }
  if (!(await controleerEnWerkPasskeyTellerBij(eigenaar.id, r.vingerafdruk, r.signCount))) {
    await auditeer(eigenaar.id, eigenaar.id, doel === 'sleutel-toevoegen' ? 'uitrol_passkey_toevoegen_geweigerd' : 'uitrol_passkey_verwijderen_geweigerd', 'denied', { code: 'TELLER_TERUG' });
    fout('PASSKEY_TELLER_TERUG', 403);
  }
  const inbox = goedkeurInbox();
  const verzoek: Record<string, unknown> = { doel, nonce: u.nonce, verloopt: u.verloopt, assertie };
  if (doel === 'sleutel-toevoegen') {
    const w = (await wachtendeAanmeldingen()).find((x) => x.vingerafdruk === u.onderwerp);
    if (!w) fout('NIET_GEVONDEN', 404);
    verzoek.nieuw = { credentialId: w!.credentialId, alg: w!.alg, jwk: w!.jwk, label: w!.label };
  } else verzoek.vingerafdruk = u.onderwerp;
  await writeFile(path.join(inbox, `${doel}-${u.onderwerp.slice(0, 32)}.json`), JSON.stringify(verzoek) + '\n', { mode: 0o640 });
  if (doel === 'sleutel-toevoegen') await unlink(path.join(inbox, `sleutel-aanmelding-${u.onderwerp}.json`)).catch(() => undefined);
  await writeFile(path.join(inbox, 'sleutel-aanvraag'), `${new Date().toISOString()} ${doel}\n`, { mode: 0o640 });
  await auditeer(eigenaar.id, eigenaar.id, doel === 'sleutel-toevoegen' ? 'uitrol_passkey_toevoegen_gevraagd' : 'uitrol_passkey_verwijderen_gevraagd', 'success', { vingerafdruk: u.onderwerp, bevestigdMet: r.vingerafdruk.slice(0, 16) });
  await passkeyGebruikVoorVingerafdruk(eigenaar.id, r.vingerafdruk, doel === 'sleutel-toevoegen' ? 'goedkeur-recht-bevestigen' : 'goedkeur-recht-intrekken');
  return { ok: true, vingerafdruk: u.onderwerp };
}

/**
 * Перевіряє лічильник підписів WebAuthn (signCount) через kern.tellerOk і оновлює збережене значення в app.passkeys.
 * Повертає false при відкаті лічильника (ознака клонованого автентифікатора) та при помилці БД (fail-closed).
 */
export async function controleerEnWerkPasskeyTellerBij(userId: string, fp: string, signCount: number): Promise<boolean> {
  try {
    const { rows } = await sys().query(
      'SELECT id, sign_count FROM app.passkeys WHERE user_id = $1 AND vingerafdruk = $2 LIMIT 1',
      [userId, fp],
    );
    const rij = rows[0] as { id: string; sign_count: string | number } | undefined;
    if (!rij) return true;
    if (!kern.tellerOk(Number(rij.sign_count), signCount)) return false;
    await sys().query(
      'UPDATE app.passkeys SET sign_count = GREATEST(sign_count, $2), laatst_gebruikt_op = now() WHERE id = $1',
      [rij.id, Math.max(0, signCount)],
    );
    return true;
  } catch (err) {
    // Fail-closed: een databasefout mag een handtekening nooit doorlaten.
    console.error('[uitrol-goedkeuring] signCount controle mislukt:', (err as Error).message);
    return false;
  }
}

/** Gebruik van een root-sleutel ook bij de eigen passkey (zelfde vingerafdruk) in «Способи входу» tonen. */
async function passkeyGebruikVoorVingerafdruk(userId: string, fp: string, actie: string, dienst?: string) {
  try {
    const { rows } = await sys().query('UPDATE app.passkeys SET laatst_gebruikt_op = now() WHERE user_id = $1 AND vingerafdruk = $2 RETURNING id', [userId, fp]);
    if (rows[0]) await gebruikVastleggen(userId, 'passkey', String(rows[0].id), actie, dienst ? { dienst } : {});
  } catch (err) { console.error('[uitrol-goedkeuring] gebruik vastleggen:', (err as Error).message); }
}

/**
 * Recht «Може схвалювати оновлення» intrekken zonder root-assertie (§13.10): rechten afnemen is de veilige richting. De app legt
 * `sleutel-intrekken-<vingerafdruk>.json` in de inbox (met reden, wie en sessie) en tikt `sleutel-aanvraag` aan; root haalt de
 * sleutel uit /etc/mijn-ruimte/goedkeur-passkeys.json en onthoudt de vingerafdruk: OPNIEUW toevoegen kan daarna alleen via SSH.
 */
export async function sleutelIntrekkenAanvragen(eigenaar: Eigenaar, fp: string, meta: { reden: string; sessie: string; wijziging: string }) {
  if (!SHA.test(fp)) fout('NIET_GEVONDEN', 404);
  const inbox = goedkeurInbox();
  await writeFile(path.join(inbox, `sleutel-intrekken-${fp.slice(0, 32)}.json`), JSON.stringify({
    doel: 'sleutel-intrekken', vingerafdruk: fp, reden: tekst(meta.reden, 500), door: tekst(eigenaar.email || eigenaar.id, 200), sessie: tekst(meta.sessie, 80).slice(0, 8), wijziging: tekst(meta.wijziging, 40), tijd: new Date().toISOString(),
  }) + '\n', { mode: 0o640 });
  await writeFile(path.join(inbox, 'sleutel-aanvraag'), `${new Date().toISOString()} sleutel-intrekken\n`, { mode: 0o640 });
  await auditeer(eigenaar.id, eigenaar.id, 'uitrol_passkey_intrekken_gevraagd', 'success', { vingerafdruk: fp.slice(0, 16), wijziging: meta.wijziging });
}
/** Ligt er nog een intrekverzoek dat root niet verwerkt heeft? */
export async function intrekkenLopend(fp: string): Promise<boolean> {
  if (!SHA.test(fp)) return false;
  try { await stat(path.join(goedkeurInbox(), `sleutel-intrekken-${fp.slice(0, 32)}.json`)); return true; } catch { return false; }
}
/** Nog niet verwerkt intrekverzoek weghalen («Це був не я» vóór root). true = het lag er nog (recht blijft dus). */
export async function intrekkenAnnuleren(fp: string): Promise<boolean> {
  if (!(await intrekkenLopend(fp))) return false;
  try { await unlink(path.join(goedkeurInbox(), `sleutel-intrekken-${fp.slice(0, 32)}.json`)); return true; } catch { return false; }
}

// ------------------------------------------------------------------------------------------------ overzicht (eigenaar)
const ACTIEVE_VOORSTEL_STATUSSEN = new Set(['wacht-op-goedkeuring', 'goedgekeurd', 'uploaden']);

/**
 * UITROL-004: у відповіді POST /api/owner/uitrol/overzicht прибираємо 4,5+ МБ сирих git-diff (controles[risico].vlaggen)
 * та історичних списків verwijzingen із закритих/відхилених пропозицій (afgebroken, verlopen, afgewezen, старих geinstalleerd),
 * залишаючи повні дані для всіх активних/очікуючих пропозицій, чинної встановленої версії та відновлюваних архівів.
 * Сама база даних не змінюється — повні JSONB залишаються в app.uitrol_voorstellen.
 */
export function slankVoorstellenVoorOverzicht<
  T extends {
    id: string;
    versie: string;
    status: string;
    wijzigingen?: string;
    pakketAanwezig?: boolean;
    voorcontrole: Record<string, unknown> | null;
    pakketMeta: Record<string, unknown> | null;
  },
>(lijst: T[], actieveVersie = ''): T[] {
  let actieveGezetGezien = false;
  return lijst.map((v) => {
    const isActief = ACTIEVE_VOORSTEL_STATUSSEN.has(v.status);
    const isHuidigeGezet = Boolean(
      !actieveGezetGezien && actieveVersie && v.versie === actieveVersie && v.status === 'geinstalleerd',
    );
    if (isHuidigeGezet) actieveGezetGezien = true;
    const isHervatbaar = v.pakketAanwezig === true && v.status !== 'geinstalleerd';
    // Активні/очікуючі пропозиції зберігають повний voorcontrole (з vlaggen для RodeVlaggen) і повний manifest.
    if (isActief) return v;

    let voorcontrole = v.voorcontrole;
    if (v.status === 'geinstalleerd' && !isHuidigeGezet) {
      voorcontrole = null;
    } else if (voorcontrole && Array.isArray(voorcontrole.controles)) {
      let gewijzigd = false;
      const controles = (voorcontrole.controles as Array<Record<string, unknown>>).map((c) => {
        if (!c || typeof c !== 'object') return c;
        const heeftVlaggen = 'vlaggen' in c;
        const isOk = !isHervatbaar && c.niveau === 'ok';
        const isOkMetDetails = isOk && 'details' in c;
        const isOkLangeTekst =
          isOk &&
          ((typeof c.uk === 'string' && c.uk.length > 80) || (typeof c.nl === 'string' && c.nl.length > 80));
        const heeftLangeDetails =
          !isHervatbaar && c.niveau !== 'ok' && Array.isArray(c.details) && c.details.length > 5;
        if (!heeftVlaggen && !isOkMetDetails && !isOkLangeTekst && !heeftLangeDetails) return c;
        gewijzigd = true;
        const { vlaggen: _vlaggen, ...rest } = c;
        if (isOk) {
          const { details: _details, ...zonderDetails } = rest;
          return {
            ...zonderDetails,
            ...(typeof zonderDetails.uk === 'string' && zonderDetails.uk.length > 80
              ? { uk: `${zonderDetails.uk.slice(0, 80)}…` }
              : {}),
            ...(typeof zonderDetails.nl === 'string' && zonderDetails.nl.length > 80
              ? { nl: `${zonderDetails.nl.slice(0, 80)}…` }
              : {}),
          };
        }
        if (heeftLangeDetails && Array.isArray(rest.details)) {
          return { ...rest, details: rest.details.slice(0, 5).map((d) => String(d).slice(0, 160)) };
        }
        return rest;
      });
      if (gewijzigd) voorcontrole = { ...voorcontrole, controles };
    }

    let pakketMeta = v.pakketMeta;
    if (pakketMeta && typeof pakketMeta === 'object') {
      let metaGewijzigd = false;
      let nieuwMeta: Record<string, unknown> = pakketMeta;
      if (!isHervatbaar && typeof pakketMeta.samenvatting === 'string' && pakketMeta.samenvatting.length > 200) {
        nieuwMeta = { ...nieuwMeta, samenvatting: `${pakketMeta.samenvatting.slice(0, 200)}…` };
        metaGewijzigd = true;
      }
      if (typeof pakketMeta.manifest === 'object' && pakketMeta.manifest !== null) {
        const manifest = pakketMeta.manifest as Record<string, unknown>;
        const { bijdragen: _bijdragen, herkomst: _herkomst, verwijzingen, beschrijving, ...basisManifest } = manifest;
        const behoudBeschrijving = isHuidigeGezet || isHervatbaar;
        let slankBeschrijving: unknown = undefined;
        if (behoudBeschrijving && beschrijving && typeof beschrijving === 'object') {
          const bObj = beschrijving as Record<string, unknown>;
          const kortTaal = (t: unknown) => {
            if (!t || typeof t !== 'object') return t;
            const rec = t as Record<string, unknown>;
            return {
              ...(typeof rec.titel === 'string' ? { titel: rec.titel.slice(0, 180) } : {}),
              ...(typeof rec.samenvatting === 'string' ? { samenvatting: rec.samenvatting.slice(0, 320) } : {}),
            };
          };
          slankBeschrijving = {
            ...(bObj.uk ? { uk: kortTaal(bObj.uk) } : {}),
            ...(bObj.nl ? { nl: kortTaal(bObj.nl) } : {}),
          };
        }
        // Поточна встановлена версія та відновлювані архіви зберігають компактний масив verwijzingen (без розлогих абзаців waarom); Zijkant читає повний маніфест через /api/version.
        const slankeVerwijzingen = (isHuidigeGezet || isHervatbaar) && Array.isArray(verwijzingen)
          ? verwijzingen.slice(0, 15).map((vw) => {
              if (!vw || typeof vw !== 'object') return vw;
              const { waarom: _waarom, ...kortVw } = vw as Record<string, unknown>;
              return kortVw;
            })
          : undefined;
        nieuwMeta = {
          ...nieuwMeta,
          manifest: {
            ...basisManifest,
            ...(slankBeschrijving !== undefined ? { beschrijving: slankBeschrijving } : {}),
            ...(slankeVerwijzingen !== undefined ? { verwijzingen: slankeVerwijzingen } : {}),
          },
        };
        metaGewijzigd = true;
      }
      if (metaGewijzigd) pakketMeta = nieuwMeta;
    }

    const wijzigingen =
      !isHervatbaar && !isHuidigeGezet && typeof v.wijzigingen === 'string' && v.wijzigingen.length > 320
        ? `${v.wijzigingen.slice(0, 320)}…`
        : v.wijzigingen;

    return voorcontrole === v.voorcontrole && pakketMeta === v.pakketMeta && wijzigingen === v.wijzigingen
      ? v
      : {
          ...v,
          voorcontrole,
          pakketMeta,
          ketenDurenMs: (v as Record<string, unknown>).ketenDurenMs,
          gitBranch: (v as Record<string, unknown>).gitBranch,
          taakId: (v as Record<string, unknown>).taakId,
          ...(wijzigingen !== undefined ? { wijzigingen } : {}),
        };
  });
}

const OVERZICHT_VOORSTELLEN_SQL = `
  SELECT id, versie, status, bytes, sha256, ontvangen, voorbereider_id, voorbereider_label, account_id,
         bron_commit, wijzigingen, tests, diff_samenvatting, aangemaakt_op, bijgewerkt_op, beslist_op,
         beslist_door, uitkomst_code, uitkomst, ingehaald_door_versie,
         CASE
           WHEN status IN ('wacht-op-goedkeuring', 'goedgekeurd', 'uploaden')
             OR voorcontrole IS NULL
             OR jsonb_typeof(voorcontrole->'controles') <> 'array'
             THEN voorcontrole
           ELSE jsonb_set(
             voorcontrole,
             '{controles}',
             COALESCE((
               SELECT jsonb_agg(CASE WHEN elem->>'id' = 'risico' THEN elem - 'vlaggen' ELSE elem END)
               FROM jsonb_array_elements(voorcontrole->'controles') AS elem
             ), '[]'::jsonb)
           )
         END AS voorcontrole,
         pakket_meta
    FROM app.uitrol_voorstellen
   ORDER BY (status IN ('wacht-op-goedkeuring', 'goedgekeurd', 'uploaden')) DESC, aangemaakt_op DESC
   LIMIT $1
`;

export async function overzicht(eigenaar?: { id: string; email?: string }, opties?: { forceer?: boolean; limiet?: number }) {
  const voorstelLimiet = Math.max(10, Math.min(50, Math.round(Number(opties?.limiet) || 15)));
  await synchroniseer(opties?.forceer === true);
  // Beleid → rechten: heeft de eigenaar in «Доступ ШІ» «Розгортати сайт» voor een agent aangezet, dan staat die agent hier ook (en andersom).
  // UITROL-003: beleidPerAgent() рахується ОДИН раз замість трьох, а 15 SQL-записів synchroniseerGrants виконуються лише при реальній зміні політики або forceer.
  let beleid: unknown = null;
  if (eigenaar) {
    try {
      const m = await import('./uitrol-beleid-sync');
      const beleidStand = await m.beleidPerAgent();
      const vinger = `${beleidStand.staat}|${beleidStand.agents.map((a) => `${a.slug}:${a.modus ?? ''}:${a.uitdrukkelijk ? 1 : 0}`).join(',')}`;
      if (opties?.forceer || laatsteBeleidSyncVingerafdruk.get(eigenaar.id) !== vinger) {
        await m.synchroniseerGrants(eigenaar, 'overzicht geopend', Date.now(), beleidStand);
        laatsteBeleidSyncVingerafdruk.set(eigenaar.id, vinger);
      }
      beleid = { ...beleidStand, tegels: await m.agentTegels(eigenaar.id, Date.now(), beleidStand) };
    }
    catch (err) { console.error('[uitrol-goedkeuring] beleid-synchronisatie mislukt:', (err as Error).message); }
  }
  // UITROL-003 + UITROL-004: усі незалежні читання виконуємо паралельно, а voorstellen одразу полегшуємо від мертвих 4+ МБ diff-ів.
  const [b, voorstelRows, rootStatus, sleutelStatus, ruw, stand, schakelaar, wachtendLijst, voorbereiders, kand] = await Promise.all([
    leesSleutels(),
    sys().query(OVERZICHT_VOORSTELLEN_SQL, [voorstelLimiet]).then((r) => metPakketAanwezig(r.rows.map(voorstelUit))),
    readFile(path.join(statusDir(), 'status.json'), 'utf8').then((s) => JSON.parse(s) as unknown).catch(() => null),
    readFile(path.join(statusDir(), 'goedkeur-sleutels.json'), 'utf8').then((s) => JSON.parse(s) as unknown).catch(() => null),
    readFile(path.join(statusDir(), 'gebeurtenissen.jsonl'), 'utf8').catch(() => ''),
    huidigeStand().catch((err) => { console.error('[uitrol-goedkeuring] stand samenvoegen mislukt:', (err as Error).message); return { versie: '', release: '', commit: '', staat: '', methode: '', tijd: '', hoofdbron: 'runs' as const, gebruikteBron: 'runs' as const, afwijkingen: [] }; }),
    schakelaarAan(),
    wachtendeAanmeldingen(),
    grantsLijst(),
    kandidaten(),
  ]);
  if (eigenaar && opties?.forceer) {
    await markUitrolSiteNotificationsRead(eigenaar.id, eigenaar.email);
  }
  const actieveVersie = stand.versie || releaseInfo().versie || '';
  const voorstellen = slankVoorstellenVoorOverzicht(voorstelRows, actieveVersie);
  const gezet = voorstellen.filter((v) => v.status === 'geinstalleerd').map((v) => v.versie);
  const installaties = toonbareInstallaties(parseRootGebeurtenissen(ruw), gezet).slice(-voorstelLimiet).reverse().map((g) => ({
    id: g.id, tijd: g.tijd, code: g.code, herkomst: g.herkomst || '', wie: g.wie || '', pakket: g.pakket || '', release: g.release || g.tag || '',
    commit: g.commit || '', adres: g.adres || '', uk: g.uk, nl: g.nl,
  }));
  const automatischBeperkt = await import('./orch-opslag').then((m) => m.automatischBeperktStandA()).catch(() => null);
  return {
    schakelaar, rpId: b.rpId, origins: b.origins,
    passkeys: b.sleutels.map((s) => ({ vingerafdruk: s.vingerafdruk, kort: kern.vingerafdrukKort(s.vingerafdruk), label: s.label, toegevoegd: s.toegevoegd, door: s.door })),
    wachtend: wachtendLijst.map((w) => ({ vingerafdruk: w.vingerafdruk, kort: kern.vingerafdrukKort(w.vingerafdruk), label: w.label, aangemaakt: w.aangemaakt, sshOpdracht: sshOpdracht(w.vingerafdruk) })),
    voorstellen, installaties, voorbereiders, kandidaten: kand, beleid, rootStatus, sleutelStatus, limieten: UITROL_LIMIETEN,
    automatischBeperkt,
    // Eén bron van waarheid (0062): de pagina en de MCP-tools tonen dezelfde «actieve versie»; de losse bronnen staan alleen nog op de kaart.
    actieveVersie, stand: { versie: stand.versie, release: stand.release, commit: stand.commit, staat: stand.staat, methode: stand.methode, tijd: stand.tijd, hoofdbron: stand.hoofdbron, gebruikteBron: stand.gebruikteBron, afwijkingen: stand.afwijkingen },
  };
}

// ------------------------------------------------------------------------------------------------ MCP-hulpmiddelen (alleen voorbereiden)
const pTitelEnUitleg = (uk: string, nl: string): string => {
  const paar = p(uk, nl);
  return `${paar.uk} / ${paar.nl}`;
};

export const UITROL_TOOLS = [
  {
    name: 'uitrol_voorstel_begin',
    title: pTitelEnUitleg('Підготувати оновлення сервера (початок завантаження)', 'Serverupdate voorbereiden (start van upload)'),
    description: pTitelEnUitleg(
      'Починає завантаження непідписаного архіву випуску (архів git із файлом UITROL-VERSIE) як пропозиції оновлення. Нічого не встановлює: власник особисто схвалює пакет на сайті своїм ключем доступу. Потребує чинного дозволу на підготовку оновлень.',
      'Start het uploaden van een ongetekend uitgavepakket (git-archief met UITROL-VERSIE) als updatevoorstel. Installeert niets: de eigenaar keurt het pakket op de site goed met zijn toegangssleutel. Vereist een geldig recht om updates voor te bereiden.',
    ),
    inputSchema: {
      type: 'object',
      properties: {
        version: { type: 'string', description: p('Версія у форматі YYYYMMDD-HHMMSS; має збігатися з UITROL-VERSIE усередині пакета.', 'Versie als YYYYMMDD-HHMMSS; moet gelijk zijn aan UITROL-VERSIE in het pakket.') },
        bytes: { type: 'number', description: p('Розмір пакета в байтах.', 'Grootte van het pakket in bytes.') },
        sha256: { type: 'string', description: p('Контрольна сума SHA-256 пакета (64 шістнадцяткові символи).', 'SHA-256-controlesom van het pakket (64 hexadecimale tekens).') },
        commit: { type: 'string', description: p('Повна 40-символьна фіксація змін git (BRON-COMMIT) або "zonder-git:<причина>", якщо зібрано поза git. У самому пакеті має бути той самий файл BRON-COMMIT; без нього сервер відхиляє пакет (GEEN_BRON_COMMIT). Див. deploy/REGELS-UITROLPAKKET.md.', 'Volledige git-commit van 40 tekens (BRON-COMMIT), of "zonder-git:<reden>" als buiten git gebouwd. Het pakket zelf moet hetzelfde bestand BRON-COMMIT bevatten; zonder dat weigert de server het pakket (GEEN_BRON_COMMIT). Zie deploy/REGELS-UITROLPAKKET.md.') },
        changelog: { type: 'string', description: p('Що змінилося (до 8000 символів).', 'Wat er veranderde (hoogstens 8000 tekens).') },
        tests: {
          type: 'object',
          description: p('Підсумок випробувань: скільки пройшло, скільки впало, короткий висновок.', 'Samenvatting van de tests: hoeveel geslaagd, hoeveel mislukt, korte samenvatting.'),
          properties: {
            passed: { type: 'number', description: p('Кількість пройдених випробувань.', 'Aantal geslaagde tests.') },
            failed: { type: 'number', description: p('Кількість невдалих випробувань.', 'Aantal mislukte tests.') },
            summary: { type: 'string', description: p('Короткий підсумок випробувань.', 'Korte samenvatting van de tests.') },
          },
          additionalProperties: false,
        },
        diff_summary: { type: 'string', description: p('Короткий опис змін у коді.', 'Korte beschrijving van de wijzigingen in de code.') },
      },
      required: ['version', 'bytes', 'sha256'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
  },
  {
    name: 'uitrol_voorstel_stuk',
    title: pTitelEnUitleg('Завантажити частину запропонованого оновлення', 'Eén deel van een updatevoorstel uploaden'),
    description: pTitelEnUitleg(
      'Записує один фрагмент у кодуванні base64 (до 512 КіБ після декодування) за вказаним зміщенням, яке має дорівнювати кількості вже отриманих байтів.',
      'Schrijft één base64-deel (hoogstens 512 KiB na decoderen) op de opgegeven positie, gelijk aan het aantal al ontvangen bytes.',
    ),
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: p('Ідентифікатор пропозиції з uitrol_voorstel_begin.', 'Id van het voorstel uit uitrol_voorstel_begin.') },
        offset: { type: 'number', description: p('Зміщення в байтах; має дорівнювати кількості вже отриманих байтів.', 'Positie in bytes; moet gelijk zijn aan het aantal al ontvangen bytes.') },
        data: { type: 'string', description: p('Фрагмент у base64 (до 512 КіБ після декодування).', 'Stuk in base64 (hoogstens 512 KiB na decoderen).') },
      },
      required: ['id', 'data'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
  },
  {
    name: 'uitrol_voorstel_klaar',
    title: pTitelEnUitleg('Завершити завантаження пропозиції оновлення', 'Upload van een updatevoorstel afronden'),
    description: pTitelEnUitleg(
      'Звіряє розмір і контрольну суму SHA-256 та виконує попередню перевірку; після цього пропозиція очікує схвалення ключем доступу власника. Агент не може схвалити встановлення самостійно.',
      'Controleert de grootte en SHA-256-controlesom en voert de voorcontrole uit; daarna wacht het voorstel op goedkeuring met de toegangssleutel van de eigenaar. De agent kan het pakket nooit zelf goedkeuren.',
    ),
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: p('Ідентифікатор пропозиції з uitrol_voorstel_begin.', 'Id van het voorstel uit uitrol_voorstel_begin.') },
      },
      required: ['id'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
  },
  {
    name: 'uitrol_voorstel_status',
    title: pTitelEnUitleg('Стан запропонованих оновлень і живий супровід', 'Status van updatevoorstellen en live begeleiding'),
    description: pTitelEnUitleg(
      'Показує ваші пропозиції оновлень, чергу схвалення та живий стан завантаження й встановлення на сервері ("uploaden", "wacht-op-goedkeuring", "goedgekeurd", "geinstalleerd", "mislukt", "geweigerd", "afgewezen", "verlopen", "afgebroken").',
      'Toont uw updatevoorstellen, de goedkeuringswachtrij en de live voortgang van ophalen en installeren op de server ("uploaden", "wacht-op-goedkeuring", "goedgekeurd", "geinstalleerd", "mislukt", "geweigerd", "afgewezen", "verlopen", "afgebroken").',
    ),
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: p('Необов’язково: ідентифікатор однієї пропозиції; без нього — усі ваші пропозиції.', 'Optioneel: id van één voorstel; zonder dit uw eigen voorstellen.') },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'uitrol_voorstel_annuleren',
    title: pTitelEnUitleg('Скасувати запропоноване оновлення', 'Voorgesteld updatepakket annuleren'),
    description: pTitelEnUitleg(
      'Скасовує вашу власну пропозицію оновлення, поки триває її завантаження або очікування на схвалення власником.',
      'Annuleert uw eigen updatevoorstel zolang het wordt geüpload of op goedkeuring van de eigenaar wacht.',
    ),
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: p('Ідентифікатор пропозиції, яку скасувати.', 'Id van het voorstel om te annuleren.') },
      },
      required: ['id'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
  },
] as const;
export const UITROL_TOOL_NAMEN: ReadonlySet<string> = new Set(UITROL_TOOLS.map((t) => t.name));
/** Namen die er nooit komen: een agent keurt nooit goed. */
export const isGoedkeurPoging = (name: string) => /goedkeur|approve|schval|схвал/i.test(name) && /uitrol|release|update|voorstel/i.test(name);

export async function voerUitrolToolUit(onderwerpen: Onderwerp[], name: string, args: Record<string, unknown>) {
  if (isGoedkeurPoging(name)) fout('ALLEEN_EIGENAAR_MET_PASSKEY', 403);
  switch (name) {
    case 'uitrol_voorstel_begin': return voorstelBegin(onderwerpen, args);
    case 'uitrol_voorstel_stuk': return voorstelStuk(onderwerpen, args);
    case 'uitrol_voorstel_klaar': return voorstelKlaar(onderwerpen, args);
    case 'uitrol_voorstel_status': return voorstelStatus(onderwerpen, args);
    case 'uitrol_voorstel_annuleren': return voorstelAnnuleren(onderwerpen, args);
    default: return fout('TOOL_ONBEKEND', 404);
  }
}
export async function heeftVoorbereiderGrant(onderwerpen: Onderwerp[]) { try { return !!(await actieveGrant(onderwerpen)); } catch { return false; } }

// ------------------------------------------------------------------------------------------------ routes
type SessionOk = { user: { id: string; email?: string; role?: string; status?: string }; service: string };
type RequireSession = (event: Record<string, unknown>, body: unknown) => Promise<SessionOk | { errorCode: string }>;
type Ctx = { event: Record<string, unknown>; body: unknown; query?: Record<string, string>; params?: Record<string, string> };
type Resp = ReturnType<typeof json>;
export type UitrolRouteDeps = { requireSession: RequireSession; stepUp?: (ctx: unknown, auth: SessionOk) => Promise<Resp | null>; sterkeStapOp?: (ctx: unknown, auth: SessionOk) => Promise<Resp | null> };
const body = (b: unknown) => (b && typeof b === 'object' ? b : {}) as Record<string, unknown>;
export const isEigenaar = (u: SessionOk['user']) => u.role === 'owner' && isOwnerEmail(u.email);

/**
 * UPD-010: легкий зріз стану фонових процесів оновлення для відображення на всіх піддоменах
 * (hub, mail, admin, ai тощо). Лише читання, лише для підтвердженого власника.
 */
export async function achtergrondStand(eigenaarId: string) {
  await runsSynchroniseren().catch(() => undefined);
  await rootUitkomstenOpnemen().catch(() => undefined);
  const [live, goedgekeurdRes, uploadRes, wachtRes, githubRes] = await Promise.all([
    liveStand(undefined, undefined).catch(() => ({ run: null, regels: [], nu: new Date().toISOString() })),
    sys().query(
      `SELECT id, versie, beslist_op, beslist_door FROM app.uitrol_voorstellen WHERE status = 'goedgekeurd' ORDER BY beslist_op DESC LIMIT 3`,
    ).catch(() => ({ rows: [] as any[] })),
    sys().query(
      `SELECT id, versie, bytes, ontvangen, voorbereider_label, bijgewerkt_op
         FROM app.uitrol_voorstellen
        WHERE status = 'uploaden' AND bijgewerkt_op > now() - interval '30 minutes'
        ORDER BY bijgewerkt_op DESC LIMIT 5`,
    ).catch(() => ({ rows: [] as any[] })),
    sys().query(
      `SELECT versie FROM app.uitrol_voorstellen WHERE status = 'wacht-op-goedkeuring' ORDER BY versie DESC LIMIT 20`,
    ).catch(() => ({ rows: [] as any[] })),
    sys().query(
      `SELECT id, repo, tag, versie, asset_bytes, status, samenvatting_uk, samenvatting_nl, bijgewerkt_op
         FROM app.uitrol_github_ontvangen
        WHERE user_id = $1 AND status = 'ontvangen' AND bijgewerkt_op > now() - interval '30 minutes'
        ORDER BY bijgewerkt_op DESC LIMIT 3`,
      [eigenaarId],
    ).catch(() => ({ rows: [] as any[] })),
  ]);
  const goedgekeurdRows = goedgekeurdRes.rows;
  const uploadRows = uploadRes.rows;
  const wachtRows = wachtRes.rows;
  const githubRows = githubRes.rows;

  let actieveGhMap = new Map<string, { versie: string; ontvangenBytes: number; totaalBytes: number; pct: number; fase: string; substap?: string; substapUk?: string; substapNl?: string; gestartOp: number; assetNaam: string; voorstelId: string | null }>();
  try {
    const ghMod = await import('./uitrol-github-ontvangen');
    for (const d of ghMod.leesActieveGithubDownloads(eigenaarId)) {
      actieveGhMap.set(d.ontvangstId, d);
    }
  } catch { /* опційно */ }

  // UITROL-005 (А5): осиротілі 'ontvangen'-записи без активного завантаження в пам'яті (після рестарту або збою >3 хв) переводимо в 'fout', щоб не світилися фантомами 30 хв.
  const nuMs = Date.now();
  const verlatenIds: string[] = [];
  const levendeGithubRows = githubRows.filter((r) => {
    const id = String(r.id);
    if (actieveGhMap.has(id)) return true;
    const bijgMs = Date.parse(String(r.bijgewerkt_op || ''));
    if (!Number.isFinite(bijgMs) || nuMs - bijgMs > 3 * 60_000) {
      verlatenIds.push(id);
      return false;
    }
    return true;
  });
  if (verlatenIds.length) {
    await sys().query(
      `UPDATE app.uitrol_github_ontvangen
          SET status = 'fout',
              fout_code = CASE WHEN fout_code = '' THEN 'DOWNLOAD_ONDERBROKEN' ELSE fout_code END,
              samenvatting_uk = CASE WHEN samenvatting_uk = '' THEN 'Фонове завантаження з GitHub перервано.' ELSE samenvatting_uk END,
              samenvatting_nl = CASE WHEN samenvatting_nl = '' THEN 'Ophalen uit GitHub op de achtergrond is onderbroken.' ELSE samenvatting_nl END,
              bijgewerkt_op = now()
        WHERE id = ANY($1::uuid[]) AND status = 'ontvangen'`,
      [verlatenIds],
    ).catch(() => undefined);
  }

  const run = live.run ? {
    id: live.run.id,
    versie: live.run.versie || live.run.release || '',
    staat: live.run.staat,
    stap: live.run.stap || '',
    sub: live.run.sub || '',
    pct: Number(live.run.pct || 0),
    uk: live.run.uk || '',
    nl: live.run.nl || '',
    gestart: live.run.gestart || '',
    bijgewerkt: live.run.bijgewerkt || '',
  } : null;

  // UITROL-005 (А6): узгодити actieveVersie із поточною системою (huidigeStand -> releaseInfo fallback).
  const standVersie = await huidigeStand({ vers: false }).then((s) => s.versie).catch(() => '');
  const actieveVersie = standVersie || releaseInfo().versie || '';
  const nogNietActief = (versie: unknown) => {
    const v = String(versie || '').trim();
    return !actieveVersie || !v || v > actieveVersie;
  };
  const actiefGoedgekeurd = goedgekeurdRows.filter((r) => nogNietActief(r.versie));
  const actiefUploads = uploadRows.filter((r) => nogNietActief(r.versie));
  const actiefGithub = levendeGithubRows.filter((r) => {
    const id = String(r.id);
    const actief = actieveGhMap.get(id);
    return nogNietActief(actief?.versie || r.versie);
  });
  const actiefWacht = wachtRows.filter((r) => nogNietActief(r.versie));

  return {
    nu: new Date().toISOString(),
    actieveVersie,
    run,
    goedgekeurd: actiefGoedgekeurd.map((r) => ({
      id: String(r.id),
      versie: String(r.versie || ''),
      beslistOp: iso(r.beslist_op),
      beslistDoor: String(r.beslist_door || ''),
    })),
    lopendeUploads: actiefUploads.map((r) => {
      const bytes = Number(r.bytes || 0);
      const ontvangen = Number(r.ontvangen || 0);
      return {
        id: String(r.id),
        versie: String(r.versie || ''),
        bytes,
        ontvangen,
        pct: bytes > 0 ? Math.min(100, Math.round((ontvangen / bytes) * 100)) : 0,
        voorbereider: String(r.voorbereider_label || ''),
        bijgewerktOp: iso(r.bijgewerkt_op),
      };
    }),
    githubBezig: actiefGithub.map((r) => {
      const id = String(r.id);
      const actief = actieveGhMap.get(id);
      return {
        id,
        repo: String(r.repo || ''),
        tag: String(r.tag || ''),
        versie: actief?.versie || String(r.versie || ''),
        assetNaam: actief?.assetNaam || '',
        ontvangenBytes: actief?.ontvangenBytes ?? Number(r.asset_bytes || 0),
        totaalBytes: actief?.totaalBytes ?? 0,
        pct: actief ? actief.pct : null,
        fase: actief?.fase || 'ophalen',
        substap: actief?.substap || '',
        substapUk: actief?.substapUk || String(r.samenvatting_uk || ''),
        substapNl: actief?.substapNl || String(r.samenvatting_nl || ''),
        gestartOp: actief ? new Date(actief.gestartOp).toISOString() : iso(r.bijgewerkt_op),
        voorstelId: actief?.voorstelId || null,
        uk: actief?.substapUk || String(r.samenvatting_uk || ''),
        nl: actief?.substapNl || String(r.samenvatting_nl || ''),
        bijgewerktOp: iso(r.bijgewerkt_op),
      };
    }),
    wachtend: actiefWacht.length,
    laatsteWachtendVersie: actiefWacht[0] ? String(actiefWacht[0].versie || '') : '',
  };
}

export function uitrolGoedkeuringRoutes(deps: UitrolRouteDeps): Record<string, RouterMiddleware[]> {
  const metFouten = async (run: () => Promise<unknown>): Promise<Resp> => {
    try { return json(await run()); }
    catch (err) {
      if (err instanceof VerdeeldeOpslagFout) {
        return err.details ? json({ error: err.code, ...err.details }, err.status) : error(err.code, err.status);
      }
      if (err instanceof UitrolOpmerkingFout) {
        return err.extra ? json({ error: err.code, ...err.extra }, err.status) : error(err.code, err.status);
      }
      if (err instanceof UitrolFout || err instanceof VereistenFout || err instanceof SleutelFout || err instanceof SelectiefFout) return error(err.code, err.status);
      console.error('[uitrol-goedkeuring]', (err as Error).message);
      return error('UITROL_FOUT', 500);
    }
  };
  /** Eigenaar op admin.tarasevych.com; stepUp: recente herbevestiging (registreren, grants geven). */
  const eigenaar = (opts: { stepUp?: boolean; sterk?: boolean; reden?: boolean }, run: (ctx: Ctx, auth: SessionOk) => Promise<unknown>) => (async (raw) => {
    const ctx = raw as unknown as Ctx;
    const sessieInvoer = ctx.query && Object.keys(ctx.query).length ? { ...ctx.query, ...body(ctx.body) } : ctx.body;
    const auth = await deps.requireSession(ctx.event, sessieInvoer);
    if ('errorCode' in auth) return error(auth.errorCode, auth.errorCode.includes('FORBIDDEN') ? 403 : 401);
    if (auth.service !== 'admin') return error('ADMIN_SERVICE_REQUIRED', 403);
    if (!isEigenaar(auth.user)) return error('OWNER_REQUIRED', 403);
    // Eerst de reden (anders eerst een bevestigingsvenster en daarna pas «reden te kort»).
    if (opts.reden) { try { redenVan(body(ctx.body).reden); } catch (e) { return error((e as ToegangFout).code || 'REDEN_TE_KORT', 400); } }
    if (opts.sterk) {
      if (!deps.sterkeStapOp) return error('STEP_UP_STRONG_REQUIRED', 403);
      const su = await deps.sterkeStapOp(ctx, auth);
      if (su) return su;
    } else if (opts.stepUp) {
      if (!deps.stepUp) return error('STEP_UP_REQUIRED', 403);
      const su = await deps.stepUp(ctx, auth);
      if (su) return su;
    }
    return metFouten(() => run(ctx, auth));
  }) as RouterMiddleware;
  /** Лише читання фонового стану оновлень для власника з будь-якого піддомену (hub, mail, admin, ai…). */
  const eigenaarOveral = (run: (ctx: Ctx, auth: SessionOk) => Promise<unknown>) => (async (raw) => {
    const ctx = raw as unknown as Ctx;
    const auth = await deps.requireSession(ctx.event, ctx.body);
    if ('errorCode' in auth) return error(auth.errorCode, auth.errorCode.includes('FORBIDDEN') ? 403 : 401);
    if (!isEigenaar(auth.user)) return error('OWNER_REQUIRED', 403);
    return metFouten(() => run(ctx, auth));
  }) as RouterMiddleware;
  /** UITROL-003: для підтвердженого власника сервер сам забезпечує активне право завантаження (uploaden) без проміжного step-up #1;
   *  для інших користувачів діє сувора перевірка явного дозволу (uitrol_voorbereiders). */
  const zorgVoorEigenaarUploadGrant = async (user: SessionOk['user']) => {
    const o: Onderwerp[] = [{ soort: 'account', id: user.id, accountId: user.id }];
    if (await actieveGrant(o)) return;
    const label = tekst(user.email || 'eigenaar', 80);
    await sys().query(
      `INSERT INTO app.uitrol_voorbereiders (soort, onderwerp, account_id, label, gegeven_door, verloopt_op, onbepaald, bron)
       SELECT 'account', $1, $1, $2, 'eigenaar-auto', now() + interval '7 days', false, 'handmatig'
        WHERE NOT EXISTS (SELECT 1 FROM app.uitrol_voorbereiders WHERE soort = 'account' AND onderwerp = $1 AND account_id = $1 AND ingetrokken_op IS NULL AND verloopt_op > now())`,
      [user.id, label],
    );
  };
  /** Voorbereider via een gewone sessie (onderwerp = het account). */
  const voorbereider = (run: (o: Onderwerp[], a: Record<string, unknown>) => Promise<unknown>) => (async (raw) => {
    const ctx = raw as unknown as Ctx;
    const auth = await deps.requireSession(ctx.event, ctx.body);
    if ('errorCode' in auth) return error(auth.errorCode, 401);
    if (auth.user.status !== 'approved' && auth.user.role !== 'owner') return error('ACCOUNT_NOT_APPROVED', 403);
    if (isEigenaar(auth.user)) {
      await zorgVoorEigenaarUploadGrant(auth.user).catch(() => undefined);
    }
    return metFouten(() => run([{ soort: 'account', id: auth.user.id, accountId: auth.user.id }], body(ctx.body)));
  }) as RouterMiddleware;
  const wie = (auth: SessionOk): Eigenaar => ({ id: auth.user.id, email: auth.user.email });

  return {
    // UPD-010: фоновий стан завантаження/встановлення на всіх піддоменах (лише читання, лише власник).
    'POST /api/owner/uitrol/achtergrond': [eigenaarOveral(async (_ctx, auth) => achtergrondStand(auth.user.id))],
    // `ik`: wie de pagina bekijkt (voor «Розгорнути з цього пристрою»: de eigenaar als voorbereider van zijn eigen pakket).
    'POST /api/owner/uitrol/overzicht': [eigenaar({}, async (ctx, auth) => {
      const b = body(ctx.body);
      const ov = await overzicht({ id: auth.user.id, email: auth.user.email }, { forceer: b.forceer === true, limiet: typeof b.limiet === 'number' ? b.limiet : undefined });
      const eig = (await eigenaren([auth.user.id])).get(auth.user.id);
      const userRec = auth.user as unknown as Record<string, unknown>;
      return { ...ov, ik: { id: auth.user.id, email: auth.user.email || eig?.email || '', naam: eig?.naam || tekst(userRec.name || '', 120), foto: eig?.foto || kiesAccountFoto(userRec) } };
    })],
    // EXT095-001 (pijplijn): alleen lezen. Wat staat geïnstalleerd, wat wordt geüpload of wacht, en welke voorstellen zijn afgewezen/vervangen
    // en waarom — zodat beheerders en agenten niet op een afgekeurde basis bouwen en niets stil verloren gaat.
    'POST /api/owner/uitrol/pijplijn': [eigenaar({}, async () => {
      const { rows } = await sys().query(`SELECT id, versie, status, bron_commit, uitkomst_code, bijgewerkt_op FROM app.uitrol_voorstellen ORDER BY bijgewerkt_op DESC NULLS LAST LIMIT 60`);
      const lijst = rows.map((r: Record<string, unknown>) => ({ id: String(r.id), versie: String(r.versie), status: String(r.status), commit: r.bron_commit ? String(r.bron_commit) : '', code: r.uitkomst_code ? String(r.uitkomst_code) : '', tijd: r.bijgewerkt_op ? new Date(r.bijgewerkt_op as string).toISOString() : '' }));
      const geinstalleerd = lijst.find((v) => v.status === 'geinstalleerd') || null;
      return {
        alle: lijst.map((v) => ({ versie: v.versie, status: v.status, code: v.code })),
        geinstalleerd,
        actief: lijst.filter((v) => ['uploaden', 'wacht-op-goedkeuring', 'goedgekeurd'].includes(v.status)),
        afgewezen: lijst.filter((v) => ['afgewezen', 'geweigerd', 'mislukt', 'afgebroken', 'verlopen'].includes(v.status)).slice(0, 20),
      };
    })],
    // Zoeken in «Кому дозволено»: met meer dan KANDIDATEN_MAX goedgekeurde accounts toont het overzicht er maar een deel; dit is de
    // weg om iedereen te vinden, ook buiten het eerste alfabetische blok. Alleen de eigenaar, zoals de rest van deze routes.
    'POST /api/owner/uitrol/kandidaten': [eigenaar({}, async (ctx) => ({ kandidaten: await kandidaten(String((body(ctx.body) as { zoek?: unknown }).zoek ?? '')) }))],
    // Staart van het installatielogboek. Root (deploy/uitrol/mijn-ruimte-uitrol.sh) publiceert het naar de statusmap (root:mijnruimte 0640);
    // de werkmap van root zelf (0700) is voor de app onleesbaar en wordt hier nooit gelezen. POST: de sessie hoort in de body (context).
    'POST /api/owner/uitrol/log': [eigenaar({}, async () => {
      try {
        const st = await stat(path.join(statusDir(), 'installeer.log'));
        if (!st.isFile()) return { log: '', tijd: '' };
        const tekstLog = await readFile(path.join(statusDir(), 'installeer.log'), 'utf8');
        return { log: tekstLog.slice(-4000), tijd: st.mtime.toISOString() };
      } catch { return { log: '', tijd: '' }; }
    })],
    // Geschiedenis (runs), levende stand, logregels en diagnose van de keten. Alles alleen lezen; de database is gevuld door backend/uitrol-uitvoeringen.ts.
    'POST /api/owner/uitrol/runs': [eigenaar({}, async (ctx) => runsLijst(body(ctx.body)))],
    'POST /api/owner/uitrol/run': [eigenaar({}, async (ctx) => { const d = await runDetail(body(ctx.body).id); if (!d) fout('NIET_GEVONDEN', 404); return d; })],
    'POST /api/owner/uitrol/run/regels': [eigenaar({}, async (ctx) => ({ regels: await runRegels(body(ctx.body).id, body(ctx.body).na, 2000) }))],
    'POST /api/owner/uitrol/live': [eigenaar({}, async (ctx) => liveStand(body(ctx.body).run, body(ctx.body).na))],
    'POST /api/owner/uitrol/diagnose': [eigenaar({}, async () => diagnose())],
    // Pogingen die niet tot een installatie kwamen (migratie 0081): «Останні розгортання» en «Уся історія» tonen ze erbij,
    // met de etappe, het percentage en de reden — ook die van afbrekingen die alleen de browser zag.
    'POST /api/owner/uitrol/pogingen': [eigenaar({}, async (ctx) => pogingenLijst(body(ctx.body)))],
    // UITROL-001: vereisten vóór de upload (backend/uitrol-vereisten.ts). Start = beschrijving uit de browser; proef = SQL van de nieuwe
    // migraties (root probeert ze op een wegwerpkopie van het schema); stand = uitslag lezen. Begrensd: 30 starts per 10 minuten.
    'POST /api/owner/uitrol/vereisten': [eigenaar({}, async (ctx, auth) => {
      const limiet = await rateLimit(`uitrol-vereisten:${auth.user.id}`, 30, 600);
      if (!limiet.ok) fout('RATE_LIMITED', 429);
      const b = await leesSleutels().catch(() => null);
      const omg = standaardOmgeving({ passkeyKlaar: async () => (await schakelaarAan()) && !!b?.sleutels.length, archiefToken: () => uitrolArchiefToken(auth.user.id) });
      registreerPreflightStart(auth.user.id);
      const uit = await vereistenStarten(auth.user.id, body(ctx.body), omg);
      if ((uit as { staat?: string })?.staat === 'klaar') registreerPreflightEind(auth.user.id);
      return uit;
    })],
    // SEC-002 (server-uitrol-04): de proef laat root SQL uit de browser uitvoeren (op een wegwerpkopie, onder een eenmalige rol).
    // Dat is een handeling, geen inzage: een gestolen sessie zonder herbevestiging mag haar niet kunnen starten → step-up (zoals
    // «stoppen» en «voorbereiders»). Start (/vereisten) en stand (/vereisten/stand) lezen alleen en blijven zonder extra venster.
    // Begrensd: 12 proeven per 10 minuten (elke proef kost root een pg_dump en tot 5 minuten databasewerk).
    'POST /api/owner/uitrol/vereisten/proef': [eigenaar({ stepUp: true }, async (ctx, auth) => {
      const limiet = await rateLimit(`uitrol-proef:${auth.user.id}`, 12, 600);
      if (!limiet.ok) fout('RATE_LIMITED', 429);
      registreerPreflightStart(auth.user.id);
      return proefAanvragen(auth.user.id, body(ctx.body));
    })],
    'POST /api/owner/uitrol/vereisten/stand': [eigenaar({}, async (ctx, auth) => {
      const uit = await vereistenStand(auth.user.id, body(ctx.body));
      const standRec = uit as { staat?: string; proef?: { staat?: string } };
      if (standRec?.staat === 'klaar' || standRec?.proef?.staat === 'klaar' || standRec?.proef?.staat === 'fout') {
        registreerPreflightEind(auth.user.id);
      }
      return uit;
    })],
    'POST /api/owner/uitrol/voorbereiders/toevoegen': [eigenaar({ stepUp: true }, async (ctx, auth) => {
      const invoer = body(ctx.body);
      if (invoer.toegangNiveau === 'installeren' && deps.sterkeStapOp) {
        const su = await deps.sterkeStapOp(ctx, auth);
        if (su) return su;
      }
      laatsteBeleidSyncVingerafdruk.delete(auth.user.id);
      return { voorbereider: await grantGeven(wie(auth), invoer) };
    })],
    'POST /api/owner/uitrol/voorbereiders/rechten': [eigenaar({ sterk: true }, async (ctx, auth) => { laatsteBeleidSyncVingerafdruk.delete(auth.user.id); return { voorbereider: await grantRechtenWijzigen(wie(auth), body(ctx.body).id, body(ctx.body)) }; })],
    'POST /api/owner/uitrol/voorbereiders/termijn': [eigenaar({ stepUp: true }, async (ctx, auth) => { laatsteBeleidSyncVingerafdruk.delete(auth.user.id); return { voorbereider: await grantTermijn(wie(auth), body(ctx.body).id, body(ctx.body)) }; })],
    'POST /api/owner/uitrol/voorbereiders/intrekken': [eigenaar({ sterk: true, reden: true }, async (ctx, auth) => { laatsteBeleidSyncVingerafdruk.delete(auth.user.id); return { voorbereider: await grantIntrekken(wie(auth), body(ctx.body).id, { reden: body(ctx.body).reden, auth: auth as never }) }; })],
    'POST /api/owner/uitrol/voorstel/uitdaging': [eigenaar({}, async (ctx, auth) => goedkeurUitdaging(wie(auth), body(ctx.body).id, body(ctx.body).risicoBevestigd))],
    'POST /api/owner/uitrol/voorstel/goedkeuren': [eigenaar({}, async (ctx, auth) => {
      const limiet = await rateLimit(`uitrol-goedkeuren:${auth.user.id}`, 10, 600);
      if (!limiet.ok) fout('RATE_LIMITED', 429);
      return goedkeuren(wie(auth), body(ctx.body));
    })],
    'POST /api/owner/uitrol/voorstel/afwijzen': [eigenaar({}, async (ctx, auth) => afwijzen(wie(auth), body(ctx.body).id, body(ctx.body).reden))],
    'POST /api/owner/uitrol/meldingen/gelezen': [eigenaarOveral(async (_ctx, auth) => ({ ok: true, gemarkeerd: await markUitrolSiteNotificationsRead(auth.user.id, auth.user.email) }))],
    // UITROL-001: lopende (of net goedgekeurde) installatie stoppen — step-up + reden; root honoreert tot vóór het overschakelen.
    'POST /api/owner/uitrol/run/stoppen': [eigenaar({ stepUp: true, reden: true }, async (ctx, auth) => stoppen(wie(auth), body(ctx.body)))],
    // UPD-011: персональні відкличні ключі адміністраторів і 3-чинникова синхронізація (GitHub ↔ MCP ШІ ↔ Сайт).
    'POST /api/owner/uitrol/sleutels': [eigenaar({}, async () => sleutelsLijst())],
    'POST /api/owner/uitrol/sleutels/aanmaken': [eigenaar({ sterk: true }, async (ctx, auth) => sleutelAanmaken(wie(auth), body(ctx.body)))],
    'POST /api/owner/uitrol/sleutels/synchroniseren': [eigenaar({ stepUp: true }, async (ctx, auth) => sleutelSynchroniseren(wie(auth), body(ctx.body)))],
    'POST /api/owner/uitrol/sleutels/roteren': [eigenaar({ sterk: true }, async (ctx, auth) => sleutelRoteren(wie(auth), body(ctx.body)))],
    'POST /api/owner/uitrol/sleutels/intrekken': [eigenaar({ sterk: true, reden: true }, async (ctx, auth) => sleutelIntrekken(wie(auth), body(ctx.body)))],
    // UPD-011: реєстр змін випусків, пофайлове порівняння й вибіркове відкликання конкретного оновлення без втрати пізніших змін.
    'POST /api/owner/uitrol/releases': [eigenaar({}, async (ctx) => releasesRegisterLijst(Number(body(ctx.body).limiet) || 50))],
    'POST /api/owner/uitrol/releases/vergelijk': [eigenaar({}, async (ctx) => releaseVergelijkEnPlan(String(body(ctx.body).versie || ''), String(body(ctx.body).huidigeVersie || '') || undefined))],
    'POST /api/owner/uitrol/releases/selectief-aanvragen': [eigenaar({ sterk: true, reden: true }, async (ctx, auth) => {
      const invoer = body(ctx.body);
      const uit = await releaseSelectiefAanvragen(wie(auth), invoer);
      const selVersie = String(invoer.versie || '');
      await uitrolGoedkeuringBelMelden({
        eigenaarId: auth.user.id,
        externeSleutel: `uitrol:selectief:${selVersie}:${Date.now()}`,
        bron: 'uitrol.voorstel.teruggedraaid',
        soort: 'uitrol.teruggedraaid',
        ernst: 'waarschuwing',
        titel: `Запитано вибірковий відкат випуску ${selVersie} / Selectieve rollback ${selVersie} aangevraagd`,
        bericht: `Причина: ${tekst(invoer.reden, 260)}. Виконавець: ${auth.user.email || auth.user.id}.`,
        uitrolSleutel: selVersie,
        meta: { versie: selVersie, methode: 'selectief', door: auth.user.email || auth.user.id },
      });
      void import('./uitrol-telegram').then((m) => m.stuurTelegramUitrolGebeurtenis({
        soort: 'teruggedraaid',
        eigenaarId: auth.user.id,
        versie: String(invoer.versie || ''),
        methode: 'selectief',
        door: auth.user.email || auth.user.id,
        reden: tekst(invoer.reden, 300),
      })).catch(() => undefined);
      return uit;
    })],
    // UPD-013: розподілене зашифроване зберігання Шаміра (k-з-n): реєстр вузлів, перевірка без збирання ключа, навчальна ротація та очищений маніфест.
    'GET /api/owner/verdeelde-opslag/overzicht': [eigenaar({}, async (ctx, auth) => verdeeldeOpslagOverzicht(auth.user.id, ctx.query))],
    'POST /api/owner/verdeelde-opslag/knoop': [eigenaar({}, async (ctx, auth) => verdeeldeOpslagKnoopOpslaan(wie(auth), body(ctx.body)))],
    'DELETE /api/owner/verdeelde-opslag/knoop/:id': [eigenaar({}, async (ctx, auth) => verdeeldeOpslagKnoopVerwijderen(wie(auth), ctx.params?.id, { modus: ctx.query?.modus }))],
    'POST /api/owner/verdeelde-opslag/controleer': [eigenaar({}, async (ctx, auth) => verdeeldeOpslagControleer(wie(auth), body(ctx.body)))],
    'POST /api/owner/verdeelde-opslag/oefen-herstel': [eigenaar({}, async (ctx, auth) => verdeeldeOpslagOefenHerstel(wie(auth), body(ctx.body)))],
    'GET /api/owner/verdeelde-opslag/manifest': [eigenaar({}, async (ctx, auth) => verdeeldeOpslagManifest(auth.user.id, ctx.query || {}))],
    // UITROL-006: адміністративний чат коментарів випусків R1–R14 (пошук між випусками, історія правок, підписаний журнал прочитання, присутність, SLA).
    'POST /api/owner/uitrol/opmerkingen/lijst': [eigenaar({}, async (ctx, auth) => opmerkingenLijst({ id: auth.user.id, email: auth.user.email, rol: 'owner' }, body(ctx.body)))],
    'POST /api/owner/uitrol/opmerkingen/zoeken': [eigenaar({}, async (ctx) => opmerkingenZoeken(body(ctx.body)))],
    'POST /api/owner/uitrol/opmerkingen/plaatsen': [eigenaar({}, async (ctx, auth) => opmerkingPlaatsen({ id: auth.user.id, email: auth.user.email, rol: 'owner' }, body(ctx.body)))],
    'POST /api/owner/uitrol/opmerkingen/bewerken': [eigenaar({}, async (ctx, auth) => opmerkingBewerken({ id: auth.user.id, email: auth.user.email, rol: 'owner' }, body(ctx.body)))],
    'POST /api/owner/uitrol/opmerkingen/versies': [eigenaar({}, async (ctx) => opmerkingVersiesLijst(body(ctx.body)))],
    'POST /api/owner/uitrol/opmerkingen/verwijderen': [eigenaar({}, async (ctx, auth) => opmerkingVerwijderen({ id: auth.user.id, email: auth.user.email, rol: 'owner' }, body(ctx.body)))],
    'POST /api/owner/uitrol/opmerkingen/vastzetten': [eigenaar({}, async (ctx, auth) => opmerkingVastzetten({ id: auth.user.id, email: auth.user.email, rol: 'owner' }, body(ctx.body)))],
    'POST /api/owner/uitrol/opmerkingen/reactie': [eigenaar({}, async (ctx, auth) => opmerkingReactieWisselen({ id: auth.user.id, email: auth.user.email, rol: 'owner' }, body(ctx.body)))],
    'POST /api/owner/uitrol/opmerkingen/gelezen': [eigenaar({}, async (ctx, auth) => opmerkingGelezenMarkeren({ id: auth.user.id, email: auth.user.email, rol: 'owner' }, body(ctx.body)))],
    'POST /api/owner/uitrol/opmerkingen/gelezen-export': [eigenaar({}, async (ctx, auth) => opmerkingGelezenExporteren({ id: auth.user.id, email: auth.user.email, rol: 'owner' }, body(ctx.body)))],
    'POST /api/owner/uitrol/opmerkingen/aanwezigheid': [eigenaar({}, async (ctx, auth) => opmerkingAanwezigheidBijwerken({ id: auth.user.id, email: auth.user.email, rol: 'owner' }, body(ctx.body)))],
    'POST /api/owner/uitrol/opmerkingen/concept': [eigenaar({}, async (ctx, auth) => opmerkingConceptOpslaan({ id: auth.user.id, email: auth.user.email, rol: 'owner' }, body(ctx.body)))],
    'POST /api/owner/uitrol/opmerkingen/moderatie': [eigenaar({}, async (ctx, auth) => opmerkingModeratieUitvoeren({ id: auth.user.id, email: auth.user.email, rol: 'owner' }, body(ctx.body)))],
    'POST /api/owner/uitrol/opmerkingen/escalatie-controle': [eigenaar({}, async (ctx, auth) => opmerkingenEscalatieControle({ id: auth.user.id, email: auth.user.email, rol: 'owner' }, body(ctx.body)))],
    'POST /api/owner/uitrol/opmerkingen/exporteren': [eigenaar({}, async (ctx, auth) => opmerkingenExporteren({ id: auth.user.id, email: auth.user.email, rol: 'owner' }, body(ctx.body)))],
    'POST /api/owner/uitrol/opmerkingen/herschrijven': [eigenaar({}, async (ctx, auth) => opmerkingHerschrijvenMetAi({ id: auth.user.id, email: auth.user.email, rol: 'owner' }, body(ctx.body)))],
    'POST /api/owner/uitrol/opmerkingen/geheim-tonen': [eigenaar({ stepUp: true }, async (ctx, auth) => opmerkingGeheimTonen({ id: auth.user.id, email: auth.user.email, rol: 'owner' }, body(ctx.body)))],
    'POST /api/owner/uitrol/opmerkingen/verkennen': [eigenaar({}, async () => verkennenArtefactenLijst())],
    'POST /api/owner/uitrol/opmerkingen/verkennen-aanpassen': [eigenaar({}, async (ctx, auth) => verkennenArtefactAanpassen({ id: auth.user.id, email: auth.user.email, rol: 'owner' }, body(ctx.body)))],
    'POST /api/owner/uitrol/opmerkingen/verkennen-opslaan': [eigenaar({}, async (ctx, auth) => verkennenArtefactOpslaan({ id: auth.user.id, email: auth.user.email, rol: 'owner' }, body(ctx.body)))],
    'POST /api/owner/uitrol/opmerkingen/verkennen-verwijderen': [eigenaar({}, async (ctx, auth) => verkennenArtefactVerwijderen({ id: auth.user.id, email: auth.user.email, rol: 'owner' }, body(ctx.body)))],
    // Passkeys (registreren, «Може схвалювати оновлення сервера», intrekken): backend/toegangssleutels.ts → Instellingen → «Способи входу».
    // Voorbereiden met een gewone sessie (account-grant). Agents gebruiken de MCP-hulpmiddelen hierboven.
    'POST /api/uitrol/voorstel/begin': [voorbereider(voorstelBegin)],
    'POST /api/uitrol/voorstel/stuk': [voorbereider(voorstelStuk)],
    'POST /api/uitrol/voorstel/klaar': [voorbereider(voorstelKlaar)],
    'POST /api/uitrol/voorstel/status': [voorbereider(voorstelStatus)],
    'POST /api/uitrol/voorstel/annuleren': [voorbereider(voorstelAnnuleren)],
    // UITROL-002: hetzelfde archief ligt nog op de server na een technische fout → verder zonder upload; of dat archief weghalen.
    'POST /api/uitrol/voorstel/hervat': [voorbereider(voorstelHervat)],
    'POST /api/uitrol/voorstel/pakket-verwijderen': [voorbereider(voorstelPakketVerwijderen)],
    // Afbreking in de BROWSER (leesfout van de schijf, netwerk weg, tabblad gesloten): zonder deze route hoorde de server er nooit van.
    'POST /api/uitrol/poging/afgebroken': [voorbereider(voorstelPogingAfgebroken)],
  };
}
