// Серверна служба Розумних автоматизацій простору Mijn Ruimte Cloud з пробним прогоном (proef) без мутацій і захистом від циклів (CLOUD-002, КТ-4).
// Serverdienst voor slimme automatiseringen met mutatievrije proefloop (proef), handmatige bevestiging en lusbeveiliging op (regelId, sha256).

import { db, error, json } from '../server/platform';
import type { RouterMiddleware } from '../server/platform/router';
import type {
  CloudAutomatiseringActies,
  CloudSlimmeAutomatisering,
  CloudAutomatiseringVoorwaarden,
} from '../shared/cloud-slimme-model';
import { hoortBij, type Lade } from '../shared/ruimte-scheiding';
import { jsonbTekst } from '../shared/tekst-veilig';
import { controleerCloudVerzoekRechten } from './cloud-beveiliging';
import { noteerCloudGebeurtenis } from './cloud-gebeurtenissen';
import {
  cloudSql,
  isCloudSleutelGeslotenFout,
  ontzegelCloudVeld,
  sleutelkluisGeslotenAntwoord,
} from './cloud-opslag-versleuteling';
import { pasCloudBestandOrganisatieToe } from './cloud-vnext-bestanden';
import { vnextFoutAntwoord } from './cloud-vnext-fout';
import { meld } from './melder';
import { SERVICE_HOSTS } from './deployment-identiteit';
import { ladeOf, metLade } from './ruimte-cloud-agenda';

type SessionOk = { user: { id: string; email?: string; role?: string; status?: string }; service: string };
type SessionFail = { errorCode: string };
type RequireSession = (event: Record<string, unknown>, body: unknown) => Promise<SessionOk | SessionFail>;
type Ctx = { event: Record<string, unknown>; body: unknown };
type Resp = ReturnType<typeof json>;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const str = (v: unknown, max = 500): string =>
  typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, max) : '';
const bodyOf = (b: unknown): Record<string, unknown> => (b && typeof b === 'object' ? (b as Record<string, unknown>) : {});

const isoOfNu = (v: unknown): string => {
  if (!v) return new Date().toISOString();
  const d = v instanceof Date ? v : new Date(String(v));
  return Number.isFinite(d.getTime()) ? d.toISOString() : new Date().toISOString();
};

export interface GeplandeAutomatiseringWijziging {
  soort: 'categorie' | 'map' | 'zaak' | 'labels' | 'agenda_herinnering';
  veld: string;
  waarde: unknown;
  uitleg: { uk: string; nl: string };
}

interface BestandEvaluatieContext {
  bestandId: string;
  naam: string;
  bron: string;
  soort: string;
  sha256: string;
  categorieId: string | null;
  belangrijkheid: string;
  bedragCenten: number | null;
  uitersteDatum: string | null;
  instelling: string;
}

function rijNaarRegel(r: Record<string, any>): CloudSlimmeAutomatisering & { stand: string; bevestigingVereist: boolean } {
  const uitvoerModus: 'automatisch' | 'bevestiging_vereist' =
    str(r.uitvoer_modus) === 'bevestiging_vereist' ? 'bevestiging_vereist' : 'automatisch';
  return {
    id: String(r.id),
    naam: str(r.naam, 160),
    actief: Boolean(r.actief),
    stand: str(r.stand || (r.actief ? 'actief' : 'gepauzeerd')),
    uitvoerModus,
    bevestigingVereist: uitvoerModus === 'bevestiging_vereist',
    voorwaarden: (r.voorwaarden && typeof r.voorwaarden === 'object' ? r.voorwaarden : {}) as CloudAutomatiseringVoorwaarden,
    acties: (r.acties && typeof r.acties === 'object' ? r.acties : {}) as CloudAutomatiseringActies,
    laatstUitgevoerdOp: r.laatst_uitgevoerd_op ? isoOfNu(r.laatst_uitgevoerd_op) : null,
    aantalUitvoeringen: Number(r.uitvoeringen_aantal || 0),
    aangemaaktOp: isoOfNu(r.aangemaakt_op),
    bijgewerktOp: isoOfNu(r.bijgewerkt_op),
  };
}

