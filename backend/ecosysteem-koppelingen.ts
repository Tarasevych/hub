/**
 * Міжслужбовий граф зв'язків (`app.ecosysteem_koppelingen`, міграція 0362) та спільний `inLade`.
 * Працює строго під RLS (`app.user_id` + `app.ruimte`) і за замовчуванням вимкнений прапорцем `ecosysteem-koppelingen-v1`.
 *
 * Graaf van ecosysteemkoppelingen (`app.ecosysteem_koppelingen`, migratie 0362) en gedeelde `inLade`.
 * Werkt strikt onder RLS (`app.user_id` + `app.ruimte`) en staat standaard uit achter vlag `ecosysteem-koppelingen-v1`.
 */
import { createHash } from 'node:crypto';
import { error, json, rateLimit } from '../server/platform';
import type { RouterMiddleware } from '../server/platform/router';
import { alsGebruiker } from './ai-toestemmingen';
import { journaalSchrijf, zonderGeheimeSleutels } from './beheer-journaal';
import { gegevensLade } from './ruimte-scheiding';
import { dienstOf, type Lade } from '../shared/ruimte-scheiding';
import {
  bouwMrUri,
  isGeldigeRelatie,
  mrUriNaarRoute,
  parseMrUri,
  type EcosysteemRelatie,
  type EcosysteemRuimte,
  type EcosysteemUriDelen,
} from '../shared/ecosysteem-uri';

export const ECOSYSTEEM_KOPPELINGEN_VLAG = 'ecosysteem-koppelingen-v1';

type Q = Parameters<Parameters<typeof alsGebruiker>[1]>[0];

type SessieUitkomst =
  | { user: { id: string; status: string; role?: string | null }; service: string }
  | { errorCode: string };

export class EcosysteemKoppelingFout extends Error {
  constructor(
    public code: string,
    public status = 400,
    bericht?: string,
  ) {
    super(bericht ?? code);
  }
}

let testVlagOverride: ((userId: string) => Promise<boolean> | boolean) | null = null;

export function zetEcosysteemKoppelingenVlagVoorTest(
  fn: ((userId: string) => Promise<boolean> | boolean) | null,
): void {
  testVlagOverride = fn;
}

export async function isEcosysteemKoppelingenAan(userId: string): Promise<boolean> {
  if (!userId) return false;
  if (testVlagOverride) {
    try {
      return Boolean(await testVlagOverride(userId));
    } catch {
      return false;
    }
  }
  try {
    const { berekenen } = await import('./vlaggen');
    return (await berekenen({ id: userId } as never, [ECOSYSTEEM_KOPPELINGEN_VLAG]))[0]?.value === true;
  } catch {
    return false;
  }
}

/**
 * Спільний контекст виконання запитів у межах (user_id, ruimte).
 * Встановлює `app.user_id` (через `alsGebruiker`) і `app.ruimte` (set_config LOCAL).
 */
export async function inLade<T>(
  lade: Pick<Lade, 'userId' | 'ruimte'>,
  werk: (q: Q) => Promise<T>,
): Promise<T> {
  if (!lade?.userId) throw new EcosysteemKoppelingFout('GEEN_GEBRUIKER', 403);
  if (lade.ruimte !== 'prive' && lade.ruimte !== 'technisch') {
    throw new EcosysteemKoppelingFout('RUIMTE_ONGELDIG', 400);
  }
  return alsGebruiker(lade.userId, async (q) => {
    await q("SELECT set_config('app.ruimte', $1, true)", [lade.ruimte]);
    return werk(q);
  });
}

export interface EcosysteemKoppelingRij {
  id: string;
  userId: string;
  ruimte: EcosysteemRuimte;
  bronUri: string;
  bronDienst: string;
  bronSoort: string;
  bronId: string;
  doelUri: string;
  doelDienst: string;
  doelSoort: string;
  doelId: string;
  relatie: EcosysteemRelatie;
  titel: string;
  metadata: Record<string, unknown>;
  idempotentieSleutel: string;
  aangemaaktOp: string;
  bijgewerktOp: string;
}

