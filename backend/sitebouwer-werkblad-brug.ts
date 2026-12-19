// SITEBOUWER-001 (Етап 3) + SITEBOUWER-008 (`SB-VNEXT-55`, `66`) — безпечний двосторонній міст
// між SiteBouwer і робочим столом Mijn Ruimte (Werkblad v3), включно з оновленням блоків через DAG-автоматизації.
// Виконує сувору валідацію обох напрямків (valideerBlok + REGISTER_V3_HAKEN + valideerPagina), перевірку прапорця та аудит.
import { error, json } from '../server/platform';
import { auditToevoegen } from '../server/platform/audit';
import { rateLimit } from '../server/platform/beveiliging';
import { gegevensRuimteVeilig } from './ruimte-scheiding';
import type { Lade } from '../shared/ruimte-scheiding';
import {
  sectieNaarWerkbladBlok,
  valideerPagina,
  werkbladBlokNaarSectie,
  type BouwerTaal,
  type SitePagina,
  type SiteSectie,
} from '../shared/sitebouwer-model';
import { BLOKKEN_SCHEMA, MAAT_AUTO, STANDAARD_INDELING, type BlokInhoud } from '../shared/werkblad-blokken';
import { valideerBlok } from '../shared/werkblad-blokken-boom';
import { REGISTER_V3_HAKEN, zonderTechDeuren } from '../shared/werkblad-register';
import type { ItemSoort, WerkbladRuimte } from '../shared/werkblad-v3-types';

type SessionOk = {
  user: { id: string; email?: string; role?: string; name?: string };
  service?: string;
};
type RequireSession = (event: Record<string, unknown>, body: unknown) => Promise<SessionOk | { errorCode: string }>;
type Ctx = { event: Record<string, unknown>; body: unknown };

export interface SiteBouwerWerkbladBrugDeps {
  requireSession: RequireSession;
  vlagAan: (user: { id: string }) => Promise<boolean>;
  ladeFn?: (userId: string, body: unknown) => Promise<Lade>;
  auditFn?: typeof auditToevoegen;
  rateLimitFn?: typeof rateLimit;
  techToegangFn?: (user: { id: string }) => Promise<boolean>;
  schrijfBlokFn?: (lade: Lade, blok: BlokInhoud) => Promise<void>;
}

const bObj = (b: unknown): Record<string, unknown> => (b && typeof b === 'object' ? (b as Record<string, unknown>) : {});

async function standaardLade(userId: string, body: unknown): Promise<Lade> {
  const tab = bObj(body).tabContext;
  try {
    return { userId, ruimte: await gegevensRuimteVeilig(userId, { tabContext: typeof tab === 'string' ? tab : '' }) };
  } catch {
    return { userId, ruimte: 'prive' };
  }
}

function maakToegestaanHaak(ruimte: WerkbladRuimte, techToegang: boolean) {
  const basis = REGISTER_V3_HAKEN.itemToegestaan;
  const haak = ruimte === 'prive' && !techToegang ? zonderTechDeuren(basis) : basis;
  return (itemId: string, config?: Record<string, unknown>): boolean => {
    const kind: ItemSoort = itemId.startsWith('wdg:') ? 'widget' : 'shortcut';
    return haak(itemId, kind, ruimte, 'computer', config);
  };
}

function synthetischePaginaMetSectie(sectie: SiteSectie): SitePagina {
  return {
    id: 'pag-werkblad-check',
    pad: '/werkblad-check',
    titel: 'Werkblad check',
    volgorde: 0,
    isHome: false,
    seo: { titel: 'Werkblad check', beschrijving: '' },
    secties: [sectie],
    versie: 1,
  };
}

