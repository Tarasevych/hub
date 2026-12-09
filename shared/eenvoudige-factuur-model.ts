/**
 * FACTUUR-001: Чиста модель простих рахунків CRM (браузер ↔ сервер).
 * Повторно використовує `maakBegroting` і `leesHonderdsten` із `shared/klantrelatie-begroting.ts`
 * без дублювання обчислення сум, знижок та ПДВ.
 *
 * Zuiver model voor eenvoudige CRM-facturen (browser ↔ server).
 * Hergebruikt `maakBegroting` en `leesHonderdsten` uit `shared/klantrelatie-begroting.ts`
 * zonder dubbele berekeningen voor bedragen, kortingen en btw.
 */
import { leesHonderdsten, maakBegroting } from './klantrelatie-begroting';

export const EENVOUDIGE_FACTUREN_VLAG = 'eenvoudige-facturen-v1';

export const FACTUUR_STATUSSEN = ['concept', 'verzonden', 'betaald'] as const;
export type FactuurStatus = (typeof FACTUUR_STATUSSEN)[number];

export const FACTUUR_STATUS_LABEL: Readonly<Record<FactuurStatus, { uk: string; nl: string }>> = Object.freeze({
  concept: { uk: 'Чернетка', nl: 'Concept' },
  verzonden: { uk: 'Надіслано', nl: 'Verzonden' },
  betaald: { uk: 'Оплачено', nl: 'Betaald' },
});

export interface FactuurRegelInvoer {
  omschrijving: string;
  aantal: number;
  stukprijsCent: number;
  kortingHonderdsten?: number;
  btwHonderdsten?: number;
}

export interface FactuurRegelBerekend {
  omschrijving: string;
  aantal: number;
  stukprijsCent: number;
  kortingHonderdsten: number;
  btwHonderdsten: number;
  brutoCent: number;
  kortingCent: number;
  nettoCent: number;
  btwCent: number;
  totaalCent: number;
}

export interface FactuurKetenRoutes {
  crm: string;
  mail: string | null;
  meldingen: string;
}

export interface EenvoudigeFactuur {
  id: string;
  userId: string;
  ruimte: 'prive' | 'technisch';
  klantId: string;
  factuurnummer: string;
  titel: string;
  regels: FactuurRegelBerekend[];
  subtotaalCent: number;
  btwCent: number;
  totaalCent: number;
  valuta: string;
  status: FactuurStatus;
  mailBerichtId: string;
  mailAccountId: string;
  aiVerwerkingId: string;
  notitie: string;
  verzondenOp: string | null;
  betaaldOp: string | null;
  aangemaaktOp: string;
  bijgewerktOp: string;
  routes: FactuurKetenRoutes;
}

export type AiVerwerkingSoort = 'vertaling' | 'samenvatting' | 'sortering' | 'concept';
export type AiVerwerkingStatus = 'actief' | 'gecorrigeerd' | 'teruggedraaid';

export interface MailAiVerwerkingRecord {
  id: string;
  userId: string;
  ruimte: 'prive' | 'technisch';
  accountId: string;
  berichtId: string;
  soort: AiVerwerkingSoort;
  actorNaam: string;
  motorId: string;
  doelTaal: string;
  watGewijzigd: string;
  origineelTekst: string;
  resultaatTekst: string;
  gecorrigeerdTekst: string;
  status: AiVerwerkingStatus;
  aangemaaktOp: string;
  bijgewerktOp: string;
}

export { leesHonderdsten };

export function berekenFactuurRegel(invoer: FactuurRegelInvoer): FactuurRegelBerekend | null {
  const omschrijving = String(invoer.omschrijving ?? '').trim().slice(0, 200);
  if (!omschrijving) return null;
  const aantal = Number(invoer.aantal);
  const stukprijsCent = Number(invoer.stukprijsCent);
  const kortingHonderdsten = Number(invoer.kortingHonderdsten ?? 0);
  const btwHonderdsten = Number(invoer.btwHonderdsten ?? 0);
  const begroting = maakBegroting(aantal, stukprijsCent, kortingHonderdsten, btwHonderdsten);
  if (!begroting) return null;
  return {
    omschrijving,
    aantal,
    stukprijsCent,
    kortingHonderdsten,
    btwHonderdsten,
    brutoCent: begroting.bruto,
    kortingCent: begroting.kortingbedrag,
    nettoCent: begroting.netto,
    btwCent: begroting.belastingbedrag,
    totaalCent: begroting.totaal,
  };
}

