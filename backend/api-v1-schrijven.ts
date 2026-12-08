import { createHash, randomBytes } from 'node:crypto';
import { db, error, json, storage } from '../server/platform';
import type { RouterMiddleware } from '../server/platform/router';
import { alsGebruiker } from './ai-toestemmingen';
import {
  API_PAT_FORBIDDEN_SCOPES,
  type ApiPatScope,
} from './api-platform-contract';
import {
  API_SCHRIJF_EN_WEBHOOKS_VLAG,
  isApiSchrijfEnWebhooksAan,
} from './ecosysteem-webhooks';
import { publiceerGebeurtenis } from './ecosysteem-gebeurtenissen';
import { inLade } from './ecosysteem-koppelingen';
import { notitiesLijst, notitieMaken, notitieWijzigen } from './notities-vnext';
import { pgTakenOpslag } from './geheugen-taken';
import { pgStroomOpslag } from './geheugen-stroom';
import { zoek as zoekInIndex } from './zoek-index';
import { eigenKaarten, kaartUit } from './afstemming-opslag';
import { leesKlantgegevens, schrijfKlantopdracht } from './klantrelatiebeheer-opslag';
import { Klantfout } from './klantrelatiebeheer-invoer';
import { isGeslotenFout, sleutelOpen } from './sleutelkluis';
import { cloudVoorvoegsel } from './ruimte-cloud-agenda';
import { eigenQuotaWeigering } from './cloud-vnext-bestanden';
import {
  CLOUD_VNEXT_LIMIETEN,
  mimeToegestaan as cloudMimeToegestaan,
  schoneNaam,
  veiligeMime,
} from '../shared/cloud-vnext-model';
import { bouwMrUri } from '../shared/ecosysteem-uri';
import { ladeVelden, type Lade } from '../shared/ruimte-scheiding';
import { jsonbTekst } from '../shared/tekst-veilig';
import type { Klantbewerking } from '../shared/klantrelatiebeheer';

export type ApiV1TokenInfo = {
  id: string;
  ownerUserId: string;
  scopes: string[];
  prefix: string;
  expiresAt: number;
  ruimte?: 'prive';
};

export type ApiV1TokenResolveUitkomst =
  | ApiV1TokenInfo
  | { errorCode: string; status: number }
  | null;

export interface IdempotentieStore {
  lees(
    userId: string,
    ruimte: 'prive',
    route: string,
    key: string,
  ): Promise<{ requestSha256: string; statusCode: number; responseJson: Record<string, unknown> } | null>;
  bewaar(entry: {
    userId: string;
    ruimte: 'prive';
    route: string;
    key: string;
    requestSha256: string;
    statusCode: number;
    responseJson: Record<string, unknown>;
    verlooptOpIso: string;
  }): Promise<void>;
}

