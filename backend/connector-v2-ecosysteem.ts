/**
 * Повний екосистемний набір MCP v2 інструментів (`mcp-v2-volledig-ecosysteem-v1`, Wave 5 / TOEGANGBUS-001):
 *   notities, taken_federatie, crm (Sleutelkluis fail-closed), huis (лише читання + некритичне),
 *   zoek, geheugen, afstemming, ecosysteem_koppelingen.
 * Усі записуючі інструменти проходять через чергу підтвердження `ai-bevestiging`.
 */
import type { BevestigBeschrijving, BevestigDetail } from '../shared/ai-bevestiging';
import { p } from '../shared/hulpmiddel-teksten';
import { KRITIEKE_SOORTEN, isKritiek } from '../shared/huis-model';
import { bouwMrUri, isMrUri } from '../shared/ecosysteem-uri';
import type { Lade } from '../shared/ruimte-scheiding';
import type { Klantbewerking } from '../shared/klantrelatiebeheer';
import {
  agentTekst,
  registreerBevestigSoort,
  vraagEnWacht,
} from './ai-bevestiging';
import { eigenKaarten, kaartUit } from './afstemming-opslag';
import {
  inLade,
  lijstEcosysteemKoppelingen,
  registreerEcosysteemKoppeling,
  verwijderEcosysteemKoppeling,
} from './ecosysteem-koppelingen';
import { publiceerGebeurtenis } from './ecosysteem-gebeurtenissen';
import { pgStroomOpslag } from './geheugen-stroom';
import { pgTakenOpslag } from './geheugen-taken';
import {
  gebeurtenissenLijst as huisGebeurtenissenLijst,
  overzicht as huisOverzicht,
  woningenLijst as huisWoningenLijst,
} from './huis-vnext';
import { Klantfout } from './klantrelatiebeheer-invoer';
import { leesKlantgegevens, schrijfKlantopdracht } from './klantrelatiebeheer-opslag';
import { huidigeRuimte } from './mcp-namens';
import { notitiesLijst, notitieMaken, notitieWijzigen } from './notities-vnext';
import { isGeslotenFout, sleutelOpen } from './sleutelkluis';
import { zoek as zoekInIndex } from './zoek-index';
import {
  leesCentrumOverzicht,
  tgCentrumPostVoorMcp,
  tgCentrumSyncVoorMcp,
} from './telegram-centrum';

export const MCP_V2_ECOSYSTEEM_VLAG = 'mcp-v2-volledig-ecosysteem-v1';

let ecoVlagOverride: ((userId: string) => Promise<boolean> | boolean) | null = null;
let ecoVlagResolver: ((userId: string) => Promise<boolean> | boolean) | null = null;

export function zetConnectorV2EcoVlagResolver(fn: ((userId: string) => Promise<boolean> | boolean) | null): void {
  ecoVlagResolver = fn;
}

export function zetMcpVolledigEcosysteemVlagVoorTest(fn: ((userId: string) => Promise<boolean> | boolean) | null): void {
  ecoVlagOverride = fn;
}

export async function isMcpVolledigEcosysteemAan(userId: string): Promise<boolean> {
  if (!userId) return false;
  if (ecoVlagOverride) {
    try {
      return Boolean(await ecoVlagOverride(userId));
    } catch {
      return false;
    }
  }
  if (!ecoVlagResolver) return false;
  try {
    return Boolean(await ecoVlagResolver(userId));
  } catch {
    return false;
  }
}

export type EcoToolDef = {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations?: {
    readOnlyHint?: boolean;
    destructiveHint?: boolean;
    idempotentHint?: boolean;
    openWorldHint?: boolean;
  };
};

type ToolResult = { content: Array<{ type: 'text'; text: string }>; isError?: boolean };
const tekstUit = (val: unknown, isError = false): ToolResult => ({
  content: [{ type: 'text', text: typeof val === 'string' ? val : JSON.stringify(val, null, 2) }],
  ...(isError ? { isError: true } : {}),
});

const kort = (v: unknown, max = 200) => String(v ?? '').replace(/\u0000/g, '').trim().slice(0, max);

const RO_ANN = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;
const WR_ANN = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false } as const;

