// PROACTIEF-002 (10.12.2026) — de ochtendbriefing van ПАІ (regel «ochtend-briefing», vlag proactief-briefing-v1).
// • Eén keer per dag, op of na de tijd die de mens koos (instelling.briefingTijd, Europe/Brussels); zonder gekozen tijd: geen briefing
//   (er is geen standaardtijd). Geen eigen tabel: de briefing staat in de toestand van de regel (app.proactief_regel, RLS) en als kaart
//   in het BESTAANDE meldingencentrum (externe sleutel «proactief:briefing:<datum>», wisbaar via gegevens/wissen «samenvattingen»).
// • Inhoud: afspraken van vandaag uit de bronnen van de regel, overlappen, open voorstellen (gedeelde wachtrij ai_bevestiging) en het
//   AANTAL vondsten van het afgelopen etmaal. Nooit tekst of onderwerpen van brieven.
// • Telegram (vlag proactief-briefing-telegram-v1 + telegram-v2): via het BESTAANDE pad naarTelegrams() — alleen gekoppelde chats met
//   het recht «Сповіщення». Tijdens de stille uren van de mens (meldingVoorkeurenVan + stilTot, dezelfde regel als het meldingencentrum)
//   wordt NIET verstuurd: status «uitgesteld» tot het einde van de stilte, de volgende ronde daarna verstuurt. Standaard alleen aantallen
//   en tijden; titels van afspraken alleen als de mens «telegramTitels» aanzette.
import type { Q } from './poort';
import { fout, metGebruiker, nu as nuNu, telegramV2Aan, vlaggenVoor } from './poort';
import { registreerHandlers } from './routes';
import { regelsVan, type RegelRij } from './opslag';
import { agendaVakken, type AgendaVak } from './bronnen-agenda';
import { overlappen } from './agenda-overlap';
import { lijstVoorstellen } from './voorstellen';
import { schrijfInzicht } from './inzichten';
import { schrijfJournaal } from './journaal';
import { registreerBriefingHaak } from './ronde';
import { meldingVoorkeurenVan } from '../melder';
import { stilTot } from '../../shared/stille-uren';
import { SERVICE_HOSTS } from '../deployment-identiteit';
import {
  PROACTIEF_VLAG_BRIEFING, PROACTIEF_VLAG_BRIEFING_TELEGRAM, type Instelling, type ProactiefVlag, type Tweetalig,
} from '../../shared/proactief/model';
import type { Briefing, BriefingBlok, TelegramUitkomst } from '../../shared/proactief/contract';

const TZ = 'Europe/Brussels';
const DAG = 86_400_000;
export const PAI_PAGINA = (): string => 'https://' + SERVICE_HOSTS.mcp + '/agents#asistent';

/** Datum «JJJJ-MM-DD» en tijd «UU:MM» in Europe/Brussels. */
export function lokaal(nu: number): { datum: string; tijd: string } {
  const d = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(nu));
  const v = (t: string) => d.find((p) => p.type === t)?.value || '00';
  return { datum: v('year') + '-' + v('month') + '-' + v('day'), tijd: v('hour') + ':' + v('minute') };
}
const tijdVan = (ms: number): string => lokaal(ms).tijd;

type TelegramDeps = {
  stuur: (userId: string, inhoud: (taal: 'uk' | 'nl' | 'beide') => string, link: string) => Promise<number>;
  koppelingen: (userId: string) => Promise<Array<{ rechten: string[] }>>;
  voorkeuren: typeof meldingVoorkeurenVan;
};
const echt: TelegramDeps = {
  stuur: async (userId, inhoud, link) => {
    const { naarTelegrams } = await import('../telegram-aanmelden/meldingen');
    return naarTelegrams(userId, inhoud, 'gewoon', async (_id, taal) => [[{ url: link, tekst: taal === 'nl' ? 'Briefing openen' : 'Відкрити брифінг' }]]);
  },
  koppelingen: async (userId) => {
    const { koppelingenVanGebruiker } = await import('../telegram-aanmelden/opslag');
    return (await koppelingenVanGebruiker(userId)) as Array<{ rechten: string[] }>;
  },
  voorkeuren: meldingVoorkeurenVan,
};
let tg: TelegramDeps = echt;
/** Alleen voor tests. */
export function zetBriefingDeps(d: Partial<TelegramDeps> | null): void { tg = d ? { ...echt, ...d } : echt; }

