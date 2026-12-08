/**
 * Чиста спільна модель та перевіряч DAG/правил міжслужбових робочих потоків (KLIMOPECO-001, прапорець ecosysteem-werkstromen-v1).
 * Повністю позбавлений залежностей від Node.js, безпечний для клієнтського бандла (klant-servergrens-controle.mjs).
 *
 * Puur gedeeld model en DAG-/regelvalidator voor ecosysteem-werkstromen (KLIMOPECO-001).
 */
import type { EcosysteemRuimte } from './ecosysteem-uri';
import { KRITIEKE_SOORTEN, type MogelijkheidSoort } from './huis-model';

export const ECOSYSTEEM_WERKSTROMEN_VLAG = 'ecosysteem-werkstromen-v1' as const;
export const MAX_WERKSTROOM_DIEPTE = 5 as const;
export const MAX_WERKSTROOM_STAPPEN = 12 as const;
export const MAX_WERKSTROOM_VOORWAARDEN = 16 as const;
export const MAX_WERKSTROOM_PER_UUR = 360 as const;
export const STANDAARD_WERKSTROOM_PER_UUR = 30 as const;

export const WERKSTROOM_KRITIEKE_SOORTEN: readonly MogelijkheidSoort[] = KRITIEKE_SOORTEN;
export const WERKSTROOM_VERBODEN_SCOPES = Object.freeze([
  'site.deploy',
  'source.write',
  'vault.write',
  'device.command',
] as const);

export const WERKSTROOM_LUS_GEWEIGERD_CODE = 'WERKSTROOM_LUS_GEWEIGERD' as const;
export const WERKSTROOM_KRITIEK_GEWEIGERD_CODE = 'WERKSTROOM_KRITIEK_NIET_TOEGESTAAN' as const;
export const WERKSTROOM_SCOPE_VERBODEN_CODE = 'WERKSTROOM_SCOPE_VERBODEN' as const;
export const WERKSTROOM_NOODSTOP_ACTIEF_CODE = 'WERKSTROOM_NOODSTOP_ACTIEF' as const;
export const WERKSTROOM_TEMPO_LIMIET_CODE = 'WERKSTROOM_TEMPO_LIMIET' as const;

export const AUDIT_WERKSTROOM_OPGESLAGEN = 'owner.ai.werkstroom.opgeslagen' as const;
export const AUDIT_WERKSTROOM_UITGEVOERD = 'owner.ai.werkstroom.uitgevoerd' as const;
export const AUDIT_WERKSTROOM_NOODSTOP = 'owner.ai.werkstroom.noodstop' as const;
export const AUDIT_WERKSTROOM_GEWEIGERD = 'owner.ai.werkstroom.geweigerd' as const;

export type WerkstroomStartVoorwaarde = 'handmatig' | 'interval' | 'gebeurtenis';
export type WerkstroomStatus = 'actief' | 'gepauzeerd' | 'ingetrokken';
export type WerkstroomRunStatus = 'bezig' | 'wacht_op_bevestiging' | 'geslaagd' | 'gestopt' | 'geannuleerd' | 'mislukt';
export type WerkstroomVoorwaardeOperator =
  | 'gelijk'
  | 'niet_gelijk'
  | 'bevat'
  | 'begint_met'
  | 'groter_dan'
  | 'kleiner_dan'
  | 'bestaat';

export interface WerkstroomVoorwaarde {
  veld: string;
  operator: WerkstroomVoorwaardeOperator;
  waarde: string;
}

export interface WerkstroomStap {
  id: string;
  volgorde: number;
  afhankelijkVan: string[];
  dienst: string;
  actie: string;
  scope?: string;
  titelUk: string;
  titelNl: string;
  args: Record<string, unknown>;
  geeftGebeurtenis?: string;
}

export interface WerkstroomDefinitie {
  id?: string;
  ruimte: EcosysteemRuimte;
  slug: string;
  titel: string;
  doel: string;
  agentSlug: string;
  startVoorwaarde: WerkstroomStartVoorwaarde;
  triggerSoort: string;
  triggerFilter: Record<string, unknown>;
  voorwaarden: WerkstroomVoorwaarde[];
  stappen: WerkstroomStap[];
  noodstop: boolean;
  maxPerUur: number;
  status: WerkstroomStatus;
  laatsteRunOp?: string | null;
  aangemaaktOp?: string;
  bijgewerktOp?: string;
}

export interface WerkstroomStapUitkomst {
  volgorde: number;
  stapId: string;
  actie: string;
  dienst: string;
  status: 'geslaagd' | 'wacht_op_bevestiging' | 'geweigerd' | 'mislukt' | 'overgeslagen';
  samenvatting: string;
  duurMs: number;
}

export interface WerkstroomRun {
  id: string;
  stroomId: string;
  ruimte: EcosysteemRuimte;
  agentSlug: string;
  gestartDoor: string;
  status: WerkstroomRunStatus;
  gebeurtenisId: string | null;
  ketenId: string | null;
  diepte: number;
  foutCode: string;
  stapResultaten: WerkstroomStapUitkomst[];
  uitkomst: Record<string, unknown>;
  gestartOp: string;
  afgerondOp: string | null;
}