export const ECO_V2_TOOLS: readonly EcoToolDef[] = [
  {
    name: 'notities_lezen',
    description: 'Read or filter user notes by keyword, folder, and tag.',
    inputSchema: {
      type: 'object',
      properties: {
        vraag: { type: 'string', description: p('Пошуковий запит для відбору нотаток.', 'Zoekterm om notities te filteren.') },
        weergave: { type: 'string', description: p('Подання списку: "alle", "vandaag", "vast", "lijsten" або "archief".', 'Weergave van de lijst: "alle", "vandaag", "vast", "lijsten" of "archief".') },
        limiet: { type: 'number', description: p('Найбільша кількість елементів у відповіді.', 'Maximaal aantal resultaten in het antwoord.') },
      },
    },
    annotations: RO_ANN,
  },
  {
    name: 'notities_schrijven',
    description: 'Create or update a note after owner confirmation on the website.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: p('Ідентифікатор нотатки для оновлення (порожньо для нової).', 'Notitie-id voor bijwerken (leeg laten voor nieuw).') },
        titel: { type: 'string', description: p('Заголовок нотатки.', 'Titel van de notitie.') },
        inhoudMd: { type: 'string', description: p('Вміст нотатки у розмітці.', 'Inhoud van de notitie.') },
        etiketten: { type: 'array', items: { type: 'string' }, description: p('Список міток нотатки.', 'Lijst van etiketten voor de notitie.') },
        versie: { type: 'number', description: p('Поточна версія для безпечного оновлення.', 'Huidige versie voor veilig bijwerken.') },
      },
      required: ['titel'],
    },
    annotations: WR_ANN,
  },
  {
    name: 'taken_lezen',
    description: 'Read federated cross-agent tasks and step history in the active space.',
    inputSchema: {
      type: 'object',
      properties: {
        taakSleutel: { type: 'string', description: p('Ключ задачі для отримання повного пакета кроків.', 'Taaksleutel om het volledige stappenpakket te lezen.') },
        status: { type: 'string', description: p('Фільтр стану задачі.', 'Filter op taakstatus.') },
        vraag: { type: 'string', description: p('Пошуковий вираз по заголовку чи меті задачі.', 'Zoekterm in titel of doel van de taak.') },
        limiet: { type: 'number', description: p('Найбільша кількість задач у відповіді.', 'Maximaal aantal taken in het antwoord.') },
      },
    },
    annotations: RO_ANN,
  },
  {
    name: 'taken_schrijven',
    description: 'Create or update a federated task after owner confirmation on the website.',
    inputSchema: {
      type: 'object',
      properties: {
        taakSleutel: { type: 'string', description: p('Унікальний ключ задачі.', 'Unieke sleutel van de taak.') },
        titel: { type: 'string', description: p('Назва задачі.', 'Titel van de taak.') },
        doel: { type: 'string', description: p('Мета та очікуваний підсумок задачі.', 'Doel en verwachte uitkomst van de taak.') },
        status: { type: 'string', description: p('Стан задачі.', 'Status van de taak.') },
        prioriteit: { type: 'string', description: p('Пріоритет виконання.', 'Prioriteit van de taak.') },
      },
      required: ['taakSleutel', 'titel'],
    },
    annotations: WR_ANN,
  },
  {
    name: 'taken_overdragen',
    description: 'Add a step and hand off a federated task to another agent after owner confirmation.',
    inputSchema: {
      type: 'object',
      properties: {
        taakSleutel: { type: 'string', description: p('Ключ задачі для передачі.', 'Sleutel van de taak voor overdracht.') },
        naarAgent: { type: 'string', description: p('Код цільового агента.', 'Code van de doelagent.') },
        samenvatting: { type: 'string', description: p('Короткий підсумок кроку для наступного агента.', 'Korte samenvatting van de stap voor de volgende agent.') },
      },
      required: ['taakSleutel', 'samenvatting'],
    },
    annotations: WR_ANN,
  },
  {
    name: 'crm_lezen',
    description: 'Read CRM customer records and opportunities (only when Sleutelkluis is unlocked).',
    inputSchema: {
      type: 'object',
      properties: {
        zoek: { type: 'string', description: p('Необов’язковий рядок фільтра за ім’ям чи назвою.', 'Optionele filtertekst op naam of titel.') },
      },
    },
    annotations: RO_ANN,
  },
  {
    name: 'crm_schrijven',
    description: 'Write a CRM mutation after owner confirmation when Sleutelkluis is unlocked.',
    inputSchema: {
      type: 'object',
      properties: {
        bewerking: { type: 'string', description: p('Тип операції: "klant", "aanvraag", "wijzig", "kans", "fase", "contact", "taak" або "afronden".', 'Bewerking: "klant", "aanvraag", "wijzig", "kans", "fase", "contact", "taak" of "afronden".') },
        velden: { type: 'object', description: p('Словник полів операції.', 'Velden voor de bewerking.') },
      },
      required: ['bewerking', 'velden'],
    },
    annotations: WR_ANN,
  },
  {
    name: 'huis_woningen_lezen',
    description: 'Read-only list of homes without any device control commands.',
    inputSchema: { type: 'object', properties: {} },
    annotations: RO_ANN,
  },
  {
    name: 'huis_overzicht_lezen',
    description: 'Read-only non-critical rooms and sensors of a home (critical security devices excluded).',
    inputSchema: {
      type: 'object',
      properties: {
        woningId: { type: 'string', description: p('Ідентифікатор обраної оселі.', 'Identificatie van de gekozen woning.') },
      },
      required: ['woningId'],
    },
    annotations: RO_ANN,
  },
  {
    name: 'huis_gebeurtenissen_lezen',
    description: 'Read-only non-critical home event log (critical devices and commands excluded).',
    inputSchema: {
      type: 'object',
      properties: {
        woningId: { type: 'string', description: p('Ідентифікатор обраної оселі.', 'Identificatie van de gekozen woning.') },
        limiet: { type: 'number', description: p('Найбільша кількість записів.', 'Maximaal aantal regels.') },
      },
      required: ['woningId'],
    },
    annotations: RO_ANN,
  },
  {
    name: 'zoek_globaal',
    description: 'Search the non-DEK index of the active space via zoek-kern.',
    inputSchema: {
      type: 'object',
      properties: {
        q: { type: 'string', description: p('Пошуковий запит (щонайменше 2 символи).', 'Zoekterm (minimaal 2 tekens).') },
        perPagina: { type: 'number', description: p('Кількість результатів на сторінку.', 'Aantal resultaten per pagina.') },
      },
      required: ['q'],
    },
    annotations: RO_ANN,
  },
  {
    name: 'geheugen_lezen',
    description: 'Read shared memory nodes, relations, and recent events in the active space.',
    inputSchema: {
      type: 'object',
      properties: {
        limiet: { type: 'number', description: p('Найбільша кількість вузлів у відповіді.', 'Maximaal aantal knopen in het antwoord.') },
      },
    },
    annotations: RO_ANN,
  },
  {
    name: 'geheugen_schrijven',
    description: 'Save a shared memory node after owner confirmation on the website.',
    inputSchema: {
      type: 'object',
      properties: {
        sleutel: { type: 'string', description: p('Ключ вузла пам’яті.', 'Sleutel van de geheugenknoop.') },
        titel: { type: 'string', description: p('Заголовок вузла.', 'Titel van de knoop.') },
        inhoud: { type: 'string', description: p('Корисний зміст знання без секретів.', 'Inhoud van de kennis zonder geheimen.') },
        soort: { type: 'string', description: p('Тип вузла: "feit", "beslissing", "taak", "risico", "voorkeur" або "notitie".', 'Soort knoop: "feit", "beslissing", "taak", "risico", "voorkeur" of "notitie".') },
      },
      required: ['titel', 'inhoud'],
    },
    annotations: WR_ANN,
  },
  {
    name: 'afstemming_lezen',
    description: 'Read implementation alignment cards and verification criteria.',
    inputSchema: {
      type: 'object',
      properties: {
        limiet: { type: 'number', description: p('Найбільша кількість карток.', 'Maximaal aantal kaarten.') },
      },
    },
    annotations: RO_ANN,
  },
  {
    name: 'koppelingen_lezen',
    description: 'Read cross-service semantic links in the active space.',
    inputSchema: {
      type: 'object',
      properties: {
        bronUri: { type: 'string', description: p('Необов’язковий канонічний внутрішній ідентифікатор об’єкта.', 'Optionele canonieke interne URI van het object.') },
        limiet: { type: 'number', description: p('Найбільша кількість зв’язків.', 'Maximaal aantal koppelingen.') },
      },
    },
    annotations: RO_ANN,
  },
  {
    name: 'koppelingen_beheren',
    description: 'Create or remove a semantic link after owner confirmation on the website.',
    inputSchema: {
      type: 'object',
      properties: {
        bewerking: { type: 'string', description: p('Дія: "opslaan" або "verwijderen".', 'Bewerking: "opslaan" of "verwijderen".') },
        id: { type: 'string', description: p('Ідентифікатор зв’язку для видалення.', 'Identificatie van de koppeling om te verwijderen.') },
        bronUri: { type: 'string', description: p('Канонічний внутрішній ідентифікатор джерела.', 'Canonieke bron-URI.') },
        doelUri: { type: 'string', description: p('Канонічний внутрішній ідентифікатор цілі.', 'Canonieke doel-URI.') },
        relatie: { type: 'string', description: p('Назва семантичного відношення.', 'Naam van de semantische relatie.') },
      },
      required: ['bewerking'],
    },
    annotations: WR_ANN,
  },
  {
    name: 'tg_centrum_lezen',
    description: 'Read Telegram Hub bots, channels, topics, ideas, checklists, news radar and gap analysis in the active space.',
    inputSchema: {
      type: 'object',
      properties: {
        soort: { type: 'string', description: p('Необов’язковий фільтр типу записів: ідея, задача, публікація, новина або чеклист.', 'Optioneel filter op soort: idee, taak, publicatie, nieuws of checklist.') },
        limiet: { type: 'number', description: p('Найбільша кількість записів у відповіді.', 'Maximaal aantal resultaten in het antwoord.') },
      },
    },
    annotations: RO_ANN,
  },
  {
    name: 'tg_centrum_post',
    description: 'Create, schedule or send a formatted message or checklist to a connected Telegram channel/topic after owner confirmation.',
    inputSchema: {
      type: 'object',
      properties: {
        kanaalId: { type: 'string', description: p('Ідентифікатор цільового каналу або гілки.', 'Identificatie van het doelkanaal of onderwerp.') },
        titel: { type: 'string', description: p('Заголовок публікації або чеклиста.', 'Titel van het bericht of de checklist.') },
        inhoud: { type: 'string', description: p('Основний текст повідомлення без секретів.', 'Hoofdtekst van het bericht zonder geheimen.') },
        checklist: { type: 'array', items: { type: 'string' }, description: p('Перелік пунктів чеклиста.', 'Lijst met checklistpunten.') },
        geplandOp: { type: 'string', description: p('Необов’язковий час відкладеної публікації у форматі дати та часу.', 'Optioneel tijdstip voor geplande plaatsing.') },
        publiceerNu: { type: 'boolean', description: p('Чи надіслати допис одразу після підтвердження власника.', 'Direct verzenden zodra de eigenaar bevestigt.') },
      },
      required: ['titel', 'inhoud'],
    },
    annotations: WR_ANN,
  },
  {
    name: 'tg_centrum_sync',
    description: 'Create, update or audit-import bilingual ideas, tasks and checklists in the Telegram Hub after owner confirmation.',
    inputSchema: {
      type: 'object',
      properties: {
        actie: { type: 'string', description: p('Операція: збереження, зміна стану або імпорт аудиту.', 'Bewerking: opslaan, status bijwerken of audit importeren.') },
        id: { type: 'string', description: p('Ідентифікатор запису для оновлення стану.', 'Identificatie van het item voor statuswijziging.') },
        titel: { type: 'string', description: p('Назва ідеї, задачі або чеклиста.', 'Titel van het idee, de taak of de checklist.') },
        inhoud: { type: 'string', description: p('Опис або деталі виконання.', 'Beschrijving of uitvoeringsdetails.') },
        soort: { type: 'string', description: p('Тип запису.', 'Soort item.') },
        status: { type: 'string', description: p('Новий стан запису.', 'Nieuwe status van het item.') },
        prioriteit: { type: 'string', description: p('Рівень важливості.', 'Prioriteit.') },
      },
    },
    annotations: WR_ANN,
  },
];

