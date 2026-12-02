// Cloud vNext — EIGEN BESTANDEN (vlag cloud-vnext, migratie 0130): mappen, labels, favorieten, prullenbak (30 dagen), versies,
// upload in stukken en download, bovenop de BESTAANDE opslag (app.records: cloud_items_v1 + nieuwe collectie cloud_mappen_v1;
// bytes via server/platform/opslag.ts). Het contract staat in shared/cloud-vnext-model.ts; de browserkant is
// src/cloud-vnext/cloud-client.ts. De oude pagina blijft DEZELFDE records lezen: vNext voegt alleen velden toe
// (mapId, favoriet, verwijderdOp, versies, sha256, bron) — een record zonder die velden is «wortel, geen favoriet, niet in
// de prullenbak, zonder versies», dus er is geen datamigratie en niets gaat verloren.
//
// VASTE BESLISSINGEN
//   • records lezen ALTIJD met paginering (db.list limit 1000 + nextToken-lus, plafond 20 000) — de oude 100-records-afkap
//     (DEFAULT_LIST_LIMIT in server/platform/db.ts) is een bekende bug die hier niet terug mag komen;
//   • elke rij wordt ná het filter nog met hoortBij() tegen de lade gelegd (ladeFilter 'prive' matcht ook technische rijen niet
//     — maar rijen zónder ruimteveld wél, dus de dubbele controle is verplicht, zie shared/ruimte-scheiding.ts);
//   • verwijderen is eerst soft-delete (verwijderdOp); definitief alleen vanuit de prullenbak, en de prullenbak ruimt zichzelf
//     lui op: ouder dan PRULLENBAK_DAGEN → bytes en record weg bij de eerstvolgende blik (overzicht of prullenbaklijst);
//   • bij vervangen (upload met dezelfde naam in dezelfde map) blijft de vorige inhoud als versie (pad+bytes+sha256+tijd,
//     tot versiesMax; wat eruit valt wordt ook uit de opslag verwijderd); een versie heeft geen eigen mime — die blijft
//     van het bestand;
//   • uploadsessies: stukken op schijf in een tijdelijke map buiten de uploads-wortel (mkdtemp), strikt op volgorde
//     (offset == ontvangen), stuk ≤ stukMaxBytes ná base64, sha256-controle vóór storage.write, TTL 30 minuten;
//   • de MIME-regel is hier bewust RUIMER dan de capture-witte-lijst in backend/cloud-platform.ts (dit is een
//     bestandsbeheerder, geen inbox): alles mag, BEHALVE wat een browser als pagina of script zou uitvoeren
//     (text/html, xhtml, svg, alles met «javascript», uitvoerbare download-typen) → MIME_NIET_TOEGESTAAN;
//   • alles respecteert de lade (prive/technisch): ladeOf(userId) geeft buiten een bewaakte route de PERSOONLIJKE lade
//     (minste rechten), en opslagpaden lopen door cloudVoorvoegsel/padInLade uit backend/ruimte-cloud-agenda.ts.
//
// Foutcodes uit het contract: NAAM_ONGELDIG, MAP_ONBEKEND, MAP_DIEPTE, MAP_VOL, BESTAND_ONBEKEND, TAG_ONGELDIG, TE_GROOT,
// STUK_BUITEN_ORDE, SHA_MISMATCH, UPLOAD_ONBEKEND, NIET_IN_PRULLENBAK, MIME_NIET_TOEGESTAAN, LIMIET_BEREIKT; aanvullend
// (additief, in dezelfde stijl): MAP_IN_ZICHZELF (map in haar eigen tak verplaatsen), VERSIE_ONBEKEND (onbekende versie),
// ACTIE_ONGELDIG (onbekende actie in map/bestand/upload).
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, open, readdir, readFile, rename, rm, stat, statfs, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { db, error, json, storage } from '../server/platform';
import { alsSysteem, isAlleenLezen } from '../server/platform/context';
import type { RouterMiddleware } from '../server/platform/router';
import { can } from './rbac';
import {
  CLOUD_SORTERING, CLOUD_VNEXT_LIMIETEN as LIMIET, cloudSoort, mimeToegestaan as mimeToegestaanGedeeld, schoneNaam, schoneTag, veiligeMime, veiligUploadMime,
  type CloudArchiefIngang, type CloudBelangReden, type CloudBelangrijkheid, type CloudBestand, type CloudMap, type CloudSoort, type CloudSortering, type CloudVeiligheidStatus, type CloudVersie,
} from '../shared/cloud-vnext-model';
import { SESSIE_UREN_MAX, geldigStukOffset, ontbrekendeStukken, stukTotaal } from '../shared/cloud-overdracht-model';
import { hoortBij, ladeFilter, ladeVelden, type Lade } from '../shared/ruimte-scheiding';
import { cloudVoorvoegsel, ladeOf, padInLade, ruimteKop } from './ruimte-cloud-agenda';
import { vnextFoutAntwoord } from './cloud-vnext-fout';
import {
  MRCF_KOP_BYTES,
  cloudSql,
  isCloudSleutelGeslotenFout,
  isMrcf1Buffer,
  kluisStand,
  leesVersleuteldDeel,
  leesVersleuteldVolledig,
  ontleedMrcf1Kop,
  schrijfVersleuteldBufferNaarOpslag,
  schrijfVersleuteldVanPadNaarOpslag,
  sleutelkluisGeslotenAntwoord,
} from './cloud-opslag-versleuteling';
import {
  CLOUD_ARCHIEF_GRENZEN,
  controleerCloudVerzoekRechten,
  heeftUitvoerbareSignatuur,
  herkenMagischeSignatuur,
  isControleerbaarArchiefNaam,
  keurCloudBestandInvoer,
  metVeiligeDownloadKoppen,
  ontpakGzipBegrensd,
  ontpakZipVeilig,
} from './cloud-beveiliging';
import { cloudGebeurtenissenRoutes, noteerCloudGebeurtenis } from './cloud-gebeurtenissen';
import { meldCloudVoorZoekIndex, wisCloudUitZoekIndex } from './zoek/bronnen';

// ------------------------------------------------------------------------------------------------ opslagvormen
const ITEMS = 'cloud_items_v1';          // bestaande collectie van de oude pagina — zelfde records, extra velden
const MAPPEN = 'cloud_mappen_v1';        // nieuw (vNext): mappen per lade
const WERKRUIMTES = 'cloud_workspaces_v1';
const LEES_PLAFOND = 20_000;             // harde bovengrens van de nextToken-lus (tegen een ontspoorde collectie)

type Versie = { pad: string; bytes: number; sha256: string; op: string };
type ItemRecord = {
  ownerUserId?: string; ruimte?: string; workspaceId?: string; suggestedWorkspaceId?: string;
  kind?: 'file' | 'note' | 'link'; title?: string; originalName?: string; description?: string; textContent?: string;
  sourceUrl?: string; mimeType?: string; sizeBytes?: number; storagePath?: string; tags?: unknown; people?: string[];
  status?: string; aiState?: string; aiConfidence?: number; createdAt?: number; updatedAt?: number; openedAt?: number;
  // vNext-velden (ontbreken op oude records = wortel / geen favoriet / niet in de prullenbak / geen versies):
  mapId?: string | null; favoriet?: boolean; verwijderdOp?: string | null; gearchiveerdOp?: string | null; versies?: Versie[]; sha256?: string; bron?: string;
  fdekOmslag?: string; origineleMime?: string; versleuteld?: boolean; veiligheidStatus?: CloudVeiligheidStatus; veiligheidCodes?: string[];
};
type MapRecord = { ownerUserId?: string; ruimte?: string; naam?: string; ouderId?: string | null; createdAt?: number };
type WerkruimteRecord = { ownerUserId?: string; ruimte?: string; title?: string; status?: string; archivedAt?: number };
type MetId<T> = T & { id: string };

// ------------------------------------------------------------------------------------------------ kleine hulpjes (puur)
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const num = (v: unknown): number => (Number.isFinite(Number(v)) ? Number(v) : 0);
const idOfNull = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 && v.length <= 200 ? v : null);
const iso = (ms: number): string => new Date(ms > 0 ? ms : Date.now()).toISOString();
const zonderId = <T extends { id?: string }>(r: T): Omit<T, 'id'> => { const { id: _id, ...rest } = r; return rest; };
const extensie = (naam: string): string => { const m = /\.([A-Za-z0-9]{1,10})$/.exec(naam); return m ? `.${m[1].toLowerCase()}` : ''; };
// Lineair (één tekenklasse, geen herhaalde groep): een groep-herhaling zoals (?:…{4})* laat de V8-regexmotor recursief
// terugkeren en gaf «Maximum call stack size exceeded» op een stuk van 4 MiB. De lengte-eis (veelvoud van 4) staat bij de aanroep.
const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;
const fout = (code: string): never => { throw new Error(code); };

/** MIME normaliseren (kleine letters, zonder parameters) en keuren. Ruimer dan capture — zie de kop van dit bestand. */
export const schoneMime = (raw: unknown): string => str(raw).split(';')[0].trim().toLowerCase().slice(0, 160);
// SEC-002 (wolk-09): de keuring staat nu in shared/cloud-vnext-model.ts (ook flash, vbscript, x-httpd-*; XML-familie → text/plain
// via veiligeMime), zodat upload, archief, Drive→eigen en de uitgaande antwoorden dezelfde regel volgen.
export const mimeToegestaan = (mime: string): boolean => mimeToegestaanGedeeld(mime);
/** Het type waarmee een record de server verlaat (lijst, download): nooit een actief type of XML-document. */
const uitMime = (raw: unknown): string => (str(raw) ? veiligeMime(raw) : '');

const isTabelOntbreekt = (err: unknown): boolean => (err as { code?: string } | null)?.code === '42P01';
const UUID_VORM = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ontsnapLike = (s: string): string => s.replace(/[\\%_]/g, (m) => `\\${m}`);

type SlimmeMetaRij = {
  categorieId?: string | null;
  zaakId?: string | null;
  belangrijkheid?: CloudBelangrijkheid;
  belangRedenen?: CloudBelangReden[];
  actieNodig?: boolean;
  vervaldatum?: string | null;
  bedragCenten?: number | null;
  valuta?: string;
  gearchiveerdOp?: string | null;
  veiligheidStatus?: CloudVeiligheidStatus;
  versleuteld?: boolean;
};

function rijNaarSlimmeMeta(m: Record<string, any>): SlimmeMetaRij {
  return {
    categorieId: m.categorie_id ? String(m.categorie_id) : null,
    zaakId: m.zaak_id ? String(m.zaak_id) : null,
    belangrijkheid: (['dringend', 'belangrijk', 'aandacht', 'gewoon'] as const).includes(str(m.belangrijkheid) as any)
      ? (str(m.belangrijkheid) as CloudBelangrijkheid)
      : 'gewoon',
    belangRedenen: Array.isArray(m.belang_redenen) ? (m.belang_redenen as CloudBelangReden[]) : [],
    actieNodig: m.actie_nodig === true,
    vervaldatum: m.verval_iso ? String(m.verval_iso) : null,
    bedragCenten: m.bedrag_centen !== null && m.bedrag_centen !== undefined ? Number(m.bedrag_centen) : null,
    valuta: str(m.valuta),
    gearchiveerdOp: m.gearchiveerd_op ? new Date(m.gearchiveerd_op).toISOString() : null,
    veiligheidStatus: (['veilig', 'geneutraliseerd', 'waarschuwing'] as const).includes(str(m.veiligheid_status) as any)
      ? (str(m.veiligheid_status) as CloudVeiligheidStatus)
      : 'veilig',
    versleuteld: m.versleuteld === true,
  };
}

function metaRijNaarBestand(m: Record<string, any>): CloudBestand {
  const kind: 'file' | 'note' | 'link' = m.kind === 'note' || m.kind === 'link' ? m.kind : 'file';
  const naam = (str(m.naam).trim() || str(m.originele_naam).trim() || 'Без назви').slice(0, LIMIET.naamMax);
  const soort: CloudSoort =
    kind === 'note'
      ? 'notitie'
      : kind === 'link'
        ? 'link'
        : cloudSoort(str(m.mime), str(m.originele_naam) || naam);
  const meta = rijNaarSlimmeMeta(m);
  const aangemaaktIso = m.aangemaakt_op ? new Date(m.aangemaakt_op).toISOString() : iso(0);
  const bijgewerktIso = m.bijgewerkt_op ? new Date(m.bijgewerkt_op).toISOString() : aangemaaktIso;
  return {
    id: String(m.id),
    naam,
    soort,
    mime: uitMime(m.mime),
    bytes: Number(m.bytes || 0),
    sha256: str(m.sha256),
    mapId: idOfNull(m.map_id),
    workspaceId: idOfNull(m.legacy_workspace_id),
    tags: Array.isArray(m.tags) ? (m.tags as unknown[]).map((t) => String(t)).filter(Boolean).slice(0, LIMIET.tagsMax) : [],
    favoriet: m.favoriet === true,
    kind,
    ...(kind === 'link' && str(m.bron_url) ? { url: str(m.bron_url) } : {}),
    aangemaaktOp: aangemaaktIso,
    bijgewerktOp: bijgewerktIso,
    geopendOp: m.geopend_op ? new Date(m.geopend_op).toISOString() : null,
    verwijderdOp: m.verwijderd_op ? new Date(m.verwijderd_op).toISOString() : null,
    versies: Number(m.versies_aantal || 0),
    bron: str(m.bron) || (kind === 'note' ? 'notitie' : kind === 'link' ? 'link' : 'capture'),
    ...(meta.categorieId !== undefined ? { categorieId: meta.categorieId } : {}),
    ...(meta.zaakId !== undefined ? { zaakId: meta.zaakId } : {}),
    ...(meta.belangrijkheid ? { belangrijkheid: meta.belangrijkheid } : {}),
    ...(meta.belangRedenen?.length ? { belangRedenen: meta.belangRedenen } : {}),
    ...(meta.actieNodig !== undefined ? { actieNodig: meta.actieNodig } : {}),
    ...(meta.vervaldatum !== undefined ? { vervaldatum: meta.vervaldatum } : {}),
    ...(meta.bedragCenten !== undefined ? { bedragCenten: meta.bedragCenten } : {}),
    ...(meta.valuta ? { valuta: meta.valuta } : {}),
    ...(meta.gearchiveerdOp !== undefined ? { gearchiveerdOp: meta.gearchiveerdOp } : {}),
    veiligheidStatus: meta.veiligheidStatus ?? 'veilig',
    versleuteld: meta.versleuteld ?? false,
  };
}

async function leesEnkelMetaRij(lade: Lade, id: string): Promise<SlimmeMetaRij | undefined> {
  try {
    const res = await cloudSql(
      lade,
      `SELECT id, categorie_id, zaak_id, belangrijkheid, belang_redenen, actie_nodig,
              to_char(vervaldatum, 'YYYY-MM-DD') AS verval_iso,
              bedrag_centen, valuta, gearchiveerd_op, veiligheid_status, versleuteld
         FROM app.cloud_bestanden_meta
        WHERE id = $1 AND user_id = $2 AND ruimte = $3
        LIMIT 1`,
      [id, lade.userId, lade.ruimte],
      { lezen: true },
    );
    return res.rows[0] ? rijNaarSlimmeMeta(res.rows[0]) : undefined;
  } catch (err) {
    if (isTabelOntbreekt(err)) return undefined;
    throw err;
  }
}

async function slimmeMetaKaartVanLade(lade: Lade): Promise<Map<string, SlimmeMetaRij>> {
  const kaart = new Map<string, SlimmeMetaRij>();
  try {
    const res = await cloudSql(
      lade,
      `SELECT id, categorie_id, zaak_id, belangrijkheid, belang_redenen, actie_nodig,
              to_char(vervaldatum, 'YYYY-MM-DD') AS verval_iso,
              bedrag_centen, valuta, gearchiveerd_op, veiligheid_status, versleuteld
         FROM app.cloud_bestanden_meta
        WHERE user_id = $1 AND ruimte = $2`,
      [lade.userId, lade.ruimte],
      { lezen: true },
    );
    for (const m of res.rows) {
      kaart.set(String(m.id), rijNaarSlimmeMeta(m));
    }
  } catch (err) {
    if (isTabelOntbreekt(err)) return kaart;
    throw err;
  }
  return kaart;
}

/** De soort van een record: notitie/link op kind, anders uit MIME + naam (shared/cloud-vnext-model.ts). */
const soortVan = (r: ItemRecord): CloudSoort => (r.kind === 'note' ? 'notitie' : r.kind === 'link' ? 'link' : cloudSoort(str(r.mimeType), str(r.originalName) || str(r.title)));
const buitenNaam = (r: ItemRecord): string => (str(r.title).trim() || str(r.originalName).trim() || 'Без назви').slice(0, LIMIET.naamMax);
const naarBuiten = (r: MetId<ItemRecord>, meta?: SlimmeMetaRij): CloudBestand => ({
  id: r.id, naam: buitenNaam(r), soort: soortVan(r), mime: uitMime(r.mimeType), bytes: num(r.sizeBytes),
  sha256: str(r.sha256), mapId: idOfNull(r.mapId), workspaceId: idOfNull(r.workspaceId),
  tags: Array.isArray(r.tags) ? (r.tags as unknown[]).map((t) => String(t)).filter(Boolean).slice(0, LIMIET.tagsMax) : [],
  favoriet: r.favoriet === true, kind: r.kind === 'note' || r.kind === 'link' ? r.kind : 'file',
  ...(r.kind === 'link' && str(r.sourceUrl) ? { url: str(r.sourceUrl) } : {}),
  aangemaaktOp: iso(num(r.createdAt)), bijgewerktOp: iso(num(r.updatedAt) || num(r.createdAt)),
  geopendOp: num(r.openedAt) > 0 ? iso(num(r.openedAt)) : null, verwijderdOp: str(r.verwijderdOp) || null,
  versies: Array.isArray(r.versies) ? r.versies.length : 0,
  bron: str(r.bron) || (r.kind === 'note' ? 'notitie' : r.kind === 'link' ? 'link' : 'capture'),
  ...(meta?.categorieId !== undefined ? { categorieId: meta.categorieId } : {}),
  ...(meta?.zaakId !== undefined ? { zaakId: meta.zaakId } : {}),
  ...(meta?.belangrijkheid ? { belangrijkheid: meta.belangrijkheid } : {}),
  ...(meta?.belangRedenen?.length ? { belangRedenen: meta.belangRedenen } : {}),
  ...(meta?.actieNodig !== undefined ? { actieNodig: meta.actieNodig } : {}),
  ...(meta?.vervaldatum !== undefined ? { vervaldatum: meta.vervaldatum } : {}),
  ...(meta?.bedragCenten !== undefined ? { bedragCenten: meta.bedragCenten } : {}),
  ...(meta?.valuta ? { valuta: meta.valuta } : {}),
  ...(meta?.gearchiveerdOp !== undefined ? { gearchiveerdOp: meta.gearchiveerdOp } : {}),
  veiligheidStatus: meta?.veiligheidStatus ?? r.veiligheidStatus ?? 'veilig',
  versleuteld: meta?.versleuteld ?? (r.versleuteld === true),
});
const buitenMap = (m: MetId<MapRecord>, aantal?: number): CloudMap => ({ id: m.id, naam: str(m.naam) || 'Map', ouderId: idOfNull(m.ouderId), aangemaaktOp: iso(num(m.createdAt)), ...(aantal === undefined ? {} : { aantal }) });

