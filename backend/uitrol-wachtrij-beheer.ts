// UITROL-009: Серверна черга розгортань у PostgreSQL (app.records: uitrol_wachtrij_instellingen_v1) + реальні метрики з app.uitrol_runs та app.uitrol_voorstellen.
// UITROL-009: Server-wachtrij voor uitrollen in PostgreSQL + echte metrieken uit actieve en wachtende runs en voorstellen.
import { error, isOwnerEmail, json } from '../server/platform';
import { auditToevoegen } from '../server/platform/audit';
import { getPool, poolUrl } from '../server/platform/pg';
import type { RouterMiddleware } from '../server/platform/router';
import {
  bouwCumulatieveWachtrij,
  extraheerGitMetadata,
  naarUiWachtrijModus,
  normaliseerWachtrijModus,
  sorteerWachtrijItems,
  STANDAARD_WACHTRIJ_INSTELLINGEN,
  type WachtrijInstellingen,
  type WachtrijItemInstelling,
  type WachtrijMetrieken,
  type WachtrijModus,
  type WachtrijStandAntwoord,
  type WachtrijStandItem,
  type WachtrijVoorstelBasis,
} from '../shared/uitrol-wachtrij';
import { slaGebeurtenisOp } from './meldingen-ecosysteem';

const WACHTRIJ_TBL = 'uitrol_wachtrij_instellingen_v1';
const WACHTRIJ_ID = 'globaal';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const sys = () => getPool('systeem');
const dbAanwezig = () => Boolean(poolUrl('systeem'));
const iso = (v: unknown) => {
  if (!v) return '';
  const d = v instanceof Date ? v : new Date(String(v));
  return Number.isFinite(d.getTime()) ? d.toISOString() : '';
};
const schoonTekst = (v: unknown, max: number) =>
  String(v ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);

const ACTIES = new Set([
  'prioriteit',
  'volgorde',
  'bovenaan',
  'blokkeren',
  'deblokkeren',
  'buiten_wachtrij',
  'in_wachtrij',
  'verwijderen',
  'herstellen',
]);

let geheugenInstellingen: WachtrijInstellingen | null = null;

export function resetUitrolWachtrijGeheugenVoorTests(): void {
  geheugenInstellingen = null;
}

export class WachtrijFout extends Error {
  constructor(public code: string, public status = 400) {
    super(code);
  }
}

function normaliseerItemInstelling(
  sleutelRuw: unknown,
  ruw: unknown,
  bestaand?: WachtrijItemInstelling,
): WachtrijItemInstelling | null {
  const sleutel = schoonTekst(sleutelRuw, 120);
  if (!sleutel) return null;
  const o = (ruw && typeof ruw === 'object' ? ruw : {}) as Record<string, unknown>;

  const prioRaw = o.prioriteit ?? o.queuePriority ?? bestaand?.prioriteit ?? 0;
  const prioriteit = Number.isFinite(Number(prioRaw))
    ? Math.max(-1000, Math.min(1000, Math.trunc(Number(prioRaw))))
    : 0;

  const volgRaw = o.volgorde ?? o.order ?? o.queueOrder;
  let volgorde: number | null = bestaand?.volgorde ?? null;
  if (volgRaw === null || volgRaw === '') {
    volgorde = null;
  } else if (volgRaw !== undefined && Number.isFinite(Number(volgRaw))) {
    volgorde = Math.max(1, Math.min(1000, Math.trunc(Number(volgRaw))));
  }

  const buitenWachtrij =
    o.buitenWachtrij !== undefined
      ? o.buitenWachtrij === true
      : o.bypassQueue !== undefined
        ? o.bypassQueue === true
        : (bestaand?.buitenWachtrij ?? false);

  const geblokkeerd =
    o.geblokkeerd !== undefined
      ? o.geblokkeerd === true
      : o.blocked !== undefined
        ? o.blocked === true
        : (bestaand?.geblokkeerd ?? false);

  const blokReden = geblokkeerd
    ? schoonTekst(o.blokReden ?? o.blockReason ?? bestaand?.blokReden ?? '', 300)
    : '';

  const limietRaw = o.faseLimiet ?? o.queueStageCap;
  let faseLimiet: number | null = bestaand?.faseLimiet ?? null;
  if (limietRaw === null || limietRaw === '') {
    faseLimiet = null;
  } else if (limietRaw !== undefined && Number.isFinite(Number(limietRaw))) {
    faseLimiet = Math.max(-1, Math.min(7, Math.trunc(Number(limietRaw))));
  }

  const voorstelId = schoonTekst(o.voorstelId ?? bestaand?.voorstelId ?? '', 64) || undefined;
  const versie = schoonTekst(o.versie ?? bestaand?.versie ?? '', 32) || undefined;

  return {
    sleutel,
    ...(voorstelId ? { voorstelId } : {}),
    ...(versie ? { versie } : {}),
    prioriteit,
    volgorde,
    buitenWachtrij,
    geblokkeerd,
    blokReden,
    faseLimiet,
    bijgewerktOp: new Date().toISOString(),
  };
}

