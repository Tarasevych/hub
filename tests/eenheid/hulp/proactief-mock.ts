// PROACTIEF-003 (10.12.2026) — macket van de server van de Proactieve AI-assistent, in het geheugen, met VERZONNEN gegevens.
// Zelfde routes en vormen als shared/proactief/contract.ts (+ motor/status en de advertentieregel, zie proactief-client.ts).
// Alleen voor tests en schermafdrukken (tests/eenheid/hulp); nooit in src/ en nooit in de productiebouw. De server heeft deze routes echt
// (backend/proactief); de proefserver volgt het echte contract (voorstellen met bevestigingId, gegevens/wissen, Telegram via naarTelegrams, geen recht kanaal.telegram).
// Ook de fouten zijn er (PROACTIEF_INSTELLEN_NODIG, STEP_UP_STRONG_REQUIRED, PROACTIEF_MOTOR_NIET_BESCHIKBAAR …), zodat elk scherm
// elke toestand kan tonen. Een verse bevestiging van de aanmelding wordt nagebootst met bevestigStapOp().
import {
  LEGE_INSTELLING, PROACTIEF_FOUTEN, RECHT_INFO, WIZARD_STAPPEN, afrondenBlokkade, isRecht, isTermijn, rechtPastBijBron,
  toestemmingStand, verlooptOpVan, voorstelIsAfgerond,
  type Instelling, type MotorBeschikbaarheid, type MotorId, type ProactiefFoutCode, type WizardStap,
} from '../../../shared/proactief/model';
import { motorInfoMet, toestemmingUitleg } from '../../../shared/proactief/teksten';
import type {
  Briefing, JournaalRij, OverzichtUit, ProactiefBron, ProactiefRegel, ProactiefToestemming, Voorstel,
} from '../../../shared/proactief/contract';
import type { MotorStatus } from '../../../shared/proactief/model';

export class MacketFout extends Error {
  readonly code: ProactiefFoutCode;
  readonly status: number;
  constructor(code: ProactiefFoutCode) { super(code); this.code = code; this.status = PROACTIEF_FOUTEN[code]; }
}
const fout = (code: ProactiefFoutCode): never => { throw new MacketFout(code); };

const HEX = '0123456789abcdef';
const hashVan = (s: string): string => { let h = 2166136261; let uit = ''; for (let r = 0; r < 8; r++) { for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i) ^ r, 16777619) >>> 0; for (let j = 0; j < 8; j++) uit += HEX[(h >>> (j * 4)) & 15]; } return uit; };

export type MacketOpties = { nu?: () => number; wizardKlaar?: boolean; stapOpNodig?: boolean };

