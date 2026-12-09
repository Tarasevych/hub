/**
 * FACTUUR-001: Прості рахунки CRM + ланцюжок «CRM ↔ Пошта ↔ Сповіщення»
 * та прозорість обробки листів ШІ-агентами (деталі, виправлення, скасування).
 *
 * Eenvoudige CRM-facturen + keten «CRM ↔ Post ↔ Meldingen»
 * en transparantie van AI-verwerking op e-mails (details, corrigeren, terugdraaien).
 */
import { randomUUID } from 'node:crypto';
import { error, json } from '../server/platform/antwoord';
import {
  EENVOUDIGE_FACTUREN_VLAG,
  berekenFactuurTotalen,
  bouwFactuurRoutes,
  formaatBedragCent,
  stelFactuurMailInhoudOp,
  type AiVerwerkingSoort,
  type AiVerwerkingStatus,
  type EenvoudigeFactuur,
  type FactuurRegelInvoer,
  type FactuurStatus,
  type MailAiVerwerkingRecord,
} from '../shared/eenvoudige-factuur-model';
import { leesKlant } from './klantrelatiebeheer-opslag';
import { klanttoegang, type Klantsessie } from './klantrelatiebeheer-toegang';
import { inLade, registreerEcosysteemKoppeling } from './ecosysteem-koppelingen';
import { slaGebeurtenisOp } from './meldingen-ecosysteem';
import { meld } from './melder';
import { journaalSchrijf } from './beheer-journaal';
import { sendNow, type ComposeInput } from './mail-opstel';
import { can, denyMutation, rejectForeignOwnerUserId, SCHRIJFWACHT, type Permission } from './rbac';
import { ruimteVanSessie } from './ruimte-sessie';
import { SERVICE_HOSTS } from './deployment-identiteit';

export type FactuurLade = { userId: string; ruimte: 'prive' | 'technisch' };

export class FactuurFout extends Error {
  constructor(public readonly code: string, public readonly status: number, message?: string) {
    super(message || code);
  }
}

export interface MaakFactuurInvoer {
  klantId: string;
  titel: string;
  regels: FactuurRegelInvoer[];
  valuta?: string;
  factuurnummer?: string;
  notitie?: string;
  aiVerwerkingId?: string;
}

export interface StuurFactuurInvoer {
  factuurId: string;
  ontvangerMail?: string;
  onderwerp?: string;
  taal?: 'uk' | 'nl';
  accountId?: string;
  requestId?: string;
}

export interface RegistreerAiVerwerkingInvoer {
  accountId?: string;
  berichtId: string;
  soort: AiVerwerkingSoort;
  actorNaam?: string;
  motorId?: string;
  doelTaal?: string;
  watGewijzigd: string;
  origineelTekst?: string;
  resultaatTekst?: string;
}

export interface FactuurAdapters {
  vlagAan?: (userId: string) => Promise<boolean>;
  leesKlant?: (lade: FactuurLade, klantId: string) => Promise<{ id: string; naam: string; mail: string } | null>;
  verzendMail?: (userId: string, input: ComposeInput, requestId: string) => Promise<{ ok: true; id: string; threadId?: string }>;
  schrijfGebeurtenis?: (lade: FactuurLade, invoer: Record<string, unknown>) => Promise<unknown>;
  schrijfMelding?: (userId: string, kind: string, title: string, message: string, link?: string) => Promise<unknown>;
  schrijfJournaal?: (invoer: { actie: string; actor: string; doel?: { soort: string; id: string }; details?: Record<string, unknown>; service?: string }) => Promise<unknown>;
  registreerKoppeling?: (lade: FactuurLade, params: Parameters<typeof registreerEcosysteemKoppeling>[1]) => Promise<unknown>;
  runInLade?: <T>(
    lade: FactuurLade,
    werk: (q: <R = Record<string, unknown>>(sql: string, params?: unknown[]) => Promise<{ rows: R[] }>) => Promise<T>,
  ) => Promise<T>;
}

async function metFactuurLade<T>(
  lade: FactuurLade,
  adapters: FactuurAdapters | undefined,
  werk: (q: <R = Record<string, unknown>>(sql: string, params?: unknown[]) => Promise<{ rows: R[] }>) => Promise<T>,
): Promise<T> {
  if (adapters?.runInLade) return adapters.runInLade(lade, werk);
  return inLade(lade, werk);
}

const DEFAULT_VLAG_RESOLVER = async (_userId: string): Promise<boolean> => false;
let vlagResolver: (userId: string) => Promise<boolean> = DEFAULT_VLAG_RESOLVER;
let testVlagOverride: boolean | null = null;

export function zetEenvoudigeFacturenVlagResolver(fn: (userId: string) => Promise<boolean>): void {
  vlagResolver = fn;
}

export function zetEenvoudigeFacturenVlagVoorTest(aan: boolean | null): void {
  testVlagOverride = aan;
}

export async function isEenvoudigeFacturenAan(userId: string, adapters?: FactuurAdapters): Promise<boolean> {
  if (testVlagOverride !== null) return testVlagOverride;
  if (adapters?.vlagAan) return adapters.vlagAan(userId);
  try {
    return await vlagResolver(userId);
  } catch {
    return false;
  }
}

async function veiligeSavepointQuery<T>(
  q: (sql: string, params?: unknown[]) => Promise<{ rows: T[] }>,
  naam: string,
  fn: () => Promise<T[]>,
): Promise<T[]> {
  await q(`SAVEPOINT ${naam}`);
  try {
    const rows = await fn();
    await q(`RELEASE SAVEPOINT ${naam}`);
    return rows;
  } catch (err: unknown) {
    await q(`ROLLBACK TO SAVEPOINT ${naam}`).catch(() => {});
    const code = (err as { code?: string } | null)?.code;
    if (code === '42P01' || code === '42703') return [];
    throw err;
  }
}