/** Перетворює секцію SiteBouwer у суворо перевірений контейнер BlokInhoud для Werkblad v3. */
export function converteerSectieNaarWerkbladBlok(
  sectie: unknown,
  opties: { ruimte?: WerkbladRuimte; techToegang?: boolean } = {},
): { ok: true; blok: BlokInhoud } | { ok: false; code: string; fouten: string[] } {
  if (!sectie || typeof sectie !== 'object' || Array.isArray(sectie)) {
    return { ok: false, code: 'SECTIE_ONGELDIG', fouten: ['SECTIE_NIET_OBJECT'] };
  }
  const raw = sectie as Partial<SiteSectie>;
  if (typeof raw.naam !== 'string' || !raw.naam.trim()) {
    return { ok: false, code: 'SECTIE_ONGELDIG', fouten: ['SECTIE_NAAM_ONTBREEKT'] };
  }
  const s: SiteSectie = {
    ...raw,
    id: typeof raw.id === 'string' ? raw.id : '',
    naam: raw.naam.trim(),
    semantiek: raw.semantiek ?? 'section',
    indeling: raw.indeling ?? 'raster',
    maxBreedtePx: typeof raw.maxBreedtePx === 'number' && Number.isFinite(raw.maxBreedtePx) ? raw.maxBreedtePx : 1160,
    minHoogtePx: typeof raw.minHoogtePx === 'number' && Number.isFinite(raw.minHoogtePx) ? raw.minHoogtePx : 200,
    paddingY: typeof raw.paddingY === 'number' && Number.isFinite(raw.paddingY) ? raw.paddingY : 32,
    paddingX: typeof raw.paddingX === 'number' && Number.isFinite(raw.paddingX) ? raw.paddingX : 24,
    gapPx: typeof raw.gapPx === 'number' && Number.isFinite(raw.gapPx) ? raw.gapPx : 16,
    achtergrond: typeof raw.achtergrond === 'string' && raw.achtergrond.trim() ? raw.achtergrond : '#ffffff',
    kinderen: Array.isArray(raw.kinderen) ? raw.kinderen : [],
  };
  const pagCheck = valideerPagina(synthetischePaginaMetSectie(s));
  if (!pagCheck.ok) {
    return { ok: false, code: 'SECTIE_ONGELDIG', fouten: pagCheck.fouten };
  }
  const blok = sectieNaarWerkbladBlok(s);
  const ruimte = opties.ruimte ?? 'prive';
  const toegestaan = maakToegestaanHaak(ruimte, opties.techToegang === true);
  const wbCheck = valideerBlok(blok, toegestaan);
  if (!wbCheck.ok) {
    return { ok: false, code: 'WERKBLAD_BLOK_ONGELDIG', fouten: wbCheck.fouten };
  }
  return { ok: true, blok: wbCheck.waarde };
}

/** Валідує вхідний BlokInhoud з Werkblad v3 та перетворює його на секцію SiteBouwer. */
export function converteerWerkbladBlokNaarSectie(
  blokInhoud: unknown,
  opties: { taal?: BouwerTaal; ruimte?: WerkbladRuimte; techToegang?: boolean } = {},
): { ok: true; sectie: SiteSectie } | { ok: false; code: string; fouten: string[] } {
  const ruimte = opties.ruimte ?? 'prive';
  const toegestaan = maakToegestaanHaak(ruimte, opties.techToegang === true);
  const wbCheck = valideerBlok(blokInhoud, toegestaan);
  if (!wbCheck.ok) {
    return { ok: false, code: 'WERKBLAD_BLOK_ONGELDIG', fouten: wbCheck.fouten };
  }
  const sectie = werkbladBlokNaarSectie(wbCheck.waarde, opties.taal ?? 'uk');
  const pagCheck = valideerPagina(synthetischePaginaMetSectie(sectie));
  if (!pagCheck.ok) {
    return { ok: false, code: 'SECTIE_ONGELDIG', fouten: pagCheck.fouten };
  }
  return { ok: true, sectie };
}

const veiligBlokKnoopId = (raw: unknown, fallback: string): string => {
  const s = String(raw || '').toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  return s || fallback;
};

/**
 * Безпечно оновлює або формує контейнер Werkblad v3 за результатом DAG-автоматизації SiteBouwer.
 * Дотримується ізоляції `(userId, ruimte)` та перевірки дозволів `REGISTER_V3_HAKEN` / `valideerBlok`.
 */
