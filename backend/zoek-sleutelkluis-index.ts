/**
 * Нульовознаннєва оперативна індексація сесії (`In-Session Indexering`, ZOEK-KENNIS-001).
 *
 * СУВОРА МЕЖА НУЛЬОВОГО ЗНАННЯ DEK:
 *  • Джерела `'klant'` (CRM: `app.klantrelatieboek`) і `'geheugen'` (Стрім пам’яті: `app.geheugen_stroom_knopen`)
 *    НІКОЛИ не записуються у відкритому вигляді, як `tsvector` чи нешифрований вектор до `app.zoek_objecten`
 *    або `app.zoek_vectoren` на диск (`back-up + omgeving ≠ gegevens`).
 *  • Ефемерний індекс живе ВИКЛЮЧНО в оперативній пам’яті процесу за ключем `(userId, ruimte)` і будується на вимогу
 *    лише тоді, коли `kluisStand(lade) === 'open'` (`sleutelOpen(lade) !== null`).
 *  • Кожне текстове поле обов’язково очищується через `maskeerGeheimen` (`shared/geheim-patronen.ts`).
 *  • При блокуванні `Sleutelkluis`, закінченні TTL тримача чи виході з облікового запису індекс миттєво
 *    занулюється (`.fill(0)` для векторів, стирання буферів і посилань) і видаляється з пам’яті.
 */
import { createHmac, randomBytes } from 'node:crypto';
import { inLade } from './ecosysteem-koppelingen';
import { journaalSchrijf } from './beheer-journaal';
import { leesKlantgegevens } from './klantrelatiebeheer-opslag';
import {
  houdersVan,
  kluisStand,
  ontzegelMetDek,
  sleutelOpen,
  type KluisLade,
} from './sleutelkluis';
import { geheugenKnoopObject, klantObject } from './zoek/adapters';
import {
  EMBEDDING_DIM,
  cosinusSimilariteit,
  lokaleHashTfidfEmbedding,
  reciprocalRankFusion,
} from './zoek/vectoren';
import { maskeerGeheimen } from '../shared/geheim-patronen';
import type { Lade } from '../shared/ruimte-scheiding';
import type { ZoekBron, ZoekObject, ZoekTreffer, ZoekVraag } from '../shared/zoek-model';
import { zoekNorm, zoekTokens } from '../shared/zoek-normalisatie';
import {
  fragmentMetPosities,
  percentVan,
  scoreVanSignalen,
  signalenInGeheugen,
  uitlegVan,
  vraagGroepen,
} from '../shared/zoek-rangschikking';
import { breidUit } from '../shared/zoek-synoniemen';

export type SessieIndexBron = 'klant' | 'geheugen';

export type SessieIndexItem = {
  object: ZoekObject;
  normTitel: string;
  normTekst: string;
  vector: Float32Array;
};

type SessieKluisIndex = {
  lade: Lade;
  dekVingerafdruk: string;
  opgebouwdOp: number;
  maxHouderTot: number;
  items: SessieIndexItem[];
  telling: Record<SessieIndexBron, number>;
};

export type SessieBronLader = (
  lade: Lade,
  dek: Buffer,
) => Promise<{ klanten: ZoekObject[]; geheugen: ZoekObject[] }>;

export type SessieKluisTestBridge = {
  stand: (lade: KluisLade) => 'open' | 'gesloten' | 'uit';
  sleutelOpen: (lade: KluisLade) => Buffer | null;
  houdersMaxTot?: (lade: KluisLade) => number;
};

const EPHEMERAL_HMAC_SALT = randomBytes(32);
const SESSIE_CACHE_MAX_MS = 10 * 60 * 1000;
const sessieIndexen = new Map<string, SessieKluisIndex>();

let testBronLader: SessieBronLader | null = null;
let testKluisBridge: SessieKluisTestBridge | null = null;

export function zetSessieBronLaderVoorTest(fn: SessieBronLader | null): void {
  testBronLader = fn;
}