export const ECO_V2_NAMEN: ReadonlySet<string> = new Set(ECO_V2_TOOLS.map((t) => t.name));

export const ECO_V2_WACHT: ReadonlySet<string> = new Set([
  'notities_schrijven',
  'taken_schrijven',
  'taken_overdragen',
  'crm_schrijven',
  'geheugen_schrijven',
  'koppelingen_beheren',
  'tg_centrum_post',
  'tg_centrum_sync',
]);

// ---------------------------------------------------------------- Реєстрація підтверджень ai-bevestiging

type EcoNotitieParams = {
  id: string;
  titel: string;
  inhoudMd: string;
  etiketten: string[];
  versie: number | null;
};

registreerBevestigSoort<EcoNotitieParams>({
  soort: 'eco.notitie.schrijven',
  dienst: 'cloud',
  ruimtes: ['prive', 'technisch'],
  risico: 'hoog',
  valideer: (ruw) => {
    const r = (ruw || {}) as Record<string, unknown>;
    const titel = kort(r.titel, 200);
    if (!titel) return { ok: false, fout: 'NOTITIE_TITEL_ONTBREEKT' };
    return {
      ok: true,
      params: {
        id: kort(r.id, 120),
        titel,
        inhoudMd: String(r.inhoudMd ?? r.inhoud ?? '').slice(0, 50_000),
        etiketten: Array.isArray(r.etiketten) ? r.etiketten.map((x) => kort(x, 40)).filter(Boolean).slice(0, 20) : [],
        versie: typeof r.versie === 'number' && Number.isFinite(r.versie) ? r.versie : null,
      },
    };
  },
  beschrijf: (q): BevestigBeschrijving => ({
    titel: { uk: 'Зберегти нотатку через ШІ', nl: 'Notitie opslaan via AI' },
    samenvatting: { uk: `Нотатка «${q.titel}»`, nl: `Notitie «${q.titel}»` },
    details: [
      { label: { uk: 'Заголовок', nl: 'Titel' }, waarde: q.titel, nadruk: true },
      ...(q.id ? [{ label: { uk: 'Оновлення ID', nl: 'Bijwerken ID' }, waarde: q.id }] : []),
      { label: { uk: 'Текст', nl: 'Tekst' }, waarde: q.inhoudMd.slice(0, 500) || '—' },
    ],
  }),
  voerUit: async ({ userId, lade, params: q }) => {
    const ruimteLade: Lade = { userId, ruimte: lade.ruimte };
    if (q.id) {
      const res = await notitieWijzigen(
        ruimteLade,
        q.id,
        { titel: q.titel, inhoud: q.inhoudMd, etiketten: q.etiketten },
        q.versie,
        { auteur: 'mcp-v2', reden: 'mcp-bevestigd' },
      );
      if (!res || ('fout' in res && res.fout)) {
        return { ok: false, fout: String((res as { fout?: string } | null)?.fout || 'NIET_GEVONDEN') };
      }
      const n = 'notitie' in res ? res.notitie : res;
      await inLade(ruimteLade, (query) =>
        publiceerGebeurtenis(query, {
          userId,
          ruimte: lade.ruimte,
          gebeurtenisSoort: 'notitie.bijgewerkt',
          bronDienst: 'notes',
          bronUri: bouwMrUri({ ruimte: lade.ruimte, dienst: 'notities', soort: 'notitie', id: q.id }),
          payload: { id: q.id },
        }),
      );
      return { ok: true, resultaat: n, uitkomst: [{ label: { uk: 'Оновлено', nl: 'Bijgewerkt' }, waarde: q.titel }] };
    }
    const gemaakt = await notitieMaken(
      ruimteLade,
      { titel: q.titel, inhoud: q.inhoudMd, etiketten: q.etiketten, kleur: 'geen', soort: 'tekst', mapId: null, vast: false },
      { auteur: 'mcp-v2', herkomst: { kanaal: 'mcp-v2' } },
    );
    if ('fout' in gemaakt) return { ok: false, fout: gemaakt.fout };
    await inLade(ruimteLade, (query) =>
      publiceerGebeurtenis(query, {
        userId,
        ruimte: lade.ruimte,
        gebeurtenisSoort: 'notitie.aangemaakt',
        bronDienst: 'notes',
        bronUri: bouwMrUri({ ruimte: lade.ruimte, dienst: 'notities', soort: 'notitie', id: gemaakt.id }),
        payload: { id: gemaakt.id },
      }),
    );
    return { ok: true, resultaat: gemaakt, uitkomst: [{ label: { uk: 'Створено', nl: 'Aangemaakt' }, waarde: q.titel }] };
  },
});