export interface WerkstroomTriggerOptie {
  id: string;
  dienst: string;
  uk: string;
  nl: string;
}

export const WERKSTROOM_TRIGGER_OPTIES: readonly WerkstroomTriggerOptie[] = Object.freeze([
  { id: 'mail.ontvangen', dienst: 'mail', uk: 'Отримано новий лист у Пошті', nl: 'Nieuw bericht ontvangen in E-mail' },
  { id: 'taak.aangemaakt', dienst: 'bord', uk: 'Створено нове завдання', nl: 'Nieuwe taak aangemaakt' },
  { id: 'taak.voltooid', dienst: 'bord', uk: 'Завдання позначено виконаним', nl: 'Taak voltooid' },
  { id: 'notitie.opgeslagen', dienst: 'notities', uk: 'Збережено або оновлено нотатку', nl: 'Notitie opgeslagen of bijgewerkt' },
  { id: 'agenda.afspraak', dienst: 'agenda', uk: 'Створено або змінено подію Календаря', nl: 'Agenda-afspraak aangemaakt of gewijzigd' },
  { id: 'crm.bijgewerkt', dienst: 'crm', uk: 'Оновлено досьє чи угоду CRM', nl: 'CRM-dossier of verkoopkans bijgewerkt' },
  { id: 'github.gebeurtenis', dienst: 'github', uk: 'Нова подія або перевірка GitHub', nl: 'Nieuwe GitHub-gebeurtenis of controle' },
  { id: 'huis.toestand', dienst: 'huis', uk: 'Некритична зміна стану Розумного дому', nl: 'Niet-kritieke toestandsverandering in Slim huis' },
  { id: 'geheugen.knoop', dienst: 'geheugen', uk: 'Додано вузол у Стрімі пам’яті', nl: 'Knoop toegevoegd aan Geheugenstroom' },
  { id: 'afstemming.kaart', dienst: 'afstemming', uk: 'Оновлено картку у Звірці', nl: 'Kaart bijgewerkt in Afstemming' },
  { id: 'webhook.inkomend', dienst: 'api', uk: 'Отримано перевірений вхідний вебвиклик', nl: 'Geverifieerde inkomende webhook ontvangen' },
]);

export interface WerkstroomActieOptie {
  actie: string;
  dienst: string;
  scope: string;
  uk: string;
  nl: string;
}

export const WERKSTROOM_ACTIE_CATALOGUS: readonly WerkstroomActieOptie[] = Object.freeze([
  { actie: 'taken.taak_aanmaken', dienst: 'bord', scope: 'tasks.write', uk: 'Створити завдання у поточному просторі', nl: 'Taak aanmaken in huidige ruimte' },
  { actie: 'notities.notitie_maken', dienst: 'notities', scope: 'notes.write', uk: 'Створити нотатку з підсумком події', nl: 'Notitie maken met samenvatting van gebeurtenis' },
  { actie: 'koppelingen.link_maken', dienst: 'ai', scope: 'koppelingen.write', uk: 'Пов’язати ресурси графом mr://', nl: 'Middelen koppelen via mr://-graaf' },
  { actie: 'geheugen.knoop_opslaan', dienst: 'geheugen', scope: 'memory.write', uk: 'Зберегти факт у Стрімі пам’яті', nl: 'Feit opslaan in Geheugenstroom' },
  { actie: 'afstemming.kaart_aanmaken', dienst: 'afstemming', scope: 'afstemming.write', uk: 'Зафіксувати картку у Звірці', nl: 'Kaart aanmaken in Afstemming' },
  { actie: 'agenda.gebeurtenis_plannen', dienst: 'agenda', scope: 'calendar.write', uk: 'Запланувати нагадування у Календарі', nl: 'Herinnering inplannen in Agenda' },
  { actie: 'huis.niet_kritiek_opdracht', dienst: 'huis', scope: 'huis.noncritical', uk: 'Некритична дія в Розумному домі (без замків/тривог)', nl: 'Niet-kritieke huisactie (zonder sloten/alarm)' },
  { actie: 'melding.sturen', dienst: 'ai', scope: 'notifications.write', uk: 'Надіслати сповіщення власникові простору', nl: 'Melding sturen naar ruimte-eigenaar' },
  { actie: 'gebeurtenis.publiceren', dienst: 'ai', scope: 'events.write', uk: 'Передати наступну подію у шину (рівень + 1)', nl: 'Volgende gebeurtenis publiceren op bus (diepte + 1)' },
]);

export const WERKSTROOM_VOORWAARDE_OPERATOR_LABELS: Readonly<Record<WerkstroomVoorwaardeOperator, { uk: string; nl: string }>> =
  Object.freeze({
    gelijk: { uk: 'дорівнює', nl: 'is gelijk aan' },
    niet_gelijk: { uk: 'не дорівнює', nl: 'is ongelijk aan' },
    bevat: { uk: 'містить', nl: 'bevat' },
    begint_met: { uk: 'починається з', nl: 'begint met' },
    groter_dan: { uk: 'більше ніж', nl: 'groter dan' },
    kleiner_dan: { uk: 'менше ніж', nl: 'kleiner dan' },
    bestaat: { uk: 'існує (не порожнє)', nl: 'bestaat (niet leeg)' },
  });

