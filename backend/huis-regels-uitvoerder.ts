// Живий виконавець некритичних правил «Розумного дому» (VERRIJK-001, прапорець huis-levende-regels-v1).
// Оцінює активні автоматизації (`app.huis_automatiseringen`, stand = 'aan'), дотримується afkoelMinuten і maxPerDag
// та БЕЗУМОВНО БЛОКУЄ будь-які дії над KRITIEKE_SOORTEN ('vergrendeld', 'alarm', 'rook', 'gas') із кодом
// DAN_KRITIEK_NIET_TOEGESTAAN і журналом аудиту.
//
// Live regel-uitvoerder voor Huis vNext (vlag huis-levende-regels-v1): eerbiedigt afkoeltijd en daglimiet en weigert
// onvoorwaardelijk alle kritieke mogelijkheden (KRITIEKE_SOORTEN).

import { randomUUID } from 'node:crypto';
import { alsSysteem, buitenVerzoek } from '../server/platform/context';
import { getPool } from '../server/platform/pg';
import {
  KRITIEKE_SOORTEN,
  droogloop,
  geldigeTijdzone,
  schoneRegel,
  type Dan,
  type Mogelijkheid,
  type MogelijkheidSoort,
  type Regel,
  type Waarnemingen,
} from '../shared/huis-model';
import { journaalSchrijf, type JournaalSchrijf } from './beheer-journaal';
import { cloudVlagAan } from './cloud-vlaggen-poort';
import { HUIS_LEVENDE_REGELS_VLAG } from './huis-mqtt-brug';
import { opdrachtGeven, sceneUitvoeren } from './huis-vnext';

export const KRITIEK_GEWEIGERD_CODE = 'DAN_KRITIEK_NIET_TOEGESTAAN';
export const AUDIT_AUTOMATISERING_UITGEVOERD = 'owner.huis.automatisering.uitgevoerd';
export const AUDIT_AUTOMATISERING_GEWEIGERD_KRITIEK = 'owner.huis.automatisering.geweigerd_kritiek';

const MAX_REGELS_PER_RONDE = 200;

export type RegelApparaatInfo = {
  id: string;
  naam: string;
  kritiek: boolean;
  mogelijkheden: Mogelijkheid[];
  toestanden: Record<string, unknown>;
};

export type RegelSceneStap = {
  apparaatId: string;
  mogelijkheid: string;
  waarde?: Record<string, unknown>;
};

export type RegelRij = {
  id: string;
  woningId: string;
  eigenaarUserId: string;
  tijdzone: string;
  naam: string;
  regel: unknown;
  stand: 'concept' | 'simulatie' | 'aan' | 'gepauzeerd' | 'fout';
  laatsteRun: Record<string, unknown>;
};

export type RegelUitvoerUitkomst =
  | {
      automatiseringId: string;
      uitkomst: 'uitgevoerd';
      correlatie: string;
      stappenUitgevoerd: number;
    }
  | {
      automatiseringId: string;
      uitkomst: 'geweigerd_kritiek';
      fout: typeof KRITIEK_GEWEIGERD_CODE;
      reden: string;
    }
  | {
      automatiseringId: string;
      uitkomst: 'overgeslagen_afkoel' | 'overgeslagen_daglimiet' | 'niet_gestart' | 'ongeldige_regel';
      reden?: string;
    };

