// Paginabouwer — getypeerde client-API-wrappers voor /api/owner/paginabouwer/* met 409-versieconflictbehandeling.
import { api, ApiError } from '../platform/client';
import { hubAuthBody } from '../useCanoniekHubAuth';
import type { BladBoom, SiteThema } from '../../shared/paginabouwer-model';
import type { AiVoorstel } from '../../shared/paginabouwer-ai';
import type { BouwerTaal, TweetaligTekst } from '../../shared/paginabouwer-sjablonen';
import type { PaginabouwerPakket } from '../../shared/paginabouwer-uitvoer';

export type OpnameReden = 'handmatig' | 'publicatie' | 'ai' | 'voor_terugdraai' | 'portaal_koppeling';

export interface PaginabouwerRuimteRij {
  id: string;
  userId: string;
  ruimte: 'prive' | 'technisch';
  slug: string;
  titel: string;
  beschrijving: string;
  soort: 'los' | 'portaal';
  portaalWerkruimteId: string | null;
  eigenDomein: string | null;
  thema: SiteThema;
  seo: Record<string, string>;
  gepubliceerd: boolean;
  gepubliceerdOp: number | null;
  versie: number;
  aangemaaktOp: number;
  bijgewerktOp: number;
  bladenAantal?: number;
}

export interface PaginabouwerBladRij {
  id: string;
  ruimteId: string;
  padSlug: string;
  titel: string;
  isStartpagina: boolean;
  volgorde: number;
  boom: BladBoom;
  gepubliceerdeBoom: BladBoom | null;
  seo: Record<string, string>;
  versie: number;
  aangemaaktOp: number;
  bijgewerktOp: number;
}

export interface PaginabouwerOpnameRij {
  id: string;
  ruimteId: string;
  reden: OpnameReden;
  label: string;
  aangemaaktOp: number;
}

export interface PaginabouwerCollectieVeld {
  sleutel: string;
  label: string;
  soort: string;
  verplicht?: boolean;
  opties?: string[];
}

export interface PaginabouwerCollectieRij {
  id: string;
  ruimteId: string;
  slug: string;
  naam: string;
  soort: 'collectie' | 'inzendingen';
  velden: PaginabouwerCollectieVeld[];
  aangemaaktOp: number;
  bijgewerktOp: number;
}

export interface PaginabouwerGegevenRij {
  id: string;
  collectieId: string;
  ruimteId: string;
  waarden: Record<string, unknown>;
  gepubliceerd: boolean;
  volgorde: number;
  bron: 'beheer' | 'formulier' | 'import';
  aangemaaktOp: number;
  bijgewerktOp: number;
}

export interface GeladenRuimte {
  ruimte: PaginabouwerRuimteRij;
  bladen: PaginabouwerBladRij[];
  opnamen: PaginabouwerOpnameRij[];
  collecties: PaginabouwerCollectieRij[];
  gegevens: PaginabouwerGegevenRij[];
}

export interface SjabloonOverzicht {
  id: string;
  naam: TweetaligTekst;
  beschrijving: TweetaligTekst;
  categorie: string;
  bladenAantal: number;
}

export interface SectieOverzicht {
  id: string;
  categorie: string;
  titel: TweetaligTekst;
  beschrijving: TweetaligTekst;
}

export interface OverzichtAntwoord {
  ruimte: 'prive' | 'technisch';
  ruimtes: PaginabouwerRuimteRij[];
  sjablonen: SjabloonOverzicht[];
  secties: SectieOverzicht[];
}

export interface AiPreviewAntwoord {
  bron: 'ai' | 'offline_synthese';
  voorstel: AiVoorstel;
  voorbeeldBoom: BladBoom;
  voorbeeldThema: SiteThema;
  toegepast: number;
}

export interface UitvoerAntwoord {
  pakket: PaginabouwerPakket;
  statisch: Record<string, string>;
}

/** Optimistisch vergrendelingsconflict (HTTP 409 VERSIE_CONFLICT). */
export class PaginabouwerVersieConflict extends Error {
  readonly actueleVersie: number;
  readonly actueleBoom?: BladBoom;
  readonly actueleTitel?: string;

  constructor(actueleVersie: number, actueleBoom?: BladBoom, actueleTitel?: string) {
    super('VERSIE_CONFLICT');
    this.name = 'PaginabouwerVersieConflict';
    this.actueleVersie = actueleVersie;
    this.actueleBoom = actueleBoom;
    this.actueleTitel = actueleTitel;
  }
}