export const WERKSTROOM_FOUT_TEKST: Readonly<Record<string, { uk: string; nl: string }>> = Object.freeze({
  WERKSTROOM_LUS_GEWEIGERD: {
    uk: 'Виконання зупинено: перевищено межу глибини ланцюга (5 кроків) або виявлено цикл чи повторення між потоками.',
    nl: 'Uitvoering geweigerd: maximale ketendiepte (diepte >= 5) bereikt of cyclus / ping-pong tussen werkstromen gedetecteerd.',
  },
  WERKSTROOM_KRITIEK_NIET_TOEGESTAAN: {
    uk: 'Заборонено: робочі потоки ніколи не можуть керувати критичними пристроями (замок, тривога, дим, газ).',
    nl: 'Verboden: werkstromen mogen nooit kritieke mogelijkheden (slot, alarm, rook, gas) aansturen.',
  },
  WERKSTROOM_SCOPE_VERBODEN: {
    uk: 'Заборонено: потокам безумовно заборонені привілейовані області (site.deploy, source.write, vault.write, device.command).',
    nl: 'Verboden: bevoorrechte scopes (site.deploy, source.write, vault.write, device.command) zijn onvoorwaardelijk verboden.',
  },
  WERKSTROOM_NOODSTOP_ACTIEF: {
    uk: 'Увімкнено аварійний вимикач: усі запуски призупинено до ручного відновлення.',
    nl: 'Noodstop is actief: alle uitvoeringen zijn onmiddellijk stilgelegd tot handmatige hervatting.',
  },
  WERKSTROOM_TEMPO_LIMIET: {
    uk: 'Досягнуто годинне обмеження запусків потоку (max_per_uur).',
    nl: 'Het uurlimiet van uitvoeringen (max_per_uur) is bereikt.',
  },
  RUIMTE_KRUIS_WEIGERING: {
    uk: 'Перетин меж простору даних заборонено.',
    nl: 'Kruising tussen gegevensruimtes (Lade) is geweigerd.',
  },
});

const SLUG_RE = /^[a-z0-9][a-z0-9_-]{1,63}$/;
const AGENT_SLUG_RE = /^[a-z0-9][a-z0-9_-]{1,39}$/;
const SOORT_RE = /^[a-z0-9][a-z0-9._:-]{1,119}$/i;
const GEHEIM_PATROON =
  /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP |ENCRYPTED |SSH2 )?PRIVATE KEY(?: BLOCK)?-----|\b(?:sk-[A-Za-z0-9_-]{20,}|sk_(?:live|test)_[A-Za-z0-9]{8,}|ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|xox[baprs]-[A-Za-z0-9-]{20,}|AIza[0-9A-Za-z_-]{32,}|mcpa_[A-Za-z0-9_-]{24,}|mcpr_[A-Za-z0-9_-]{24,}|tvh_[A-Za-z0-9_-]{20,}|AGE-SECRET-KEY-1[A-Z0-9]{20,})/;
const BEARER_OF_WACHTWOORD_PATROON = /\b(?:Bearer\s+[A-Za-z0-9._-]{16,}|password\s*=)/i;

function bevatGeheim(tekst: unknown): boolean {
  if (typeof tekst !== 'string' || !tekst) return false;
  return GEHEIM_PATROON.test(tekst) || BEARER_OF_WACHTWOORD_PATROON.test(tekst);
}

function tekstTokens(v: unknown): string[] {
  if (typeof v === 'string') return [v.toLowerCase()];
  if (Array.isArray(v)) return v.flatMap((x) => tekstTokens(x));
  if (v && typeof v === 'object') {
    return Object.entries(v as Record<string, unknown>).flatMap(([k, w]) => [k.toLowerCase(), ...tekstTokens(w)]);
  }
  return [];
}

/** Перевіряє, чи крок не торкається KRITIEKE_SOORTEN ('vergrendeld', 'alarm', 'rook', 'gas'). */
export function bevatKritiekeSoort(stap: {
  actie?: unknown;
  scope?: unknown;
  args?: unknown;
  titelUk?: unknown;
  titelNl?: unknown;
}): string | null {
  const tokens: string[] = [];
  const actieStr = String(stap.actie ?? '').trim().toLowerCase();
  const scopeStr = String(stap.scope ?? '').trim().toLowerCase();
  tokens.push(actieStr, scopeStr);
  const args = stap.args && typeof stap.args === 'object' && !Array.isArray(stap.args)
    ? (stap.args as Record<string, unknown>)
    : {};
  for (const sleutel of ['mogelijkheid', 'mogelijkheidId', 'soort', 'kenmerk', 'capability', 'type', 'command']) {
    if (sleutel in args) tokens.push(...tekstTokens(args[sleutel]));
  }
  // Перевірка і в решті аргументів (наприклад вкладені кроки сцени чи команди)
  tokens.push(...tekstTokens(args));
  for (const kritiek of KRITIEKE_SOORTEN) {
    const k = kritiek.toLowerCase();
    for (const t of tokens) {
      if (t === k || t.split(/[^a-z0-9]+/).includes(k)) {
        return kritiek;
      }
    }
  }
  return null;
}

