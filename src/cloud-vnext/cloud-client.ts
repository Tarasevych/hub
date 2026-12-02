// Клієнтський шар маршрутів /api/owner/cloud/vnext/* (файли, архіви, поширення, розпізнавання, справи, вхідні, редагування, ШІ, автоматизації, пошук, служби й події)
// та публічних маршрутів /api/cloud/gedeeld/*.
// De browserkant van /api/owner/cloud/vnext/* en /api/cloud/gedeeld/* met stromende shaVanBron-berekening.
import { api, ApiError } from '../platform/client';
import { ecosystemTabContext } from '../tab-context';
import { sessieDienst } from '../canoniek-navigatie';
import type {
  CloudArchiefIngang, CloudBestand, CloudDeelBereik, CloudDeelDagStat, CloudDeelDeelSoort,
  CloudDeelDoelSoort, CloudDeelGebeurtenis, CloudDeelKoppeling, CloudDeelModus, CloudDeelOntvanger,
  CloudDeelRechten, CloudGedeeldMetMij, CloudMap, CloudSoort, CloudSortering, CloudVersie, CloudWebdavKoppeling,
} from '../../shared/cloud-vnext-model';
import type { CloudTaak, CloudTaakPunt, CloudTaakSoort } from '../../shared/cloud-overdracht-model';
import { registreerVervoer, shaVanBron as overdrachtShaVanBron, type Vervoer } from './overdracht-beheer';

const body = (extra: Record<string, unknown> = {}) => ({ service: sessieDienst(), tabContext: ecosystemTabContext(), sourceOrigin: location.origin, ...extra });
export class CloudFout extends Error { constructor(public code: string, public status: number, public data: unknown) { super(code); this.name = 'CloudFout'; } }

async function roep<T>(pad: string, data: Record<string, unknown> = {}): Promise<T> {
  try { const r = await api.post(pad, body(data)); return r.data as T; }
  catch (e) {
    if (e instanceof ApiError) throw new CloudFout(e.message || `HTTP_${e.status}`, e.status, e.response?.data);
    throw new CloudFout(String((e as Error)?.message || 'FOUT'), 0, null);
  }
}

async function roepPubliek<T>(pad: string, data: Record<string, unknown> = {}): Promise<T> {
  try { const r = await api.post(pad, { ...data, sourceOrigin: location.origin, tabContext: ecosystemTabContext() }); return r.data as T; }
  catch (e) {
    if (e instanceof ApiError) throw new CloudFout(e.message || `HTTP_${e.status}`, e.status, e.response?.data);
    throw new CloudFout(String((e as Error)?.message || 'FOUT'), 0, null);
  }
}

export type OverzichtZaakKort = {
  id: string;
  titel: string;
  status?: string;
  categorieId?: string | null;
  belangrijkheid?: string;
  volgendeTermijnOp?: string | null;
  aantalBestanden?: number;
};

export type Overzicht = {
  stats: { aantal: number; bytes: number; perSoort: Partial<Record<CloudSoort, { aantal: number; bytes: number }>> };
  recent: CloudBestand[];
  favorieten: CloudBestand[];
  prullenbak: number;
  mappen: CloudMap[];
  workspaces: Array<{ id: string; titel: string; aantal: number }>;
  zaken?: OverzichtZaakKort[];
  terBeoordeling?: CloudBestand[];
  dringend?: CloudBestand[];
};

export type Lijst = { bestanden: CloudBestand[]; mappen: CloudMap[]; pad: CloudMap[]; volgende: string | null; totaal: number | null };
export type LijstVraag = {
  id?: string;
  mapId?: string;
  zoek?: string;
  soort?: CloudSoort | '';
  tag?: string;
  favoriet?: boolean;
  prullenbak?: boolean;
  gearchiveerd?: boolean;
  workspaceId?: string;
  categorieId?: string;
  zaakId?: string;
  belangrijkheid?: string;
  bron?: string;
  sorteer?: CloudSortering;
  oplopend?: boolean;
  token?: string;
};
export type UploadBegin = { id: string; stukMax: number };

export type DelenDoelSamenvatting = { actief: number; totaal: number; weergaven: number; downloads: number };
export type DelenOverzichtUit = {
  koppelingen: CloudDeelKoppeling[];
  perDoel: Record<string, DelenDoelSamenvatting>;
  samenvatting: { totaal: number; actief: number; weergaven: number; downloads: number; uniekeBezoekers: number };
  gedeeldMetMij: CloudGedeeldMetMij[];
};