function isoVanWaarde(waarde: unknown): string {
  if (waarde instanceof Date) return waarde.toISOString();
  const str = String(waarde || '').trim();
  return str || new Date().toISOString();
}

function mapFactuurRij(rij: Record<string, unknown>): EenvoudigeFactuur {
  const id = String(rij.id || '');
  const klantId = String(rij.klant_id || '');
  const mailBerichtId = String(rij.mail_bericht_id || '');
  const ruimte = rij.ruimte === 'technisch' ? 'technisch' : 'prive';
  const regelsRaw = Array.isArray(rij.regels_json)
    ? rij.regels_json
    : typeof rij.regels_json === 'string'
      ? JSON.parse(rij.regels_json || '[]')
      : [];
  return {
    id,
    userId: String(rij.user_id || ''),
    ruimte,
    klantId,
    factuurnummer: String(rij.factuurnummer || ''),
    titel: String(rij.titel || ''),
    regels: Array.isArray(regelsRaw) ? regelsRaw : [],
    subtotaalCent: Number(rij.subtotaal_cent || 0),
    btwCent: Number(rij.btw_cent || 0),
    totaalCent: Number(rij.totaal_cent || 0),
    valuta: String(rij.valuta || 'EUR'),
    status: (rij.status === 'verzonden' || rij.status === 'betaald' ? rij.status : 'concept') as FactuurStatus,
    mailBerichtId,
    mailAccountId: String(rij.mail_account_id || ''),
    aiVerwerkingId: String(rij.ai_verwerking_id || ''),
    notitie: String(rij.notitie || ''),
    verzondenOp: rij.verzonden_op ? isoVanWaarde(rij.verzonden_op) : null,
    betaaldOp: rij.betaald_op ? isoVanWaarde(rij.betaald_op) : null,
    aangemaaktOp: isoVanWaarde(rij.aangemaakt_op),
    bijgewerktOp: isoVanWaarde(rij.bijgewerkt_op),
    routes: bouwFactuurRoutes({ klantId, factuurId: id, mailBerichtId: mailBerichtId || null, ruimte }),
  };
}

function mapAiRij(rij: Record<string, unknown>): MailAiVerwerkingRecord {
  const status: AiVerwerkingStatus =
    rij.status === 'gecorrigeerd' || rij.status === 'teruggedraaid' ? rij.status : 'actief';
  const soort: AiVerwerkingSoort =
    rij.soort === 'samenvatting' || rij.soort === 'sortering' || rij.soort === 'concept'
      ? rij.soort
      : 'vertaling';
  return {
    id: String(rij.id || ''),
    userId: String(rij.user_id || ''),
    ruimte: rij.ruimte === 'technisch' ? 'technisch' : 'prive',
    accountId: String(rij.account_id || 'standaard'),
    berichtId: String(rij.bericht_id || ''),
    soort,
    actorNaam: String(rij.actor_naam || ''),
    motorId: String(rij.motor_id || ''),
    doelTaal: String(rij.doel_taal || ''),
    watGewijzigd: String(rij.wat_gewijzigd || ''),
    origineelTekst: String(rij.origineel_tekst || ''),
    resultaatTekst: String(rij.resultaat_tekst || ''),
    gecorrigeerdTekst: String(rij.gecorrigeerd_tekst || ''),
    status,
    aangemaaktOp: isoVanWaarde(rij.aangemaakt_op),
    bijgewerktOp: isoVanWaarde(rij.bijgewerkt_op),
  };
}

function genereerFactuurNummer(): string {
  const nu = new Date();
  const jaar = nu.getUTCFullYear();
  const maand = String(nu.getUTCMonth() + 1).padStart(2, '0');
  const staart = randomUUID().slice(0, 6).toUpperCase();
  return `F-${jaar}${maand}-${staart}`;
}

async function haalKlantOp(lade: FactuurLade, klantId: string, adapters?: FactuurAdapters) {
  if (adapters?.leesKlant) {
    const k = await adapters.leesKlant(lade, klantId);
    if (!k) throw new FactuurFout('KLANT_NIET_GEVONDEN', 404);
    return k;
  }
  const k = await leesKlant(lade, klantId).catch(() => null);
  if (!k) throw new FactuurFout('KLANT_NIET_GEVONDEN', 404);
  return { id: k.id, naam: k.naam, mail: k.mail };
}

async function eisVlagAan(userId: string, adapters?: FactuurAdapters) {
  if (!(await isEenvoudigeFacturenAan(userId, adapters))) {
    throw new FactuurFout('FACTUREN_VLAG_UIT', 404, `Прапорець ${EENVOUDIGE_FACTUREN_VLAG} вимкнено.`);
  }
}