export interface EcosysteemKoppelingItem extends EcosysteemKoppelingRij {
  richting: 'uitgaand' | 'inkomend';
  tegenpartijUri: string;
  tegenpartijDienst: string;
  tegenpartijSoort: string;
  tegenpartijId: string;
  route: string | null;
}

export interface UriReferentie {
  uri?: string;
  dienst?: string;
  soort?: string;
  id?: string;
}

export interface RegistreerKoppelingParams {
  bron?: UriReferentie;
  doel?: UriReferentie;
  bronUri?: string;
  doelUri?: string;
  relatie: EcosysteemRelatie | string;
  titel?: string;
  metadata?: Record<string, unknown>;
  idempotentieSleutel?: string;
}

function losUriOp(ruimte: EcosysteemRuimte, ref?: UriReferentie, fallbackUri?: string): { uri: string; delen: EcosysteemUriDelen } {
  const ruweUri = typeof ref?.uri === 'string' && ref.uri.trim() ? ref.uri.trim() : (typeof fallbackUri === 'string' && fallbackUri.trim() ? fallbackUri.trim() : '');
  if (ruweUri) {
    const delen = parseMrUri(ruweUri);
    if (!delen) throw new EcosysteemKoppelingFout('MR_URI_ONGELDIG', 400);
    if (delen.ruimte !== ruimte) {
      throw new EcosysteemKoppelingFout('RUIMTE_KRUIS_WEIGERING', 403);
    }
    return { uri: ruweUri, delen };
  }
  const dienst = typeof ref?.dienst === 'string' ? ref.dienst.trim().toLowerCase() : '';
  const soort = typeof ref?.soort === 'string' ? ref.soort.trim().toLowerCase() : '';
  const id = typeof ref?.id === 'string' ? ref.id.trim() : '';
  try {
    const uri = bouwMrUri({ ruimte, dienst, soort, id });
    const delen = parseMrUri(uri);
    if (!delen) throw new EcosysteemKoppelingFout('MR_URI_ONGELDIG', 400);
    return { uri, delen };
  } catch {
    throw new EcosysteemKoppelingFout('MR_URI_ONGELDIG', 400);
  }
}

function maakIdempotentieSleutel(bronUri: string, doelUri: string, relatie: string, expliciet?: string): string {
  const schoon = typeof expliciet === 'string' ? expliciet.trim() : '';
  if (schoon && schoon.length <= 200) return schoon;
  const basis = `${bronUri}|${doelUri}|${relatie}`;
  if (basis.length <= 200) return basis;
  return `h:${createHash('sha256').update(basis).digest('hex').slice(0, 48)}`;
}

function maakMetadata(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const schoon = zonderGeheimeSleutels(raw);
  if (!schoon || typeof schoon !== 'object' || Array.isArray(schoon)) return {};
  const tekst = JSON.stringify(schoon);
  if (tekst.length > 4000) return {};
  return schoon as Record<string, unknown>;
}