export async function werkWerkbladBlokViaAutomatiseringBij(invoer: {
  lade: Lade;
  blokId?: string;
  titel?: string;
  bericht?: string;
  itemId?: string;
  sectie?: unknown;
  techToegang?: boolean;
  schrijfBlokFn?: (lade: Lade, blok: BlokInhoud) => Promise<void>;
}): Promise<{ ok: true; ruimte: Lade['ruimte']; blok: BlokInhoud } | { ok: false; code: string; fouten: string[] }> {
  const ruimte: WerkbladRuimte = invoer.lade.ruimte === 'technisch' ? 'technisch' : 'prive';
  const techToegang = invoer.techToegang === true || ruimte === 'technisch';

  if (invoer.sectie) {
    const uit = converteerSectieNaarWerkbladBlok(invoer.sectie, { ruimte, techToegang });
    if (!uit.ok) return uit;
    if (invoer.schrijfBlokFn) {
      await invoer.schrijfBlokFn(invoer.lade, uit.blok);
    }
    return { ok: true, ruimte: invoer.lade.ruimte, blok: uit.blok };
  }

  const schoonId = veiligBlokKnoopId(invoer.blokId, 'sb-auto-blok');
  const schoonTitel = String(invoer.titel || 'SiteBouwer Автоматизація').replace(/[<>]/g, '').trim().slice(0, 60) || 'SiteBouwer';
  const schoonBericht = String(invoer.bericht || '').replace(/[<>]/g, '').trim().slice(0, 60);
  const itemId = typeof invoer.itemId === 'string' && invoer.itemId.trim() ? invoer.itemId.trim() : 'svc:hub';

  const kandidaat: BlokInhoud = {
    schema: BLOKKEN_SCHEMA,
    bron: 'eigen',
    wortel: {
      soort: 'blok',
      id: schoonId,
      titel: schoonTitel,
      volgorde: 1,
      afmeting: { breedte: MAAT_AUTO, hoogte: MAAT_AUTO },
      indeling: { ...STANDAARD_INDELING, modus: 'kolom', tussenruimte: 10, binnenrand: 14 },
      kinderen: [
        {
          soort: 'onderdeel',
          id: `${schoonId}-item`.slice(0, 40),
          itemId,
          volgorde: 1,
          afmeting: { breedte: MAAT_AUTO, hoogte: MAAT_AUTO },
          label: {
            tonen: 'ja',
            plaats: 'onder',
            grootte: 'normaal',
            tekst: schoonBericht || schoonTitel,
          },
        },
      ],
    },
  };

  const toegestaan = maakToegestaanHaak(ruimte, techToegang);
  const check = valideerBlok(kandidaat, toegestaan);
  if (!check.ok) {
    return { ok: false, code: 'WERKBLAD_BLOK_ONGELDIG', fouten: check.fouten };
  }
  if (invoer.schrijfBlokFn) {
    await invoer.schrijfBlokFn(invoer.lade, check.waarde);
  }
  return { ok: true, ruimte: invoer.lade.ruimte, blok: check.waarde };
}