export function zetSessieKluisVoorTest(bridge: SessieKluisTestBridge | null): void {
  testKluisBridge = bridge;
}

const leesDekOpen = (lade: KluisLade): Buffer | null =>
  testKluisBridge ? testKluisBridge.sleutelOpen(lade) : sleutelOpen(lade);

const leesKluisStand = async (lade: KluisLade): Promise<'open' | 'gesloten' | 'uit'> =>
  testKluisBridge ? testKluisBridge.stand(lade) : await kluisStand(lade).catch(() => 'gesloten' as const);

const sleutelVan = (lade: Pick<Lade, 'userId' | 'ruimte'>): string =>
  `${lade.userId}|${lade.ruimte === 'technisch' ? 'technisch' : 'prive'}`;

const dekVingerafdruk = (dek: Buffer): string =>
  createHmac('sha256', EPHEMERAL_HMAC_SALT).update(dek).digest('hex');

const geheugenAad = (userId: string, ruimte: string, sleutel: string): string =>
  `geheugen-stroom|${userId}|${ruimte}|${sleutel}`;

function nulItem(item: SessieIndexItem): void {
  try {
    item.vector.fill(0);
    item.normTitel = '';
    item.normTekst = '';
    item.object.titel = '';
    item.object.omschrijving = '';
    item.object.tekst = '';
    item.object.trefwoorden = [];
    item.object.pad = '';
  } catch {
    /* ігноруємо під час очищення */
  }
}

function nulEnVerwijder(sleutel: string): boolean {
  const cur = sessieIndexen.get(sleutel);
  if (!cur) return false;
  for (const item of cur.items) nulItem(item);
  cur.items.length = 0;
  cur.dekVingerafdruk = '';
  cur.maxHouderTot = 0;
  sessieIndexen.delete(sleutel);
  return true;
}

/**
 * Негайне занулення й видалення індексу для вказаної шухляди (при блокуванні `Sleutelkluis` або виході).
 */
export function verwijderSessieIndex(lade: Pick<Lade, 'userId' | 'ruimte'>): boolean {
  return nulEnVerwijder(sleutelVan(lade));
}

export function verwijderSessieIndexVoorGebruiker(userId: string): number {
  let n = 0;
  if (verwijderSessieIndex({ userId, ruimte: 'prive' })) n += 1;
  if (verwijderSessieIndex({ userId, ruimte: 'technisch' })) n += 1;
  return n;
}

export function wisAlleSessieIndexen(): void {
  for (const sleutel of [...sessieIndexen.keys()]) {
    nulEnVerwijder(sleutel);
  }
}

function houdersMaxTot(lade: KluisLade): number {
  if (testKluisBridge?.houdersMaxTot) return testKluisBridge.houdersMaxTot(lade);
  const hs = houdersVan(lade);
  if (!hs.length) return 0;
  let max = 0;
  for (const h of hs) {
    if (h.tot > max) max = h.tot;
  }
  return max;
}

/**
 * Перевіряє, чи дійсний і досі відкритий DEK у пам’яті. Якщо ключ заблоковано, TTL вийшов або DEK змінився —
 * негайно занулює та видаляє ефемерний індекс.
 */
function valideerOfZuiver(lade: Pick<Lade, 'userId' | 'ruimte'>): { geldig: boolean; dek: Buffer | null } {
  const sleutel = sleutelVan(lade);
  const kluisLade: KluisLade = {
    userId: lade.userId,
    ruimte: lade.ruimte === 'technisch' ? 'technisch' : 'prive',
  };
  const dek = leesDekOpen(kluisLade);
  const cur = sessieIndexen.get(sleutel);

  if (!dek) {
    if (cur) nulEnVerwijder(sleutel);
    return { geldig: false, dek: null };
  }

  const maxTot = houdersMaxTot(kluisLade);
  const nu = Date.now();
  if (maxTot > 0 && maxTot <= nu) {
    if (cur) nulEnVerwijder(sleutel);
    return { geldig: false, dek: null };
  }

  if (cur) {
    const fp = dekVingerafdruk(dek);
    if (
      cur.dekVingerafdruk !== fp ||
      (cur.maxHouderTot > 0 && cur.maxHouderTot <= nu) ||
      nu - cur.opgebouwdOp > SESSIE_CACHE_MAX_MS
    ) {
      nulEnVerwijder(sleutel);
      return { geldig: false, dek };
    }
    return { geldig: true, dek };
  }

  return { geldig: false, dek };
}

