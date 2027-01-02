// EENHEID-004 (01.01.2027): één helper voor alle knoppen «Увімкнути технічне делегування» (стан агента, дозволи, сторінка агента,
// браузер і агенти, вибір прав). De knop past de door de eigenaar GEKOZEN modus toe (of de bewaarde regels van de bestaande
// delegatie) en stuurt daarom modusVereist: true. Is er nog geen keuze, dan antwoordt de server 409 TOEGANG_MODUS_KIEZEN vóór
// elke wijziging en opent deze helper het paneel «Доступ агента» — nooit meer een stille standaard van 60 min.
//
// Спільний помічник кнопок увімкнення технічного делегування: застосовує обраний власником режим, а якщо режиму ще немає —
// відкриває панель доступу агента замість мовчазного типового строку.
import { api } from '../platform/client';
import { sessionBody } from '../agenten-gegevens';
import { canonicalNavigationUrl } from '../canoniek-navigatie';

export const TOEGANG_PANEEL_ANKER = (slug: string) => `#agent/${slug}/toegang`;

/** Adres van het paneel: op de agentenpagina het anker, elders de canonieke agentenpagina op mcp met het anker. */
export function toegangPaneelUrl(slug: string, taal: 'uk' | 'nl' = 'uk'): string {
  if (typeof location !== 'undefined' && /\/agent(en|s)\b/.test(location.pathname)) return `${location.pathname}${TOEGANG_PANEEL_ANKER(slug)}`;
  const basis = (canonicalNavigationUrl('mcp', 'agents', taal) || 'https://mcp.tarasevych.com/agenten').replace(/#.*$/, '');
  return `${basis}${TOEGANG_PANEEL_ANKER(slug)}`;
}

export function openToegangPaneel(slug: string): void {
  if (typeof location === 'undefined') return;
  if (/\/agent(en|s)\b/.test(location.pathname)) location.hash = TOEGANG_PANEEL_ANKER(slug);
  else location.assign(toegangPaneelUrl(slug));
}

export class ModusKiezenNodig extends Error {
  constructor() { super('TOEGANG_MODUS_KIEZEN'); this.name = 'ModusKiezenNodig'; }
}

/**
 * Technische delegatie aanzetten met de gekozen modus. `extra`: verbindingId, naam, body-velden van de aanroeper (service e.d.).
 * Geeft 'toegepast' terug, of gooit ModusKiezenNodig nadat het paneel geopend is.
 */
export async function activeerTechMetModus(slug: string, extra: Record<string, unknown> = {}, body: Record<string, unknown> = sessionBody()): Promise<'toegepast'> {
  try {
    await api.post('/api/owner/connector-v2/activeer-tech', { ...body, agent: slug, actie: 'alles-aan', ...extra, modusVereist: true });
    return 'toegepast';
  } catch (e) {
    if (String((e as Error)?.message || '') === 'TOEGANG_MODUS_KIEZEN') {
      openToegangPaneel(slug);
      throw new ModusKiezenNodig();
    }
    throw e;
  }
}

/** Tekst voor de melding na ModusKiezenNodig (uk, nl). */
export const MODUS_KIEZEN_TEKST = {
  uk: 'Спершу оберіть режим доступу за часом — відкрито панель «Доступ агента». Сайт не ставить типового строку мовчки.',
  nl: 'Kies eerst een toegangsmodus in de tijd — het paneel «Toegang van de agent» is geopend. De site zet nooit stil een standaardtermijn.',
} as const;