type EcoTaakParams = {
  taakSleutel: string;
  titel: string;
  doel: string;
  status?: string;
  prioriteit?: string;
};

registreerBevestigSoort<EcoTaakParams>({
  soort: 'eco.taak.schrijven',
  dienst: 'bord',
  ruimtes: ['prive', 'technisch'],
  risico: 'midden',
  valideer: (ruw) => {
    const r = (ruw || {}) as Record<string, unknown>;
    const taakSleutel = kort(r.taakSleutel, 80);
    const titel = kort(r.titel, 200);
    if (!taakSleutel || !titel) return { ok: false, fout: 'TAAK_INVOER_ONGELDIG' };
    return {
      ok: true,
      params: {
        taakSleutel,
        titel,
        doel: kort(r.doel, 2000),
        status: r.status ? kort(r.status, 40) : undefined,
        prioriteit: r.prioriteit ? kort(r.prioriteit, 40) : undefined,
      },
    };
  },
  beschrijf: (q): BevestigBeschrijving => ({
    titel: { uk: 'Зберегти задачу через ШІ', nl: 'Taak opslaan via AI' },
    samenvatting: { uk: `${q.taakSleutel}: ${q.titel}`, nl: `${q.taakSleutel}: ${q.titel}` },
    details: [
      { label: { uk: 'Ключ', nl: 'Sleutel' }, waarde: q.taakSleutel, nadruk: true },
      { label: { uk: 'Назва', nl: 'Titel' }, waarde: q.titel },
    ],
  }),
  voerUit: async ({ userId, lade, params: q }) => {
    const ruimteLade: Lade = { userId, ruimte: lade.ruimte };
    const uit = await pgTakenOpslag.opslaan(
      ruimteLade,
      {
        taakSleutel: q.taakSleutel,
        titel: q.titel,
        doel: q.doel,
        status: q.status as never,
        prioriteit: q.prioriteit as never,
      },
      'mcp-v2',
    );
    if (!uit.ok) return { ok: false, fout: uit.code };
    await inLade(ruimteLade, (query) =>
      publiceerGebeurtenis(query, {
        userId,
        ruimte: lade.ruimte,
        gebeurtenisSoort: 'taak.opgeslagen',
        bronDienst: 'tasks',
        bronUri: bouwMrUri({ ruimte: lade.ruimte, dienst: 'bord', soort: 'taak', id: q.taakSleutel }),
        payload: { taakSleutel: q.taakSleutel, status: uit.pakket.taak.status },
      }),
    );
    return { ok: true, resultaat: uit.pakket, uitkomst: [{ label: { uk: 'Збережено', nl: 'Opgeslagen' }, waarde: q.taakSleutel }] };
  },
});

type EcoOverdrachtParams = {
  taakSleutel: string;
  naarAgent: string;
  samenvatting: string;
};