// Періодичне прибирання прострочених/закритих індексів у фоні (не блокує завершення процесу).
const opruimTimer = setInterval(() => {
  for (const [sleutel, cur] of [...sessieIndexen.entries()]) {
    const { dek } = valideerOfZuiver(cur.lade);
    if (!dek) nulEnVerwijder(sleutel);
  }
}, 15_000);
opruimTimer.unref();

export function heeftSessieIndex(lade: Pick<Lade, 'userId' | 'ruimte'>): boolean {
  const sleutel = sleutelVan(lade);
  const { geldig } = valideerOfZuiver(lade);
  return geldig && sessieIndexen.has(sleutel);
}

export function sessieIndexGrootte(lade: Pick<Lade, 'userId' | 'ruimte'>): number {
  if (!heeftSessieIndex(lade)) return 0;
  return sessieIndexen.get(sleutelVan(lade))?.items.length ?? 0;
}

function scrubZoekObject(o: ZoekObject, lade: Lade): ZoekObject {
  const schoon = (v: unknown, max: number) => maskeerGeheimen(String(v ?? '').slice(0, max)).tekst;
  return {
    ...o,
    titel: schoon(o.titel, 500),
    omschrijving: schoon(o.omschrijving ?? '', 1000),
    tekst: schoon(o.tekst ?? '', 20000),
    trefwoorden: (o.trefwoorden ?? []).map((w) => schoon(w, 120)).filter(Boolean),
    pad: schoon(o.pad ?? '', 300),
    extra: { ...(o.extra ?? {}), inSessie: true, dekBeschermd: true },
    rechten: { userId: lade.userId, ruimte: lade.ruimte },
  };
}

