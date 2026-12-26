// HUIS-001 + ONTWERP-001 — живий розділ «Будинок» (HuisPagina + Toonzaal) і двомовна документація 12 зон без мертвого баласту dist/huis-maquette/.
import { existsSync, readFileSync } from 'node:fs';
import { checker } from './hulp/nep-google';

const lees = (pad: string) => readFileSync(pad, 'utf8');

export async function main(): Promise<number> {
  const { check, einde } = checker('huis-001-maquette-20261112');

  const pakket = JSON.parse(lees('package.json')) as { scripts: Record<string, string> };
  check('npm run build не збирає мертву статичну вітрину dist/huis-maquette/', !/huis-maquette/.test(pakket.scripts.build) && !existsSync('scripts/huis-maquette.mjs') && !existsSync('docs/huis/maquette'));

  const toonzaal = lees('src/huis/onderdelen/Toonzaal.tsx');
  check('«Вітрина / Toonzaal» веде прямо в живі кімнати та планувальник без зовнішнього /huis-maquette/', !toonzaal.includes('/huis-maquette/') && /naarTab\('rooms'\)/.test(toonzaal) && /naarTab\('planner'\)/.test(toonzaal));

  const oud = lees('src/DomoticaWeergave.tsx');
  check('domotica-ingang laadt altijd het uniforme HuisPagina-dashboard met Showroom-koppeling', /import\('\.\/huis\/HuisPagina'\)/.test(oud) && /HuisPagina/.test(oud));
  check('de server serveert .html met de CSP van de app (script-src en style-src alleen eigen bron)', /"script-src 'self' 'wasm-unsafe-eval'", "style-src 'self'"/.test(lees('server/start.ts')));

  const ontwerptaal = lees('docs/huis/ДИЗАЙН-МОВА-ЖИВИЙ-ДІМ-20261110.uk.md');
  check('ontwerptaal: geen plafond voor uitvoerders («щонайбільше Питати» komt niet voor)', !/щонайбільше «?Питати/.test(ontwerptaal));

  const paren: Array<[string, string]> = [
    ['docs/huis/ДИЗАЙН-ДІМ-20261110.uk.md', 'docs/huis/ONTWERP-HUIS-20261110.nl.md'],
    ['docs/huis/ДИЗАЙН-МОВА-ЖИВИЙ-ДІМ-20261110.uk.md', 'docs/huis/ONTWERPTAAL-LEVEND-HUIS-20261110.nl.md'],
    ['docs/huis/zones/01-КАРКАС.uk.md', 'docs/huis/zones/01-SCHIL.nl.md'],
    ['docs/huis/zones/02-ДІМ-І-КІМНАТИ.uk.md', 'docs/huis/zones/02-THUIS-EN-KAMERS.nl.md'],
    ['docs/huis/zones/03-ПРИСТРОЇ.uk.md', 'docs/huis/zones/03-APPARATEN.nl.md'],
    ['docs/huis/zones/04-ЕНЕРГІЯ.uk.md', 'docs/huis/zones/04-ENERGIE.nl.md'],
    ['docs/huis/zones/05-БЕЗПЕКА.uk.md', 'docs/huis/zones/05-BEVEILIGING.nl.md'],
    ['docs/huis/zones/06-ГАРАЖ.uk.md', 'docs/huis/zones/06-GARAGE.nl.md'],
    ['docs/huis/zones/07-АВТОМАТИКА.uk.md', 'docs/huis/zones/07-AUTOMATISERING.nl.md'],
    ['docs/huis/zones/08-ПОМІЧНИК-І-АГЕНТИ.uk.md', 'docs/huis/zones/08-ASSISTENT-EN-AGENTEN.nl.md'],
    ['docs/huis/zones/09-АРХІТЕКТУРА.uk.md', 'docs/huis/zones/09-ARCHITECTUUR.nl.md'],
    ['docs/huis/zones/10-ДИЗАЙН-СИСТЕМА.uk.md', 'docs/huis/zones/10-ONTWERPSYSTEEM.nl.md'],
  ];
  const kort = paren.filter(([uk, nl]) => { try { return lees(uk).length < 4000 || lees(nl).length < 4000; } catch { return true; } });
  check('specificatie: twaalf ontwerpdocumenten, elk in het Oekraïens en het Nederlands', kort.length === 0, kort.map((p) => p.join(' ↔ ')).join(', '));
  check('documentatie-index (uk en nl) verwijst naar het pakket «Живий дім»', /HUIS-001/.test(lees('docs/ПОКАЖЧИК-ДОКУМЕНТАЦІЇ.uk.md')) && /HUIS-001/.test(lees('docs/INDEX.nl.md')));

  return einde();
}
