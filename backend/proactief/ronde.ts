// PROACTIEF-002 (10.12.2026) — de ronde van de Proactieve AI-assistent (cron «proactief-ronde», elke 15 minuten).
// • Weigert zonder gescheiden databaserollen (appRolActief): dan leest of schrijft de assistent NIETS (alleen een regel in het
//   serverlog en de audit, want het journaal vraagt zelf de app-rol).
// • Hoogstens «limiet» mensen met werk per run; een fout bij één mens, regel of bron stopt de rest niet.
// • Elke mens in een eigen verzoekcontext (inGebruikersContext) en elke lees/schrijf via metGebruiker (RLS van die mens).
// • Wizard niet afgerond → niets gelezen; hoogstens één keer per dag «пропущено: майстер не завершено» in het journaal.
// • Idempotent: gezien-sleutels (hash) per regel en de externe sleutel van de melding voorkomen dubbele inzichten.
// • Gekozen motor niet bruikbaar (geen toestemming, sleutel weg, Ollama weg) → NOOIT stil een andere motor: de regel stopt,
//   journaal + melding «потрібна ваша дія».
import { auditToevoegen } from '../../server/platform/audit';
import { ProactiefFout, inGebruikersContext, metGebruiker, nu as nuNu, rollenGescheiden, vlaggenVoor, type Q } from './poort';
import { leesInstelling } from './instellen';
import { regelsVan, type RegelRij } from './opslag';
import { schrijfJournaal } from './journaal';
import { getSettings } from '../ai-toestemmingen';
import { actieveToestemming } from './toestemming';
import { regelsMotor } from './motor-regels';
import { MotorNietBruikbaar, ollamaMotor } from './motor-ollama';
import { externMotor } from './motor-extern';
import { mailKoppen, type MailKop } from './bronnen-mail';
import { agendaVakken, type AgendaVak } from './bronnen-agenda';
import { bedragenInVolgorde, isPrijsOnderwerp, leverancierVan, verschilProcent } from './prijs-herkenning';
import { analyseerAdvertentie } from './advertentie-herkenning';
import { korteHash, schrijfInzicht } from './inzichten';
import { regelNaam, stopRegel, vlagVanRegel } from './regels';
import { INTERNE_STATUS_TEKST, REGEL_ADVERTENTIE, type AdvertentieCriteria, type InterneMotorStatus } from './aanvulling';
import { PROACTIEF_VLAG, type AnalyseMotor, type Instelling, type ProactiefVlag, type Tweetalig } from '../../shared/proactief/model';
import type { RondeUitslag } from '../../shared/proactief/contract';
import type { AiAanbiederId } from '../../shared/ai-aanbieders';

const DAG = 86_400_000;
const GEZIEN_MAX = 400;
const EERSTE_TERUGBLIK = 2 * DAG;

// ------------------------------------------------------------------------------------------------ haken (stap 5 en 6)
export type OverlapHaak = (q: Q, userId: string, regel: RegelRij, paar: { a: AgendaVak; b: AgendaVak; minuten: number }, alle: AgendaVak[], nu: number)
  => Promise<{ id: string; hash: string; verlooptOp: number; automatisch: boolean } | null>;
export type BriefingHaak = (userId: string, instelling: Instelling, vlaggen: Record<ProactiefVlag, boolean>, nu: number) => Promise<boolean>;
let overlapHaak: OverlapHaak | null = null;
let briefingHaak: BriefingHaak | null = null;
export function registreerOverlapHaak(h: OverlapHaak | null): void { overlapHaak = h; }
export function registreerBriefingHaak(h: BriefingHaak | null): void { briefingHaak = h; }

// ------------------------------------------------------------------------------------------------ motor
type Aanroep = { aanbieder: AiAanbiederId; ok: boolean };
/** De motor die de mens koos — nooit een andere. Agenda en zoekertjes zijn bij elke motor deterministisch (gegevensminimalisatie). */
export function motorVoor(userId: string, i: Instelling, extraWoorden: readonly string[], aanroepen: Aanroep[], nu: number): AnalyseMotor {
  if (i.motor === 'ollama') return ollamaMotor(userId);
  if (i.motor === 'extern') {
    return externMotor(userId, i.externAanbieder,
      () => metGebruiker(userId, async (q) => !!(await actieveToestemming(q, userId, 'analyse', 'analyse.extern', nu))),
      async (aanbieder, ok) => { aanroepen.push({ aanbieder, ok }); });
  }
  return regelsMotor(extraWoorden);
}