// ------------------------------------------------------------------------------------------------ lezen mét paginering
/** ALLE records van een collectie voor dit filter: db.list in een nextToken-lus (limit 1000), plafond 20 000. */
async function alleRecords<T>(collectie: string, filter: Record<string, unknown>): Promise<Array<MetId<T>>> {
  const uit: Array<MetId<T>> = [];
  let token: string | undefined;
  while (uit.length < LEES_PLAFOND) {
    const blad = await db.list<T>(collectie, { filter, limit: 1000, ...(token ? { nextToken: token } : {}) });
    uit.push(...(blad.items as unknown as Array<MetId<T>>));
    if (!blad.nextToken) break;
    token = blad.nextToken;
  }
  return uit;
}
const eigenItems = async (lade: Lade) => (await alleRecords<ItemRecord>(ITEMS, ladeFilter(lade))).filter((r) => hoortBij(r, lade));
const eigenMappen = async (lade: Lade) => (await alleRecords<MapRecord>(MAPPEN, ladeFilter(lade))).filter((r) => hoortBij(r, lade));
const eenItem = async (lade: Lade, id: unknown): Promise<MetId<ItemRecord> | null> => {
  const schoon = idOfNull(id);
  if (!schoon) return null;
  const [r] = await db.get<ItemRecord>(ITEMS, [schoon]);
  return r && hoortBij(r, lade) ? { ...r, id: schoon } : null;
};

// ------------------------------------------------------------------------------------------------ mappenrekenen (puur)
/** De keten wortel → … → map (voor het broodkruimelpad en de dieptecontrole); veilig tegen kringen en kapotte ouders. */
function ketting(mappen: Array<MetId<MapRecord>>, id: string | null): Array<MetId<MapRecord>> {
  const perId = new Map(mappen.map((m) => [m.id, m]));
  const uit: Array<MetId<MapRecord>> = [];
  const gezien = new Set<string>();
  let huidig = id ? perId.get(id) : undefined;
  while (huidig && !gezien.has(huidig.id)) { gezien.add(huidig.id); uit.unshift(huidig); huidig = idOfNull(huidig.ouderId) ? perId.get(String(huidig.ouderId)) : undefined; }
  return uit;
}
const diepte = (mappen: Array<MetId<MapRecord>>, id: string | null): number => ketting(mappen, id).length;
/** Alle nazaten (kinderen, kleinkinderen, …) van een map. */
function nazaten(mappen: Array<MetId<MapRecord>>, id: string): Set<string> {
  const uit = new Set<string>([id]);
  let gegroeid = true;
  while (gegroeid) { gegroeid = false; for (const m of mappen) { const ouder = idOfNull(m.ouderId); if (ouder && uit.has(ouder) && !uit.has(m.id)) { uit.add(m.id); gegroeid = true; } } }
  uit.delete(id);
  return uit;
}
/** De hoogte van de tak onder (en mét) deze map: 1 = alleen zijzelf. Voor de dieptecontrole bij verplaatsen. */
function hoogte(mappen: Array<MetId<MapRecord>>, id: string): number {
  let hoogste = 1;
  for (const onder of nazaten(mappen, id)) {
    const k = ketting(mappen, onder);
    const vanaf = k.findIndex((m) => m.id === id);
    if (vanaf >= 0) hoogste = Math.max(hoogste, k.length - vanaf);
  }
  return hoogste;
}

// ------------------------------------------------------------------------------------------------ prullenbak en bytes
/** Bytes van dit record (huidige inhoud + alle versies) uit de opslag halen — alleen paden die écht in deze lade liggen. */
async function bytesWeg(lade: Lade, r: ItemRecord): Promise<void> {
  const paden = [str(r.storagePath), ...(Array.isArray(r.versies) ? r.versies.map((v) => str(v?.pad)) : [])]
    .filter((p) => p && padInLade(p, lade));
  if (paden.length) await storage.delete(paden).catch(() => undefined);
}
async function definitiefWeg(lade: Lade, r: MetId<ItemRecord>): Promise<void> {
  await bytesWeg(lade, r);
  await db.delete(ITEMS, [r.id]);
  await wisCloudUitZoekIndex(lade, [r.id]);
}
/** Lui opruimen: wat langer dan PRULLENBAK_DAGEN in de prullenbak ligt, verdwijnt echt. Geeft de overgebleven records terug. */
async function prullenbakOpruimen(lade: Lade, items: Array<MetId<ItemRecord>>): Promise<Array<MetId<ItemRecord>>> {
  const grens = Date.now() - LIMIET.prullenbakDagen * 24 * 3600 * 1000;
  const oud = items.filter((r) => { const op = Date.parse(str(r.verwijderdOp)); return Number.isFinite(op) && op < grens; });
  for (const r of oud) await definitiefWeg(lade, r);
  return oud.length ? items.filter((r) => !oud.includes(r)) : items;
}

async function prullenbakOpruimenUitMeta(lade: Lade): Promise<void> {
  const grensMs = Date.now() - LIMIET.prullenbakDagen * 24 * 3600 * 1000;
  const oudRes = await cloudSql<{ id: string }>(
    lade,
    `SELECT id FROM app.cloud_bestanden_meta
      WHERE user_id = $1 AND ruimte = $2 AND verwijderd_op IS NOT NULL AND verwijderd_op < to_timestamp($3 / 1000.0)
      LIMIT 200`,
    [lade.userId, lade.ruimte, grensMs],
    { lezen: true },
  );
  for (const rij of oudRes.rows) {
    const r = await eenItem(lade, rij.id);
    if (r) await definitiefWeg(lade, r);
  }
}

// ------------------------------------------------------------------------------------------------ uploadsessies (OP SCHIJF)
// Sinds 29.10.2026 leeft elke uploadsessie op de SCHIJF van de server: `<UPLOADS_DIR>/.vnext-sessies/<uuid>/` met
// `sessie.json` (wie, wat, welke stukken binnen zijn) en het sparse-bestand `inhoud`. Daardoor overleeft een upload een
// netwerkbreuk, een gesloten tabblad én een serverherstart: de client vraagt 'status' of 'zoek' en gaat verder bij
// precies de ontbrekende stukken. Stukken mogen PARALLEL en in ELKE volgorde aankomen (positionele writes op het
// stukMax-raster; hetzelfde stuk nogmaals is idempotent). De geheugen-Map is alleen een cache; de waarheid staat op
// schijf en wordt atomisch (tmp+rename) bijgewerkt. TTL: SESSIE_UREN_MAX uur; opruimen gebeurt lui bij elke aanroep.
// De mapnaam begint met een punt: zulke paden kan resolveStoragePath nooit opleveren, dus de sessieboom en de echte
// opslag kunnen elkaar niet raken.
type UploadSessie = {
  userId: string; ruimte: Lade['ruimte']; naam: string; mime: string; bytes: number; mapId: string | null;
  vervangId?: string | null;
  origineleMime?: string; veiligheidStatus?: CloudVeiligheidStatus; veiligheidCodes?: string[];
  stukken: Set<number>; laatst: number; slot: Promise<void>;
};
const sessies = new Map<string, UploadSessie>();
const SESSIE_TTL_MS = SESSIE_UREN_MAX * 3600 * 1000;
// toets-g10d №1: een sessie die nog GEEN byte ontving, leeft maar 2 uur (een aankondiging alleen houdt geen schijf vast);
// wie vordert, houdt de lange termijn van SESSIE_UREN_MAX.
const LEEG_TTL_MS = 2 * 3600 * 1000;
/** Is deze sessie verlopen (lange termijn, of korte termijn zonder één ontvangen byte)? */
const verlopen = (s: { laatst: number; stukken: Set<number> }, nu = Date.now()): boolean => nu - s.laatst > SESSIE_TTL_MS || (s.stukken.size === 0 && nu - s.laatst > LEEG_TTL_MS);
const SESSIES_PER_MENS = 8;
const SESSIE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const sessieWortel = () => join(resolve(process.env.UPLOADS_DIR || '/srv/data/uploads'), '.vnext-sessies');
const sessieDir = (id: string) => { if (!SESSIE_ID.test(id)) fout('UPLOAD_ONBEKEND'); return join(sessieWortel(), id); };
const inhoudPad = (id: string) => join(sessieDir(id), 'inhoud');
const stukLengte = (index: number, bytes: number) => Math.min(LIMIET.stukMaxBytes, bytes - index * LIMIET.stukMaxBytes);
const ontvangenBytes = (s: UploadSessie) => { let n = 0; for (const i of s.stukken) n += stukLengte(i, s.bytes); return n; };

/** De vrije ruimte op de uploadschijf — overschrijfbaar voor tests (SCHIJF_VOL is anders niet na te bootsen). */
let vrijeBytes = async (): Promise<number | null> => {
  try { const s = await statfs(sessieWortel()); return Number(s.bavail) * Number(s.bsize); } catch { return null; }
};
const SCHIJF_RESERVE = 256 * 1024 * 1024;
// SEC-002 (wolk-04, 12.11.2026) — DE SCHIJF IS VAN IEDEREEN.
//   • «begin» telt de nog NIET ontvangen bytes van ALLE open sessies (alle mensen) mee: vroeger zag elke nieuwe sessie dezelfde
//     vrije ruimte (het inhoudsbestand begint leeg), zodat acht sessies van «net minder dan vrij» samen de schijf vulden;
//   • «stuk» schrijft niet meer zodra de vrije ruimte onder SCHIJF_BODEM zakt (SCHIJF_VOL; de sessie blijft, later hervatten kan);
//   • optioneel een quota per mens: CLOUD_EIGEN_QUOTA_BYTES (bewaarde bytes + versies + aangekondigde bytes van open sessies);
//     de eigenaar van de server valt erbuiten; zonder de instelling geen verzonnen plafond (zoals voorheen);
//   • opruimen bekijkt ALLE sessiemappen (niet alleen de eerste 200): bij de eerste aanroep na de start en daarna hoogstens
//     eens per VOLLEDIGE_RONDE_MS; tussendoor alleen het geheugen.
const SCHIJF_BODEM = 64 * 1024 * 1024;
const VOLLEDIGE_RONDE_MS = 10 * 60 * 1000;
// aanv-ronde1-09: een map zonder sessie.json die jonger is dan dit, is een «begin» die nog bezig is — niet weggooien.
const WEES_JONG_MS = 10 * 60 * 1000;
let laatsteVolledigeRonde = 0;
/**
 * Ruimte die open sessies nog zullen innemen (aangekondigd min al ontvangen), gezien vanuit `userId`.
 * toets-g10d №1: een aankondiging is gratis, dus mag die van ANDEREN nooit de hele schijf opeisen: de eigen sessies tellen
 * volledig, die van alle anderen samen hoogstens ANDERMANS_DEEL van de vrije ruimte boven de reserve. Volloopt de schijf toch
 * (iedereen stuurt echt), dan houdt de bodem bij «stuk» (SCHIJF_BODEM) haar tegen — dat is de harde grens.
 */
const ANDERMANS_DEEL = 0.5;
const beloofdeBytes = (userId: string, vrij: number | null): number => {
  let eigen = 0, anderen = 0;
  for (const s of sessies.values()) { const rest = Math.max(0, s.bytes - ontvangenBytes(s)); if (s.userId === userId) eigen += rest; else anderen += rest; }
  const plafond = vrij === null ? anderen : Math.max(0, Math.floor((vrij - SCHIJF_RESERVE) * ANDERMANS_DEEL));
  return eigen + Math.min(anderen, plafond);
};
/** De ingestelde quota per mens in bytes, of null (geen quota). */
const quotaBytes = (): number | null => { const q = Number(process.env.CLOUD_EIGEN_QUOTA_BYTES); return Number.isSafeInteger(q) && q > 0 ? q : null; };
/** Wat deze mens nu in de eigen opslag bewaart (beide laden, prullenbak en versies inbegrepen). */
async function gebruikteBytes(userId: string): Promise<number> {
  const items = await alleRecords<ItemRecord>(ITEMS, { ownerUserId: userId });
  let n = 0;
  for (const r of items) {
    if (str(r.ownerUserId) !== userId) continue;
    n += num(r.sizeBytes);
    if (Array.isArray(r.versies)) for (const v of r.versies) n += num(v?.bytes);
  }
  return n;
}
/**
 * Quota-oordeel voor `extra` nieuwe bytes van deze mens (ook voor backend/cloud-vnext-taken.ts, Drive → eigen).
 * null = mag; anders de cijfers voor het antwoord QUOTA_BEREIKT.
 */
type QuotaStand = { quota: number; gebruikt: number };
type QuotaWeigering = { quotaBytes: number; gebruiktBytes: number; openBytes: number; nodigBytes: number };
/** toets-g10d №2: bytes die een lopend uitpakken al heeft geclaimd (per mens), zodat een gelijktijdige aanvraag ze meetelt. */
const quotaGeclaimd = new Map<string, number>();
/** Stand uit de database (await!) — null = geen quota voor deze mens. */
export async function eigenQuotaStand(userId: string, rol: string | undefined): Promise<QuotaStand | null> {
  const quota = quotaBytes();
  if (quota === null || rol === 'owner') return null;
  return { quota, gebruikt: await gebruikteBytes(userId) };
}
/**
 * SYNCHROON oordeel: stand + de open sessies en claims van DIT moment. toets-g10d №2: wie de quota bewaakt, roept dit aan zonder
 * await tussen het oordeel en het vastleggen (sessies.set / claim) — anders zagen gelijktijdige «begin» allemaal de stand «vóór».
 */
export function quotaOordeel(stand: QuotaStand | null, userId: string, extra: number): QuotaWeigering | null {
  if (!stand) return null;
  let open = quotaGeclaimd.get(userId) || 0;
  for (const s of sessies.values()) if (s.userId === userId) open += s.bytes;
  return stand.gebruikt + open + extra > stand.quota ? { quotaBytes: stand.quota, gebruiktBytes: stand.gebruikt, openBytes: open, nodigBytes: extra } : null;
}
/**
 * Quota-oordeel voor `extra` nieuwe bytes van deze mens (ook voor backend/cloud-vnext-taken.ts, Drive → eigen).
 * null = mag; anders de cijfers voor het antwoord QUOTA_BEREIKT.
 */
export async function eigenQuotaWeigering(userId: string, rol: string | undefined, extra: number): Promise<QuotaWeigering | null> {
  return quotaOordeel(await eigenQuotaStand(userId, rol), userId, extra);
}

/** sessie.json atomisch wegschrijven; schrijfacties per sessie geserialiseerd via de slot-keten. */
function sessieBewaar(id: string, s: UploadSessie): Promise<void> {
  s.slot = s.slot.then(async () => {
    const tmp = join(sessieDir(id), `.json-${randomBytes(6).toString('hex')}`);
    const data = {
      userId: s.userId, ruimte: s.ruimte, naam: s.naam, mime: s.mime, bytes: s.bytes, mapId: s.mapId,
      vervangId: s.vervangId || null,
      origineleMime: s.origineleMime || s.mime,
      veiligheidStatus: s.veiligheidStatus || 'veilig',
      veiligheidCodes: s.veiligheidCodes || [],
      stukken: [...s.stukken].sort((a, b) => a - b), laatst: s.laatst,
    };
    await writeFile(tmp, JSON.stringify(data), { mode: 0o600 });
    await rename(tmp, join(sessieDir(id), 'sessie.json'));
  }).catch(() => undefined);
  return s.slot;
}
/** Een sessie van schijf LEZEN (zonder iets in het geheugen te zetten). null = bestaat niet (nog niet) of kapot. */
async function sessieLees(id: string): Promise<UploadSessie | null> {
  try {
    const rauw = JSON.parse(await readFile(join(sessieDir(id), 'sessie.json'), 'utf8')) as Record<string, unknown>;
    const bytes = Number(rauw.bytes);
    if (!str(rauw.userId) || !Number.isInteger(bytes) || bytes < 1 || bytes > LIMIET.uploadMaxBytes) return null;
    const vs = str(rauw.veiligheidStatus);
    const s: UploadSessie = {
      userId: str(rauw.userId), ruimte: rauw.ruimte === 'technisch' ? 'technisch' : 'prive', naam: schoneNaam(rauw.naam) || 'bestand',
      mime: veiligeMime(rauw.mime), bytes, mapId: idOfNull(rauw.mapId),
      vervangId: idOfNull(rauw.vervangId),
      origineleMime: str(rauw.origineleMime) || veiligeMime(rauw.mime),
      veiligheidStatus: vs === 'geneutraliseerd' || vs === 'waarschuwing' ? vs : 'veilig',
      veiligheidCodes: Array.isArray(rauw.veiligheidCodes) ? rauw.veiligheidCodes.map(String) : [],
      stukken: new Set((Array.isArray(rauw.stukken) ? rauw.stukken : []).map(Number).filter((i) => Number.isInteger(i) && i >= 0 && i < stukTotaal(bytes))),
      laatst: num(rauw.laatst) || Date.now(), slot: Promise.resolve(),
    };
    return s;
  } catch { return null; }
}
/** Een sessie van schijf terughalen (na een herstart of in een ander proces-leven); wat intussen in het geheugen staat, wint. */
async function sessieLaad(id: string): Promise<UploadSessie | null> {
  const s = await sessieLees(id);
  if (!s) return null;
  const al = sessies.get(id);
  if (al) return al;
  sessies.set(id, s);
  return s;
}
async function sessieWeg(id: string): Promise<void> {
  sessies.delete(id);
  if (SESSIE_ID.test(id)) await rm(join(sessieWortel(), id), { recursive: true, force: true }).catch(() => undefined);
}
/**
 * Lui opruimen: verlopen sessies uit het geheugen; en — bij de eerste aanroep na de start en daarna hoogstens eens per
 * VOLLEDIGE_RONDE_MS — ALLE mappen op schijf: verlopen sessies en wezen weg, levende sessies in het geheugen (zodat de grens
 * per mens en de schijfrekening ook na een herstart kloppen).
 * aanv-ronde1-09: een sessie die tijdens deze ronde in het geheugen verschijnt (een «begin» die bezig is) en een map zonder
 * sessie.json die jonger is dan WEES_JONG_MS worden NIET aangeraakt — vroeger wiste een parallel verzoek zo een nieuwe sessie.
 */