export type RegelUitvoerDeps = {
  nu?: () => Date;
  vlagAan?: () => Promise<boolean>;
  opdrachtUitvoerder?: (
    userId: string,
    woningId: string,
    v: {
      apparaatId: string;
      mogelijkheid: MogelijkheidSoort;
      waarde: Record<string, unknown>;
      idempotentie: string;
      correlatie: string;
    },
  ) => Promise<{ ok: boolean; fout?: string }>;
  sceneUitvoerder?: (
    userId: string,
    woningId: string,
    sceneId: string,
    idempotentie: string,
  ) => Promise<{ uitkomst?: string; fout?: string }>;
  meldingUitvoerder?: (
    woningId: string,
    automatiseringId: string,
    tekst: string,
    correlatie: string,
  ) => Promise<void>;
  auditSchrijver?: (entry: JournaalSchrijf) => Promise<unknown>;
  gebeurtenisSchrijver?: (
    woningId: string,
    g: { bron: string; soort: string; ernst: 'info' | 'belangrijk' | 'kritiek'; bericht: string; gegevens: Record<string, unknown>; correlatie: string },
  ) => Promise<void>;
  runOpslag?: (
    automatiseringId: string,
    woningId: string,
    updates: { stand?: string; laatsteRun: Record<string, unknown> },
  ) => Promise<void>;
};