export class IdempotentieFout extends Error {
  readonly status: number;
  readonly code: string;
  constructor(code: string, status: number) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

export const API_IDEMPOTENTIE_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_API_UPLOAD_BYTES = 10 * 1024 * 1024;
const IDEMPOTENCY_KEY_RE = /^[A-Za-z0-9._:-]{1,200}$/;
const CRM_BEWERKINGEN: readonly Klantbewerking[] = [
  'klant', 'aanvraag', 'wijzig', 'wissen', 'kans', 'fase', 'contact', 'taak', 'afronden',
];

function sorteerWaarde(waarde: unknown): unknown {
  if (Array.isArray(waarde)) return waarde.map(sorteerWaarde);
  if (waarde && typeof waarde === 'object') {
    const uit: Record<string, unknown> = {};
    for (const k of Object.keys(waarde as Record<string, unknown>).sort()) {
      uit[k] = sorteerWaarde((waarde as Record<string, unknown>)[k]);
    }
    return uit;
  }
  return waarde;
}

export function berekenRequestSha256(route: string, body: unknown): string {
  const canoniek = JSON.stringify(sorteerWaarde(body ?? {}));
  return createHash('sha256').update(`${route}\n${canoniek}`, 'utf8').digest('hex');
}

function leesHeader(headers: unknown, doel: string): string {
  if (!headers || typeof headers !== 'object') return '';
  const target = doel.toLowerCase();
  for (const [k, v] of Object.entries(headers as Record<string, unknown>)) {
    if (k.toLowerCase() === target) {
      return String(Array.isArray(v) ? v[0] : v ?? '').trim();
    }
  }
  return '';
}

export function leesIdempotencySleutel(headers: unknown): string | null {
  if (!headers || typeof headers !== 'object') return null;
  for (const [k, v] of Object.entries(headers as Record<string, unknown>)) {
    if (k.toLowerCase() === 'idempotency-key') {
      const schoon = String(Array.isArray(v) ? v[0] : v ?? '').trim();
      if (schoon && IDEMPOTENCY_KEY_RE.test(schoon)) return schoon;
      return '';
    }
  }
  return null;
}

export const pgIdempotentieStore: IdempotentieStore = {
  async lees(userId, ruimte, route, key) {
    return inLade({ userId, ruimte }, async (q) => {
      const res = await q(
        `SELECT request_sha256, status_code, response_json
         FROM app.api_idempotentie
         WHERE user_id = $1 AND ruimte = $2 AND route = $3 AND idempotency_key = $4
           AND verloopt_op > now()
         LIMIT 1`,
        [userId, ruimte, route, key],
      );
      if (!res.rows[0]) return null;
      const r = res.rows[0] as Record<string, unknown>;
      return {
        requestSha256: String(r.request_sha256 || ''),
        statusCode: Number(r.status_code || 200),
        responseJson: (r.response_json && typeof r.response_json === 'object' ? r.response_json : {}) as Record<string, unknown>,
      };
    });
  },
  async bewaar(entry) {
    await inLade({ userId: entry.userId, ruimte: entry.ruimte }, async (q) => {
      await q(
        `INSERT INTO app.api_idempotentie
           (idempotency_key, user_id, ruimte, route, request_sha256, status_code, response_json, verloopt_op)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::timestamptz)
         ON CONFLICT (user_id, ruimte, route, idempotency_key) DO UPDATE SET
           request_sha256 = CASE
             WHEN app.api_idempotentie.verloopt_op <= now() THEN EXCLUDED.request_sha256
             ELSE app.api_idempotentie.request_sha256
           END,
           status_code = CASE
             WHEN app.api_idempotentie.verloopt_op <= now() THEN EXCLUDED.status_code
             ELSE app.api_idempotentie.status_code
           END,
           response_json = CASE
             WHEN app.api_idempotentie.verloopt_op <= now() THEN EXCLUDED.response_json
             ELSE app.api_idempotentie.response_json
           END,
           verloopt_op = CASE
             WHEN app.api_idempotentie.verloopt_op <= now() THEN EXCLUDED.verloopt_op
             ELSE app.api_idempotentie.verloopt_op
           END`,
        [
          entry.key,
          entry.userId,
          entry.ruimte,
          entry.route,
          entry.requestSha256,
          entry.statusCode,
          jsonbTekst(entry.responseJson),
          entry.verlooptOpIso,
        ],
      );
    });
  },
};

export function maakInGeheugenIdempotentieStore(): IdempotentieStore {
  const map = new Map<string, { requestSha256: string; statusCode: number; responseJson: Record<string, unknown>; verlooptOpMs: number }>();
  const sleutel = (userId: string, ruimte: string, route: string, key: string) => `${userId}\0${ruimte}\0${route}\0${key}`;
  return {
    async lees(userId, ruimte, route, key) {
      const v = map.get(sleutel(userId, ruimte, route, key));
      if (!v) return null;
      if (v.verlooptOpMs <= Date.now()) {
        map.delete(sleutel(userId, ruimte, route, key));
        return null;
      }
      return { requestSha256: v.requestSha256, statusCode: v.statusCode, responseJson: v.responseJson };
    },
    async bewaar(entry) {
      const k = sleutel(entry.userId, entry.ruimte, entry.route, entry.key);
      const bestaand = map.get(k);
      if (bestaand && bestaand.verlooptOpMs > Date.now()) return;
      map.set(k, {
        requestSha256: entry.requestSha256,
        statusCode: entry.statusCode,
        responseJson: entry.responseJson,
        verlooptOpMs: Date.parse(entry.verlooptOpIso) || (Date.now() + API_IDEMPOTENTIE_TTL_MS),
      });
    },
  };
}

export async function verwerkMetIdempotentie(opts: {
  store?: IdempotentieStore;
  userId: string;
  ruimte: 'prive';
  route: string;
  idempotencyKey: string | null;
  body: unknown;
  uitvoer: () => Promise<{ statusCode: number; responseJson: Record<string, unknown> }>;
}): Promise<{ replayed: boolean; statusCode: number; responseJson: Record<string, unknown> }> {
  if (opts.idempotencyKey === null) {
    throw new IdempotentieFout('IDEMPOTENCY_KEY_REQUIRED', 400);
  }
  if (!opts.idempotencyKey) {
    throw new IdempotentieFout('IDEMPOTENCY_KEY_INVALID', 400);
  }
  const store = opts.store ?? pgIdempotentieStore;
  const sha = berekenRequestSha256(opts.route, opts.body);
  const bestaand = await store.lees(opts.userId, opts.ruimte, opts.route, opts.idempotencyKey);
  if (bestaand) {
    if (bestaand.requestSha256 !== sha) {
      throw new IdempotentieFout('IDEMPOTENTIE_CONFLICT', 409);
    }
    return {
      replayed: true,
      statusCode: bestaand.statusCode,
      responseJson: bestaand.responseJson,
    };
  }
  const uit = await opts.uitvoer();
  const verlooptOpIso = new Date(Date.now() + API_IDEMPOTENTIE_TTL_MS).toISOString();
  await store.bewaar({
    userId: opts.userId,
    ruimte: opts.ruimte,
    route: opts.route,
    key: opts.idempotencyKey,
    requestSha256: sha,
    statusCode: uit.statusCode,
    responseJson: uit.responseJson,
    verlooptOpIso,
  });
  return { replayed: false, statusCode: uit.statusCode, responseJson: uit.responseJson };
}

function begrenzen(raw: unknown, standaard: number, max: number): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return standaard;
  return Math.min(max, Math.floor(n));
}