function normaliseerInstellingen(raw: unknown): WachtrijInstellingen {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const modus: WachtrijModus = normaliseerWachtrijModus(o.modus ?? o.uiModus ?? o.queueMode) || 'slim';
  const maxRaw = Number(o.maxGelijktijdig ?? (modus === 'parallel' ? 2 : 1));
  const maxGelijktijdig =
    modus === 'sequentieel'
      ? 1
      : Number.isFinite(maxRaw)
        ? Math.max(1, Math.min(5, Math.trunc(maxRaw)))
        : modus === 'parallel'
          ? 2
          : 1;

  const items: Record<string, WachtrijItemInstelling> = {};
  if (o.items && typeof o.items === 'object' && !Array.isArray(o.items)) {
    for (const [k, val] of Object.entries(o.items as Record<string, unknown>)) {
      const norm = normaliseerItemInstelling(k, val);
      if (norm) items[norm.sleutel] = norm;
    }
  }

  return {
    modus,
    uiModus: naarUiWachtrijModus(modus),
    maxGelijktijdig,
    items,
    bijgewerktOp: typeof o.bijgewerktOp === 'string' ? o.bijgewerktOp : '',
    bijgewerktDoor: typeof o.bijgewerktDoor === 'string' ? o.bijgewerktDoor : '',
  };
}

export async function leesWachtrijInstellingen(): Promise<WachtrijInstellingen> {
  if (!dbAanwezig()) {
    return geheugenInstellingen ? normaliseerInstellingen(geheugenInstellingen) : { ...STANDAARD_WACHTRIJ_INSTELLINGEN, items: {} };
  }
  try {
    const { rows } = await sys().query(
      `SELECT data, updated_at FROM app.records WHERE tbl = $1 AND id = $2 LIMIT 1`,
      [WACHTRIJ_TBL, WACHTRIJ_ID],
    );
    if (!rows[0]?.data) {
      return { ...STANDAARD_WACHTRIJ_INSTELLINGEN, items: {} };
    }
    const inst = normaliseerInstellingen(rows[0].data);
    if (!inst.bijgewerktOp && rows[0].updated_at) {
      inst.bijgewerktOp = iso(rows[0].updated_at);
    }
    return inst;
  } catch {
    return { ...STANDAARD_WACHTRIJ_INSTELLINGEN, items: {} };
  }
}

export async function slaWachtrijInstellingenOp(instellingen: WachtrijInstellingen): Promise<void> {
  if (!dbAanwezig()) {
    geheugenInstellingen = normaliseerInstellingen(instellingen);
    return;
  }
  await sys().query(
    `INSERT INTO app.records (tbl, id, data)
     VALUES ($1, $2, $3::jsonb)
     ON CONFLICT (tbl, id) DO UPDATE
       SET data = EXCLUDED.data,
           updated_at = now()`,
    [WACHTRIJ_TBL, WACHTRIJ_ID, JSON.stringify(instellingen)],
  );
}