async function laadDekBronnenUitDb(
  lade: Lade,
  dek: Buffer,
): Promise<{ klanten: ZoekObject[]; geheugen: ZoekObject[] }> {
  const klanten: ZoekObject[] = [];
  const geheugen: ZoekObject[] = [];

  // 1. CRM (app.klantrelatieboek) — розшифровуємо лише поки DEK відкритий.
  try {
    const crm = await leesKlantgegevens({ userId: lade.userId, ruimte: lade.ruimte });
    const kansenPerKlant = new Map<string, string[]>();
    const momentenPerKlant = new Map<string, string[]>();
    const takenPerKlant = new Map<string, string[]>();
    for (const k of crm.kansen) {
      const l = kansenPerKlant.get(k.klantId) ?? [];
      l.push(`${k.titel} (${k.fase})`);
      kansenPerKlant.set(k.klantId, l);
    }
    for (const m of crm.momenten) {
      const l = momentenPerKlant.get(m.klantId) ?? [];
      l.push(m.tekst);
      momentenPerKlant.set(m.klantId, l);
    }
    for (const t of crm.taken) {
      const l = takenPerKlant.get(t.klantId) ?? [];
      l.push(t.titel);
      takenPerKlant.set(t.klantId, l);
    }
    for (const kl of crm.klanten) {
      const ctx = [
        ...(kansenPerKlant.get(kl.id) ?? []),
        ...(momentenPerKlant.get(kl.id) ?? []),
        ...(takenPerKlant.get(kl.id) ?? []),
      ].join('\n');
      klanten.push(klantObject(lade, kl as unknown as Record<string, unknown>, ctx));
    }
  } catch {
    /* CRM недоступний або таблиця порожня */
  }

  // 2. Стрім пам’яті (app.geheugen_stroom_knopen) — через inLade + ontzegelMetDek.
  try {
    const rijen = await inLade(lade, async (q) => {
      const res = await q(
        `SELECT id, ruimte, sleutel, soort, titel, inhoud, samenvatting, inhoud_versleuteld,
                bron_dienst, labels, status,
                (extract(epoch FROM aangemaakt_op) * 1000)::bigint AS aangemaakt_op,
                (extract(epoch FROM bijgewerkt_op) * 1000)::bigint AS bijgewerkt_op
           FROM app.geheugen_stroom_knopen
          WHERE user_id = $1 AND ruimte = $2 AND status <> 'herroepen'
          ORDER BY vastgepind DESC, bijgewerkt_op DESC
          LIMIT 500`,
        [lade.userId, lade.ruimte],
      );
      return res.rows;
    });

    for (const r of rijen) {
      const sleutel = String(r.sleutel ?? '');
      let titel = String(r.titel ?? '');
      let inhoud = String(r.inhoud ?? '');
      let samenvatting = String(r.samenvatting ?? '');
      if (typeof r.inhoud_versleuteld === 'string' && r.inhoud_versleuteld.length > 0) {
        try {
          const raw = ontzegelMetDek(dek, r.inhoud_versleuteld, geheugenAad(lade.userId, lade.ruimte, sleutel));
          const parsed = JSON.parse(raw) as { titel?: string; inhoud?: string; samenvatting?: string };
          titel = String(parsed.titel ?? '');
          inhoud = String(parsed.inhoud ?? '');
          samenvatting = String(parsed.samenvatting ?? '');
        } catch {
          continue; // пошкоджений або чужий конверт не потрапляє в індекс
        }
      }
      geheugen.push(
        geheugenKnoopObject(lade, {
          id: r.id,
          sleutel,
          soort: r.soort,
          titel,
          inhoud,
          samenvatting,
          bronDienst: r.bron_dienst,
          labels: r.labels,
          aangemaaktOp: Number(r.aangemaakt_op || 0),
          bijgewerktOp: Number(r.bijgewerkt_op || 0),
        }),
      );
    }
  } catch {
    /* таблиця пам'яті недоступна */
  }

  return { klanten, geheugen };
}