type Toestand = { briefing?: Briefing; telegramTitels?: boolean };

/** Stelt de briefing samen (zonder iets te versturen). */
export async function stelSamen(userId: string, regel: RegelRij | null, nu: number): Promise<Briefing> {
  const { datum } = lokaal(nu);
  const blokken: BriefingBlok[] = [];
  const agendaBronnen = (regel?.bronnen || []).filter((b) => b.startsWith('agenda:'));
  let vakken: AgendaVak[] = [];
  if (agendaBronnen.length) {
    const eindeDag = nu + DAG;
    try { vakken = (await agendaVakken(userId, nu - 2 * 3600_000, eindeDag)).filter((v) => agendaBronnen.includes(v.bron) && lokaal(v.start).datum === datum).sort((a, b) => a.start - b.start); }
    catch { vakken = []; }
    blokken.push({ soort: 'agenda', titel: ['Події сьогодні', 'Afspraken vandaag'], items: vakken.slice(0, 20).map((v) => ({ tijd: tijdVan(v.start), tekst: v.titel.slice(0, 120), link: PAI_PAGINA() })) });
    const ov = overlappen(vakken.map((v) => ({ id: v.id, start: v.start, einde: v.einde })));
    blokken.push({ soort: 'overlap', titel: ['Перетини в календарі', 'Overlappingen in de agenda'], items: ov.slice(0, 10).map((o) => {
      const a = vakken.find((v) => v.id === o.a), b = vakken.find((v) => v.id === o.b);
      return { tijd: a ? tijdVan(a.start) : null, tekst: (a?.titel || '').slice(0, 60) + ' ↔ ' + (b?.titel || '').slice(0, 60) + ' (' + o.minuten + ' хв / min)' };
    }) });
  }
  const open = (await lijstVoorstellen(userId, 'wacht-op-eigenaar').catch(() => [])).slice(0, 10);
  blokken.push({ soort: 'voorstellen', titel: ['Пропозиції чекають на вас', 'Voorstellen wachten op u'], items: open.map((v) => ({ tijd: null, tekst: v.titel[0] + ' / ' + v.titel[1], link: PAI_PAGINA() })) });
  const tel = await metGebruiker(userId, async (q) => (await q(
    "SELECT bron, count(*)::int AS n FROM app.melding_ecosysteem_gebeurtenissen WHERE user_id = $1 AND kanaal = 'proactief' AND bron IN ('proactief:prijs-mail', 'proactief:advertenties') AND aangemaakt_op > to_timestamp($2 / 1000.0) GROUP BY bron",
    [userId, nu - DAG])).rows as Array<{ bron: string; n: number }>);
  const n = (b: string) => Number(tel.find((r) => r.bron === b)?.n || 0);
  blokken.push({ soort: 'post', titel: ['Знахідки за добу (лише кількість)', 'Vondsten van het afgelopen etmaal (alleen aantallen)'], items: [
    { tijd: null, tekst: 'Зміни цін: ' + n('proactief:prijs-mail') + ' / Prijswijzigingen: ' + n('proactief:prijs-mail') },
    { tijd: null, tekst: 'Оголошення: ' + n('proactief:advertenties') + ' / Zoekertjes: ' + n('proactief:advertenties') },
  ] });
  return { datum, gegenereerdOp: nu, blokken, telegram: { status: 'niet-gevraagd' } };
}