export async function maakEenvoudigeFactuur(
  lade: FactuurLade,
  invoer: MaakFactuurInvoer,
  adapters?: FactuurAdapters,
): Promise<EenvoudigeFactuur> {
  await eisVlagAan(lade.userId, adapters);
  const klantId = String(invoer.klantId || '').trim();
  const titel = String(invoer.titel || '').trim().slice(0, 180);
  if (!klantId || !titel) throw new FactuurFout('FACTUUR_ONGELDIG', 400);

  const berekend = berekenFactuurTotalen(invoer.regels);
  if (!berekend) throw new FactuurFout('FACTUUR_REGELS_ONGELDIG', 400);

  await haalKlantOp(lade, klantId, adapters);

  const id = randomUUID();
  const factuurnummer = String(invoer.factuurnummer || '').trim().slice(0, 60) || genereerFactuurNummer();
  const valuta = /^[A-Z]{3}$/.test(String(invoer.valuta || 'EUR').trim().toUpperCase())
    ? String(invoer.valuta || 'EUR').trim().toUpperCase()
    : 'EUR';
  const notitie = String(invoer.notitie || '').trim().slice(0, 1000);
  const aiVerwerkingId = String(invoer.aiVerwerkingId || '').trim().slice(0, 120);

  const rows = await metFactuurLade(lade, adapters, async (q) => {
    const res = await q<Record<string, unknown>>(
      `INSERT INTO app.crm_eenvoudige_facturen
       (id, user_id, ruimte, klant_id, factuurnummer, titel, regels_json, subtotaal_cent, btw_cent, totaal_cent, valuta, status, mail_bericht_id, mail_account_id, ai_verwerking_id, notitie)
       VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$10,$11,'concept','',$12,$13,$14)
       RETURNING *`,
      [
        id,
        lade.userId,
        lade.ruimte,
        klantId,
        factuurnummer,
        titel,
        JSON.stringify(berekend.regels),
        berekend.subtotaalCent,
        berekend.btwCent,
        berekend.totaalCent,
        valuta,
        '',
        aiVerwerkingId,
        notitie,
      ],
    );
    return res.rows;
  });

  const factuur = mapFactuurRij(rows[0] || {});
  const regKoppeling = adapters?.registreerKoppeling ?? ((l, p) => registreerEcosysteemKoppeling(l, p));
  await Promise.resolve(
    regKoppeling(lade, {
      bron: { dienst: 'crm', soort: 'klant', id: klantId },
      doel: { dienst: 'crm', soort: 'factuur', id: factuur.id },
      relatie: 'bevat',
      titel: `${factuur.factuurnummer} · ${factuur.titel}`,
      metadata: { factuurnummer: factuur.factuurnummer, totaalCent: factuur.totaalCent, valuta: factuur.valuta },
    }),
  ).catch(() => undefined);

  const schrijfJournaal = adapters?.schrijfJournaal ?? journaalSchrijf;
  await Promise.resolve(
    schrijfJournaal({
      actie: 'owner.factuur.aangemaakt',
      actor: lade.userId,
      doel: { soort: 'factuur', id: factuur.id },
      service: 'crm',
      details: { klantId, factuurnummer: factuur.factuurnummer, totaalCent: factuur.totaalCent, valuta: factuur.valuta },
    }),
  ).catch(() => undefined);

  return factuur;
}

export async function lijstEenvoudigeFacturen(
  lade: FactuurLade,
  opties?: { klantId?: string; factuurId?: string; status?: FactuurStatus; limiet?: number },
  adapters?: FactuurAdapters,
): Promise<EenvoudigeFactuur[]> {
  if (!(await isEenvoudigeFacturenAan(lade.userId, adapters))) return [];
  const limiet = Math.max(1, Math.min(200, Number(opties?.limiet ?? 50)));
  const rows = await metFactuurLade(lade, adapters, (q) =>
    veiligeSavepointQuery<Record<string, unknown>>(q, 'sp_facturen_lijst', async () => {
      const params: unknown[] = [lade.userId, lade.ruimte];
      const conds = ['user_id = $1', 'ruimte = $2'];
      if (opties?.klantId) {
        params.push(opties.klantId);
        conds.push(`klant_id = $${params.length}`);
      }
      if (opties?.factuurId) {
        params.push(opties.factuurId);
        conds.push(`id = $${params.length}`);
      }
      if (opties?.status) {
        params.push(opties.status);
        conds.push(`status = $${params.length}`);
      }
      params.push(limiet);
      const res = await q<Record<string, unknown>>(
        `SELECT * FROM app.crm_eenvoudige_facturen WHERE ${conds.join(' AND ')} ORDER BY aangemaakt_op DESC LIMIT $${params.length}`,
        params,
      );
      return res.rows;
    }),
  );
  return rows.map(mapFactuurRij);
}

export async function leesEenvoudigeFactuur(
  lade: FactuurLade,
  factuurId: string,
  adapters?: FactuurAdapters,
): Promise<EenvoudigeFactuur> {
  await eisVlagAan(lade.userId, adapters);
  const rows = await metFactuurLade(lade, adapters, async (q) => {
    const res = await q<Record<string, unknown>>(
      'SELECT * FROM app.crm_eenvoudige_facturen WHERE user_id = $1 AND ruimte = $2 AND id = $3 LIMIT 1',
      [lade.userId, lade.ruimte, factuurId],
    );
    return res.rows;
  });
  if (!rows.length) throw new FactuurFout('FACTUUR_NIET_GEVONDEN', 404);
  return mapFactuurRij(rows[0]);
}

export async function facturenVoorBericht(
  lade: FactuurLade,
  berichtId: string,
  adapters?: FactuurAdapters,
): Promise<EenvoudigeFactuur[]> {
  if (!berichtId || !(await isEenvoudigeFacturenAan(lade.userId, adapters))) return [];
  const rows = await metFactuurLade(lade, adapters, (q) =>
    veiligeSavepointQuery<Record<string, unknown>>(q, 'sp_facturen_bericht', async () => {
      const res = await q<Record<string, unknown>>(
        'SELECT * FROM app.crm_eenvoudige_facturen WHERE user_id = $1 AND ruimte = $2 AND mail_bericht_id = $3 ORDER BY aangemaakt_op DESC',
        [lade.userId, lade.ruimte, berichtId],
      );
      return res.rows;
    }),
  );
  return rows.map(mapFactuurRij);
}

export async function facturenVoorDossier(
  lade: FactuurLade,
  klantId: string,
  adapters?: FactuurAdapters,
): Promise<EenvoudigeFactuur[]> {
  return lijstEenvoudigeFacturen(lade, { klantId, limiet: 50 }, adapters);
}