function vindItemInstelling(
  items: Record<string, WachtrijItemInstelling>,
  kandidaten: Array<string | undefined>,
): WachtrijItemInstelling | null {
  for (const k of kandidaten) {
    const s = schoonTekst(k, 120);
    if (s && items[s]) return items[s];
  }
  for (const val of Object.values(items)) {
    for (const k of kandidaten) {
      const s = schoonTekst(k, 120);
      if (!s) continue;
      if (val.voorstelId === s || val.versie === s) return val;
    }
  }
  return null;
}

export async function wachtrijStand(_eigenaarId?: string): Promise<WachtrijStandAntwoord> {
  const instellingen = await leesWachtrijInstellingen();

  let actieveRunRijen: Array<Record<string, unknown>> = [];
  let wachtVoorstelRijen: Array<Record<string, unknown>> = [];
  let gemiddeldeInstallatieDuurMs: number | null = null;

  if (dbAanwezig()) {
    const [runsRes, voorstellenRes, duurRes] = await Promise.all([
      sys().query(
        `SELECT id, methode, versie, staat, stap, pct, voorstel_id, bytes, voorbereider, gestart_op, bijgewerkt_op, context
           FROM app.uitrol_runs
          WHERE staat = 'bezig' AND bijgewerkt_op > now() - interval '6 hours'
          ORDER BY gestart_op ASC`,
      ).catch(() => ({ rows: [] as Array<Record<string, unknown>> })),
      sys().query(
        `SELECT id, versie, status, bytes, ontvangen, voorbereider_label, wijzigingen, pakket_meta, aangemaakt_op, bijgewerkt_op
           FROM app.uitrol_voorstellen
          WHERE status IN ('uploaden', 'wacht-op-goedkeuring', 'goedgekeurd')
            AND (status <> 'uploaden' OR bijgewerkt_op > now() - interval '30 minutes')
          ORDER BY versie DESC, aangemaakt_op ASC
          LIMIT 60`,
      ).catch(() => ({ rows: [] as Array<Record<string, unknown>> })),
      sys().query(
        `SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM (geeindigd_op - gestart_op)) * 1000) AS mediaan_ms
           FROM (
             SELECT gestart_op, geeindigd_op
               FROM app.uitrol_runs
              WHERE staat = 'klaar'
                AND methode <> 'ssh'
                AND code NOT IN ('TERUG_OK', 'SSH_TERUG')
                AND geeindigd_op IS NOT NULL
                AND gestart_op IS NOT NULL
                AND geeindigd_op > gestart_op
              ORDER BY gestart_op DESC
              LIMIT 10
           ) AS recent`,
      ).catch(() => ({ rows: [] as Array<Record<string, unknown>> })),
    ]);

    actieveRunRijen = runsRes.rows;
    wachtVoorstelRijen = voorstellenRes.rows;
    const med = Number(duurRes.rows[0]?.mediaan_ms);
    if (Number.isFinite(med) && med > 0) {
      gemiddeldeInstallatieDuurMs = Math.round(med);
    }
  }

  const nuMs = Date.now();
  const cumulatiefBasis: WachtrijVoorstelBasis[] = wachtVoorstelRijen
    .filter((r) => String(r.status || '') === 'wacht-op-goedkeuring')
    .map((r) => ({
      id: String(r.id),
      versie: String(r.versie || ''),
      status: String(r.status || ''),
      aangemaaktOp: iso(r.aangemaakt_op),
      voorbereider: String(r.voorbereider_label || ''),
    }));
  const cumulatief = bouwCumulatieveWachtrij(cumulatiefBasis);
  const cumMap = new Map(cumulatief.map((c) => [c.voorstel.id, c]));

  const ruweItems: WachtrijStandItem[] = [];

  for (const r of actieveRunRijen) {
    const id = String(r.id);
    const sleutel = `run:${id}`;
    const versie = String(r.versie || '');
    const voorstelId = r.voorstel_id ? String(r.voorstel_id) : '';
    const inst = vindItemInstelling(instellingen.items, [sleutel, id, voorstelId ? `voorstel:${voorstelId}` : undefined, voorstelId, versie]);
    const aangemaaktOp = iso(r.gestart_op);
    const wachtSec = aangemaaktOp ? Math.max(0, Math.round((nuMs - Date.parse(aangemaaktOp)) / 1000)) : 0;
    const meta = extraheerGitMetadata({
      context: r.context,
      voorbereider: r.voorbereider,
    });
    ruweItems.push({
      sleutel,
      soort: 'run',
      id,
      versie,
      status: String(r.staat || 'bezig'),
      aangemaaktOp,
      voorbereider: String(r.voorbereider || ''),
      bytes: Number(r.bytes || 0),
      wachtSec,
      rang: 0,
      isLaatste: false,
      omvatVersies: [],
      prioriteit: inst?.prioriteit ?? 100,
      volgorde: inst?.volgorde ?? null,
      buitenWachtrij: inst?.buitenWachtrij ?? false,
      geblokkeerd: inst?.geblokkeerd ?? false,
      blokReden: inst?.blokReden ?? '',
      faseLimiet: inst?.faseLimiet ?? null,
      gitBranch: meta.gitBranch,
      taakId: meta.taakId,
    });
  }

  for (const r of wachtVoorstelRijen) {
    const id = String(r.id);
    const versie = String(r.versie || '');
    const status = String(r.status || '');
    // Якщо для схваленого затвердження вже йде активний запуск тієї ж версії — не дублюємо двічі в черзі.
    if (
      status === 'goedgekeurd' &&
      actieveRunRijen.some((run) => String(run.voorstel_id || '') === id || (versie && String(run.versie || '') === versie))
    ) {
      continue;
    }
    const sleutel = `voorstel:${id}`;
    const inst = vindItemInstelling(instellingen.items, [sleutel, id, versie]);
    const cum = cumMap.get(id);
    const aangemaaktOp = iso(r.aangemaakt_op);
    const wachtSec = aangemaaktOp ? Math.max(0, Math.round((nuMs - Date.parse(aangemaaktOp)) / 1000)) : 0;
    const meta = extraheerGitMetadata({
      pakketMeta: r.pakket_meta,
      wijzigingen: r.wijzigingen,
      voorbereider: r.voorbereider_label,
    });
    ruweItems.push({
      sleutel,
      soort: 'voorstel',
      id,
      versie,
      status,
      aangemaaktOp,
      voorbereider: String(r.voorbereider_label || ''),
      bytes: Number(r.bytes || 0),
      wachtSec,
      rang: cum?.rang ?? 0,
      isLaatste: cum?.isLaatste ?? false,
      omvatVersies: cum?.omvatVersies ?? [],
      prioriteit: inst?.prioriteit ?? 0,
      volgorde: inst?.volgorde ?? null,
      buitenWachtrij: inst?.buitenWachtrij ?? false,
      geblokkeerd: inst?.geblokkeerd ?? false,
      blokReden: inst?.blokReden ?? '',
      faseLimiet: inst?.faseLimiet ?? null,
      gitBranch: meta.gitBranch,
      taakId: meta.taakId,
    });
  }

  const items = sorteerWachtrijItems(ruweItems);

  const actieveVoorstelIds = new Set(actieveRunRijen.map((r) => String(r.voorstel_id || '')).filter(Boolean));
  const actieveVersies = new Set(actieveRunRijen.map((r) => String(r.versie || '')).filter(Boolean));
  const voorstellenZonderDubbel = wachtVoorstelRijen.filter((r) => {
    const id = String(r.id || '');
    const versie = String(r.versie || '');
    const status = String(r.status || '');
    return !(status === 'goedgekeurd' && (actieveVoorstelIds.has(id) || (versie && actieveVersies.has(versie))));
  });
  const wachtendeVoorstellen = voorstellenZonderDubbel.filter((r) => String(r.status) !== 'uploaden');
  const wachttijden = wachtendeVoorstellen
    .map((r) => {
      const ts = Date.parse(iso(r.aangemaakt_op));
      return Number.isFinite(ts) ? Math.max(0, Math.round((nuMs - ts) / 1000)) : null;
    })
    .filter((n): n is number => n !== null);

  const gemiddeldeWachttijdSec = wachttijden.length
    ? Math.round(wachttijden.reduce((acc, cur) => acc + cur, 0) / wachttijden.length)
    : null;

  const geblokkeerdInItems = items.filter((i) => i.geblokkeerd).length;

  const metrieken: WachtrijMetrieken = {
    actieveRuns: actieveRunRijen.length,
    goedgekeurdWachtend: voorstellenZonderDubbel.filter((r) => String(r.status) === 'goedgekeurd').length,
    wachtOpGoedkeuring: cumulatief.length,
    lopendeUploads: voorstellenZonderDubbel.filter((r) => String(r.status) === 'uploaden').length,
    geblokkeerdeItems: geblokkeerdInItems,
    buitenWachtrijItems: items.filter((i) => i.buitenWachtrij).length,
    totaalInWachtrij: items.length,
    gemiddeldeWachttijdSec,
    gemiddeldeInstallatieDuurMs,
    wachtendeBytes: wachtendeVoorstellen.reduce((acc, r) => acc + Math.max(0, Number(r.bytes || 0)), 0),
    actieveUploadBytes: voorstellenZonderDubbel
      .filter((r) => String(r.status) === 'uploaden')
      .reduce((acc, r) => acc + Math.max(0, Number(r.ontvangen || r.bytes || 0)), 0),
    cumulatieveDekking: {
      nieuwsteVersie: cumulatief[0]?.voorstel.versie ?? null,
      aantalInWachtrij: cumulatief.length,
      ingehaaldeAantal: cumulatief[0]?.omvatVersies.length ?? 0,
    },
  };

  return {
    ok: true,
    modus: instellingen.modus,
    uiModus: instellingen.uiModus,
    maxGelijktijdig: instellingen.maxGelijktijdig,
    instellingen,
    items,
    cumulatief,
    metrieken,
  };
}

