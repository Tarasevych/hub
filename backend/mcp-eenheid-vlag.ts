// Перевірка прапорця можливості mcp-eenheid-context-v1 (EENHEID-001, 01.01.2027).
// Відокремлена від backend/vlaggen.ts і shared/vlaggen.ts, щоб жоден модуль з'єднувача не імпортував маршрути прапорців напряму
// (правило tests/eenheid/vlaggen.test.ts: прапорець вмикає функцію, а не права).

import { getPool } from '../server/platform/pg';
import { p } from '../shared/hulpmiddel-teksten';
import { leesGecacheteVlagRij } from './vlaggen-geheugen';

export const MCP_EENHEID_CONTEXT_VLAG = 'mcp-eenheid-context-v1';

export const MCP_EENHEID_TOOLS = [
  {
    name: 'mijn_ruimte_start_context',
    title: 'Стартовий контекст і підбір навичок · Startcontext en vaardigheidskeuze',
    description: 'Збирає одним викликом живу версію сервера, активний простір, дотичну міжчатову пам’ять, дозволені знання та підібрані під ваше завдання навички й інструменти. · Verzamelt in één aanroep de actuele serverversie, de actieve ruimte, passend gespreksgeheugen, toegestane kennis en de best passende vaardigheden en hulpmiddelen voor uw opdracht.',
    inputSchema: {
      type: 'object',
      properties: {
        opdracht: {
          type: 'string',
          description: p('Короткий опис поточного завдання або запиту користувача без секретів (до 600 символів).', 'Korte omschrijving van de actuele opdracht of vraag zonder geheimen (hoogstens 600 tekens).'),
        },
        limiet: {
          type: 'integer',
          minimum: 1,
          maximum: 15,
          description: p('Максимальна кількість відібраних записів у кожному блоці: від 1 до 15 (типово 5).', 'Maximumaantal gekozen onderdelen per rubriek: 1 tot 15 (standaard 5).'),
        },
        inclusief_inhoud: {
          type: 'boolean',
          description: p('Чи додавати стислий витяг інструкцій відібраних навичок (типово "true").', 'Of een beknopt uittreksel van de gekozen vaardigheden meegaat (standaard "true").'),
        },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: 'externe_mcp_overzicht',
    title: 'Використовувати зовнішні сервери MCP · Externe MCP-servers gebruiken',
    description: 'Показує увімкнені зовнішні сервери MCP та їхні активні інструменти в поточному просторі без розкриття секретних ключів. · Toont de ingeschakelde externe MCP-servers en hun actieve hulpmiddelen in de actieve ruimte zonder kluissleutels vrij te geven.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
];

export const MCP_EENHEID_TOOL_NAMEN: ReadonlySet<string> = new Set<string>(MCP_EENHEID_TOOLS.map((t) => t.name));

let eenheidVlagOverride: ((userId: string) => Promise<boolean> | boolean) | null = null;
let eenheidVlagResolver: ((userId: string) => Promise<boolean> | boolean) | null = null;

export function zetMcpEenheidVlagResolver(fn: ((userId: string) => Promise<boolean> | boolean) | null): void {
  eenheidVlagResolver = fn;
}

export function zetMcpEenheidVlagVoorTest(fn: boolean | ((userId: string) => Promise<boolean> | boolean) | null): void {
  if (typeof fn === 'boolean') {
    const vast = fn;
    eenheidVlagOverride = () => vast;
  } else {
    eenheidVlagOverride = fn;
  }
}

function fnv1aEmmer(sleutel: string, userId: string): number {
  let h = 0x811c9dc5;
  const s = `${sleutel}:${userId}`;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h % 100;
}

/**
 * Чи ввімкнено прапорець mcp-eenheid-context-v1 для користувача userId.
 * Працює і через підключений resolver з backend/index.ts, і напряму через кешовану в пам'яті таблицю прапорців у модульних випробуваннях.
 */
export async function isMcpEenheidContextAan(userId: string): Promise<boolean> {
  if (!userId) return false;
  if (eenheidVlagOverride) {
    try {
      return Boolean(await eenheidVlagOverride(userId));
    } catch {
      return false;
    }
  }
  if (eenheidVlagResolver) {
    try {
      return Boolean(await eenheidVlagResolver(userId));
    } catch {
      return false;
    }
  }
  try {
    const testRij = (
      await getPool('systeem').query(
        'SELECT waarde FROM app.feature_flag_tests WHERE user_id = $1 AND sleutel = $2 AND tot > now() LIMIT 1',
        [userId, MCP_EENHEID_CONTEXT_VLAG],
      )
    ).rows[0] as { waarde?: unknown } | undefined;
    if (testRij && typeof testRij.waarde === 'boolean') return testRij.waarde;
    const r = await leesGecacheteVlagRij(MCP_EENHEID_CONTEXT_VLAG);
    if (!r || r.aan !== true) return false;
    const gebruikers = Array.isArray(r.gebruikers) ? r.gebruikers.map(String) : [];
    if (gebruikers.includes(userId)) return true;
    const pct = Number(r.percentage) || 0;
    if (pct > 0) return fnv1aEmmer(MCP_EENHEID_CONTEXT_VLAG, userId) < pct;
    return r.standaard === true;
  } catch {
    return false;
  }
}