export type GevoeligWaarschuwingUit = {
  gevoelig: boolean;
  codes?: string[];
  redenen?: Array<{ code: string; tekst: { uk: string; nl: string } }>;
  aanbevolenProfiel?: { rechten: CloudDeelRechten; verlooptDagen: number; wachtwoordVereist: boolean };
};

export type DelenVoorbereidenBestandUit = {
  bestand: CloudBestand;
  gevoeligWaarschuwing?: GevoeligWaarschuwingUit;
  deelOpties: {
    totaalBytes: number;
    kanBytes: boolean;
    tekstRegelsTotaal: number | null;
    voorbeeldRegels: string[];
    pdfPaginasTotaal: number | null;
    archiefOndersteund: boolean;
    archiefIngangen: CloudArchiefIngang[];
  };
};
export type DelenVoorbereidenMapUit = { map: CloudMap; submappen: CloudMap[]; bestanden: CloudBestand[]; gevoeligWaarschuwing?: GevoeligWaarschuwingUit };

export type DelenNieuwIn = {
  doelSoort: CloudDeelDoelSoort | 'zaak';
  doelId?: string;
  bereik?: CloudDeelBereik;
  naam?: string;
  notitie?: string;
  modus?: CloudDeelModus;
  rechten?: CloudDeelRechten;
  ontvangers?: string[];
  wachtwoord?: string;
  actiefVanaf?: string | null;
  verlooptOp?: string | null;
  maxWeergaven?: number | null;
  maxDownloads?: number | null;
  bevestigGevoelig?: boolean;
};

export type DelenBijwerkenIn = {
  id: string;
  naam?: string;
  notitie?: string;
  bereik?: CloudDeelBereik;
  modus?: CloudDeelModus;
  rechten?: CloudDeelRechten;
  ontvangers?: string[];
  wachtwoord?: string;
  wachtwoordWissen?: boolean;
  actiefVanaf?: string | null;
  verlooptOp?: string | null;
  maxWeergaven?: number | null;
  maxDownloads?: number | null;
  gepauzeerd?: boolean;
};

export type GedeeldInfoUit = {
  koppeling: {
    naam: string;
    notitie: string;
    doelSoort: CloudDeelDoelSoort;
    doelNaam: string;
    rechten: CloudDeelRechten;
    modus: CloudDeelModus;
    eigenaarNaam: string;
    verlooptOp: string | null;
    weergavenAantal: number;
    maxWeergaven: number | null;
    downloadsAantal: number;
    maxDownloads: number | null;
  };
  bestand: { id: string; naam: string; soort: CloudSoort; mime: string; bytes: number; kind: 'file' | 'note' | 'link'; url?: string } | null;
  deelInfo: {
    deelSoort?: CloudDeelDeelSoort;
    vanRegel?: number;
    totRegel?: number;
    vanPagina?: number;
    totPagina?: number;
    vanByte?: number;
    totByte?: number;
  } | null;
  mappen: Array<{ id: string; naam: string; ouderId: string | null }>;
  bestanden: Array<{ id: string; naam: string; soort: CloudSoort; mime: string; bytes: number; mapId: string | null; pad: string }>;
  archiefIngangen: CloudArchiefIngang[];
};

export type GedeeldInhoudUit = {
  naam: string;
  origineleNaam?: string;
  soort: CloudSoort;
  mime: string;
  bytes: number;
  sha256: string;
  data: string;
  url?: string;
  tekst?: string;
  deelMeta?: Record<string, unknown>;
};