function naarRij(r: Record<string, unknown>): EcosysteemKoppelingRij {
  return {
    id: String(r.id),
    userId: String(r.user_id),
    ruimte: r.ruimte === 'technisch' ? 'technisch' : 'prive',
    bronUri: String(r.bron_uri),
    bronDienst: String(r.bron_dienst),
    bronSoort: String(r.bron_soort),
    bronId: String(r.bron_id),
    doelUri: String(r.doel_uri),
    doelDienst: String(r.doel_dienst),
    doelSoort: String(r.doel_soort),
    doelId: String(r.doel_id),
    relatie: (isGeldigeRelatie(r.relatie) ? r.relatie : 'gekoppeld_met'),
    titel: String(r.titel ?? ''),
    metadata: (r.metadata && typeof r.metadata === 'object' && !Array.isArray(r.metadata) ? r.metadata : {}) as Record<string, unknown>,
    idempotentieSleutel: String(r.idempotentie_sleutel ?? ''),
    aangemaaktOp: r.aangemaakt_op instanceof Date ? r.aangemaakt_op.toISOString() : String(r.aangemaakt_op ?? ''),
    bijgewerktOp: r.bijgewerkt_op instanceof Date ? r.bijgewerkt_op.toISOString() : String(r.bijgewerkt_op ?? ''),
  };
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function registreerEcosysteemKoppeling(
  lade: Pick<Lade, 'userId' | 'ruimte'>,
  params: RegistreerKoppelingParams,
): Promise<EcosysteemKoppelingRij> {
  if (!isGeldigeRelatie(params.relatie)) {
    throw new EcosysteemKoppelingFout('RELATIE_ONGELDIG', 400);
  }
  const bron = losUriOp(lade.ruimte, params.bron, params.bronUri);
  const doel = losUriOp(lade.ruimte, params.doel, params.doelUri);
  if (bron.uri === doel.uri) {
    throw new EcosysteemKoppelingFout('ZELFLUS_NIET_TOEGESTAAN', 400);
  }
  const titel = typeof params.titel === 'string' ? params.titel.trim().slice(0, 300) : '';
  const metadata = maakMetadata(params.metadata);
  const sleutel = maakIdempotentieSleutel(bron.uri, doel.uri, params.relatie, params.idempotentieSleutel);

  return inLade(lade, async (q) => {
    const bestaandOpSleutel = await q(
      `SELECT * FROM app.ecosysteem_koppelingen
       WHERE user_id = $1 AND ruimte = $2 AND idempotentie_sleutel = $3
       LIMIT 1`,
      [lade.userId, lade.ruimte, sleutel],
    );
    if (bestaandOpSleutel.rows[0]) {
      const huidigeRij = bestaandOpSleutel.rows[0] as Record<string, unknown>;
      if (titel !== '' || Object.keys(metadata).length > 0) {
        const bijgewerkt = await q(
          `UPDATE app.ecosysteem_koppelingen
           SET titel = CASE WHEN $4 <> '' THEN $4 ELSE titel END,
               metadata = metadata || $5::jsonb,
               bijgewerkt_op = now()
           WHERE id = $1::uuid AND user_id = $2 AND ruimte = $3
           RETURNING *`,
          [huidigeRij.id, lade.userId, lade.ruimte, titel, JSON.stringify(metadata)],
        );
        if (bijgewerkt.rows[0]) return naarRij(bijgewerkt.rows[0]);
      }
      return naarRij(huidigeRij);
    }

    await q('SAVEPOINT ecosysteem_koppeling_ins');
    try {
      const res = await q(
        `INSERT INTO app.ecosysteem_koppelingen (
          user_id, ruimte,
          bron_uri, bron_dienst, bron_soort, bron_id,
          doel_uri, doel_dienst, doel_soort, doel_id,
          relatie, titel, metadata, idempotentie_sleutel
        ) VALUES (
          $1, $2,
          $3, $4, $5, $6,
          $7, $8, $9, $10,
          $11, $12, $13::jsonb, $14
        )
        ON CONFLICT (user_id, ruimte, bron_uri, doel_uri, relatie)
        DO UPDATE SET
          titel = CASE WHEN EXCLUDED.titel <> '' THEN EXCLUDED.titel ELSE app.ecosysteem_koppelingen.titel END,
          metadata = app.ecosysteem_koppelingen.metadata || EXCLUDED.metadata,
          bijgewerkt_op = now()
        RETURNING *`,
        [
          lade.userId, lade.ruimte,
          bron.uri, bron.delen.dienst, bron.delen.soort, bron.delen.id,
          doel.uri, doel.delen.dienst, doel.delen.soort, doel.delen.id,
          params.relatie, titel, JSON.stringify(metadata), sleutel,
        ],
      );
      await q('RELEASE SAVEPOINT ecosysteem_koppeling_ins');
      return naarRij(res.rows[0]);
    } catch (err) {
      await q('ROLLBACK TO SAVEPOINT ecosysteem_koppeling_ins');
      if (err && typeof err === 'object' && (err as { code?: string }).code === '23505') {
        const naConflict = await q(
          `SELECT * FROM app.ecosysteem_koppelingen
           WHERE user_id = $1 AND ruimte = $2 AND idempotentie_sleutel = $3
           LIMIT 1`,
          [lade.userId, lade.ruimte, sleutel],
        );
        if (naConflict.rows[0]) return naarRij(naConflict.rows[0]);
      }
      throw err;
    }
  });
}

export async function lijstEcosysteemKoppelingen(
  lade: Pick<Lade, 'userId' | 'ruimte'>,
  filter: UriReferentie & { limit?: number },
): Promise<{ uri: string; ruimte: EcosysteemRuimte; items: EcosysteemKoppelingItem[] }> {
  const { uri } = losUriOp(lade.ruimte, filter);
  const limit = Math.max(1, Math.min(100, Number(filter.limit) || 50));

  const rijen = await inLade(lade, async (q) => {
    const res = await q(
      `SELECT * FROM app.ecosysteem_koppelingen
       WHERE user_id = $1 AND ruimte = $2 AND (bron_uri = $3 OR doel_uri = $3)
       ORDER BY bijgewerkt_op DESC
       LIMIT $4`,
      [lade.userId, lade.ruimte, uri, limit],
    );
    return res.rows.map(naarRij);
  });

  const items: EcosysteemKoppelingItem[] = rijen.map((rij) => {
    const uitgaand = rij.bronUri === uri;
    const tegenpartijUri = uitgaand ? rij.doelUri : rij.bronUri;
    return {
      ...rij,
      richting: uitgaand ? 'uitgaand' : 'inkomend',
      tegenpartijUri,
      tegenpartijDienst: uitgaand ? rij.doelDienst : rij.bronDienst,
      tegenpartijSoort: uitgaand ? rij.doelSoort : rij.bronSoort,
      tegenpartijId: uitgaand ? rij.doelId : rij.bronId,
      route: mrUriNaarRoute(tegenpartijUri),
    };
  });

  return { uri, ruimte: lade.ruimte, items };
}

export async function verwijderEcosysteemKoppeling(
  lade: Pick<Lade, 'userId' | 'ruimte'>,
  params: { id?: string; bronUri?: string; doelUri?: string; relatie?: string },
): Promise<number> {
  const id = typeof params.id === 'string' ? params.id.trim() : '';
  if (id) {
    if (!UUID_RE.test(id)) {
      throw new EcosysteemKoppelingFout('ID_ONGELDIG', 400);
    }
    return inLade(lade, async (q) => {
      const res = await q(
        `DELETE FROM app.ecosysteem_koppelingen
         WHERE id = $1::uuid AND user_id = $2 AND ruimte = $3`,
        [id, lade.userId, lade.ruimte],
      );
      return res.rowCount ?? 0;
    });
  }
  const bron = parseMrUri(params.bronUri);
  const doel = parseMrUri(params.doelUri);
  if (!bron || !doel || bron.ruimte !== lade.ruimte || doel.ruimte !== lade.ruimte) {
    throw new EcosysteemKoppelingFout('MR_URI_ONGELDIG', 400);
  }
  if (!isGeldigeRelatie(params.relatie)) {
    throw new EcosysteemKoppelingFout('RELATIE_ONGELDIG', 400);
  }
  return inLade(lade, async (q) => {
    const res = await q(
      `DELETE FROM app.ecosysteem_koppelingen
       WHERE user_id = $1 AND ruimte = $2 AND bron_uri = $3 AND doel_uri = $4 AND relatie = $5`,
      [lade.userId, lade.ruimte, params.bronUri!, params.doelUri!, params.relatie!],
    );
    return res.rowCount ?? 0;
  });
}

function dienstVoorRuimteCheck(rawDienst: unknown, fallbackService: string): string {
  const s = typeof rawDienst === 'string' ? rawDienst.trim().toLowerCase() : '';
  if (dienstOf(s)) return s;
  if (s === 'taken' || s === 'tasks') return 'bord';
  if (dienstOf(fallbackService)) return fallbackService;
  return 'bord';
}

export interface EcosysteemKoppelingenRouteOpties {
  requireSession: (event: Record<string, unknown>, body: unknown) => Promise<SessieUitkomst>;
}

export function ecosysteemKoppelingenRoutes(
  requireSession: EcosysteemKoppelingenRouteOpties['requireSession'],
): Record<string, RouterMiddleware[]> {
  async function poort(ctx: { event: Record<string, unknown>; body: unknown }, doelDienst?: string) {
    const auth = await requireSession(ctx.event, ctx.body);
    if ('errorCode' in auth || auth.user.status !== 'approved') {
      return { fout: error('OWNER_APPROVED_SESSION_REQUIRED', 403) };
    }
    if (!(await isEcosysteemKoppelingenAan(auth.user.id))) {
      return { fout: error('ECOSYSTEEM_KOPPELINGEN_UIT', 403) };
    }
    const rl = await rateLimit(`ecosysteem-koppelingen:${auth.user.id}`, 120, 60);
    if (!rl.ok) {
      return { fout: error('RATE_LIMITED', 429) };
    }
    const body = (ctx.body && typeof ctx.body === 'object' ? ctx.body : {}) as Record<string, unknown>;
    const dienst = dienstVoorRuimteCheck(doelDienst ?? body.dienst, auth.service);
    const tabContext = typeof body.tabContext === 'string' ? body.tabContext : null;
    const besluit = await gegevensLade({
      userId: auth.user.id,
      rol: auth.user.role ?? null,
      tabContext,
      dienst,
    });
    if (!besluit.ok) {
      return {
        fout: json({ error: besluit.code, ruimte: 'technisch', uitleg: besluit.uitleg }, 403),
      };
    }
    return { auth, body, lade: besluit.lade, dienst };
  }

  return {
    'POST /api/owner/ecosysteem/koppelingen/lijst': [(async (raw) => {
      const ctx = raw as unknown as { event: Record<string, unknown>; body: unknown };
      const body = (ctx.body && typeof ctx.body === 'object' ? ctx.body : {}) as Record<string, unknown>;
      const uriDelen = parseMrUri(body.uri);
      const doelDienst = uriDelen?.dienst ?? (typeof body.dienst === 'string' ? body.dienst : undefined);
      const p = await poort(ctx, doelDienst);
      if ('fout' in p) return p.fout;
      try {
        const res = await lijstEcosysteemKoppelingen(p.lade, {
          uri: typeof body.uri === 'string' ? body.uri : undefined,
          dienst: typeof body.dienst === 'string' ? body.dienst : undefined,
          soort: typeof body.soort === 'string' ? body.soort : undefined,
          id: typeof body.id === 'string' ? body.id : undefined,
          limit: typeof body.limit === 'number' ? body.limit : undefined,
        });
        return json({ ok: true, ...res });
      } catch (e) {
        if (e instanceof EcosysteemKoppelingFout) return error(e.code, e.status);
        return error('ECOSYSTEEM_LIJST_FOUT', 500);
      }
    }) as RouterMiddleware],

    'POST /api/owner/ecosysteem/koppelingen/toevoegen': [(async (raw) => {
      const ctx = raw as unknown as { event: Record<string, unknown>; body: unknown };
      const body = (ctx.body && typeof ctx.body === 'object' ? ctx.body : {}) as Record<string, unknown>;
      const bronDelen = parseMrUri(body.bronUri);
      const bronObj = (body.bron && typeof body.bron === 'object' ? body.bron : {}) as Record<string, unknown>;
      const doelDienst = bronDelen?.dienst ?? (typeof bronObj.dienst === 'string' ? bronObj.dienst : typeof body.dienst === 'string' ? body.dienst : undefined);
      const p = await poort(ctx, doelDienst);
      if ('fout' in p) return p.fout;

      const doelObj = (body.doel && typeof body.doel === 'object' ? body.doel : {}) as Record<string, unknown>;
      const doelUriDelen = parseMrUri(body.doelUri);
      const doelDienstCheck = doelUriDelen?.dienst ?? (typeof doelObj.dienst === 'string' ? doelObj.dienst : undefined);
      if (doelDienstCheck) {
        const doelBesluit = await gegevensLade({
          userId: p.auth.user.id,
          rol: p.auth.user.role ?? null,
          tabContext: typeof body.tabContext === 'string' ? body.tabContext : null,
          dienst: dienstVoorRuimteCheck(doelDienstCheck, p.auth.service),
        });
        if (!doelBesluit.ok) {
          return json({ error: doelBesluit.code, ruimte: 'technisch', uitleg: doelBesluit.uitleg }, 403);
        }
        if (doelBesluit.lade.ruimte !== p.lade.ruimte) {
          return error('RUIMTE_KRUIS_WEIGERING', 403);
        }
      }

      try {
        const item = await registreerEcosysteemKoppeling(p.lade, {
          bron: (body.bron && typeof body.bron === 'object' ? body.bron as UriReferentie : {
            dienst: typeof body.dienst === 'string' ? body.dienst : undefined,
            soort: typeof body.soort === 'string' ? body.soort : undefined,
            id: typeof body.id === 'string' ? body.id : undefined,
          }),
          doel: (body.doel && typeof body.doel === 'object' ? body.doel as UriReferentie : undefined),
          bronUri: typeof body.bronUri === 'string' ? body.bronUri : undefined,
          doelUri: typeof body.doelUri === 'string' ? body.doelUri : undefined,
          relatie: typeof body.relatie === 'string' ? body.relatie : 'gekoppeld_met',
          titel: typeof body.titel === 'string' ? body.titel : '',
          metadata: (body.metadata && typeof body.metadata === 'object' ? body.metadata as Record<string, unknown> : undefined),
          idempotentieSleutel: typeof body.idempotentieSleutel === 'string' ? body.idempotentieSleutel : undefined,
        });
        void journaalSchrijf({
          actie: 'owner.ecosysteem.koppeling.aangemaakt',
          actor: p.auth.user.id,
          service: p.auth.service,
          details: {
            ruimte: p.lade.ruimte,
            bronUri: item.bronUri,
            doelUri: item.doelUri,
            relatie: item.relatie,
          },
        });
        return json({ ok: true, item });
      } catch (e) {
        if (e instanceof EcosysteemKoppelingFout) return error(e.code, e.status);
        return error('ECOSYSTEEM_TOEVOEGEN_FOUT', 500);
      }
    }) as RouterMiddleware],

    'POST /api/owner/ecosysteem/koppelingen/verwijderen': [(async (raw) => {
      const ctx = raw as unknown as { event: Record<string, unknown>; body: unknown };
      const body = (ctx.body && typeof ctx.body === 'object' ? ctx.body : {}) as Record<string, unknown>;
      const bronDelen = parseMrUri(body.bronUri);
      const p = await poort(ctx, bronDelen?.dienst);
      if ('fout' in p) return p.fout;
      try {
        const verwijderd = await verwijderEcosysteemKoppeling(p.lade, {
          id: typeof body.id === 'string' ? body.id : undefined,
          bronUri: typeof body.bronUri === 'string' ? body.bronUri : undefined,
          doelUri: typeof body.doelUri === 'string' ? body.doelUri : undefined,
          relatie: typeof body.relatie === 'string' ? body.relatie : undefined,
        });
        if (verwijderd > 0) {
          void journaalSchrijf({
            actie: 'owner.ecosysteem.koppeling.verwijderd',
            actor: p.auth.user.id,
            service: p.auth.service,
            details: {
              ruimte: p.lade.ruimte,
              id: typeof body.id === 'string' ? body.id : undefined,
              bronUri: typeof body.bronUri === 'string' ? body.bronUri : undefined,
              doelUri: typeof body.doelUri === 'string' ? body.doelUri : undefined,
            },
          });
        }
        return json({ ok: true, verwijderd });
      } catch (e) {
        if (e instanceof EcosysteemKoppelingFout) return error(e.code, e.status);
        return error('ECOSYSTEEM_VERWIJDEREN_FOUT', 500);
      }
    }) as RouterMiddleware],
  };
}