export function createSiteBouwerWerkbladRoutes(deps: SiteBouwerWerkbladBrugDeps) {
  const ladeFn = deps.ladeFn ?? standaardLade;
  const auditFn = deps.auditFn ?? auditToevoegen;
  const rlFn = deps.rateLimitFn ?? rateLimit;

  const toegang = async (ctx: Ctx, sleutel: string) => {
    const auth = await deps.requireSession(ctx.event, ctx.body);
    if ('errorCode' in auth) {
      return { fout: error(auth.errorCode, auth.errorCode.includes('FORBIDDEN') ? 403 : 401) };
    }
    const aan = await deps.vlagAan({ id: auth.user.id }).catch(() => false);
    if (!aan) {
      return {
        fout: json(
          {
            ok: false,
            error: 'VLAG_UIT',
            messageUk: 'Функцію SiteBouwer (sitebouwer-v1) ще не ввімкнено.',
            messageNl: 'SiteBouwer (sitebouwer-v1) is nog niet ingeschakeld.',
          },
          403,
        ),
      };
    }
    const lim = await rlFn(`sitebouwer-werkblad:${sleutel}:${auth.user.id}`, 45, 60);
    if (!lim.ok) {
      return { fout: json({ ok: false, error: 'RATE_LIMITED', retryAfter: lim.retryAfter }, 429) };
    }
    const lade = await ladeFn(auth.user.id, ctx.body);
    let techToegang = lade.ruimte === 'technisch';
    if (!techToegang && deps.techToegangFn) {
      techToegang = await deps.techToegangFn({ id: auth.user.id }).catch(() => false);
    }
    return { auth, lade, techToegang, body: bObj(ctx.body) };
  };

  const audit = async (userId: string, action: string, lade: Lade, details: Record<string, unknown> = {}) => {
    await auditFn({
      ownerId: userId,
      actorId: userId,
      action,
      type: 'sitebouwer',
      result: 'success',
      details: { ...details, ruimte: lade.ruimte },
    }).catch(() => undefined);
  };

  return {
    'POST /api/owner/sitebouwer/werkblad/sectie-sturen': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'sturen');
      if ('fout' in r) return r.fout;
      const ruimte: WerkbladRuimte = r.lade.ruimte === 'technisch' ? 'technisch' : 'prive';
      const uit = converteerSectieNaarWerkbladBlok(r.body.sectie, { ruimte, techToegang: r.techToegang });
      if (!uit.ok) {
        return json({ ok: false, error: uit.code, fouten: uit.fouten }, 400);
      }
      await audit(r.auth.user.id, 'owner.sitebouwer.werkblad.sturen', r.lade, {
        sectieId: String((r.body.sectie as { id?: string })?.id || ''),
        blokId: uit.blok.wortel.id,
        kinderen: uit.blok.wortel.kinderen.length,
      });
      return json({ ok: true, ruimte: r.lade.ruimte, blok: uit.blok });
    }],

    'POST /api/owner/sitebouwer/werkblad/blok-importeren': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'importeren');
      if ('fout' in r) return r.fout;
      const ruimte: WerkbladRuimte = r.lade.ruimte === 'technisch' ? 'technisch' : 'prive';
      const taal: BouwerTaal = r.body.taal === 'nl' ? 'nl' : 'uk';
      const uit = converteerWerkbladBlokNaarSectie(r.body.blok, { taal, ruimte, techToegang: r.techToegang });
      if (!uit.ok) {
        return json({ ok: false, error: uit.code, fouten: uit.fouten }, 400);
      }
      await audit(r.auth.user.id, 'owner.sitebouwer.werkblad.importeren', r.lade, {
        sectieId: uit.sectie.id,
        kinderen: uit.sectie.kinderen.length,
      });
      return json({ ok: true, ruimte: r.lade.ruimte, sectie: uit.sectie });
    }],

    'POST /api/owner/sitebouwer/werkblad/blok-bijwerken': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'bijwerken');
      if ('fout' in r) return r.fout;
      const uit = await werkWerkbladBlokViaAutomatiseringBij({
        lade: r.lade,
        blokId: typeof r.body.blokId === 'string' ? r.body.blokId : undefined,
        titel: typeof r.body.titel === 'string' ? r.body.titel : undefined,
        bericht: typeof r.body.bericht === 'string' ? r.body.bericht : undefined,
        itemId: typeof r.body.itemId === 'string' ? r.body.itemId : undefined,
        sectie: r.body.sectie,
        techToegang: r.techToegang,
        schrijfBlokFn: deps.schrijfBlokFn,
      });
      if (!uit.ok) {
        return json({ ok: false, error: uit.code, fouten: uit.fouten }, 400);
      }
      await audit(r.auth.user.id, 'owner.sitebouwer.werkblad.sturen', r.lade, {
        blokId: uit.blok.wortel.id,
        bron: 'automatisering',
      });
      return json({ ok: true, ruimte: r.lade.ruimte, blok: uit.blok });
    }],
  };
}