export function berekenFactuurTotalen(regelsInvoer: readonly FactuurRegelInvoer[]): {
  regels: FactuurRegelBerekend[];
  subtotaalCent: number;
  btwCent: number;
  totaalCent: number;
} | null {
  if (!Array.isArray(regelsInvoer) || regelsInvoer.length === 0 || regelsInvoer.length > 50) return null;
  const regels: FactuurRegelBerekend[] = [];
  let subtotaalCent = 0;
  let btwCent = 0;
  let totaalCent = 0;
  for (const r of regelsInvoer) {
    const berekend = berekenFactuurRegel(r);
    if (!berekend) return null;
    regels.push(berekend);
    subtotaalCent += berekend.nettoCent;
    btwCent += berekend.btwCent;
    totaalCent += berekend.totaalCent;
  }
  if (!Number.isSafeInteger(totaalCent)) return null;
  return { regels, subtotaalCent, btwCent, totaalCent };
}

export function bouwFactuurRoutes(invoer: {
  klantId: string;
  factuurId: string;
  mailBerichtId?: string | null;
  ruimte?: 'prive' | 'technisch';
}): FactuurKetenRoutes {
  const klantId = String(invoer.klantId || '').trim();
  const factuurId = String(invoer.factuurId || '').trim();
  const mailBerichtId = String(invoer.mailBerichtId || '').trim();
  const crmParams = new URLSearchParams();
  if (klantId) crmParams.set('klant', klantId);
  if (factuurId) crmParams.set('factuur', factuurId);
  const crm = `/klanten?${crmParams.toString()}`;

  const mail = mailBerichtId
    ? `/mail?${new URLSearchParams({
        ...(invoer.ruimte ? { ruimte: invoer.ruimte } : {}),
        bericht: mailBerichtId,
        ...(factuurId ? { factuur: factuurId } : {}),
      }).toString()}`
    : null;

  const meldingParams = new URLSearchParams({ bron: 'factuur' });
  if (factuurId) meldingParams.set('factuur', factuurId);
  const meldingen = `/melding?${meldingParams.toString()}`;
  return { crm, mail, meldingen };
}

export function formaatBedragCent(cent: number, valuta = 'EUR', taal: 'uk' | 'nl' = 'uk'): string {
  const code = /^[A-Z]{3}$/.test(valuta) ? valuta : 'EUR';
  return new Intl.NumberFormat(taal === 'nl' ? 'nl-BE' : 'uk-UA', {
    style: 'currency',
    currency: code,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format((Number.isFinite(cent) ? cent : 0) / 100);
}

export function stelFactuurMailInhoudOp(
  factuur: Pick<EenvoudigeFactuur, 'factuurnummer' | 'titel' | 'regels' | 'subtotaalCent' | 'btwCent' | 'totaalCent' | 'valuta' | 'notitie'>,
  klant: { naam: string; mail: string },
  taal: 'uk' | 'nl' = 'uk',
): { onderwerp: string; tekst: string } {
  const fmt = (c: number) => formaatBedragCent(c, factuur.valuta, taal);
  if (taal === 'nl') {
    const regelsTekst = factuur.regels
      .map((r) => `• ${r.omschrijving}: ${r.aantal} × ${fmt(r.stukprijsCent)} = ${fmt(r.totaalCent)}`)
      .join('\n');
    return {
      onderwerp: `Factuur ${factuur.factuurnummer} · ${factuur.titel}`.slice(0, 220),
      tekst: [
        `Beste ${klant.naam || 'klant'},`,
        '',
        `Hierbij ontvangt u factuur ${factuur.factuurnummer} (${factuur.titel}).`,
        '',
        regelsTekst,
        '',
        `Subtotaal (netto): ${fmt(factuur.subtotaalCent)}`,
        `Btw: ${fmt(factuur.btwCent)}`,
        `Totaal te betalen: ${fmt(factuur.totaalCent)}`,
        ...(factuur.notitie ? ['', factuur.notitie] : []),
      ].join('\n'),
    };
  }
  const regelsTekst = factuur.regels
    .map((r) => `• ${r.omschrijving}: ${r.aantal} × ${fmt(r.stukprijsCent)} = ${fmt(r.totaalCent)}`)
    .join('\n');
  return {
    onderwerp: `Рахунок ${factuur.factuurnummer} · ${factuur.titel}`.slice(0, 220),
    tekst: [
      `Вітаємо, ${klant.naam || 'шановний клієнте'}!`,
      '',
      `Надсилаємо вам рахунок ${factuur.factuurnummer} (${factuur.titel}).`,
      '',
      regelsTekst,
      '',
      `Разом без ПДВ: ${fmt(factuur.subtotaalCent)}`,
      `ПДВ: ${fmt(factuur.btwCent)}`,
      `До сплати: ${fmt(factuur.totaalCent)}`,
      ...(factuur.notitie ? ['', factuur.notitie] : []),
    ].join('\n'),
  };
}
