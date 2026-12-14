// SITEBOUWER-009 (Блок 5) — чиста модель візуальних автоматизацій (DAG: тригер -> умова / затримка -> дія),
// валідатор ациклічного графу, обчислювач умов та перевірка безпечних URL для вебхуків.
// Pure shared module for visual automation DAG validation and condition evaluation.
import { normaliseerSlug, type BouwerTaal } from './sitebouwer-model';

export const MAX_AUTOMATISERING_KNOPEN = 100 as const;
export const MAX_AUTOMATISERING_VERTRAGING_MIN = 43_200 as const; // 30 днів

export const AUTOMATISERING_TRIGGERS = [
  { id: 'formulier.ingezonden', uk: 'Надіслано форму v4', nl: 'Formulier v4 ingezonden' },
  { id: 'aanbod.bestelling', uk: 'Оформлено замовлення пропозиції', nl: 'Aanbodbestelling ontvangen' },
  { id: 'afspraak.geboekt', uk: 'Заброньовано зустріч', nl: 'Afspraak geboekt' },
  { id: 'blog.reactie', uk: 'Додано коментар до блогу', nl: 'Blogreactie geplaatst' },
  { id: 'cms.item_gepubliceerd', uk: 'Опубліковано запис CMS', nl: 'CMS-item gepubliceerd' },
  { id: 'webhook.inkomend', uk: 'Отримано вхідний тригер', nl: 'Inkomende trigger ontvangen' },
] as const;

export type AutomatiseringTriggerSoort = (typeof AUTOMATISERING_TRIGGERS)[number]['id'];

export const AUTOMATISERING_KNOOP_SOORTEN = ['trigger', 'voorwaarde', 'vertraging', 'actie'] as const;
export type AutomatiseringKnoopSoort = (typeof AUTOMATISERING_KNOOP_SOORTEN)[number];

export const AUTOMATISERING_ACTIES = [
  { id: 'crm.lead', uk: 'Створити або оновити контакт у CRM', nl: 'CRM-klant aanmaken of bijwerken' },
  { id: 'mail.sturen', uk: 'Сформувати лист у Пошті', nl: 'E-mail opstellen of versturen' },
  { id: 'agenda.afspraak', uk: 'Додати подію до Календаря', nl: 'Gebeurtenis toevoegen aan Agenda' },
  { id: 'taak.aanmaken', uk: 'Створити завдання в системі задач', nl: 'Taak aanmaken in takenlijst' },
  { id: 'melding.sturen', uk: 'Надіслати сповіщення власнику', nl: 'Melding sturen naar eigenaar' },
  { id: 'werkblad.notitie', uk: 'Записати нотатку для Робочого столу', nl: 'Notitie opslaan voor Werkblad' },
  { id: 'http.webhook', uk: 'Викликати зовнішній HTTPS-вебхук', nl: 'Externe HTTPS-webhook aanroepen' },
] as const;

export type AutomatiseringActieSoort = (typeof AUTOMATISERING_ACTIES)[number]['id'];

export interface AutomatiseringKnoop {
  id: string;
  soort: AutomatiseringKnoopSoort;
  label: string;
  actieSoort?: AutomatiseringActieSoort;
  x: number;
  y: number;
  config: Record<string, unknown>;
}

export interface AutomatiseringVerbinding {
  id: string;
  vanKnoopId: string;
  naarKnoopId: string;
  tak?: 'ja' | 'nee' | 'volgende';
}

export interface SiteAutomatisering {
  id: string;
  siteId: string;
  sleutel: string;
  titel: string;
  omschrijving: string;
  triggerSoort: AutomatiseringTriggerSoort;
  triggerConfig: Record<string, unknown>;
  knopen: AutomatiseringKnoop[];
  verbindingen: AutomatiseringVerbinding[];
  actief: boolean;
  versie: number;
  aangemaaktOp?: string;
  bijgewerktOp?: string;
}

export type AutomatiseringRunStatus = 'wachtend' | 'bezig' | 'voltooid' | 'mislukt' | 'geannuleerd';