async function postHub<T>(url: string, lichaam: Record<string, unknown> = {}): Promise<T> {
  try {
    const res = await api.post(url, hubAuthBody(lichaam));
    return res.data as T;
  } catch (err) {
    if (err instanceof ApiError && err.status === 409) {
      const data = (err.response?.data ?? {}) as Record<string, unknown>;
      if (data.error === 'VERSIE_CONFLICT') {
        throw new PaginabouwerVersieConflict(
          Number(data.actueleVersie || 1),
          data.actueleBoom as BladBoom | undefined,
          typeof data.actueleTitel === 'string' ? data.actueleTitel : undefined,
        );
      }
    }
    throw err;
  }
}

export function foutCodeUitFout(err: unknown): string {
  if (err instanceof PaginabouwerVersieConflict) return 'VERSIE_CONFLICT';
  if (err instanceof ApiError) {
    const data = err.response?.data as { error?: unknown } | undefined;
    return typeof data?.error === 'string' ? data.error : err.message;
  }
  return String((err as Error)?.message || 'ONBEKEND');
}

export function vertaalBouwerFout(code: string, taal: BouwerTaal): string {
  const uk = taal === 'uk';
  switch (code) {
    case 'VERSIE_CONFLICT':
      return uk
        ? 'На сервері є новіша версія сторінки. Оберіть: завантажити її або перезаписати своїми змінами.'
        : 'Er staat een nieuwere versie van deze pagina op de server. Kies om te herladen of te overschrijven.';
    case 'SLUG_BESTAAT_AL':
      return uk
        ? 'Така публічна адреса (slug) уже зайнята. Оберіть іншу.'
        : 'Deze publieke slug is al in gebruik. Kies een andere.';
    case 'SLUG_ONGELDIG':
      return uk
        ? 'Неприпустима адреса (дозволені лише латинські малі літери, цифри й дефіс).'
        : 'Ongeldige slug (alleen kleine letters, cijfers en streepjes zijn toegestaan).';
    case 'PAD_SLUG_BESTAAT_AL':
      return uk ? 'Сторінка з такою адресою вже існує.' : 'Er bestaat al een pagina met dit pad.';
    case 'LAATSTE_BLAD_VERBODEN':
      return uk ? 'Не можна видалити єдину сторінку сайту.' : 'De enige pagina van de site kan niet worden verwijderd.';
    case 'DOMEIN_NIET_ACTIEF':
      return uk
        ? 'Власний домен не підтверджено або він не активний у поточному просторі.'
        : 'Het eigen domein is niet actief of TXT is niet bevestigd in deze ruimte.';
    case 'PAGINABOUWER_UITGESCHAKELD':
      return uk ? 'Конструктор Paginabouwer вимкнено прапорцем.' : 'Paginabouwer is uitgeschakeld via de functievlag.';
    case 'PAKKET_ONGELDIG':
      return uk ? 'Файл пакета BYOS пошкоджено або має невірний формат.' : 'Het BYOS-pakket is ongeldig of beschadigd.';
    case 'FORBIDDEN':
    case 'INSUFFICIENT_PERMISSION':
      return uk ? 'У вас лише доступ для перегляду без права редагування.' : 'U hebt alleen kijkrechten en kunt niet bewerken.';
    default:
      return uk ? `Не вдалося виконати дію (${code}).` : `De actie is mislukt (${code}).`;
  }
}

export async function haalOverzicht(): Promise<OverzichtAntwoord> {
  return postHub<OverzichtAntwoord>('/api/owner/paginabouwer/overzicht');
}

export async function maakNieuweRuimte(invoer: {
  titel?: string;
  beschrijving?: string;
  slug?: string;
  soort?: 'los' | 'portaal';
  sjabloonId?: string;
  pakket?: unknown;
  portaalWerkruimteId?: string;
  werkbladLayouts?: unknown;
  hergebruikBestaand?: boolean;
  taal?: BouwerTaal;
}): Promise<GeladenRuimte & { bestondAl?: boolean }> {
  return postHub('/api/owner/paginabouwer/nieuw', invoer);
}

export async function laadRuimte(ruimteId: string): Promise<GeladenRuimte> {
  return postHub('/api/owner/paginabouwer/laden', { ruimteId });
}