/** Перевіряє безумовну заборону привілейованих областей (site.deploy, source.write, vault.write, device.command). */
export function bevatVerbodenScope(stap: {
  actie?: unknown;
  scope?: unknown;
  args?: unknown;
}): string | null {
  const kandidaten: string[] = [];
  if (typeof stap.actie === 'string') kandidaten.push(stap.actie.trim().toLowerCase());
  if (typeof stap.scope === 'string') kandidaten.push(stap.scope.trim().toLowerCase());
  kandidaten.push(...tekstTokens(stap.args));

  for (const verboden of WERKSTROOM_VERBODEN_SCOPES) {
    const v = verboden.toLowerCase();
    for (const kand of kandidaten) {
      if (kand === v || kand.includes(v)) {
        return verboden;
      }
    }
  }
  return null;
}

/** Топологічна перевірка DAG кроків (алгоритм Кана): виявляє цикли або невідомі залежності. */
export function valideerWerkstroomDag(
  stappen: ReadonlyArray<{ id: string; afhankelijkVan: readonly string[] }>,
): { ok: true; volgordeIds: string[] } | { ok: false; fout: typeof WERKSTROOM_LUS_GEWEIGERD_CODE; reden: string } {
  const idSet = new Set<string>();
  for (const s of stappen) {
    if (!s.id || idSet.has(s.id)) {
      return { ok: false, fout: WERKSTROOM_LUS_GEWEIGERD_CODE, reden: `Ongeldige of dubbele stap-id: ${s.id}` };
    }
    idSet.add(s.id);
  }

  const graad = new Map<string, number>();
  const uitgaand = new Map<string, string[]>();
  for (const s of stappen) {
    graad.set(s.id, 0);
    uitgaand.set(s.id, []);
  }
  for (const s of stappen) {
    for (const dep of s.afhankelijkVan) {
      if (dep === s.id) {
        return { ok: false, fout: WERKSTROOM_LUS_GEWEIGERD_CODE, reden: `Zelf-lus in stap ${s.id}` };
      }
      if (!idSet.has(dep)) {
        return { ok: false, fout: WERKSTROOM_LUS_GEWEIGERD_CODE, reden: `Onbekende afhankelijkheid ${dep} in stap ${s.id}` };
      }
      uitgaand.get(dep)!.push(s.id);
      graad.set(s.id, (graad.get(s.id) ?? 0) + 1);
    }
  }

  const wachtrij: string[] = [];
  for (const s of stappen) {
    if ((graad.get(s.id) ?? 0) === 0) wachtrij.push(s.id);
  }
  const volgordeIds: string[] = [];
  while (wachtrij.length > 0) {
    const id = wachtrij.shift()!;
    volgordeIds.push(id);
    for (const volgende of uitgaand.get(id) ?? []) {
      const nieuw = (graad.get(volgende) ?? 0) - 1;
      graad.set(volgende, nieuw);
      if (nieuw === 0) wachtrij.push(volgende);
    }
  }

  if (volgordeIds.length !== stappen.length) {
    return { ok: false, fout: WERKSTROOM_LUS_GEWEIGERD_CODE, reden: 'Cyclus in DAG van werkstroomstappen gedetecteerd.' };
  }
  return { ok: true, volgordeIds };
}

export type SchoneWerkstroomUitkomst =
  | { ok: true; werkstroom: WerkstroomDefinitie }
  | { ok: false; fout: string; redenUk: string; redenNl: string };

/**
 * Повна валідація й нормалізація визначення робочого потоку:
 *  - ізоляція простору (Lade);
 *  - перевірка DAG на відсутність циклів та самозапуску (WERKSTROOM_LUS_GEWEIGERD);
 *  - суворе виключення KRITIEKE_SOORTEN та заборонених областей;
 *  - блокування таємних ключів та дотримання ліміту maxPerUur (1..360).
 */