async function leesBestandEvaluatieContext(lade: Lade, bestandId: string): Promise<BestandEvaluatieContext | null> {
  const res = await cloudSql<Record<string, any>>(
    lade,
    `SELECT b.id, b.naam, b.bron, b.soort, b.sha256, b.categorie_id AS meta_cat,
            b.belangrijkheid AS meta_belang, b.bedrag_centen AS meta_bedrag,
            to_char(b.vervaldatum, 'YYYY-MM-DD') AS meta_verval,
            h.categorie_id AS herk_cat, h.belangrijkheid AS herk_belang,
            h.bedrag_centen AS herk_bedrag, to_char(h.uiterste_datum, 'YYYY-MM-DD') AS herk_uiterste,
            h.verzegeld_velden
       FROM app.cloud_bestanden_meta b
       LEFT JOIN app.cloud_herkenning h
         ON h.bestand_id = b.id AND h.user_id = b.user_id AND h.ruimte = b.ruimte
      WHERE b.user_id = $1 AND b.ruimte = $2 AND b.id = $3 AND b.verwijderd_op IS NULL
      LIMIT 1`,
    [lade.userId, lade.ruimte, bestandId],
    { lezen: true },
  );
  const r = res.rows[0];
  if (!r) return null;

  let instelling = '';
  if (r.verzegeld_velden) {
    const open = await ontzegelCloudVeld(lade, 'cloud_herkenning', str(r.verzegeld_velden, 65_536), bestandId, 'velden').catch(() => '');
    if (open) {
      try {
        const parsed = JSON.parse(open) as { instelling?: string };
        instelling = str(parsed.instelling, 200);
      } catch {
        instelling = '';
      }
    }
  }

  const bedragRauw = r.herk_bedrag ?? r.meta_bedrag;
  return {
    bestandId,
    naam: str(r.naam, 240),
    bron: str(r.bron, 64) || 'eigen',
    soort: str(r.soort, 32) || 'document',
    sha256: str(r.sha256, 64),
    categorieId: str(r.herk_cat || r.meta_cat, 64) || null,
    belangrijkheid: str(r.herk_belang || r.meta_belang, 24) || 'gewoon',
    bedragCenten: bedragRauw !== null && bedragRauw !== undefined ? Number(bedragRauw) : null,
    uitersteDatum: str(r.herk_uiterste || r.meta_verval, 16) || null,
    instelling,
  };
}

function evalueerVoorwaarden(ctx: BestandEvaluatieContext, vwRauw: Record<string, unknown>): boolean {
  const bronVw = str(vwRauw.bron, 32);
  if (bronVw && bronVw !== 'alle' && ctx.bron !== bronVw) return false;

  const soortVw = str(vwRauw.soort, 32);
  if (soortVw && soortVw !== 'alle' && ctx.soort !== soortVw) return false;

  const catVw = str(vwRauw.categorieId, 64);
  if (catVw && ctx.categorieId !== catVw) return false;

  const instVw = str(vwRauw.instellingBevat || vwRauw.instelling, 120).toLowerCase();
  if (instVw) {
    const hooiberg = `${ctx.instelling} ${ctx.naam}`.toLowerCase();
    if (!hooiberg.includes(instVw)) return false;
  }

  const naamVw = str(vwRauw.naamBevat, 120).toLowerCase();
  if (naamVw && !ctx.naam.toLowerCase().includes(naamVw)) return false;

  if (vwRauw.bedragMinCenten !== undefined && vwRauw.bedragMinCenten !== null) {
    const min = Number(vwRauw.bedragMinCenten);
    if (Number.isFinite(min) && (ctx.bedragCenten === null || Math.abs(ctx.bedragCenten) < min)) {
      return false;
    }
  }

  if (Array.isArray(vwRauw.belangrijkheidIn) && vwRauw.belangrijkheidIn.length > 0) {
    const lijst = vwRauw.belangrijkheidIn.map((x) => str(x, 24));
    if (!lijst.includes(ctx.belangrijkheid)) return false;
  }

  if (vwRauw.heeftTermijn === true && !ctx.uitersteDatum) return false;
  if (vwRauw.heeftTermijn === false && ctx.uitersteDatum) return false;

  return true;
}

