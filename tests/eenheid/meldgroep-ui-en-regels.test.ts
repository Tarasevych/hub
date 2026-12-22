// MELDGROEP-001 — перевірка UI-компонентів групування (MeldingGroepKaart, MeldingGroeperingPaneel, MeldingenPortaal),
// мовної чистоти (0 російських літер, 0 «акаунт»), профілактики дубля «×2 · ×2» та дрібних виправлень AUDIT-007.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { nepBrowser } from './hulp/nep-browser';
import { checker } from './hulp/nep-google';
import {
  GROEP_TYPESLEUTELS,
  interneAiAnalyse,
  interpreteerGebeurtenis,
  standaardGroeperingVoorkeuren,
  standaardProfiel,
  type MeldingEcosysteemGebeurtenis,
} from '../../shared/meldingen-ecosysteem';
import { groepeerMeldingen } from '../../shared/meldingen-groepering';

const VERBODEN_LETTERS = /[\u0401\u0451\u042a\u044a\u042b\u044b\u042d\u044d]/;
const AKAUNT_RE = /акаунт/i;
const lees = (pad: string) => readFileSync(join(process.cwd(), pad), 'utf8');

function maakGeb(
  id: string,
  overrides: Partial<MeldingEcosysteemGebeurtenis> = {},
): MeldingEcosysteemGebeurtenis {
  const base = interpreteerGebeurtenis(
    {
      id,
      bron: overrides.bron ?? 'github.push',
      kanaal: overrides.kanaal ?? 'github',
      subdomein: overrides.subdomein ?? 'github',
      titel: overrides.titel ?? `Подія ${id}`,
      bericht: overrides.bericht ?? `Опис події ${id}`,
      status: overrides.status ?? 'nieuw',
      aangemaaktOp: overrides.aangemaaktOp ?? 1_734_200_000_000,
      bijgewerktOp: overrides.bijgewerktOp ?? 1_734_200_000_000,
      meta: overrides.meta ?? {},
    },
    overrides.ruimte ?? 'prive',
  );
  return {
    ...base,
    ...overrides,
    aiSamenvatting: overrides.aiSamenvatting ?? interneAiAnalyse(base, 'uk'),
  };
}