export function schoneWerkstroom(
  raw: unknown,
  verwachteRuimte: EcosysteemRuimte,
): SchoneWerkstroomUitkomst {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      ok: false,
      fout: 'WERKSTROOM_INVOER_ONGELDIG',
      redenUk: 'Очікується об’єкт робочого потоку.',
      redenNl: 'Werkstroomobject vereist.',
    };
  }
  const r = raw as Record<string, unknown>;
  if (r.ruimte !== undefined && r.ruimte !== verwachteRuimte) {
    return {
      ok: false,
      fout: 'RUIMTE_KRUIS_WEIGERING',
      redenUk: WERKSTROOM_FOUT_TEKST.RUIMTE_KRUIS_WEIGERING.uk,
      redenNl: WERKSTROOM_FOUT_TEKST.RUIMTE_KRUIS_WEIGERING.nl,
    };
  }

  const slug = String(r.slug ?? '').trim().toLowerCase();
  if (!SLUG_RE.test(slug)) {
    return {
      ok: false,
      fout: 'AUTOMATISERING_SLUG_ONGELDIG',
      redenUk: 'Неприпустимий код потоку (дозволено латиницю, цифри, «-» та «_», 2–64 символи).',
      redenNl: 'Ongeldige werkstroomcode (alleen kleine letters, cijfers, «-» en «_», 2–64 tekens).',
    };
  }

  const titel = String(r.titel ?? '').trim().slice(0, 200);
  const doel = String(r.doel ?? '').trim().slice(0, 2000);
  if (!titel) {
    return {
      ok: false,
      fout: 'WERKSTROOM_TITEL_VEREIST',
      redenUk: 'Вкажіть назву робочого потоку.',
      redenNl: 'Geef een titel voor de werkstroom op.',
    };
  }

  const agentSlug = String(r.agentSlug ?? r.agent_slug ?? 'claude').trim().toLowerCase();
  if (!AGENT_SLUG_RE.test(agentSlug)) {
    return {
      ok: false,
      fout: 'WERKSTROOM_AGENT_ONGELDIG',
      redenUk: 'Неприпустимий ідентифікатор агента.',
      redenNl: 'Ongeldige agent-aanduiding.',
    };
  }

  if (bevatGeheim(titel) || bevatGeheim(doel)) {
    return {
      ok: false,
      fout: 'AGENTEN_GEHEIM_GEWEIGERD',
      redenUk: 'Заборонено зберігати ключі доступу чи секрети в описі потоку.',
      redenNl: 'Geheime sleutels mogen niet in de werkstroom worden opgeslagen.',
    };
  }

  const startRauw = String(r.startVoorwaarde ?? r.start_voorwaarde ?? 'gebeurtenis').trim();
  const startVoorwaarde: WerkstroomStartVoorwaarde =
    startRauw === 'handmatig' || startRauw === 'interval' || startRauw === 'gebeurtenis'
      ? startRauw
      : 'gebeurtenis';

  const triggerSoort = String(r.triggerSoort ?? r.trigger_soort ?? (startVoorwaarde === 'gebeurtenis' ? 'taak.aangemaakt' : '')).trim();
  if (startVoorwaarde === 'gebeurtenis' && !SOORT_RE.test(triggerSoort)) {
    return {
      ok: false,
      fout: 'WERKSTROOM_TRIGGER_ONGELDIG',
      redenUk: 'Вкажіть коректну подію запуску (наприклад, mail.ontvangen або taak.aangemaakt).',
      redenNl: 'Geef een geldige startgebeurtenis op (bijv. mail.ontvangen of taak.aangemaakt).',
    };
  }
  if (triggerSoort && bevatGeheim(triggerSoort)) {
    return {
      ok: false,
      fout: 'AGENTEN_GEHEIM_GEWEIGERD',
      redenUk: 'Таємні значення у тригері заборонені.',
      redenNl: 'Geheimen in trigger zijn verboden.',
    };
  }

  const rawFilter = r.triggerFilter ?? r.trigger_filter;
  const triggerFilter: Record<string, unknown> =
    rawFilter && typeof rawFilter === 'object' && !Array.isArray(rawFilter)
      ? (rawFilter as Record<string, unknown>)
      : {};
  if (bevatGeheim(JSON.stringify(triggerFilter))) {
    return {
      ok: false,
      fout: 'AGENTEN_GEHEIM_GEWEIGERD',
      redenUk: 'Таємні значення у фільтрі подій заборонені.',
      redenNl: 'Geheimen in triggerfilter zijn verboden.',
    };
  }

  const rawVoorwaarden = Array.isArray(r.voorwaarden) ? r.voorwaarden : [];
  if (rawVoorwaarden.length > MAX_WERKSTROOM_VOORWAARDEN) {
    return {
      ok: false,
      fout: 'WERKSTROOM_TE_VEEL_VOORWAARDEN',
      redenUk: `Максимум ${MAX_WERKSTROOM_VOORWAARDEN} умов у потоці.`,
      redenNl: `Maximaal ${MAX_WERKSTROOM_VOORWAARDEN} voorwaarden toegestaan.`,
    };
  }
  const geldigeOps = new Set<WerkstroomVoorwaardeOperator>([
    'gelijk', 'niet_gelijk', 'bevat', 'begint_met', 'groter_dan', 'kleiner_dan', 'bestaat',
  ]);
  const voorwaarden: WerkstroomVoorwaarde[] = [];
  for (const item of rawVoorwaarden) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const o = item as Record<string, unknown>;
    const veld = String(o.veld ?? '').trim().slice(0, 120);
    const op = String(o.operator ?? 'gelijk').trim() as WerkstroomVoorwaardeOperator;
    const waarde = String(o.waarde ?? '').trim().slice(0, 400);
    if (!veld || !geldigeOps.has(op)) {
      return {
        ok: false,
        fout: 'WERKSTROOM_VOORWAARDE_ONGELDIG',
        redenUk: 'Некоректна умова фільтрації події.',
        redenNl: 'Ongeldige werkstroomvoorwaarde.',
      };
    }
    if (bevatGeheim(veld) || bevatGeheim(waarde)) {
      return {
        ok: false,
        fout: 'AGENTEN_GEHEIM_GEWEIGERD',
        redenUk: 'Таємні значення в умовах заборонені.',
        redenNl: 'Geheimen in voorwaarden zijn verboden.',
      };
    }
    voorwaarden.push({ veld, operator: op, waarde });
  }

  const rawStappen = Array.isArray(r.stappen) ? r.stappen : [];
  if (rawStappen.length === 0 || rawStappen.length > MAX_WERKSTROOM_STAPPEN) {
    return {
      ok: false,
      fout: 'AUTOMATISERING_STAPPEN_ONGELDIG',
      redenUk: `Потік має містити від 1 до ${MAX_WERKSTROOM_STAPPEN} кроків.`,
      redenNl: `Een werkstroom moet 1 tot ${MAX_WERKSTROOM_STAPPEN} stappen bevatten.`,
    };
  }

  const stappen: WerkstroomStap[] = [];
  for (let i = 0; i < rawStappen.length; i++) {
    const rawS = rawStappen[i];
    if (!rawS || typeof rawS !== 'object' || Array.isArray(rawS)) {
      return {
        ok: false,
        fout: 'AUTOMATISERING_STAPPEN_ONGELDIG',
        redenUk: 'Неприпустимий формат кроку.',
        redenNl: 'Ongeldig stapformaat.',
      };
    }
    const rs = rawS as Record<string, unknown>;
    const stapId = String(rs.id ?? `stap-${i + 1}`).trim().slice(0, 48);
    const actie = String(rs.actie ?? rs.mogelijkheidId ?? '').trim().slice(0, 120);
    const dienst = String(rs.dienst ?? 'ai').trim().toLowerCase().slice(0, 32) || 'ai';
    const scope = typeof rs.scope === 'string' ? rs.scope.trim().slice(0, 80) : undefined;
    const args = rs.args && typeof rs.args === 'object' && !Array.isArray(rs.args)
      ? (rs.args as Record<string, unknown>)
      : {};
    const geeftGebeurtenis = typeof rs.geeftGebeurtenis === 'string' && rs.geeftGebeurtenis.trim()
      ? rs.geeftGebeurtenis.trim().slice(0, 120)
      : undefined;

    if (!actie) {
      return {
        ok: false,
        fout: 'AUTOMATISERING_STAPPEN_ONGELDIG',
        redenUk: `Крок ${i + 1} не має дії.`,
        redenNl: `Stap ${i + 1} mist een actie.`,
      };
    }
    if (bevatGeheim(actie) || bevatGeheim(JSON.stringify(args))) {
      return {
        ok: false,
        fout: 'AGENTEN_GEHEIM_GEWEIGERD',
        redenUk: 'Заборонено передавати секрети в аргументах кроку.',
        redenNl: 'Geheimen in stapargumenten zijn verboden.',
      };
    }

    const verbodenScope = bevatVerbodenScope({ actie, scope, args });
    if (verbodenScope) {
      return {
        ok: false,
        fout: WERKSTROOM_SCOPE_VERBODEN_CODE,
        redenUk: `${WERKSTROOM_FOUT_TEKST.WERKSTROOM_SCOPE_VERBODEN.uk} (${verbodenScope})`,
        redenNl: `${WERKSTROOM_FOUT_TEKST.WERKSTROOM_SCOPE_VERBODEN.nl} (${verbodenScope})`,
      };
    }

    const kritiek = bevatKritiekeSoort({ actie, scope, args });
    if (kritiek) {
      return {
        ok: false,
        fout: WERKSTROOM_KRITIEK_GEWEIGERD_CODE,
        redenUk: `${WERKSTROOM_FOUT_TEKST.WERKSTROOM_KRITIEK_NIET_TOEGESTAAN.uk} (${kritiek})`,
        redenNl: `${WERKSTROOM_FOUT_TEKST.WERKSTROOM_KRITIEK_NIET_TOEGESTAAN.nl} (${kritiek})`,
      };
    }

    if (triggerSoort && geeftGebeurtenis && geeftGebeurtenis === triggerSoort) {
      return {
        ok: false,
        fout: WERKSTROOM_LUS_GEWEIGERD_CODE,
        redenUk: WERKSTROOM_FOUT_TEKST.WERKSTROOM_LUS_GEWEIGERD.uk,
        redenNl: WERKSTROOM_FOUT_TEKST.WERKSTROOM_LUS_GEWEIGERD.nl,
      };
    }
    if (triggerSoort && actie === 'gebeurtenis.publiceren' && String(args.gebeurtenisSoort ?? args.soort ?? '') === triggerSoort) {
      return {
        ok: false,
        fout: WERKSTROOM_LUS_GEWEIGERD_CODE,
        redenUk: WERKSTROOM_FOUT_TEKST.WERKSTROOM_LUS_GEWEIGERD.uk,
        redenNl: WERKSTROOM_FOUT_TEKST.WERKSTROOM_LUS_GEWEIGERD.nl,
      };
    }

    const afhankelijkVan = Array.isArray(rs.afhankelijkVan)
      ? [...new Set(rs.afhankelijkVan.map((x) => String(x).trim()).filter(Boolean))]
      : [];

    stappen.push({
      id: stapId,
      volgorde: i + 1,
      afhankelijkVan,
      dienst,
      actie,
      ...(scope ? { scope } : {}),
      titelUk: String(rs.titelUk ?? rs.titel_uk ?? actie).trim().slice(0, 160),
      titelNl: String(rs.titelNl ?? rs.titel_nl ?? actie).trim().slice(0, 160),
      args,
      ...(geeftGebeurtenis ? { geeftGebeurtenis } : {}),
    });
  }

  const dagCheck = valideerWerkstroomDag(stappen);
  if (!dagCheck.ok) {
    return {
      ok: false,
      fout: dagCheck.fout,
      redenUk: WERKSTROOM_FOUT_TEKST.WERKSTROOM_LUS_GEWEIGERD.uk,
      redenNl: WERKSTROOM_FOUT_TEKST.WERKSTROOM_LUS_GEWEIGERD.nl,
    };
  }

  const maxPerUurRauw = Number(r.maxPerUur ?? r.max_per_uur ?? STANDAARD_WERKSTROOM_PER_UUR);
  const maxPerUur = Number.isFinite(maxPerUurRauw)
    ? Math.max(1, Math.min(MAX_WERKSTROOM_PER_UUR, Math.floor(maxPerUurRauw)))
    : STANDAARD_WERKSTROOM_PER_UUR;

  const noodstop = r.noodstop === true;
  const statusRauw = String(r.status ?? 'actief').trim();
  const status: WerkstroomStatus = noodstop
    ? 'gepauzeerd'
    : (statusRauw === 'gepauzeerd' || statusRauw === 'ingetrokken' ? statusRauw : 'actief');

  return {
    ok: true,
    werkstroom: {
      ...(typeof r.id === 'string' && r.id ? { id: r.id } : {}),
      ruimte: verwachteRuimte,
      slug,
      titel,
      doel,
      agentSlug,
      startVoorwaarde,
      triggerSoort,
      triggerFilter,
      voorwaarden,
      stappen,
      noodstop,
      maxPerUur,
      status,
    },
  };
}