async function sessiesOpruimen(nu = Date.now()): Promise<void> {
  for (const [id, s] of sessies) if (verlopen(s, nu)) await sessieWeg(id);
  if (laatsteVolledigeRonde && nu - laatsteVolledigeRonde < VOLLEDIGE_RONDE_MS && nu >= laatsteVolledigeRonde) return;
  laatsteVolledigeRonde = nu;
  let namen: string[];
  try { namen = (await readdir(sessieWortel())).filter((n) => SESSIE_ID.test(n)); } catch { return; /* geen sessieboom */ }
  for (const id of namen) {
    if (sessies.has(id)) continue;
    const s = await sessieLees(id);
    if (sessies.has(id)) continue; // intussen geregistreerd (begin of eigenSessie): van hen
    if (!s) {
      const st = await stat(join(sessieWortel(), id)).catch(() => null);
      if (!st || nu - st.mtimeMs < WEES_JONG_MS || sessies.has(id)) continue;
      await rm(join(sessieWortel(), id), { recursive: true, force: true }).catch(() => undefined);
    } else if (verlopen(s, nu)) await sessieWeg(id);
    else sessies.set(id, s);
  }
}
/** De sessie van DEZE mens in DEZE lade — eerst het geheugen, dan de schijf. Verlopen → SESSIE_VERLOPEN. */
async function eigenSessie(id: unknown, userId: string, lade: Lade): Promise<{ id: string; s: UploadSessie }> {
  const schoon = idOfNull(id) || fout('UPLOAD_ONBEKEND');
  if (!SESSIE_ID.test(schoon)) fout('UPLOAD_ONBEKEND');
  const s = sessies.get(schoon) ?? await sessieLaad(schoon) ?? fout('UPLOAD_ONBEKEND');
  if (s.userId !== userId || s.ruimte !== lade.ruimte) fout('UPLOAD_ONBEKEND');
  if (verlopen(s)) { await sessieWeg(schoon); fout('SESSIE_VERLOPEN'); }
  return { id: schoon, s };
}

/** Alleen voor tests: het geheugen leegmaken (nabootsing van een herstart) en de schijfmeting vervangen. */
export const cloudVnextProef = {
  wisSessieGeheugen: () => { sessies.clear(); laatsteVolledigeRonde = 0; },
  /** De volgende aanroep doet weer een volledige ronde over de schijf (zonder het geheugen te wissen). */
  volledigeRondeNu: () => { laatsteVolledigeRonde = 0; },
  opruimenNu: (nu?: number) => sessiesOpruimen(nu),
  zetVrijeBytes: (fn: (() => Promise<number | null>) | null) => {
    vrijeBytes = fn ?? (async () => { try { const s = await statfs(sessieWortel()); return Number(s.bavail) * Number(s.bsize); } catch { return null; } });
  },
};

// ------------------------------------------------------------------------------------------------ mappenboom, lege bestanden & archieven (CLOUD-001)
const ARCHIEF_INVOER_MAX = CLOUD_ARCHIEF_GRENZEN.maxInvoerBytes;
const ARCHIEF_UITPAK_MAX = CLOUD_ARCHIEF_GRENZEN.maxTotaalUitgepaktBytes;
const ARCHIEF_ITEMS_MAX = CLOUD_ARCHIEF_GRENZEN.maxItems;

function isMacSysteemArchiefPad(rauw: string): boolean {
  const delen = String(rauw || '').replace(/\\/g, '/').trim().replace(/^\/+|\/+$/g, '').split('/').filter(Boolean);
  return delen.length > 0 && (delen[0] === '__MACOSX' || delen[delen.length - 1] === '.DS_Store');
}

function schoonArchiefSegmenten(rauw: string): { segmenten: string[]; isMap: boolean } | null {
  const tekst = String(rauw || '').replace(/\\/g, '/').trim();
  if (!tekst || tekst.length > 600 || /[\u0000-\u001f]/.test(tekst)) return null;
  if (tekst.startsWith('/') || /^[A-Za-z]:/.test(tekst)) return null;
  const isMap = tekst.endsWith('/');
  const rauweDelen = tekst.replace(/\/+$/g, '').split('/').filter(Boolean);
  if (!rauweDelen.length) return null;
  if (rauweDelen.some((s) => s === '.' || s === '..')) return null;
  if (rauweDelen[0] === '__MACOSX' || rauweDelen[rauweDelen.length - 1] === '.DS_Store') return null;
  const segmenten = rauweDelen.map((s) => schoneNaam(s));
  if (segmenten.some((s) => !s)) return null;
  return { segmenten, isMap };
}

function heeftGeldigeTarKop(kop: Uint8Array | Buffer): boolean {
  if (!kop || kop.length < 512) return false;
  if (herkenMagischeSignatuur(kop) === 'tar') return true;
  let nietNul = false;
  for (let i = 0; i < 100; i += 1) {
    if (kop[i] !== 0) { nietNul = true; break; }
  }
  if (!nietNul) return false;
  const chkTekst = Buffer.from(kop.subarray(148, 156)).toString('ascii').replace(/\0.*$/, '').trim();
  if (!/^[0-7]{1,7}$/.test(chkTekst)) return false;
  const verwacht = parseInt(chkTekst, 8);
  let som = 0;
  for (let i = 0; i < 512; i += 1) som += i >= 148 && i < 156 ? 0x20 : kop[i];
  return som === verwacht;
}

function leesTarBuffer(
  tarBuf: Buffer,
  alleenPaden?: Set<string>,
  teller: { items: number; uitgepaktBytes: number } = { items: 0, uitgepaktBytes: 0 },
  diepte = 1,
): { ingangen: CloudArchiefIngang[]; bestandenData: Map<string, Uint8Array>; kopMap: Map<string, Uint8Array>; totaalBytes: number; geweigerdePaden: number } {
  if (diepte > CLOUD_ARCHIEF_GRENZEN.maxDiepte) fout('ARCHIEF_TE_DIEP');
  const ingangen: CloudArchiefIngang[] = [];
  const bestandenData = new Map<string, Uint8Array>();
  const kopMap = new Map<string, Uint8Array>();
  const gezienePaden = new Set<string>();
  let totaalBytes = 0;
  let geweigerdePaden = 0;
  let pos = 0;
  let langPad = '';
  const leesTekst = (vanaf: number, lengte: number): string => {
    const einde = Math.min(tarBuf.length, vanaf + lengte);
    let nul = vanaf;
    while (nul < einde && tarBuf[nul] !== 0) nul += 1;
    return tarBuf.subarray(vanaf, nul).toString('utf8').trim();
  };
  const leesOctaal = (vanaf: number, lengte: number): number => {
    const s = leesTekst(vanaf, lengte).replace(/[^0-7]/g, '');
    return s ? parseInt(s, 8) : 0;
  };
  while (pos + 512 <= tarBuf.length) {
    let leegBlok = true;
    for (let i = 0; i < 512; i += 1) { if (tarBuf[pos + i] !== 0) { leegBlok = false; break; } }
    if (leegBlok) break;
    const naamKop = leesTekst(pos, 100);
    const grootte = leesOctaal(pos + 124, 12);
    const tijdSec = leesOctaal(pos + 136, 12);
    const soortTeken = tarBuf[pos + 156] === 0 ? '0' : String.fromCharCode(tarBuf[pos + 156]);
    const voorvoegsel = leesTekst(pos + 345, 155);
    const dataStart = pos + 512;
    const blokken = Math.ceil(grootte / 512);
    const volgendePos = dataStart + blokken * 512;
    if (grootte < 0 || dataStart + grootte > tarBuf.length) fout('ARCHIEF_BESCHADIGD');
    if (soortTeken === 'L') {
      langPad = tarBuf.subarray(dataStart, dataStart + grootte).toString('utf8').replace(/\0+$/, '');
      pos = volgendePos;
      continue;
    }
    if (soortTeken === 'x' || soortTeken === 'g') {
      const paxTekst = tarBuf.subarray(dataStart, dataStart + grootte).toString('utf8');
      const m = /(?:^|\n)\d+ path=([^\n]+)\n/.exec(paxTekst);
      if (m?.[1]) langPad = m[1];
      pos = volgendePos;
      continue;
    }
    const volledigRauw = langPad || (voorvoegsel ? `${voorvoegsel}/${naamKop}` : naamKop);
    langPad = '';
    if (soortTeken === '1' || soortTeken === '2') fout('ARCHIEF_SYMLINK_GEWEIGERD');
    if (soortTeken === '3' || soortTeken === '4' || soortTeken === '6') fout('ARCHIEF_ONVEILIG_PAD');
    const isMap = soortTeken === '5' || volledigRauw.endsWith('/');
    const gewoonBestand = soortTeken === '0' || soortTeken === '\0' || soortTeken === '';
    if (isMap || gewoonBestand) {
      teller.items += 1;
      if (teller.items > ARCHIEF_ITEMS_MAX) fout('ARCHIEF_TE_VEEL_ITEMS');
      const schoon = schoonArchiefSegmenten(volledigRauw + (isMap ? '/' : ''));
      if (!schoon) {
        if (volledigRauw.trim() && !isMacSysteemArchiefPad(volledigRauw)) geweigerdePaden += 1;
      } else {
        const pad = schoon.segmenten.join('/');
        if (!gezienePaden.has(pad)) {
          gezienePaden.add(pad);
          if (!isMap) {
            totaalBytes += grootte;
            teller.uitgepaktBytes += grootte;
            if (grootte > CLOUD_ARCHIEF_GRENZEN.maxBestandBytes || totaalBytes > ARCHIEF_UITPAK_MAX || teller.uitgepaktBytes > ARCHIEF_UITPAK_MAX) {
              fout('ARCHIEF_TE_GROOT');
            }
          }
          const naam = schoon.segmenten[schoon.segmenten.length - 1];
          const mime = isMap ? 'inode/directory' : veiligUploadMime('', naam);
          ingangen.push({
            pad,
            naam,
            map: isMap,
            bytes: isMap ? 0 : grootte,
            soort: isMap ? 'overig' : cloudSoort(mime, naam),
            gewijzigdOp: tijdSec > 0 ? new Date(tijdSec * 1000).toISOString() : null,
          });
          if (!isMap) {
            const deelSlice = tarBuf.subarray(dataStart, dataStart + grootte);
            kopMap.set(pad, new Uint8Array(deelSlice.subarray(0, Math.min(grootte, 512))));
            if (isControleerbaarArchiefNaam(naam)) {
              if (diepte + 1 > CLOUD_ARCHIEF_GRENZEN.maxDiepte) fout('ARCHIEF_TE_DIEP');
              const subLager = naam.toLowerCase();
              if (subLager.endsWith('.zip')) {
                ontpakZipVeilig(deelSlice, { alleenLijst: true, teller, diepte: diepte + 1 });
              } else if (subLager.endsWith('.gz') || subLager.endsWith('.tgz')) {
                const subGz = ontpakGzipBegrensd(deelSlice, CLOUD_ARCHIEF_GRENZEN.maxBestandBytes, CLOUD_ARCHIEF_GRENZEN.maxVerhouding);
                if (subLager.endsWith('.tar.gz') || subLager.endsWith('.tgz')) {
                  leesTarBuffer(subGz, new Set<string>(), teller, diepte + 1);
                }
              } else if (subLager.endsWith('.tar')) {
                leesTarBuffer(Buffer.from(deelSlice), new Set<string>(), teller, diepte + 1);
              }
            }
            if (!alleenPaden || alleenPaden.has(pad)) {
              bestandenData.set(pad, new Uint8Array(deelSlice));
            }
          }
        }
      }
    }
    pos = volgendePos;
  }
  return { ingangen, bestandenData, kopMap, totaalBytes, geweigerdePaden };
}

function vulOuderMappenAan(ingangen: CloudArchiefIngang[]): CloudArchiefIngang[] {
  const geziene = new Set(ingangen.map((i) => i.pad));
  const extra: CloudArchiefIngang[] = [];
  for (const ing of ingangen) {
    const segs = ing.pad.split('/').filter(Boolean);
    for (let d = 1; d < segs.length; d += 1) {
      const ouderPad = segs.slice(0, d).join('/');
      if (!geziene.has(ouderPad)) {
        geziene.add(ouderPad);
        extra.push({
          pad: ouderPad,
          naam: segs[d - 1],
          map: true,
          bytes: 0,
          soort: 'overig',
          gewijzigdOp: null,
        });
      }
    }
  }
  return [...extra, ...ingangen];
}

/**
 * Leest en keurt een archiefbuffer (.zip, .tar, .tar.gz / .tgz) met stromende bescherming tegen archiefbommen (> 200x),
 * geneste bommen (> 3 niveaus), symlinks en pad-ontsnapping.
 * Voor formaten zoals .7z/.rar/.xz/.zst geeft de functie eerlijk `{ ondersteund: false }` terug: opslaan en delen werken wél.
 */
export function leesArchiefUitBuffer(
  buf: Buffer,
  bestandsnaam: string,
  opties: { alleenLijst?: boolean; alleenPaden?: Set<string> } = {},
): {
  ondersteund: boolean;
  reden?: string;
  ingangen: CloudArchiefIngang[];
  bestandenData: Map<string, Uint8Array>;
  kopMap: Map<string, Uint8Array>;
  totaalBytes: number;
  geweigerdePaden: number;
} {
  if (buf.length > ARCHIEF_INVOER_MAX) fout('ARCHIEF_TE_GROOT');
  const lager = String(bestandsnaam || '').toLowerCase();
  const isZip = lager.endsWith('.zip') || (buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b);
  const isTarGz = lager.endsWith('.tar.gz') || lager.endsWith('.tgz');
  const isTar = lager.endsWith('.tar');
  if (!isZip && !isTarGz && !isTar) {
    return { ondersteund: false, reden: 'ARCHIEF_FORMAAT_ALLEEN_OPSLAG', ingangen: [], bestandenData: new Map(), kopMap: new Map(), totaalBytes: 0, geweigerdePaden: 0 };
  }
  const teller = { items: 0, uitgepaktBytes: 0 };
  if (isTarGz || isTar) {
    const tarBuf = isTarGz
      ? ontpakGzipBegrensd(buf, ARCHIEF_UITPAK_MAX, CLOUD_ARCHIEF_GRENZEN.maxVerhouding)
      : buf;
    const uit = leesTarBuffer(tarBuf, opties.alleenLijst ? new Set<string>() : opties.alleenPaden, teller, 1);
    return {
      ondersteund: true,
      ingangen: vulOuderMappenAan(uit.ingangen),
      bestandenData: uit.bestandenData,
      kopMap: uit.kopMap,
      totaalBytes: uit.totaalBytes,
      geweigerdePaden: uit.geweigerdePaden,
    };
  }

  const zipItems = ontpakZipVeilig(buf, {
    alleenLijst: opties.alleenLijst,
    teller,
    diepte: 1,
    padFilter: opties.alleenPaden
      ? (ruw) => {
          const s = schoonArchiefSegmenten(ruw);
          return Boolean(s && !s.isMap && opties.alleenPaden!.has(s.segmenten.join('/')));
        }
      : undefined,
  });

  const ingangen: CloudArchiefIngang[] = [];
  const bestandenData = new Map<string, Uint8Array>();
  const kopMap = new Map<string, Uint8Array>();
  const gezienePaden = new Set<string>();
  let totaalBytes = 0;
  let geweigerdePaden = 0;

  for (const r of zipItems) {
    const schoon = schoonArchiefSegmenten(r.ruwPad);
    if (!schoon) {
      if (r.ruwPad.trim() && !isMacSysteemArchiefPad(r.ruwPad)) geweigerdePaden += 1;
      continue;
    }
    const pad = schoon.segmenten.join('/');
    if (gezienePaden.has(pad)) continue;
    gezienePaden.add(pad);
    const naam = schoon.segmenten[schoon.segmenten.length - 1];
    const isMap = schoon.isMap || r.isMap;
    const mime = isMap ? 'inode/directory' : veiligUploadMime('', naam);
    const bytes = isMap ? 0 : r.ongepaktBytes;
    totaalBytes += bytes;
    ingangen.push({
      pad,
      naam,
      map: isMap,
      bytes,
      soort: isMap ? 'overig' : cloudSoort(mime, naam),
      gewijzigdOp: r.mtimeIso,
    });
    if (!isMap) {
      kopMap.set(pad, r.kopBytes);
      if (r.inhoud) bestandenData.set(pad, r.inhoud);
    }
  }
  return { ondersteund: true, ingangen: vulOuderMappenAan(ingangen), bestandenData, kopMap, totaalBytes, geweigerdePaden };
}

function keurArchiefBufferVoorOpslag(archBuf: Buffer, naam: string): void {
  const lager = naam.toLowerCase();
  if (lager.endsWith('.gz') && !lager.endsWith('.tar.gz')) {
    const ontpakt = ontpakGzipBegrensd(archBuf, ARCHIEF_UITPAK_MAX, CLOUD_ARCHIEF_GRENZEN.maxVerhouding);
    if (heeftUitvoerbareSignatuur(ontpakt.subarray(0, 512))) fout('BESTAND_UITVOERBAAR_GEWEIGERD');
    if (heeftGeldigeTarKop(ontpakt)) {
      const tarUit = leesTarBuffer(ontpakt, new Set<string>(), { items: 0, uitgepaktBytes: 0 }, 1);
      if (tarUit.geweigerdePaden > 0) fout('ARCHIEF_ONVEILIG_PAD');
      for (const ing of tarUit.ingangen) {
        if (ing.map) continue;
        const k = keurCloudBestandInvoer(ing.naam, '', { strikteMime: false, kopBytes: tarUit.kopMap.get(ing.pad) });
        if (!k.ok) fout(k.foutCode);
      }
    }
    return;
  }
  const uit = leesArchiefUitBuffer(archBuf, naam, { alleenLijst: true });
  if (!uit.ondersteund) return;
  if (uit.geweigerdePaden > 0) fout('ARCHIEF_ONVEILIG_PAD');
  for (const ing of uit.ingangen) {
    if (ing.map) continue;
    const k = keurCloudBestandInvoer(ing.naam, '', { strikteMime: false, kopBytes: uit.kopMap.get(ing.pad) });
    if (!k.ok) fout(k.foutCode);
  }
}