registreerBevestigSoort<EcoOverdrachtParams>({
  soort: 'eco.taak.overdragen',
  dienst: 'ai',
  ruimtes: ['prive', 'technisch'],
  risico: 'midden',
  valideer: (ruw) => {
    const r = (ruw || {}) as Record<string, unknown>;
    const taakSleutel = kort(r.taakSleutel, 80);
    const samenvatting = kort(r.samenvatting, 2000);
    if (!taakSleutel || !samenvatting) return { ok: false, fout: 'OVERDRACHT_INVOER_ONGELDIG' };
    return { ok: true, params: { taakSleutel, naarAgent: kort(r.naarAgent, 40), samenvatting } };
  },
  beschrijf: (q): BevestigBeschrijving => ({
    titel: { uk: 'Передати задачу іншому агенту', nl: 'Taak overdragen aan andere agent' },
    samenvatting: { uk: `${q.taakSleutel} → ${q.naarAgent || 'agent'}`, nl: `${q.taakSleutel} → ${q.naarAgent || 'agent'}` },
    details: [
      { label: { uk: 'Ключ', nl: 'Sleutel' }, waarde: q.taakSleutel, nadruk: true },
      { label: { uk: 'Підсумок', nl: 'Samenvatting' }, waarde: q.samenvatting },
    ],
  }),
  voerUit: async ({ userId, lade, params: q }) => {
    const ruimteLade: Lade = { userId, ruimte: lade.ruimte };
    const uit = await pgTakenOpslag.stapToevoegen(
      ruimteLade,
      {
        taakSleutel: q.taakSleutel,
        stapSoort: 'overdracht',
        naarAgent: q.naarAgent || undefined,
        samenvatting: q.samenvatting,
      },
      'mcp-v2',
    );
    if (!uit.ok) return { ok: false, fout: uit.code };
    await inLade(ruimteLade, (query) =>
      publiceerGebeurtenis(query, {
        userId,
        ruimte: lade.ruimte,
        gebeurtenisSoort: 'taak.overgedragen',
        bronDienst: 'tasks',
        bronUri: bouwMrUri({ ruimte: lade.ruimte, dienst: 'bord', soort: 'taak', id: q.taakSleutel }),
        payload: { taakSleutel: q.taakSleutel, naarAgent: q.naarAgent },
      }),
    );
    return { ok: true, resultaat: uit.pakket, uitkomst: [{ label: { uk: 'Передано', nl: 'Overgedragen' }, waarde: q.taakSleutel }] };
  },
});

type EcoCrmParams = { bewerking: Klantbewerking; velden: Record<string, unknown> };
const CRM_BEWERKINGEN: readonly Klantbewerking[] = [
  'klant', 'aanvraag', 'wijzig', 'wissen', 'kans', 'fase', 'contact', 'taak', 'afronden',
];

registreerBevestigSoort<EcoCrmParams>({
  soort: 'eco.crm.schrijven',
  dienst: 'contacten',
  ruimtes: ['prive', 'technisch'],
  risico: 'hoog',
  valideer: (ruw) => {
    const r = (ruw || {}) as Record<string, unknown>;
    const bewerking = kort(r.bewerking, 30) as Klantbewerking;
    if (!CRM_BEWERKINGEN.includes(bewerking)) return { ok: false, fout: 'KLANT_BEWERKING_ONGELDIG' };
    const velden = r.velden && typeof r.velden === 'object' ? (r.velden as Record<string, unknown>) : {};
    return { ok: true, params: { bewerking, velden } };
  },
  beschrijf: (q): BevestigBeschrijving => ({
    titel: { uk: 'Запис у базу клієнтів через ШІ', nl: 'Schrijven naar klantrelaties via AI' },
    samenvatting: { uk: `Операція CRM: ${q.bewerking}`, nl: `CRM-bewerking: ${q.bewerking}` },
    details: [{ label: { uk: 'Операція', nl: 'Bewerking' }, waarde: q.bewerking, nadruk: true }],
  }),
  voerUit: async ({ userId, lade, params: q }) => {
    const ruimteLade: Lade = { userId, ruimte: lade.ruimte };
    if (!sleutelOpen(ruimteLade)) return { ok: false, fout: 'SLEUTELKLUIS_GESLOTEN' };
    try {
      const uit = await schrijfKlantopdracht(ruimteLade, q.bewerking, q.velden as never);
      await inLade(ruimteLade, (query) =>
        publiceerGebeurtenis(query, {
          userId,
          ruimte: lade.ruimte,
          gebeurtenisSoort: `crm.${q.bewerking}`,
          bronDienst: 'crm',
          bronUri: bouwMrUri({ ruimte: lade.ruimte, dienst: 'crm', soort: 'klant', id: uit.id }),
          payload: { id: uit.id, bewerking: q.bewerking },
        }),
      );
      return { ok: true, resultaat: uit, uitkomst: [{ label: { uk: 'Збережено', nl: 'Opgeslagen' }, waarde: uit.id }] };
    } catch (err) {
      if (isGeslotenFout(err)) return { ok: false, fout: 'SLEUTELKLUIS_GESLOTEN' };
      if (err instanceof Klantfout) return { ok: false, fout: err.code };
      return { ok: false, fout: 'CRM_SCHRIJVEN_MISLUKT' };
    }
  },
});

type EcoGeheugenParams = { sleutel: string; titel: string; inhoud: string; soort: string };