export async function bouwSessieIndex(
  lade: Lade,
  opties: { forceer?: boolean } = {},
): Promise<{
  ok: boolean;
  stand: 'open' | 'gesloten' | 'uit';
  aantal: number;
  telling: Record<SessieIndexBron, number>;
}> {
  const kluisLade: KluisLade = {
    userId: lade.userId,
    ruimte: lade.ruimte === 'technisch' ? 'technisch' : 'prive',
  };
  const stand = await leesKluisStand(kluisLade);
  const dek = leesDekOpen(kluisLade);

  if (stand !== 'open' || !dek) {
    verwijderSessieIndex(lade);
    return {
      ok: false,
      stand: stand === 'uit' ? 'uit' : 'gesloten',
      aantal: 0,
      telling: { klant: 0, geheugen: 0 },
    };
  }

  const sleutel = sleutelVan(lade);
  if (!opties.forceer && heeftSessieIndex(lade)) {
    const cur = sessieIndexen.get(sleutel)!;
    return { ok: true, stand: 'open', aantal: cur.items.length, telling: { ...cur.telling } };
  }

  // Копіюємо DEK лише на час читання, потім перевіряємо, що сховище не закрили під час await.
  const fpVoor = dekVingerafdruk(dek);
  const ruw = testBronLader
    ? await testBronLader(lade, dek)
    : await laadDekBronnenUitDb(lade, dek);

  // Перевірка після await: якщо під час асинхронного читання ключ заблокували — негайно відкидаємо все!
  const dekNa = leesDekOpen(kluisLade);
  if (!dekNa || dekVingerafdruk(dekNa) !== fpVoor) {
    verwijderSessieIndex(lade);
    return { ok: false, stand: 'gesloten', aantal: 0, telling: { klant: 0, geheugen: 0 } };
  }

  nulEnVerwijder(sleutel);

  const items: SessieIndexItem[] = [];
  const telling: Record<SessieIndexBron, number> = { klant: 0, geheugen: 0 };

  for (const o of [...ruw.klanten, ...ruw.geheugen]) {
    if (o.bron !== 'klant' && o.bron !== 'geheugen') continue;
    const schoon = scrubZoekObject(o, lade);
    const volTekst = [schoon.titel, schoon.omschrijving, ...(schoon.trefwoorden ?? []), schoon.tekst]
      .filter(Boolean)
      .join('\n');
    const vecArr = lokaleHashTfidfEmbedding(volTekst, EMBEDDING_DIM);
    items.push({
      object: schoon,
      normTitel: zoekNorm(schoon.titel, 2000),
      normTekst: zoekNorm(volTekst, 20000),
      vector: Float32Array.from(vecArr),
    });
    telling[o.bron] += 1;
  }

  sessieIndexen.set(sleutel, {
    lade: { userId: lade.userId, ruimte: kluisLade.ruimte },
    dekVingerafdruk: fpVoor,
    opgebouwdOp: Date.now(),
    maxHouderTot: houdersMaxTot(kluisLade),
    items,
    telling,
  });

  void journaalSchrijf({
    actie: 'owner.zoek.sessie.geindexeerd',
    actor: lade.userId,
    service: 'hub',
    details: { ruimte: kluisLade.ruimte, aantallen: telling },
  });

  return { ok: true, stand: 'open', aantal: items.length, telling };
}

export type SessieZoekResultaat = {
  stand: 'open' | 'gesloten' | 'uit';
  items: ZoekTreffer[];
  semantisch: Array<{ treffer: ZoekTreffer; similariteit: number }>;
};

/**
 * Пошук в ефемерному індексі сесії (лексика + семантична косинусна близькість + RRF).
 * Якщо `Sleutelkluis` заблоковано або TTL вичерпано — миттєво занулює кеш і повертає порожній список.
 */
