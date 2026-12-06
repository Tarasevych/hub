// SLKAART-001 (05.12.2026, доповнено 06.12.2026) — карта ключів і сталі посилання /go/<назва>.
// Sleutelkaart en vaste links: volledigheid van de kaart, geldige doelen, vlaggen standaard uit, geen waarden.
// Додано: перевірка шаблону deploy/GEHEIMEN-REGISTER.nl.md на наявність рядка в карті.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { checker } from './hulp/nep-google';
import { VLAG_UITLEG } from '../../shared/vlaggen';
import { hulpVan } from '../../shared/hulp-register';
import { SLEUTELKAART, SLEUTELKAART_PATROON, VLAG_SLEUTELKAART, sleutelkaartEnvNamen } from '../../shared/sleutelkaart';
import { VASTE_LINKS, VASTE_LINK_NAAM_RE, VLAG_VASTE_LINKS, vasteLinkBesluit, vasteLinkUrl, vasteLinksLijst } from '../../shared/vaste-links';
import { onbekendAppPad } from '../../server/platform/onbekend-pad';

const lees = (p: string) => readFileSync(p, 'utf8');
const HOSTS = { hub: 'hub.tarasevych.com', identity: 'id.tarasevych.com', ai: 'ai.tarasevych.com', api: 'api.tarasevych.com', admin: 'admin.tarasevych.com', mcp: 'mcp.tarasevych.com' } as const;

function tsBestanden(map: string): string[] {
  const uit: string[] = [];
  for (const n of readdirSync(map)) {
    const p = join(map, n);
    if (statSync(p).isDirectory()) { if (n !== 'node_modules') uit.push(...tsBestanden(p)); }
    else if (/\.tsx?$/.test(n)) uit.push(p);
  }
  return uit;
}