/** Zorgt idempotent voor alle gevraagde relatieve mappaden onder `ouderId` en geeft `relatiefPad -> mapId` terug. */
async function zorgMapPadenInLade(lade: Lade, ouderId: string | null, ruwePaden: string[][]): Promise<{ kaart: Record<string, string>; aangemaakt: number }> {
  const mappen = await eigenMappen(lade);
  if (ouderId && !mappen.some((m) => m.id === ouderId)) fout('MAP_ONBEKEND');
  const basisDiepte = diepte(mappen, ouderId);
  const schoneLijst: string[][] = [];
  for (const pad of ruwePaden.slice(0, 1000)) {
    if (!Array.isArray(pad) || !pad.length) continue;
    const segs = pad.map((s) => schoneNaam(s));
    if (segs.some((s) => !s)) fout('NAAM_ONGELDIG');
    if (basisDiepte + segs.length > LIMIET.mapDiepteMax) fout('MAP_DIEPTE');
    schoneLijst.push(segs);
  }
  const kinderenIndex = new Map<string, string>();
  for (const m of mappen) {
    const sleutel = `${idOfNull(m.ouderId) ?? ''}::${(str(m.naam) || '').toLowerCase()}`;
    if (!kinderenIndex.has(sleutel)) kinderenIndex.set(sleutel, m.id);
  }
  const kaart: Record<string, string> = {};
  if (ouderId) kaart[''] = ouderId;
  let totaalMappen = mappen.length;
  let aangemaakt = 0;
  const maxDiepte = schoneLijst.reduce((mx, p) => Math.max(mx, p.length), 0);
  for (let niveau = 1; niveau <= maxDiepte; niveau += 1) {
    const teMaken: Array<{ padSleutel: string; ouder: string | null; naam: string; indexSleutel: string }> = [];
    const gepland = new Set<string>();
    for (const segs of schoneLijst) {
      if (segs.length < niveau) continue;
      const voorPad = segs.slice(0, niveau - 1).join('/');
      const huidigePad = segs.slice(0, niveau).join('/');
      if (kaart[huidigePad]) continue;
      const ouder = niveau === 1 ? ouderId : (kaart[voorPad] || null);
      const naam = segs[niveau - 1];
      const idxSleutel = `${ouder ?? ''}::${naam.toLowerCase()}`;
      const bestaandId = kinderenIndex.get(idxSleutel);
      if (bestaandId) {
        kaart[huidigePad] = bestaandId;
      } else if (!gepland.has(idxSleutel)) {
        gepland.add(idxSleutel);
        teMaken.push({ padSleutel: huidigePad, ouder, naam, indexSleutel: idxSleutel });
      }
    }
    if (!teMaken.length) continue;
    if (totaalMappen + teMaken.length > LIMIET.mappenMax) fout('MAP_VOL');
    const nu = Date.now();
    const records = teMaken.map((item) => ({ ...ladeVelden(lade), naam: item.naam, ouderId: item.ouder, createdAt: nu }));
    const ids = await db.add(MAPPEN, records);
    for (let i = 0; i < teMaken.length; i += 1) {
      const nieuwId = ids[i];
      if (!nieuwId) throw new Error('CLOUD_MAP_AANMAKEN_MISLUKT');
      kinderenIndex.set(teMaken[i].indexSleutel, nieuwId);
      kaart[teMaken[i].padSleutel] = nieuwId;
      totaalMappen += 1;
      aangemaakt += 1;
    }
    for (const segs of schoneLijst) {
      if (segs.length < niveau) continue;
      const voorPad = segs.slice(0, niveau - 1).join('/');
      const huidigePad = segs.slice(0, niveau).join('/');
      if (!kaart[huidigePad]) {
        const ouder = niveau === 1 ? ouderId : (kaart[voorPad] || null);
        const gevonden = kinderenIndex.get(`${ouder ?? ''}::${segs[niveau - 1].toLowerCase()}`);
        if (gevonden) kaart[huidigePad] = gevonden;
      }
    }
  }
  return { kaart, aangemaakt };
}

async function werkBestandMetaEnVersieBij(
  lade: Lade,
  bestandId: string,
  fdekOmslag: string,
  origineleMime: string,
  veiligheidStatus: CloudVeiligheidStatus,
  veiligheidCodes: string[],
  vorigeVersie?: { pad: string; bytes: number; sha256: string; mime: string; volgnr: number; reden?: 'vervangen' | 'hersteld' },
): Promise<void> {
  try {
    await cloudSql(
      lade,
      `UPDATE app.cloud_bestanden_meta
          SET fdek_omslag = $1,
              versleuteld = true,
              originele_mime = $2,
              veiligheid_status = $3,
              veiligheid_codes = $4::text[],
              bijgewerkt_op = now()
        WHERE id = $5 AND user_id = $6 AND ruimte = $7`,
      [fdekOmslag, origineleMime, veiligheidStatus, veiligheidCodes, bestandId, lade.userId, lade.ruimte],
    );
    if (vorigeVersie && vorigeVersie.pad) {
      await cloudSql(
        lade,
        `INSERT INTO app.cloud_versies (
           bestand_id, user_id, ruimte, volgnr, is_concept, opslag_pad, versleuteld, bytes, sha256, mime, reden
         ) VALUES ($1,$2,$3,$4,false,$5,true,$6,$7,$8,$9)`,
        [
          bestandId,
          lade.userId,
          lade.ruimte,
          vorigeVersie.volgnr,
          vorigeVersie.pad,
          vorigeVersie.bytes,
          vorigeVersie.sha256,
          vorigeVersie.mime,
          vorigeVersie.reden || 'vervangen',
        ],
      );
    }
  } catch (err) {
    if (!isTabelOntbreekt(err)) throw err;
  }
}

export type NaCloudUploadHook = (gebeurtenis: {
  lade: Lade;
  bestandId: string;
  naam: string;
  bron: string;
  isNieuw: boolean;
}) => Promise<void>;

const naCloudUploadHooks: NaCloudUploadHook[] = [];

export function registreerNaCloudUploadHook(fn: NaCloudUploadHook): void {
  naCloudUploadHooks.push(fn);
}

async function voerNaCloudUploadHooksUit(gebeurtenis: {
  lade: Lade;
  bestandId: string;
  naam: string;
  bron: string;
  isNieuw: boolean;
}): Promise<void> {
  for (const fn of naCloudUploadHooks) {
    await fn(gebeurtenis).catch(() => undefined);
  }
}

/** Schrijft een buffer (inclusief 0 bytes) atomisch en MRCF1-versleuteld naar de lade-opslag en werkt `cloud_items_v1` bij. */
export async function schrijfBestandBufferInLade(
  lade: Lade,
  userId: string,
  naamRauw: string,
  mimeRauw: string,
  inhoud: Buffer,
  mapIdRauw: string | null,
  bestaandeLijst?: Array<MetId<ItemRecord>>,
  bron = 'upload',
  vervangId: string | null = null,
): Promise<MetId<ItemRecord>> {
  const keuring = keurCloudBestandInvoer(naamRauw, mimeRauw, { strikteMime: false, kopBytes: inhoud.subarray(0, 512) });
  if (!keuring.ok) {
    if (keuring.foutCode === 'BESTAND_UITVOERBAAR_GEWEIGERD' || keuring.foutCode === 'BESTAND_SIGNATUUR_AFWIJKING') {
      await noteerCloudGebeurtenis(lade, {
        actie: 'owner.cloud.beveiliging.geweigerd',
        categorie: 'beveiliging',
        ernst: 'aandacht',
        doelSoort: 'bestand',
        doelNaam: str(naamRauw).slice(0, 160),
        resultaat: 'geweigerd',
        details: { reden: keuring.foutCode, bron },
        naarBeheerJournaal: true,
      });
    }
    return fout(keuring.foutCode);
  }
  const { naam, veiligeMime: mime, origineleMime, veiligheidStatus, veiligheidCodes } = keuring;
  const vrij = await vrijeBytes();
  if (vrij !== null && vrij < inhoud.length + SCHIJF_RESERVE + beloofdeBytes(userId, vrij)) fout('SCHIJF_VOL'); // wolk-04: open sessies tellen mee
  const nu = Date.now();
  const storagePath = `${cloudVoorvoegsel(lade)}/${nu}-${randomBytes(10).toString('hex')}${extensie(naam)}`;
  const { ok: geschreven, fdekOmslag } = await schrijfVersleuteldBufferNaarOpslag(lade, storagePath, inhoud, userId);
  if (!geschreven) throw new Error('CLOUD_OPSLAG_SCHRIJVEN_MISLUKT');
  const echt = createHash('sha256').update(inhoud).digest('hex');
  const items = bestaandeLijst ?? await eigenItems(lade);
  const bestaand = vervangId
    ? items.find((r) => !str(r.verwijderdOp) && (r.kind ?? 'file') === 'file' && r.id === vervangId)
    : items.find((r) => !str(r.verwijderdOp) && (r.kind ?? 'file') === 'file' && buitenNaam(r) === naam && (idOfNull(r.mapId) ?? null) === mapIdRauw);
  if (vervangId && !bestaand) {
    await storage.delete([storagePath]).catch(() => undefined);
    return fout('BESTAND_ONBEKEND');
  }
  if (bestaand) {
    const versies: Versie[] = [...(Array.isArray(bestaand.versies) ? bestaand.versies : [])];
    const vorige = str(bestaand.storagePath)
      ? { pad: str(bestaand.storagePath), bytes: num(bestaand.sizeBytes), sha256: str(bestaand.sha256), mime: veiligeMime(bestaand.mimeType), volgnr: versies.length + 1 }
      : undefined;
    if (str(bestaand.storagePath)) versies.push({ pad: str(bestaand.storagePath), bytes: num(bestaand.sizeBytes), sha256: str(bestaand.sha256), op: iso(num(bestaand.updatedAt) || num(bestaand.createdAt)) });
    while (versies.length > LIMIET.versiesMax) {
      const afgevallen = versies.shift();
      if (afgevallen && padInLade(afgevallen.pad, lade)) await storage.delete([afgevallen.pad]).catch(() => undefined);
    }
    const doelMap = vervangId && mapIdRauw === null ? (idOfNull(bestaand.mapId) ?? null) : mapIdRauw;
    const nieuweTitel = vervangId ? (schoneNaam(naamRauw) || buitenNaam(bestaand)) : naam;
    const record: ItemRecord = {
      ...zonderId(bestaand), title: nieuweTitel, storagePath, sizeBytes: inhoud.length, mimeType: mime, origineleMime, sha256: echt, versies,
      mapId: doelMap, updatedAt: nu, bron: str(bestaand.bron) || bron, fdekOmslag, versleuteld: true, veiligheidStatus, veiligheidCodes,
    };
    const [gelukt] = await db.update(ITEMS, [{ id: bestaand.id, record: record as Record<string, unknown> }]);
    if (!gelukt) { await storage.delete([storagePath]).catch(() => undefined); throw new Error('CLOUD_BIJWERKEN_MISLUKT'); }
    await werkBestandMetaEnVersieBij(lade, bestaand.id, fdekOmslag, origineleMime, veiligheidStatus, veiligheidCodes, vorige);
    if (veiligheidStatus === 'geneutraliseerd') {
      void noteerCloudGebeurtenis(lade, { actie: 'owner.cloud.beveiliging.geneutraliseerd', categorie: 'beveiliging', doelSoort: 'bestand', doelId: bestaand.id, doelNaam: nieuweTitel, details: { codes: veiligheidCodes } });
    }
    const uitRecord = { ...record, id: bestaand.id };
    await meldCloudVoorZoekIndex(lade, [uitRecord as Record<string, unknown> & { id: string }]);
    await voerNaCloudUploadHooksUit({ lade, bestandId: bestaand.id, naam: nieuweTitel, bron, isNieuw: false });
    return uitRecord;
  }
  const record: ItemRecord = {
    ...ladeVelden(lade), workspaceId: '', suggestedWorkspaceId: '', kind: 'file', title: naam, originalName: naam,
    description: '', textContent: '', sourceUrl: '', mimeType: mime, origineleMime, sizeBytes: inhoud.length, storagePath,
    tags: [], people: [], status: 'captured', aiState: 'fallback', aiConfidence: 0, createdAt: nu, updatedAt: nu, openedAt: 0,
    mapId: mapIdRauw, favoriet: false, verwijderdOp: null, versies: [], sha256: echt, bron, fdekOmslag, versleuteld: true, veiligheidStatus, veiligheidCodes,
  };
  const [nieuwId] = await db.add(ITEMS, [record as Record<string, unknown>]);
  if (!nieuwId) { await storage.delete([storagePath]).catch(() => undefined); throw new Error('CLOUD_AANMAKEN_MISLUKT'); }
  await werkBestandMetaEnVersieBij(lade, nieuwId, fdekOmslag, origineleMime, veiligheidStatus, veiligheidCodes);
  if (veiligheidStatus === 'geneutraliseerd') {
    void noteerCloudGebeurtenis(lade, { actie: 'owner.cloud.beveiliging.geneutraliseerd', categorie: 'beveiliging', doelSoort: 'bestand', doelId: nieuwId, doelNaam: naam, details: { codes: veiligheidCodes } });
  }
  const uitRecord = { ...record, id: nieuwId };
  await meldCloudVoorZoekIndex(lade, [uitRecord as Record<string, unknown> & { id: string }]);
  await voerNaCloudUploadHooksUit({ lade, bestandId: nieuwId, naam, bron, isNieuw: true });
  return uitRecord;
}

/** Атомарне застосування підтвердженої організації або реквізитів до файла в межах простору користувача. */
export async function pasCloudBestandOrganisatieToe(
  lade: Lade,
  bestandId: string,
  wijz: {
    naam?: string;
    mapId?: string | null;
    categorieId?: string | null;
    zaakId?: string | null;
    tagsToevoegen?: string[];
    belangrijkheid?: 'dringend' | 'belangrijk' | 'aandacht' | 'gewoon';
    belangRedenen?: Array<Record<string, unknown>>;
    actieNodig?: boolean;
    documentDatum?: string | null;
    vervaldatum?: string | null;
    bedragCenten?: number | null;
    valuta?: string;
    gearchiveerd?: boolean;
  },
): Promise<CloudBestand | null> {
  const r = await eenItem(lade, bestandId);
  if (!r || str(r.verwijderdOp)) return null;
  const nu = Date.now();
  let volgendeRecord: ItemRecord = { ...zonderId(r), updatedAt: nu };
  let recordGewijzigd = false;

  if (wijz.naam !== undefined) {
    const schoon = schoneNaam(wijz.naam);
    if (!schoon) fout('NAAM_ONGELDIG');
    volgendeRecord = { ...volgendeRecord, title: schoon };
    recordGewijzigd = true;
  }
  if (wijz.mapId !== undefined) {
    const doelMap = idOfNull(wijz.mapId);
    if (doelMap) {
      const mappen = await eigenMappen(lade);
      if (!mappen.some((m) => m.id === doelMap)) fout('MAP_ONBEKEND');
    }
    volgendeRecord = { ...volgendeRecord, mapId: doelMap };
    recordGewijzigd = true;
  }
  if (Array.isArray(wijz.tagsToevoegen) && wijz.tagsToevoegen.length > 0) {
    const huidig = Array.isArray(r.tags) ? r.tags.map((t) => schoneTag(t)).filter(Boolean) : [];
    const extra = wijz.tagsToevoegen.map((t) => schoneTag(t)).filter(Boolean);
    const samen = [...new Set([...huidig, ...extra])].slice(0, LIMIET.tagsMax);
    volgendeRecord = { ...volgendeRecord, tags: samen };
    recordGewijzigd = true;
  }
  if (wijz.zaakId !== undefined) {
    volgendeRecord = { ...volgendeRecord, workspaceId: wijz.zaakId || '' };
    recordGewijzigd = true;
  }

  if (recordGewijzigd) {
    await db.update(ITEMS, [{ id: r.id, record: volgendeRecord as Record<string, unknown> }]);
    await meldCloudVoorZoekIndex(lade, [{ ...volgendeRecord, id: r.id } as Record<string, unknown> & { id: string }]);
  }

  const sets: string[] = ['bijgewerkt_op = now()'];
  const params: unknown[] = [lade.userId, lade.ruimte, r.id];
  const push = (v: unknown) => {
    params.push(v);
    return `$${params.length}`;
  };
  if (wijz.categorieId !== undefined) sets.push(`categorie_id = ${push(wijz.categorieId || null)}`);
  if (wijz.zaakId !== undefined) sets.push(`zaak_id = ${wijz.zaakId ? `${push(wijz.zaakId)}::uuid` : 'NULL'}`);
  if (wijz.belangrijkheid !== undefined) sets.push(`belangrijkheid = ${push(wijz.belangrijkheid)}`);
  if (wijz.belangRedenen !== undefined) sets.push(`belang_redenen = ${push(JSON.stringify(wijz.belangRedenen))}::jsonb`);
  if (wijz.actieNodig !== undefined) sets.push(`actie_nodig = ${push(Boolean(wijz.actieNodig))}`);
  if (wijz.documentDatum !== undefined) sets.push(`document_datum = ${wijz.documentDatum ? `${push(wijz.documentDatum)}::date` : 'NULL'}`);
  if (wijz.vervaldatum !== undefined) sets.push(`vervaldatum = ${wijz.vervaldatum ? `${push(wijz.vervaldatum)}::date` : 'NULL'}`);
  if (wijz.bedragCenten !== undefined) sets.push(`bedrag_centen = ${wijz.bedragCenten !== null ? push(Math.trunc(wijz.bedragCenten)) : 'NULL'}`);
  if (wijz.valuta !== undefined) sets.push(`valuta = ${push(str(wijz.valuta).slice(0, 8))}`);
  if (wijz.gearchiveerd !== undefined) sets.push(`gearchiveerd_op = ${wijz.gearchiveerd ? 'now()' : 'NULL'}`);

  if (sets.length > 1) {
    await cloudSql(
      lade,
      `UPDATE app.cloud_bestanden_meta SET ${sets.join(', ')} WHERE user_id = $1 AND ruimte = $2 AND id = $3`,
      params,
    );
  }

  const metaRij = await leesEnkelMetaRij(lade, r.id);
  return naarBuiten({ ...volgendeRecord, id: r.id }, metaRij);
}


/** Poort voor `backend/bestanden-delen.ts`: leest de niet-verwijderde bestanden en mappen van één lade. */
export async function leesLadeInventarisVoorDelen(lade: Lade, alsSysteemLezen = false): Promise<{ bestanden: CloudBestand[]; mappen: CloudMap[] }> {
  const laad = async () => {
    try {
      const [metaRes, mappen] = await Promise.all([
        cloudSql(
          lade,
          `SELECT *, to_char(vervaldatum, 'YYYY-MM-DD') AS verval_iso
             FROM app.cloud_bestanden_meta
            WHERE user_id = $1 AND ruimte = $2 AND verwijderd_op IS NULL`,
          [lade.userId, lade.ruimte],
          { lezen: true },
        ),
        eigenMappen(lade),
      ]);
      const bestanden = metaRes.rows.map(metaRijNaarBestand);
      const perMap = new Map<string, number>();
      for (const b of bestanden) { if (b.mapId) perMap.set(b.mapId, (perMap.get(b.mapId) || 0) + 1); }
      return {
        bestanden,
        mappen: mappen.map((m) => buitenMap(m, perMap.get(m.id) || 0)),
      };
    } catch (err) {
      if (!isTabelOntbreekt(err)) throw err;
    }
    const [items, mappen] = await Promise.all([eigenItems(lade), eigenMappen(lade)]);
    const actief = items.filter((r) => !str(r.verwijderdOp));
    const perMap = new Map<string, number>();
    for (const r of actief) { const m = idOfNull(r.mapId); if (m) perMap.set(m, (perMap.get(m) || 0) + 1); }
    return {
      bestanden: actief.map((r) => naarBuiten(r)),
      mappen: mappen.map((m) => buitenMap(m, perMap.get(m.id) || 0)),
    };
  };
  return alsSysteemLezen ? alsSysteem(laad) : laad();
}

