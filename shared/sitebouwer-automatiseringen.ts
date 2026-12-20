// SITEBOUWER-008 (`SB-VNEXT-55`) — чисті типи, валідатор ациклічності (DAG), обчислювач умов та 6 стартових шаблонів автоматизацій.
// Pure module (без вбудованих модулів Node, без DOM, без Array.at, без String.replaceAll, без імпорту прапорців).
import { maakId, type BouwerTaal } from './sitebouwer-model';

export const MAX_AUTOMATISERING_DIEPTE = 25;
export const MAX_AUTOMATISERING_KNOPEN = 100;

export const TRIGGER_SOORTEN = [
  'formulier_inzending',
  'blog_bericht_gepubliceerd',
  'blog_reactie',
  'cms_item_gewijzigd',
  'boeking_aangemaakt',
  'tijdschema',
  'inkomende_webhook',
] as const;

export type TriggerSoort = (typeof TRIGGER_SOORTEN)[number];

export const KNOOP_SOORTEN = ['trigger', 'voorwaarde', 'vertraging', 'actie'] as const;
export type AutomatiseringKnoopSoort = (typeof KNOOP_SOORTEN)[number];

export const AUTOMATISERING_ACTIE_SOORTEN = [
  'crm_contact_opslaan',
  'mail_versturen',
  'agenda_boeking',
  'taak_aanmaken',
  'melding_sturen',
  'werkblad_blok_bijwerken',
  'uitgaande_webhook',
  'cms_item_bijwerken',
] as const;

export type AutomatiseringActieSoort = (typeof AUTOMATISERING_ACTIE_SOORTEN)[number];

export const VOORWAARDE_OPERATOREN = ['eq', 'neq', 'contains', 'gt', 'lt', 'exists'] as const;
export type VoorwaardeOperator = (typeof VOORWAARDE_OPERATOREN)[number];

export interface VoorwaardeRegel {
  veld: string;
  operator: VoorwaardeOperator;
  waarde?: unknown;
}

export interface AutomatiseringKnoop {
  id: string;
  soort: AutomatiseringKnoopSoort;
  titel?: string;
  triggerSoort?: TriggerSoort;
  actieSoort?: AutomatiseringActieSoort;
  voorwaarde?: VoorwaardeRegel;
  voorwaarden?: VoorwaardeRegel[];
  combineerMet?: 'all' | 'any';
  vertragingSec?: number;
  config?: Record<string, unknown>;
  positie?: { x: number; y: number };
}

export interface AutomatiseringRand {
  id: string;
  vanKnoopId: string;
  naarKnoopId: string;
  tak?: 'ja' | 'nee' | 'altijd';
  label?: string;
}

export interface SiteAutomatisering {
  id: string;
  siteId: string;
  naam: string;
  actief: boolean;
  triggerSoort: TriggerSoort;
  triggerConfig: Record<string, unknown>;
  knopen: AutomatiseringKnoop[];
  randen: AutomatiseringRand[];
  versie: number;
  uitvoeringenTeller: number;
  aangemaaktOp?: string;
  bijgewerktOp?: string;
}

export type AutomatiseringRunStatus = 'bezig' | 'geslaagd' | 'mislukt' | 'overgeslagen';

export interface AutomatiseringRunStap {
  knoopId: string;
  soort: AutomatiseringKnoopSoort;
  actieSoort?: AutomatiseringActieSoort;
  titel: string;
  status: 'geslaagd' | 'mislukt' | 'overgeslagen';
  duurMs: number;
  uitkomst?: unknown;
  fout?: string;
}

export interface SiteAutomatiseringRun {
  id: string;
  siteId: string;
  automatiseringId: string;
  status: AutomatiseringRunStatus;
  bronGebeurtenis: string;
  stappenLog: AutomatiseringRunStap[];
  foutTekst: string;
  gestartOp: string;
  voltooidOp?: string;
}

export interface DagValidatieResultaat {
  ok: boolean;
  fouten: string[];
  topologischeVolgorde: string[];
  maxDiepte: number;
}

export interface AutomatiseringSjabloon {
  id: string;
  naam: { uk: string; nl: string };
  beschrijving: { uk: string; nl: string };
  categorie: { uk: string; nl: string };
  triggerSoort: TriggerSoort;
  triggerConfig: Record<string, unknown>;
  knopen: AutomatiseringKnoop[];
  randen: AutomatiseringRand[];
}