export interface AutomatiseringRunLogItem {
  tijdstip: string;
  knoopId: string;
  soort: AutomatiseringKnoopSoort;
  status: 'uitgevoerd' | 'wachtend' | 'overgeslagen' | 'mislukt';
  samenvatting: string;
}

export interface AutomatiseringRun {
  id: string;
  automatiseringId: string;
  siteId: string;
  triggerSleutel: string;
  idempotentieSleutel: string;
  status: AutomatiseringRunStatus;
  huidigeKnoopId: string;
  context: Record<string, unknown>;
  log: AutomatiseringRunLogItem[];
  fout: string;
  uitvoerenNa: string;
  aangemaaktOp: string;
  bijgewerktOp: string;
  afgerondOp: string | null;
}

const SLEUTEL_RE = /^[a-z0-9]([a-z0-9_-]{0,62}[a-z0-9])?$/;

export function normaliseerAutomatiseringSleutel(invoer: unknown, fallback = 'auto-stroom'): string {
  const s = normaliseerSlug(String(invoer ?? '').trim() || fallback)
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^[-_]+|[-_]+$/g, '')
    .slice(0, 64);
  if (!s) return fallback;
  if (s.length === 1) return `${s}-1`;
  return SLEUTEL_RE.test(s) ? s : fallback;
}

/** Синтаксичний захист від SSRF для HTTP-вебхуків (додатково сервер використовує pinnedFetch з DNS-пінінгом). */
export function isVeiligePubliekeWebhookUrl(rawUrl: unknown): { ok: boolean; reden?: string } {
  const s = String(rawUrl ?? '').trim();
  if (!s) return { ok: false, reden: 'WEBHOOK_URL_ONTBREEKT' };
  let url: URL;
  try {
    url = new URL(s);
  } catch {
    return { ok: false, reden: 'WEBHOOK_URL_ONGELDIG' };
  }
  if (url.protocol !== 'https:') {
    return { ok: false, reden: 'WEBHOOK_ALLEEN_HTTPS' };
  }
  const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) {
    return { ok: false, reden: 'WEBHOOK_SSRF_GEWEIGERD' };
  }
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
    const delen = host.split('.').map(Number);
    const [a, b] = delen;
    if (
      delen.some((n) => !Number.isInteger(n) || n > 255)
      || a === 0
      || a === 10
      || a === 127
      || (a === 169 && b === 254)
      || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && b === 168)
      || (a === 100 && b >= 64 && b <= 127)
      || a >= 224
    ) {
      return { ok: false, reden: 'WEBHOOK_SSRF_GEWEIGERD' };
    }
  }
  if (host.includes(':')) {
    if (host === '::1' || host === '::' || host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe80') || host.includes('127.0.0.1') || host.includes('7f00:1')) {
      return { ok: false, reden: 'WEBHOOK_SSRF_GEWEIGERD' };
    }
  }
  return { ok: true };
}