registreerBevestigSoort<EcoGeheugenParams>({
  soort: 'eco.geheugen.schrijven',
  dienst: 'ai',
  ruimtes: ['prive', 'technisch'],
  risico: 'midden',
  valideer: (ruw) => {
    const r = (ruw || {}) as Record<string, unknown>;
    const titel = kort(r.titel, 200);
    const inhoud = String(r.inhoud ?? '').trim().slice(0, 8000);
    if (!titel || !inhoud) return { ok: false, fout: 'GEHEUGEN_INVOER_ONGELDIG' };
    return {
      ok: true,
      params: {
        sleutel: kort(r.sleutel, 120),
        titel,
        inhoud,
        soort: kort(r.soort || 'feit', 40) || 'feit',
      },
    };
  },
  beschrijf: (q): BevestigBeschrijving => ({
    titel: { uk: 'Зберегти вузол у спільну пам’ять', nl: 'Geheugenknoop opslaan' },
    samenvatting: { uk: q.titel, nl: q.titel },
    details: [
      { label: { uk: 'Заголовок', nl: 'Titel' }, waarde: q.titel, nadruk: true },
      { label: { uk: 'Тип', nl: 'Soort' }, waarde: q.soort },
    ],
  }),
  voerUit: async ({ userId, lade, params: q }) => {
    const ruimteLade: Lade = { userId, ruimte: lade.ruimte };
    const uit = await pgStroomOpslag.bewaarKnoop(
      ruimteLade,
      { sleutel: q.sleutel || undefined, titel: q.titel, inhoud: q.inhoud, soort: q.soort as never },
      'mcp-v2',
    );
    if (!uit.ok) return { ok: false, fout: uit.code };
    const d: BevestigDetail[] = [{ label: { uk: 'Збережено', nl: 'Opgeslagen' }, waarde: q.titel }];
    return { ok: true, resultaat: uit.knoop, uitkomst: d };
  },
});

type EcoKoppelingParams = {
  bewerking: 'opslaan' | 'verwijderen';
  id: string;
  bronUri: string;
  doelUri: string;
  relatie: string;
};

registreerBevestigSoort<EcoKoppelingParams>({
  soort: 'eco.koppeling.beheren',
  dienst: 'ai',
  ruimtes: ['prive', 'technisch'],
  risico: 'midden',
  valideer: (ruw) => {
    const r = (ruw || {}) as Record<string, unknown>;
    const bewerking = r.bewerking === 'verwijderen' ? 'verwijderen' : r.bewerking === 'opslaan' ? 'opslaan' : null;
    if (!bewerking) return { ok: false, fout: 'KOPPELING_BEWERKING_ONGELDIG' };
    if (bewerking === 'verwijderen') {
      const id = kort(r.id, 120);
      if (!id) return { ok: false, fout: 'KOPPELING_ID_ONTBREEKT' };
      return { ok: true, params: { bewerking, id, bronUri: '', doelUri: '', relatie: '' } };
    }
    const bronUri = kort(r.bronUri, 260);
    const doelUri = kort(r.doelUri, 260);
    const relatie = kort(r.relatie || 'gerelateerd', 80);
    if (!isMrUri(bronUri) || !isMrUri(doelUri)) {
      return { ok: false, fout: 'ECOSYSTEEM_URI_ONGELDIG' };
    }
    return { ok: true, params: { bewerking, id: '', bronUri, doelUri, relatie } };
  },
  beschrijf: (q): BevestigBeschrijving => ({
    titel: { uk: 'Керувати міжсервісним зв’язком', nl: 'Semantische koppeling beheren' },
    samenvatting: q.bewerking === 'verwijderen'
      ? { uk: `Вилучити зв’язок ${q.id}`, nl: `Koppeling ${q.id} verwijderen` }
      : { uk: `${q.bronUri} → ${q.doelUri}`, nl: `${q.bronUri} → ${q.doelUri}` },
    details: q.bewerking === 'verwijderen'
      ? [{ label: { uk: 'ID', nl: 'ID' }, waarde: q.id, nadruk: true }]
      : [
          { label: { uk: 'Джерело', nl: 'Bron' }, waarde: q.bronUri },
          { label: { uk: 'Ціль', nl: 'Doel' }, waarde: q.doelUri },
          { label: { uk: 'Зв’язок', nl: 'Relatie' }, waarde: q.relatie },
        ],
  }),
  voerUit: async ({ userId, lade, params: q }) => {
    const ruimteLade: Lade = { userId, ruimte: lade.ruimte };
    if (q.bewerking === 'verwijderen') {
      const aantal = await verwijderEcosysteemKoppeling(ruimteLade, { id: q.id });
      if (!aantal) return { ok: false, fout: 'NIET_GEVONDEN' };
      return { ok: true, resultaat: { verwijderd: true, id: q.id }, uitkomst: [{ label: { uk: 'Вилучено', nl: 'Verwijderd' }, waarde: q.id }] };
    }
    const rij = await registreerEcosysteemKoppeling(ruimteLade, {
      bronUri: q.bronUri,
      doelUri: q.doelUri,
      relatie: q.relatie,
    });
    return { ok: true, resultaat: rij, uitkomst: [{ label: { uk: 'Зв’язано', nl: 'Gekoppeld' }, waarde: rij.id }] };
  },
});

type EcoTgPostParams = { kanaalId: string; titel: string; inhoud: string; checklist: string[]; geplandOp: string; publiceerNu: boolean };
registreerBevestigSoort<EcoTgPostParams>({
  soort: 'eco.tg-centrum.post',
  dienst: 'ai',
  ruimtes: ['prive', 'technisch'],
  risico: 'midden',
  valideer: (ruw) => {
    const r = (ruw || {}) as Record<string, unknown>;
    const titel = kort(r.titel, 240);
    const inhoud = String(r.inhoud ?? '').trim().slice(0, 12_000);
    if (!titel || !inhoud) return { ok: false, fout: 'TG_CENTRUM_INVOER_ONGELDIG' };
    return {
      ok: true,
      params: {
        kanaalId: kort(r.kanaalId, 80),
        titel,
        inhoud,
        checklist: Array.isArray(r.checklist) ? r.checklist.map((x) => kort(x, 260)).filter(Boolean).slice(0, 40) : [],
        geplandOp: kort(r.geplandOp, 64),
        publiceerNu: r.publiceerNu === true,
      },
    };
  },
  beschrijf: (q): BevestigBeschrijving => ({
    titel: { uk: 'Публікація в Телеграм-каналі через ШІ', nl: 'Bericht in Telegram-kanaal via AI' },
    samenvatting: { uk: q.titel, nl: q.titel },
    details: [
      { label: { uk: 'Заголовок', nl: 'Titel' }, waarde: q.titel, nadruk: true },
      { label: { uk: 'Режим', nl: 'Modus' }, waarde: q.publiceerNu ? 'Одразу в канал / Direct' : (q.geplandOp || 'Чернетка / Concept') },
    ],
  }),
  voerUit: async ({ userId, lade, params: q }) => {
    const uit = await tgCentrumPostVoorMcp({ userId, ruimte: lade.ruimte }, q);
    return { ok: true, resultaat: uit, uitkomst: [{ label: { uk: uit.verzonden ? 'Надіслано' : 'Збережено', nl: uit.verzonden ? 'Verzonden' : 'Opgeslagen' }, waarde: uit.item.id }] };
  },
});