function tijdDelenInZone(nu: Date, tijdzone: string): { dagSleutel: string; wallDate: Date } {
  const tz = geldigeTijdzone(tijdzone) ? tijdzone : 'Europe/Brussels';
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  const map: Record<string, string> = {};
  for (const part of fmt.formatToParts(nu)) {
    if (part.type !== 'literal') map[part.type] = part.value;
  }
  const y = Number(map.year || nu.getUTCFullYear());
  const m = Number(map.month || nu.getUTCMonth() + 1);
  const d = Number(map.day || nu.getUTCDate());
  const hh = Number(map.hour || nu.getUTCHours());
  const mm = Number(map.minute || nu.getUTCMinutes());
  const ss = Number(map.second || nu.getUTCSeconds());
  const dagSleutel = `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  return { dagSleutel, wallDate: new Date(y, m - 1, d, hh, mm, ss, 0) };
}

function isKritiekeMogelijkheidVoorApparaat(
  mogelijkheid: string,
  apparaat: RegelApparaatInfo | undefined,
): boolean {
  const normMog = String(mogelijkheid || '').trim().toLowerCase();
  if ((KRITIEKE_SOORTEN as readonly string[]).includes(normMog)) return true;
  if (!apparaat) return false;
  const mog = apparaat.mogelijkheden.find((m) => String(m.soort || '').trim().toLowerCase() === normMog);
  if (mog && (mog.kritiek || (KRITIEKE_SOORTEN as readonly string[]).includes(String(mog.soort || '').trim().toLowerCase()))) return true;
  // Якщо пристрій критичний сам по собі (напр. замок/сигналізація/дим/газ) і дія не є безпечно некритичною — блокуємо.
  if (apparaat.kritiek && (!mog || mog.kritiek !== false)) {
    const alleenKritiekeMogs = apparaat.mogelijkheden.length === 0
      || apparaat.mogelijkheden.every((m) => m.kritiek || (KRITIEKE_SOORTEN as readonly string[]).includes(String(m.soort || '').trim().toLowerCase()));
    if (alleenKritiekeMogs) return true;
  }
  return false;
}

/**
 * Onvoorwaardelijke controle op kritieke mogelijkheden vóór ELKE uitvoering:
 * weigert `KRITIEKE_SOORTEN` ('vergrendeld', 'alarm', 'rook', 'gas') zowel in directe `dan`-opdrachten
 * als in gekoppelde scènes of via apparaateigenschappen.
 */
export function controleerGeenKritiekeActie(
  ruweRegel: unknown,
  apparaten: ReadonlyMap<string, RegelApparaatInfo>,
  scenes: ReadonlyMap<string, RegelSceneStap[]>,
): { veilig: true } | { veilig: false; fout: typeof KRITIEK_GEWEIGERD_CODE; reden: string } {
  const r = (ruweRegel && typeof ruweRegel === 'object' ? ruweRegel : {}) as Record<string, unknown>;
  const danLijst = Array.isArray(r.dan) ? r.dan : [];
  for (const stap of danLijst) {
    if (!stap || typeof stap !== 'object') continue;
    const o = stap as Record<string, unknown>;
    if (o.soort === 'opdracht') {
      const mog = String(o.mogelijkheid || '').trim().toLowerCase();
      if ((KRITIEKE_SOORTEN as readonly string[]).includes(mog)) {
        return {
          veilig: false,
          fout: KRITIEK_GEWEIGERD_CODE,
          reden: `Kritieke mogelijkheid «${mog}» is uitgesloten van automatische uitvoering.`,
        };
      }
      const app = typeof o.apparaatId === 'string' ? apparaten.get(o.apparaatId) : undefined;
      if (isKritiekeMogelijkheidVoorApparaat(mog, app)) {
        return {
          veilig: false,
          fout: KRITIEK_GEWEIGERD_CODE,
          reden: `Apparaat/mogelijkheid «${mog}» is gemarkeerd als kritiek en wordt niet automatisch uitgevoerd.`,
        };
      }
    } else if (o.soort === 'scene' && typeof o.sceneId === 'string') {
      const sceneStappen = scenes.get(o.sceneId) || [];
      for (const sc of sceneStappen) {
        const scMog = String(sc.mogelijkheid || '').trim().toLowerCase();
        if ((KRITIEKE_SOORTEN as readonly string[]).includes(scMog)) {
          return {
            veilig: false,
            fout: KRITIEK_GEWEIGERD_CODE,
            reden: `Scène bevat kritieke stap «${scMog}» en mag niet automatisch draaien.`,
          };
        }
        const app = apparaten.get(sc.apparaatId);
        if (isKritiekeMogelijkheidVoorApparaat(scMog, app)) {
          return {
            veilig: false,
            fout: KRITIEK_GEWEIGERD_CODE,
            reden: `Scène raakt kritiek apparaat/mogelijkheid «${scMog}».`,
          };
        }
      }
    }
  }
  return { veilig: true };
}

function dagTellerUitLaatsteRun(laatsteRun: Record<string, unknown>, huidigeDag: string): number {
  const op = typeof laatsteRun.op === 'string' ? laatsteRun.op : '';
  const dag = typeof laatsteRun.dag === 'string'
    ? laatsteRun.dag
    : op && /^\d{4}-\d{2}-\d{2}/.test(op)
      ? op.slice(0, 10)
      : '';
  if (dag !== huidigeDag) return 0;
  const n = Number(laatsteRun.aantalVandaag);
  return Number.isInteger(n) && n > 0 ? n : 0;
}

/** Evalueert en voert één automatiseringsregel uit binnen afkoeltijd, daglimiet en veiligheidspolicy. */
export async function evalueerEnVoerRegelUit(
  rij: RegelRij,
  apparaten: ReadonlyMap<string, RegelApparaatInfo>,
  scenes: ReadonlyMap<string, RegelSceneStap[]>,
  deps: RegelUitvoerDeps = {},
): Promise<RegelUitvoerUitkomst> {
  const nu = deps.nu ? deps.nu() : new Date();
  const nuMs = nu.getTime();
  const nuIso = nu.toISOString();
  const { dagSleutel, wallDate } = tijdDelenInZone(nu, rij.tijdzone);
  const correlatie = `auto-${rij.id.slice(0, 8)}-${nuMs.toString(36)}-${randomUUID().slice(0, 4)}`;

  const schrijfAudit = deps.auditSchrijver ?? ((entry) => journaalSchrijf(entry));
  const schrijfGebeurtenis = deps.gebeurtenisSchrijver ?? (async (woningId, g) => {
    await getPool('systeem').query(
      `INSERT INTO app.huis_gebeurtenissen (woning_id, bron, soort, ernst, bericht, gegevens, correlatie)
       VALUES ($1::uuid, $2, $3, $4, $5, $6::jsonb, $7)`,
      [woningId, g.bron, g.soort, g.ernst, g.bericht.slice(0, 300), JSON.stringify(g.gegevens), g.correlatie],
    );
  });
  const slaRunOp = deps.runOpslag ?? (async (automatiseringId, woningId, updates) => {
    if (updates.stand) {
      await getPool('systeem').query(
        `UPDATE app.huis_automatiseringen
            SET stand = $3, laatste_run = $4::jsonb, updated_at = now()
          WHERE id = $1::uuid AND woning_id = $2::uuid`,
        [automatiseringId, woningId, updates.stand, JSON.stringify(updates.laatsteRun)],
      );
    } else {
      await getPool('systeem').query(
        `UPDATE app.huis_automatiseringen
            SET laatste_run = $3::jsonb, updated_at = now()
          WHERE id = $1::uuid AND woning_id = $2::uuid`,
        [automatiseringId, woningId, JSON.stringify(updates.laatsteRun)],
      );
    }
  });

  // 1. EERSTE CONTROLE: onvoorwaardelijke weigering van KRITIEKE_SOORTEN ('vergrendeld', 'alarm', 'rook', 'gas').
  const kritiekCheck = controleerGeenKritiekeActie(rij.regel, apparaten, scenes);
  if (!kritiekCheck.veilig) {
    await slaRunOp(rij.id, rij.woningId, {
      stand: 'fout',
      laatsteRun: {
        ...rij.laatsteRun,
        op: nuIso,
        dag: dagSleutel,
        uitkomst: 'geweigerd_kritiek',
        fout: KRITIEK_GEWEIGERD_CODE,
        reden: kritiekCheck.reden,
        correlatie,
      },
    }).catch(() => undefined);
    await schrijfGebeurtenis(rij.woningId, {
      bron: 'automatisering',
      soort: 'beveiliging',
      ernst: 'kritiek',
      bericht: `Автоматизацію «${rij.naam}» заблоковано: ${KRITIEK_GEWEIGERD_CODE}`,
      gegevens: { automatiseringId: rij.id, fout: KRITIEK_GEWEIGERD_CODE, reden: kritiekCheck.reden },
      correlatie,
    }).catch(() => undefined);
    await schrijfAudit({
      actie: AUDIT_AUTOMATISERING_GEWEIGERD_KRITIEK,
      actor: rij.eigenaarUserId,
      eigenaar: rij.eigenaarUserId,
      resultaat: 'geweigerd',
      service: 'huis',
      reden: KRITIEK_GEWEIGERD_CODE,
      details: {
        automatiseringId: rij.id,
        woningId: rij.woningId,
        naam: rij.naam,
        fout: KRITIEK_GEWEIGERD_CODE,
        reden: kritiekCheck.reden,
      },
    }).catch(() => undefined);
    return {
      automatiseringId: rij.id,
      uitkomst: 'geweigerd_kritiek',
      fout: KRITIEK_GEWEIGERD_CODE,
      reden: kritiekCheck.reden,
    };
  }

  // 2. Regelstructuur valideren via canonieke `schoneRegel` (dubbele verdediging tegen KRITIEKE_SOORTEN).
  const geparsed = schoneRegel(rij.regel);
  if (!geparsed.ok) {
    if (geparsed.fout === KRITIEK_GEWEIGERD_CODE) {
      await schrijfAudit({
        actie: AUDIT_AUTOMATISERING_GEWEIGERD_KRITIEK,
        actor: rij.eigenaarUserId,
        eigenaar: rij.eigenaarUserId,
        resultaat: 'geweigerd',
        service: 'huis',
        reden: KRITIEK_GEWEIGERD_CODE,
        details: { automatiseringId: rij.id, woningId: rij.woningId, naam: rij.naam, fout: KRITIEK_GEWEIGERD_CODE },
      }).catch(() => undefined);
      return {
        automatiseringId: rij.id,
        uitkomst: 'geweigerd_kritiek',
        fout: KRITIEK_GEWEIGERD_CODE,
        reden: 'Regel bevat een kritieke mogelijkheid.',
      };
    }
    return { automatiseringId: rij.id, uitkomst: 'ongeldige_regel', reden: geparsed.fout };
  }
  const regel: Regel = geparsed.regel;

  // 3. Afkoeltijd (`afkoelMinuten`) controleren.
  const vorigeOp = typeof rij.laatsteRun.op === 'string' ? Date.parse(rij.laatsteRun.op) : NaN;
  const afkoelMs = Math.max(0, regel.instellingen.afkoelMinuten) * 60_000;
  if (afkoelMs > 0 && Number.isFinite(vorigeOp) && nuMs - vorigeOp < afkoelMs) {
    return {
      automatiseringId: rij.id,
      uitkomst: 'overgeslagen_afkoel',
      reden: `Afkoeltijd van ${regel.instellingen.afkoelMinuten} min is nog actief.`,
    };
  }

  // 4. Daglimiet (`maxPerDag`) controleren in de tijdzone van de woning.
  const aantalVandaag = dagTellerUitLaatsteRun(rij.laatsteRun, dagSleutel);
  if (aantalVandaag >= Math.max(1, regel.instellingen.maxPerDag)) {
    return {
      automatiseringId: rij.id,
      uitkomst: 'overgeslagen_daglimiet',
      reden: `Daglimiet (${regel.instellingen.maxPerDag}) is bereikt.`,
    };
  }

  // 5. Voorwaarden (`wanneer` + `als`) toetsen aan waargenomen toestanden via `droogloop`.
  const waarnemingen: Waarnemingen = {};
  for (const [id, app] of apparaten.entries()) {
    waarnemingen[id] = app.toestanden;
  }
  const oordeel = droogloop(regel, waarnemingen, wallDate, (id) => apparaten.get(id)?.naam ?? id);
  if (!oordeel.zouStarten) {
    return { automatiseringId: rij.id, uitkomst: 'niet_gestart' };
  }

  // 6. Uitvoering van niet-kritieke `dan`-stappen (`opdracht`, `scene`, `melding`).
  const voerOpdrachtUit = deps.opdrachtUitvoerder
    ?? (async (userId, woningId, v) => {
      const res = await opdrachtGeven(userId, woningId, {
        apparaatId: v.apparaatId,
        mogelijkheid: v.mogelijkheid,
        waarde: v.waarde,
        idempotentie: v.idempotentie,
        via: 'automatisering',
        correlatie: v.correlatie,
        stepUpOk: false,
      });
      return { ok: res.ok, fout: res.ok ? undefined : res.fout };
    });
  const voerSceneUit = deps.sceneUitvoerder
    ?? (async (userId, woningId, sceneId, idempotentie) =>
      sceneUitvoeren(userId, woningId, sceneId, idempotentie, 'automatisering'));
  const stuurMelding = deps.meldingUitvoerder
    ?? (async (woningId, automatiseringId, tekst, corr) => {
      await schrijfGebeurtenis(woningId, {
        bron: 'automatisering',
        soort: 'automatisering',
        ernst: 'info',
        bericht: tekst,
        gegevens: { automatiseringId, soort: 'melding' },
        correlatie: corr,
      });
    });

  const tijdBucket = Math.floor(nuMs / 60_000);
  const stappenLog: Array<{ soort: Dan['soort']; ok: boolean; fout?: string }> = [];
  for (const [idx, stap] of regel.dan.entries()) {
    if (stap.soort === 'opdracht') {
      const res = await voerOpdrachtUit(rij.eigenaarUserId, rij.woningId, {
        apparaatId: stap.apparaatId,
        mogelijkheid: stap.mogelijkheid,
        waarde: stap.waarde,
        idempotentie: `auto-${rij.id}-${tijdBucket}-${idx}`,
        correlatie,
      });
      stappenLog.push({ soort: 'opdracht', ok: res.ok, ...(res.fout ? { fout: res.fout } : {}) });
    } else if (stap.soort === 'scene') {
      const res = await voerSceneUit(
        rij.eigenaarUserId,
        rij.woningId,
        stap.sceneId,
        `auto-${rij.id}-${tijdBucket}-${idx}`,
      );
      stappenLog.push({
        soort: 'scene',
        ok: !res.fout,
        ...(res.fout ? { fout: res.fout } : {}),
      });
    } else if (stap.soort === 'melding') {
      await stuurMelding(rij.woningId, rij.id, stap.tekst, correlatie);
      stappenLog.push({ soort: 'melding', ok: true });
    }
  }

  await slaRunOp(rij.id, rij.woningId, {
    laatsteRun: {
      op: nuIso,
      dag: dagSleutel,
      aantalVandaag: aantalVandaag + 1,
      uitkomst: 'uitgevoerd',
      correlatie,
      stappen: stappenLog,
    },
  }).catch(() => undefined);

  await schrijfGebeurtenis(rij.woningId, {
    bron: 'automatisering',
    soort: 'automatisering',
    ernst: 'info',
    bericht: `Automatisering «${rij.naam}» uitgevoerd (${stappenLog.length} stappen)`,
    gegevens: { automatiseringId: rij.id, aantalVandaag: aantalVandaag + 1, stappen: stappenLog },
    correlatie,
  }).catch(() => undefined);

  await schrijfAudit({
    actie: AUDIT_AUTOMATISERING_UITGEVOERD,
    actor: rij.eigenaarUserId,
    eigenaar: rij.eigenaarUserId,
    resultaat: 'ok',
    service: 'huis',
    details: {
      automatiseringId: rij.id,
      woningId: rij.woningId,
      naam: rij.naam,
      correlatie,
      stappen: stappenLog.length,
    },
  }).catch(() => undefined);

  return {
    automatiseringId: rij.id,
    uitkomst: 'uitgevoerd',
    correlatie,
    stappenUitgevoerd: stappenLog.length,
  };
}

/** Laadt en evalueert alle actieve automatiseringen (`stand = 'aan'`) als systeemtaak (`mijnruimte_system`). */
export async function voerAlleHuisRegelsUit(deps: RegelUitvoerDeps = {}): Promise<{
  gecontroleerd: number;
  uitgevoerd: number;
  geweigerdKritiek: number;
  overgeslagenAfkoel: number;
  overgeslagenDaglimiet: number;
  nietGestart: number;
}> {
  const pool = getPool('systeem');
  const { rows } = await pool.query<Record<string, unknown>>(
    `SELECT a.id::text AS id, a.woning_id::text AS woning_id, a.naam, a.regel, a.stand, a.laatste_run,
            w.user_id AS eigenaar_user_id, w.tijdzone
       FROM app.huis_automatiseringen a
       JOIN app.huis_woningen w ON w.id = a.woning_id
      WHERE a.stand = 'aan'
      ORDER BY a.updated_at ASC
      LIMIT $1`,
    [MAX_REGELS_PER_RONDE],
  );

  const woningIds = [...new Set(rows.map((r) => String(r.woning_id)))];
  const apparatenPerWoning = new Map<string, Map<string, RegelApparaatInfo>>();
  const scenesPerWoning = new Map<string, Map<string, RegelSceneStap[]>>();

  for (const wId of woningIds) {
    const [appRows, toestRows, sceneRows] = await Promise.all([
      pool.query<Record<string, unknown>>(
        `SELECT id::text AS id, naam, kritiek, mogelijkheden FROM app.huis_apparaten WHERE woning_id = $1::uuid`,
        [wId],
      ),
      pool.query<Record<string, unknown>>(
        `SELECT apparaat_id::text AS apparaat_id, kenmerk, waarde FROM app.huis_toestanden WHERE woning_id = $1::uuid`,
        [wId],
      ),
      pool.query<Record<string, unknown>>(
        `SELECT id::text AS id, stappen FROM app.huis_scenes WHERE woning_id = $1::uuid`,
        [wId],
      ),
    ]);

    const appKaart = new Map<string, RegelApparaatInfo>();
    for (const a of appRows.rows) {
      appKaart.set(String(a.id), {
        id: String(a.id),
        naam: String(a.naam || ''),
        kritiek: Boolean(a.kritiek),
        mogelijkheden: Array.isArray(a.mogelijkheden) ? (a.mogelijkheden as Mogelijkheid[]) : [],
        toestanden: {},
      });
    }
    for (const t of toestRows.rows) {
      const app = appKaart.get(String(t.apparaat_id));
      if (app) app.toestanden[String(t.kenmerk)] = t.waarde;
    }
    apparatenPerWoning.set(wId, appKaart);

    const scKaart = new Map<string, RegelSceneStap[]>();
    for (const s of sceneRows.rows) {
      scKaart.set(String(s.id), Array.isArray(s.stappen) ? (s.stappen as RegelSceneStap[]) : []);
    }
    scenesPerWoning.set(wId, scKaart);
  }

  let uitgevoerd = 0;
  let geweigerdKritiek = 0;
  let overgeslagenAfkoel = 0;
  let overgeslagenDaglimiet = 0;
  let nietGestart = 0;

  for (const r of rows) {
    const wId = String(r.woning_id);
    const uitslag = await evalueerEnVoerRegelUit(
      {
        id: String(r.id),
        woningId: wId,
        eigenaarUserId: String(r.eigenaar_user_id || ''),
        tijdzone: String(r.tijdzone || 'Europe/Brussels'),
        naam: String(r.naam || ''),
        regel: r.regel,
        stand: 'aan',
        laatsteRun: (r.laatste_run && typeof r.laatste_run === 'object' ? r.laatste_run : {}) as Record<string, unknown>,
      },
      apparatenPerWoning.get(wId) || new Map(),
      scenesPerWoning.get(wId) || new Map(),
      deps,
    ).catch(() => ({ automatiseringId: String(r.id), uitkomst: 'ongeldige_regel' as const }));

    if (uitslag.uitkomst === 'uitgevoerd') uitgevoerd += 1;
    else if (uitslag.uitkomst === 'geweigerd_kritiek') geweigerdKritiek += 1;
    else if (uitslag.uitkomst === 'overgeslagen_afkoel') overgeslagenAfkoel += 1;
    else if (uitslag.uitkomst === 'overgeslagen_daglimiet') overgeslagenDaglimiet += 1;
    else nietGestart += 1;
  }

  return {
    gecontroleerd: rows.length,
    uitgevoerd,
    geweigerdKritiek,
    overgeslagenAfkoel,
    overgeslagenDaglimiet,
    nietGestart,
  };
}

/** Cron-ingang voor `server/cron.ts` (`mijnruimte_system`). Veilig uitgeschakeld zolang `huis-levende-regels-v1` uit staat. */
export async function huisRegelsCron(
  _event?: { payload?: Record<string, unknown> },
  deps: RegelUitvoerDeps = {},
): Promise<{ statusCode: number; body: string }> {
  const aan = deps.vlagAan
    ? await deps.vlagAan().catch(() => false)
    : await cloudVlagAan(HUIS_LEVENDE_REGELS_VLAG).catch(() => false);
  if (!aan) {
    return {
      statusCode: 200,
      body: JSON.stringify({ ok: true, overgeslagen: 'VLAG_UIT', vlag: HUIS_LEVENDE_REGELS_VLAG }),
    };
  }
  const samenvatting = await buitenVerzoek(() => alsSysteem(() => voerAlleHuisRegelsUit(deps)));
  return {
    statusCode: 200,
    body: JSON.stringify({ ok: true, ...samenvatting }),
  };
}