export const TRIGGER_LABELS: Record<TriggerSoort, { uk: string; nl: string }> = {
  formulier_inzending: { uk: 'Надсилання форми', nl: 'Formulierinzending' },
  blog_bericht_gepubliceerd: { uk: 'Опубліковано статтю блогу', nl: 'Blogbericht gepubliceerd' },
  blog_reactie: { uk: 'Новий коментар у блозі', nl: 'Nieuwe blogreactie' },
  cms_item_gewijzigd: { uk: 'Змінено запис CMS', nl: 'CMS-item gewijzigd' },
  boeking_aangemaakt: { uk: 'Створено бронювання', nl: 'Boeking aangemaakt' },
  tijdschema: { uk: 'За розкладом', nl: 'Tijdschema' },
  inkomende_webhook: { uk: 'Вхідний вебвиклик (HMAC)', nl: 'Inkomende webhook (HMAC)' },
};

export const ACTIE_LABELS: Record<AutomatiseringActieSoort, { uk: string; nl: string }> = {
  crm_contact_opslaan: { uk: 'Зберегти контакт у CRM', nl: 'Contact opslaan in CRM' },
  mail_versturen: { uk: 'Надіслати листа', nl: 'E-mail versturen' },
  agenda_boeking: { uk: 'Створити запис у календарі', nl: 'Agendaboeking aanmaken' },
  taak_aanmaken: { uk: 'Створити завдання', nl: 'Taak aanmaken' },
  melding_sturen: { uk: 'Надіслати сповіщення', nl: 'Melding sturen' },
  werkblad_blok_bijwerken: { uk: 'Оновити блок на Werkblad', nl: 'Werkblad-blok bijwerken' },
  uitgaande_webhook: { uk: 'Вихідний вебвиклик (HTTPS)', nl: 'Uitgaande webhook (HTTPS)' },
  cms_item_bijwerken: { uk: 'Оновити запис CMS', nl: 'CMS-item bijwerken' },
};

export const VOORWAARDE_OPERATOR_LABELS: Record<VoorwaardeOperator, { uk: string; nl: string }> = {
  eq: { uk: 'Дорівнює (=)', nl: 'Is gelijk aan (=)' },
  neq: { uk: 'Не дорівнює (≠)', nl: 'Is ongelijk aan (≠)' },
  contains: { uk: 'Містить', nl: 'Bevat' },
  gt: { uk: 'Більше (>)', nl: 'Groter dan (>)' },
  lt: { uk: 'Менше (<)', nl: 'Kleiner dan (<)' },
  exists: { uk: 'Заповнено / існує', nl: 'Bestaat / ingevuld' },
};

const VERBODEN_PAD_DELEN = new Set(['__proto__', 'constructor', 'prototype']);
const TRIGGER_SET = new Set<string>(TRIGGER_SOORTEN);
const KNOOP_SET = new Set<string>(KNOOP_SOORTEN);
const ACTIE_SET = new Set<string>(AUTOMATISERING_ACTIE_SOORTEN);
const OPERATOR_SET = new Set<string>(VOORWAARDE_OPERATOREN);

export function isGeldigeTriggerSoort(v: unknown): v is TriggerSoort {
  return typeof v === 'string' && TRIGGER_SET.has(v);
}

export function isGeldigeAutomatiseringActieSoort(v: unknown): v is AutomatiseringActieSoort {
  return typeof v === 'string' && ACTIE_SET.has(v);
}

export function isGeldigeVoorwaardeOperator(v: unknown): v is VoorwaardeOperator {
  return typeof v === 'string' && OPERATOR_SET.has(v);
}

/** Безпечне читання значення за шляхом із крапками (наприклад, `contact.email`) без доступу до прототипу. */
export function leesVeldPad(context: Record<string, unknown>, veldPad: string): unknown {
  const schoonPad = String(veldPad || '').trim();
  if (!schoonPad) return undefined;
  const delen = schoonPad.split('.');
  let huidig: unknown = context;
  for (let i = 0; i < delen.length; i += 1) {
    const seg = delen[i];
    if (!seg || VERBODEN_PAD_DELEN.has(seg)) return undefined;
    if (huidig === null || typeof huidig !== 'object') return undefined;
    if (Array.isArray(huidig)) {
      const idx = Number(seg);
      if (!Number.isInteger(idx) || idx < 0 || idx >= huidig.length) return undefined;
      huidig = huidig[idx];
      continue;
    }
    const obj = huidig as Record<string, unknown>;
    if (!Object.prototype.hasOwnProperty.call(obj, seg)) return undefined;
    huidig = obj[seg];
  }
  return huidig;
}