/** Poort voor `backend/bestanden-delen.ts`: leest één niet-verwijderd bestand (of exact bytebereik) uit een gecontroleerde lade. */
export async function leesLadeBestandVoorDelen(
  lade: Lade,
  id: string,
  opties: { offset?: number; lengte?: number; enkelMeta?: boolean; alsSysteemLezen?: boolean; deelFdekKaart?: Map<string, Buffer> } = {},
): Promise<{ bestand: CloudBestand; data: Buffer; totaalBytes: number; opslagPad?: string } | null> {
  const laad = async () => {
    const r = await eenItem(lade, id);
    if (!r || str(r.verwijderdOp)) return null;
    const pad = str(r.storagePath);
    const enkelMeta = await leesEnkelMetaRij(lade, r.id);
    const bestand = naarBuiten(r, enkelMeta);
    if (opties.enkelMeta) return { bestand, data: Buffer.alloc(0), totaalBytes: bestand.bytes, opslagPad: pad };
    const kind = r.kind === 'note' || r.kind === 'link' ? r.kind : 'file';
    if (kind !== 'file') {
      const volledig = Buffer.from(kind === 'note' ? str(r.textContent) : str(r.sourceUrl), 'utf8');
      if (opties.offset !== undefined) {
        const off = Math.max(0, opties.offset);
        const len = opties.lengte !== undefined ? Math.max(0, opties.lengte) : volledig.length - off;
        return { bestand: { ...bestand, bytes: volledig.length, mime: kind === 'note' ? 'text/plain' : 'text/uri-list' }, data: volledig.subarray(off, off + len), totaalBytes: volledig.length };
      }
      return { bestand: { ...bestand, bytes: volledig.length, mime: kind === 'note' ? 'text/plain' : 'text/uri-list' }, data: volledig, totaalBytes: volledig.length };
    }
    if (!pad || !padInLade(pad, lade)) return null;
    const voorafGeopendeFdek = opties.deelFdekKaart?.get(pad) ?? null;
    const bytes = num(r.sizeBytes);
    if (bytes === 0) {
      if (r.versleuteld) {
        await leesVersleuteldVolledig(lade, pad, 0, { eigenaar: str(r.ownerUserId) || lade.userId, voorafGeopendeFdek });
      }
      return { bestand, data: Buffer.alloc(0), totaalBytes: 0, opslagPad: pad };
    }
    if (opties.offset !== undefined) {
      const off = opties.offset;
      const len = opties.lengte ?? LIMIET.downloadDeelBytes;
      if (!Number.isInteger(off) || off < 0 || off >= bytes || !Number.isInteger(len) || len < 1) return null;
      const deel = await leesVersleuteldDeel(lade, pad, off, len, { eigenaar: str(r.ownerUserId) || lade.userId, voorafGeopendeFdek });
      if (!deel) return null;
      return { bestand, data: deel.data, totaalBytes: deel.totaal, opslagPad: pad };
    }
    if (bytes > LIMIET.downloadMaxBytes) fout('TE_GROOT');
    // SEC-002 (slot t, omzeiling-6): sizeBytes van het record kan verouderd zijn — de grens ook bij het lezen zelf (stat vóór readFile).
    const gelezen = await leesVersleuteldVolledig(lade, pad, LIMIET.downloadMaxBytes, { eigenaar: str(r.ownerUserId) || lade.userId, voorafGeopendeFdek });
    if (!gelezen) return null;
    if ('teGroot' in gelezen) return fout('TE_GROOT');
    return { bestand, data: gelezen.data, totaalBytes: gelezen.totaalBytes, opslagPad: pad };
  };
  return opties.alsSysteemLezen ? alsSysteem(laad) : laad();
}

// ------------------------------------------------------------------------------------------------ routes
type SessionOk = { user: { id: string; email?: string; role?: string; status?: string }; service: string };
type SessionFail = { errorCode: string };
type RequireSession = (event: Record<string, unknown>, body: unknown) => Promise<SessionOk | SessionFail>;
type Ctx = { event: Record<string, unknown>; body: unknown };
type Resp = ReturnType<typeof json>;
const bodyOf = (b: unknown): Record<string, unknown> => (b && typeof b === 'object' ? (b as Record<string, unknown>) : {});
const DIENSTEN = ['cloud', 'hub'] as const;
const FOUT_404 = new Set(['MAP_ONBEKEND', 'BESTAND_ONBEKEND', 'UPLOAD_ONBEKEND', 'VERSIE_ONBEKEND', 'ARCHIEF_BESTAND_ONBEKEND']);
const CODE_PATROON = /^[A-Z][A-Z0-9_]{2,45}$/;

/**
 * SEC-002 (wolk-05): `vlagAan` = heeft de eigenaar de nieuwe hmara (vlag cloud-vnext) voor DEZE mens aangezet? Zo niet: 404
 * CLOUD_VNEXT_UIT op ELKE route — vroeger verborg de vlag alleen de interface en stonden upload (32 GiB), download en de rest open
 * voor elk goedgekeurd account. Kan de vlag niet bepaald worden: «uit». Zonder opties (eenheidstests) open zoals voorheen;
 * backend/index.ts geeft de vlag altijd mee.
 */