export async function slaOp(invoer: {
  ruimteId: string;
  bladId?: string;
  verwachteVersie?: number;
  ruimteVersie?: number;
  boom?: BladBoom;
  bladTitel?: string;
  bladSeo?: Record<string, string>;
  titel?: string;
  beschrijving?: string;
  thema?: SiteThema;
  seo?: Record<string, string>;
  slug?: string;
}): Promise<{ ruimte: PaginabouwerRuimteRij; blad: PaginabouwerBladRij | null }> {
  return postHub('/api/owner/paginabouwer/opslaan', invoer);
}

export async function bewerkBlad(invoer: {
  ruimteId: string;
  actie: 'toevoegen' | 'herbenoemen' | 'volgorde' | 'verwijderen';
  bladId?: string;
  titel?: string;
  padSlug?: string;
  isStartpagina?: boolean;
  volgordeIds?: string[];
  seo?: Record<string, string>;
  boom?: BladBoom;
}): Promise<{ bladen: PaginabouwerBladRij[]; blad?: PaginabouwerBladRij }> {
  return postHub('/api/owner/paginabouwer/blad/opslaan', invoer);
}

export async function haalOpnamen(ruimteId: string): Promise<{ opnamen: PaginabouwerOpnameRij[] }> {
  return postHub('/api/owner/paginabouwer/opnamen/lijst', { ruimteId });
}

export async function maakOpname(invoer: {
  ruimteId: string;
  reden?: OpnameReden;
  label?: string;
}): Promise<{ opname: PaginabouwerOpnameRij }> {
  return postHub('/api/owner/paginabouwer/opnamen/maken', invoer);
}

export async function draaiTerug(ruimteId: string, opnameId: string): Promise<GeladenRuimte> {
  return postHub('/api/owner/paginabouwer/terugdraaien', { ruimteId, opnameId });
}

export async function publiceer(invoer: {
  ruimteId: string;
  gepubliceerd: boolean;
  eigenDomein?: string | null;
}): Promise<{ ruimte: PaginabouwerRuimteRij; publiekeUrl: string }> {
  return postHub('/api/owner/paginabouwer/publiceren', invoer);
}

export async function verwijderRuimte(ruimteId: string): Promise<{ id: string; slug: string; titel: string }> {
  return postHub('/api/owner/paginabouwer/verwijderen', { ruimteId });
}

export async function bewerkCollectie(invoer: {
  ruimteId: string;
  actie: 'toevoegen' | 'bijwerken' | 'verwijderen';
  collectieId?: string;
  slug?: string;
  naam?: string;
  soort?: 'collectie' | 'inzendingen';
  velden?: PaginabouwerCollectieVeld[];
}): Promise<{ collecties: PaginabouwerCollectieRij[]; collectie?: PaginabouwerCollectieRij }> {
  return postHub('/api/owner/paginabouwer/cms/collectie', invoer);
}

export async function haalCmsRijen(invoer: {
  ruimteId: string;
  collectieId?: string;
  collectieSlug?: string;
}): Promise<{ rijen: PaginabouwerGegevenRij[] }> {
  return postHub('/api/owner/paginabouwer/cms/lijst', invoer);
}

export async function bewerkCmsRij(invoer: {
  ruimteId: string;
  collectieId: string;
  actie: 'toevoegen' | 'bijwerken' | 'verwijderen' | 'volgorde' | 'lijst';
  rijId?: string;
  waarden?: Record<string, unknown>;
  gepubliceerd?: boolean;
  volgorde?: number;
  volgordeIds?: string[];
}): Promise<{ rijen: PaginabouwerGegevenRij[]; rij?: PaginabouwerGegevenRij }> {
  return postHub('/api/owner/paginabouwer/cms/rij', invoer);
}

export async function genereerAiVoorstel(invoer: {
  ruimteId: string;
  bladId: string;
  opdracht: string;
  geselecteerdId?: string | null;
  taal: BouwerTaal;
  aanbieder?: string;
}): Promise<AiPreviewAntwoord> {
  return postHub('/api/owner/paginabouwer/ai', invoer);
}

export async function haalUitvoerVoorbeeld(
  ruimteId: string,
  taal: BouwerTaal,
  actie: 'json' | 'html' = 'json',
): Promise<UitvoerAntwoord> {
  return postHub('/api/owner/paginabouwer/uitvoer/voorbeeld', { ruimteId, taal, actie });
}

export async function importeerPakketNaarRuimte(
  pakket: unknown,
  ruimteId?: string,
): Promise<GeladenRuimte> {
  return postHub('/api/owner/paginabouwer/uitvoer/importeren', {
    pakket,
    ...(ruimteId ? { ruimteId } : {}),
  });
}