/** Tekst voor Telegram: standaard alleen aantallen en tijden; titels alleen met «telegramTitels». */
export function telegramTekst(b: Briefing, titels: boolean, taal: 'uk' | 'nl' | 'beide'): string {
  const blok = (s: BriefingBlok['soort']) => b.blokken.find((x) => x.soort === s);
  const agenda = blok('agenda')?.items || [];
  const ov = blok('overlap')?.items.length || 0;
  const vs = blok('voorstellen')?.items.length || 0;
  const post = blok('post')?.items || [];
  const getal = (i: number) => Number(/(\d+)/.exec(post[i]?.tekst || '')?.[1] || 0);
  const [j, m, d] = b.datum.split('-');
  const een = (nl: boolean): string => {
    const r: string[] = [nl ? '☀️ Briefing ' + d + '-' + m + '-' + j : '☀️ Брифінг ' + d + '.' + m + '.' + j];
    r.push((nl ? 'Afspraken vandaag: ' : 'Події сьогодні: ') + agenda.length + (agenda[0]?.tijd ? (nl ? ' (eerste om ' : ' (перша о ') + agenda[0].tijd + ')' : ''));
    if (titels) for (const a of agenda.slice(0, 8)) r.push('• ' + (a.tijd || '') + ' ' + a.tekst);
    r.push((nl ? 'Overlappingen: ' : 'Перетини: ') + ov);
    r.push((nl ? 'Voorstellen wachten: ' : 'Пропозицій чекає: ') + vs);
    r.push((nl ? 'Prijswijzigingen: ' : 'Зміни цін: ') + getal(0) + (nl ? ' · zoekertjes: ' : ' · оголошення: ') + getal(1));
    return r.join('\n');
  };
  return taal === 'nl' ? een(true) : taal === 'uk' ? een(false) : een(false) + '\n\n' + een(true);
}

/** Probeert de briefing naar Telegram te sturen, met de stille uren en de rechten van de koppeling. */
export async function naarTelegram(userId: string, b: Briefing, i: Instelling, vlaggen: Record<ProactiefVlag, boolean>, nu: number): Promise<TelegramUitkomst> {
  if (!vlaggen[PROACTIEF_VLAG_BRIEFING_TELEGRAM] || !(await telegramV2Aan(userId))) return { status: 'overgeslagen', reden: 'vlag-uit' };
  const k = await tg.koppelingen(userId).catch(() => []);
  if (!k.length) return { status: 'overgeslagen', reden: 'geen-chat' };
  if (!k.some((x) => (x.rechten || []).includes('meldingen'))) return { status: 'overgeslagen', reden: 'geen-recht' };
  const tot = stilTot((await tg.voorkeuren(userId))?.stil, new Date(nu));
  if (tot) return { status: 'uitgesteld', reden: 'stille-uren', tot };
  const chats = await tg.stuur(userId, (taal) => telegramTekst(b, i.telegramTitels === true, taal), PAI_PAGINA()).catch(() => 0);
  return chats ? { status: 'verstuurd', chats } : { status: 'overgeslagen', reden: 'geen-chat' };
}

const briefingRegel = async (q: Q, userId: string): Promise<RegelRij | null> => (await regelsVan(q, userId)).find((r) => r.soort === 'ochtend-briefing') || null;
const bewaar = (q: Q, userId: string, regel: RegelRij, toestand: Toestand) =>
  q('UPDATE app.proactief_regel SET toestand = $3::jsonb, laatst_op = now() WHERE user_id = $1 AND id = $2', [userId, regel.id, JSON.stringify(toestand)]);

async function kaart(userId: string, b: Briefing, regelId: string): Promise<void> {
  const ag = b.blokken.find((x) => x.soort === 'agenda')?.items.length || 0;
  const vs = b.blokken.find((x) => x.soort === 'voorstellen')?.items.length || 0;
  const t: Tweetalig = ['Брифінг: подій ' + ag + ', пропозицій ' + vs, 'Briefing: afspraken ' + ag + ', voorstellen ' + vs];
  await schrijfInzicht(userId, { soort: 'briefing', sleutel: b.datum, regelId, knoppen: false, bronLink: PAI_PAGINA(), titel: t, bericht: t,
    uitleg: ['Ранковий брифінг асистента. Деталі — на сторінці асистента.', 'Ochtendbriefing van de assistent. Details op de pagina van de assistent.'] });
}