export const cloudClient = {
  // ---- власне сховище (vNext)
  overzicht: () => roep<Overzicht>('/api/owner/cloud/vnext/overzicht'),
  bestanden: (v: LijstVraag = {}) => roep<Lijst>('/api/owner/cloud/vnext/bestanden', v as Record<string, unknown>),
  mapNieuw: (naam: string, ouderId: string | null) => roep<{ map: CloudMap }>('/api/owner/cloud/vnext/map', { actie: 'nieuw', naam, ouderId }).then((d) => d.map),
  mapPadenZorg: (ouderId: string | null, paden: string[][]) => roep<{ kaart: Record<string, string>; aangemaakt: number }>('/api/owner/cloud/vnext/map', { actie: 'paden_zorg', ouderId, paden }),
  mapHernoem: (id: string, naam: string) => roep<{ map: CloudMap }>('/api/owner/cloud/vnext/map', { actie: 'hernoem', id, naam }).then((d) => d.map),
  mapVerplaats: (id: string, ouderId: string | null) => roep<{ map: CloudMap }>('/api/owner/cloud/vnext/map', { actie: 'verplaats', id, ouderId }).then((d) => d.map),
  mapVerwijder: (id: string) => roep<{ aantal: number }>('/api/owner/cloud/vnext/map', { actie: 'verwijder', id }),
  bestandNieuwLeeg: (naam: string, mime: string, mapId: string | null) => roep<{ bestand: CloudBestand }>('/api/owner/cloud/vnext/bestand', { actie: 'nieuw_leeg', naam, mime, mapId }).then((d) => d.bestand),
  bestandHernoem: (id: string, naam: string) => roep<{ bestand: CloudBestand }>('/api/owner/cloud/vnext/bestand', { actie: 'hernoem', id, naam }).then((d) => d.bestand),
  bestandVerplaats: (ids: string[], mapId: string | null) => roep<{ aantal: number }>('/api/owner/cloud/vnext/bestand', { actie: 'verplaats', ids, mapId }),
  bestandTags: (id: string, tags: string[]) => roep<{ bestand: CloudBestand }>('/api/owner/cloud/vnext/bestand', { actie: 'tags', id, tags }).then((d) => d.bestand),
  bestandFavoriet: (ids: string[], favoriet: boolean) => roep<{ aantal: number }>('/api/owner/cloud/vnext/bestand', { actie: 'favoriet', ids, favoriet }),
  bestandArchiveer: (id: string, gearchiveerd = true) => roep<{ ok: boolean; bestand?: CloudBestand }>('/api/owner/cloud/vnext/bestand', { actie: 'archiveer', id, gearchiveerd }),
  naarPrullenbak: (ids: string[]) => roep<{ aantal: number }>('/api/owner/cloud/vnext/bestand', { actie: 'verwijder', ids }),
  herstel: (ids: string[]) => roep<{ aantal: number }>('/api/owner/cloud/vnext/bestand', { actie: 'herstel', ids }),
  definitiefWeg: (ids: string[]) => roep<{ aantal: number }>('/api/owner/cloud/vnext/bestand', { actie: 'definitief', ids }),
  uploadBegin: (naam: string, mime: string, bytes: number, mapId: string | null, vervangId?: string | null) =>
    roep<UploadBegin>('/api/owner/cloud/vnext/upload', { actie: 'begin', naam, mime, bytes, mapId, ...(vervangId ? { vervangId } : {}) }),
  uploadStuk: (id: string, offset: number, data: string) => roep<{ ontvangen: number }>('/api/owner/cloud/vnext/upload', { actie: 'stuk', id, offset, data }),
  uploadStatus: (id: string) => roep<{ id: string; naam: string; bytes: number; stukMax: number; ontvangen: number; ontbreekt: number[] }>('/api/owner/cloud/vnext/upload', { actie: 'status', id }),
  uploadZoek: (naam: string, bytes: number, mapId: string | null) => roep<{ sessie: { id: string; ontvangen: number } | null }>('/api/owner/cloud/vnext/upload', { actie: 'zoek', naam, bytes, mapId }),
  uploadKlaar: (id: string, sha256: string, vervangId?: string | null) =>
    roep<{ bestand: CloudBestand }>('/api/owner/cloud/vnext/upload', { actie: 'klaar', id, sha256, ...(vervangId ? { vervangId } : {}) }).then((d) => d.bestand),
  uploadAfbreken: (id: string) => roep<{ ok: boolean }>('/api/owner/cloud/vnext/upload', { actie: 'afbreken', id }),
  download: (id: string, versie?: string) => roep<{ naam: string; mime: string; bytes: number; sha256: string; data: string }>('/api/owner/cloud/vnext/download', { id, versie }),
  downloadDeel: (v: { id: string; versie?: string; offset: number; lengte: number }) => roep<{ naam: string; mime: string; bytes: number; sha256: string; offset: number; data: string }>('/api/owner/cloud/vnext/download', v as unknown as Record<string, unknown>),
  taken: (v: TakenVraag) => roep<{ taak?: CloudTaak; taken?: CloudTaak[]; ok?: boolean }>('/api/owner/cloud/vnext/taken', v as unknown as Record<string, unknown>),
  versies: (id: string) => roep<{ versies: CloudVersie[] }>('/api/owner/cloud/vnext/versies', { id }).then((d) => d.versies),
  versieHerstel: (id: string, versie: string) => roep<{ bestand: CloudBestand }>('/api/owner/cloud/vnext/versies', { id, actie: 'herstel', versie }).then((d) => d.bestand),
  // ---- архіви (.zip / .tar / .tar.gz)
  archiefInhoud: (id: string) => roep<{ ondersteund: boolean; reden?: string; ingangen: CloudArchiefIngang[]; totaalBytes: number }>('/api/owner/cloud/vnext/archief', { actie: 'inhoud', id }),
  archiefBestand: (id: string, pad: string) => roep<{ naam: string; pad: string; mime: string; soort: CloudSoort; bytes: number; sha256: string; data: string }>('/api/owner/cloud/vnext/archief', { actie: 'bestand', id, pad }),
  archiefUitpakken: (id: string, opties: { doelMapId?: string | null; paden?: string[]; inEigenMap?: boolean } = {}) => roep<{ mapId: string | null; uitgepakteBestanden: number; aangemaakteMappen: number }>('/api/owner/cloud/vnext/archief', { actie: 'uitpakken', id, ...opties }),
  // ---- спільні посилання й статистика
  delenOverzicht: (doelId?: string) => roep<DelenOverzichtUit>('/api/owner/cloud/vnext/delen/overzicht', doelId ? { doelId } : {}),
  delenVoorbereidenBestand: (doelId: string) => roep<DelenVoorbereidenBestandUit>('/api/owner/cloud/vnext/delen/voorbereiden', { doelSoort: 'bestand', doelId }),
  delenVoorbereidenMap: (doelId: string) => roep<DelenVoorbereidenMapUit>('/api/owner/cloud/vnext/delen/voorbereiden', { doelSoort: 'map', doelId }),
  delenVoorbereidenZaak: (doelId: string) => roep<Record<string, any>>('/api/owner/cloud/vnext/delen/voorbereiden', { doelSoort: 'zaak', doelId }),
  delenZoekAccounts: (emails: string[]) => roep<{ accounts: CloudDeelOntvanger[] }>('/api/owner/cloud/vnext/delen/voorbereiden', { zoekAccounts: emails }).then((d) => d.accounts),
  delenNieuw: (v: DelenNieuwIn) => roep<{ koppeling: CloudDeelKoppeling }>('/api/owner/cloud/vnext/delen/nieuw', v as unknown as Record<string, unknown>).then((d) => d.koppeling),
  delenBijwerken: (v: DelenBijwerkenIn) => roep<{ koppeling: CloudDeelKoppeling }>('/api/owner/cloud/vnext/delen/bijwerken', v as unknown as Record<string, unknown>).then((d) => d.koppeling),
  delenIntrekken: (v: { id?: string; doelId?: string; allesVanDoel?: boolean; verwijder?: boolean }) => roep<{ ok: boolean; ingetrokkenAantal?: number; verwijderd?: boolean; koppeling?: CloudDeelKoppeling }>('/api/owner/cloud/vnext/delen/intrekken', v as Record<string, unknown>),
  delenStatistiek: (id: string) => roep<{ koppeling: CloudDeelKoppeling; perDag: CloudDeelDagStat[]; gebeurtenissen: CloudDeelGebeurtenis[] }>('/api/owner/cloud/vnext/delen/statistiek', { id }),
  // ---- публічні посилання (/gedeeld/<code>)
  gedeeldInfo: (code: string, opties: { wachtwoord?: string; telWeergave?: boolean } = {}) => roepPubliek<GedeeldInfoUit>('/api/cloud/gedeeld/info', { code, ...opties }),
  gedeeldInhoud: (code: string, opties: { wachtwoord?: string; bestandId?: string; archiefPad?: string } = {}) => roepPubliek<GedeeldInhoudUit>('/api/cloud/gedeeld/inhoud', { code, ...opties }),
  gedeeldDownload: (code: string, opties: { wachtwoord?: string; bestandId?: string; archiefPad?: string; allesZip?: boolean } = {}) => roepPubliek<{ naam: string; mime: string; bytes: number; sha256: string; data: string }>('/api/cloud/gedeeld/download', { code, ...opties }),
  // ---- розумний простір (CLOUD-002: розпізнавання, справи, вхідні, редагування, ШІ, автоматизації, фасетний пошук, зовнішні служби, події)
  herkenning: (v: Record<string, unknown>) => roep<Record<string, any>>('/api/owner/cloud/vnext/herkenning', v),
  zaken: (v: Record<string, unknown>) => roep<Record<string, any>>('/api/owner/cloud/vnext/zaken', v),
  inkomend: (v: Record<string, unknown>) => roep<Record<string, any>>('/api/owner/cloud/vnext/inkomend', v),
  bewerken: (v: Record<string, unknown>) => roep<Record<string, any>>('/api/owner/cloud/vnext/bewerken', v),
  ai: (v: Record<string, unknown>) => roep<Record<string, any>>('/api/owner/cloud/vnext/ai', v),
  automatiseringenSlim: (v: Record<string, unknown>) => roep<Record<string, any>>('/api/owner/cloud/vnext/automatiseringen-slim', v),
  zoekenSlim: (v: Record<string, unknown>) => roep<Record<string, any>>('/api/owner/cloud/vnext/zoeken', v),
  diensten: (v: Record<string, unknown>) => roep<Record<string, any>>('/api/owner/cloud/vnext/diensten', v),
  gebeurtenissen: (v: Record<string, unknown>) => roep<Record<string, any>>('/api/owner/cloud/vnext/gebeurtenissen', v),
  // ---- інтеграції
  integraties: () => roep<IntegratiesUit>('/api/owner/cloud/vnext/integraties'),
  webdav: (v: Record<string, unknown>) => roep<Record<string, any>>('/api/owner/cloud/vnext/webdav', v),
  // ---- сумісні маршрути
  bootstrap: () => roep<Record<string, unknown>>('/api/owner/cloud/bootstrap'),
  capture: (v: Record<string, unknown>) => roep<Record<string, unknown>>('/api/owner/cloud/capture', v),
  itemOpen: (id: string) => roep<Record<string, unknown>>(`/api/owner/cloud/items/${encodeURIComponent(id)}/open`),
  driveBrowse: (v: Record<string, unknown>) => roep<Record<string, unknown>>('/api/owner/cloud/google-suite/drive/browse', v),
  driveFile: (v: Record<string, unknown>) => roep<Record<string, unknown>>('/api/owner/cloud/google-suite/drive/file', v),
  driveUpdate: (v: Record<string, unknown>) => roep<Record<string, unknown>>('/api/owner/cloud/google-suite/drive/update', v),
  driveUpload: (v: Record<string, unknown>) => roep<Record<string, unknown>>('/api/owner/cloud/google-suite/drive/upload', v),
  googleStatus: () => roep<Record<string, unknown>>('/api/owner/cloud/providers/status/verify'),
  googleStart: (accountRole: 'primary' | 'additional' = 'primary') => roep<{ ok?: boolean; authUrl?: string }>('/api/owner/cloud/providers/google/connect/start', { accountRole, returnTo: location.href, locale: document.documentElement.lang === 'nl' ? 'nl' : 'uk' }),
};