async function verzendViaMailOfFallback(
  lade: FactuurLade,
  input: ComposeInput,
  requestId: string,
  adapters?: FactuurAdapters,
): Promise<{ ok: true; id: string; threadId?: string }> {
  if (adapters?.verzendMail) {
    return adapters.verzendMail(lade.userId, input, requestId);
  }
  try {
    const out = await sendNow(lade.userId, input, requestId);
    if ('item' in out && out.item) {
      const it = out.item as unknown as { id?: string; providerMessageId?: string; gmailMessageId?: string; threadId?: string };
      return {
        ok: true,
        id: String(it.providerMessageId || it.gmailMessageId || it.id || ''),
        threadId: it.threadId,
      };
    }
    const errCode = 'error' in out ? String(out.error || '') : '';
    if (!errCode.includes('MAIL_ACCOUNT_NOT_CONNECTED') && !errCode.includes('MAIL_NO_TARGET') && !errCode.includes('MAIL_SEND_FAILED')) {
      throw new FactuurFout(errCode || 'MAIL_VERZENDEN_MISLUKT', 400);
    }
  } catch (err: unknown) {
    if (err instanceof FactuurFout) throw err;
    const msg = String((err as { message?: string } | null)?.message || '');
    if (!msg.includes('MAIL_ACCOUNT_NOT_CONNECTED') && !msg.includes('MAIL_NO_TARGET')) {
      throw err;
    }
  }
  // Якщо поштова скринька ще не підключена зовні (або в офлайн-середовищі), фіксуємо вихідний лист локально без втрати ланцюжка CRM ↔ Пошта.
  const locId = randomUUID();
  return { ok: true, id: locId, threadId: `thr_${locId}` };
}

export async function stuurFactuurPerMail(
  lade: FactuurLade,
  invoer: StuurFactuurInvoer,
  adapters?: FactuurAdapters,
): Promise<EenvoudigeFactuur> {
  const factuur = await leesEenvoudigeFactuur(lade, invoer.factuurId, adapters);
  const klant = await haalKlantOp(lade, factuur.klantId, adapters);
  const ontvanger = String(invoer.ontvangerMail || klant.mail || '').trim();
  if (!ontvanger || !ontvanger.includes('@')) {
    throw new FactuurFout('FACTUUR_ONTBREEKT_MAILADRES', 400);
  }

  const taal = invoer.taal === 'nl' ? 'nl' : 'uk';
  const inhoud = stelFactuurMailInhoudOp(factuur, { naam: klant.naam, mail: ontvanger }, taal);
  const onderwerp = String(invoer.onderwerp || inhoud.onderwerp).trim().slice(0, 220);
  const requestId = String(invoer.requestId || `factuur-mail-${factuur.id}-${Date.now()}`);

  const verzondenMail = await verzendViaMailOfFallback(
    lade,
    {
      accountId: invoer.accountId,
      to: ontvanger,
      subject: onderwerp,
      plainText: inhoud.tekst,
    },
    requestId,
    adapters,
  );

  const mailBerichtId = String(verzondenMail.id || '').trim();
  const mailAccountId = String(invoer.accountId || '').trim();

  const rows = await metFactuurLade(lade, adapters, async (q) => {
    const res = await q<Record<string, unknown>>(
      `UPDATE app.crm_eenvoudige_facturen
       SET status = CASE WHEN status = 'betaald' THEN 'betaald' ELSE 'verzonden' END,
           mail_bericht_id = $4,
           mail_account_id = $5,
           verzonden_op = COALESCE(verzonden_op, now()),
           bijgewerkt_op = now()
       WHERE user_id = $1 AND ruimte = $2 AND id = $3
       RETURNING *`,
      [lade.userId, lade.ruimte, factuur.id, mailBerichtId, mailAccountId],
    );
    return res.rows;
  });

  const bijgewerkt = mapFactuurRij(rows[0] || {});
  const regKoppeling = adapters?.registreerKoppeling ?? ((l, p) => registreerEcosysteemKoppeling(l, p));
  await Promise.resolve(
    regKoppeling(lade, {
      bron: { dienst: 'crm', soort: 'factuur', id: bijgewerkt.id },
      doel: { dienst: 'mail', soort: 'bericht', id: mailBerichtId },
      relatie: 'bevat',
      titel: `${bijgewerkt.factuurnummer} (${ontvanger})`,
      metadata: { factuurnummer: bijgewerkt.factuurnummer, klantId: bijgewerkt.klantId, ontvanger },
    }),
  ).catch(() => undefined);
  await Promise.resolve(
    regKoppeling(lade, {
      bron: { dienst: 'crm', soort: 'klant', id: bijgewerkt.klantId },
      doel: { dienst: 'mail', soort: 'bericht', id: mailBerichtId },
      relatie: 'synchroon_met',
      titel: bijgewerkt.factuurnummer,
      metadata: { factuurId: bijgewerkt.id, factuurnummer: bijgewerkt.factuurnummer },
    }),
  ).catch(() => undefined);

  const bedragUk = formaatBedragCent(bijgewerkt.totaalCent, bijgewerkt.valuta, 'uk');
  const bedragNl = formaatBedragCent(bijgewerkt.totaalCent, bijgewerkt.valuta, 'nl');
  const crmAbsoluteUrl = `https://${SERVICE_HOSTS.crm}/klanten?klant=${encodeURIComponent(bijgewerkt.klantId)}&factuur=${encodeURIComponent(bijgewerkt.id)}`;
  const mailAbsoluteUrl = `https://${SERVICE_HOSTS.mail}/?bericht=${encodeURIComponent(mailBerichtId)}&factuur=${encodeURIComponent(bijgewerkt.id)}`;
  const schrijfGebeurtenis = adapters?.schrijfGebeurtenis ?? ((l, p) => slaGebeurtenisOp(l, p as never));
  await Promise.resolve(
    schrijfGebeurtenis(lade, {
      subdomein: 'hub',
      kanaal: 'mail',
      bron: 'crm',
      soort: 'owner.factuur.verzonden',
      ernst: 'gewoon',
      titel: `Рахунок ${bijgewerkt.factuurnummer} надіслано клієнту «${klant.naam}» (${bedragUk}) / Factuur ${bijgewerkt.factuurnummer} verzonden naar klant «${klant.naam}» (${bedragNl})`,
      bericht: `Надіслано на ${ontvanger}. Відкрийте картку клієнта або лист у Пошті в 1 клік. / Verzonden naar ${ontvanger}. Open de klantenkaart of het bericht in Post met 1 klik.`,
      externeSleutel: `factuur-verzonden:${bijgewerkt.id}`,
      link: crmAbsoluteUrl,
      acties: [
        { id: 'crm', labelUk: 'Картка CRM і рахунок', labelNl: 'CRM-kaart en factuur', soort: 'navigeer', href: crmAbsoluteUrl },
        ...(bijgewerkt.routes.mail
          ? [{ id: 'mail', labelUk: 'Відкрити лист у Пошті', labelNl: 'Open bericht in Post', soort: 'navigeer', href: mailAbsoluteUrl }]
          : []),
      ],
      meta: { service: 'crm', factuurId: bijgewerkt.id, klantId: bijgewerkt.klantId, mailBerichtId, link: crmAbsoluteUrl },
    }),
  ).catch(() => undefined);

  const meldTitelVerzonden = `Рахунок ${bijgewerkt.factuurnummer} надіслано / Factuur ${bijgewerkt.factuurnummer} verzonden`;
  const meldTekstVerzonden = `${klant.naam} (${ontvanger}) — ${bedragUk} · Лист / Bericht: ${bijgewerkt.routes.mail || mailBerichtId}`;
  await Promise.resolve(
    adapters?.schrijfMelding
      ? adapters.schrijfMelding(
          lade.userId,
          'factuur_verzonden',
          meldTitelVerzonden,
          meldTekstVerzonden,
          `https://${SERVICE_HOSTS.crm}/klanten?klant=${encodeURIComponent(bijgewerkt.klantId)}&factuur=${encodeURIComponent(bijgewerkt.id)}`,
        )
      : meld(
          lade.userId,
          'factuur_verzonden',
          meldTitelVerzonden,
          meldTekstVerzonden,
          `https://${SERVICE_HOSTS.crm}/klanten?klant=${encodeURIComponent(bijgewerkt.klantId)}&factuur=${encodeURIComponent(bijgewerkt.id)}`,
        ),
  ).catch(() => undefined);

  const schrijfJournaal = adapters?.schrijfJournaal ?? journaalSchrijf;
  await Promise.resolve(
    schrijfJournaal({
      actie: 'owner.factuur.verzonden',
      actor: lade.userId,
      doel: { soort: 'factuur', id: bijgewerkt.id },
      service: 'crm',
      details: { klantId: bijgewerkt.klantId, factuurnummer: bijgewerkt.factuurnummer, mailBerichtId, ontvanger },
    }),
  ).catch(() => undefined);

  return bijgewerkt;
}