export function maakProactiefMacket(opties: MacketOpties = {}) {
  const nu = opties.nu ?? (() => Date.now());
  let teller = 0;
  const id = (k: string) => k + '-' + (++teller).toString(36);
  let stapOpTot = opties.stapOpNodig === false ? Number.MAX_SAFE_INTEGER : 0;

  const beschikbaarheid: Record<MotorId, MotorBeschikbaarheid> = { regels: 'beschikbaar', ollama: 'niet-ingericht', extern: 'beschikbaar' };
  const statussen: MotorStatus[] = [
    { motor: 'regels', code: 'werkt', instellenPad: null, gecontroleerdOp: nu() },
    { motor: 'ollama', code: 'model-ontbreekt', detail: ['На вашій Ollama немає моделі llama3.2:3b.', 'Op uw Ollama staat het model llama3.2:3b niet.'], instellenPad: '/agents#technisch', gecontroleerdOp: nu() },
    { motor: 'extern', code: 'werkt', instellenPad: '/agents#ai', gecontroleerdOp: nu() },
  ];
  const bronnen: ProactiefBron[] = [
    { id: 'mail:voorbeeld-gmail', soort: 'mail', label: 'post@voorbeeld.be', bruikbaar: true },
    { id: 'mail:voorbeeld-imap', soort: 'mail', label: 'werk@voorbeeld.nl', bruikbaar: false, reden: ['Пароль IMAP більше не підходить.', 'Het IMAP-wachtwoord klopt niet meer.'] },
    { id: 'agenda:voorbeeld-google', soort: 'agenda', label: 'Google-календар (voorbeeld)', bruikbaar: true },
    { id: 'telegram', soort: 'telegram', label: 'Telegram', bruikbaar: true },
    { id: 'analyse', soort: 'analyse', label: 'Зовнішній AI / Externe AI', bruikbaar: true },
  ];
  let instelling: Instelling = opties.wizardKlaar
    ? { ...LEGE_INSTELLING, ingesteldOp: nu(), motor: 'regels', briefingTijd: '07:00', bijgewerkt: nu() }
    : { ...LEGE_INSTELLING };
  const regels: (Omit<ProactiefRegel, 'soort'> & { soort: string })[] = [
    { id: 'regel-prijs', soort: 'prijs-mail', aan: !!opties.wizardKlaar, bronnen: ['mail:voorbeeld-gmail'], criteria: { minVerschilProcent: 0 }, intervalMin: 60, laatstOp: nu() - 20 * 60_000, volgendeOp: nu() + 40 * 60_000, gestoptOp: null, aangemaakt: nu() - 86_400_000 },
    { id: 'regel-agenda', soort: 'agenda-overlap', aan: !!opties.wizardKlaar, bronnen: ['agenda:voorbeeld-google'], criteria: { vensterDagen: 7 }, intervalMin: 30, laatstOp: nu() - 5 * 60_000, volgendeOp: nu() + 25 * 60_000, gestoptOp: null, aangemaakt: nu() - 86_400_000 },
    { id: 'regel-briefing', soort: 'ochtend-briefing', aan: !!opties.wizardKlaar, bronnen: ['agenda:voorbeeld-google', 'mail:voorbeeld-gmail'], criteria: {}, intervalMin: 1440, laatstOp: null, volgendeOp: null, gestoptOp: null, aangemaakt: nu() - 86_400_000 },
  ];
  const toestemmingen: ProactiefToestemming[] = [];
  const journaal: JournaalRij[] = [];
  const voorstellen: Voorstel[] = [];

  const log = (soort: JournaalRij['soort'], s: readonly [string, string], extra: Partial<JournaalRij> = {}) => {
    journaal.unshift({ id: id('j'), proactiefId: null, regelId: null, soort, samenvatting: s, aantal: 1, gebeurtenisId: null, voorstelId: null, op: nu(), toestemmingId: null, terugdraaibaar: false, ...extra });
  };
  const maakVoorstel = (v: Omit<Voorstel, 'id' | 'bevestigingId' | 'hash' | 'aangemaakt' | 'verlooptOp' | 'besloten' | 'status'>) => {
    const vid = id('v');
    const rij: Voorstel = { ...v, id: vid, bevestigingId: vid, status: 'wacht-op-eigenaar', hash: hashVan(vid + JSON.stringify(v.details)), aangemaakt: nu(), verlooptOp: nu() + 7 * 86_400_000, besloten: null };
    voorstellen.unshift(rij);
    log('voorstel', v.titel, { regelId: v.regelId, voorstelId: vid, gebeurtenisId: v.gebeurtenisId });
    return rij;
  };
  // Verzonnen geschiedenis, zodat journaal en kaarten iets tonen.
  log('controle', ['Перевірено 14 нових листів (лише заголовки)', '14 nieuwe e-mails gecontroleerd (alleen koppen)'], { regelId: 'regel-prijs', aantal: 14 });
  log('automatisch', ['Подію «Тренування» перенесено на 19:00 за вашим дозволом', 'Afspraak «Training» naar 19:00 verplaatst met uw toestemming'], { regelId: 'regel-agenda', terugdraaibaar: true });
  log('vondst', ['Voorbeeld Telecom: ціна інтернету 39,99 \u2192 44,99 \u20ac з 1 січня', 'Voorbeeld Telecom: prijs internet 39,99 \u2192 44,99 \u20ac vanaf 1 januari'], { regelId: 'regel-prijs', gebeurtenisId: 'melding-prijs-1' });
  maakVoorstel({
    regelId: 'regel-agenda', gebeurtenisId: 'melding-overlap-1', soort: 'agenda.verplaatsen', risico: 'hoog',
    titel: ['Накладка: «Зубний лікар» і «Нарада» у четвер о 14:00', 'Overlap: «Tandarts» en «Overleg» op donderdag om 14:00'],
    samenvatting: ['Дві події перетинаються на 30 хвилин. Пропоную перенести «Нарада» на 15:00, там вільно.', 'Twee afspraken overlappen 30 minuten. Voorstel: «Overleg» naar 15:00, daar is het vrij.'],
    details: [
      { label: ['Подія', 'Afspraak'], waarde: 'Нарада / Overleg' },
      { label: ['Зараз', 'Nu'], waarde: 'do 14:00\u201315:00' },
      { label: ['Пропоную', 'Voorstel'], waarde: 'do 15:00\u201316:00' },
    ],
  });
  maakVoorstel({
    regelId: 'regel-prijs', gebeurtenisId: 'melding-prijs-1', soort: 'mail.concept', risico: 'midden',
    titel: ['Чернетка листа Voorbeeld Telecom про нову ціну', 'Concept aan Voorbeeld Telecom over de nieuwe prijs'],
    samenvatting: ['Підготую чернетку з питанням про старий тариф. Нічого не надсилається.', 'Ik maak een concept met een vraag naar het oude tarief. Er wordt niets verstuurd.'],
    details: [{ label: ['Кому', 'Aan'], waarde: 'klantendienst@voorbeeld-telecom.be' }, { label: ['Тема', 'Onderwerp'], waarde: 'Vraag over tariefwijziging' }],
  });

  const wizardStap = (): WizardStap | null => {
    if (instelling.ingesteldOp != null) return null;
    return instelling.motor == null ? (WIZARD_STAPPEN[0]) : 'samenvatting';
  };
  const ververs = (t: ProactiefToestemming): ProactiefToestemming => {
    const stand = toestemmingStand(t, nu());
    const bron = bronnen.find((b) => b.id === t.bron);
    return { ...t, stand, uitleg: toestemmingUitleg(t.recht, bron?.label ?? t.bron, t.verlooptOp, stand) };
  };
  const overzicht = (): OverzichtUit => ({
    vlagAan: true,
    vlaggen: { 'proactief-v1': true, 'proactief-prijs-mail-v1': true, 'proactief-agenda-overlap-v1': true, 'proactief-briefing-v1': true, 'proactief-briefing-telegram-v1': true },
    instelling: { ...instelling },
    motoren: motorInfoMet(beschikbaarheid),
    wizardStap: wizardStap(),
    bronnen: bronnen.map((b) => ({ ...b })),
    regels: regels.map((r) => ({ ...r })) as ProactiefRegel[],
    toestemmingen: toestemmingen.map(ververs),
    openVoorstellen: voorstellen.filter((v) => v.status === 'wacht-op-eigenaar').length,
  });
  const wizardNodig = () => { if (instelling.ingesteldOp == null) fout('PROACTIEF_INSTELLEN_NODIG'); };
  const stapOpNodig = () => { if (stapOpTot < nu()) fout('STEP_UP_STRONG_REQUIRED'); };
  const regelVan = (rid: unknown) => regels.find((r) => r.id === rid) ?? fout('PROACTIEF_REGEL_ONBEKEND');

  async function aanroep(naam: string, invoer: unknown): Promise<unknown> {
    const b = (invoer && typeof invoer === 'object' ? invoer : {}) as Record<string, any>;
    await new Promise((r) => setTimeout(r, 120));
    switch (naam) {
      case 'overzicht': return overzicht();
      case 'motor/status': {
        if (b.opnieuw) for (const s of statussen) s.gecontroleerdOp = nu();
        return { statussen: statussen.map((s) => ({ ...s })) };
      }
      case 'instellen/opslaan': {
        if (b.motor !== undefined) {
          if (beschikbaarheid[b.motor as MotorId] === undefined) fout('PROACTIEF_INVOER_ONGELDIG');
          if (beschikbaarheid[b.motor as MotorId] !== 'beschikbaar') fout('PROACTIEF_MOTOR_NIET_BESCHIKBAAR');
          instelling.motor = b.motor;
        }
        if (b.externAanbieder !== undefined) instelling.externAanbieder = b.externAanbieder;
        if (b.briefingTijd !== undefined) instelling.briefingTijd = b.briefingTijd;
        if (b.telegramTitels !== undefined) instelling.telegramTitels = !!b.telegramTitels;
        instelling.bijgewerkt = nu();
        log('instelling', ['Налаштування збережено', 'Instelling bewaard']);
        return { instelling: { ...instelling } };
      }
      case 'instellen/afronden': {
        const blok = afrondenBlokkade(instelling, toestemmingen, beschikbaarheid, nu());
        if (blok) fout(blok);
        instelling = { ...instelling, ingesteldOp: nu(), bijgewerkt: nu() };
        for (const r of regels) if (r.soort !== 'ochtend-briefing' || instelling.briefingTijd) { r.aan = true; r.gestoptOp = null; }
        log('instelling', ['Налаштування завершено, асистент увімкнений', 'Instelling afgerond, assistent ingeschakeld']);
        return { instelling: { ...instelling } };
      }
      case 'regel/opslaan': {
        wizardNodig();
        if (b.id) {
          const r = regelVan(b.id);
          Object.assign(r, { aan: !!b.aan, bronnen: b.bronnen ?? r.bronnen, criteria: b.criteria ?? r.criteria, intervalMin: b.intervalMin ?? r.intervalMin, gestoptOp: b.aan ? null : r.gestoptOp });
          log('instelling', [b.aan ? 'Правило ввімкнено' : 'Правило вимкнено', b.aan ? 'Regel aangezet' : 'Regel uitgezet'], { regelId: r.id });
          return { regel: { ...r } };
        }
        if (b.soort === 'advertenties' && (!Array.isArray(b.criteria?.sites) || !b.criteria.sites.length)) fout('PROACTIEF_REGEL_ONGELDIG');
        const r = { id: id('regel'), soort: String(b.soort), aan: !!b.aan, bronnen: b.bronnen ?? [], criteria: b.criteria ?? {}, intervalMin: b.intervalMin ?? 60, laatstOp: null, volgendeOp: nu() + 60_000, gestoptOp: null, aangemaakt: nu() };
        regels.push(r);
        log('instelling', ['Нове правило збережено', 'Nieuwe regel bewaard'], { regelId: r.id });
        return { regel: { ...r } };
      }
      case 'regel/stoppen': {
        const r = regelVan(b.id); r.aan = false; r.gestoptOp = nu();
        log('stop', ['Правило скасовано', 'Regel geannuleerd'], { regelId: r.id });
        return { regel: { ...r } };
      }
      case 'regel/nu': {
        wizardNodig();
        const r = regelVan(b.id); r.laatstOp = nu();
        log('controle', ['Перевірено зараз на вашу вимогу', 'Nu gecontroleerd op uw vraag'], { regelId: r.id });
        return { uitslag: { gecontroleerd: 9, gevonden: 0, voorstellen: 0, fouten: 0, motor: instelling.motor ?? 'regels', duurMs: 340 } };
      }
      case 'alles-stoppen': {
        let rg = 0, ti = 0, va = 0;
        for (const r of regels) if (r.aan) { r.aan = false; r.gestoptOp = nu(); rg++; }
        for (const t of toestemmingen) if (t.ingetrokkenOp == null) { t.ingetrokkenOp = nu(); ti++; }
        for (const v of voorstellen) if (v.status === 'wacht-op-eigenaar') { v.status = 'afgewezen'; va++; }
        log('stop', ['Усе зупинено вами', 'Alles gestopt door u']);
        return { regelsGestopt: rg, toestemmingenIngetrokken: ti, voorstellenAfgewezen: va };
      }
      case 'journaal': {
        wizardNodig();
        const lim = Math.min(Math.max(Number(b.limiet) || 20, 1), 100);
        const rijen = journaal.filter((j) => (!b.regelId || j.regelId === b.regelId) && (b.voor == null || j.op < b.voor)).slice(0, lim);
        return { rijen, volgendeVoor: rijen.length === lim ? rijen[rijen.length - 1].op : null };
      }
      case 'gegevens/wissen': {
        wizardNodig();
        const wat: string[] = Array.isArray(b.wat) ? b.wat : [];
        if (!wat.length || wat.some((w) => !['regels', 'inzichten', 'samenvattingen'].includes(w))) fout('PROACTIEF_INVOER_ONGELDIG');
        const uit = { regels: 0, inzichten: 0, samenvattingen: 0 };
        if (wat.includes('regels')) { uit.regels = regels.length; regels.length = 0; }
        if (wat.includes('inzichten')) uit.inzichten = 3;
        if (wat.includes('samenvattingen')) uit.samenvattingen = 1;
        // Het gedeelde journaal blijft: alleen toevoegen. De stap zelf wordt een nieuw record.
        log('instelling', ['Дані асистента видалено (журнал лишається)', 'Gegevens van de assistent gewist (journaal blijft)']);
        return uit;
      }
      case 'journaal/terugdraaien': {
        wizardNodig();
        const j = journaal.find((x) => x.id === b.id) ?? fout('PROACTIEF_INVOER_ONGELDIG');
        if (!j.terugdraaibaar) fout('PROACTIEF_INVOER_ONGELDIG');
        j.terugdraaibaar = false;
        log('besluit', ['Автоматичну дію скасовано на вашу вимогу', 'Automatische actie op uw vraag ongedaan gemaakt'], { regelId: j.regelId });
        return { teruggedraaid: true };
      }
      case 'voorstellen': wizardNodig(); return { voorstellen: voorstellen.filter((v) => !b.status || v.status === b.status).map((v) => ({ ...v })) };
      case 'voorstel/besluit': {
        wizardNodig();
        const v = voorstellen.find((x) => x.id === b.id) ?? fout('PROACTIEF_VOORSTEL_ONBEKEND');
        if (voorstelIsAfgerond(v.status) || v.status !== 'wacht-op-eigenaar') fout('PROACTIEF_VOORSTEL_AL_BESLOTEN');
        if (b.hash !== v.hash) fout('PROACTIEF_HASH_KLOPT_NIET');
        v.besloten = { op: nu(), door: 'eigenaar' };
        if (b.keuze === 'afwijzen') { v.status = 'afgewezen'; log('besluit', ['Пропозицію відхилено', 'Voorstel afgewezen'], { voorstelId: v.id, regelId: v.regelId }); return { voorstel: { ...v } }; }
        v.status = 'uitgevoerd';
        log('besluit', ['Пропозицію схвалено й виконано', 'Voorstel goedgekeurd en uitgevoerd'], { voorstelId: v.id, regelId: v.regelId, terugdraaibaar: v.soort === 'agenda.verplaatsen' });
        return { voorstel: { ...v }, bevestigingId: v.id };
      }
      case 'toestemming/verlenen': {
        if (!isRecht(b.recht) || typeof b.bron !== 'string') fout('PROACTIEF_INVOER_ONGELDIG');
        if (!isTermijn(b.termijn)) fout('PROACTIEF_TERMIJN_ONGELDIG');
        if (!bronnen.some((x) => x.id === b.bron)) fout('PROACTIEF_BRON_ONBEKEND');
        if (!rechtPastBijBron(b.recht, b.bron)) fout('PROACTIEF_TOESTEMMING_ONGELDIG');
        if (RECHT_INFO[b.recht as keyof typeof RECHT_INFO].stapOp) stapOpNodig();
        for (const t of toestemmingen) if (t.bron === b.bron && t.recht === b.recht && t.ingetrokkenOp == null) t.ingetrokkenOp = nu();
        const info = RECHT_INFO[b.recht as keyof typeof RECHT_INFO];
        const rij: ProactiefToestemming = ververs({
          id: id('t'), bron: b.bron, recht: b.recht, termijn: b.termijn, verleendOp: nu(), verlooptOp: verlooptOpVan(b.termijn, nu()), ingetrokkenOp: null,
          stapOpAt: info.stapOp ? nu() : null, stand: 'uit', risico: info.risico, uitroepteken: info.uitroepteken, uitleg: ['', ''],
        });
        toestemmingen.push(rij);
        log('instelling', rij.uitleg);
        return { toestemming: rij };
      }
      case 'toestemming/intrekken': {
        let n = 0;
        for (const t of toestemmingen) if (t.ingetrokkenOp == null && (b.id ? t.id === b.id : t.bron === b.bron)) { t.ingetrokkenOp = nu(); n++; }
        if (!n && b.id) fout('PROACTIEF_TOESTEMMING_ONTBREEKT');
        log('stop', ['Дозвіл відкликано', 'Toestemming ingetrokken'], { aantal: n });
        return { ingetrokken: n };
      }
      case 'briefing': {
        wizardNodig();
        const briefing: Briefing = {
          datum: new Date(nu()).toISOString().slice(0, 10), gegenereerdOp: nu(),
          blokken: [
            { soort: 'agenda', titel: ['Сьогодні в календарі', 'Vandaag in de agenda'], items: [{ tijd: '09:30', tekst: 'Стендап / Stand-up' }, { tijd: '14:00', tekst: 'Зубний лікар / Tandarts' }] },
            { soort: 'overlap', titel: ['Накладки', 'Overlappingen'], items: [{ tijd: '14:00', tekst: 'Зубний лікар \u00d7 Нарада' }] },
            { soort: 'post', titel: ['Важливі листи', 'Belangrijke e-mails'], items: [{ tijd: null, tekst: 'Voorbeeld Telecom: нова ціна з 1 січня' }] },
            { soort: 'voorstellen', titel: ['Чекають вашого рішення', 'Wachten op uw besluit'], items: [{ tijd: null, tekst: String(voorstellen.filter((v) => v.status === 'wacht-op-eigenaar').length) }] },
          ],
          telegram: { status: 'verstuurd', chats: 1 },
        };
        return { briefing };
      }
      default: return fout('PROACTIEF_INVOER_ONGELDIG');
    }
  }
  return {
    aanroep,
    /** Bootst «Підтвердіть доступ» na: vijf minuten geldig, zoals backend/stap-op.ts. */
    bevestigStapOp: () => { stapOpTot = nu() + 5 * 60_000; },
    zetStatus: (motor: MotorId, s: Partial<MotorStatus>, b?: MotorBeschikbaarheid) => { Object.assign(statussen.find((x) => x.motor === motor)!, s); if (b) beschikbaarheid[motor] = b; },
    staat: () => ({ instelling, toestemmingen, voorstellen, journaal, regels }),
  };
}
export type ProactiefMacket = ReturnType<typeof maakProactiefMacket>;