/** Жорсткий захист від нескінченних циклів та пінг-понгу: diepte >= 5 або повтор werkstroom_id у межах keten_id. */
export function controleerWerkstroomKeten(params: {
  diepte: number;
  werkstroomId: string;
  eerdereWerkstroomIdsInKeten: readonly string[];
}): { ok: true } | { ok: false; fout: typeof WERKSTROOM_LUS_GEWEIGERD_CODE; redenUk: string; redenNl: string } {
  if (!Number.isInteger(params.diepte) || params.diepte < 0 || params.diepte >= MAX_WERKSTROOM_DIEPTE) {
    return {
      ok: false,
      fout: WERKSTROOM_LUS_GEWEIGERD_CODE,
      redenUk: WERKSTROOM_FOUT_TEKST.WERKSTROOM_LUS_GEWEIGERD.uk,
      redenNl: WERKSTROOM_FOUT_TEKST.WERKSTROOM_LUS_GEWEIGERD.nl,
    };
  }
  if (params.werkstroomId && params.eerdereWerkstroomIdsInKeten.includes(params.werkstroomId)) {
    return {
      ok: false,
      fout: WERKSTROOM_LUS_GEWEIGERD_CODE,
      redenUk: WERKSTROOM_FOUT_TEKST.WERKSTROOM_LUS_GEWEIGERD.uk,
      redenNl: WERKSTROOM_FOUT_TEKST.WERKSTROOM_LUS_GEWEIGERD.nl,
    };
  }
  return { ok: true };
}