/** Перевіряє граф автоматизації на цикли, ліміт вузлів, коректні ребра, затримки та безпечні вебхуки. */
export function valideerAutomatiseringDag(
  knopen: readonly AutomatiseringKnoop[],
  verbindingen: readonly AutomatiseringVerbinding[],
): { ok: boolean; volgorde: string[]; fout?: string; fouten: string[] } {
  const fouten: string[] = [];
  if (!Array.isArray(knopen) || knopen.length === 0) {
    return { ok: false, volgorde: [], fout: 'AUTOMATISERING_KNOPEN_ONTBREKEN', fouten: ['AUTOMATISERING_KNOPEN_ONTBREKEN'] };
  }
  if (knopen.length > MAX_AUTOMATISERING_KNOPEN) {
    return { ok: false, volgorde: [], fout: 'AUTOMATISERING_TE_VEEL_KNOPEN', fouten: ['AUTOMATISERING_TE_VEEL_KNOPEN'] };
  }

  const knoopMap = new Map<string, AutomatiseringKnoop>();
  let triggerAantal = 0;
  for (const k of knopen) {
    if (!k || typeof k !== 'object' || !k.id) {
      fouten.push('KNOOP_ONGELDIG');
      continue;
    }
    if (knoopMap.has(k.id)) {
      fouten.push(`DUBBELE_KNOOP:${k.id}`);
      continue;
    }
    if (!AUTOMATISERING_KNOOP_SOORTEN.includes(k.soort)) {
      fouten.push(`ONBEKENDE_KNOOP_SOORT:${k.id}`);
    }
    if (k.soort === 'trigger') triggerAantal += 1;
    if (k.soort === 'vertraging') {
      const min = Number(k.config?.minuten ?? k.config?.delayMinutes ?? 0);
      if (!Number.isFinite(min) || min < 0 || min > MAX_AUTOMATISERING_VERTRAGING_MIN) {
        fouten.push(`VERTRAGING_ONGELDIG:${k.id}`);
      }
    }
    if (k.soort === 'actie') {
      if (!k.actieSoort || !AUTOMATISERING_ACTIES.some((a) => a.id === k.actieSoort)) {
        fouten.push(`ONBEKENDE_ACTIE:${k.id}`);
      } else if (k.actieSoort === 'http.webhook') {
        const urlChk = isVeiligePubliekeWebhookUrl(k.config?.url);
        if (!urlChk.ok) fouten.push(`${urlChk.reden || 'WEBHOOK_ONGELDIG'}:${k.id}`);
      }
    }
    knoopMap.set(k.id, k);
  }

  if (triggerAantal === 0) fouten.push('AUTOMATISERING_TRIGGER_ONTBREEKT');

  const inGraad = new Map<string, number>();
  const uitLijst = new Map<string, string[]>();
  for (const id of knoopMap.keys()) {
    inGraad.set(id, 0);
    uitLijst.set(id, []);
  }

  for (const v of verbindingen || []) {
    if (!v || !knoopMap.has(v.vanKnoopId) || !knoopMap.has(v.naarKnoopId)) {
      fouten.push('VERBINDING_ONGELDIGE_KNOOP');
      continue;
    }
    if (v.vanKnoopId === v.naarKnoopId) {
      return { ok: false, volgorde: [], fout: 'AUTOMATISERING_CYCLUS_GEDETECTEERD', fouten: ['AUTOMATISERING_CYCLUS_GEDETECTEERD'] };
    }
    uitLijst.get(v.vanKnoopId)!.push(v.naarKnoopId);
    inGraad.set(v.naarKnoopId, (inGraad.get(v.naarKnoopId) ?? 0) + 1);
  }

  // Алгоритм Кана для виявлення циклів у DAG
  const wachtrij: string[] = [];
  for (const [id, graad] of inGraad.entries()) {
    if (graad === 0) wachtrij.push(id);
  }
  const volgorde: string[] = [];
  while (wachtrij.length > 0) {
    const huidig = wachtrij.shift()!;
    volgorde.push(huidig);
    for (const volgende of uitLijst.get(huidig) || []) {
      const nieuwGraad = (inGraad.get(volgende) ?? 0) - 1;
      inGraad.set(volgende, nieuwGraad);
      if (nieuwGraad === 0) wachtrij.push(volgende);
    }
  }

  if (volgorde.length < knoopMap.size) {
    return {
      ok: false,
      volgorde: [],
      fout: 'AUTOMATISERING_CYCLUS_GEDETECTEERD',
      fouten: [...fouten, 'AUTOMATISERING_CYCLUS_GEDETECTEERD'],
    };
  }

  return {
    ok: fouten.length === 0,
    volgorde,
    ...(fouten.length > 0 ? { fout: fouten[0] } : {}),
    fouten,
  };
}