function berekenGeplandeWijzigingen(ctx: BestandEvaluatieContext, actiesRauw: Record<string, unknown>): GeplandeAutomatiseringWijziging[] {
  const uit: GeplandeAutomatiseringWijziging[] = [];
  const zetCat = str(actiesRauw.zetCategorieId || actiesRauw.categorieId, 64);
  if (zetCat) {
    uit.push({
      soort: 'categorie',
      veld: 'categorieId',
      waarde: zetCat,
      uitleg: {
        uk: `Призначити життєву категорію «${zetCat}» для файла «${ctx.naam}».`,
        nl: `Levenscategorie «${zetCat}» toewijzen aan bestand «${ctx.naam}».`,
      },
    });
  }

  const doelMap = str(actiesRauw.verplaatsNaarMapId || actiesRauw.mapId, 200);
  if (doelMap) {
    uit.push({
      soort: 'map',
      veld: 'mapId',
      waarde: doelMap,
      uitleg: {
        uk: `Перемістити файл «${ctx.naam}» у вибрану папку (${doelMap}).`,
        nl: `Bestand «${ctx.naam}» verplaatsen naar de gekozen map (${doelMap}).`,
      },
    });
  }

  const doelZaak = str(actiesRauw.plaatsInZaakId || actiesRauw.zaakId, 64);
  if (doelZaak && UUID_RE.test(doelZaak)) {
    uit.push({
      soort: 'zaak',
      veld: 'zaakId',
      waarde: doelZaak,
      uitleg: {
        uk: `Прив’язати файл «${ctx.naam}» до Справи (${doelZaak}).`,
        nl: `Bestand «${ctx.naam}» koppelen aan Zaak (${doelZaak}).`,
      },
    });
  }

  if (Array.isArray(actiesRauw.voegTagsToe) && actiesRauw.voegTagsToe.length > 0) {
    const tags = actiesRauw.voegTagsToe.map((t) => str(t, 48)).filter(Boolean);
    if (tags.length > 0) {
      uit.push({
        soort: 'labels',
        veld: 'tags',
        waarde: tags,
        uitleg: {
          uk: `Додати мітки: ${tags.join(', ')}.`,
          nl: `Labels toevoegen: ${tags.join(', ')}.`,
        },
      });
    }
  }

  if (actiesRauw.maakAgendaHerinneringDagenVoor !== undefined && actiesRauw.maakAgendaHerinneringDagenVoor !== null) {
    const dagen = Math.max(0, Math.min(365, Math.trunc(Number(actiesRauw.maakAgendaHerinneringDagenVoor) || 0)));
    uit.push({
      soort: 'agenda_herinnering',
      veld: 'maakAgendaHerinneringDagenVoor',
      waarde: dagen,
      uitleg: {
        uk: `Створити нагадування за ${dagen} дн. до кінцевого строку документа.`,
        nl: `Herinnering aanmaken ${dagen} dag(en) vóór de vervaldatum van het document.`,
      },
    });
  }

  return uit;
}