async function meldExternAanroepen(q: Q, userId: string, regelId: string, aanroepen: Aanroep[]): Promise<void> {
  if (!aanroepen.length) return;
  const per = new Map<string, { ok: number; mis: number }>();
  for (const a of aanroepen) { const t = per.get(a.aanbieder) ?? { ok: 0, mis: 0 }; if (a.ok) t.ok++; else t.mis++; per.set(a.aanbieder, t); }
  for (const [aanbieder, t] of per) {
    await schrijfJournaal(q, userId, { soort: 'controle', regelId, aantal: t.ok + t.mis, samenvatting: [
      'Запити до зовнішнього AI (' + aanbieder + '): ' + (t.ok + t.mis) + ', вдалих ' + t.ok + '. Передано лише тему, домен відправника й суми, без адрес і тексту.',
      'Verzoeken naar externe AI (' + aanbieder + '): ' + (t.ok + t.mis) + ', gelukt ' + t.ok + '. Alleen onderwerp, afzenderdomein en bedragen, zonder adressen of tekst.'] });
    // Activiteitenlog (beheerjournaal) — zonder inhoud.
    await auditToevoegen({ ownerId: userId, actorId: userId, action: 'owner.proactief.extern.aanroep', type: 'ai', result: t.mis ? 'gedeeltelijk' : 'ok', details: { aanbieder, aantal: t.ok + t.mis, gelukt: t.ok, regelId } }).catch(() => undefined);
  }
}

// ------------------------------------------------------------------------------------------------ één regel
type Toestand = { gezien?: string[]; prijzen?: Record<string, { waarde: number; valuta: string }> };
const gezienToevoegen = (t: Toestand, h: string) => { t.gezien = [...(t.gezien || []).filter((x) => x !== h), h].slice(-GEZIEN_MAX); };

async function koppenVan(q: Q, userId: string, regel: RegelRij, nu: number, fouten: { n: number }): Promise<Array<MailKop & { bron: string }>> {
  const uit: Array<MailKop & { bron: string }> = [];
  const sinds = (regel.laatstOp ?? nu - EERSTE_TERUGBLIK) - 3600_000;
  for (const bron of regel.bronnen) {
    if (!(await actieveToestemming(q, userId, bron, 'lezen.koppen', nu))) {
      fouten.n++;
      await schrijfJournaal(q, userId, { soort: 'fout', regelId: regel.id, samenvatting: ['Джерело пропущено: немає чинного дозволу на читання заголовків.', 'Bron overgeslagen: geen geldige toestemming om koppen te lezen.'] });
      continue;
    }
    try { for (const k of await mailKoppen(userId, bron, sinds)) uit.push({ ...k, bron }); }
    catch { fouten.n++; await schrijfJournaal(q, userId, { soort: 'fout', regelId: regel.id, samenvatting: ['Не вдалося прочитати поштову скриньку; спробую в наступному обході.', 'Postbus kon niet gelezen worden; volgende ronde opnieuw.'] }); }
  }
  return uit;
}