function leesPad(obj: unknown, pad: string): unknown {
  const delen = pad.split('.').filter(Boolean);
  let cur: unknown = obj;
  for (const d of delen) {
    if (!cur || typeof cur !== 'object' || Array.isArray(cur)) return undefined;
    cur = (cur as Record<string, unknown>)[d];
  }
  return cur;
}

export function matchtTriggerFilter(
  filter: Readonly<Record<string, unknown>>,
  payload: Readonly<Record<string, unknown>>,
): boolean {
  const entries = Object.entries(filter);
  if (entries.length === 0) return true;
  for (const [k, verwacht] of entries) {
    const werkelijk = k.includes('.') ? leesPad(payload, k) : payload[k];
    if (verwacht !== werkelijk && String(verwacht ?? '') !== String(werkelijk ?? '')) {
      return false;
    }
  }
  return true;
}

export function evalueerWerkstroomVoorwaarden(
  voorwaarden: readonly WerkstroomVoorwaarde[],
  context: Record<string, unknown>,
): { voldaan: boolean; resultaten: Array<{ veld: string; operator: WerkstroomVoorwaardeOperator; voldaan: boolean }> } {
  const resultaten: Array<{ veld: string; operator: WerkstroomVoorwaardeOperator; voldaan: boolean }> = [];
  let voldaan = true;
  for (const v of voorwaarden) {
    const val = leesPad(context, v.veld) ?? leesPad(context.payload, v.veld);
    const tekstVal = val === undefined || val === null ? '' : String(val);
    let ok = false;
    switch (v.operator) {
      case 'bestaat':
        ok = val !== undefined && val !== null && tekstVal !== '';
        break;
      case 'gelijk':
        ok = tekstVal === v.waarde;
        break;
      case 'niet_gelijk':
        ok = tekstVal !== v.waarde;
        break;
      case 'bevat':
        ok = tekstVal.toLowerCase().includes(v.waarde.toLowerCase());
        break;
      case 'begint_met':
        ok = tekstVal.toLowerCase().startsWith(v.waarde.toLowerCase());
        break;
      case 'groter_dan': {
        const a = Number(val);
        const b = Number(v.waarde);
        ok = Number.isFinite(a) && Number.isFinite(b) && a > b;
        break;
      }
      case 'kleiner_dan': {
        const a = Number(val);
        const b = Number(v.waarde);
        ok = Number.isFinite(a) && Number.isFinite(b) && a < b;
        break;
      }
    }
    if (!ok) voldaan = false;
    resultaten.push({ veld: v.veld, operator: v.operator, voldaan: ok });
  }
  return { voldaan, resultaten };
}

