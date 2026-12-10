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
  for (const bestand of ['src/agenten/AiVerbinden.tsx', 'src/agenten/AgentVerbinden.tsx', 'src/agenten/AgentBord.tsx']) {
    const t = lees(bestand);
    check('sleutel uitgeven: gedeelde termijnkeuze en termijn meegestuurd: ' + bestand, t.includes('TokenTermijnKiezer') && /termijn(: tokenTermijn|,| \})/.test(t) && !t.includes('SITE_TERMIJNEN'));
  }
  const tokens = lees('src/agenten/TabTokens.tsx');
  check('sleutelpagina: knop «Перевипустити» met dezelfde route als de samenhangmelding', tokens.includes('SleutelVernieuwen') && lees('src/gedeeld/sleutel-client.ts').includes("'/api/mcp/tokens/vernieuwen'") && lees('src/agenten/SleutelVernieuwen.tsx').includes('vernieuwSleutel'));
  check('geen macket van de samenhang meer in de app', !lees('src/gedeeld/samenhang-client.ts').includes('samenhang-mock') && (() => { try { lees('src/gedeeld/samenhang-mock.ts'); return false; } catch { return true; } })());
  check('journaal: ПАІ-regel toont de samenvatting van de server (details.samenvatting), anders de naam van de actie, nooit de kale code', journaal.includes('e.details.samenvatting') && journaal.includes('ACTIE_LABELS[e.actie]') && journaal.includes('regelId') && journaal.includes('toestemmingId'));
  const labels = lees('shared/beheer-journaal.ts');
  check('journaal: de server kent de acties owner.proactief.journaal.* (labels aanwezig)', ['controle', 'vondst', 'voorstel', 'besluit', 'automatisch', 'telegram', 'instelling', 'fout', 'stop'].every((x) => labels.includes("'owner.proactief.journaal." + x + "'")));
  check('geen macket van de assistent meer in src/ (alleen proefserver in tests)', !lees('src/proactief/proactief-client.ts').includes("import('./proactief-mock')") && !lees('src/proactief/useProactief.ts').includes('macketUrl'));
  const privacy = lees('src/proactief/PrivacyCentrum.tsx');
  check('privacycentrum zegt eerlijk dat gedeelde journaalregels niet verwijderd worden', privacy.includes('JOURNAAL_EERLIJK') && lees('src/proactief/journaal-tekst.ts').includes('лише додаються') && !privacy.includes('watGelezenTekst'));
  const priv2 = lees('src/proactief/PrivacyCentrum.tsx');
  check('privacycentrum roept de echte route gegevens/wissen aan, met een keuze en bevestiging (geen journaal/wissen)', priv2.includes("'gegevens/wissen'") && !priv2.includes('journaal/wissen') && priv2.includes('data-pai-wis-knop') && priv2.includes("vraag === 'wissen'"));
  check('geen recht kanaal.telegram meer in de interface; Telegram-blok toont de echte stand uit samenhang', !/kanaal\.telegram/.test(lees('src/proactief/InrichtWizard.tsx') + priv2) && lees('src/proactief/TelegramBlok.tsx').includes("useSamenhang('proactief')"));
  check('voorstelkaart opent geen tweede bevestigingspaneel meer', !lees('src/proactief/VoorstelKaart.tsx').includes('BevestigingenPaneel'));
  return einde();
}