export function cloudVnextBestandenRoutes(requireSession: RequireSession, opties: { vlagAan?: (u: SessionOk['user']) => Promise<boolean> } = {}): Record<string, RouterMiddleware[]> {
  type Run = (ctx: Ctx, auth: SessionOk, lade: Lade, d: Record<string, unknown>) => Promise<Resp>;
  const route = (run: Run): RouterMiddleware[] => [(async (raw: unknown) => {
    const ctx = raw as unknown as Ctx;
    const auth = await requireSession(ctx.event, ctx.body);
    if ('errorCode' in auth) return error(auth.errorCode, auth.errorCode.includes('FORBIDDEN') ? 403 : 401);
    if (!(DIENSTEN as readonly string[]).includes(auth.service)) return error('OWNER_CLOUD_SESSION_REQUIRED', 403);
    if (auth.user.status !== 'approved' && auth.user.role !== 'owner') return error('ACCOUNT_NOT_APPROVED', 403);
    const rechtenFout = controleerCloudVerzoekRechten(auth.user, ctx.body, false);
    if (rechtenFout) return rechtenFout;
    if (opties.vlagAan && !(await opties.vlagAan(auth.user).catch(() => false))) return error('CLOUD_VNEXT_UIT', 404);
    try { return await run(ctx, auth, ladeOf(auth.user.id), bodyOf(ctx.body)); }
    catch (err) {
      if (isCloudSleutelGeslotenFout(err)) return sleutelkluisGeslotenAntwoord();
      const code = String((err as Error)?.message || '');
      if (CODE_PATROON.test(code) && !code.startsWith('CLOUD_') && !code.startsWith('DB_')) return error(code, FOUT_404.has(code) ? 404 : 400);
      // SEC-002 (wolk-10): nooit de ruwe fouttekst (paden, PostgreSQL) naar de client — vaste code + incidentnummer.
      return vnextFoutAntwoord('cloud-vnext', err);
    }
  }) as unknown as RouterMiddleware];
  // SEC-002 (wolk-06): «geopend op» alleen als VELD samenvoegen (db.patch) — nooit het hele record uit een oud beeld terugschrijven.
  const geopend = async (auth: SessionOk, id: string): Promise<void> => {
    if (can(auth.user, 'cloud.write') && !isAlleenLezen()) await db.patch(ITEMS, id, { openedAt: Date.now() }).catch(() => undefined);
  };

  // ---------------------------------------------------------------- overzicht (rechtstreeks uit app.cloud_bestanden_meta)
  const overzicht: Run = async (_c, auth, lade) => {
    try {
      if (can(auth.user, 'cloud.write') && !isAlleenLezen()) {
        await prullenbakOpruimenUitMeta(lade);
      }
      const [
        soortenRes,
        prulRes,
        perMapRes,
        perWsRes,
        recentRes,
        favRes,
        beoordelingRes,
        dringendRes,
        zakenRes,
        mappen,
        werkruimtes,
      ] = await Promise.all([
        cloudSql<{ soort: string; aantal: number; bytes: string }>(
          lade,
          `SELECT soort, count(*)::int AS aantal, COALESCE(sum(bytes), 0)::text AS bytes
             FROM app.cloud_bestanden_meta
            WHERE user_id = $1 AND ruimte = $2 AND verwijderd_op IS NULL
            GROUP BY soort`,
          [lade.userId, lade.ruimte],
          { lezen: true },
        ),
        cloudSql<{ n: number }>(
          lade,
          `SELECT count(*)::int AS n FROM app.cloud_bestanden_meta WHERE user_id = $1 AND ruimte = $2 AND verwijderd_op IS NOT NULL`,
          [lade.userId, lade.ruimte],
          { lezen: true },
        ),
        cloudSql<{ map_id: string; n: number }>(
          lade,
          `SELECT map_id, count(*)::int AS n
             FROM app.cloud_bestanden_meta
            WHERE user_id = $1 AND ruimte = $2 AND verwijderd_op IS NULL AND map_id IS NOT NULL AND map_id <> ''
            GROUP BY map_id`,
          [lade.userId, lade.ruimte],
          { lezen: true },
        ),
        cloudSql<{ ws_id: string; n: number }>(
          lade,
          `SELECT legacy_workspace_id AS ws_id, count(*)::int AS n
             FROM app.cloud_bestanden_meta
            WHERE user_id = $1 AND ruimte = $2 AND verwijderd_op IS NULL AND legacy_workspace_id IS NOT NULL AND legacy_workspace_id <> ''
            GROUP BY legacy_workspace_id`,
          [lade.userId, lade.ruimte],
          { lezen: true },
        ),
        cloudSql(
          lade,
          `SELECT *, to_char(vervaldatum, 'YYYY-MM-DD') AS verval_iso
             FROM app.cloud_bestanden_meta
            WHERE user_id = $1 AND ruimte = $2 AND verwijderd_op IS NULL
            ORDER BY GREATEST(COALESCE(geopend_op, aangemaakt_op), bijgewerkt_op, aangemaakt_op) DESC, id ASC
            LIMIT 8`,
          [lade.userId, lade.ruimte],
          { lezen: true },
        ),
        cloudSql(
          lade,
          `SELECT *, to_char(vervaldatum, 'YYYY-MM-DD') AS verval_iso
             FROM app.cloud_bestanden_meta
            WHERE user_id = $1 AND ruimte = $2 AND verwijderd_op IS NULL AND favoriet = true
            ORDER BY bijgewerkt_op DESC, id ASC
            LIMIT 8`,
          [lade.userId, lade.ruimte],
          { lezen: true },
        ),
        cloudSql(
          lade,
          `SELECT *, to_char(vervaldatum, 'YYYY-MM-DD') AS verval_iso
             FROM app.cloud_bestanden_meta
            WHERE user_id = $1 AND ruimte = $2 AND verwijderd_op IS NULL AND actie_nodig = true
            ORDER BY bijgewerkt_op DESC, id ASC
            LIMIT 8`,
          [lade.userId, lade.ruimte],
          { lezen: true },
        ),
        cloudSql(
          lade,
          `SELECT *, to_char(vervaldatum, 'YYYY-MM-DD') AS verval_iso
             FROM app.cloud_bestanden_meta
            WHERE user_id = $1 AND ruimte = $2 AND verwijderd_op IS NULL
              AND (belangrijkheid IN ('dringend', 'belangrijk') OR (vervaldatum IS NOT NULL AND vervaldatum <= CURRENT_DATE + 14))
            ORDER BY CASE belangrijkheid WHEN 'dringend' THEN 0 WHEN 'belangrijk' THEN 1 WHEN 'aandacht' THEN 2 ELSE 3 END ASC,
                     COALESCE(vervaldatum, DATE '9999-12-31') ASC, bijgewerkt_op DESC
            LIMIT 8`,
          [lade.userId, lade.ruimte],
          { lezen: true },
        ),
        cloudSql(
          lade,
          `SELECT id::text AS id, titel, beschrijving, categorie_id, status, belangrijkheid, kleur, icoon, aangemaakt_op, bijgewerkt_op
             FROM app.cloud_zaken
            WHERE user_id = $1 AND ruimte = $2 AND gearchiveerd_op IS NULL AND status <> 'gearchiveerd'
            ORDER BY bijgewerkt_op DESC
            LIMIT 12`,
          [lade.userId, lade.ruimte],
          { lezen: true },
        ).catch((e) => {
          if (isTabelOntbreekt(e)) return { rows: [] as Record<string, any>[] };
          throw e;
        }),
        eigenMappen(lade),
        alleRecords<WerkruimteRecord>(WERKRUIMTES, ladeFilter(lade)),
      ]);

      const perSoort: Partial<Record<CloudSoort, { aantal: number; bytes: number }>> = {};
      let totaalAantal = 0;
      let totaalBytes = 0;
      for (const r of soortenRes.rows) {
        const s = r.soort as CloudSoort;
        const a = Number(r.aantal || 0);
        const b = Number(r.bytes || 0);
        perSoort[s] = { aantal: a, bytes: b };
        totaalAantal += a;
        totaalBytes += b;
      }
      const perMap = new Map<string, number>();
      for (const r of perMapRes.rows) perMap.set(String(r.map_id), Number(r.n || 0));
      const perWs = new Map<string, number>();
      for (const r of perWsRes.rows) perWs.set(String(r.ws_id), Number(r.n || 0));

      const wortel = mappen
        .filter((m) => !idOfNull(m.ouderId))
        .map((m) => buitenMap(m, perMap.get(m.id) || 0))
        .sort((a, b) => a.naam.localeCompare(b.naam, 'uk'));
      const actieveWerkruimtes = werkruimtes.filter((w) => hoortBij(w, lade) && (w.status ?? 'active') === 'active' && !num(w.archivedAt));
      const workspaces = actieveWerkruimtes
        .map((w) => ({ id: w.id, titel: str(w.title) || 'Werkruimte', aantal: perWs.get(w.id) || 0 }))
        .sort((a, b) => b.aantal - a.aantal);
      const zaken = zakenRes.rows.map((z) => ({
        id: String(z.id),
        titel: str(z.titel),
        beschrijving: str(z.beschrijving),
        categorieId: z.categorie_id ? String(z.categorie_id) : null,
        status: str(z.status) || 'actief',
        belangrijkheid: str(z.belangrijkheid) || 'gewoon',
        kleur: str(z.kleur),
        icoon: str(z.icoon),
        aangemaaktOp: z.aangemaakt_op ? new Date(z.aangemaakt_op).toISOString() : iso(0),
        bijgewerktOp: z.bijgewerkt_op ? new Date(z.bijgewerkt_op).toISOString() : iso(0),
      }));

      return json({
        ruimte: ruimteKop('cloud'),
        stats: { aantal: totaalAantal, bytes: totaalBytes, perSoort },
        recent: recentRes.rows.map(metaRijNaarBestand),
        favorieten: favRes.rows.map(metaRijNaarBestand),
        prullenbak: Number(prulRes.rows[0]?.n || 0),
        mappen: wortel,
        workspaces,
        zaken,
        terBeoordeling: beoordelingRes.rows.map(metaRijNaarBestand),
        dringend: dringendRes.rows.map(metaRijNaarBestand),
      });
    } catch (err) {
      if (!isTabelOntbreekt(err)) throw err;
    }

    // Резервний шлях виключно для вузьких одиничних тестів без застосованої міграції 0349 (42P01)
    const [itemsRauw, mappen, werkruimtes] = await Promise.all([
      eigenItems(lade), eigenMappen(lade),
      alleRecords<WerkruimteRecord>(WERKRUIMTES, ladeFilter(lade)),
    ]);
    const items = can(auth.user, 'cloud.write') && !isAlleenLezen() ? await prullenbakOpruimen(lade, itemsRauw) : itemsRauw;
    const actief = items.filter((r) => !str(r.verwijderdOp));
    const buiten = actief.map((r) => naarBuiten(r));
    const perSoort: Partial<Record<CloudSoort, { aantal: number; bytes: number }>> = {};
    let totaalBytes = 0;
    for (const b of buiten) { const vak = perSoort[b.soort] ?? (perSoort[b.soort] = { aantal: 0, bytes: 0 }); vak.aantal += 1; vak.bytes += b.bytes; totaalBytes += b.bytes; }
    const laatst = (r: MetId<ItemRecord>) => Math.max(num(r.openedAt), num(r.updatedAt), num(r.createdAt));
    const recent = [...actief].sort((a, b) => laatst(b) - laatst(a)).slice(0, 8).map((r) => naarBuiten(r));
    const favorieten = actief.filter((r) => r.favoriet === true).sort((a, b) => num(b.updatedAt) - num(a.updatedAt)).slice(0, 8).map((r) => naarBuiten(r));
    const perMap = new Map<string, number>();
    for (const r of actief) { const m = idOfNull(r.mapId); if (m) perMap.set(m, (perMap.get(m) || 0) + 1); }
    const wortel = mappen.filter((m) => !idOfNull(m.ouderId)).map((m) => buitenMap(m, perMap.get(m.id) || 0)).sort((a, b) => a.naam.localeCompare(b.naam, 'uk'));
    const actieveWerkruimtes = werkruimtes.filter((w) => hoortBij(w, lade) && (w.status ?? 'active') === 'active' && !num(w.archivedAt));
    const workspaces = actieveWerkruimtes
      .map((w) => ({ id: w.id, titel: str(w.title) || 'Werkruimte', aantal: actief.filter((r) => str(r.workspaceId) === w.id).length }))
      .sort((a, b) => b.aantal - a.aantal);
    return json({ ruimte: ruimteKop('cloud'), stats: { aantal: actief.length, bytes: totaalBytes, perSoort }, recent, favorieten, prullenbak: items.length - actief.length, mappen: wortel, workspaces, zaken: [], terBeoordeling: [], dringend: [] });
  };

  // ---------------------------------------------------------------- bestanden (lijst met filters, sortering en SQL-paginering op app.cloud_bestanden_meta)
  const bestanden: Run = async (_c, auth, lade, d) => {
    // ZOEKDIEP-001 (05.11.2026): één bestand op id (diepe link ?open_item_id= uit de zoekindex). eenItem controleert de lade,
    // dus een id van iemand anders geeft gewoon een lege lijst.
    if (d.id !== undefined) {
      const r = await eenItem(lade, d.id);
      if (!r || (str(r.verwijderdOp) && d.prullenbak !== true)) {
        return json({ bestanden: [], mappen: [], pad: [], volgende: null, totaal: 0 });
      }
      const enkelMeta = await leesEnkelMetaRij(lade, r.id);
      return json({ bestanden: [naarBuiten(r, enkelMeta)], mappen: [], pad: [], volgende: null, totaal: 1 });
    }

    const prullenbak = d.prullenbak === true;
    const mapId = idOfNull(d.mapId);
    const zoek = str(d.zoek).trim().toLowerCase().slice(0, LIMIET.zoekMax);
    const soort = str(d.soort);
    const tagRauw = str(d.tag).trim();
    if (tagRauw && !schoneTag(tagRauw)) fout('TAG_ONGELDIG');
    const tag = tagRauw.toLowerCase();
    const favoriet = d.favoriet === true;
    const workspaceId = idOfNull(d.workspaceId);
    const categorieId = idOfNull(d.categorieId);
    const zaakId = idOfNull(d.zaakId);
    const belangrijkheid = str(d.belangrijkheid);
    const gearchiveerdFilter = typeof d.gearchiveerd === 'boolean' ? d.gearchiveerd : null;
    const bladeren = !prullenbak && !zoek && !soort && !tag && !favoriet && !workspaceId && !categorieId && !zaakId && !belangrijkheid && gearchiveerdFilter === null;

    const sorteerRauw = str(d.sorteer);
    const sorteer: CloudSortering | 'belangrijkheid' | 'termijn' =
      (CLOUD_SORTERING as readonly string[]).includes(sorteerRauw)
        ? (sorteerRauw as CloudSortering)
        : sorteerRauw === 'belangrijkheid' || sorteerRauw === 'termijn'
          ? sorteerRauw
          : 'datum';
    const oplopend = typeof d.oplopend === 'boolean' ? d.oplopend : (sorteer === 'naam' || sorteer === 'belangrijkheid' || sorteer === 'termijn');
    const token = str(d.token);
    const vanaf = /^o\d{1,7}$/.test(token) ? Number(token.slice(1)) : 0;

    try {
      const mappen = await eigenMappen(lade);
      const huidige = mapId ? mappen.find((m) => m.id === mapId) ?? fout('MAP_ONBEKEND') : null;
      if (prullenbak && can(auth.user, 'cloud.write') && !isAlleenLezen()) {
        await prullenbakOpruimenUitMeta(lade);
      }

      if (zaakId && !UUID_VORM.test(zaakId)) {
        return json({ bestanden: [], mappen: [], pad: huidige ? ketting(mappen, huidige.id).map((m) => buitenMap(m)) : [], volgende: null, totaal: 0 });
      }

      const voorwaarden: string[] = ['user_id = $1', 'ruimte = $2'];
      const params: unknown[] = [lade.userId, lade.ruimte];
      voorwaarden.push(prullenbak ? 'verwijderd_op IS NOT NULL' : 'verwijderd_op IS NULL');

      if (mapId !== null) {
        params.push(mapId);
        voorwaarden.push(`map_id = $${params.length}`);
      } else if (bladeren) {
        voorwaarden.push(`(map_id IS NULL OR map_id = '')`);
      }
      if (gearchiveerdFilter !== null) {
        voorwaarden.push(gearchiveerdFilter ? 'gearchiveerd_op IS NOT NULL' : 'gearchiveerd_op IS NULL');
      }
      if (favoriet) voorwaarden.push('favoriet = true');
      if (workspaceId) {
        params.push(workspaceId);
        voorwaarden.push(`legacy_workspace_id = $${params.length}`);
      }
      if (categorieId) {
        params.push(categorieId);
        voorwaarden.push(`categorie_id = $${params.length}`);
      }
      if (zaakId) {
        params.push(zaakId);
        voorwaarden.push(`zaak_id = $${params.length}::uuid`);
      }
      if (belangrijkheid) {
        params.push(belangrijkheid);
        voorwaarden.push(`belangrijkheid = $${params.length}`);
      }
      if (soort) {
        params.push(soort);
        voorwaarden.push(`soort = $${params.length}`);
      }
      if (tag) {
        params.push(tag);
        voorwaarden.push(`EXISTS (SELECT 1 FROM unnest(tags) AS tg WHERE lower(tg) = $${params.length})`);
      }
      if (zoek) {
        params.push(`%${ontsnapLike(zoek)}%`);
        const p = `$${params.length}`;
        voorwaarden.push(`(lower(naam) LIKE ${p} ESCAPE '\\' OR lower(originele_naam) LIKE ${p} ESCAPE '\\' OR lower(beschrijving) LIKE ${p} ESCAPE '\\' OR EXISTS (SELECT 1 FROM unnest(tags) AS tg WHERE lower(tg) LIKE ${p} ESCAPE '\\'))`);
      }

      const waarSql = voorwaarden.join(' AND ');
      let pagina: CloudBestand[] = [];
      let totaal = 0;

      if (sorteer === 'naam') {
        const alleRes = await cloudSql(
          lade,
          `SELECT *, to_char(vervaldatum, 'YYYY-MM-DD') AS verval_iso FROM app.cloud_bestanden_meta WHERE ${waarSql}`,
          params,
          { lezen: true },
        );
        const alle = alleRes.rows.map(metaRijNaarBestand);
        alle.sort((a, b) => (oplopend ? a.naam.localeCompare(b.naam, 'uk') : b.naam.localeCompare(a.naam, 'uk')));
        totaal = alle.length;
        pagina = alle.slice(vanaf, vanaf + LIMIET.lijstPagina);
      } else {
        const richt = oplopend ? 'ASC' : 'DESC';
        const orderSql =
          sorteer === 'grootte'
            ? `bytes ${richt}, bijgewerkt_op DESC`
            : sorteer === 'soort'
              ? `soort ${richt}, lower(naam) ${richt}`
              : sorteer === 'belangrijkheid'
                ? `(CASE belangrijkheid WHEN 'dringend' THEN 0 WHEN 'belangrijk' THEN 1 WHEN 'aandacht' THEN 2 ELSE 3 END) ${richt}, bijgewerkt_op DESC`
                : sorteer === 'termijn'
                  ? `COALESCE(vervaldatum, DATE '9999-12-31') ${richt}, lower(naam) ASC`
                  : `bijgewerkt_op ${richt}`;

        const limIdx = params.length + 1;
        const offIdx = params.length + 2;
        const paginaParams = [...params, LIMIET.lijstPagina, vanaf];
        const [telRes, rijenRes] = await Promise.all([
          cloudSql<{ n: number }>(lade, `SELECT count(*)::int AS n FROM app.cloud_bestanden_meta WHERE ${waarSql}`, params, { lezen: true }),
          cloudSql(
            lade,
            `SELECT *, to_char(vervaldatum, 'YYYY-MM-DD') AS verval_iso
               FROM app.cloud_bestanden_meta
              WHERE ${waarSql}
              ORDER BY ${orderSql}, id ASC
              LIMIT $${limIdx} OFFSET $${offIdx}`,
            paginaParams,
            { lezen: true },
          ),
        ]);
        totaal = Number(telRes.rows[0]?.n || 0);
        pagina = rijenRes.rows.map(metaRijNaarBestand);
      }

      const volgende = vanaf + LIMIET.lijstPagina < totaal ? `o${vanaf + LIMIET.lijstPagina}` : null;
      let onderliggend: CloudMap[] = [];
      if (!prullenbak) {
        const perMapRes = await cloudSql<{ map_id: string; n: number }>(
          lade,
          `SELECT map_id, count(*)::int AS n
             FROM app.cloud_bestanden_meta
            WHERE user_id = $1 AND ruimte = $2 AND verwijderd_op IS NULL AND map_id IS NOT NULL AND map_id <> ''
            GROUP BY map_id`,
          [lade.userId, lade.ruimte],
          { lezen: true },
        );
        const perMap = new Map<string, number>();
        for (const r of perMapRes.rows) perMap.set(String(r.map_id), Number(r.n || 0));
        onderliggend = mappen
          .filter((m) => (idOfNull(m.ouderId) ?? null) === (mapId ?? null))
          .map((m) => buitenMap(m, perMap.get(m.id) || 0))
          .sort((a, b) => a.naam.localeCompare(b.naam, 'uk'));
      }
      return json({
        bestanden: pagina,
        mappen: onderliggend,
        pad: huidige ? ketting(mappen, huidige.id).map((m) => buitenMap(m)) : [],
        volgende,
        totaal,
      });
    } catch (err) {
      if (!isTabelOntbreekt(err)) throw err;
    }

    // Резервний шлях виключно для вузьких одиничних тестів без застосованої міграції 0349 (42P01)
    const [itemsRauw, mappen] = await Promise.all([eigenItems(lade), eigenMappen(lade)]);
    const items = prullenbak && can(auth.user, 'cloud.write') && !isAlleenLezen() ? await prullenbakOpruimen(lade, itemsRauw) : itemsRauw;
    const huidige = mapId ? mappen.find((m) => m.id === mapId) ?? fout('MAP_ONBEKEND') : null;
    const inScope = (r: MetId<ItemRecord>) => (mapId !== null || bladeren ? (idOfNull(r.mapId) ?? null) === (mapId ?? null) : true);
    const gefilterd = items.filter((r) => {
      if (Boolean(str(r.verwijderdOp)) !== prullenbak) return false;
      if (gearchiveerdFilter !== null && Boolean(str(r.gearchiveerdOp)) !== gearchiveerdFilter) return false;
      if (!inScope(r)) return false;
      if (favoriet && r.favoriet !== true) return false;
      if (workspaceId && str(r.workspaceId) !== workspaceId) return false;
      if (soort && soortVan(r) !== soort) return false;
      if (tag && !(Array.isArray(r.tags) && (r.tags as unknown[]).some((t) => String(t).toLowerCase() === tag))) return false;
      if (zoek) {
        const hooi = `${str(r.title)}\n${str(r.originalName)}\n${str(r.description)}\n${Array.isArray(r.tags) ? (r.tags as unknown[]).join(' ') : ''}`.toLowerCase();
        if (!hooi.includes(zoek)) return false;
      }
      return true;
    }).map((r) => naarBuiten(r));
    const belangVolgorde: Record<string, number> = { dringend: 0, belangrijk: 1, aandacht: 2, gewoon: 3 };
    const kleiner = (a: CloudBestand, b: CloudBestand): number =>
      sorteer === 'naam' ? a.naam.localeCompare(b.naam, 'uk')
        : sorteer === 'grootte' ? a.bytes - b.bytes
          : sorteer === 'soort' ? (a.soort === b.soort ? a.naam.localeCompare(b.naam, 'uk') : a.soort.localeCompare(b.soort))
            : sorteer === 'belangrijkheid' ? ((belangVolgorde[a.belangrijkheid || 'gewoon'] ?? 3) - (belangVolgorde[b.belangrijkheid || 'gewoon'] ?? 3) || b.bijgewerktOp.localeCompare(a.bijgewerktOp))
              : sorteer === 'termijn' ? ((a.vervaldatum || '9999-12-31').localeCompare(b.vervaldatum || '9999-12-31') || a.naam.localeCompare(b.naam, 'uk'))
                : a.bijgewerktOp.localeCompare(b.bijgewerktOp);
    gefilterd.sort((a, b) => (oplopend ? kleiner(a, b) : kleiner(b, a)));
    const pagina = gefilterd.slice(vanaf, vanaf + LIMIET.lijstPagina);
    const volgende = vanaf + LIMIET.lijstPagina < gefilterd.length ? `o${vanaf + LIMIET.lijstPagina}` : null;
    const perMap = new Map<string, number>();
    for (const r of items) if (!str(r.verwijderdOp)) { const m = idOfNull(r.mapId); if (m) perMap.set(m, (perMap.get(m) || 0) + 1); }
    const onderliggend = prullenbak ? [] : mappen
      .filter((m) => (idOfNull(m.ouderId) ?? null) === (mapId ?? null))
      .map((m) => buitenMap(m, perMap.get(m.id) || 0)).sort((a, b) => a.naam.localeCompare(b.naam, 'uk'));
    return json({ bestanden: pagina, mappen: onderliggend, pad: huidige ? ketting(mappen, huidige.id).map((m) => buitenMap(m)) : [], volgende, totaal: gefilterd.length });
  };

  // ---------------------------------------------------------------- map (nieuw / hernoem / verplaats / verwijder)
  const map: Run = async (_c, auth, lade, d) => {
    const denied = controleerCloudVerzoekRechten(auth.user, d, true); if (denied) return denied;
    const actie = str(d.actie);
    if (actie === 'paden_zorg') {
      const ouderId = idOfNull(d.ouderId);
      const rauwePaden = Array.isArray(d.paden)
        ? (d.paden as unknown[]).map((p) => (Array.isArray(p) ? p.map((s) => String(s ?? '')) : []))
        : [];
      const uit = await zorgMapPadenInLade(lade, ouderId, rauwePaden);
      return json(uit);
    }
    const mappen = await eigenMappen(lade);
    const eigenMap = (id: unknown) => mappen.find((m) => m.id === idOfNull(id)) ?? fout('MAP_ONBEKEND');
    if (actie === 'nieuw') {
      const naam = schoneNaam(d.naam) || fout('NAAM_ONGELDIG');
      const ouderId = idOfNull(d.ouderId);
      if (ouderId) eigenMap(ouderId);
      if (mappen.length >= LIMIET.mappenMax) fout('MAP_VOL');
      if (diepte(mappen, ouderId) + 1 > LIMIET.mapDiepteMax) fout('MAP_DIEPTE');
      const record = { ...ladeVelden(lade), naam, ouderId, createdAt: Date.now() };
      const [id] = await db.add(MAPPEN, [record]);
      if (!id) throw new Error('CLOUD_MAP_AANMAKEN_MISLUKT');
      return json({ map: buitenMap({ ...record, id }, 0) });
    }
    if (actie === 'hernoem') {
      const m = eigenMap(d.id);
      const naam = schoneNaam(d.naam) || fout('NAAM_ONGELDIG');
      const record = { ...zonderId(m), naam };
      await db.update(MAPPEN, [{ id: m.id, record }]);
      return json({ map: buitenMap({ ...record, id: m.id }) });
    }
    if (actie === 'verplaats') {
      const m = eigenMap(d.id);
      const ouderId = idOfNull(d.ouderId);
      if (ouderId) {
        eigenMap(ouderId);
        if (ouderId === m.id || nazaten(mappen, m.id).has(ouderId)) fout('MAP_IN_ZICHZELF');
      }
      if (diepte(mappen, ouderId) + hoogte(mappen, m.id) > LIMIET.mapDiepteMax) fout('MAP_DIEPTE');
      const record = { ...zonderId(m), ouderId };
      await db.update(MAPPEN, [{ id: m.id, record }]);
      return json({ map: buitenMap({ ...record, id: m.id }) });
    }
    if (actie === 'verwijder') {
      const m = eigenMap(d.id);
      const weg = new Set<string>([m.id, ...nazaten(mappen, m.id)]);
      const items = await eigenItems(lade);
      const nu = Date.now();
      const getroffen = items.filter((r) => { const in_ = idOfNull(r.mapId); return in_ !== null && weg.has(in_); });
      let naarPrullenbak = 0;
      const wijzigingen = getroffen.map((r) => {
        const record: ItemRecord = { ...zonderId(r), mapId: null, updatedAt: nu };
        if (!str(r.verwijderdOp)) { record.verwijderdOp = iso(nu); naarPrullenbak += 1; }
        return { id: r.id, record: record as Record<string, unknown> };
      });
      for (let i = 0; i < wijzigingen.length; i += 400) await db.update(ITEMS, wijzigingen.slice(i, i + 400));
      if (getroffen.length) await wisCloudUitZoekIndex(lade, getroffen.map((x) => x.id));
      const mapIds = [...weg];
      for (let i = 0; i < mapIds.length; i += 400) await db.delete(MAPPEN, mapIds.slice(i, i + 400));
      return json({ aantal: naarPrullenbak });
    }
    return fout('ACTIE_ONGELDIG');
  };

  // ---------------------------------------------------------------- bestand (hernoem / verplaats / tags / favoriet / prullenbak / nieuw_leeg)
  const bestand: Run = async (_c, auth, lade, d) => {
    const denied = controleerCloudVerzoekRechten(auth.user, d, true); if (denied) return denied;
    const actie = str(d.actie);
    if (actie === 'nieuw_leeg') {
      const mapId = idOfNull(d.mapId);
      if (mapId) {
        const mappenLijst = await eigenMappen(lade);
        if (!mappenLijst.some((m) => m.id === mapId)) fout('MAP_ONBEKEND');
      }
      const uit = await schrijfBestandBufferInLade(lade, auth.user.id, str(d.naam), str(d.mime), Buffer.alloc(0), mapId);
      return json({ bestand: naarBuiten(uit) });
    }
    const enkel = !Array.isArray(d.ids);
    const ids = (Array.isArray(d.ids) ? d.ids.map(idOfNull).filter((x): x is string => x !== null) : [idOfNull(d.id)].filter((x): x is string => x !== null)).slice(0, 400);
    if (!ids.length) fout('BESTAND_ONBEKEND');
    const records: Array<MetId<ItemRecord>> = [];
    for (const id of ids) records.push((await eenItem(lade, id)) ?? fout('BESTAND_ONBEKEND'));
    const nu = Date.now();
    const mappen = actie === 'verplaats' || actie === 'herstel' ? await eigenMappen(lade) : [];
    let laatste = null as MetId<ItemRecord> | null;
    const gewijzigd: Array<MetId<ItemRecord>> = [];
    const pasToe = async (maak: (r: MetId<ItemRecord>) => ItemRecord | null): Promise<number> => {
      const wijzigingen: Array<{ id: string; record: Record<string, unknown> }> = [];
      for (const r of records) {
        const record = maak(r);
        if (!record) continue;
        wijzigingen.push({ id: r.id, record: record as Record<string, unknown> });
        const bijgewerkt = { ...record, id: r.id };
        laatste = bijgewerkt;
        gewijzigd.push(bijgewerkt);
      }
      if (wijzigingen.length) await db.update(ITEMS, wijzigingen);
      return wijzigingen.length;
    };
    let aantal = 0;
    if (actie === 'hernoem') {
      const naam = schoneNaam(d.naam) || fout('NAAM_ONGELDIG');
      aantal = await pasToe((r) => ({ ...zonderId(r), title: naam, updatedAt: nu }));
      if (gewijzigd.length) await meldCloudVoorZoekIndex(lade, gewijzigd as Array<Record<string, unknown> & { id: string }>);
    } else if (actie === 'verplaats') {
      const mapId = idOfNull(d.mapId);
      if (mapId && !mappen.some((m) => m.id === mapId)) fout('MAP_ONBEKEND');
      aantal = await pasToe((r) => ({ ...zonderId(r), mapId, updatedAt: nu }));
    } else if (actie === 'tags') {
      if (!Array.isArray(d.tags)) fout('TAG_ONGELDIG');
      const rauw = d.tags as unknown[];
      if (rauw.length > LIMIET.tagsMax) fout('LIMIET_BEREIKT');
      const tags = [...new Set(rauw.map((t) => schoneTag(t)))];
      if (rauw.length && tags.some((t) => !t)) fout('TAG_ONGELDIG');
      aantal = await pasToe((r) => ({ ...zonderId(r), tags: tags.filter(Boolean), updatedAt: nu }));
      if (gewijzigd.length) await meldCloudVoorZoekIndex(lade, gewijzigd as Array<Record<string, unknown> & { id: string }>);
    } else if (actie === 'favoriet') {
      const f = d.favoriet === true;
      aantal = await pasToe((r) => ({ ...zonderId(r), favoriet: f, updatedAt: nu }));
    } else if (actie === 'archiveer') {
      const arch = d.gearchiveerd !== false;
      aantal = await pasToe((r) => ({ ...zonderId(r), gearchiveerdOp: arch ? iso(nu) : null, updatedAt: nu }));
      try {
        await cloudSql(
          lade,
          `UPDATE app.cloud_bestanden_meta
              SET gearchiveerd_op = ${arch ? 'now()' : 'NULL'}, bijgewerkt_op = now()
            WHERE user_id = $1 AND ruimte = $2 AND id = ANY($3::text[])`,
          [lade.userId, lade.ruimte, ids],
        );
      } catch {
        // Резервна сумісність за відсутності реляційної таблиці в ізольованих старіших випробуваннях
      }
    } else if (actie === 'verwijder') {
      aantal = await pasToe((r) => (str(r.verwijderdOp) ? null : { ...zonderId(r), verwijderdOp: iso(nu), updatedAt: nu }));
      if (gewijzigd.length) await wisCloudUitZoekIndex(lade, gewijzigd.map((x) => x.id));
    } else if (actie === 'herstel') {
      if (records.some((r) => !str(r.verwijderdOp))) fout('NIET_IN_PRULLENBAK');
      aantal = await pasToe((r) => {
        const mapId = idOfNull(r.mapId);
        return { ...zonderId(r), verwijderdOp: null, mapId: mapId && mappen.some((m) => m.id === mapId) ? mapId : null, updatedAt: nu };
      });
      if (gewijzigd.length) await meldCloudVoorZoekIndex(lade, gewijzigd as Array<Record<string, unknown> & { id: string }>);
    } else if (actie === 'definitief') {
      if (records.some((r) => !str(r.verwijderdOp))) fout('NIET_IN_PRULLENBAK');
      for (const r of records) await definitiefWeg(lade, r);
      return json({ aantal: records.length });
    } else return fout('ACTIE_ONGELDIG');
    const enkelMeta = enkel && laatste ? await leesEnkelMetaRij(lade, laatste.id) : undefined;
    return enkel && laatste ? json({ bestand: naarBuiten(laatste, enkelMeta) }) : json({ aantal });
  };

  // ---------------------------------------------------------------- upload (begin / stuk / status / zoek / klaar / afbreken)
  const upload: Run = async (_c, auth, lade, d) => {
    const actie = str(d.actie);
    if (actie !== 'status' && actie !== 'zoek') {
      const denied = controleerCloudVerzoekRechten(auth.user, d, true); if (denied) return denied;
      await sessiesOpruimen();
    }
    if (actie === 'begin') {
      const strikteMime = d.neutraliseerActief === true ? false : !opties.vlagAan;
      const keuring = keurCloudBestandInvoer(d.naam, d.mime, { strikteMime });
      if (!keuring.ok) {
        if (keuring.foutCode === 'BESTAND_UITVOERBAAR_GEWEIGERD' || keuring.foutCode === 'BESTAND_SIGNATUUR_AFWIJKING') {
          await noteerCloudGebeurtenis(lade, {
            actie: 'owner.cloud.beveiliging.geweigerd',
            categorie: 'beveiliging',
            ernst: 'aandacht',
            doelSoort: 'bestand',
            doelNaam: str(d.naam).slice(0, 160),
            resultaat: 'geweigerd',
            details: { reden: keuring.foutCode },
            naarBeheerJournaal: true,
          });
        }
        return fout(keuring.foutCode);
      }
      const { naam, veiligeMime: mime, origineleMime, veiligheidStatus, veiligheidCodes } = keuring;
      if ((await kluisStand(lade)) === 'gesloten') return sleutelkluisGeslotenAntwoord();
      const bytes = Number(d.bytes);
      if (!Number.isInteger(bytes) || bytes < 1 || bytes > LIMIET.uploadMaxBytes) fout('TE_GROOT');
      const mapId = idOfNull(d.mapId);
      if (mapId) { const mappen = await eigenMappen(lade); if (!mappen.some((m) => m.id === mapId)) fout('MAP_ONBEKEND'); }
      const vervangId = idOfNull(d.vervangId);
      if (vervangId) {
        const teVervangen = await eenItem(lade, vervangId);
        if (!teVervangen || str(teVervangen.verwijderdOp)) fout('BESTAND_ONBEKEND');
      }
      // SEC-002 (wolk-04): quota per mens (alleen als de eigenaar van de server haar instelt).
      const quotaStand = await eigenQuotaStand(auth.user.id, auth.user.role);
      const quota = quotaOordeel(quotaStand, auth.user.id, bytes);
      if (quota) return json({ error: 'QUOTA_BEREIKT', ...quota }, 400);
      // De enige ECHTE grens van de eigen opslag is de schijf: meten vóór we beginnen, met een reserve — en met de ruimte die
      // de open sessies van IEDEREEN nog zullen innemen (wolk-04). Vanaf de meting tot sessies.set geen await meer: twee
      // gelijktijdige «begin» zien elkaar zo altijd.
      const vrij = await vrijeBytes();
      // toets-g10d №2: de quota NOG EENS, synchroon, met de open sessies van nu (een gelijktijdige «begin» staat er dan al in).
      const quotaNu = quotaOordeel(quotaStand, auth.user.id, bytes);
      if (quotaNu) return json({ error: 'QUOTA_BEREIKT', ...quotaNu }, 400);
      const nodig = bytes + SCHIJF_RESERVE + beloofdeBytes(auth.user.id, vrij);
      if (vrij !== null && vrij < nodig) return json({ error: 'SCHIJF_VOL', vrijBytes: vrij, nodigBytes: nodig }, 400);
      let lopend = 0;
      for (const s of sessies.values()) if (s.userId === auth.user.id) lopend += 1;
      if (lopend >= SESSIES_PER_MENS) fout('LIMIET_BEREIKT');
      const id = randomUUID();
      // aanv-ronde1-09: EERST in het geheugen, dan pas de map — het opruimen van een parallel verzoek laat een geregistreerde
      // sessie staan. Mislukt het aanmaken op schijf, dan verdwijnt ook de registratie.
      const s: UploadSessie = {
        userId: auth.user.id, ruimte: lade.ruimte, naam, mime, bytes, mapId, vervangId,
        origineleMime, veiligheidStatus, veiligheidCodes,
        stukken: new Set(), laatst: Date.now(), slot: Promise.resolve(),
      };
      sessies.set(id, s);
      try {
        await mkdir(sessieDir(id), { recursive: true, mode: 0o700 });
        await writeFile(inhoudPad(id), Buffer.alloc(0), { mode: 0o600 });
        await sessieBewaar(id, s);
        await stat(join(sessieDir(id), 'sessie.json'));
      } catch { await sessieWeg(id); throw new Error('CLOUD_SESSIE_AANMAKEN_MISLUKT'); }
      return json({ id, stukMax: LIMIET.stukMaxBytes, ontvangen: 0 });
    }
    if (actie === 'stuk') {
      const { id, s } = await eigenSessie(d.id, auth.user.id, lade);
      const offset = Number(d.offset);
      if (!geldigStukOffset(offset, s.bytes)) fout('STUK_BUITEN_ORDE');
      const data = str(d.data);
      if (!data || data.length % 4 !== 0 || !BASE64.test(data)) fout('STUK_BUITEN_ORDE');
      const stuk = Buffer.from(data, 'base64');
      const index = offset / LIMIET.stukMaxBytes;
      // Elk stuk is exact zijn rasterlengte (het laatste korter): zo is «compleet» = «alle indexen binnen».
      if (stuk.length !== stukLengte(index, s.bytes)) fout(stuk.length > LIMIET.stukMaxBytes ? 'TE_GROOT' : 'STUK_BUITEN_ORDE');
      if (offset === 0 && stuk.length > 0) {
        const kopKeuring = keurCloudBestandInvoer(s.naam, s.origineleMime || s.mime, {
          strikteMime: false,
          kopBytes: stuk.subarray(0, Math.min(stuk.length, 512)),
        });
        if (!kopKeuring.ok) {
          await sessieWeg(id);
          await noteerCloudGebeurtenis(lade, {
            actie: 'owner.cloud.beveiliging.geweigerd',
            categorie: 'beveiliging',
            ernst: 'aandacht',
            doelSoort: 'bestand',
            doelNaam: s.naam,
            resultaat: 'geweigerd',
            details: { reden: kopKeuring.foutCode },
            naarBeheerJournaal: true,
          });
          return fout(kopKeuring.foutCode);
        }
        if (kopKeuring.veiligheidStatus !== 'veilig') {
          s.veiligheidStatus = kopKeuring.veiligheidStatus;
          s.veiligheidCodes = kopKeuring.veiligheidCodes;
        }
      }
      // SEC-002 (wolk-04): onder de bodem van de schijf niets meer bijschrijven (de sessie blijft; later hervatten kan).
      if (!s.stukken.has(index)) {
        const vrij = await vrijeBytes();
        if (vrij !== null && vrij < stuk.length + SCHIJF_BODEM) return json({ error: 'SCHIJF_VOL', vrijBytes: vrij, nodigBytes: stuk.length + SCHIJF_BODEM }, 400);
      }
      // Positioneel schrijven: stukken mogen parallel en in elke volgorde komen; hetzelfde stuk nogmaals is idempotent.
      const fh = await open(inhoudPad(id), 'r+');
      try { await fh.write(stuk, 0, stuk.length, offset); } finally { await fh.close(); }
      s.stukken.add(index);
      s.laatst = Date.now();
      await sessieBewaar(id, s);
      return json({ ontvangen: ontvangenBytes(s) });
    }
    if (actie === 'status') {
      const { id, s } = await eigenSessie(d.id, auth.user.id, lade);
      return json({ id, naam: s.naam, bytes: s.bytes, stukMax: LIMIET.stukMaxBytes, ontvangen: ontvangenBytes(s), ontbreekt: ontbrekendeStukken(s.bytes, s.stukken) });
    }
    if (actie === 'zoek') {
      // Hervatten na herladen: dezelfde naam + grootte (+ map) van DEZE mens in DEZE lade. Eerst de schijf inlezen.
      const naam = schoneNaam(d.naam);
      const bytes = Number(d.bytes);
      const mapId = idOfNull(d.mapId);
      if (!naam || !Number.isInteger(bytes) || bytes < 1) return json({ sessie: null });
      try { for (const nm of (await readdir(sessieWortel())).filter((n) => SESSIE_ID.test(n)).slice(0, 200)) if (!sessies.has(nm)) await sessieLaad(nm); } catch { /* geen boom */ }
      for (const [id, s] of sessies) {
        if (s.userId !== auth.user.id || s.ruimte !== lade.ruimte) continue;
        if (verlopen(s)) continue;
        if (s.naam === naam && s.bytes === bytes && (s.mapId ?? null) === (mapId ?? null)) return json({ sessie: { id, ontvangen: ontvangenBytes(s) } });
      }
      return json({ sessie: null });
    }
    if (actie === 'klaar') {
      const { id, s } = await eigenSessie(d.id, auth.user.id, lade);
      if (s.stukken.size !== stukTotaal(s.bytes)) fout('STUK_BUITEN_ORDE');
      const beweerd = str(d.sha256).toLowerCase();
      if (!/^[0-9a-f]{64}$/.test(beweerd)) { await sessieWeg(id); fout('SHA_MISMATCH'); }
      // Stromende sha256 — een bestand van gigabytes komt nooit heel in het geheugen.
      const hash = createHash('sha256');
      await new Promise<void>((klaarMee, mis) => { const str_ = createReadStream(inhoudPad(id)); str_.on('data', (deel) => hash.update(deel)); str_.on('end', () => klaarMee()); str_.on('error', mis); });
      const echt = hash.digest('hex');
      if (echt !== beweerd) { await sessieWeg(id); fout('SHA_MISMATCH'); }

      // Повторна перевірка перших 512 байтів зібраного файла (зокрема після відновлення сесії або позачергових фрагментів)
      const proefKop = Buffer.alloc(Math.min(512, s.bytes));
      const kopFh = await open(inhoudPad(id), 'r');
      let gelezenKop = 0;
      try {
        const resKop = await kopFh.read(proefKop, 0, proefKop.length, 0);
        gelezenKop = resKop.bytesRead;
      } finally {
        await kopFh.close();
      }
      const kopSlice = proefKop.subarray(0, gelezenKop);
      const eindKeuring = keurCloudBestandInvoer(s.naam, s.origineleMime || s.mime, { strikteMime: false, kopBytes: kopSlice });
      if (!eindKeuring.ok) {
        await sessieWeg(id);
        await noteerCloudGebeurtenis(lade, {
          actie: 'owner.cloud.beveiliging.geweigerd',
          categorie: 'beveiliging',
          ernst: 'aandacht',
          doelSoort: 'bestand',
          doelNaam: s.naam,
          resultaat: 'geweigerd',
          details: { reden: eindKeuring.foutCode },
          naarBeheerJournaal: true,
        });
        return fout(eindKeuring.foutCode);
      }
      const finaalVeiligheidStatus =
        s.veiligheidStatus === 'geneutraliseerd' ? 'geneutraliseerd' : eindKeuring.veiligheidStatus;
      const finaalVeiligheidCodes = [
        ...new Set([...(s.veiligheidCodes || []), ...eindKeuring.veiligheidCodes]),
      ];
      const finaalOrigineleMime = s.origineleMime || eindKeuring.origineleMime || s.mime;

      // Обов'язкова вхідна перевірка архівів (.zip, .tar, .tar.gz, .tgz, .gz) до збереження у сховище
      if (isControleerbaarArchiefNaam(s.naam) && s.bytes <= ARCHIEF_INVOER_MAX) {
        const magie = herkenMagischeSignatuur(kopSlice);
        const isEchtArchiefKop =
          magie === 'zip_familie'
          || magie === 'gzip'
          || magie === 'tar'
          || (s.naam.toLowerCase().endsWith('.tar') && heeftGeldigeTarKop(kopSlice));
        if (isEchtArchiefKop) {
          try {
            const archBuf = await readFile(inhoudPad(id));
            keurArchiefBufferVoorOpslag(archBuf, s.naam);
          } catch (archErr) {
            const code = String((archErr as Error)?.message || 'ARCHIEF_BESCHADIGD');
            await sessieWeg(id);
            await noteerCloudGebeurtenis(lade, {
              actie: 'owner.cloud.archief.geweigerd',
              categorie: 'beveiliging',
              ernst: 'aandacht',
              doelSoort: 'bestand',
              doelNaam: s.naam,
              resultaat: 'geweigerd',
              details: { reden: code },
              naarBeheerJournaal: true,
            });
            fout(CODE_PATROON.test(code) ? code : 'ARCHIEF_BESCHADIGD');
          }
        }
      }

      const [mappen, items] = await Promise.all([eigenMappen(lade), eigenItems(lade)]);
      const mapId = s.mapId && mappen.some((m) => m.id === s.mapId) ? s.mapId : null; // de map kan intussen verwijderd zijn → wortel
      const nu = Date.now();
      const storagePath = `${cloudVoorvoegsel(lade)}/${nu}-${randomBytes(10).toString('hex')}${extensie(s.naam)}`;
      // Stromende MRCF1-blokversleuteling vanaf schijf: ruwe klare bytes verdwijnen na het verzegelen, nooit heel in RAM.
      const { ok: geschreven, fdekOmslag } = await schrijfVersleuteldVanPadNaarOpslag(lade, inhoudPad(id), storagePath, auth.user.id);
      if (!geschreven) throw new Error('CLOUD_OPSLAG_SCHRIJVEN_MISLUKT');
      // Zelfde naam in dezelfde map (en niet in de prullenbak), of expliciet vervangId = VERVANGEN: de vorige inhoud blijft als versie.
      const bestaand = s.vervangId
        ? items.find((r) => !str(r.verwijderdOp) && (r.kind ?? 'file') === 'file' && r.id === s.vervangId)
        : items.find((r) => !str(r.verwijderdOp) && (r.kind ?? 'file') === 'file' && buitenNaam(r) === s.naam && (idOfNull(r.mapId) ?? null) === mapId);
      if (s.vervangId && !bestaand) {
        await storage.delete([storagePath]).catch(() => undefined);
        await sessieWeg(id);
        return fout('BESTAND_ONBEKEND');
      }
      let uit: MetId<ItemRecord>;
      if (bestaand) {
        const versies: Versie[] = [...(Array.isArray(bestaand.versies) ? bestaand.versies : [])];
        const vorige = str(bestaand.storagePath)
          ? { pad: str(bestaand.storagePath), bytes: num(bestaand.sizeBytes), sha256: str(bestaand.sha256), mime: veiligeMime(bestaand.mimeType), volgnr: versies.length + 1 }
          : undefined;
        if (str(bestaand.storagePath)) versies.push({ pad: str(bestaand.storagePath), bytes: num(bestaand.sizeBytes), sha256: str(bestaand.sha256), op: iso(num(bestaand.updatedAt) || num(bestaand.createdAt)) });
        while (versies.length > LIMIET.versiesMax) { const afgevallen = versies.shift(); if (afgevallen && padInLade(afgevallen.pad, lade)) await storage.delete([afgevallen.pad]).catch(() => undefined); }
        const doelMap = s.vervangId && mapId === null ? (idOfNull(bestaand.mapId) ?? null) : mapId;
        const record: ItemRecord = {
          ...zonderId(bestaand), title: s.naam, originalName: s.naam, storagePath, sizeBytes: s.bytes, mimeType: s.mime, origineleMime: finaalOrigineleMime,
          sha256: echt, versies, mapId: doelMap, updatedAt: nu, bron: str(bestaand.bron) || 'upload',
          fdekOmslag, versleuteld: true, veiligheidStatus: finaalVeiligheidStatus, veiligheidCodes: finaalVeiligheidCodes,
        };
        const [gelukt] = await db.update(ITEMS, [{ id: bestaand.id, record: record as Record<string, unknown> }]);
        if (!gelukt) { await storage.delete([storagePath]).catch(() => undefined); throw new Error('CLOUD_BIJWERKEN_MISLUKT'); }
        await werkBestandMetaEnVersieBij(lade, bestaand.id, fdekOmslag, finaalOrigineleMime, finaalVeiligheidStatus, finaalVeiligheidCodes, vorige);
        void noteerCloudGebeurtenis(lade, { actie: 'owner.cloud.bestand.vervangen', categorie: 'bestand', doelSoort: 'bestand', doelId: bestaand.id, doelNaam: s.naam, details: { bytes: s.bytes } });
        uit = { ...record, id: bestaand.id };
      } else {
        const record: ItemRecord = {
          ...ladeVelden(lade), workspaceId: '', suggestedWorkspaceId: '', kind: 'file', title: s.naam, originalName: s.naam,
          description: '', textContent: '', sourceUrl: '', mimeType: s.mime, origineleMime: finaalOrigineleMime, sizeBytes: s.bytes, storagePath,
          tags: [], people: [], status: 'captured', aiState: 'fallback', aiConfidence: 0, createdAt: nu, updatedAt: nu, openedAt: 0,
          mapId, favoriet: false, verwijderdOp: null, versies: [], sha256: echt, bron: 'upload',
          fdekOmslag, versleuteld: true, veiligheidStatus: finaalVeiligheidStatus, veiligheidCodes: finaalVeiligheidCodes,
        };
        const [nieuwId] = await db.add(ITEMS, [record as Record<string, unknown>]);
        if (!nieuwId) { await storage.delete([storagePath]).catch(() => undefined); throw new Error('CLOUD_AANMAKEN_MISLUKT'); }
        await werkBestandMetaEnVersieBij(lade, nieuwId, fdekOmslag, finaalOrigineleMime, finaalVeiligheidStatus, finaalVeiligheidCodes);
        void noteerCloudGebeurtenis(lade, { actie: 'owner.cloud.bestand.opgeslagen', categorie: 'bestand', doelSoort: 'bestand', doelId: nieuwId, doelNaam: s.naam, details: { bytes: s.bytes } });
        uit = { ...record, id: nieuwId };
      }
      if (finaalVeiligheidStatus === 'geneutraliseerd') {
        void noteerCloudGebeurtenis(lade, { actie: 'owner.cloud.beveiliging.geneutraliseerd', categorie: 'beveiliging', doelSoort: 'bestand', doelId: uit.id, doelNaam: s.naam, details: { codes: finaalVeiligheidCodes } });
      }
      await sessieWeg(id);
      await meldCloudVoorZoekIndex(lade, [uit as Record<string, unknown> & { id: string }]);
      await voerNaCloudUploadHooksUit({ lade, bestandId: uit.id, naam: s.naam, bron: 'upload', isNieuw: !bestaand });
      const metaRij = await leesEnkelMetaRij(lade, uit.id);
      return json({ bestand: naarBuiten(uit, metaRij) });
    }
    if (actie === 'afbreken') {
      const { id } = await eigenSessie(d.id, auth.user.id, lade);
      await sessieWeg(id);
      return json({ ok: true });
    }
    return fout('ACTIE_ONGELDIG');
  };

  // ---------------------------------------------------------------- download (hele inhoud of één versie, base64 in JSON)
  const download: Run = async (_c, auth, lade, d) => {
    const r = (await eenItem(lade, d.id)) ?? fout('BESTAND_ONBEKEND');
    const naamUit = buitenNaam(r);
    const kind = r.kind === 'note' || r.kind === 'link' ? r.kind : 'file';
    if (kind !== 'file') {
      // Een notitie of koppeling heeft geen opslagbytes: de tekst zelf is de download (eerlijk en klein, ≤ 50k tekens).
      const tekst = kind === 'note' ? str(r.textContent) : str(r.sourceUrl);
      const buf = Buffer.from(tekst, 'utf8');
      return metVeiligeDownloadKoppen(
        json({ naam: naamUit, mime: kind === 'note' ? 'text/plain' : 'text/uri-list', bytes: buf.length, sha256: createHash('sha256').update(buf).digest('hex'), data: buf.toString('base64') }),
        naamUit,
      );
    }
    const sleutel = str(d.versie);
    const versies: Versie[] = Array.isArray(r.versies) ? r.versies : [];
    const gekozen = sleutel ? versies.find((v) => v.sha256 === sleutel || v.pad === sleutel) ?? fout('VERSIE_ONBEKEND') : null;
    const pad = gekozen ? gekozen.pad : str(r.storagePath);
    if (!pad || !padInLade(pad, lade)) fout('BESTAND_ONBEKEND'); // een pad buiten deze lade bestaat hier niet
    const bytes = gekozen ? gekozen.bytes : num(r.sizeBytes);
    if (bytes === 0) {
      if (d.offset !== undefined && Number(d.offset) !== 0) fout('DEEL_BUITEN_BEREIK');
      if (r.versleuteld) await leesVersleuteldVolledig(lade, pad, 0, { eigenaar: str(r.ownerUserId) || undefined });
      await geopend(auth, r.id);
      const legeSha = gekozen ? gekozen.sha256 : (str(r.sha256) || createHash('sha256').update(Buffer.alloc(0)).digest('hex'));
      return metVeiligeDownloadKoppen(
        json({ naam: naamUit, mime: veiligeMime(r.mimeType), bytes: 0, sha256: legeSha, ...(d.offset !== undefined ? { offset: 0 } : {}), data: '' }),
        naamUit,
      );
    }
    // Downloaden IN DELEN (29.10.2026): met `offset` komt één deel terug (≤ downloadDeelBytes), geteld in
    // oorspronkelijke bytes — zo haalt de client élke grootte binnen, met herhaling per deel bij een netwerkbreuk.
    if (d.offset !== undefined) {
      const offset = Number(d.offset);
      if (!Number.isInteger(offset) || offset < 0 || offset >= Math.max(bytes, 1)) fout('DEEL_BUITEN_BEREIK');
      const lengteRauw = Number(d.lengte);
      const lengte = Math.min(Number.isInteger(lengteRauw) && lengteRauw > 0 ? lengteRauw : LIMIET.downloadDeelBytes, LIMIET.downloadDeelBytes);
      const deel = await leesVersleuteldDeel(lade, pad, offset, lengte, { eigenaar: str(r.ownerUserId) || undefined });
      if (!deel) fout('DEEL_BUITEN_BEREIK');
      // Alleen het EERSTE deel zet «geopend op»; de honderden volgende delen van een groot bestand schrijven niets.
      if (offset === 0) await geopend(auth, r.id);
      return metVeiligeDownloadKoppen(
        json({ naam: naamUit, mime: veiligeMime(r.mimeType), bytes: deel!.totaal, sha256: gekozen ? gekozen.sha256 : str(r.sha256), offset, data: deel!.data.toString('base64') }),
        naamUit,
      );
    }
    if (bytes > LIMIET.downloadMaxBytes) fout('TE_GROOT');
    // SEC-002 (slot t, omzeiling-6): ook hier de grens bij het lezen zelf — een verouderde sizeBytes laat anders tot 384 MB binnen.
    const gelezen = await leesVersleuteldVolledig(lade, pad, LIMIET.downloadMaxBytes, { eigenaar: str(r.ownerUserId) || undefined });
    if (!gelezen) throw new Error('CLOUD_OPSLAG_LEZEN_MISLUKT');
    if ('teGroot' in gelezen) return fout('TE_GROOT'); // de client haalt het bestand dan in delen (offset), zoals bij elk groot bestand
    await geopend(auth, r.id);
    return metVeiligeDownloadKoppen(
      json({ naam: naamUit, mime: veiligeMime(r.mimeType), bytes: gelezen.totaalBytes, sha256: gekozen ? gekozen.sha256 : str(r.sha256), data: gelezen.data.toString('base64') }),
      naamUit,
    );
  };

  // ---------------------------------------------------------------- versies (lijst en herstel)
  const versiesRoute: Run = async (_c, auth, lade, d) => {
    const r = (await eenItem(lade, d.id)) ?? fout('BESTAND_ONBEKEND');
    const lijst: Versie[] = Array.isArray(r.versies) ? r.versies : [];
    if (str(d.actie) !== 'herstel') return json({ versies: [...lijst].reverse() as CloudVersie[] });
    const denied = controleerCloudVerzoekRechten(auth.user, d, true); if (denied) return denied;
    const sleutel = str(d.versie) || fout('VERSIE_ONBEKEND');
    const plek = lijst.findIndex((v) => v.sha256 === sleutel || v.pad === sleutel);
    if (plek < 0) fout('VERSIE_ONBEKEND');
    const gekozen = lijst[plek];
    if (!padInLade(gekozen.pad, lade)) fout('VERSIE_ONBEKEND');
    const nu = Date.now();
    const nieuweLijst = lijst.filter((_, i) => i !== plek);
    const vorige = str(r.storagePath)
      ? { pad: str(r.storagePath), bytes: num(r.sizeBytes), sha256: str(r.sha256), mime: veiligeMime(r.mimeType), volgnr: nieuweLijst.length + 1, reden: 'hersteld' as const }
      : undefined;
    if (str(r.storagePath)) nieuweLijst.push({ pad: str(r.storagePath), bytes: num(r.sizeBytes), sha256: str(r.sha256), op: iso(num(r.updatedAt) || num(r.createdAt)) });
    while (nieuweLijst.length > LIMIET.versiesMax) { const afgevallen = nieuweLijst.shift(); if (afgevallen && padInLade(afgevallen.pad, lade)) await storage.delete([afgevallen.pad]).catch(() => undefined); }
    const kopDeel = await storage.leesDeel(gekozen.pad, 0, MRCF_KOP_BYTES, { eigenaar: auth.user.id }).catch(() => null);
    const herstelFdek = kopDeel && isMrcf1Buffer(kopDeel.data) ? ontleedMrcf1Kop(kopDeel.data).fdekOmslag : str(r.fdekOmslag);
    const record: ItemRecord = { ...zonderId(r), storagePath: gekozen.pad, sizeBytes: gekozen.bytes, sha256: gekozen.sha256, fdekOmslag: herstelFdek, versies: nieuweLijst, updatedAt: nu };
    const [gelukt] = await db.update(ITEMS, [{ id: r.id, record: record as Record<string, unknown> }]);
    if (!gelukt) throw new Error('CLOUD_BIJWERKEN_MISLUKT');
    await werkBestandMetaEnVersieBij(lade, r.id, herstelFdek, str(r.origineleMime) || veiligeMime(r.mimeType), r.veiligheidStatus || 'veilig', r.veiligheidCodes || [], vorige);
    void noteerCloudGebeurtenis(lade, { actie: 'owner.cloud.bestand.hersteld', categorie: 'bestand', doelSoort: 'bestand', doelId: r.id, doelNaam: buitenNaam(r) });
    const hersteldUit = { ...record, id: r.id };
    await meldCloudVoorZoekIndex(lade, [hersteldUit as Record<string, unknown> & { id: string }]);
    return json({ bestand: naarBuiten(hersteldUit) });
  };

  // ---------------------------------------------------------------- archief (inhoud / bestand / uitpakken)
  const archiefRoute: Run = async (_c, auth, lade, d) => {
    const actie = str(d.actie) || 'inhoud';
    if (actie !== 'inhoud' && actie !== 'bestand' && actie !== 'uitpakken') fout('ACTIE_ONGELDIG');
    if (actie === 'uitpakken') {
      const denied = controleerCloudVerzoekRechten(auth.user, d, true); if (denied) return denied;
    }
    const r = (await eenItem(lade, d.id)) ?? fout('BESTAND_ONBEKEND');
    if (str(r.verwijderdOp) || (r.kind ?? 'file') !== 'file') fout('BESTAND_ONBEKEND');
    const pad = str(r.storagePath);
    if (!pad || !padInLade(pad, lade)) fout('BESTAND_ONBEKEND');
    const bytes = num(r.sizeBytes);
    if (bytes > ARCHIEF_INVOER_MAX) fout('ARCHIEF_TE_GROOT');
    // SEC-002 (slot t, omzeiling-6): de grens van het archief ook bij het lezen (vroeger eerst tot 384 MB in het geheugen, dan pas geweigerd).
    const gelezen = bytes === 0
      ? { data: Buffer.alloc(0), totaalBytes: 0, versleuteld: false }
      : await leesVersleuteldVolledig(lade, pad, ARCHIEF_INVOER_MAX, { eigenaar: str(r.ownerUserId) || undefined });
    if (!gelezen) throw new Error('CLOUD_OPSLAG_LEZEN_MISLUKT');
    if ('teGroot' in gelezen) return fout('ARCHIEF_TE_GROOT');
    const archiefBuf = gelezen.data;
    const bestandsnaam = buitenNaam(r);
    if (actie === 'inhoud') {
      const uit = leesArchiefUitBuffer(archiefBuf, bestandsnaam, { alleenLijst: true });
      return json({ ondersteund: uit.ondersteund, ...(uit.reden ? { reden: uit.reden } : {}), ingangen: uit.ingangen, totaalBytes: uit.totaalBytes });
    }
    if (actie === 'bestand') {
      const schoon = schoonArchiefSegmenten(str(d.pad)) ?? fout('ARCHIEF_BESTAND_ONBEKEND');
      if (schoon.isMap) fout('ARCHIEF_BESTAND_ONBEKEND');
      const doelPad = schoon.segmenten.join('/');
      const uit = leesArchiefUitBuffer(archiefBuf, bestandsnaam, { alleenPaden: new Set([doelPad]) });
      if (!uit.ondersteund) fout(uit.reden || 'ARCHIEF_NIET_ONDERSTEUND');
      const inhoud = uit.bestandenData.get(doelPad) ?? fout('ARCHIEF_BESTAND_ONBEKEND');
      const naam = schoon.segmenten[schoon.segmenten.length - 1];
      const keuring = keurCloudBestandInvoer(naam, '', { strikteMime: false, kopBytes: inhoud.subarray(0, 512) });
      if (!keuring.ok) return fout(keuring.foutCode);
      const mime = keuring.veiligeMime;
      const buf = Buffer.from(inhoud);
      return metVeiligeDownloadKoppen(
        json({
          naam,
          pad: doelPad,
          mime,
          soort: cloudSoort(mime, naam),
          bytes: buf.length,
          sha256: createHash('sha256').update(buf).digest('hex'),
          data: buf.toString('base64'),
        }),
        naam,
      );
    }
    // actie === 'uitpakken'
    const gekozenFilter = Array.isArray(d.paden)
      ? new Set(
          (d.paden as unknown[])
            .map((p) => schoonArchiefSegmenten(String(p ?? ''))?.segmenten.join('/') || '')
            .filter(Boolean),
        )
      : null;
    const uit = leesArchiefUitBuffer(archiefBuf, bestandsnaam);
    if (!uit.ondersteund) fout(uit.reden || 'ARCHIEF_NIET_ONDERSTEUND');
    if (uit.geweigerdePaden > 0) {
      await noteerCloudGebeurtenis(lade, {
        actie: 'owner.cloud.archief.geweigerd',
        categorie: 'beveiliging',
        ernst: 'aandacht',
        doelSoort: 'bestand',
        doelId: r.id,
        doelNaam: bestandsnaam,
        resultaat: 'geweigerd',
        details: { reden: 'ARCHIEF_ONVEILIG_PAD', geweigerdePaden: uit.geweigerdePaden },
        naarBeheerJournaal: true,
      });
      fout('ARCHIEF_ONVEILIG_PAD');
    }
    // SEC-002 (wolk-04): ook uitpakken (tot ARCHIEF_UITPAK_MAX) telt voor de quota en de schijf.
    // toets-g10d №2: oordeel en claim zonder await ertussen; de claim geldt tot het uitpakken klaar is.
    const quotaStandUit = await eigenQuotaStand(auth.user.id, auth.user.role);
    const quotaUit = quotaOordeel(quotaStandUit, auth.user.id, uit.totaalBytes);
    if (quotaUit) return json({ error: 'QUOTA_BEREIKT', ...quotaUit }, 400);
    const claim = quotaStandUit ? uit.totaalBytes : 0;
    if (claim) quotaGeclaimd.set(auth.user.id, (quotaGeclaimd.get(auth.user.id) || 0) + claim);
    try {
      const pastBijFilter = (p: string): boolean => {
        if (!gekozenFilter || !gekozenFilter.size) return true;
        for (const f of gekozenFilter) if (p === f || p.startsWith(`${f}/`)) return true;
        return false;
      };
      const teVerwerken = uit.ingangen.filter((ing) => pastBijFilter(ing.pad));
      // Попередня атомарна перевірка всіх вкладених файлів ДО створення тек чи запису в сховище
      for (const ing of teVerwerken) {
        if (ing.map) continue;
        const inhoud = uit.bestandenData.get(ing.pad);
        if (!inhoud) continue;
        const keuring = keurCloudBestandInvoer(ing.naam, '', { strikteMime: false, kopBytes: inhoud.subarray(0, 512) });
        if (!keuring.ok) {
          await noteerCloudGebeurtenis(lade, {
            actie: 'owner.cloud.archief.geweigerd',
            categorie: 'beveiliging',
            ernst: 'aandacht',
            doelSoort: 'bestand',
            doelId: r.id,
            doelNaam: bestandsnaam,
            resultaat: 'geweigerd',
            details: { reden: keuring.foutCode, pad: ing.pad },
            naarBeheerJournaal: true,
          });
          fout(keuring.foutCode);
        }
      }
      let doelWortelId = idOfNull(d.doelMapId) ?? idOfNull(r.mapId);
      if (d.inEigenMap !== false) {
        const basisNaam = schoneNaam(bestandsnaam.replace(/\.(tar\.gz|tar\.bz2|tar\.xz|tgz|tbz2|txz|zip|tar|gz|7z|rar|bz2|xz|zst)$/i, '')) || 'Uitgepakt archief';
        const wortelZorg = await zorgMapPadenInLade(lade, doelWortelId, [[basisNaam]]);
        doelWortelId = wortelZorg.kaart[basisNaam] || doelWortelId;
      }
      const mapPaden: string[][] = [];
      for (const ing of teVerwerken) {
        const segs = ing.pad.split('/').filter(Boolean);
        const mapSegs = ing.map ? segs : segs.slice(0, -1);
        if (mapSegs.length) mapPaden.push(mapSegs);
      }
      const gezorgd = await zorgMapPadenInLade(lade, doelWortelId, mapPaden);
      const bestaandeItems = await eigenItems(lade);
      let uitgepakteBestanden = 0;
      for (const ing of teVerwerken) {
        if (ing.map) continue;
        const inhoud = uit.bestandenData.get(ing.pad);
        if (!inhoud) continue;
        const segs = ing.pad.split('/').filter(Boolean);
        const ouderSleutel = segs.slice(0, -1).join('/');
        const mapVoorBestand = ouderSleutel ? (gezorgd.kaart[ouderSleutel] ?? doelWortelId) : doelWortelId;
        const nieuw = await schrijfBestandBufferInLade(lade, auth.user.id, ing.naam, '', Buffer.from(inhoud), mapVoorBestand, bestaandeItems, 'archief');
        bestaandeItems.push(nieuw);
        uitgepakteBestanden += 1;
      }
      void noteerCloudGebeurtenis(lade, { actie: 'owner.cloud.archief.uitgepakt', categorie: 'bestand', doelSoort: 'bestand', doelId: r.id, doelNaam: bestandsnaam, details: { uitgepakteBestanden, aangemaakteMappen: gezorgd.aangemaakt } });
      return json({ mapId: doelWortelId, uitgepakteBestanden, aangemaakteMappen: gezorgd.aangemaakt });
    } finally {
      if (claim) { const rest = (quotaGeclaimd.get(auth.user.id) || 0) - claim; if (rest > 0) quotaGeclaimd.set(auth.user.id, rest); else quotaGeclaimd.delete(auth.user.id); }
    }
  };

  return {
    'POST /api/owner/cloud/vnext/overzicht': route(overzicht),
    'POST /api/owner/cloud/vnext/bestanden': route(bestanden),
    'POST /api/owner/cloud/vnext/map': route(map),
    'POST /api/owner/cloud/vnext/bestand': route(bestand),
    'POST /api/owner/cloud/vnext/upload': route(upload),
    'POST /api/owner/cloud/vnext/download': route(download),
    'POST /api/owner/cloud/vnext/versies': route(versiesRoute),
    'POST /api/owner/cloud/vnext/archief': route(archiefRoute),
    ...cloudGebeurtenissenRoutes(requireSession, opties),
  };
}