export interface WerkstroomSimulatieUitkomst {
  ok: boolean;
  zouUitvoeren: boolean;
  foutCode?: string;
  redenUk: string;
  redenNl: string;
  filterVoldaan: boolean;
  voorwaardenUitkomst: Array<{ veld: string; operator: WerkstroomVoorwaardeOperator; voldaan: boolean }>;
  stappenVoorbeeld: Array<{
    volgorde: number;
    stapId: string;
    dienst: string;
    actie: string;
    status: 'zou_uitvoeren' | 'overgeslagen' | 'geweigerd';
    volgendeDiepte?: number;
  }>;
}

/** Симуляція (dry-run) потоку без побічних ефектів та записів у базу даних. */
export function simuleerWerkstroom(
  werkstroom: WerkstroomDefinitie,
  gebeurtenis: {
    gebeurtenisSoort?: string;
    bronDienst?: string;
    payload?: Record<string, unknown>;
    diepte?: number;
    eerdereWerkstroomIdsInKeten?: readonly string[];
  } = {},
): WerkstroomSimulatieUitkomst {
  if (werkstroom.noodstop) {
    return {
      ok: false,
      zouUitvoeren: false,
      foutCode: WERKSTROOM_NOODSTOP_ACTIEF_CODE,
      redenUk: WERKSTROOM_FOUT_TEKST.WERKSTROOM_NOODSTOP_ACTIEF.uk,
      redenNl: WERKSTROOM_FOUT_TEKST.WERKSTROOM_NOODSTOP_ACTIEF.nl,
      filterVoldaan: false,
      voorwaardenUitkomst: [],
      stappenVoorbeeld: [],
    };
  }
  const diepte = Number.isInteger(gebeurtenis.diepte) ? Number(gebeurtenis.diepte) : 0;
  const ketenCheck = controleerWerkstroomKeten({
    diepte,
    werkstroomId: werkstroom.id ?? werkstroom.slug,
    eerdereWerkstroomIdsInKeten: gebeurtenis.eerdereWerkstroomIdsInKeten ?? [],
  });
  if (!ketenCheck.ok) {
    return {
      ok: false,
      zouUitvoeren: false,
      foutCode: ketenCheck.fout,
      redenUk: ketenCheck.redenUk,
      redenNl: ketenCheck.redenNl,
      filterVoldaan: false,
      voorwaardenUitkomst: [],
      stappenVoorbeeld: [],
    };
  }

  const schoon = schoneWerkstroom(werkstroom, werkstroom.ruimte);
  if (!schoon.ok) {
    return {
      ok: false,
      zouUitvoeren: false,
      foutCode: schoon.fout,
      redenUk: schoon.redenUk,
      redenNl: schoon.redenNl,
      filterVoldaan: false,
      voorwaardenUitkomst: [],
      stappenVoorbeeld: [],
    };
  }

  const payload = gebeurtenis.payload ?? {};
  const filterVoldaan = matchtTriggerFilter(schoon.werkstroom.triggerFilter, payload);
  const vw = evalueerWerkstroomVoorwaarden(schoon.werkstroom.voorwaarden, {
    payload,
    bronDienst: gebeurtenis.bronDienst ?? 'handmatig',
    gebeurtenisSoort: gebeurtenis.gebeurtenisSoort ?? schoon.werkstroom.triggerSoort,
    ruimte: schoon.werkstroom.ruimte,
  });

  const zouUitvoeren = filterVoldaan && vw.voldaan;
  const stappenVoorbeeld = schoon.werkstroom.stappen.map((s) => ({
    volgorde: s.volgorde,
    stapId: s.id,
    dienst: s.dienst,
    actie: s.actie,
    status: (zouUitvoeren ? 'zou_uitvoeren' : 'overgeslagen') as 'zou_uitvoeren' | 'overgeslagen',
    ...(s.actie === 'gebeurtenis.publiceren' || s.geeftGebeurtenis ? { volgendeDiepte: diepte + 1 } : {}),
  }));

  return {
    ok: true,
    zouUitvoeren,
    redenUk: zouUitvoeren
      ? 'Умови виконано: усі кроки готові до безпечного запуску.'
      : 'Умови або фільтр тригера не збіглися — кроки буде пропущено.',
    redenNl: zouUitvoeren
      ? 'Voorwaarden voldaan: alle stappen zijn klaar voor veilige uitvoering.'
      : 'Triggerfilter of voorwaarden komen niet overeen — stappen worden overgeslagen.',
    filterVoldaan,
    voorwaardenUitkomst: vw.resultaten,
    stappenVoorbeeld,
  };
}