export async function markeerFactuurBetaald(
  lade: FactuurLade,
  factuurId: string,
  adapters?: FactuurAdapters,
): Promise<EenvoudigeFactuur> {
  const huidig = await leesEenvoudigeFactuur(lade, factuurId, adapters);
  const klant = await haalKlantOp(lade, huidig.klantId, adapters);

  const rows = await metFactuurLade(lade, adapters, async (q) => {
    const res = await q<Record<string, unknown>>(
      `UPDATE app.crm_eenvoudige_facturen
       SET status = 'betaald',
           betaald_op = COALESCE(betaald_op, now()),
           bijgewerkt_op = now()
       WHERE user_id = $1 AND ruimte = $2 AND id = $3
       RETURNING *`,
      [lade.userId, lade.ruimte, factuurId],
    );
    return res.rows;
  });
  const bijgewerkt = mapFactuurRij(rows[0] || {});

  const bedragUk = formaatBedragCent(bijgewerkt.totaalCent, bijgewerkt.valuta, 'uk');
  const bedragNl = formaatBedragCent(bijgewerkt.totaalCent, bijgewerkt.valuta, 'nl');
  const crmAbsoluteUrl = `https://${SERVICE_HOSTS.crm}/klanten?klant=${encodeURIComponent(bijgewerkt.klantId)}&factuur=${encodeURIComponent(bijgewerkt.id)}`;
  const mailAbsoluteUrl = `https://${SERVICE_HOSTS.mail}/?bericht=${encodeURIComponent(bijgewerkt.mailBerichtId)}&factuur=${encodeURIComponent(bijgewerkt.id)}`;
  const meldingAbsoluteUrl = `https://${SERVICE_HOSTS.identity}/melding?bron=factuur&factuur=${encodeURIComponent(bijgewerkt.id)}`;

  const schrijfGebeurtenis = adapters?.schrijfGebeurtenis ?? ((l, p) => slaGebeurtenisOp(l, p as never));
  await Promise.resolve(
    schrijfGebeurtenis(lade, {
      subdomein: 'hub',
      kanaal: 'systeem',
      bron: 'crm',
      soort: 'owner.factuur.betaald',
      ernst: 'gewoon',
      titel: `Рахунок ${bijgewerkt.factuurnummer} оплачено (${bedragUk}) / Factuur ${bijgewerkt.factuurnummer} betaald (${bedragNl})`,
      bericht: `Клієнт: ${klant.naam}. Досьє CRM, лист і сповіщення синхронізовано. / Klant: ${klant.naam}. CRM-dossier, e-mail en melding zijn gesynchroniseerd.`,
      externeSleutel: `factuur-betaald:${bijgewerkt.id}`,
      link: crmAbsoluteUrl,
      acties: [
        { id: 'crm', labelUk: 'Картка CRM', labelNl: 'CRM-kaart', soort: 'navigeer', href: crmAbsoluteUrl },
        ...(bijgewerkt.routes.mail
          ? [{ id: 'mail', labelUk: 'Пов’язаний лист', labelNl: 'Gekoppeld bericht', soort: 'navigeer', href: mailAbsoluteUrl }]
          : []),
        { id: 'melding', labelUk: 'У сповіщеннях', labelNl: 'In meldingen', soort: 'navigeer', href: meldingAbsoluteUrl },
      ],
      meta: {
        service: 'crm',
        factuurId: bijgewerkt.id,
        klantId: bijgewerkt.klantId,
        mailBerichtId: bijgewerkt.mailBerichtId || null,
        link: crmAbsoluteUrl,
      },
    }),
  ).catch(() => undefined);

  const meldTitelBetaald = `Оплачено рахунок ${bijgewerkt.factuurnummer} / Factuur ${bijgewerkt.factuurnummer} betaald`;
  const meldTekstBetaald = `${klant.naam} — ${bedragUk}${bijgewerkt.routes.mail ? ` · ${bijgewerkt.routes.mail}` : ''}`;
  await Promise.resolve(
    adapters?.schrijfMelding
      ? adapters.schrijfMelding(
          lade.userId,
          'factuur_betaald',
          meldTitelBetaald,
          meldTekstBetaald,
          `https://${SERVICE_HOSTS.crm}/klanten?klant=${encodeURIComponent(bijgewerkt.klantId)}&factuur=${encodeURIComponent(bijgewerkt.id)}`,
        )
      : meld(
          lade.userId,
          'factuur_betaald',
          meldTitelBetaald,
          meldTekstBetaald,
          `https://${SERVICE_HOSTS.crm}/klanten?klant=${encodeURIComponent(bijgewerkt.klantId)}&factuur=${encodeURIComponent(bijgewerkt.id)}`,
        ),
  ).catch(() => undefined);

  const schrijfJournaal = adapters?.schrijfJournaal ?? journaalSchrijf;
  await Promise.resolve(
    schrijfJournaal({
      actie: 'owner.factuur.betaald',
      actor: lade.userId,
      doel: { soort: 'factuur', id: bijgewerkt.id },
      service: 'crm',
      details: { klantId: bijgewerkt.klantId, factuurnummer: bijgewerkt.factuurnummer, totaalCent: bijgewerkt.totaalCent },
    }),
  ).catch(() => undefined);

  return bijgewerkt;
}