function extensieVan(naam: string): string {
  const m = /\.([A-Za-z0-9]{1,10})$/.exec(naam);
  return m ? `.${m[1].toLowerCase()}` : '';
}

const VERBODEN_SET = new Set<string>(API_PAT_FORBIDDEN_SCOPES);

export function createApiV1SchrijfRoutes(deps: {
  resolveToken: (event: Record<string, unknown>, query?: Record<string, string>) => Promise<ApiV1TokenResolveUitkomst>;
  audit: (userId: string, action: string, result: string, details?: Record<string, unknown>) => Promise<unknown>;
  body: (raw: unknown) => Record<string, unknown>;
  schrijfEnWebhooksVlagAan?: (userId: string) => Promise<boolean>;
  idempotentieStore?: IdempotentieStore;
  leesKluisOpen?: (lade: Lade) => boolean;
  publiceer?: typeof publiceerGebeurtenis;
}): Record<string, RouterMiddleware[]> {
  const vlagAan = deps.schrijfEnWebhooksVlagAan ?? ((userId: string) => isApiSchrijfEnWebhooksAan(userId));
  const kluisOpen = deps.leesKluisOpen ?? ((lade: Lade) => sleutelOpen(lade) !== null);
  const publiceer = deps.publiceer ?? publiceerGebeurtenis;
  const store = deps.idempotentieStore ?? pgIdempotentieStore;

  const bewaak = (
    benodigdeScope: ApiPatScope,
    schrijven: boolean,
    routeSleutel: string,
    handler: (
      ctx: { event: Record<string, unknown>; query: Record<string, string>; body: unknown },
      token: ApiV1TokenInfo,
      lade: Lade,
      data: Record<string, unknown>,
      idempotencyKey: string,
    ) => Promise<{ statusCode: number; responseJson: Record<string, unknown> }>,
  ): RouterMiddleware[] => [(async (raw: unknown) => {
    const ctx = raw as {
      event: Record<string, unknown>;
      query?: Record<string, string>;
      body: unknown;
    };
    const query = ctx.query ?? {};
    const gevraagdeRuimte = String(query.ruimte || '').trim().toLowerCase();
    const headerRuimte = leesHeader(ctx.event?.headers, 'x-ruimte').toLowerCase();
    if ((gevraagdeRuimte && gevraagdeRuimte !== 'prive') || (headerRuimte && headerRuimte !== 'prive')) {
      return error('API_TOKEN_RUIMTE_FORBIDDEN', 403);
    }

    const opgelost = await deps.resolveToken(ctx.event, query);
    if (!opgelost) return error('API_TOKEN_REQUIRED', 401);
    if ('errorCode' in opgelost) {
      return error(opgelost.errorCode, opgelost.status);
    }
    const token = opgelost;
    if (token.ruimte && token.ruimte !== 'prive') {
      return error('API_TOKEN_RUIMTE_FORBIDDEN', 403);
    }
    if (token.scopes.some((s) => VERBODEN_SET.has(s.trim().toLowerCase()))) {
      return error('API_TOKEN_SCOPE_FORBIDDEN', 403);
    }
    const aan = await vlagAan(token.ownerUserId).catch(() => false);
    if (!aan) {
      return error('API_SCHRIJF_EN_WEBHOOKS_UIT', 403);
    }
    if (!token.scopes.includes(benodigdeScope)) {
      return error('API_TOKEN_SCOPE_MISSING', 403);
    }

    const lade: Lade = { userId: token.ownerUserId, ruimte: 'prive' };
    const data = deps.body(ctx.body);

    try {
      if (!schrijven) {
        const uit = await handler({ event: ctx.event, query, body: ctx.body }, token, lade, data, '');
        return json(uit.responseJson, uit.statusCode);
      }

      const key = leesIdempotencySleutel(ctx.event?.headers);
      const res = await verwerkMetIdempotentie({
        store,
        userId: token.ownerUserId,
        ruimte: 'prive',
        route: routeSleutel,
        idempotencyKey: key,
        body: data,
        uitvoer: () => handler({ event: ctx.event, query, body: ctx.body }, token, lade, data, key || ''),
      });
      return json(
        res.replayed ? { ...res.responseJson, idempotentReplay: true } : res.responseJson,
        res.statusCode,
      );
    } catch (err) {
      if (err instanceof IdempotentieFout) {
        return error(err.code, err.status);
      }
      if (err instanceof Klantfout) {
        return error(err.code, err.status);
      }
      if (isGeslotenFout(err)) {
        return error('SLEUTELKLUIS_GESLOTEN', 423);
      }
      const code = String((err as Error)?.message || '');
      if (/^[A-Z0-9_]{3,64}$/.test(code)) {
        const status = code === 'SLEUTELKLUIS_GESLOTEN' ? 423 : code === 'NIET_GEVONDEN' || code === 'MAP_ONBEKEND' ? 404 : 400;
        return error(code, status);
      }
      return error('API_V1_FOUT', 500);
    }
  }) as unknown as RouterMiddleware];

  const filesUploadHandler = bewaak('files.upload', true, 'POST /api/v1/files/upload', async (_ctx, token, lade, data, key) => {
    const naam = schoneNaam(data.naam ?? data.name);
    if (!naam) throw new IdempotentieFout('NAAM_ONGELDIG', 400);
    const rawMime = String(data.mime ?? data.mimeType ?? 'application/octet-stream').split(';')[0].trim().toLowerCase().slice(0, 160);
    if (!cloudMimeToegestaan(rawMime)) throw new IdempotentieFout('MIME_NIET_TOEGESTAAN', 400);
    const mime = veiligeMime(rawMime);
    const b64 = String(data.data ?? data.contentBase64 ?? '').trim();
    if (!b64) throw new IdempotentieFout('INHOUD_ONTBREEKT', 400);
    const buf = Buffer.from(b64, 'base64');
    if (buf.length === 0 || buf.length > Math.min(MAX_API_UPLOAD_BYTES, CLOUD_VNEXT_LIMIETEN.uploadMaxBytes)) {
      throw new IdempotentieFout('TE_GROOT', 400);
    }
    const quota = await eigenQuotaWeigering(lade.userId, undefined, buf.length);
    if (quota) {
      return { statusCode: 400, responseJson: { error: 'QUOTA_BEREIKT', ...quota } };
    }
    const sha256 = createHash('sha256').update(buf).digest('hex');
    const nu = Date.now();
    const storagePath = `${cloudVoorvoegsel(lade)}/${nu}-${randomBytes(10).toString('hex')}${extensieVan(naam)}`;
    const [ok] = await storage.write([{ path: storagePath, content: b64, contentType: mime, ownerId: lade.userId }]);
    if (!ok) throw new IdempotentieFout('CLOUD_OPSLAG_SCHRIJVEN_MISLUKT', 500);
    const record = {
      ...ladeVelden(lade),
      workspaceId: '',
      suggestedWorkspaceId: '',
      kind: 'file',
      title: naam,
      originalName: naam,
      description: '',
      textContent: '',
      sourceUrl: '',
      mimeType: mime,
      sizeBytes: buf.length,
      storagePath,
      tags: [],
      people: [],
      status: 'captured',
      aiState: 'fallback',
      aiConfidence: 0,
      createdAt: nu,
      updatedAt: nu,
      openedAt: 0,
      mapId: null,
      favoriet: false,
      verwijderdOp: null,
      versies: [],
      sha256,
      bron: 'api-v1',
    };
    const [nieuwId] = await db.add('cloud_items_v1', [record]);
    if (!nieuwId) {
      await storage.delete([storagePath]).catch(() => undefined);
      throw new IdempotentieFout('CLOUD_AANMAKEN_MISLUKT', 500);
    }
    await inLade(lade, (q) =>
      publiceer(q, {
        userId: lade.userId,
        ruimte: 'prive',
        gebeurtenisSoort: 'bestand.geupload',
        bronDienst: 'files',
        bronUri: bouwMrUri({ ruimte: lade.ruimte, dienst: 'cloud', soort: 'bestand', id: nieuwId }),
        payload: { id: nieuwId, naam, bytes: buf.length, sha256 },
        idempotentieSleutel: `api-v1:files:${key}`,
      }),
    );
    await deps.audit(token.ownerUserId, 'owner.api.v1.schrijf', 'ok', {
      route: 'POST /api/v1/files/upload',
      tokenId: token.id,
      bestandId: nieuwId,
      bytes: buf.length,
    });
    return {
      statusCode: 201,
      responseJson: {
        ok: true,
        ruimte: 'prive',
        bestand: { id: nieuwId, naam, mime, bytes: buf.length, sha256 },
      },
    };
  });

  return {
    'GET /api/v1/notes': bewaak('notes.read', false, 'GET /api/v1/notes', async (ctx, _tok, lade) => {
      const lijst = await notitiesLijst(lade, {
        vraag: ctx.query.q ? String(ctx.query.q).slice(0, 200) : undefined,
        weergave: (ctx.query.view ? String(ctx.query.view) : 'alle') as never,
        limiet: begrenzen(ctx.query.limit, 25, 100),
        offset: Math.max(0, Math.floor(Number(ctx.query.offset) || 0)),
      });
      return {
        statusCode: 200,
        responseJson: {
          ok: true,
          ruimte: 'prive',
          items: lijst.notities,
          totaal: lijst.totaal,
          volgende: lijst.volgende,
        },
      };
    }),

    'GET /api/v1/tasks': bewaak('tasks.read', false, 'GET /api/v1/tasks', async (ctx, _tok, lade) => {
      const res = await pgTakenOpslag.overzicht(lade, {
        status: ctx.query.status as never,
        agent: ctx.query.agent,
        vraag: ctx.query.q,
        limiet: begrenzen(ctx.query.limit, 40, 100),
      });
      return {
        statusCode: 200,
        responseJson: {
          ok: true,
          ruimte: 'prive',
          taken: res.taken,
          laatsteStappen: res.laatsteStappen,
        },
      };
    }),

    'GET /api/v1/search': bewaak('search.read', false, 'GET /api/v1/search', async (ctx, _tok, lade) => {
      const q = String(ctx.query.q || '').trim().slice(0, 300);
      if (q.length < 2) {
        return { statusCode: 400, responseJson: { error: 'GLOBAL_SEARCH_QUERY_REQUIRED' } };
      }
      const res = await zoekInIndex(lade, {
        q,
        perPagina: begrenzen(ctx.query.limit, 20, 100),
        pagina: Math.max(1, Math.floor(Number(ctx.query.pagina) || 1)),
      });
      return {
        statusCode: 200,
        responseJson: { ok: true, ruimte: 'prive', ...res },
      };
    }),

    'GET /api/v1/crm': bewaak('crm.read', false, 'GET /api/v1/crm', async (_ctx, _tok, lade) => {
      if (!kluisOpen(lade)) {
        throw new IdempotentieFout('SLEUTELKLUIS_GESLOTEN', 423);
      }
      const res = await leesKlantgegevens(lade);
      return {
        statusCode: 200,
        responseJson: { ok: true, ruimte: 'prive', ...res },
      };
    }),

    'GET /api/v1/memory': bewaak('memory.read', false, 'GET /api/v1/memory', async (_ctx, _tok, lade) => {
      const res = await pgStroomOpslag.leesAlles(lade);
      return {
        statusCode: 200,
        responseJson: { ok: true, ruimte: 'prive', ...res },
      };
    }),

    'GET /api/v1/afstemming': bewaak('afstemming.read', false, 'GET /api/v1/afstemming', async (ctx, token) => {
      const limit = begrenzen(ctx.query.limit, 40, 100);
      const offset = Math.max(0, Math.floor(Number(ctx.query.offset) || 0));
      const alle = (await eigenKaarten(token.ownerUserId)).filter((k) => !k.gearchiveerd);
      const items = alle.slice(offset, offset + limit).map(kaartUit);
      return {
        statusCode: 200,
        responseJson: {
          ok: true,
          ruimte: 'prive',
          items,
          totaal: alle.length,
        },
      };
    }),

    'GET /api/v1/notifications': bewaak('notifications.read', false, 'GET /api/v1/notifications', async (ctx, _tok, lade) => {
      const limit = begrenzen(ctx.query.limit, 40, 100);
      const rijen = await alsGebruiker(lade.userId, async (q) => {
        await q('SET LOCAL transaction_read_only = on');
        const r = await q(
          `SELECT id, ruimte, externe_sleutel, kanaal, subdomein, bron, prioriteit, status,
                  titel, bericht, uitleg, context_label, herhalingen,
                  (extract(epoch FROM aangemaakt_op) * 1000)::bigint AS aangemaakt_op
           FROM app.melding_ecosysteem_gebeurtenissen
           WHERE user_id = $1 AND ruimte = 'prive'
           ORDER BY aangemaakt_op DESC
           LIMIT $2`,
          [lade.userId, limit],
        );
        return r.rows;
      });
      return {
        statusCode: 200,
        responseJson: { ok: true, ruimte: 'prive', items: rijen },
      };
    }),

    'POST /api/v1/tasks': bewaak('tasks.write', true, 'POST /api/v1/tasks', async (_ctx, token, lade, data, key) => {
      const uit = await pgTakenOpslag.opslaan(
        lade,
        {
          taakSleutel: String(data.taakSleutel || '').trim(),
          titel: String(data.titel || '').trim(),
          doel: data.doel !== undefined ? String(data.doel) : undefined,
          status: data.status as never,
          prioriteit: data.prioriteit as never,
          huidigeAgent: data.huidigeAgent !== undefined ? String(data.huidigeAgent) : undefined,
          geheugenSleutels: Array.isArray(data.geheugenSleutels) ? data.geheugenSleutels.map(String) : undefined,
          afstemmingKaartId: data.afstemmingKaartId !== undefined ? String(data.afstemmingKaartId) : undefined,
          afstemmingExternId: data.afstemmingExternId !== undefined ? String(data.afstemmingExternId) : undefined,
          eersteSamenvatting: data.eersteSamenvatting !== undefined ? String(data.eersteSamenvatting) : undefined,
        },
        'api',
      );
      if (!uit.ok) {
        throw new IdempotentieFout(uit.code, uit.httpStatus ?? 400);
      }
      await inLade(lade, (q) =>
        publiceer(q, {
          userId: lade.userId,
          ruimte: 'prive',
          gebeurtenisSoort: 'taak.opgeslagen',
          bronDienst: 'tasks',
          bronUri: bouwMrUri({ ruimte: lade.ruimte, dienst: 'bord', soort: 'taak', id: uit.pakket.taak.taakSleutel }),
          payload: { taakSleutel: uit.pakket.taak.taakSleutel, status: uit.pakket.taak.status },
          idempotentieSleutel: `api-v1:tasks:${key}`,
        }),
      );
      await deps.audit(token.ownerUserId, 'owner.api.v1.schrijf', 'ok', {
        route: 'POST /api/v1/tasks',
        tokenId: token.id,
        taakSleutel: uit.pakket.taak.taakSleutel,
      });
      return {
        statusCode: 201,
        responseJson: { ok: true, ruimte: 'prive', pakket: uit.pakket },
      };
    }),

    'POST /api/v1/notes': bewaak('notes.write', true, 'POST /api/v1/notes', async (_ctx, token, lade, data, key) => {
      const id = typeof data.id === 'string' && data.id.trim() ? data.id.trim() : '';
      let notitie: unknown;
      if (id) {
        const res = await notitieWijzigen(
          lade,
          id,
          {
            titel: data.titel !== undefined ? String(data.titel) : undefined,
            inhoud: data.inhoudMd !== undefined ? String(data.inhoudMd) : (data.inhoud !== undefined ? String(data.inhoud) : undefined),
            etiketten: Array.isArray(data.etiketten) ? data.etiketten.map(String) : undefined,
            kleur: data.kleur as never,
            soort: data.soort as never,
            mapId: data.mapId !== undefined ? (data.mapId ? String(data.mapId) : null) : undefined,
          },
          typeof data.versie === 'number' ? data.versie : null,
          { auteur: 'api-v1', reden: 'api-v1-schrijven' },
        );
        if (!res || ('fout' in res && res.fout)) {
          const code = res && 'fout' in res ? String(res.fout) : 'NIET_GEVONDEN';
          throw new IdempotentieFout(code, code === 'NIET_GEVONDEN' ? 404 : code === 'VERSIE_CONFLICT' ? 409 : 400);
        }
        notitie = 'notitie' in res ? res.notitie : res;
      } else {
        const gemaakt = await notitieMaken(
          lade,
          {
            titel: String(data.titel || '').trim(),
            inhoud: String(data.inhoudMd ?? data.inhoud ?? ''),
            etiketten: Array.isArray(data.etiketten) ? data.etiketten.map(String) : [],
            kleur: (data.kleur as never) || 'geen',
            soort: (data.soort as never) || 'tekst',
            mapId: data.mapId ? String(data.mapId) : null,
            vast: Boolean(data.vast),
          },
          { auteur: 'api-v1', herkomst: { kanaal: 'api-v1', vlag: API_SCHRIJF_EN_WEBHOOKS_VLAG } },
        );
        if ('fout' in gemaakt) {
          throw new IdempotentieFout(gemaakt.fout, 400);
        }
        notitie = gemaakt;
      }
      const noteId = String((notitie as { id?: string })?.id || id || '');
      await inLade(lade, (q) =>
        publiceer(q, {
          userId: lade.userId,
          ruimte: 'prive',
          gebeurtenisSoort: id ? 'notitie.bijgewerkt' : 'notitie.aangemaakt',
          bronDienst: 'notes',
          bronUri: bouwMrUri({ ruimte: lade.ruimte, dienst: 'notities', soort: 'notitie', id: noteId }),
          payload: { id: noteId },
          idempotentieSleutel: `api-v1:notes:${key}`,
        }),
      );
      await deps.audit(token.ownerUserId, 'owner.api.v1.schrijf', 'ok', {
        route: 'POST /api/v1/notes',
        tokenId: token.id,
        notitieId: noteId,
      });
      return {
        statusCode: id ? 200 : 201,
        responseJson: { ok: true, ruimte: 'prive', notitie },
      };
    }),

    'POST /api/v1/files': filesUploadHandler,
    'POST /api/v1/files/upload': filesUploadHandler,

    'POST /api/v1/crm': bewaak('crm.write', true, 'POST /api/v1/crm', async (_ctx, token, lade, data, key) => {
      if (!kluisOpen(lade)) {
        throw new IdempotentieFout('SLEUTELKLUIS_GESLOTEN', 423);
      }
      const bewerking = String(data.bewerking || data.soort || 'klant').trim() as Klantbewerking;
      if (!CRM_BEWERKINGEN.includes(bewerking)) {
        throw new IdempotentieFout('KLANT_BEWERKING_ONGELDIG', 400);
      }
      const velden = (data.velden && typeof data.velden === 'object' ? data.velden : data) as Record<string, unknown>;
      const uit = await schrijfKlantopdracht(lade, bewerking, {
        ...velden,
        sleutel: String(velden.sleutel || key).slice(0, 120),
      } as never);
      await inLade(lade, (q) =>
        publiceer(q, {
          userId: lade.userId,
          ruimte: 'prive',
          gebeurtenisSoort: `crm.${bewerking}`,
          bronDienst: 'crm',
          bronUri: bouwMrUri({ ruimte: lade.ruimte, dienst: 'crm', soort: 'klant', id: uit.id }),
          payload: { id: uit.id, bewerking },
          idempotentieSleutel: `api-v1:crm:${key}`,
        }),
      );
      await deps.audit(token.ownerUserId, 'owner.api.v1.schrijf', 'ok', {
        route: 'POST /api/v1/crm',
        tokenId: token.id,
        bewerking,
        crmId: uit.id,
      });
      return {
        statusCode: 200,
        responseJson: { ok: true, ruimte: 'prive', ...uit },
      };
    }),
  };
}