export async function wachtrijInstellen(
  eigenaar: { id: string; email?: string },
  invoer: Record<string, unknown>,
): Promise<WachtrijStandAntwoord & { bericht: { uk: string; nl: string } }> {
  const huidig = await leesWachtrijInstellingen();
  const volgende: WachtrijInstellingen = {
    modus: huidig.modus,
    uiModus: huidig.uiModus,
    maxGelijktijdig: huidig.maxGelijktijdig,
    items: { ...huidig.items },
    bijgewerktOp: new Date().toISOString(),
    bijgewerktDoor: eigenaar.email || eigenaar.id,
  };

  const ruweModus = invoer.modus ?? invoer.queueMode ?? invoer.mode;
  let modusGewijzigd = false;
  if (ruweModus !== undefined && ruweModus !== null && ruweModus !== '') {
    const normModus = normaliseerWachtrijModus(ruweModus);
    if (!normModus) throw new WachtrijFout('WACHTRIJ_ONGELDIGE_MODUS', 400);
    if (normModus !== volgende.modus) modusGewijzigd = true;
    volgende.modus = normModus;
    volgende.uiModus = naarUiWachtrijModus(normModus);
  }

  if (invoer.maxGelijktijdig !== undefined && invoer.maxGelijktijdig !== null && invoer.maxGelijktijdig !== '') {
    const n = Number(invoer.maxGelijktijdig);
    if (!Number.isInteger(n) || n < 1 || n > 5) throw new WachtrijFout('WACHTRIJ_ONGELDIGE_LIMIET', 400);
    volgende.maxGelijktijdig = volgende.modus === 'sequentieel' ? 1 : n;
  } else {
    volgende.maxGelijktijdig = volgende.modus === 'sequentieel'
      ? 1
      : volgende.modus === 'parallel'
        ? Math.max(2, volgende.maxGelijktijdig)
        : Math.max(1, volgende.maxGelijktijdig);
  }

  const canoniekItemSleutel = (rawSleutel: string, rec?: Record<string, unknown>): string => {
    const s = schoonTekst(rawSleutel, 120);
    if (!s) return '';
    if (UUID_RE.test(s)) return `voorstel:${s}`;
    if (rec?.voorstelId && UUID_RE.test(String(rec.voorstelId))) return `voorstel:${String(rec.voorstelId).trim()}`;
    return s;
  };

  // Масове оновлення карти чи масиву елементів черги (напр. при перевпорядкуванні)
  if (invoer.items && typeof invoer.items === 'object') {
    if (Array.isArray(invoer.items)) {
      invoer.items.forEach((el, idx) => {
        if (!el || typeof el !== 'object') return;
        const rec = el as Record<string, unknown>;
        const raw = schoonTekst(rec.sleutel ?? rec.id ?? rec.voorstelId ?? rec.versie, 120);
        const sleutel = canoniekItemSleutel(raw, rec);
        if (!sleutel) return;
        const oud = vindItemInstelling(volgende.items, [sleutel, raw, rec.voorstelId ? String(rec.voorstelId) : undefined, rec.versie ? String(rec.versie) : undefined]) ?? undefined;
        if (oud && oud.sleutel !== sleutel) delete volgende.items[oud.sleutel];
        const norm = normaliseerItemInstelling(sleutel, { ...rec, volgorde: rec.volgorde ?? idx + 1 }, oud);
        if (norm) volgende.items[sleutel] = norm;
      });
    } else {
      for (const [k, val] of Object.entries(invoer.items as Record<string, unknown>)) {
        const sleutel = canoniekItemSleutel(k, val && typeof val === 'object' ? (val as Record<string, unknown>) : undefined);
        if (!sleutel) continue;
        if (val === null) {
          delete volgende.items[k];
          delete volgende.items[sleutel];
          continue;
        }
        const oud = vindItemInstelling(volgende.items, [sleutel, k]) ?? undefined;
        if (oud && oud.sleutel !== sleutel) delete volgende.items[oud.sleutel];
        const norm = normaliseerItemInstelling(sleutel, val, oud);
        if (norm) volgende.items[norm.sleutel] = norm;
      }
    }
  }

  const actieRaw = invoer.actie !== undefined ? schoonTekst(invoer.actie, 40) : '';
  if (actieRaw && !ACTIES.has(actieRaw)) {
    throw new WachtrijFout('WACHTRIJ_ONGELDIGE_ACTIE', 400);
  }

  const rawSleutelIn = schoonTekst(invoer.itemSleutel ?? invoer.sleutel ?? (invoer.voorstelId ? `voorstel:${invoer.voorstelId}` : (invoer.versie ?? '')), 120);
  const itemSleutelRuw = canoniekItemSleutel(rawSleutelIn, invoer);
  const aliasSleutels = [...new Set([
    itemSleutelRuw,
    rawSleutelIn,
    invoer.voorstelId ? String(invoer.voorstelId).trim() : '',
    invoer.voorstelId ? `voorstel:${String(invoer.voorstelId).trim()}` : '',
    invoer.versie ? schoonTekst(invoer.versie, 40) : '',
  ].filter(Boolean))];
  if (actieRaw === 'herstellen') {
    if (aliasSleutels.length) {
      for (const k of aliasSleutels) delete volgende.items[k];
    } else {
      volgende.items = {};
    }
  } else if (itemSleutelRuw) {
    if (actieRaw === 'verwijderen') {
      for (const k of aliasSleutels) delete volgende.items[k];
    } else {
      const bestaand = vindItemInstelling(volgende.items, aliasSleutels) ?? undefined;
      if (bestaand && bestaand.sleutel !== itemSleutelRuw) {
        delete volgende.items[bestaand.sleutel];
      }
      const patch: Record<string, unknown> = {
        ...(invoer.voorstelId ? { voorstelId: invoer.voorstelId } : UUID_RE.test(rawSleutelIn) ? { voorstelId: rawSleutelIn } : {}),
        ...(invoer.versie ? { versie: invoer.versie } : {}),
        ...(invoer.prioriteit !== undefined ? { prioriteit: invoer.prioriteit } : {}),
        ...(invoer.queuePriority !== undefined ? { prioriteit: invoer.queuePriority } : {}),
        ...(invoer.volgorde !== undefined ? { volgorde: invoer.volgorde } : {}),
        ...(invoer.order !== undefined ? { volgorde: invoer.order } : {}),
        ...(invoer.buitenWachtrij !== undefined ? { buitenWachtrij: invoer.buitenWachtrij } : {}),
        ...(invoer.bypassQueue !== undefined ? { buitenWachtrij: invoer.bypassQueue } : {}),
        ...(invoer.geblokkeerd !== undefined ? { geblokkeerd: invoer.geblokkeerd } : {}),
        ...(invoer.blocked !== undefined ? { geblokkeerd: invoer.blocked } : {}),
        ...(invoer.blokReden !== undefined ? { blokReden: invoer.blokReden } : {}),
        ...(invoer.blockReason !== undefined ? { blokReden: invoer.blockReason } : {}),
        ...(invoer.faseLimiet !== undefined ? { faseLimiet: invoer.faseLimiet } : {}),
        ...(invoer.queueStageCap !== undefined ? { faseLimiet: invoer.queueStageCap } : {}),
      };
      if (actieRaw === 'bovenaan') {
        const hoogstePrio = Math.max(0, ...Object.values(volgende.items).map((x) => x.prioriteit));
        patch.volgorde = 1;
        patch.prioriteit = Math.min(1000, hoogstePrio + 10);
        for (const [k, ex] of Object.entries(volgende.items)) {
          if (k !== itemSleutelRuw && ex.volgorde !== null) {
            volgende.items[k] = { ...ex, volgorde: ex.volgorde + 1 };
          }
        }
      } else if (actieRaw === 'blokkeren') {
        patch.geblokkeerd = true;
      } else if (actieRaw === 'deblokkeren') {
        patch.geblokkeerd = false;
        patch.blokReden = '';
      } else if (actieRaw === 'buiten_wachtrij') {
        patch.buitenWachtrij = true;
        patch.faseLimiet = 7;
      } else if (actieRaw === 'in_wachtrij') {
        patch.buitenWachtrij = false;
      }
      const norm = normaliseerItemInstelling(itemSleutelRuw, patch, bestaand);
      if (norm) volgende.items[norm.sleutel] = norm;
    }
  } else if (actieRaw) {
    throw new WachtrijFout('WACHTRIJ_SLEUTEL_VEREIST', 400);
  }

  await slaWachtrijInstellingenOp(volgende);

  await auditToevoegen({
    ownerId: eigenaar.id,
    actorId: eigenaar.id,
    action: 'owner.uitrol.wachtrij.ingesteld',
    type: 'beveiliging',
    result: 'success',
    details: {
      modus: volgende.modus,
      uiModus: volgende.uiModus,
      maxGelijktijdig: volgende.maxGelijktijdig,
      actie: actieRaw || 'instellen',
      ...(itemSleutelRuw ? { sleutel: itemSleutelRuw } : {}),
      ...(invoer.versie ? { versie: schoonTekst(invoer.versie, 32) } : {}),
    },
    service: 'admin',
  }).catch((err) => {
    console.warn('[uitrol-wachtrij] auditToevoegen mislukt:', (err as Error).message);
  });

  if ((modusGewijzigd || actieRaw === 'blokkeren' || actieRaw === 'bovenaan') && dbAanwezig()) {
    const modusLabel = volgende.modus === 'slim'
      ? 'Розумна черга / Slimme wachtrij'
      : volgende.modus === 'sequentieel'
        ? 'Послідовна черга / Strikt sequentieel'
        : `Паралельна черга (${volgende.maxGelijktijdig}) / Parallel (${volgende.maxGelijktijdig})`;
    const titel = actieRaw === 'blokkeren' && itemSleutelRuw
      ? `Елемент черги заблоковано (${itemSleutelRuw}) / Wachtrij-item geblokkeerd (${itemSleutelRuw})`
      : `Режим черги розгортань: ${modusLabel}`;
    const linkSleutel = itemSleutelRuw || 'wachtrij';
    await slaGebeurtenisOp(
      { userId: eigenaar.id, ruimte: 'technisch' },
      {
        externeSleutel: `uitrol:wachtrij:${volgende.modus}:${actieRaw || 'modus'}:${itemSleutelRuw || 'globaal'}`,
        kanaal: 'systeem',
        subdomein: 'admin',
        bron: 'uitrol.wachtrij',
        soort: 'uitrol',
        ernst: actieRaw === 'blokkeren' ? 'warning' : 'info',
        titel,
        bericht: `${modusLabel}${itemSleutelRuw ? ` · ${itemSleutelRuw}` : ''}`,
        contextLabel: 'Оновлення · Черга',
        link: `https://admin.tarasevych.com/updates?uitrol=${encodeURIComponent(linkSleutel)}`,
        meta: {
          modus: volgende.modus,
          uiModus: volgende.uiModus,
          maxGelijktijdig: volgende.maxGelijktijdig,
          actie: actieRaw || 'modus',
          sleutel: itemSleutelRuw || null,
        },
      },
    ).catch((err) => {
      console.warn('[uitrol-wachtrij] slaGebeurtenisOp waarschuwing:', (err as Error).message);
    });
  }

  const stand = await wachtrijStand(eigenaar.id);
  const bericht = {
    uk: `Налаштування черги розгортань оновлено (${stand.modus}).`,
    nl: `Wachtrij-instellingen voor uitrollen bijgewerkt (${stand.modus}).`,
  };
  return { ...stand, bericht };
}