export type IntegratiesUit = {
  google: { gekoppeld: boolean; accounts: Array<{ id: string; email: string; actief: boolean; status: string; principalId?: string; sync?: { laatstGeluktOp: number; laatstPogingOp: number; foutCode: string; herstelNodig: boolean } }>; fout?: string };
  photos: { gekoppeld: boolean };
  m4: { stagingAan: boolean; aanbieders: Array<{ id: string; sleutelsAanwezig: boolean; accounts: Array<{ id: string; label: string; status: string }> }> };
  webdav?: { koppelingen: CloudWebdavKoppeling[] };
  zoekIndex: { cloud: boolean; drive: boolean };
};

export type TakenVraag =
  | { actie: 'nieuw'; soort: CloudTaakSoort; bron: CloudTaakPunt; doel: CloudTaakPunt }
  | { actie: 'lijst' } | { actie: 'annuleer'; id: string } | { actie: 'opnieuw'; id: string } | { actie: 'opruimen' };

const vervoer: Vervoer = {
  begin: (naam, mime, bytes, mapId) => cloudClient.uploadBegin(naam, mime, bytes, mapId),
  stuk: (id, offset, data) => cloudClient.uploadStuk(id, offset, data),
  status: (id) => cloudClient.uploadStatus(id),
  zoek: (naam, bytes, mapId) => cloudClient.uploadZoek(naam, bytes, mapId),
  klaar: (id, sha256) => cloudClient.uploadKlaar(id, sha256),
  afbreken: (id) => cloudClient.uploadAfbreken(id),
  downloadDeel: (v) => cloudClient.downloadDeel(v),
};
registreerVervoer(vervoer);

/** Потоковий поблоковий обрахунок SHA-256 через slice() без завантаження великого файла цілком в ОЗП (CLD-UI-022, L1-078). */
export async function shaVanBron(blob: Blob): Promise<string> {
  return overdrachtShaVanBron({
    naam: 'bestand',
    mime: blob.type || 'application/octet-stream',
    bytes: blob.size,
    lees: (offset, lengte) => blob.slice(offset, offset + lengte).arrayBuffer(),
  });
}

/** sha256 van een File/Blob in de browser (voor upload-klaar) — gebruikt stromende slice-blokken voor grote bestanden. */
export async function sha256Hex(blob: Blob): Promise<string> {
  if (blob.size > 8 * 1024 * 1024) {
    return shaVanBron(blob);
  }
  const buf = await blob.arrayBuffer();
  const hash = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Base64 van een stuk (ArrayBuffer) zonder de stack te laten overlopen. */
export function naarB64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf); let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
