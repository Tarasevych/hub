// ПАІ: одне місце налаштувань (вкладка «Асистент» на «Підключення ШІ»), без дублів і без прихованих строків в інтерфейсі.
import { readFileSync } from 'node:fs';
import { checker } from './hulp/nep-google';

const lees = (p: string) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');

export async function main(): Promise<number> {
  const { check, einde } = checker('pai-plaats-20261210');
  const hash = await import('../../src/agenten/agenten-hash');
  check('вкладка «Асистент» є і стоїть після «Доступи»', hash.TABS.indexOf('asistent') === hash.TABS.indexOf('toegang') + 1);
  check('#asistent відкриває вкладку', hash.leesHash('#asistent').tab === 'asistent');
  check('старі адреси #proactief/#assistent ведуть туди ж', hash.leesHash('#proactief').tab === 'asistent' && hash.leesHash('#assistent').tab === 'asistent');
  const instellingen = lees('src/InstellingencentrumWeergave.tsx');
  check('у «Персоналізації» більше немає окремого блоку асистента', !instellingen.includes('ProactiefInstellingen'));
  const journaal = lees('src/agenten/Journaal.tsx');
  check('спільний журнал має фільтр «AI-асистент»', journaal.includes("['proactief', 'AI-асистент', 'AI-assistent']") || journaal.includes("'proactief','AI-асистент'"));
  check('скасування дії ПАІ — з журналу тим самим маршрутом', journaal.includes("proactiefAanroep('journaal/terugdraaien'") && journaal.includes('terugdraaibaar'));
  check('окремого журналу ПАІ більше немає', (() => { try { lees('src/proactief/JournaalScherm.tsx'); return false; } catch { return true; } })());
  for (const [bestand, plek] of [['src/agenten/TabToegang.tsx', 'toegang'], ['src/agenten/TabTokens.tsx', 'sleutels'], ['src/agenten/TabAi.tsx', 'mcp'], ['src/identiteit/melding/MeldingEcosysteemPagina.tsx', 'meldingen']] as const) {
    check('сповіщення про конфлікти на сторінці ' + plek, lees(bestand).includes("<SamenhangBlok") && lees(bestand).includes("plek='" + plek + "'"));
  }
  for (const bestand of ['src/AiToestemmingen.tsx', 'src/McpAppsWeergave.tsx', 'src/ServerKoppelen.tsx', 'src/agenten/AiVerbinden.tsx']) {
    const t = lees(bestand);
    check('немає вшитого строку 30/90 днів: ' + bestand, !/30 \* 24 \* 60|30\*24\*60|30 \* 86_?400_?000|90 \* 24 \* 60|«30 днів»|30 dagen/.test(t));
  }
  return einde();
}