export async function main(): Promise<number> {
  const { check, einde } = checker('meldgroep-ui-en-regels');

  nepBrowser('https://hub.tarasevych.com', 'uk');

  const { createElement } = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { default: MeldingGroepKaart } = await import('../../src/meldingen/ecosysteem/MeldingGroepKaart');
  const { default: MeldingGroeperingPaneel } = await import('../../src/meldingen/ecosysteem/MeldingGroeperingPaneel');
  const { default: MeldingVeegKaart } = await import('../../src/meldingen/ecosysteem/MeldingVeegKaart');
  const { default: MeldingenPortaal } = await import('../../src/meldingen/ecosysteem/MeldingenPortaal');

  const nu = 1_734_200_000_000;
  const profielOpen = {
    ...standaardProfiel('prive'),
    standaardUitgeklapt: true,
    autoGelezenBijZicht: true,
  };

  // 1. MeldingGroepKaart: згорнута за замовчуванням навіть за standaardUitgeklapt=true, 0 дочірніх карток, lazy 15, без ×2 · ×2
  const twintigGh = Array.from({ length: 20 }, (_, i) =>
    maakGeb(`gh-child-${i + 1}`, {
      kanaal: 'github',
      subdomein: 'github',
      bron: 'github.push',
      herhalingen: i === 0 ? 3 : 1,
      titel: `Коміт #${i + 1}`,
      aangemaaktOp: nu - i * 1000,
      bijgewerktOp: nu - i * 1000,
    }),
  );
  const ghGroep = groepeerMeldingen(twintigGh, standaardGroeperingVoorkeuren(), { lang: 'uk', nu }).groepen[0];

  const kaartDichtHtml = renderToStaticMarkup(
    createElement(MeldingGroepKaart, {
      lang: 'uk',
      groep: ghGroep,
      profiel: profielOpen,
      zichtActief: true,
      onSelectGebeurtenis: () => undefined,
      onMarkeerGroepGelezen: () => undefined,
      onArchiveerGroep: () => undefined,
      onGebeurtenisStatus: async () => undefined,
      onOntleden: async () => twintigGh[0].aiSamenvatting!,
      onOpenBijlageModaal: () => undefined,
    }),
  );

  const kaartOpenHtml = renderToStaticMarkup(
    createElement(MeldingGroepKaart, {
      lang: 'uk',
      groep: ghGroep,
      profiel: profielOpen,
      geforceerdOpen: true,
      zichtActief: true,
      onSelectGebeurtenis: () => undefined,
      onMarkeerGroepGelezen: () => undefined,
      onArchiveerGroep: () => undefined,
      onGebeurtenisStatus: async () => undefined,
      onOntleden: async () => twintigGh[0].aiSamenvatting!,
      onOpenBijlageModaal: () => undefined,
    }),
  );

  const kaartOpenNlHtml = renderToStaticMarkup(
    createElement(MeldingGroepKaart, {
      lang: 'nl',
      groep: ghGroep,
      profiel: profielOpen,
      geforceerdOpen: true,
      zichtActief: true,
      onSelectGebeurtenis: () => undefined,
      onMarkeerGroepGelezen: () => undefined,
      onArchiveerGroep: () => undefined,
      onGebeurtenisStatus: async () => undefined,
      onOntleden: async () => twintigGh[0].aiSamenvatting!,
      onOpenBijlageModaal: () => undefined,
    }),
  );

  const dichtKindAantal = (kaartDichtHtml.match(/data-testid="mel-kaart-/g) || []).length;
  const openKindAantal = (kaartOpenHtml.match(/data-testid="mel-kaart-/g) || []).length;

  // Перевірка поодинокої картки з herhalingen=4: пігулка кількості рендериться щонайбільше 1 раз (ніякого ×4 · ×4)
  const losHerhaalGeb = maakGeb('los-herh-1', { herhalingen: 4 });
  const losHerhaalHtml = renderToStaticMarkup(
    createElement(MeldingVeegKaart, {
      lang: 'uk',
      gebeurtenis: losHerhaalGeb,
      profiel: profielOpen,
      bijlageVoorkeur: profielOpen.bijlageWeergave,
      onStatus: () => undefined,
      onOntleden: async () => losHerhaalGeb.aiSamenvatting!,
      onOpenBijlageModaal: () => undefined,
    }),
  );
  const losKapselAantal = (losHerhaalHtml.match(/×4/g) || []).length;
  const groepKaartSrc = lees('src/meldingen/ecosysteem/MeldingGroepKaart.tsx');

  check(
    '1. MeldingGroepKaart згорнута за замовчуванням (0 дочірніх DOM-вузлів), розкриває 15 + кнопку ще, має дії в 1 клік, без ×2 · ×2 та без zichtActief на згорнутій шапці',
    kaartDichtHtml.includes(`data-testid="mel-groep-${ghGroep.sleutel}"`) &&
      kaartDichtHtml.includes('data-groep-open="0"') &&
      dichtKindAantal === 0 &&
      !kaartDichtHtml.includes('mel-groep-leden') &&
      kaartDichtHtml.includes('data-qa-id="mel-groep-ongelezen"') &&
      kaartDichtHtml.includes('20 нових') &&
      kaartDichtHtml.includes('data-qa-id="mel-groep-gelezen"') &&
      kaartDichtHtml.includes('data-qa-id="mel-groep-archief"') &&
      !kaartDichtHtml.includes('×3') &&
      kaartOpenHtml.includes('data-groep-open="1"') &&
      openKindAantal === 15 &&
      kaartOpenHtml.includes('data-qa-id="mel-groep-meer"') &&
      kaartOpenHtml.includes('Показати ще в групі (5)') &&
      kaartOpenNlHtml.includes('Meer in groep tonen (5)') &&
      losKapselAantal === 1 &&
      groepKaartSrc.includes('const [open, setOpen] = useState(() => Boolean(geforceerdOpen));') &&
      groepKaartSrc.includes('const CHILD_BATCH = 15;') &&
      !groepKaartSrc.slice(0, groepKaartSrc.indexOf('{open && (')).includes('IntersectionObserver'),
    JSON.stringify({ dichtKindAantal, openKindAantal, losKapselAantal }),
  );

  // 2. MeldingGroeperingPaneel: uk + nl, 0 рос. літер, 0 «акаунт», Live Preview (і fallback при []), 4 режими, bel-перемикач, 14 типів, власні об’єднані групи
  const voorStroom = [
    ...twintigGh.slice(0, 3),
    maakGeb('sk-1', { kanaal: 'beveiliging', subdomein: 'id', bron: 'sleutelkluis.ontsleuteld', titel: 'Сховище ключів' }),
    maakGeb('sk-2', { kanaal: 'beveiliging', subdomein: 'id', bron: 'sleutelkluis.ontsleuteld', titel: 'Сховище ключів 2' }),
  ];
  const voorkeurenMetBundel = {
    ...standaardGroeperingVoorkeuren(),
    modus: 'aangepast' as const,
    aangepasteBundels: [
      {
        id: 'dev-bundel',
        naamUk: 'Розробка та випуски',
        naamNl: 'Ontwikkeling en releases',
        icoon: 'github',
        types: ['github' as const, 'uitrol' as const],
      },
    ],
  };

  const gpUkFallbackHtml = renderToStaticMarkup(
    createElement(MeldingGroeperingPaneel, {
      lang: 'uk',
      voorkeuren: voorkeurenMetBundel,
      stroom: [],
      onWijzigVoorkeuren: () => undefined,
      onSluiten: () => undefined,
    }),
  );
  const gpNlMetStroomHtml = renderToStaticMarkup(
    createElement(MeldingGroeperingPaneel, {
      lang: 'nl',
      voorkeuren: voorkeurenMetBundel,
      stroom: voorStroom,
      onWijzigVoorkeuren: () => undefined,
    }),
  );

  const alle14RijenAanwezig = GROEP_TYPESLEUTELS.every((ts) => gpUkFallbackHtml.includes(`data-qa-id="gp-type-rij-${ts}"`));
  const gpSrc = lees('src/meldingen/ecosysteem/MeldingGroeperingPaneel.tsx');
  const gkSrc = lees('src/meldingen/ecosysteem/MeldingGroepKaart.tsx');
  const paginaSrc = lees('src/identiteit/melding/MeldingEcosysteemPagina.tsx');

  check(
    '2. MeldingGroeperingPaneel підтримує uk/nl, 0 російських літер, 0 «акаунт», Live Preview (зокрема порожній потік), 4 режими, bel-перемикач, 14 типів і власні групи',
    gpUkFallbackHtml.includes('data-qa-id="mel-groepering-paneel"') &&
      gpUkFallbackHtml.includes('data-qa-id="gp-live-preview"') &&
      gpUkFallbackHtml.includes('За вашими правилами зараз:') &&
      gpUkFallbackHtml.includes('на зразковому потоці') &&
      gpNlMetStroomHtml.includes('Volgens uw regels nu:') &&
      gpUkFallbackHtml.includes('data-qa-id="gp-modus-slim"') &&
      gpUkFallbackHtml.includes('data-qa-id="gp-modus-per_dienst"') &&
      gpUkFallbackHtml.includes('data-qa-id="gp-modus-aangepast"') &&
      gpUkFallbackHtml.includes('data-qa-id="gp-modus-uit"') &&
      gpUkFallbackHtml.includes('data-qa-id="gp-bel-groepen"') &&
      gpUkFallbackHtml.includes('data-qa-id="gp-bel-meldingen"') &&
      gpUkFallbackHtml.includes('data-qa-id="gp-beveiliging-apart"') &&
      alle14RijenAanwezig &&
      gpUkFallbackHtml.includes('data-qa-id="gp-nieuwe-bundel"') &&
      gpUkFallbackHtml.includes('data-qa-id="gp-bundel-dev-bundel"') &&
      gpUkFallbackHtml.includes('data-qa-id="gp-bewerk-bundel-dev-bundel"') &&
      gpUkFallbackHtml.includes('data-qa-id="gp-verwijder-bundel-dev-bundel"') &&
      gpUkFallbackHtml.includes('data-qa-id="gp-reset"') &&
      gpUkFallbackHtml.includes('data-qa-id="gp-sluit"') &&
      !VERBODEN_LETTERS.test(gpUkFallbackHtml) &&
      !VERBODEN_LETTERS.test(gpNlMetStroomHtml) &&
      !VERBODEN_LETTERS.test(gpSrc) &&
      !VERBODEN_LETTERS.test(gkSrc) &&
      !AKAUNT_RE.test(gpSrc) &&
      !AKAUNT_RE.test(gkSrc) &&
      paginaSrc.includes('id=\'melding-groepering\'') &&
      paginaSrc.includes('<MeldingGroeperingPaneel'),
  );

  // 3. MeldingenPortaal: єдиний перемикач 1-кол <-> 2-кол, єдина кнопка puls-groepering-knop (без дубля), подвійний лічильник груп/подій, групування на всіх вкладках
  const gemengdeStroom = [
    maakGeb('p-gh-1', { kanaal: 'github', subdomein: 'github', bron: 'github.push', bijgewerktOp: nu }),
    maakGeb('p-gh-2', { kanaal: 'github', subdomein: 'github', bron: 'github.push', bijgewerktOp: nu - 2000 }),
    maakGeb('p-ml-1', { kanaal: 'mail', subdomein: 'mail', bron: 'gmail.sync', bijgewerktOp: nu - 3000 }),
    maakGeb('p-ml-2', { kanaal: 'mail', subdomein: 'mail', bron: 'gmail.sync', bijgewerktOp: nu - 4000 }),
  ];

  const portaalCompactHtml = renderToStaticMarkup(
    createElement(MeldingenPortaal, {
      lang: 'uk',
      open: true,
      compactBijBel: true,
      ruimte: 'prive',
      subdomeinNu: 'hub',
      profiel: profielOpen,
      stroom: gemengdeStroom,
      laden: false,
      sound: true,
      onSluiten: () => undefined,
      onOpenen: () => undefined,
      onToggleSound: () => undefined,
      onVervers: () => undefined,
      onSlaGeometrieOp: () => undefined,
      onStatusWijzigen: async () => undefined,
      onOntleden: async () => gemengdeStroom[0].aiSamenvatting!,
      onMarkAll: () => undefined,
    }),
  );
  const portaalBreedNlHtml = renderToStaticMarkup(
    createElement(MeldingenPortaal, {
      lang: 'nl',
      open: true,
      compactBijBel: false,
      ruimte: 'prive',
      subdomeinNu: 'mail',
      profiel: profielOpen,
      stroom: gemengdeStroom,
      laden: false,
      sound: true,
      onSluiten: () => undefined,
      onOpenen: () => undefined,
      onToggleSound: () => undefined,
      onVervers: () => undefined,
      onSlaGeometrieOp: () => undefined,
      onStatusWijzigen: async () => undefined,
      onOntleden: async () => gemengdeStroom[0].aiSamenvatting!,
      onMarkAll: () => undefined,
    }),
  );

  const knopGroeperingAantal = (portaalCompactHtml.match(/data-qa-id="puls-groepering-knop"/g) || []).length;
  const portaalSrc = lees('src/meldingen/ecosysteem/MeldingenPortaal.tsx');

  check(
    '3. MeldingenPortaal об’єднує 1-кол <-> 2-кол перемикач, має єдину кнопку puls-groepering-knop, подвійний лічильник груп/подій та захист zichtActief/isBreed',
    portaalCompactHtml.includes('data-puls-vorm="compact"') &&
      portaalCompactHtml.includes('data-qa-id="melding-vorm-venster-puls"') &&
      portaalBreedNlHtml.includes('data-puls-vorm="venster"') &&
      portaalBreedNlHtml.includes('data-qa-id="melding-vorm-compact"') &&
      knopGroeperingAantal === 1 &&
      portaalCompactHtml.includes('Непрочитаних груп: 2 (подій: 4)') &&
      portaalBreedNlHtml.includes('Ongelezen groepen: 2 (meldingen: 4)') &&
      (portaalCompactHtml.match(/data-testid="mel-groep-/g) || []).length === 2 &&
      portaalSrc.includes('const isBreed = !isMobielLangscroll && (paneelSchaal === \'breed\' || paneelSchaal === \'volledig\') && !toonVoorkeuren && !toonGroepering;') &&
      portaalSrc.includes('const zichtActief = open && !toonVoorkeuren && !toonGroepering;') &&
      portaalSrc.includes('groepeerMeldingen(gefilterd, effectieveGroepering,'),
    JSON.stringify({ knopGroeperingAantal }),
  );

  // 4. Перевірка дрібних виправлень AUDIT-007: haalAfleveringOverzichtVanServer + continuitySaveTimer
  const g = globalThis as Record<string, unknown>;
  const origFetch = Object.getOwnPropertyDescriptor(g, 'fetch');
  let fetchCalls = 0;
  Object.defineProperty(g, 'fetch', {
    configurable: true,
    writable: true,
    value: async () => {
      fetchCalls += 1;
      return new Response(JSON.stringify({ ok: false }), { status: 401 });
    },
  });

  let anonBlocked = false;
  let unauthBlocked = false;
  try {
    const ecoOpslag = await import('../../src/meldingen/ecosysteem/ecosysteem-opslag');
    const rAnon = await ecoOpslag.haalAfleveringOverzichtVanServer({ scope: 'anon:technisch', ruimte: 'technisch' });
    const rUnauth = await ecoOpslag.haalAfleveringOverzichtVanServer({ ruimte: 'technisch' });
    anonBlocked = rAnon === null && fetchCalls === 0;
    unauthBlocked = rUnauth === null && fetchCalls === 0;
  } finally {
    if (origFetch) Object.defineProperty(g, 'fetch', origFetch);
    else delete g.fetch;
  }

  const runtimeSrc = lees('src/uitrol/recent-v3/uitrol-recent-v3-looptijd.ts');
  const timerCleanupSlice = runtimeSrc.slice(
    runtimeSrc.indexOf('let continuityBc = null;'),
    runtimeSrc.indexOf('function serializeDownloadStatesForContinuity()'),
  );
  const timerOutsideBc =
    timerCleanupSlice.indexOf('clearTimeout(continuitySaveTimer)') <
    timerCleanupSlice.indexOf('if (continuityBc)');

  const ecoOpslagSrc = lees('src/meldingen/ecosysteem/ecosysteem-opslag.ts');
  const aflControleSrc = lees('src/meldingen/ecosysteem/MeldingAfleveringControle.tsx');
  const zelfSrc = lees('tests/eenheid/meldgroep-ui-en-regels.test.ts');

  check(
    '4. AUDIT-007 cleanup: haalAfleveringOverzichtVanServer блокує anon:technisch і неавтентифікований виклик (0 fetch), а continuitySaveTimer очищується безумовно поза if (continuityBc)',
    anonBlocked &&
      unauthBlocked &&
      timerOutsideBc &&
      ecoOpslagSrc.includes('if (opties.scope && isAnonMeldingScope(opties.scope)) return null;') &&
      ecoOpslagSrc.includes('if (!opties.scope && !ecosystemSessionLikely()) return null;') &&
      aflControleSrc.includes('scope?: string') &&
      !VERBODEN_LETTERS.test(zelfSrc) &&
      !zelfSrc.includes('\r\n'),
    JSON.stringify({ anonBlocked, unauthBlocked, timerOutsideBc, fetchCalls }),
  );

  // 5. Регресійні перевірки Repair Iteration 1:
  //    - wisselSchaal('compact') напряму з 'volledig'
  //    - slaBundelOp вилучає переназначений тип з інших об'єднаних груп
  //    - zetEcosysteemModusActief синхронізує weergaveKeuze.schaal
  //    - вкладка 'nieuw' утримує gelezenInSessieIds + пошук знаходить meta.repo та локалізовані назви груп (GROEP_TYPE_META)
  const wisselCompactDirectOk =
    portaalSrc.includes("else if (paneelSchaal === 'volledig' && vorigeVoorVolledigRef.current && doel !== 'compact')") &&
    portaalSrc.includes("if (doel !== 'volledig' && !hersteldUitVolledig)") &&
    portaalSrc.includes("else if (targetSchaal === 'compact')");

  const slaBundelReassignOk =
    gpSrc.includes('const gekozenSet = new Set(nieuwBundel.types);') &&
    gpSrc.includes('const overige = b.types.filter((typeItem) => !gekozenSet.has(typeItem));') &&
    gpSrc.includes('.filter((b) => b.types.length > 0)');

  const nieuwRetainsSessionOk = portaalSrc.includes(
    "if (g.status !== 'nieuw' && !gelezenInSessieIds.has(g.id) && !handmatigOngelezenIds.has(g.id)) return false;",
  );

  // Поведінкова перевірка zetEcosysteemModusActief -> weergaveKeuze.schaal
  let schaalSyncOk = false;
  const lsOpslag = new Map<string, string>();
  const prevWinDesc = Object.getOwnPropertyDescriptor(g, 'window');
  const prevLsDesc = Object.getOwnPropertyDescriptor(g, 'localStorage');
  const prevDocDesc = Object.getOwnPropertyDescriptor(g, 'document');
  const fakeLs = {
    getItem: (k: string) => (lsOpslag.has(k) ? lsOpslag.get(k)! : null),
    setItem: (k: string, v: string) => {
      lsOpslag.set(k, String(v));
    },
    removeItem: (k: string) => {
      lsOpslag.delete(k);
    },
    clear: () => lsOpslag.clear(),
  };
  Object.defineProperty(g, 'localStorage', { configurable: true, writable: true, value: fakeLs });
  Object.defineProperty(g, 'window', {
    configurable: true,
    writable: true,
    value: {
      localStorage: fakeLs,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => true,
    },
  });
  Object.defineProperty(g, 'document', {
    configurable: true,
    writable: true,
    value: { documentElement: { dataset: {} } },
  });
  try {
    const ecoOpslag = await import('../../src/meldingen/ecosysteem/ecosysteem-opslag');
    const weergaveKeuze = await import('../../src/meldingen/weergave-keuze');
    ecoOpslag.zetEcosysteemModusActief(false);
    const compactSchaal = weergaveKeuze.leesMeldingWeergaveKeuze().schaal;
    ecoOpslag.zetEcosysteemModusActief(true);
    const breedSchaal = weergaveKeuze.leesMeldingWeergaveKeuze().schaal;
    schaalSyncOk = compactSchaal === 'compact' && breedSchaal === 'breed';
  } finally {
    if (prevWinDesc) Object.defineProperty(g, 'window', prevWinDesc);
    else delete g.window;
    if (prevLsDesc) Object.defineProperty(g, 'localStorage', prevLsDesc);
    else delete g.localStorage;
    if (prevDocDesc) Object.defineProperty(g, 'document', prevDocDesc);
    else delete g.document;
  }

  // Поведінкова перевірка пошуку meta.repo та GROEP_TYPE_META (використовуємо верхньорівневі імпорти)
  const zoekStroom = [
    maakGeb('z-repo', {
      kanaal: 'github',
      subdomein: 'github',
      bron: 'github.push',
      titel: 'Збірка завершена',
      bericht: 'Без назви репозиторію в тексті',
      meta: { repo: 'tarasevych/mijn-ruimte-kern' },
      bijgewerktOp: nu,
    }),
    maakGeb('z-kluis', {
      kanaal: 'beveiliging',
      subdomein: 'id',
      bron: 'sleutelkluis.ontsleuteld',
      titel: 'Подія доступу',
      bericht: 'Технічний запис',
      bijgewerktOp: nu - 1000,
    }),
  ];
  const zoekRepoRes = groepeerMeldingen(zoekStroom, standaardGroeperingVoorkeuren(), { lang: 'uk', zoek: 'mijn-ruimte-kern' });
  const zoekGroupNameRes = groepeerMeldingen(zoekStroom, standaardGroeperingVoorkeuren(), { lang: 'uk', zoek: 'Сховище ключів' });
  const zoekGroupNameNlRes = groepeerMeldingen(zoekStroom, standaardGroeperingVoorkeuren(), { lang: 'nl', zoek: 'Sleutelkluis' });
  const zoekMetaEnGroepOk =
    zoekRepoRes.totaalMeldingen === 1 &&
    zoekRepoRes.groepen[0]?.leden[0]?.id === 'z-repo' &&
    zoekGroupNameRes.totaalMeldingen === 1 &&
    zoekGroupNameRes.groepen[0]?.leden[0]?.id === 'z-kluis' &&
    zoekGroupNameNlRes.totaalMeldingen === 1 &&
    zoekGroupNameNlRes.groepen[0]?.leden[0]?.id === 'z-kluis';

  const zelfSrcNa = lees('tests/eenheid/meldgroep-ui-en-regels.test.ts');
  check(
    '5. Repair Iteration 1: wisselSchaal(compact) з volledig, slaBundelOp перепризначення, zetEcosysteemModusActief -> schaal, nieuw gelezenInSessieIds і пошук meta.repo/GROEP_TYPE_META',
    wisselCompactDirectOk &&
      slaBundelReassignOk &&
      nieuwRetainsSessionOk &&
      schaalSyncOk &&
      zoekMetaEnGroepOk &&
      !VERBODEN_LETTERS.test(zelfSrcNa) &&
      !zelfSrcNa.includes('\r\n'),
    JSON.stringify({ wisselCompactDirectOk, slaBundelReassignOk, nieuwRetainsSessionOk, schaalSyncOk, zoekMetaEnGroepOk }),
  );

  return einde();
}