export async function main() {
  const { check, einde } = checker('sleutelkaart-001');

  // 1. Повнота карти: кожен ключ шифрування й кожна «сіль» з коду має рядок.
  const bekend = sleutelkaartEnvNamen();
  const gevonden = new Set<string>();
  for (const f of ['backend', 'server', 'shared'].flatMap(tsBestanden)) {
    if (f.endsWith('shared/sleutelkaart.ts')) continue;
    for (const m of lees(f).matchAll(SLEUTELKAART_PATROON)) gevonden.add(m[0]);
  }
  // RECOVERY_PEPPER — лише назва константи в backend/toegangslaag.ts (змінна середовища — RECOVERY_CODE_PEPPER).
  const GEEN_ENV = new Set(['RECOVERY_PEPPER']);
  const ontbreekt = [...gevonden].filter((n) => !bekend.has(n) && !GEEN_ENV.has(n));
  check(`elke sleutel uit de code staat in de kaart (${gevonden.size} gevonden; ontbreekt: ${ontbreekt.join(', ') || '—'})`, gevonden.size >= 10 && ontbreekt.length === 0);
  check('kaart: unieke id’s', new Set(SLEUTELKAART.map((r) => r.id)).size === SLEUTELKAART.length);
  check('kaart: elke regel heeft beide talen in elk veld', SLEUTELKAART.every((r) => [r.gegevens, r.sleutel, r.waar, r.wieOpent, r.herstel, r.zelfHosten].every((t) => t[0].length > 10 && t[1].length > 10)));
  check('kaart: geen waarde-achtige reeksen (≥ 32 base64-tekens)', !SLEUTELKAART.some((r) => /[A-Za-z0-9+/=]{32,}/.test(JSON.stringify({ ...r, envNamen: [], bron: [] }))));
  check('kaart: elk bronbestand bestaat', SLEUTELKAART.every((r) => r.bron.every((b) => { try { return statSync(b).isFile(); } catch { return false; } })));

  // 1b. Дія 6: ключ у шаблоні GEHEIMEN-REGISTER.nl.md без рядка в карті = помилка.
  try {
    const register = lees('deploy/GEHEIMEN-REGISTER.nl.md');
    const templateNamen = new Set<string>();
    for (const m of register.matchAll(/`([A-Z][A-Z0-9_]{5,})`/g)) templateNamen.add(m[1]);
    const templateOntbreekt = [...templateNamen].filter((n) => !bekend.has(n) && !n.endsWith('_ID') && !n.endsWith('_SECRET') && !n.includes('CLIENT') && !n.includes('URL') && !n.includes('TOKEN') && n !== 'MICROSOFT_GRAPH_WEBHOOK_CLIENT_STATE');
    check(`sjabloon GEHEIMEN-REGISTER: elke echte sleutel heeft een rij (${templateNamen.size} gevonden; ontbreekt: ${templateOntbreekt.join(', ') || '—'})`, templateOntbreekt.length === 0);
  } catch (e) {
    check('sjabloon GEHEIMEN-REGISTER leesbaar', false, String(e));
  }

  // 2. Сталі посилання.
  check('links: unieke, geldige namen', new Set(VASTE_LINKS.map((l) => l.naam)).size === VASTE_LINKS.length && VASTE_LINKS.every((l) => VASTE_LINK_NAAM_RE.test(l.naam)));
  for (const l of VASTE_LINKS) {
    const url = new URL(vasteLinkUrl(l, HOSTS));
    check(`link ${l.naam}: ${url.href} is een echte pagina (geen 404)`, url.hostname === HOSTS[l.dienst] && !onbekendAppPad('public', url.hostname, url));
  }
  const d = vasteLinkBesluit('/go/updates', HOSTS);
  check('besluit: /go/updates → admin.tarasevych.com/updates', d.soort === 'door' && d.naar === 'https://admin.tarasevych.com/updates');
  const k2 = vasteLinkBesluit('/go/Sleutelkaart/', HOSTS);
  check('besluit: hoofdletters en schuine streep achteraan', k2.soort === 'door' && k2.naar.endsWith('/contour?weergave=sleutelkaart'));
  check('besluit: /go en /go/ → lijst', vasteLinkBesluit('/go', HOSTS).soort === 'lijst' && vasteLinkBesluit('/go/', HOSTS).soort === 'lijst');
  check('besluit: /gox en /goed → geen', vasteLinkBesluit('/gox', HOSTS).soort === 'geen' && vasteLinkBesluit('/goed', HOSTS).soort === 'geen');
  check('besluit: onbekend, pad-truc en kapotte codering → onbekend', ['/go/bestaatniet', '/go/../updates', '/go/%E0%A4%A', '/go/https:%2F%2Fevil.example'].every((p) => vasteLinkBesluit(p, HOSTS).soort === 'onbekend'));
  const lijst = vasteLinksLijst(HOSTS);
  check('lijst: alle links, alleen vaste hosts', lijst.links.length === VASTE_LINKS.length && lijst.links.every((l) => Object.values(HOSTS).includes(new URL(l.naar).hostname)));

  // 3. Прапорці, сервер, сторінка.
  const sql = lees('migrations/0359_sleutelkaart_vaste_links_vlaggen.sql');
  check('migratie 0359: beide vlaggen, standaard uit, ON CONFLICT DO NOTHING, niets verwijderd',
    sql.includes(`'${VLAG_SLEUTELKAART}'`) && sql.includes(`'${VLAG_VASTE_LINKS}'`) && (sql.match(/false, false/g) || []).length === 2 && /ON CONFLICT \(sleutel\) DO NOTHING/.test(sql) && !/\b(DROP|DELETE|TRUNCATE|RENAME)\b/i.test(sql.replace(/^--.*$/gm, '')));
  check('vlaguitleg voor beide vlaggen', Boolean(VLAG_UITLEG[VLAG_SLEUTELKAART]) && Boolean(VLAG_UITLEG[VLAG_VASTE_LINKS]));
  check('hulp: één (?) per blok met eigen tekst', Boolean(hulpVan('sleutelkaart.kop')) && Boolean(hulpVan('vaste-links.kop')));
  const start = lees('server/start.ts');
  check('server: /go alleen met vlag, 302 + no-store, alleen GET/HEAD', /vlagPubliekActief\(VLAG_VASTE_LINKS\)/.test(start) && /send\(res, 302, \{ Location: besluitGo\.naar, 'Cache-Control': 'no-store'/.test(start) && /APP_HOSTS\.has\(host\) && \(url\.pathname === '\/go'/.test(start));
  const pagina = lees('src/geheimen/Geheimen.tsx');
  check('pagina: tabbladen alleen met vlag', /useVlag\(VLAG_SLEUTELKAART\)/.test(pagina) && /useVlag\(VLAG_VASTE_LINKS\)/.test(pagina) && /\{kaartVlag \? <button/.test(pagina) && /\{linksVlag \? <button/.test(pagina));
  const tab = lees('src/geheimen/Sleutelkaart.tsx');
  check('tabblad: precies twee (?) — één per blok', (tab.match(/<HulpVraag /g) || []).length === 2);
  check('tabblad: geen serveraanroep en geen geheime waarden', !/api\.(get|post)|fetch\(/.test(tab));

  // 4. Мовний закон для нових файлів.
  const nieuw = ['shared/sleutelkaart.ts', 'shared/vaste-links.ts', 'src/geheimen/Sleutelkaart.tsx', 'migrations/0359_sleutelkaart_vaste_links_vlaggen.sql'].map(lees).join('\n');
  check('taal: geen letters buiten het Oekraïense alfabet', !/[ЁёЪъЫыЭэ]/.test(nieuw));

  return einde();
}