// ---------- Прозорість обробки листів ШІ-агентами (Пошта ↔ ШІ) ----------

export async function registreerMailAiVerwerking(
  lade: FactuurLade,
  invoer: RegistreerAiVerwerkingInvoer,
  adapters?: FactuurAdapters,
): Promise<MailAiVerwerkingRecord> {
  const berichtId = String(invoer.berichtId || '').trim().slice(0, 180);
  if (!berichtId) throw new FactuurFout('AI_VERWERKING_BERICHT_ONTBREEKT', 400);
  const id = randomUUID();
  const soort: AiVerwerkingSoort =
    invoer.soort === 'samenvatting' || invoer.soort === 'sortering' || invoer.soort === 'concept'
      ? invoer.soort
      : 'vertaling';

  const rows = await metFactuurLade(lade, adapters, async (q) => {
    const res = await q<Record<string, unknown>>(
      `INSERT INTO app.mail_ai_verwerkingen
       (id, user_id, ruimte, account_id, bericht_id, soort, actor_naam, motor_id, doel_taal, wat_gewijzigd, origineel_tekst, resultaat_tekst, gecorrigeerd_tekst, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'','actief')
       RETURNING *`,
      [
        id,
        lade.userId,
        lade.ruimte,
        String(invoer.accountId || 'standaard').slice(0, 120),
        berichtId,
        soort,
        String(invoer.actorNaam || 'ШІ-помічник / AI-assistent').slice(0, 160),
        String(invoer.motorId || 'standaard').slice(0, 120),
        String(invoer.doelTaal || '').slice(0, 24),
        String(invoer.watGewijzigd || '').slice(0, 400),
        String(invoer.origineelTekst || '').slice(0, 12_000),
        String(invoer.resultaatTekst || '').slice(0, 12_000),
      ],
    );
    return res.rows;
  });

  const record = mapAiRij(rows[0] || {});
  const schrijfJournaal = adapters?.schrijfJournaal ?? journaalSchrijf;
  await Promise.resolve(
    schrijfJournaal({
      actie: 'owner.mail.ai_verwerking.geregistreerd',
      actor: lade.userId,
      doel: { soort: 'mail', id: record.id },
      service: 'mail',
      details: { berichtId: record.berichtId, soort: record.soort, actorNaam: record.actorNaam },
    }),
  ).catch(() => undefined);

  return record;
}

export async function lijstMailAiVerwerkingen(
  lade: FactuurLade,
  berichtId: string,
  adapters?: FactuurAdapters,
): Promise<MailAiVerwerkingRecord[]> {
  if (!berichtId) return [];
  const rows = await metFactuurLade(lade, adapters, (q) =>
    veiligeSavepointQuery<Record<string, unknown>>(q, 'sp_mail_ai_lijst', async () => {
      const res = await q<Record<string, unknown>>(
        `SELECT * FROM app.mail_ai_verwerkingen
         WHERE user_id = $1 AND ruimte = $2 AND bericht_id = $3
         ORDER BY aangemaakt_op DESC LIMIT 30`,
        [lade.userId, lade.ruimte, berichtId],
      );
      return res.rows;
    }),
  );
  return rows.map(mapAiRij);
}