function waardenGelijk(actueel: unknown, verwacht: unknown): boolean {
  if (actueel === verwacht) return true;
  if (actueel === undefined || actueel === null || verwacht === undefined || verwacht === null) {
    return false;
  }
  if (typeof actueel === 'number' && typeof verwacht === 'number') {
    return Number.isFinite(actueel) && Number.isFinite(verwacht) && actueel === verwacht;
  }
  if (typeof actueel === 'boolean' || typeof verwacht === 'boolean') {
    return String(actueel).trim().toLowerCase() === String(verwacht).trim().toLowerCase();
  }
  if (typeof actueel !== 'object' && typeof verwacht !== 'object') {
    return String(actueel).trim().toLowerCase() === String(verwacht).trim().toLowerCase();
  }
  return false;
}

function naarGetal(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string') {
    const s = v.trim();
    if (!s) return null;
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/** Чистий обчислювач одиничної умови (`eq | neq | contains | gt | lt | exists`). */
export function evalueerVoorwaarde(
  regel: VoorwaardeRegel,
  context: Record<string, unknown>,
): boolean {
  if (!regel || typeof regel.veld !== 'string' || !isGeldigeVoorwaardeOperator(regel.operator)) {
    return false;
  }
  const actueel = leesVeldPad(context, regel.veld);
  const verwacht = regel.waarde;

  switch (regel.operator) {
    case 'exists': {
      if (actueel === undefined || actueel === null) return false;
      if (typeof actueel === 'string') return actueel.trim().length > 0;
      if (Array.isArray(actueel)) return actueel.length > 0;
      return true;
    }
    case 'eq':
      return waardenGelijk(actueel, verwacht);
    case 'neq':
      return !waardenGelijk(actueel, verwacht);
    case 'contains': {
      const naald = verwacht === undefined || verwacht === null ? '' : String(verwacht).toLowerCase();
      if (!naald) return true;
      if (Array.isArray(actueel)) {
        for (let i = 0; i < actueel.length; i += 1) {
          if (String(actueel[i] ?? '').toLowerCase().includes(naald)) return true;
        }
        return false;
      }
      if (actueel === undefined || actueel === null) return false;
      return String(actueel).toLowerCase().includes(naald);
    }
    case 'gt': {
      const a = naarGetal(actueel);
      const b = naarGetal(verwacht);
      return a !== null && b !== null && a > b;
    }
    case 'lt': {
      const a = naarGetal(actueel);
      const b = naarGetal(verwacht);
      return a !== null && b !== null && a < b;
    }
    default:
      return false;
  }
}

/** Обчислює групу правил умови (`all` або `any`). */
export function evalueerVoorwaardeGroep(
  regels: readonly VoorwaardeRegel[],
  combineerMet: 'all' | 'any' = 'all',
  context: Record<string, unknown>,
): boolean {
  if (!Array.isArray(regels) || regels.length === 0) return true;
  if (combineerMet === 'any') {
    for (let i = 0; i < regels.length; i += 1) {
      if (evalueerVoorwaarde(regels[i], context)) return true;
    }
    return false;
  }
  for (let i = 0; i < regels.length; i += 1) {
    if (!evalueerVoorwaarde(regels[i], context)) return false;
  }
  return true;
}

/**
 * Перевіряє граф автоматизації на ациклічність (DAG), коректність типів вузлів,
 * ребер та дотримання максимальної глибини `25` вузлів.
 */
export function valideerAutomatiseringDag(
  knopen: readonly AutomatiseringKnoop[],
  randen: readonly AutomatiseringRand[] = [],
  maxDiepteLimiet: number = MAX_AUTOMATISERING_DIEPTE,
): DagValidatieResultaat {
  const fouten: string[] = [];
  if (!Array.isArray(knopen) || knopen.length === 0) {
    return {
      ok: false,
      fouten: ['DAG_KNOPEN_LEEG'],
      topologischeVolgorde: [],
      maxDiepte: 0,
    };
  }
  if (knopen.length > MAX_AUTOMATISERING_KNOPEN) {
    fouten.push(`DAG_TE_VEEL_KNOPEN:${knopen.length}`);
  }

  const knoopKaart = new Map<string, AutomatiseringKnoop>();
  let aantalTriggers = 0;

  for (let i = 0; i < knopen.length; i += 1) {
    const k = knopen[i];
    if (!k || typeof k !== 'object') {
      fouten.push(`DAG_KNOOP_ONGELDIG:${i}`);
      continue;
    }
    const id = typeof k.id === 'string' ? k.id.trim() : '';
    if (!id) {
      fouten.push(`DAG_KNOOP_ID_ONTBREEKT:${i}`);
      continue;
    }
    if (knoopKaart.has(id)) {
      fouten.push(`DAG_DUBBEL_KNOOP_ID:${id}`);
      continue;
    }
    if (!KNOOP_SET.has(k.soort)) {
      fouten.push(`DAG_KNOOP_SOORT_ONGELDIG:${id}`);
      continue;
    }
    if (k.soort === 'trigger') {
      aantalTriggers += 1;
      if (k.triggerSoort !== undefined && !isGeldigeTriggerSoort(k.triggerSoort)) {
        fouten.push(`DAG_TRIGGER_ONGELDIG:${id}`);
      }
    }
    if (k.soort === 'actie') {
      if (!isGeldigeAutomatiseringActieSoort(k.actieSoort)) {
        fouten.push(`DAG_ACTIE_ONGELDIG:${id}`);
      }
    }
    if (k.soort === 'voorwaarde') {
      const lijst = k.voorwaarden && k.voorwaarden.length > 0
        ? k.voorwaarden
        : k.voorwaarde
          ? [k.voorwaarde]
          : [];
      for (let rIdx = 0; rIdx < lijst.length; rIdx += 1) {
        const regel = lijst[rIdx];
        if (!regel || typeof regel.veld !== 'string' || !regel.veld.trim() || !isGeldigeVoorwaardeOperator(regel.operator)) {
          fouten.push(`DAG_VOORWAARDE_ONGELDIG:${id}`);
        }
      }
    }
    if (k.soort === 'vertraging' && k.vertragingSec !== undefined) {
      if (typeof k.vertragingSec !== 'number' || !Number.isFinite(k.vertragingSec) || k.vertragingSec < 0 || k.vertragingSec > 86_400) {
        fouten.push(`DAG_VERTRAGING_ONGELDIG:${id}`);
      }
    }
    knoopKaart.set(id, k);
  }

  if (aantalTriggers === 0) {
    fouten.push('DAG_TRIGGER_ONTBREEKT');
  }

  const adj = new Map<string, string[]>();
  const inDegree = new Map<string, number>();
  for (const id of knoopKaart.keys()) {
    adj.set(id, []);
    inDegree.set(id, 0);
  }

  const gezieneRanden = new Set<string>();
  const veiligeRanden = Array.isArray(randen) ? randen : [];
  for (let i = 0; i < veiligeRanden.length; i += 1) {
    const rand = veiligeRanden[i];
    if (!rand || typeof rand !== 'object') {
      fouten.push(`DAG_RAND_ONGELDIG:${i}`);
      continue;
    }
    const van = typeof rand.vanKnoopId === 'string' ? rand.vanKnoopId.trim() : '';
    const naar = typeof rand.naarKnoopId === 'string' ? rand.naarKnoopId.trim() : '';
    if (!van || !naar || !knoopKaart.has(van) || !knoopKaart.has(naar)) {
      fouten.push(`DAG_RAND_KNOOP_ONTBREEKT:${rand.id || i}`);
      continue;
    }
    if (van === naar) {
      fouten.push(`DAG_CYCLUS_GEDETECTEERD:${van}->${naar}`);
      continue;
    }
    const sleutel = `${van}->${naar}::${rand.tak || 'altijd'}`;
    if (gezieneRanden.has(sleutel)) {
      fouten.push(`DAG_DUBBELE_RAND:${sleutel}`);
      continue;
    }
    gezieneRanden.add(sleutel);
    adj.get(van)!.push(naar);
    inDegree.set(naar, (inDegree.get(naar) ?? 0) + 1);
  }

  // Алгоритм Кана для топологічного сортування, виявлення циклів та обчислення максимальної глибини.
  const wachtrij: string[] = [];
  const diepte = new Map<string, number>();
  for (const [id, graad] of inDegree.entries()) {
    if (graad === 0) {
      wachtrij.push(id);
      diepte.set(id, 1);
    } else {
      diepte.set(id, 1);
    }
  }

  const topologischeVolgorde: string[] = [];
  let cursor = 0;
  let maxDiepte = knoopKaart.size > 0 ? 1 : 0;

  while (cursor < wachtrij.length) {
    const huidig = wachtrij[cursor];
    cursor += 1;
    topologischeVolgorde.push(huidig);
    const huidigeDiepte = diepte.get(huidig) ?? 1;
    if (huidigeDiepte > maxDiepte) maxDiepte = huidigeDiepte;

    const buren = adj.get(huidig) ?? [];
    for (let i = 0; i < buren.length; i += 1) {
      const buur = buren[i];
      const kandidaatDiepte = huidigeDiepte + 1;
      if (kandidaatDiepte > (diepte.get(buur) ?? 1)) {
        diepte.set(buur, kandidaatDiepte);
      }
      if (kandidaatDiepte > maxDiepte) {
        maxDiepte = kandidaatDiepte;
      }
      const nieuwGraad = (inDegree.get(buur) ?? 0) - 1;
      inDegree.set(buur, nieuwGraad);
      if (nieuwGraad === 0) {
        wachtrij.push(buur);
      }
    }
  }

  if (topologischeVolgorde.length !== knoopKaart.size) {
    const resterend: string[] = [];
    for (const [id, graad] of inDegree.entries()) {
      if (graad > 0) resterend.push(id);
    }
    fouten.push(`DAG_CYCLUS_GEDETECTEERD:${resterend.join(',')}`);
  }

  if (maxDiepte > maxDiepteLimiet) {
    fouten.push(`DAG_MAX_DIEPTE_OVERSCHREDEN:${maxDiepte}>${maxDiepteLimiet}`);
  }

  return {
    ok: fouten.length === 0,
    fouten,
    topologischeVolgorde,
    maxDiepte,
  };
}

/** 6 готових двомовних стартових шаблонів DAG-автоматизацій (без зовнішніх підписок, 0 €). */
export const AUTOMATISERING_SJABLONEN: readonly AutomatiseringSjabloon[] = [
  {
    id: 'formulier-crm-en-mail',
    naam: {
      uk: 'Заявка з форми → CRM + лист + сповіщення',
      nl: 'Formulierinzending → CRM + e-mail + melding',
    },
    beschrijving: {
      uk: 'Зберігає новий лід у CRM, перевіряє наявність пошти й надсилає підтвердження та сповіщення власнику.',
      nl: 'Slaat een nieuwe lead op in CRM, controleert het e-mailadres en verstuurt een bevestiging en eigenaarsmelding.',
    },
    categorie: { uk: 'Ліди та CRM', nl: 'Leads en CRM' },
    triggerSoort: 'formulier_inzending',
    triggerConfig: { formulierSleutel: 'contact' },
    knopen: [
      {
        id: 'n-trigger',
        soort: 'trigger',
        triggerSoort: 'formulier_inzending',
        titel: 'Заявка з форми · Formulierinzending',
      },
      {
        id: 'n-cond',
        soort: 'voorwaarde',
        titel: 'Пошта вказана? · E-mail aanwezig?',
        voorwaarde: { veld: 'contact.email', operator: 'exists' },
      },
      {
        id: 'n-crm',
        soort: 'actie',
        actieSoort: 'crm_contact_opslaan',
        titel: 'Створити контакт у CRM · CRM-contact opslaan',
        config: { notitie: 'Заявка з форми сайту {{bronPad}}' },
      },
      {
        id: 'n-mail',
        soort: 'actie',
        actieSoort: 'mail_versturen',
        titel: 'Підтвердити клієнту · Bevestigingsmail',
        config: {
          aan: '{{contact.email}}',
          onderwerp: 'Дякуємо за звернення · Bedankt voor uw bericht',
          tekst: 'Вітаємо, {{contact.naam}}! Ми отримали вашу заявку й скоро відповімо.',
        },
      },
      {
        id: 'n-meld',
        soort: 'actie',
        actieSoort: 'melding_sturen',
        titel: 'Сповістити власника · Melding sturen',
        config: {
          titel: 'Нова заявка з форми: {{contact.naam}}',
          bericht: 'Контакт {{contact.email}} збережено в CRM.',
        },
      },
    ],
    randen: [
      { id: 'e-1', vanKnoopId: 'n-trigger', naarKnoopId: 'n-cond', tak: 'altijd' },
      { id: 'e-2', vanKnoopId: 'n-cond', naarKnoopId: 'n-crm', tak: 'ja' },
      { id: 'e-3', vanKnoopId: 'n-crm', naarKnoopId: 'n-mail', tak: 'altijd' },
      { id: 'e-4', vanKnoopId: 'n-cond', naarKnoopId: 'n-meld', tak: 'nee' },
    ],
  },
  {
    id: 'blog-publicatie-webhook-en-melding',
    naam: {
      uk: 'Публікація статті блогу → сповіщення + HMAC-вебхук',
      nl: 'Blogbericht gepubliceerd → melding + HMAC-webhook',
    },
    beschrijving: {
      uk: 'Одразу після публікації статті сповіщає команду та надсилає підписану подію на зовнішній HTTPS-вебхук.',
      nl: 'Verstuurt direct na publicatie een melding en een ondertekende gebeurtenis naar een HTTPS-webhook.',
    },
    categorie: { uk: 'Блог і контент', nl: 'Blog en inhoud' },
    triggerSoort: 'blog_bericht_gepubliceerd',
    triggerConfig: {},
    knopen: [
      {
        id: 'n-trigger',
        soort: 'trigger',
        triggerSoort: 'blog_bericht_gepubliceerd',
        titel: 'Стаття опублікована · Blogbericht gepubliceerd',
      },
      {
        id: 'n-meld',
        soort: 'actie',
        actieSoort: 'melding_sturen',
        titel: 'Сповіщення про публікацію · Publicatiemelding',
        config: {
          titel: 'Опубліковано статтю: {{titel}}',
          bericht: 'Адреса публікації: /blog/{{slug}}',
        },
      },
      {
        id: 'n-hook',
        soort: 'actie',
        actieSoort: 'uitgaande_webhook',
        titel: 'Надіслати HTTPS-вебхук · HTTPS-webhook sturen',
        config: {
          url: 'https://hooks.example.com/blog-gepubliceerd',
          gebeurtenis: 'blog_bericht_gepubliceerd',
        },
      },
    ],
    randen: [
      { id: 'e-1', vanKnoopId: 'n-trigger', naarKnoopId: 'n-meld', tak: 'altijd' },
      { id: 'e-2', vanKnoopId: 'n-meld', naarKnoopId: 'n-hook', tak: 'altijd' },
    ],
  },
  {
    id: 'blog-reactie-moderatie',
    naam: {
      uk: 'Коментар у блозі → перевірка статусу → завдання модератору',
      nl: 'Blogreactie → statuscontrole → moderatietaak',
    },
    beschrijving: {
      uk: 'Якщо новий коментар очікує премодерації, автоматично створює завдання та сповіщення власнику.',
      nl: 'Maakt automatisch een taak en melding aan zodra een nieuwe reactie op goedkeuring wacht.',
    },
    categorie: { uk: 'Модерація', nl: 'Moderatie' },
    triggerSoort: 'blog_reactie',
    triggerConfig: {},
    knopen: [
      {
        id: 'n-trigger',
        soort: 'trigger',
        triggerSoort: 'blog_reactie',
        titel: 'Новий коментар · Nieuwe reactie',
      },
      {
        id: 'n-cond',
        soort: 'voorwaarde',
        titel: 'Потребує перевірки? · Wacht op keuring?',
        voorwaarde: { veld: 'status', operator: 'neq', waarde: 'goedgekeurd' },
      },
      {
        id: 'n-taak',
        soort: 'actie',
        actieSoort: 'taak_aanmaken',
        titel: 'Завдання на модерацію · Taak aanmaken',
        config: {
          titel: 'Перевірити коментар від {{auteurNaam}}',
          beschrijving: 'До статті {{berichtTitel}}: {{inhoud}}',
          prioriteit: 'hoog',
        },
      },
      {
        id: 'n-meld',
        soort: 'actie',
        actieSoort: 'melding_sturen',
        titel: 'Сповістити про коментар · Melding reactie',
        config: {
          titel: 'Новий коментар очікує схвалення',
          bericht: 'Автор: {{auteurNaam}}',
        },
      },
    ],
    randen: [
      { id: 'e-1', vanKnoopId: 'n-trigger', naarKnoopId: 'n-cond', tak: 'altijd' },
      { id: 'e-2', vanKnoopId: 'n-cond', naarKnoopId: 'n-taak', tak: 'ja' },
      { id: 'e-3', vanKnoopId: 'n-taak', naarKnoopId: 'n-meld', tak: 'altijd' },
    ],
  },
  {
    id: 'boeking-agenda-en-bevestiging',
    naam: {
      uk: 'Нове бронювання → подія в календарі + CRM + лист',
      nl: 'Nieuwe boeking → agenda + CRM + bevestigingsmail',
    },
    beschrijving: {
      uk: 'Синхронізує бронювання із календарем, фіксує клієнта в CRM та надсилає підтвердження.',
      nl: 'Zet een boeking om in een agenda-afspraak, bewaart de klant in CRM en stuurt een bevestiging.',
    },
    categorie: { uk: 'Бронювання й календар', nl: 'Boekingen en agenda' },
    triggerSoort: 'boeking_aangemaakt',
    triggerConfig: {},
    knopen: [
      {
        id: 'n-trigger',
        soort: 'trigger',
        triggerSoort: 'boeking_aangemaakt',
        titel: 'Бронювання створено · Boeking aangemaakt',
      },
      {
        id: 'n-agenda',
        soort: 'actie',
        actieSoort: 'agenda_boeking',
        titel: 'Додати до календаря · Agenda-item',
        config: {
          titel: 'Зустріч із {{klantNaam}}',
          duurMin: 45,
        },
      },
      {
        id: 'n-crm',
        soort: 'actie',
        actieSoort: 'crm_contact_opslaan',
        titel: 'Оновити картку CRM · CRM bijwerken',
        config: { notitie: 'Запис на зустріч ({{dienstNaam}})' },
      },
      {
        id: 'n-mail',
        soort: 'actie',
        actieSoort: 'mail_versturen',
        titel: 'Надіслати підтвердження · Bevestiging mailen',
        config: {
          aan: '{{klantEmail}}',
          onderwerp: 'Бронювання підтверджено · Boeking bevestigd',
          tekst: 'Чекаємо на вас у зручний час, {{klantNaam}}!',
        },
      },
    ],
    randen: [
      { id: 'e-1', vanKnoopId: 'n-trigger', naarKnoopId: 'n-agenda', tak: 'altijd' },
      { id: 'e-2', vanKnoopId: 'n-agenda', naarKnoopId: 'n-crm', tak: 'altijd' },
      { id: 'e-3', vanKnoopId: 'n-crm', naarKnoopId: 'n-mail', tak: 'altijd' },
    ],
  },
  {
    id: 'cms-wijziging-werkblad-sync',
    naam: {
      uk: 'Зміна запису CMS → віджет на Werkblad v3',
      nl: 'CMS-item gewijzigd → Werkblad v3-blok bijwerken',
    },
    beschrijving: {
      uk: 'Оновлює інформаційний блок на робочому столі Werkblad v3, коли запис CMS переходить у статус публікації.',
      nl: 'Werkt een Werkblad v3-blok bij zodra een CMS-item gepubliceerd wordt.',
    },
    categorie: { uk: 'CMS і Werkblad', nl: 'CMS en Werkblad' },
    triggerSoort: 'cms_item_gewijzigd',
    triggerConfig: {},
    knopen: [
      {
        id: 'n-trigger',
        soort: 'trigger',
        triggerSoort: 'cms_item_gewijzigd',
        titel: 'Запис CMS змінено · CMS-item gewijzigd',
      },
      {
        id: 'n-cond',
        soort: 'voorwaarde',
        titel: 'Опубліковано? · Gepubliceerd?',
        voorwaarde: { veld: 'status', operator: 'eq', waarde: 'gepubliceerd' },
      },
      {
        id: 'n-werkblad',
        soort: 'actie',
        actieSoort: 'werkblad_blok_bijwerken',
        titel: 'Оновити блок Werkblad · Werkblad bijwerken',
        config: {
          blokId: 'sb-cms-sync',
          titel: 'Оновлення CMS: {{titel}}',
        },
      },
      {
        id: 'n-meld',
        soort: 'actie',
        actieSoort: 'melding_sturen',
        titel: 'Сповістити про синхронізацію · Melding sync',
        config: {
          titel: 'Робочий стіл оновлено після зміни CMS',
          bericht: 'Запис «{{titel}}» синхронізовано з Werkblad v3.',
        },
      },
    ],
    randen: [
      { id: 'e-1', vanKnoopId: 'n-trigger', naarKnoopId: 'n-cond', tak: 'altijd' },
      { id: 'e-2', vanKnoopId: 'n-cond', naarKnoopId: 'n-werkblad', tak: 'ja' },
      { id: 'e-3', vanKnoopId: 'n-werkblad', naarKnoopId: 'n-meld', tak: 'altijd' },
    ],
  },
  {
    id: 'inkomende-webhook-of-tijdschema',
    naam: {
      uk: 'Вхідний вебхук / розклад → оновлення CMS + завдання',
      nl: 'Inkomende webhook / schema → CMS bijwerken + taak',
    },
    beschrijving: {
      uk: 'Приймає підписану подію або розклад, оновлює картку в CMS та створює контрольне завдання.',
      nl: 'Verwerkt een ondertekende webhook of planning, werkt een CMS-item bij en maakt een controle-taak aan.',
    },
    categorie: { uk: 'Інтеграції та розклад', nl: 'Integraties en planning' },
    triggerSoort: 'inkomende_webhook',
    triggerConfig: { beschrijving: 'HMAC-SHA256' },
    knopen: [
      {
        id: 'n-trigger',
        soort: 'trigger',
        triggerSoort: 'inkomende_webhook',
        titel: 'Підписаний вхідний вебхук · Ondertekende webhook',
      },
      {
        id: 'n-delay',
        soort: 'vertraging',
        titel: 'Пауза 1 с перед записом · Korte pauze 1 s',
        vertragingSec: 1,
      },
      {
        id: 'n-cms',
        soort: 'actie',
        actieSoort: 'cms_item_bijwerken',
        titel: 'Оновити запис CMS · CMS-item bijwerken',
        config: {
          collectieSleutel: 'nieuws',
          status: 'gepubliceerd',
        },
      },
      {
        id: 'n-taak',
        soort: 'actie',
        actieSoort: 'taak_aanmaken',
        titel: 'Створити контрольне завдання · Controletaak',
        config: {
          titel: 'Перевірити оновлення з вхідного вебхука',
          prioriteit: 'normaal',
        },
      },
    ],
    randen: [
      { id: 'e-1', vanKnoopId: 'n-trigger', naarKnoopId: 'n-delay', tak: 'altijd' },
      { id: 'e-2', vanKnoopId: 'n-delay', naarKnoopId: 'n-cms', tak: 'altijd' },
      { id: 'e-3', vanKnoopId: 'n-cms', naarKnoopId: 'n-taak', tak: 'altijd' },
    ],
  },
];

function kloon<T>(waarde: T): T {
  return JSON.parse(JSON.stringify(waarde)) as T;
}

/** Створює копію готового шаблону автоматизації для обраного сайту й мови. */
export function maakAutomatiseringVanSjabloon(
  sjabloonId: string,
  siteId: string,
  taal: BouwerTaal = 'uk',
): Omit<SiteAutomatisering, 'id' | 'versie' | 'uitvoeringenTeller'> | null {
  const sjabloon = AUTOMATISERING_SJABLONEN.find((s) => s.id === sjabloonId);
  if (!sjabloon) return null;
  const gekloondKnopen = kloon(sjabloon.knopen);
  const gekloondRanden = kloon(sjabloon.randen);
  return {
    siteId,
    naam: sjabloon.naam[taal],
    actief: true,
    triggerSoort: sjabloon.triggerSoort,
    triggerConfig: kloon(sjabloon.triggerConfig),
    knopen: gekloondKnopen,
    randen: gekloondRanden,
  };
}

/** Генерує унікальний вузол DAG із безпечними типовими налаштуваннями. */
export function maakNieuweAutomatiseringKnoop(
  soort: AutomatiseringKnoopSoort,
  taal: BouwerTaal = 'uk',
): AutomatiseringKnoop {
  const id = maakId('knoop');
  if (soort === 'trigger') {
    return {
      id,
      soort: 'trigger',
      triggerSoort: 'formulier_inzending',
      titel: taal === 'uk' ? 'Подія запуску' : 'Starttrigger',
    };
  }
  if (soort === 'voorwaarde') {
    return {
      id,
      soort: 'voorwaarde',
      titel: taal === 'uk' ? 'Перевірка умови' : 'Voorwaarde controleren',
      voorwaarde: { veld: 'contact.email', operator: 'exists' },
    };
  }
  if (soort === 'vertraging') {
    return {
      id,
      soort: 'vertraging',
      titel: taal === 'uk' ? 'Затримка (сек)' : 'Vertraging (sec)',
      vertragingSec: 5,
    };
  }
  return {
    id,
    soort: 'actie',
    actieSoort: 'melding_sturen',
    titel: taal === 'uk' ? 'Надіслати сповіщення' : 'Melding sturen',
    config: { titel: taal === 'uk' ? 'Подія автоматизації' : 'Automatiseringsmelding', bericht: '' },
  };
}