type EcoTgSyncParams = { actie: 'opslaan' | 'status' | 'importeer_audit'; id: string; titel: string; inhoud: string; soort: string; status: string; prioriteit: string };
registreerBevestigSoort<EcoTgSyncParams>({
  soort: 'eco.tg-centrum.sync',
  dienst: 'ai',
  ruimtes: ['prive', 'technisch'],
  risico: 'midden',
  valideer: (ruw) => {
    const r = (ruw || {}) as Record<string, unknown>;
    const actieRaw = String(r.actie || 'opslaan').trim();
    const actie: EcoTgSyncParams['actie'] = actieRaw === 'importeer_audit' ? 'importeer_audit' : actieRaw === 'status' ? 'status' : 'opslaan';
    const id = kort(r.id, 80);
    const titel = kort(r.titel, 240);
    if (actie === 'opslaan' && !titel) return { ok: false, fout: 'TG_CENTRUM_TITEL_VEREIST' };
    if (actie === 'status' && !id) return { ok: false, fout: 'TG_CENTRUM_ID_VEREIST' };
    return {
      ok: true,
      params: {
        actie,
        id,
        titel,
        inhoud: String(r.inhoud ?? '').trim().slice(0, 12_000),
        soort: kort(r.soort || 'idee', 30) || 'idee',
        status: kort(r.status || 'open', 30) || 'open',
        prioriteit: kort(r.prioriteit || 'normaal', 20) || 'normaal',
      },
    };
  },
  beschrijf: (q): BevestigBeschrijving => ({
    titel: { uk: 'Синхронізація Телеграм-центру через ШІ', nl: 'Telegram-centrum synchroniseren via AI' },
    samenvatting: { uk: q.titel || q.actie, nl: q.titel || q.actie },
    details: [
      { label: { uk: 'Дія', nl: 'Actie' }, waarde: q.actie, nadruk: true },
      ...(q.titel ? [{ label: { uk: 'Назва', nl: 'Titel' }, waarde: q.titel }] : []),
    ],
  }),
  voerUit: async ({ userId, lade, params: q }) => {
    const uit = await tgCentrumSyncVoorMcp({ userId, ruimte: lade.ruimte }, {
      actie: q.actie,
      id: q.id || undefined,
      titel: q.titel || undefined,
      inhoud: q.inhoud || undefined,
      soort: q.soort as never,
      status: q.status as never,
      prioriteit: q.prioriteit as never,
    });
    return { ok: true, resultaat: uit, uitkomst: [{ label: { uk: 'Виконано', nl: 'Uitgevoerd' }, waarde: String(uit.actie || q.actie) }] };
  },
});

// ---------------------------------------------------------------- Виконавець інструментів