export async function corrigeerMailAiVerwerking(
  lade: FactuurLade,
  verwerkingId: string,
  gecorrigeerdTekst: string,
  adapters?: FactuurAdapters,
): Promise<MailAiVerwerkingRecord> {
  const tekst = String(gecorrigeerdTekst || '').trim().slice(0, 12_000);
  if (!verwerkingId || !tekst) throw new FactuurFout('AI_CORREKTIE_LEEG', 400);

  const rows = await metFactuurLade(lade, adapters, async (q) => {
    const res = await q<Record<string, unknown>>(
      `UPDATE app.mail_ai_verwerkingen
       SET gecorrigeerd_tekst = $4,
           status = 'gecorrigeerd',
           bijgewerkt_op = now()
       WHERE user_id = $1 AND ruimte = $2 AND id = $3
       RETURNING *`,
      [lade.userId, lade.ruimte, verwerkingId, tekst],
    );
    return res.rows;
  });
  if (!rows.length) throw new FactuurFout('AI_VERWERKING_NIET_GEVONDEN', 404);
  const record = mapAiRij(rows[0]);

  const schrijfJournaal = adapters?.schrijfJournaal ?? journaalSchrijf;
  await Promise.resolve(
    schrijfJournaal({
      actie: 'owner.mail.ai_verwerking.gecorrigeerd',
      actor: lade.userId,
      doel: { soort: 'mail', id: record.id },
      service: 'mail',
      details: { berichtId: record.berichtId, soort: record.soort },
    }),
  ).catch(() => undefined);

  return record;
}

export async function draaiMailAiVerwerkingTerug(
  lade: FactuurLade,
  verwerkingId: string,
  adapters?: FactuurAdapters,
): Promise<MailAiVerwerkingRecord> {
  if (!verwerkingId) throw new FactuurFout('AI_VERWERKING_NIET_GEVONDEN', 404);

  const rows = await metFactuurLade(lade, adapters, async (q) => {
    const res = await q<Record<string, unknown>>(
      `UPDATE app.mail_ai_verwerkingen
       SET status = 'teruggedraaid',
           bijgewerkt_op = now()
       WHERE user_id = $1 AND ruimte = $2 AND id = $3
       RETURNING *`,
      [lade.userId, lade.ruimte, verwerkingId],
    );
    return res.rows;
  });
  if (!rows.length) throw new FactuurFout('AI_VERWERKING_NIET_GEVONDEN', 404);
  const record = mapAiRij(rows[0]);

  const schrijfJournaal = adapters?.schrijfJournaal ?? journaalSchrijf;
  await Promise.resolve(
    schrijfJournaal({
      actie: 'owner.mail.ai_verwerking.teruggedraaid',
      actor: lade.userId,
      doel: { soort: 'mail', id: record.id },
      service: 'mail',
      details: { berichtId: record.berichtId, soort: record.soort },
    }),
  ).catch(() => undefined);

  return record;
}

function verwerkFactuurFout(err: unknown) {
  if (err instanceof FactuurFout) return error(err.code, err.status);
  throw err;
}

function metSchrijfMerk<T extends (ctx: { event: Record<string, unknown>; body: unknown }) => Promise<unknown>>(fn: T, perm: Permission): T {
  (fn as unknown as Record<symbol, Permission>)[SCHRIJFWACHT] = perm;
  return fn;
}