export function leesWaardeOpPad(obj: Record<string, unknown>, pad: string): unknown {
  const delen = String(pad || '').split('.').map((s) => s.trim()).filter(Boolean);
  let cur: unknown = obj;
  for (const d of delen) {
    if (!cur || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[d];
  }
  return cur;
}

export function evalueerAutomatiseringVoorwaarde(
  config: Record<string, unknown>,
  context: Record<string, unknown>,
): boolean {
  const veld = String(config.veld || config.field || '').trim();
  if (!veld) return true;
  const op = String(config.op || config.operator || 'not_empty');
  const verwacht = String(config.waarde ?? config.value ?? '').trim();
  const raw = leesWaardeOpPad(context, veld);
  const str = Array.isArray(raw) ? raw.join(', ') : String(raw ?? '').trim();

  switch (op) {
    case 'eq':
      return str.toLowerCase() === verwacht.toLowerCase();
    case 'neq':
      return str.toLowerCase() !== verwacht.toLowerCase();
    case 'contains':
      return str.toLowerCase().includes(verwacht.toLowerCase());
    case 'not_empty':
      return str.length > 0 && str !== 'false';
    case 'empty':
      return str.length === 0 || str === 'false';
    case 'gt':
      return Number(str) > Number(verwacht);
    case 'lt':
      return Number(str) < Number(verwacht);
    default:
      return Boolean(raw);
  }
}

export function standaardAutomatiseringVoorSite(siteId: string, taal: BouwerTaal = 'uk'): Omit<SiteAutomatisering, 'id'> {
  const uk = taal === 'uk';
  return {
    siteId,
    sleutel: 'welkom-lead-crm',
    titel: uk ? 'Вітальний ланцюжок для заявок' : 'Welkomststroom voor aanvragen',
    omschrijving: uk
      ? 'Після заявки з форми перевіряє наявність пошти, створює лід у CRM і через 5 хв надсилає нагадування.'
      : 'Controleert na een formulierinzending het e-mailadres, maakt een CRM-lead aan en stuurt na 5 min een melding.',
    triggerSoort: 'formulier.ingezonden',
    triggerConfig: {},
    knopen: [
      {
        id: 'k-trigger',
        soort: 'trigger',
        label: uk ? 'Нова заявка з форми' : 'Formulier ingezonden',
        x: 40,
        y: 80,
        config: { triggerSoort: 'formulier.ingezonden' },
      },
      {
        id: 'k-voorwaarde',
        soort: 'voorwaarde',
        label: uk ? 'Є електронна пошта?' : 'E-mailadres aanwezig?',
        x: 260,
        y: 80,
        config: { veld: 'contact.email', op: 'not_empty', waarde: '' },
      },
      {
        id: 'k-actie-crm',
        soort: 'actie',
        label: uk ? 'Передати до CRM' : 'Opslaan in CRM',
        actieSoort: 'crm.lead',
        x: 480,
        y: 40,
        config: { titel: uk ? 'Заявка з сайту' : 'Website-aanvraag' },
      },
      {
        id: 'k-vertraging',
        soort: 'vertraging',
        label: uk ? 'Пауза 5 хв' : 'Wacht 5 min',
        x: 480,
        y: 140,
        config: { minuten: 5 },
      },
      {
        id: 'k-actie-melding',
        soort: 'actie',
        label: uk ? 'Надіслати сповіщення' : 'Melding sturen',
        actieSoort: 'melding.sturen',
        x: 700,
        y: 140,
        config: { titel: uk ? 'Нагадування обробити заявку' : 'Herinnering aanvraag opvolgen' },
      },
    ],
    verbindingen: [
      { id: 'e-1', vanKnoopId: 'k-trigger', naarKnoopId: 'k-voorwaarde', tak: 'volgende' },
      { id: 'e-2', vanKnoopId: 'k-voorwaarde', naarKnoopId: 'k-actie-crm', tak: 'ja' },
      { id: 'e-3', vanKnoopId: 'k-actie-crm', naarKnoopId: 'k-vertraging', tak: 'volgende' },
      { id: 'e-4', vanKnoopId: 'k-vertraging', naarKnoopId: 'k-actie-melding', tak: 'volgende' },
    ],
    actief: true,
    versie: 1,
  };
}