async function pasGeplandeActiesToe(
  lade: Lade,
  ctx: BestandEvaluatieContext,
  actiesRauw: Record<string, unknown>,
): Promise<void> {
  const zetCat = str(actiesRauw.zetCategorieId || actiesRauw.categorieId, 64) || undefined;
  let doelMap: string | undefined;
  const mapKandidaat = str(actiesRauw.verplaatsNaarMapId || actiesRauw.mapId, 200);
  if (mapKandidaat) {
    const [mRauw] = await db.get<Record<string, any>>('cloud_mappen_v1', [mapKandidaat]).catch(() => [null]);
    if (mRauw && hoortBij(mRauw as any, lade)) doelMap = mapKandidaat;
  }

  let doelZaak: string | undefined;
  const zaakKandidaat = str(actiesRauw.plaatsInZaakId || actiesRauw.zaakId, 64);
  if (zaakKandidaat && UUID_RE.test(zaakKandidaat)) {
    const zCheck = await cloudSql(
      lade,
      `SELECT id FROM app.cloud_zaken WHERE id = $1::uuid AND user_id = $2 AND ruimte = $3 LIMIT 1`,
      [zaakKandidaat, lade.userId, lade.ruimte],
      { lezen: true },
    );
    if (zCheck.rows[0]) doelZaak = zaakKandidaat;
  }

  const tagsToevoegen = Array.isArray(actiesRauw.voegTagsToe)
    ? actiesRauw.voegTagsToe.map((t) => str(t, 48)).filter(Boolean)
    : undefined;

  await pasCloudBestandOrganisatieToe(lade, ctx.bestandId, {
    ...(zetCat ? { categorieId: zetCat } : {}),
    ...(doelMap ? { mapId: doelMap } : {}),
    ...(doelZaak ? { zaakId: doelZaak } : {}),
    ...(tagsToevoegen && tagsToevoegen.length ? { tagsToevoegen } : {}),
  });

  if (doelZaak) {
    await cloudSql(
      lade,
      `INSERT INTO app.cloud_zaak_koppelingen (zaak_id, user_id, ruimte, bron_soort, bron_id, rol, titel_hint)
       VALUES ($1::uuid, $2, $3, 'cloud_bestand', $4, 'automatisering', $5)
       ON CONFLICT (zaak_id, bron_soort, bron_id) DO NOTHING`,
      [doelZaak, lade.userId, lade.ruimte, ctx.bestandId, ctx.naam],
    );
  }
}

/**
 * Оцінює активні правила автоматизації після розпізнавання документа зі суворим захистом від повторних циклів за (regelId, sha256).
 */
export async function evalueerActieveAutomatiseringenVoorBestand(lade: Lade, bestandId: string): Promise<void> {
  const ctx = await leesBestandEvaluatieContext(lade, bestandId);
  if (!ctx) return;

  const regelsRes = await cloudSql<Record<string, any>>(
    lade,
    `SELECT * FROM app.cloud_slimme_automatiseringen
      WHERE user_id = $1 AND ruimte = $2 AND actief = true AND stand = 'actief'
      ORDER BY prioriteit ASC, aangemaakt_op ASC
      LIMIT 50`,
    [lade.userId, lade.ruimte],
    { lezen: true },
  );

  for (const r of regelsRes.rows) {
    const regelId = String(r.id);
    const vw = r.voorwaarden && typeof r.voorwaarden === 'object' ? (r.voorwaarden as Record<string, unknown>) : {};
    const acties = r.acties && typeof r.acties === 'object' ? (r.acties as Record<string, unknown>) : {};
    if (!evalueerVoorwaarden(ctx, vw)) continue;

    const gepland = berekenGeplandeWijzigingen(ctx, acties);
    if (gepland.length === 0) continue;

    // Захист від повторного циклу на тій самій парі (regelId, sha256 / bestandId)!
    const eerder = await cloudSql<{ id: string }>(
      lade,
      `SELECT id::text AS id FROM app.cloud_automatisering_runs
        WHERE user_id = $1 AND ruimte = $2 AND regel_id = $3::uuid AND proef = false
          AND resultaat IN ('uitgevoerd', 'voorgesteld')
          AND (bestand_id = $4 OR ($5 <> '' AND details->>'sha256' = $5))
        LIMIT 1`,
      [lade.userId, lade.ruimte, regelId, bestandId, ctx.sha256],
      { lezen: true },
    );
    if (eerder.rows[0]) continue;

    if (str(r.uitvoer_modus) === 'bevestiging_vereist') {
      await cloudSql(
        lade,
        `INSERT INTO app.cloud_automatisering_runs (
           regel_id, user_id, ruimte, proef, bestand_id, getroffen_bestand_ids, resultaat, details
         ) VALUES ($1::uuid, $2, $3, false, $4, ARRAY[$4]::text[], 'voorgesteld', $5::jsonb)`,
        [regelId, lade.userId, lade.ruimte, bestandId, jsonbTekst({ sha256: ctx.sha256, geplandeWijzigingen: gepland })],
      );
      await metLade(lade, 'cloud', () =>
        meld(
          lade.userId,
          'cloud_automatisering_besluit',
          'Правило автоматизації Хмари очікує підтвердження',
          `Правило «${str(r.naam, 120)}» підготувало дії для файла «${ctx.naam}».`,
          `https://${SERVICE_HOSTS.cloud}/automatiseringen`,
        ),
      ).catch(() => undefined);
    } else {
      await pasGeplandeActiesToe(lade, ctx, acties);
      await cloudSql(
        lade,
        `INSERT INTO app.cloud_automatisering_runs (
           regel_id, user_id, ruimte, proef, bestand_id, getroffen_bestand_ids, resultaat, details
         ) VALUES ($1::uuid, $2, $3, false, $4, ARRAY[$4]::text[], 'uitgevoerd', $5::jsonb)`,
        [regelId, lade.userId, lade.ruimte, bestandId, jsonbTekst({ sha256: ctx.sha256, geplandeWijzigingen: gepland })],
      );
      await cloudSql(
        lade,
        `UPDATE app.cloud_slimme_automatiseringen
            SET uitvoeringen_aantal = uitvoeringen_aantal + 1,
                laatst_uitgevoerd_op = now(),
                laatst_status = 'uitgevoerd',
                bijgewerkt_op = now()
          WHERE id = $1::uuid AND user_id = $2 AND ruimte = $3`,
        [regelId, lade.userId, lade.ruimte],
      );
      await noteerCloudGebeurtenis(lade, {
        actie: 'owner.cloud.automatisering.uitgevoerd',
        categorie: 'automatisering',
        uitvoerderSoort: 'automatisering',
        uitvoerderLabel: str(r.naam, 160),
        doelSoort: 'bestand',
        doelId: bestandId,
        doelNaam: ctx.naam,
        details: { regelId, aantalWijzigingen: gepland.length },
      });
    }
  }
}