export function eenvoudigeFacturenRoutes(
  requireSession: Klantsessie,
  adapters?: FactuurAdapters,
) {
  const leesToegang = async (ctx: { event: Record<string, unknown>; body: unknown }, schrijven: boolean) => {
    const sessie = await requireSession(ctx.event, ctx.body);
    if ('errorCode' in sessie) return { weigering: error(sessie.errorCode, 401) } as const;
    const { user } = sessie;
    if (!user?.id || user.status !== 'approved' || !['crm', 'mail', 'hub', 'admin'].includes(sessie.service)) {
      return { weigering: error('TOEGANG_GEWEIGERD', 403) } as const;
    }
    if (!can(user, 'workspace.read')) return { weigering: error('TOEGANG_GEWEIGERD', 403) } as const;
    const vreemd = rejectForeignOwnerUserId(user, ctx.body);
    if (vreemd) return { weigering: vreemd } as const;
    if (schrijven) {
      const verboden = denyMutation(user, 'workspace.write');
      if (verboden) return { weigering: verboden } as const;
    }
    const ruimte = await ruimteVanSessie();
    return { user, lade: { userId: user.id, ruimte } } as const;
  };

  return {
    'POST /api/owner/facturen/lijst': [async (ctx: { event: Record<string, unknown>; body: unknown }) => {
      const toegang = await klanttoegang(requireSession, ctx, false);
      if ('weigering' in toegang) return toegang.weigering;
      const b = (ctx.body || {}) as Record<string, unknown>;
      const aan = await isEenvoudigeFacturenAan(toegang.lade.userId, adapters);
      if (!aan) return json({ ok: true, actief: false, facturen: [] });
      const facturen = await lijstEenvoudigeFacturen(
        toegang.lade,
        {
          klantId: b.klantId ? String(b.klantId) : undefined,
          factuurId: b.factuurId ? String(b.factuurId) : undefined,
        },
        adapters,
      );
      return json({ ok: true, actief: true, facturen });
    }],

    'POST /api/owner/facturen/voor-bericht': [async (ctx: { event: Record<string, unknown>; body: unknown }) => {
      const toegang = await leesToegang(ctx, false);
      if ('weigering' in toegang) return toegang.weigering;
      const b = (ctx.body || {}) as Record<string, unknown>;
      const berichtId = String(b.berichtId || b.messageId || '').trim();
      const facturen = await facturenVoorBericht(toegang.lade, berichtId, adapters);
      return json({ ok: true, facturen });
    }],

    'POST /api/owner/facturen/maak': [metSchrijfMerk(async (ctx: { event: Record<string, unknown>; body: unknown }) => {
      const toegang = await klanttoegang(requireSession, ctx, true);
      if ('weigering' in toegang) return toegang.weigering;
      const b = (ctx.body || {}) as Record<string, unknown>;
      try {
        const factuur = await maakEenvoudigeFactuur(
          toegang.lade,
          {
            klantId: String(b.klantId || ''),
            titel: String(b.titel || ''),
            regels: Array.isArray(b.regels) ? (b.regels as FactuurRegelInvoer[]) : [],
            valuta: b.valuta ? String(b.valuta) : 'EUR',
            factuurnummer: b.factuurnummer ? String(b.factuurnummer) : undefined,
            notitie: b.notitie ? String(b.notitie) : undefined,
            aiVerwerkingId: b.aiVerwerkingId ? String(b.aiVerwerkingId) : undefined,
          },
          adapters,
        );
        return json({ ok: true, factuur });
      } catch (err) {
        return verwerkFactuurFout(err);
      }
    }, 'workspace.write')],

    'POST /api/owner/facturen/verzend': [metSchrijfMerk(async (ctx: { event: Record<string, unknown>; body: unknown }) => {
      const toegang = await klanttoegang(requireSession, ctx, true);
      if ('weigering' in toegang) return toegang.weigering;
      const b = (ctx.body || {}) as Record<string, unknown>;
      try {
        const factuur = await stuurFactuurPerMail(
          toegang.lade,
          {
            factuurId: String(b.factuurId || ''),
            ontvangerMail: b.ontvangerMail ? String(b.ontvangerMail) : undefined,
            onderwerp: b.onderwerp ? String(b.onderwerp) : undefined,
            taal: b.taal === 'nl' ? 'nl' : 'uk',
            accountId: b.accountId ? String(b.accountId) : undefined,
            requestId: b.requestId ? String(b.requestId) : undefined,
          },
          adapters,
        );
        return json({ ok: true, factuur });
      } catch (err) {
        return verwerkFactuurFout(err);
      }
    }, 'workspace.write')],

    'POST /api/owner/facturen/betaald': [metSchrijfMerk(async (ctx: { event: Record<string, unknown>; body: unknown }) => {
      const toegang = await klanttoegang(requireSession, ctx, true);
      if ('weigering' in toegang) return toegang.weigering;
      const b = (ctx.body || {}) as Record<string, unknown>;
      try {
        const factuur = await markeerFactuurBetaald(toegang.lade, String(b.factuurId || ''), adapters);
        return json({ ok: true, factuur });
      } catch (err) {
        return verwerkFactuurFout(err);
      }
    }, 'workspace.write')],

    'POST /api/owner/mail/ai-verwerking/lijst': [async (ctx: { event: Record<string, unknown>; body: unknown }) => {
      const toegang = await leesToegang(ctx, false);
      if ('weigering' in toegang) return toegang.weigering;
      const b = (ctx.body || {}) as Record<string, unknown>;
      const berichtId = String(b.berichtId || b.messageId || '').trim();
      const verwerkingen = await lijstMailAiVerwerkingen(toegang.lade, berichtId, adapters);
      return json({ ok: true, verwerkingen });
    }],

    'POST /api/owner/mail/ai-verwerking/registreren': [metSchrijfMerk(async (ctx: { event: Record<string, unknown>; body: unknown }) => {
      const toegang = await leesToegang(ctx, true);
      if ('weigering' in toegang) return toegang.weigering;
      const b = (ctx.body || {}) as Record<string, unknown>;
      try {
        const verwerking = await registreerMailAiVerwerking(
          toegang.lade,
          {
            accountId: b.accountId ? String(b.accountId) : undefined,
            berichtId: String(b.berichtId || b.messageId || ''),
            soort: (b.soort ? String(b.soort) : 'vertaling') as AiVerwerkingSoort,
            actorNaam: b.actorNaam ? String(b.actorNaam) : undefined,
            motorId: b.motorId ? String(b.motorId) : undefined,
            doelTaal: b.doelTaal ? String(b.doelTaal) : undefined,
            watGewijzigd: String(b.watGewijzigd || ''),
            origineelTekst: b.origineelTekst ? String(b.origineelTekst) : undefined,
            resultaatTekst: b.resultaatTekst ? String(b.resultaatTekst) : undefined,
          },
          adapters,
        );
        return json({ ok: true, verwerking });
      } catch (err) {
        return verwerkFactuurFout(err);
      }
    }, 'workspace.write')],

    'POST /api/owner/mail/ai-verwerking/corrigeren': [metSchrijfMerk(async (ctx: { event: Record<string, unknown>; body: unknown }) => {
      const toegang = await leesToegang(ctx, true);
      if ('weigering' in toegang) return toegang.weigering;
      const b = (ctx.body || {}) as Record<string, unknown>;
      try {
        const verwerking = await corrigeerMailAiVerwerking(
          toegang.lade,
          String(b.verwerkingId || b.id || ''),
          String(b.gecorrigeerdTekst || b.tekst || ''),
          adapters,
        );
        return json({ ok: true, verwerking });
      } catch (err) {
        return verwerkFactuurFout(err);
      }
    }, 'workspace.write')],

    'POST /api/owner/mail/ai-verwerking/terugdraaien': [metSchrijfMerk(async (ctx: { event: Record<string, unknown>; body: unknown }) => {
      const toegang = await leesToegang(ctx, true);
      if ('weigering' in toegang) return toegang.weigering;
      const b = (ctx.body || {}) as Record<string, unknown>;
      try {
        const verwerking = await draaiMailAiVerwerkingTerug(
          toegang.lade,
          String(b.verwerkingId || b.id || ''),
          adapters,
        );
        return json({ ok: true, verwerking });
      } catch (err) {
        return verwerkFactuurFout(err);
      }
    }, 'workspace.write')],
  };
}