/** De haak van de ronde: maakt de briefing van vandaag (één keer) en verstuurt een uitgestelde Telegram-briefing na de stilte. */
export async function briefingRonde(userId: string, i: Instelling, vlaggen: Record<ProactiefVlag, boolean>, nu: number): Promise<boolean> {
  if (!vlaggen[PROACTIEF_VLAG_BRIEFING] || !i.briefingTijd) return false;
  const { datum, tijd } = lokaal(nu);
  const stand = await metGebruiker(userId, async (q) => ({ regel: await briefingRegel(q, userId) }));
  const regel = stand.regel;
  if (!regel || !regel.aan) return false;
  const toestand = (regel.toestand || {}) as Toestand;
  const vandaag = toestand.briefing?.datum === datum ? toestand.briefing : null;
  if (vandaag) {
    // Alleen nog iets te doen als Telegram uitgesteld was en de stilte voorbij is.
    if (vandaag.telegram.status !== 'uitgesteld' || vandaag.telegram.tot > nu) return false;
    const t = await naarTelegram(userId, vandaag, i, vlaggen, nu);
    const nieuw = { ...vandaag, telegram: t };
    await metGebruiker(userId, (q) => bewaar(q, userId, regel, { ...toestand, briefing: nieuw }));
    if (t.status === 'verstuurd') await schrijfJournaal(null, userId, { soort: 'telegram', regelId: regel.id, aantal: t.chats, samenvatting: ['Брифінг надіслано в Telegram після тихих годин (чатів: ' + t.chats + ').', 'Briefing na de stille uren naar Telegram gestuurd (chats: ' + t.chats + ').'] });
    return true;
  }
  if (tijd < i.briefingTijd) return false;
  const b = await stelSamen(userId, regel, nu);
  b.telegram = await naarTelegram(userId, b, i, vlaggen, nu);
  await metGebruiker(userId, async (q) => {
    await bewaar(q, userId, regel, { ...toestand, briefing: b });
    await q('UPDATE app.proactief_instelling SET laatste_briefing = $2::date WHERE user_id = $1', [userId, datum]);
  });
  await kaart(userId, b, regel.id);
  const tgTekst: Tweetalig = b.telegram.status === 'verstuurd' ? ['надіслано в Telegram (' + b.telegram.chats + ')', 'naar Telegram gestuurd (' + b.telegram.chats + ')']
    : b.telegram.status === 'uitgesteld' ? ['Telegram відкладено до кінця тихих годин', 'Telegram uitgesteld tot het einde van de stille uren']
    : b.telegram.status === 'overgeslagen' ? ['Telegram пропущено (' + b.telegram.reden + ')', 'Telegram overgeslagen (' + b.telegram.reden + ')'] : ['без Telegram', 'zonder Telegram'];
  await schrijfJournaal(null, userId, { soort: b.telegram.status === 'verstuurd' ? 'telegram' : 'controle', regelId: regel.id, samenvatting: ['Брифінг на ' + datum + ' готовий; ' + tgTekst[0] + '.', 'Briefing voor ' + datum + ' klaar; ' + tgTekst[1] + '.'] });
  return true;
}

/** Route «briefing»: de briefing van vandaag (bewaard of nu samengesteld, zonder iets te versturen) of een eerder bewaarde. */
export async function briefingVoorRoute(userId: string, datum: unknown, nu: number): Promise<Briefing | null> {
  const vandaag = lokaal(nu).datum;
  if (datum !== undefined && (typeof datum !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(datum))) return null;
  const regel = await metGebruiker(userId, (q) => briefingRegel(q, userId));
  const bewaard = ((regel?.toestand || {}) as Toestand).briefing;
  if (bewaard && (datum === undefined || bewaard.datum === datum)) return bewaard;
  if (datum !== undefined && datum !== vandaag) return null;
  return stelSamen(userId, regel, nu);
}

registreerBriefingHaak(briefingRonde);
registreerHandlers({
  briefing: async (v) => {
    if (!(await vlaggenVoor(v.userId))[PROACTIEF_VLAG_BRIEFING]) fout('PROACTIEF_VLAG_UIT', 'briefing');
    const b = await briefingVoorRoute(v.userId, v.b.datum, nuNu());
    if (!b) fout('PROACTIEF_INVOER_ONGELDIG');
    return { briefing: b };
  },
});
