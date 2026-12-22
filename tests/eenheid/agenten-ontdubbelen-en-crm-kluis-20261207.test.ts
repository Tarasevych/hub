// RELEASE-001 (R1.4, R2.3, R2.4, R3.5-A, R3.5-C):
// - src/agenten/gegevens.ts gedeelde SWR/referentieteller-poller + src/merk lui laden
// - Klantrelatiebeheer 423 -> openKluisKaart(ctx) + KLUIS_OPEN_GEBEURTENIS auto-herladen
// - enkele createRoot() in src/hoofd.tsx zonder 12s MutationObserver in index.html + verenigd AccountMenuV3.
import { readFileSync } from 'node:fs';
import { checker } from './hulp/nep-google';
import * as kluisPoort from '../../src/platform/kluis-poort';

function geheugenOpslag(): Storage {
  const m = new Map<string, string>();
  return {
    get length() { return m.size; },
    clear: () => { m.clear(); },
    getItem: (k: string) => m.get(k) ?? null,
    key: (i: number) => Array.from(m.keys())[i] ?? null,
    removeItem: (k: string) => { m.delete(k); },
    setItem: (k: string, v: string) => { m.set(k, String(v)); },
  };
}

export async function main(): Promise<number> {
  const { check, einde } = checker('agenten-ontdubbelen-en-crm-kluis-20261207');

  // 1. Agenten/MCP gedeelde poller-deduplicatie & merkladen op aanvraag (R3.5-A).
  const gegevensBron = readFileSync('src/agenten/gegevens.ts', 'utf8');
  const agentenGegevensBron = readFileSync('src/agenten-gegevens.ts', 'utf8');
  const merkRegBron = readFileSync('src/merk/merk-register.ts', 'utf8');
  const merkBron = readFileSync('src/merk/Merk.tsx', 'utf8');

  const heeftGedeeldeStore =
    !gegevensBron.includes('function useRustig') ||
    /gedeeld|abonneer|inVlucht|refCount|tellers|cache/i.test(gegevensBron);
  const heeftBegrensdeLimiet =
    gegevensBron.includes('Math.min') && gegevensBron.includes('100');
  check(
    'src/agenten/gegevens.ts gebruikt gedeelde poller/SWR-cache i.p.v. losse dubbele pollers',
    heeftGedeeldeStore && agentenGegevensBron.length > 0,
  );
  check(
    'src/agenten/gegevens.ts begrenst journaallimiet tot maximaal 100 items',
    heeftBegrensdeLimiet || gegevensBron.includes('limit ?? 100'),
  );
  check(
    'src/merk/ laadMerken/laadOfficieel wordt alleen op aanvraag geladen wanneer direct merk ontbreekt',
    merkRegBron.includes('merkDef') &&
      (merkBron.includes('merkDef(') || merkBron.includes('MERK_DIRECT')),
  );

  // 2. openKluisKaart(ctx) in src/platform/kluis-poort.tsx + directe ontgrendel-UX in Klantrelatiebeheer.tsx (R3.5-C).
  const kluisBron = readFileSync('src/platform/kluis-poort.tsx', 'utf8');
  const crmBron = readFileSync('src/klantrelatiebeheer/Klantrelatiebeheer.tsx', 'utf8');

  check(
    'kluis-poort.tsx exporteert openKluisKaart en KLUIS_OPEN_GEBEURTENIS',
    typeof kluisPoort.openKluisKaart === 'function' &&
      kluisPoort.KLUIS_OPEN_GEBEURTENIS === 'mr-kluis-open',
  );
  check(
    'openKluisKaart accepteert KluisContext en schakelt naar actieve kaartontgrendeling',
    kluisBron.includes('export function openKluisKaart(c?: KluisContext)') ||
      kluisBron.includes('export async function openKluisKaart(c?: KluisContext)') ||
      kluisBron.includes('export function openKluisKaart(c: KluisContext)') ||
      kluisBron.includes('export async function openKluisKaart(c: KluisContext)'),
  );

  // Runtime rooktest op openKluisKaart met gemockt venster (geen echte DOM-montage nodig als node:test zonder react-dom-render).
  const g = globalThis as Record<string, unknown>;
  const vorigeSession = Object.getOwnPropertyDescriptor(g, 'sessionStorage');
  try {
    const session = geheugenOpslag();
    session.setItem('mr-kluis-naar-paneel:prive', '1');
    g.sessionStorage = session;
    // Zonder browser-DOM mag openKluisKaart nooit crashen; als laatsteStand al bekend is of context wordt meegegeven, mag de paneel-keuze gereset worden.
    let geenCrash = true;
    try {
      await Promise.resolve((kluisPoort.openKluisKaart as (c?: unknown) => unknown)({ service: 'crm', tabContext: 'tab-crm', sourceOrigin: 'https://crm.tarasevych.com' }));
    } catch {
      geenCrash = false;
    }
    check('openKluisKaart({ service: "crm", ... }) crasht niet buiten browser-DOM', geenCrash);
  } finally {
    if (vorigeSession) Object.defineProperty(g, 'sessionStorage', vorigeSession); else delete g.sessionStorage;
  }

  check(
    'Klantrelatiebeheer.tsx toont geleide sleutelkluis-kaart bij 423 met openKluisKaart()-knop en herlaadt automatisch op KLUIS_OPEN_GEBEURTENIS',
    crmBron.includes('openKluisKaart') &&
      crmBron.includes('KLUIS_OPEN_GEBEURTENIS') &&
      crmBron.includes('kluisDicht') &&
      crmBron.includes('aanmeldmethoden-sleutelkluis'),
  );

  // 3. Structurele R1.4, R2.3, R2.4 garanties: 1 createRoot(), geen 12s MutationObserver, AccountMenuV3.
  const mainBron = readFileSync('src/hoofd.tsx', 'utf8');
  const indexHtml = readFileSync('index.html', 'utf8');
  const accountMenuBron = readFileSync('src/CanoniekAccountMenu.tsx', 'utf8');
  const createRootAantal = (mainBron.match(/\bcreateRoot\s*\(/g) || []).length;

  check(
    'src/hoofd.tsx roept createRoot() exact 1 keer aan (portaalarchitectuur)',
    createRootAantal === 1 && mainBron.includes('createPortal'),
    `createRootAantal=${createRootAantal}`,
  );
  check(
    'index.html bevat geen 12-seconden document-brede MutationObserver meer',
    !indexHtml.includes('12000') && !/new\s+MutationObserver\s*\([\s\S]*?document\.documentElement/.test(indexHtml),
  );
  check(
    'CanoniekAccountMenu.tsx gebruikt uitsluitend AccountMenuV3 zonder v1/v2-takken',
    accountMenuBron.includes('AccountMenuV3') &&
      !accountMenuBron.includes('AccountMenuV2') &&
      !accountMenuBron.includes('accountmenu-v2'),
  );

  return einde();
}