export async function zoekSessieIndex(
  lade: Lade,
  vraag: Pick<ZoekVraag, 'q' | 'bronnen' | 'soorten' | 'sinds' | 'tot'>,
  opties: { queryVector?: readonly number[]; limiet?: number } = {},
): Promise<SessieZoekResultaat> {
  const kluisLade: KluisLade = {
    userId: lade.userId,
    ruimte: lade.ruimte === 'technisch' ? 'technisch' : 'prive',
  };
  const dek = leesDekOpen(kluisLade);
  if (!dek) {
    verwijderSessieIndex(lade);
    return { stand: 'gesloten', items: [], semantisch: [] };
  }

  const gebouwd = await bouwSessieIndex(lade);
  if (!gebouwd.ok) {
    return { stand: gebouwd.stand, items: [], semantisch: [] };
  }

  const cur = sessieIndexen.get(sleutelVan(lade));
  if (!cur || !leesDekOpen(kluisLade)) {
    verwijderSessieIndex(lade);
    return { stand: 'gesloten', items: [], semantisch: [] };
  }

  const bronFilter = vraag.bronnen?.length ? new Set<ZoekBron>(vraag.bronnen) : null;
  const soortFilter = vraag.soorten?.length ? new Set<string>(vraag.soorten) : null;
  const qNorm = zoekNorm(vraag.q, 300);
  const tokens = zoekTokens(vraag.q, 8);
  const groepen = vraagGroepen(tokens, breidUit(tokens));
  const cyr = /[\u0400-\u04ff]/.test(vraag.q);
  const qVec = opties.queryVector ?? lokaleHashTfidfEmbedding(vraag.q, EMBEDDING_DIM);
  const limiet = Math.max(1, Math.min(100, Number(opties.limiet) || 20));

  const lexLijst: Array<{ key: string; item: SessieIndexItem; lexScore: number }> = [];
  const semLijst: Array<{ key: string; item: SessieIndexItem; sim: number }> = [];
  const perKey = new Map<string, { item: SessieIndexItem; lexScore: number; sim: number }>();

  for (const entry of cur.items) {
    const o = entry.object;
    if (bronFilter && !bronFilter.has(o.bron)) continue;
    if (soortFilter && !soortFilter.has(o.soort)) continue;
    if (vraag.sinds && o.bijgewerktOp < Number(vraag.sinds)) continue;
    if (vraag.tot && o.bijgewerktOp > Number(vraag.tot)) continue;

    const sig = qNorm
      ? signalenInGeheugen({
          vraagNorm: qNorm,
          groepen,
          titel: o.titel,
          omschrijving: o.omschrijving || '',
          tekst: `${(o.trefwoorden ?? []).join(' ')} ${o.tekst || ''}`,
          bijgewerktOp: o.bijgewerktOp,
        })
      : null;
    const lexScore = sig ? scoreVanSignalen(sig) : 0;
    const sim = cosinusSimilariteit(qVec, Array.from(entry.vector));
    const key = `${o.bron}:${o.id}`;

    if (lexScore > 0 || sim >= 0.12) {
      perKey.set(key, { item: entry, lexScore, sim });
      if (lexScore > 0) lexLijst.push({ key, item: entry, lexScore });
      if (sim >= 0.12) semLijst.push({ key, item: entry, sim });
    }
  }

  lexLijst.sort((a, b) => b.lexScore - a.lexScore);
  semLijst.sort((a, b) => b.sim - a.sim);

  const rrf = reciprocalRankFusion([
    { naam: 'lex', gewicht: 1.0, ids: lexLijst.map((x) => x.key) },
    { naam: 'sem', gewicht: 0.9, ids: semLijst.map((x) => x.key) },
  ]);

  const maxRrf = rrf[0]?.score || 1;
  const treffers: ZoekTreffer[] = [];
  const semantisch: Array<{ treffer: ZoekTreffer; similariteit: number }> = [];

  for (const r of rrf.slice(0, limiet)) {
    const rec = perKey.get(r.id);
    if (!rec) continue;
    const o = rec.item.object;
    const { fragment, afgeleid } = fragmentMetPosities(
      { titel: o.titel, omschrijving: o.omschrijving || '', tekst: o.tekst || '' },
      groepen,
      cyr,
      320,
    );
    const sig = qNorm
      ? signalenInGeheugen({
          vraagNorm: qNorm,
          groepen,
          titel: o.titel,
          omschrijving: o.omschrijving || '',
          tekst: o.tekst || '',
          bijgewerktOp: o.bijgewerktOp,
        })
      : null;
    const score = rec.lexScore > 0 ? rec.lexScore + r.score * 10 : r.score * 10;
    const treffer: ZoekTreffer = {
      id: o.id,
      bron: o.bron,
      soort: o.soort,
      titel: o.titel,
      titels: o.titels ?? {},
      omschrijving: o.omschrijving ?? '',
      pad: o.pad ?? '',
      route: o.route ?? null,
      taal: o.taal ?? '',
      formaat: o.formaat ?? '',
      bijgewerktOp: o.bijgewerktOp,
      extra: { ...(o.extra ?? {}), inSessie: true, semantisch: rec.sim >= 0.12 },
      integratie: o.rechten.integratie ?? '',
      score,
      percent: percentVan(r.score, maxRrf),
      uitleg: sig ? uitlegVan({ ...sig, ...afgeleid }) : [],
      fragment,
    };
    treffers.push(treffer);
    if (rec.sim >= 0.12) {
      semantisch.push({ treffer, similariteit: rec.sim });
    }
  }

  return { stand: 'open', items: treffers, semantisch };
}