export function cloudAutomatiseringenRoutes(
  requireSession: RequireSession,
  opties: { vlagAan?: (u: { id: string }) => Promise<boolean> } = {},
): Record<string, RouterMiddleware[]> {
  const handler: RouterMiddleware = async (ctx: Ctx): Promise<Resp> => {
    const auth = await requireSession(ctx.event, ctx.body);
    if ('errorCode' in auth) return error(auth.errorCode, auth.errorCode === 'UNAUTHENTICATED' ? 401 : 403);
    if (auth.service !== 'cloud' && auth.service !== 'hub') return error('SERVICE_SESSION_MISMATCH', 403);
    if (auth.user.status !== 'approved' && auth.user.role !== 'owner') return error('ACCOUNT_NOT_APPROVED', 403);
    if (opties.vlagAan && !(await opties.vlagAan(auth.user))) return error('NIET_BESCHIKBAAR', 404);

    const d = bodyOf(ctx.body);
    const actie = str(d.actie || 'lijst', 48).toLowerCase();
    const isLezen = actie === 'lijst' || actie === 'geschiedenis' || actie === 'proef';
    const weigering = controleerCloudVerzoekRechten(auth.user, d, !isLezen);
    if (weigering) return weigering;

    const lade = ladeOf(auth.user.id);

    try {
      if (actie === 'lijst') {
        const res = await cloudSql<Record<string, any>>(
          lade,
          `SELECT * FROM app.cloud_slimme_automatiseringen
            WHERE user_id = $1 AND ruimte = $2
            ORDER BY prioriteit ASC, aangemaakt_op DESC
            LIMIT 100`,
          [lade.userId, lade.ruimte],
          { lezen: true },
        );
        const regels = res.rows.map(rijNaarRegel);
        return json({ ok: true, regels, automatiseringen: regels });
      }

      if (actie === 'geschiedenis') {
        const regelFilter = str(d.regelId, 64);
        const params: unknown[] = [lade.userId, lade.ruimte];
        let extra = '';
        if (regelFilter && UUID_RE.test(regelFilter)) {
          params.push(regelFilter);
          extra = ` AND r.regel_id = $3::uuid`;
        }
        const res = await cloudSql<Record<string, any>>(
          lade,
          `SELECT r.*, a.naam AS regel_naam
             FROM app.cloud_automatisering_runs r
             LEFT JOIN app.cloud_slimme_automatiseringen a
               ON a.id = r.regel_id AND a.user_id = r.user_id AND a.ruimte = r.ruimte
            WHERE r.user_id = $1 AND r.ruimte = $2${extra}
            ORDER BY r.aangemaakt_op DESC, r.id DESC
            LIMIT 100`,
          params,
          { lezen: true },
        );
        const runs = res.rows.map((r) => ({
          id: String(r.id),
          regelId: String(r.regel_id),
          regelNaam: str(r.regel_naam, 160),
          proef: Boolean(r.proef),
          bestandId: r.bestand_id ? str(r.bestand_id, 200) : null,
          resultaat: str(r.resultaat, 32),
          geplandeWijzigingen: Array.isArray(r.details?.geplandeWijzigingen) ? r.details.geplandeWijzigingen : [],
          uitgevoerdOp: isoOfNu(r.aangemaakt_op),
        }));
        return json({ ok: true, runs, geschiedenis: runs });
      }

      if (actie === 'proef') {
        // СУВОРА ГАРАНТІЯ ЧИСТОТИ (L2-063): під час дії 'proef' ЗАБОРОНЕНО виконувати будь-які записи у БД чи на диск!
        const bestandId = str(d.bestandId, 200);
        if (!bestandId) return error('BESTAND_ONBEKEND', 400);
        const evalCtx = await leesBestandEvaluatieContext(lade, bestandId);
        if (!evalCtx) return error('BESTAND_ONBEKEND', 404);

        let vw: Record<string, unknown> = {};
        let actiesObj: Record<string, unknown> = {};
        const regelIdIn = str(d.regelId || d.id, 64);

        if (d.regel && typeof d.regel === 'object') {
          const rObj = d.regel as Record<string, unknown>;
          vw = rObj.voorwaarden && typeof rObj.voorwaarden === 'object' ? (rObj.voorwaarden as Record<string, unknown>) : {};
          actiesObj = rObj.acties && typeof rObj.acties === 'object' ? (rObj.acties as Record<string, unknown>) : {};
        } else if (regelIdIn && UUID_RE.test(regelIdIn)) {
          const rRes = await cloudSql<Record<string, any>>(
            lade,
            `SELECT voorwaarden, acties FROM app.cloud_slimme_automatiseringen WHERE id = $1::uuid AND user_id = $2 AND ruimte = $3 LIMIT 1`,
            [regelIdIn, lade.userId, lade.ruimte],
            { lezen: true },
          );
          if (!rRes.rows[0]) return error('REGEL_ONBEKEND', 404);
          vw = rRes.rows[0].voorwaarden || {};
          actiesObj = rRes.rows[0].acties || {};
        } else {
          vw = d.voorwaarden && typeof d.voorwaarden === 'object' ? (d.voorwaarden as Record<string, unknown>) : {};
          actiesObj = d.acties && typeof d.acties === 'object' ? (d.acties as Record<string, unknown>) : {};
        }

        const pastVoorwaarden = evalueerVoorwaarden(evalCtx, vw);
        const geplandeWijzigingen = pastVoorwaarden ? berekenGeplandeWijzigingen(evalCtx, actiesObj) : [];

        return json({
          ok: true,
          proef: true,
          pastVoorwaarden,
          bestandId,
          geplandeWijzigingen,
          geplandeActies: geplandeWijzigingen,
          run: {
            proef: true,
            bestandId,
            pastVoorwaarden,
            geplandeWijzigingen,
          },
        });
      }

      if (actie === 'bewaar') {
        const naam = str(d.naam, 160);
        if (naam.length < 2) return error('REGEL_NAAM_VEREIST', 400);
        const beschrijving = str(d.beschrijving, 600);
        const actief = d.actief !== false;
        const stand = actief ? 'actief' : 'gepauzeerd';
        const uitvoerModus =
          str(d.uitvoerModus) === 'bevestiging_vereist' || d.bevestigingVereist === true
            ? 'bevestiging_vereist'
            : 'automatisch';
        const voorwaarden = d.voorwaarden && typeof d.voorwaarden === 'object' && !Array.isArray(d.voorwaarden) ? d.voorwaarden : {};
        const acties = d.acties && typeof d.acties === 'object' && !Array.isArray(d.acties) ? d.acties : {};
        const prioriteit = Math.max(1, Math.min(10_000, Math.trunc(Number(d.prioriteit) || 100)));

        const idIn = str(d.id, 64);
        let opgeslagenRij: Record<string, any>;
        if (idIn && UUID_RE.test(idIn)) {
          const upd = await cloudSql<Record<string, any>>(
            lade,
            `UPDATE app.cloud_slimme_automatiseringen
                SET naam = $4, beschrijving = $5, actief = $6, stand = $7, uitvoer_modus = $8,
                    voorwaarden = $9::jsonb, acties = $10::jsonb, prioriteit = $11, bijgewerkt_op = now()
              WHERE id = $1::uuid AND user_id = $2 AND ruimte = $3
              RETURNING *`,
            [idIn, lade.userId, lade.ruimte, naam, beschrijving, actief, stand, uitvoerModus, jsonbTekst(voorwaarden), jsonbTekst(acties), prioriteit],
          );
          if (!upd.rows[0]) return error('REGEL_ONBEKEND', 404);
          opgeslagenRij = upd.rows[0];
        } else {
          const ins = await cloudSql<Record<string, any>>(
            lade,
            `INSERT INTO app.cloud_slimme_automatiseringen (
               user_id, ruimte, naam, beschrijving, actief, stand, uitvoer_modus, voorwaarden, acties, prioriteit
             ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10)
             RETURNING *`,
            [lade.userId, lade.ruimte, naam, beschrijving, actief, stand, uitvoerModus, jsonbTekst(voorwaarden), jsonbTekst(acties), prioriteit],
          );
          opgeslagenRij = ins.rows[0];
        }

        const regel = rijNaarRegel(opgeslagenRij);
        await noteerCloudGebeurtenis(lade, {
          actie: 'owner.cloud.automatisering.opgeslagen',
          categorie: 'automatisering',
          doelSoort: 'automatisering',
          doelId: regel.id,
          doelNaam: regel.naam,
          details: { actief: regel.actief, uitvoerModus },
          naarBeheerJournaal: true,
        });
        return json({ ok: true, id: regel.id, regel });
      }

      if (actie === 'schakel') {
        const id = str(d.id || d.regelId, 64);
        if (!UUID_RE.test(id)) return error('REGEL_ONBEKEND', 400);
        const actief = Boolean(d.actief);
        const stand = actief ? 'actief' : 'gepauzeerd';
        const upd = await cloudSql<Record<string, any>>(
          lade,
          `UPDATE app.cloud_slimme_automatiseringen
              SET actief = $4, stand = $5, bijgewerkt_op = now()
            WHERE id = $1::uuid AND user_id = $2 AND ruimte = $3
            RETURNING *`,
          [id, lade.userId, lade.ruimte, actief, stand],
        );
        if (!upd.rows[0]) return error('REGEL_ONBEKEND', 404);
        const regel = rijNaarRegel(upd.rows[0]);
        await noteerCloudGebeurtenis(lade, {
          actie: 'owner.cloud.automatisering.opgeslagen',
          categorie: 'automatisering',
          doelSoort: 'automatisering',
          doelId: regel.id,
          doelNaam: regel.naam,
          details: { actief },
          naarBeheerJournaal: true,
        });
        return json({ ok: true, id: regel.id, regel });
      }

      if (actie === 'verwijder') {
        const id = str(d.id || d.regelId, 64);
        if (!UUID_RE.test(id)) return error('REGEL_ONBEKEND', 400);
        await cloudSql(
          lade,
          `DELETE FROM app.cloud_slimme_automatiseringen WHERE id = $1::uuid AND user_id = $2 AND ruimte = $3`,
          [id, lade.userId, lade.ruimte],
        );
        return json({ ok: true, verwijderd: id });
      }

      if (actie === 'bevestig-run') {
        const regelId = str(d.regelId || d.id, 64);
        const bestandId = str(d.bestandId, 200);
        if (!UUID_RE.test(regelId) || !bestandId) return error('RUN_INVOER_ONGELDIG', 400);

        const rRes = await cloudSql<Record<string, any>>(
          lade,
          `SELECT * FROM app.cloud_slimme_automatiseringen WHERE id = $1::uuid AND user_id = $2 AND ruimte = $3 LIMIT 1`,
          [regelId, lade.userId, lade.ruimte],
          { lezen: true },
        );
        const r = rRes.rows[0];
        if (!r) return error('REGEL_ONBEKEND', 404);
        if (!r.actief) return error('REGEL_GEPAUZEERD', 409);

        const evalCtx = await leesBestandEvaluatieContext(lade, bestandId);
        if (!evalCtx) return error('BESTAND_ONBEKEND', 404);

        // Захист від повторного циклу за (regelId, sha256 / bestandId) (L2-064)!
        const alUitgevoerd = await cloudSql<{ id: string }>(
          lade,
          `SELECT id::text AS id FROM app.cloud_automatisering_runs
            WHERE user_id = $1 AND ruimte = $2 AND regel_id = $3::uuid AND proef = false
              AND resultaat = 'uitgevoerd'
              AND (bestand_id = $4 OR ($5 <> '' AND details->>'sha256' = $5))
            LIMIT 1`,
          [lade.userId, lade.ruimte, regelId, bestandId, evalCtx.sha256],
          { lezen: true },
        );
        if (alUitgevoerd.rows[0]) {
          return json({ ok: true, overgeslagen: true, reden: 'REEDS_UITGEVOERD_VOOR_SHA256' });
        }

        const actiesObj = r.acties && typeof r.acties === 'object' ? (r.acties as Record<string, unknown>) : {};
        const gepland = berekenGeplandeWijzigingen(evalCtx, actiesObj);
        await pasGeplandeActiesToe(lade, evalCtx, actiesObj);

        const runIns = await cloudSql<{ id: string }>(
          lade,
          `INSERT INTO app.cloud_automatisering_runs (
             regel_id, user_id, ruimte, proef, bestand_id, getroffen_bestand_ids, resultaat, details
           ) VALUES ($1::uuid, $2, $3, false, $4, ARRAY[$4]::text[], 'uitgevoerd', $5::jsonb)
           RETURNING id`,
          [regelId, lade.userId, lade.ruimte, bestandId, jsonbTekst({ sha256: evalCtx.sha256, geplandeWijzigingen: gepland })],
        );

        await cloudSql(
          lade,
          `UPDATE app.cloud_slimme_automatiseringen
              SET uitvoeringen_aantal = uitvoeringen_aantal + 1,
                  laatst_uitgevoerd_op = now(),
                  laatst_status = 'uitgevoerd',
                  bijgewerkt_op = now()
            WHERE id = $1::uuid AND user_id = $2 AND ruimte = $3`,
          [regelId, lade.userId, lade.ruimte],
        );

        await noteerCloudGebeurtenis(lade, {
          actie: 'owner.cloud.automatisering.uitgevoerd',
          categorie: 'automatisering',
          uitvoerderSoort: 'automatisering',
          uitvoerderLabel: str(r.naam, 160),
          doelSoort: 'bestand',
          doelId: bestandId,
          doelNaam: evalCtx.naam,
          details: { regelId, bevestigdDoorMens: true },
          naarBeheerJournaal: true,
        });

        return json({
          ok: true,
          runId: String(runIns.rows[0].id),
          resultaat: 'uitgevoerd',
          geplandeWijzigingen: gepland,
        });
      }

      return error('ACTIE_ONGELDIG', 400);
    } catch (err) {
      if (isCloudSleutelGeslotenFout(err)) return sleutelkluisGeslotenAntwoord();
      return vnextFoutAntwoord('cloud-automatiseringen', err);
    }
  };

  return {
    'POST /api/owner/cloud/vnext/automatiseringen-slim': [handler],
  };
}