type SessionOk = { user: { id: string; email?: string; role?: string; status?: string }; service: string };
type RequireSession = (event: Record<string, unknown>, body: unknown) => Promise<SessionOk | { errorCode: string }>;
type Ctx = { event: Record<string, unknown>; body: unknown; query?: Record<string, string>; params?: Record<string, string> };
const bodyObj = (b: unknown) => (b && typeof b === 'object' ? b : {}) as Record<string, unknown>;

export function uitrolWachtrijRoutes(deps: {
  requireSession: RequireSession;
  isEigenaar?: (u: SessionOk['user']) => boolean;
}): Record<string, RouterMiddleware[]> {
  const isEig = deps.isEigenaar || ((u: SessionOk['user']) => u.role === 'owner' && isOwnerEmail(u.email));
  const eigenaar = (run: (ctx: Ctx, auth: SessionOk) => Promise<unknown>) => (async (raw) => {
    const ctx = raw as unknown as Ctx;
    const sessieInvoer = ctx.query && Object.keys(ctx.query).length ? { ...ctx.query, ...bodyObj(ctx.body) } : ctx.body;
    const auth = await deps.requireSession(ctx.event, sessieInvoer);
    if ('errorCode' in auth) return error(auth.errorCode, auth.errorCode.includes('FORBIDDEN') ? 403 : 401);
    if (auth.service !== 'admin') return error('ADMIN_SERVICE_REQUIRED', 403);
    if (!isEig(auth.user)) return error('OWNER_REQUIRED', 403);
    try {
      return json(await run(ctx, auth));
    } catch (err) {
      if (err instanceof WachtrijFout) return error(err.code, err.status);
      console.error('[uitrol-wachtrij] route:', (err as Error).message);
      return error('WACHTRIJ_FOUT', 500);
    }
  }) as RouterMiddleware;

  return {
    'GET /api/owner/uitrol/wachtrij/stand': [eigenaar(async (_ctx, auth) => wachtrijStand(auth.user.id))],
    'POST /api/owner/uitrol/wachtrij/stand': [eigenaar(async (_ctx, auth) => wachtrijStand(auth.user.id))],
    'POST /api/owner/uitrol/wachtrij/instellen': [eigenaar(async (ctx, auth) => wachtrijInstellen({ id: auth.user.id, email: auth.user.email }, bodyObj(ctx.body)))],
  };
}