export async function voerRegelUit(userId: string, regel: RegelRij, i: Instelling, nu = nuNu()): Promise<RondeUitslag> {
  const start = Date.now();
  const uit: RondeUitslag = { gecontroleerd: 0, gevonden: 0, voorstellen: 0, fouten: 0, motor: i.motor ?? 'regels', duurMs: 0 };
  const aanroepen: Aanroep[] = [];
  const crit = regel.criteria as Record<string, unknown>;
  const trefwoorden = Array.isArray(crit.trefwoorden) ? (crit.trefwoorden as string[]) : [];
  const motor = motorVoor(userId, i, trefwoorden, aanroepen, nu);
  const toestand: Toestand = { ...(regel.toestand as Toestand) };
  const fouten = { n: 0 };
  const naam = regelNaam(regel.soort);
  let motorFout: InterneMotorStatus | 'antwoord-ongeldig' | 'fout' | null = null;

  await metGebruiker(userId, async (q) => {
    if (regel.soort === 'prijs-mail') {
      const min = typeof crit.minVerschilProcent === 'number' ? crit.minVerschilProcent : 0;
      for (const k of await koppenVan(q, userId, regel, nu, fouten)) {
        const h = korteHash(k.bron, k.id);
        if ((toestand.gezien || []).includes(h)) continue;
        uit.gecontroleerd++;
        if (!isPrijsOnderwerp(k.onderwerp, trefwoorden)) { gezienToevoegen(toestand, h); continue; }
        const bedragen = bedragenInVolgorde(k.onderwerp + ' ' + (k.begin || ''));
        if (!bedragen.length) { gezienToevoegen(toestand, h); continue; }
        const lev = leverancierVan(k.afzenderDomein);
        const vorig = toestand.prijzen?.[lev];
        let a;
        try { a = await motor.analyseer({ soort: 'prijs-mail', onderwerp: k.onderwerp, afzenderDomein: k.afzenderDomein, datum: k.datum, bedragen, ...(vorig ? { vorigBedrag: vorig } : {}) }); }
        catch (e) { motorFout = e instanceof MotorNietBruikbaar ? e.status : 'fout'; break; }
        gezienToevoegen(toestand, h);
        if (a.soort !== 'prijs-mail') continue;
        if (a.nieuw != null) toestand.prijzen = { ...(toestand.prijzen || {}), [lev]: { waarde: a.nieuw, valuta: a.valuta || bedragen[0].valuta } };
        if (!a.gewijzigd || a.oud == null || a.nieuw == null) continue;
        const pct = verschilProcent(a.oud, a.nieuw);
        if (Math.abs(pct) < min) continue;
        uit.gevonden++;
        const v = a.valuta || 'EUR';
        const omhoog = a.nieuw > a.oud;
        const bedrag = (x: number) => x.toFixed(2).replace('.', ',') + ' ' + v;
        await schrijfInzicht(userId, {
          soort: 'prijs-mail', sleutel: h, regelId: regel.id, ernst: omhoog ? 'waarschuwing' : 'info', bronLink: '/mail',
          titel: [lev + ': ціна ' + (omhoog ? 'зросла' : 'знизилася') + ' на ' + Math.abs(pct).toFixed(1) + '%', lev + ': prijs ' + (omhoog ? 'gestegen' : 'gedaald') + ' met ' + Math.abs(pct).toFixed(1) + '%'],
          bericht: ['Було ' + bedrag(a.oud) + ', тепер ' + bedrag(a.nieuw) + '.', 'Was ' + bedrag(a.oud) + ', nu ' + bedrag(a.nieuw) + '.'],
          uitleg: [
            'Помічено в листі від ' + k.afzenderDomein + ' (' + uit.motor + '). ' + (omhoog ? 'Якщо підвищення вас не влаштовує, перевірте умови договору або пошукайте дешевшу пропозицію.' : 'Ціна знизилася: нічого робити не треба.'),
            'Gezien in een e-mail van ' + k.afzenderDomein + ' (' + uit.motor + '). ' + (omhoog ? 'Bent u het niet eens met de verhoging, bekijk dan de voorwaarden of zoek een goedkoper aanbod.' : 'De prijs is gedaald: u hoeft niets te doen.')],
        });
      }
    } else if (regel.soort === REGEL_ADVERTENTIE) {
      const c = crit as AdvertentieCriteria;
      for (const k of await koppenVan(q, userId, regel, nu, fouten)) {
        const h = korteHash(k.bron, k.id);
        if ((toestand.gezien || []).includes(h)) continue;
        uit.gecontroleerd++;
        gezienToevoegen(toestand, h);
        const a = analyseerAdvertentie({ onderwerp: k.onderwerp, afzenderDomein: k.afzenderDomein, datum: k.datum, begin: k.begin }, c);
        if (!a.treffer) continue;
        uit.gevonden++;
        const prijs = a.prijs ? ' · ' + a.prijs.waarde.toLocaleString('nl-BE') + ' ' + a.prijs.valuta : '';
        await schrijfInzicht(userId, {
          soort: REGEL_ADVERTENTIE, sleutel: h, regelId: regel.id, bronLink: '/mail',
          titel: ['Нове оголошення: ' + (a.platformNaam || k.afzenderDomein) + prijs, 'Nieuw zoekertje: ' + (a.platformNaam || k.afzenderDomein) + prijs],
          bericht: [k.onderwerp.slice(0, 200), k.onderwerp.slice(0, 200)],
          uitleg: [
            'Лист-сповіщення від ' + (a.platformNaam || k.afzenderDomein) + ' відповідає вашим критеріям' + (a.woorden.length ? ' (' + a.woorden.join(', ') + ')' : '') + '. Відкрийте лист, щоб побачити оголошення.',
            'Een melding van ' + (a.platformNaam || k.afzenderDomein) + ' past bij uw criteria' + (a.woorden.length ? ' (' + a.woorden.join(', ') + ')' : '') + '. Open de e-mail om het zoekertje te zien.'],
        });
      }
    } else if (regel.soort === 'agenda-overlap') {
      const dagen = typeof crit.vensterDagen === 'number' ? crit.vensterDagen : 7;
      let vakken: AgendaVak[] = [];
      try { vakken = (await agendaVakken(userId, nu, nu + dagen * DAG)).filter((v) => regel.bronnen.includes(v.bron)); }
      catch { fouten.n++; }
      uit.gecontroleerd = vakken.length;
      let a;
      try { a = await motor.analyseer({ soort: 'agenda-overlap', gebeurtenissen: vakken.map((v) => ({ id: v.id, start: v.start, einde: v.einde })) }); }
      catch (e) { motorFout = e instanceof MotorNietBruikbaar ? e.status : 'fout'; a = null; }
      if (a && a.soort === 'agenda-overlap') {
        for (const o of a.overlappen) {
          const va = vakken.find((v) => v.id === o.a), vb = vakken.find((v) => v.id === o.b);
          if (!va || !vb) continue;
          const h = korteHash('overlap', va.id, va.start, vb.id, vb.start);
          if ((toestand.gezien || []).includes(h)) continue;
          gezienToevoegen(toestand, h);
          uit.gevonden++;
          let voorstel: Awaited<ReturnType<OverlapHaak>> = null;
          if (overlapHaak) {
            try { voorstel = await overlapHaak(q, userId, regel, { a: va, b: vb, minuten: o.minuten }, vakken, nu); }
            catch { fouten.n++; }
          }
          if (voorstel) uit.voorstellen++;
          const tijd = (t: number) => new Intl.DateTimeFormat('nl-BE', { timeZone: 'Europe/Brussels', weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(t);
          await schrijfInzicht(userId, {
            soort: 'agenda-overlap', sleutel: h, regelId: regel.id, ernst: 'waarschuwing', bronLink: '/agenda',
            voorstel: voorstel && !voorstel.automatisch ? voorstel : null,
            titel: ['Перетин у календарі: ' + o.minuten + ' хв', 'Overlap in de agenda: ' + o.minuten + ' min'],
            bericht: ['«' + va.titel + '» (' + tijd(va.start) + ') і «' + vb.titel + '» (' + tijd(vb.start) + ') перетинаються.', '«' + va.titel + '» (' + tijd(va.start) + ') en «' + vb.titel + '» (' + tijd(vb.start) + ') overlappen.'],
            uitleg: voorstel
              ? (voorstel.automatisch
                ? ['Ви дали дозвіл переносити події, тож асистент сам переніс одну подію на вільний час. Це можна скасувати в журналі.', 'U gaf toestemming om afspraken te verplaatsen; de assistent verplaatste er zelf één naar een vrij moment. Dat kan ongedaan worden gemaakt in het journaal.']
                : ['Асистент знайшов вільний час і пропонує перенести одну подію. Нічого не зміниться, поки ви не схвалите.', 'De assistent vond een vrij moment en stelt voor één afspraak te verplaatsen. Er verandert niets tot u goedkeurt.'])
              : ['Дві події в той самий час. Перенесіть одну з них або відмовтеся від однієї.', 'Twee afspraken op hetzelfde moment. Verplaats er één of zeg er één af.'],
          });
        }
      }
    }
    // ochtend-briefing: alleen de aan/uit-schakelaar; de briefing zelf maakt de briefinghaak (briefing.ts).

    await meldExternAanroepen(q, userId, regel.id, aanroepen);
    uit.fouten = fouten.n;
    await q('UPDATE app.proactief_regel SET toestand = $3::jsonb, laatst_op = to_timestamp($4 / 1000.0), volgende_op = CASE WHEN aan THEN to_timestamp($4 / 1000.0) + make_interval(mins => interval_min) ELSE NULL END WHERE user_id = $1 AND id = $2',
      [userId, regel.id, JSON.stringify(toestand), nu]);
    if (regel.soort !== 'ochtend-briefing') {
      await schrijfJournaal(q, userId, { soort: uit.gevonden ? 'vondst' : 'controle', regelId: regel.id, aantal: uit.gecontroleerd, samenvatting: [
        '«' + naam[0] + '»: перевірено ' + uit.gecontroleerd + ', знайдено ' + uit.gevonden + (uit.voorstellen ? ', пропозицій ' + uit.voorstellen : '') + (uit.fouten ? ', помилок ' + uit.fouten : '') + '.',
        '«' + naam[1] + '»: gecontroleerd ' + uit.gecontroleerd + ', gevonden ' + uit.gevonden + (uit.voorstellen ? ', voorstellen ' + uit.voorstellen : '') + (uit.fouten ? ', fouten ' + uit.fouten : '') + '.'] });
    }
    if (motorFout === 'limiet') {
      // Daglimiet van de gedeelde motor: GEEN stop en geen andere motor; alleen een eerlijke regel in het journaal, morgen verder.
      await schrijfJournaal(q, userId, { soort: 'fout', regelId: regel.id, samenvatting: [...INTERNE_STATUS_TEKST.limiet] as unknown as Tweetalig });
    } else if (motorFout) {
      const code = motorFout as string;
      const tekst: Tweetalig = (INTERNE_STATUS_TEKST as Record<string, Tweetalig>)[code] ?? ['Рушій аналізу відповів неправильно.', 'De analysemotor gaf een ongeldig antwoord.'];
      await stopRegel(q, userId, regel.id, ['рушій аналізу недоступний (' + tekst[0] + '). Інший рушій не підставлено. Відкрийте налаштування асистента.', 'de analysemotor is niet bruikbaar (' + tekst[1] + '). Er is geen andere motor ingezet. Open de instellingen van de assistent.']);
    }
  });

  if (motorFout && motorFout !== 'limiet') {
    uit.fouten++;
    await schrijfInzicht(userId, {
      soort: 'motor', sleutel: korteHash(regel.id, motorFout, new Date(nu).toISOString().slice(0, 10)), regelId: regel.id, ernst: 'waarschuwing', knoppen: false, bronLink: '/proactief',
      titel: ['Потрібна ваша дія: правило «' + naam[0] + '» зупинено', 'Uw actie nodig: regel «' + naam[1] + '» gestopt'],
      bericht: ['Вибраний рушій аналізу зараз недоступний.', 'De gekozen analysemotor is nu niet bruikbaar.'],
      uitleg: ['Асистент не перемикається мовчки на інший рушій. Перевірте стан рушія в налаштуваннях асистента, тоді знову увімкніть правило.', 'De assistent schakelt nooit stil over op een andere motor. Bekijk de status van de motor in de instellingen en zet de regel daarna weer aan.'],
    });
  }
  uit.duurMs = Date.now() - start;
  return uit;
}

// ------------------------------------------------------------------------------------------------ één mens
/** true = er was werk (telt voor de limiet). */
export async function rondeVoorGebruiker(userId: string, vlaggen: Record<ProactiefVlag, boolean>, nu = nuNu()): Promise<boolean> {
  const stand = await metGebruiker(userId, async (q) => {
    const rij = (await q('SELECT ingesteld_op, wizard_gemeld_op FROM app.proactief_instelling WHERE user_id = $1', [userId])).rows[0];
    if (!rij) return { klaar: false, i: null as Instelling | null, regels: [] as RegelRij[] };
    if (rij.ingesteld_op == null) {
      const gemeld = rij.wizard_gemeld_op ? new Date(rij.wizard_gemeld_op).getTime() : 0;
      if (nu - gemeld >= DAG) {
        await q('UPDATE app.proactief_instelling SET wizard_gemeld_op = to_timestamp($2 / 1000.0) WHERE user_id = $1', [userId, nu]);
        await schrijfJournaal(q, userId, { soort: 'controle', samenvatting: ['Пропущено: перше налаштування не завершено, тому асистент нічого не читає.', 'Overgeslagen: de eerste inrichting is niet afgerond, dus de assistent leest niets.'] });
      }
      return { klaar: false, i: null, regels: [] };
    }
    // «Стоп» / blokkeren (app.user_ai_settings.blocked_at, dezelfde stand als voor elke AI op de site): ПАІ leest en doet niets.
    if ((await getSettings(userId)).blocked_at) return { klaar: false, i: null, regels: [] };
    const i = await leesInstelling(q, userId);
    const regels = (await regelsVan(q, userId)).filter((r) => r.aan && (r.volgendeOp == null || r.volgendeOp <= nu) && vlaggen[vlagVanRegel(r.soort)]);
    return { klaar: true, i, regels };
  });
  if (!stand.klaar || !stand.i) return false;
  let werk = false;
  for (const r of stand.regels) {
    if (r.soort === 'ochtend-briefing') continue;
    werk = true;
    try { await voerRegelUit(userId, r, stand.i, nu); }
    catch (e) { console.error('[proactief] regel mislukt:', e instanceof ProactiefFout ? e.code : (e as Error)?.message || 'fout'); }
  }
  if (briefingHaak) {
    try { if (await briefingHaak(userId, stand.i, vlaggen, nu)) werk = true; }
    catch (e) { console.error('[proactief] briefing mislukt:', (e as Error)?.message || 'fout'); }
  }
  return werk;
}

// ------------------------------------------------------------------------------------------------ cron
export type RondeTotaal = { ok: boolean; reden?: string; bekeken: number; metWerk: number; fouten: number };
let rollenGemeldOp = 0;

export async function proactiefRonde(limiet: number, nu = nuNu(), lijst?: () => Promise<string[]>): Promise<RondeTotaal> {
  if (!rollenGescheiden()) {
    if (nu - rollenGemeldOp > DAG) {
      rollenGemeldOp = nu;
      console.warn('[proactief] ronde geweigerd: databaserollen niet gescheiden (DATABASE_URL_APP ontbreekt of is gelijk aan de systeemrol). De assistent werkt niet onder een rol met BYPASSRLS.');
      await auditToevoegen({ ownerId: null, actorId: null, action: 'owner.proactief.ronde.geweigerd', type: 'ai', result: 'geweigerd', details: { reden: 'rollen' } }).catch(() => undefined);
    }
    return { ok: false, reden: 'rollen', bekeken: 0, metWerk: 0, fouten: 0 };
  }
  const { kandidaten } = await import('./kandidaten');
  const ids = lijst ? await lijst() : await kandidaten(limiet * 8);
  const t: RondeTotaal = { ok: true, bekeken: 0, metWerk: 0, fouten: 0 };
  for (const userId of ids) {
    if (t.metWerk >= limiet) break;
    t.bekeken++;
    try {
      const vlaggen = await vlaggenVoor(userId);
      if (!vlaggen[PROACTIEF_VLAG]) continue;
      if (await inGebruikersContext(userId, () => rondeVoorGebruiker(userId, vlaggen, nu))) t.metWerk++;
    } catch (e) {
      t.fouten++;
      console.error('[proactief] ronde voor één account mislukt:', e instanceof ProactiefFout ? e.code : (e as Error)?.message || 'fout');
    }
  }
  return t;
}

/** Handler voor cron.json («proactief-ronde»). */
export async function proactiefCron(event: Record<string, unknown> = {}): Promise<{ statusCode: number; body: string }> {
  const payload = (event.payload && typeof event.payload === 'object' ? event.payload : {}) as Record<string, unknown>;
  const limiet = Math.max(1, Math.min(200, Number(payload.limiet ?? 25) || 25));
  const uit = await proactiefRonde(limiet);
  return { statusCode: 200, body: JSON.stringify(uit) };
}