export async function roepEcoV2Tool(
  userId: string,
  name: string,
  args: Record<string, unknown>,
  opties: { wachtMs?: number } = {},
): Promise<ToolResult> {
  const ruimte = huidigeRuimte();
  const lade: Lade = { userId, ruimte };
  const wachtMs = opties.wachtMs ?? 50_000;

  try {
    switch (name) {
      case 'notities_lezen': {
        const res = await notitiesLijst(lade, {
          vraag: args.vraag ? kort(args.vraag, 200) : undefined,
          weergave: (args.weergave ? kort(args.weergave, 30) : 'alle') as never,
          limiet: Number(args.limiet) || 25,
          offset: 0,
        });
        return tekstUit({ ruimte, totaal: res.totaal, notities: res.notities });
      }
      case 'notities_schrijven': {
        return agentTekst(await vraagEnWacht({
          wachtMs, userId, ruimte, soort: 'eco.notitie.schrijven', params: args, tool: name,
        }));
      }
      case 'taken_lezen': {
        const sleutel = kort(args.taakSleutel, 80);
        if (sleutel) {
          const det = await pgTakenOpslag.detail(lade, sleutel);
          if (!det.ok) return tekstUit({ fout: det.code }, true);
          return tekstUit({ ruimte, pakket: det.pakket });
        }
        const lijst = await pgTakenOpslag.overzicht(lade, {
          status: args.status ? (kort(args.status, 40) as never) : undefined,
          vraag: args.vraag ? kort(args.vraag, 200) : undefined,
          limiet: Number(args.limiet) || 40,
        });
        return tekstUit({ ruimte, ...lijst });
      }
      case 'taken_schrijven': {
        return agentTekst(await vraagEnWacht({
          wachtMs, userId, ruimte, soort: 'eco.taak.schrijven', params: args, tool: name,
        }));
      }
      case 'taken_overdragen': {
        return agentTekst(await vraagEnWacht({
          wachtMs, userId, ruimte, soort: 'eco.taak.overdragen', params: args, tool: name,
        }));
      }
      case 'crm_lezen': {
        if (!sleutelOpen(lade)) {
          return tekstUit({ fout: 'SLEUTELKLUIS_GESLOTEN' }, true);
        }
        const gegevens = await leesKlantgegevens(lade);
        const zoek = kort(args.zoek, 120).toLowerCase();
        if (!zoek) return tekstUit({ ruimte, ...gegevens });
        return tekstUit({
          ruimte,
          klanten: gegevens.klanten.filter((k) => JSON.stringify(k).toLowerCase().includes(zoek)),
          kansen: gegevens.kansen,
          taken: gegevens.taken,
        });
      }
      case 'crm_schrijven': {
        if (!sleutelOpen(lade)) {
          return tekstUit({ fout: 'SLEUTELKLUIS_GESLOTEN' }, true);
        }
        return agentTekst(await vraagEnWacht({
          wachtMs, userId, ruimte, soort: 'eco.crm.schrijven', params: args, tool: name,
        }));
      }
      case 'huis_woningen_lezen': {
        const woningen = await huisWoningenLijst(userId);
        return tekstUit({ alleenLezen: true, woningen });
      }
      case 'huis_overzicht_lezen': {
        const woningId = kort(args.woningId, 120);
        if (!woningId) return tekstUit({ fout: 'WONING_ID_ONTBREEKT' }, true);
        const ov = await huisOverzicht(userId, woningId);
        if (!ov) return tekstUit({ fout: 'WONING_NIET_GEVONDEN' }, true);
        const nietKritiekApparaten = ov.apparaten
          .filter((a) => !isKritiek(a.mogelijkheden))
          .map((a) => ({
            ...a,
            mogelijkheden: a.mogelijkheden.filter((m) => !m.kritiek && !KRITIEKE_SOORTEN.includes(m.soort)),
          }));
        return tekstUit({
          alleenLezen: true,
          woning: ov.woning,
          ruimtes: ov.ruimtes,
          apparaten: nietKritiekApparaten,
        });
      }
      case 'huis_gebeurtenissen_lezen': {
        const woningId = kort(args.woningId, 120);
        if (!woningId) return tekstUit({ fout: 'WONING_ID_ONTBREEKT' }, true);
        const ev = await huisGebeurtenissenLijst(userId, woningId, {
          limiet: Math.min(100, Math.max(1, Number(args.limiet) || 40)),
        });
        if (!ev) return tekstUit({ fout: 'WONING_NIET_GEVONDEN' }, true);
        const kritiekeTermen = new Set<string>(KRITIEKE_SOORTEN);
        const gefilterd = ev.gebeurtenissen.filter((item) => !kritiekeTermen.has(String(item.soort || '').toLowerCase()));
        return tekstUit({ alleenLezen: true, gebeurtenissen: gefilterd });
      }
      case 'zoek_globaal': {
        const q = kort(args.q, 300);
        if (q.length < 2) return tekstUit({ fout: 'GLOBAL_SEARCH_QUERY_REQUIRED' }, true);
        const uit = await zoekInIndex(lade, { q, perPagina: Math.min(50, Math.max(1, Number(args.perPagina) || 20)), pagina: 1 });
        return tekstUit({ ruimte, ...uit });
      }
      case 'geheugen_lezen': {
        const uit = await pgStroomOpslag.leesAlles(lade);
        const limiet = Math.min(200, Math.max(1, Number(args.limiet) || 50));
        return tekstUit({
          ruimte,
          sleutelStand: uit.sleutelStand,
          knopen: uit.knopen.slice(0, limiet),
          relaties: uit.relaties.slice(0, limiet),
          gebeurtenissen: uit.gebeurtenissen.slice(0, 40),
        });
      }
      case 'geheugen_schrijven': {
        return agentTekst(await vraagEnWacht({
          wachtMs, userId, ruimte, soort: 'eco.geheugen.schrijven', params: args, tool: name,
        }));
      }
      case 'afstemming_lezen': {
        const limiet = Math.min(100, Math.max(1, Number(args.limiet) || 40));
        const alle = (await eigenKaarten(userId)).filter((k) => !k.gearchiveerd);
        return tekstUit({ totaal: alle.length, kaarten: alle.slice(0, limiet).map(kaartUit) });
      }
      case 'koppelingen_lezen': {
        const limit = Math.min(200, Math.max(1, Number(args.limiet) || 50));
        const bronUri = args.bronUri ? kort(args.bronUri, 260) : '';
        if (bronUri) {
          const koppelingen = await lijstEcosysteemKoppelingen(lade, { uri: bronUri, limit });
          return tekstUit({ ...koppelingen, ruimte });
        }
        const items = await inLade(lade, async (q) => {
          const res = await q(
            `SELECT id, ruimte, bron_dienst, bron_soort, bron_id, bron_uri, doel_dienst, doel_soort, doel_id, doel_uri, relatie, titel, aangemaakt_op
             FROM app.ecosysteem_koppelingen
             WHERE user_id = $1 AND ruimte = $2
             ORDER BY aangemaakt_op DESC
             LIMIT $3`,
            [lade.userId, lade.ruimte, limit],
          );
          return res.rows;
        });
        return tekstUit({ ruimte, items });
      }
      case 'koppelingen_beheren': {
        return agentTekst(await vraagEnWacht({
          wachtMs, userId, ruimte, soort: 'eco.koppeling.beheren', params: args, tool: name,
        }));
      }
      case 'tg_centrum_lezen': {
        const ov = await leesCentrumOverzicht(lade);
        const filterSoort = args.soort ? kort(args.soort, 30) : '';
        const limiet = Math.min(100, Math.max(1, Number(args.limiet) || 35));
        const gefilterdeItems = (filterSoort ? ov.items.filter((i) => i.soort === filterSoort) : ov.items).slice(0, limiet);
        return tekstUit({
          ruimte,
          bots: ov.bots,
          kanalen: ov.kanalen,
          items: gefilterdeItems,
          hiaten: ov.hiaten,
          auditAantal: ov.auditAantal,
        });
      }
      case 'tg_centrum_post': {
        return agentTekst(await vraagEnWacht({
          wachtMs, userId, ruimte, soort: 'eco.tg-centrum.post', params: args, tool: name,
        }));
      }
      case 'tg_centrum_sync': {
        return agentTekst(await vraagEnWacht({
          wachtMs, userId, ruimte, soort: 'eco.tg-centrum.sync', params: args, tool: name,
        }));
      }
      default:
        return tekstUit({ fout: 'ONBEKEND_HULPMIDDEL' }, true);
    }
  } catch (err) {
    if (isGeslotenFout(err)) return tekstUit({ fout: 'SLEUTELKLUIS_GESLOTEN' }, true);
    if (err instanceof Klantfout) return tekstUit({ fout: err.code }, true);
    return tekstUit({ fout: String((err as Error)?.message || 'ECO_V2_FOUT').slice(0, 120) }, true);
  }
}
