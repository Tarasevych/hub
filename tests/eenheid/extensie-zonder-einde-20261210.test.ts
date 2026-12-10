// ПАІ-БРАУЗЕР (0390): ключ розширення «Завжди» справді без кінця — від таблиці до розширення; жодної прихованої межі 366 днів.
// PAI-BROWSER (0390): extensiesleutel «Altijd» echt zonder einde — van tabel tot extensie; geen verborgen grens van 366 dagen.
import { readFileSync } from 'node:fs';
import { signOntgrendeling } from '../../backend/connectors-crypto';
import { maxDuurMs } from '../../backend/extensie-beleid';
import { ONTGRENDEL_TERMIJNEN, termijnEinde, termijnVan, eindeWeergave, type Termijn } from '../../shared/extensie-matrix';
import { EXP_ZONDER_EINDE, EXTENSIE_VERSIE_ZONDER_EINDE, STANDAARD_BELEID, WEIGER_UITLEG, ontgrendelTekst, type Ontgrendeling } from '../../shared/extensie-ontgrendeling';
import * as extShared from '../../extension/shared.js';
import { checker } from './hulp/nep-google';

const D = 86_400_000;
export async function main(): Promise<number> {
  const { check, einde } = checker('extensie-zonder-einde-20261210');
  const nu = Date.UTC(2026, 11, 10, 10, 0);
  const altijd = termijnVan('handmatig') as Termijn;
  check('«Завжди (без кінця)» / «Altijd (zonder einde)» als naam, geen «Без обмеження» met verborgen jaar', altijd.uk === 'Завжди (без кінця)' && altijd.nl === 'Altijd (zonder einde)' && !/366|рік|jaar/.test(altijd.risico.uk + altijd.risico.nl));
  check('3 місяці (90d) bestaat in dezelfde lijst', termijnVan('90d')?.ms === 90 * D && ONTGRENDEL_TERMIJNEN.findIndex((t) => t.id === '90d') < ONTGRENDEL_TERMIJNEN.findIndex((t) => t.id === '182d'));
  const zonder = termijnEinde(altijd, nu, { ruimte: 'prive', activatieEind: null, plafondMs: Infinity });
  check('beleid zonder grens: «Завжди» → eind null (geen datum)', zonder.eind === null && zonder.soort === 'handmatig' && !zonder.bovenBeleid);
  const metGrens = termijnEinde(altijd, nu, { ruimte: 'prive', activatieEind: null, plafondMs: 30 * D });
  check('beleid met grens 30 d: «Завжди» → bovenBeleid (geweigerd met reden, niet stil ingekort)', metGrens.bovenBeleid === true);
  const jaarBoven = termijnEinde(termijnVan('365d') as Termijn, nu, { ruimte: 'prive', activatieEind: null, plafondMs: 30 * D });
  check('1 рік boven beleid 30 d → bovenBeleid', jaarBoven.bovenBeleid === true);
  const week = termijnEinde(termijnVan('7d') as Termijn, nu, { ruimte: 'prive', activatieEind: null, plafondMs: 30 * D });
  check('1 тиждень binnen beleid → echte datum, niet bovenBeleid', week.eind === nu + 7 * D && !week.bovenBeleid);
  const tech = termijnEinde(altijd, nu, { ruimte: 'technisch', activatieEind: nu + 3_600_000, plafondMs: Infinity });
  check('technisch «Завжди»: eind null en overleeft de activering (hulpmiddelen eisen die toch)', tech.eind === null && tech.overleeftActivatie === true);
  check('eindeWeergave «handmatig»: «завжди — без кінця»', eindeWeergave('handmatig', { uk: '', nl: '' }, '').uk.startsWith('завжди') && eindeWeergave('handmatig', { uk: '', nl: '' }, '').nl.startsWith('altijd'));

  // beleid: het maximum van de schuif = geen grens (Infinity); kleiner = echte grens
  check('maxDuurMs: standaardbeleid = geen grens in beide ruimtes', maxDuurMs(STANDAARD_BELEID, 'prive') === Infinity && maxDuurMs(STANDAARD_BELEID, 'technisch') === Infinity);
  check('maxDuurMs: 30 dagen = 30 dagen', maxDuurMs({ ...STANDAARD_BELEID, priveMaxDagen: 30 }, 'prive') === 30 * D);
  check('weigercodes met uitleg en link naar de juiste plek', !!WEIGER_UITLEG.TERMIJN_BOVEN_BELEID.actie?.url.endsWith('#toegang') && !!WEIGER_UITLEG.TERMIJN_LANGER_DAN_TOESTEMMING.actie?.url.endsWith('#browser'));

  // ondertekende grant: exp 0 = zonder einde; de extensie (≥ 0.9.8) aanvaardt hem, ook lang na iat; intrekken blijft werken via gid
  const sleutel = 'AQIDBAUGBwgJCgsMDQ4PEBESExQVFhcYGRobHB0eHyA';
  const g = { v: 2, gid: '00000000-0000-4000-8000-000000000009', agentId: '11111111-1111-4111-8111-111111111111', userId: 'gebruiker-1', ruimte: 'prive', caps: ['browser.read'], domeinen: ['hub.tarasevych.com'], lokaal: false, iat: nu, exp: EXP_ZONDER_EINDE, nonce: 'AAECAwQFBgcICQoLDA0ODw' } as unknown as Ontgrendeling;
  check('canonieke tekst bevat exp 0', ontgrendelTekst(g).split('\n')[9] === '0');
  const sig = signOntgrendeling(sleutel, g);
  const ext = extShared as unknown as { verifyOntgrendeling: (k: string, g: unknown, s: string, e: { agentId: string; userId: string; ruimte?: string }, now?: number) => Promise<{ ok: boolean; code?: string }>; EXP_ZONDER_EINDE?: number };
  const eigen = { agentId: g.agentId, userId: g.userId, ruimte: 'prive' };
  const r1 = await ext.verifyOntgrendeling(sleutel, g, sig, eigen, nu + 60_000);
  const r2 = await ext.verifyOntgrendeling(sleutel, g, sig, eigen, nu + 5 * 366 * D);
  check('extensie aanvaardt exp 0 meteen en na vijf jaar', r1.ok === true && r2.ok === true, JSON.stringify([r1, r2]));
  check('extensie en server: dezelfde waarde voor «zonder einde»', ext.EXP_ZONDER_EINDE === EXP_ZONDER_EINDE);
  const vervalst = await ext.verifyOntgrendeling(sleutel, { ...g, exp: 0, caps: ['browser.read', 'browser.navigate'] }, sig, eigen, nu + 60_000);
  check('exp 0 met gewijzigde caps en oude handtekening → geweigerd', vervalst.ok === false);
  const eindig = { ...g, exp: nu + D } as Ontgrendeling;
  const r3 = await ext.verifyOntgrendeling(sleutel, eindig, signOntgrendeling(sleutel, eindig), eigen, nu + 2 * D);
  check('een grant met datum verloopt nog steeds', r3.ok === false && r3.code === 'VERLOPEN', JSON.stringify(r3));

  // versie, migratie en oude commentaar
  const manifest = JSON.parse(readFileSync('extension/manifest.json', 'utf8')) as { version: string };
  check('manifest ≥ versie die «zonder einde» kent', manifest.version === EXTENSIE_VERSIE_ZONDER_EINDE);
  const mig = readFileSync('migrations/0390_extensie_sleutel_zonder_einde.sql', 'utf8');
  check('migratie: eind_op NULL alleen bij handmatig', /DROP NOT NULL/.test(mig) && /eind_op IS NOT NULL OR einde_soort = 'handmatig'/.test(mig));
  check('geen «≤ 30 dagen» meer in de uitleg van de privé-ontgrendeling', !readFileSync('shared/extensie-ontgrendeling.ts', 'utf8').includes('beleid; ≤ 30 dagen'));
  const srv = readFileSync('backend/extensie-ontgrendeling.ts', 'utf8');
  check('server: geen enkele «eind_op > now()» zonder NULL-tak voor de ontgrendelingen', !/[^L] o\.eind_op > now\(\)/.test(srv.replace(/o\.eind_op IS NULL OR o\.eind_op > now\(\)/g, '')));
  check('server: INSERT laat NULL door (geen LEAST die NULL overslaat)', (srv.match(/CASE WHEN \$9::double precision IS NULL THEN NULL ELSE LEAST/g) || []).length === 2);
  return einde();
}
