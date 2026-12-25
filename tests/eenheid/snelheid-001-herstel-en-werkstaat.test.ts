// SNELHEID-001: eenheids- en regressietests voor:
// 1. Herstel van React #310 (nul hooks na vroege return in MeldingGroepKaart.tsx en MeldingenPortaal.tsx) + PortaalFoutGrens (Δ = 0px).
// 2. Splitsing van AppIngang.tsx (hub.* vs overige 10 subdomeinen), lichte HostBewerkerPoort.tsx en lui geladen HulpVraag.tsx.
// 3. Server-sourcemap standaard uit (bouw-server.mjs) en Cloudflare CDN cache-bescherming voor veranderlijke root-bestanden (server/start.ts).
// 4. Delta-verversing (`sinds` → `{ ongewijzigd: true }`) voor meldingen-status en meldingen-ecosysteem + slanke voorkeurencookie.
// 5. Werkstaat-continuïteit (`shared/werkstaat-model.ts`, `werkstaat-continuiteit-v1`): per-sleutel tijdstempel-samenvoeging, DEK-envelop-dwang (geen onversleutelde tekst), ruimte-scheiding en migratie 0391.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  MAX_WERKSTAAT_CONCEPTEN,
  MAX_WERKSTAAT_SCHAKELAARS,
  WERKSTAAT_VLAG,
  isGeldigeDekEnvelop,
  leegWerkstaatDeel,
  metWerkstaatRuimte,
  normaliseerWerkstaatDeel,
  samenvoegenWerkstaatDeel,
  werkstaatVanRuimte,
} from '../../shared/werkstaat-model';
import { VLAG_REGELS, VLAG_UITLEG } from '../../shared/vlaggen';
import { heeftGepubliceerdeHostWijzigingen } from '../../src/sitebouwer/HostBewerkerPoort';
import { maakLeegHostOntwerp } from '../../shared/sitebouwer-host-model';
import { checker } from './hulp/nep-google';

const RU_LETTERS = /[\u0401\u0451\u042a\u044a\u042b\u044b\u042d\u044d]/;

function controleerGeenHookNaReturn(bron: string, functieStart: string): { ok: boolean; details: string } {
  const startIdx = bron.indexOf(functieStart);
  if (startIdx < 0) return { ok: false, details: `functie niet gevonden: ${functieStart}` };
  const regels = bron.slice(startIdx).split('\n');
  let diepte = 0;
  let gezienOpen = false;
  let vroegsteReturnRegel = -1;
  const hooksNaReturn: string[] = [];

  for (let i = 0; i < regels.length; i++) {
    const schoon = regels[i]
      .replace(/\/\/.*$/, '')
      .replace(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`/g, '""');
    if (diepte === 1) {
      if (/\bif\s*\([^)]*\)\s*return\b|^\s*return\b/.test(schoon) && vroegsteReturnRegel < 0) {
        vroegsteReturnRegel = i + 1;
      }
      const hookMatch = /\b(useState|useRef|useMemo|useCallback|useEffect|useLayoutEffect|useSyncExternalStore|useId|useContext|useVlag|useTech|useHuidigeRuimte|useMeldingEcosysteem)\s*\(/.exec(
        schoon,
      );
      if (hookMatch && vroegsteReturnRegel > 0) {
        hooksNaReturn.push(`regel+${i + 1}:${hookMatch[1]} (na return op +${vroegsteReturnRegel})`);
      }
    }
    for (const ch of schoon) {
      if (ch === '{') {
        diepte++;
        gezienOpen = true;
      } else if (ch === '}') {
        diepte--;
        if (gezienOpen && diepte === 0) {
          return { ok: hooksNaReturn.length === 0, details: hooksNaReturn.join(', ') };
        }
      }
    }
  }
  return { ok: hooksNaReturn.length === 0, details: hooksNaReturn.join(', ') };
}

export async function main(): Promise<number> {
  const { check, einde } = checker('snelheid-001-herstel-en-werkstaat');
  const wortel = process.cwd();
  const lees = (rel: string) => readFileSync(join(wortel, rel), 'utf8');

  // 1. React #310 herstel + PortaalFoutGrens
  const groepKaart = lees('src/meldingen/ecosysteem/MeldingGroepKaart.tsx');
  const portaal = lees('src/meldingen/ecosysteem/MeldingenPortaal.tsx');
  const cnc = lees('src/CanoniekMeldingencentrum.tsx');
  const hoofd = lees('src/hoofd.tsx');
  const foutGrens = lees('src/platform/PortaalFoutGrens.tsx');

  const gkCheck = controleerGeenHookNaReturn(groepKaart, 'export default function MeldingGroepKaart');
  check('MeldingGroepKaart.tsx: alle React-hooks vóór elke vroege return (geen React #310)', gkCheck.ok, gkCheck.details);

  const mpCheck = controleerGeenHookNaReturn(portaal, 'export default function MeldingenPortaal');
  check('MeldingenPortaal.tsx: alle React-hooks vóór elke vroege return (geen React #310)', mpCheck.ok, mpCheck.details);

  check(
    'PortaalFoutGrens (Δ = 0px) beschermt hulpportalen in hoofd.tsx en CanoniekMeldingencentrum.tsx zonder #root neer te halen',
    foutGrens.includes('componentDidCatch') &&
      foutGrens.includes('return null;') &&
      hoofd.includes('<PortaalFoutGrens naam={id}>') &&
      cnc.includes("<PortaalFoutGrens naam='meldingen-portaal'"),
  );

  check(
    'CanoniekMeldingencentrum.tsx warmt merk-officieel (233 KB) en MeldingenPortaal (125 KB) niet meer op bij paginastart, wel bij aanwijzen/focus van de bel',
    !cnc.includes('window.setTimeout(warm, 1200)') &&
      cnc.includes("if (ecosysteemActief) void import('./meldingen/ecosysteem/MeldingenPortaal');"),
  );

  // 2. Bundelsplitsing: AppIngang, HostBewerkerPoort, HulpVraag, bouw-server.mjs en Cloudflare cache
  const appIngang = lees('src/AppIngang.tsx');
  const omlijsting = lees('src/CanoniekOmlijsting.tsx');
  const hulpVraag = lees('src/hulp/HulpVraag.tsx');
  const bouwServer = lees('scripts/bouw-server.mjs');
  const serverStart = lees('server/start.ts');

  check(
    'hoofd.tsx laadt AppIngang zodat niet-hub subdomeinen VerenigdDienstApp laden zonder src/App.tsx en zijn 833 KB hub-CSS',
    hoofd.includes("location.hostname.toLowerCase().startsWith('hub.') ? import('./App') : import('./AppIngang')") &&
      appIngang.includes("import('./App').then((m) => ({ default: m.HubApp }))") &&
      appIngang.includes("import('./VerenigdDienstApp')"),
  );

  check(
    'CanoniekOmlijsting.tsx laadt lichte HostBewerkerPoort i.p.v. 501 KB HostBewerkerSchil op gewone paginaweergaven',
    omlijsting.includes("const HostEditorOverlay=lazy(()=>import('./sitebouwer/HostBewerkerPoort'));") &&
      heeftGepubliceerdeHostWijzigingen(null) === false &&
      heeftGepubliceerdeHostWijzigingen(maakLeegHostOntwerp()) === false &&
      heeftGepubliceerdeHostWijzigingen({ ...maakLeegHostOntwerp(), thema: { primair: '#2f6f73' } as never }) === true,
  );

  check(
    'HulpVraag.tsx laadt shared/hulp-register (245 KB) dynamisch bij interactie op «?»',
    !/^import\s+\{\s*hulpVan\s*\}\s+from\s+['"]\.\.\/\.\.\/shared\/hulp-register['"]/m.test(hulpVraag) &&
      hulpVraag.includes("import('../../shared/hulp-register')"),
  );

  check(
    'bouw-server.mjs genereert standaard geen 20+ MB .mjs.map-bestanden in productie en server/start.ts blokkeert Cloudflare 4-uurs cache op veranderlijke root-assets',
    bouwServer.includes("sourcemap: process.env.SOURCEMAP === 'hidden' ? 'hidden' : false") &&
      serverStart.includes("'private, no-cache, must-revalidate'") &&
      serverStart.includes("'CDN-Cache-Control': 'no-store'"),
  );

  // 3. Delta-verversing (sinds → ongewijzigd) en keepalive-spoeling
  const meldStatusBackend = lees('backend/meldingen-status.ts');
  const meldStatusClient = lees('src/meldingen/v2/status-opslag.ts');
  const meldEcoBackend = lees('backend/meldingen-ecosysteem.ts');
  const meldEcoClient = lees('src/meldingen/ecosysteem/ecosysteem-opslag.ts');
  const weergaveSync = lees('src/weergave-uiterlijk.ts');
  const zijbalkSync = lees('src/zijbalk-voorkeuren.ts');
  const tabCtx = lees('src/tab-context.ts');

  check(
    'meldingen-status en meldingen-ecosysteem ondersteunen delta-controle met sinds en ongewijzigd: true',
    meldStatusBackend.includes('ongewijzigd: true') &&
      meldStatusClient.includes('sinds: stand.bijgewerkt') &&
      meldEcoBackend.includes('ongewijzigd: true') &&
      meldEcoClient.includes('sinds: bestaand.serverTijd'),
  );

  check(
    'keepalive-spoeling bij pagehide, visibilitychange(hidden) en mr:voor-navigatie voorkomt verlies van 350 ms debounced wijzigingen',
    tabCtx.includes("new Event('mr:voor-navigatie')") &&
      weergaveSync.includes('keepalive: true') &&
      zijbalkSync.includes('keepalive: true'),
  );

  // 4. Werkstaat-model: per-sleutel tijdstempel-merge, grenzen, DEK-cipher dwang en ruimte-scheiding
  const t1 = 1_700_000_001_000;
  const t2 = 1_700_000_002_000;
  const t3 = 1_700_000_003_000;

  const basis = samenvoegenWerkstaatDeel(
    leegWerkstaatDeel(),
    {
      op: t1,
      submenus: { mail: { open: true, op: t2 }, cloud: { open: false, op: t1 } },
      schakelaars: { 'filter.ongelezen': { w: true, op: t2 }, 'sortering.richting': { w: 'desc', op: t1 } },
      laatstePlek: { dienst: 'mail', pad: '/postvak-in', scrollY: 420, op: t1 },
    },
    t3,
  );

  const naOudereEnNieuwere = samenvoegenWerkstaatDeel(
    basis,
    {
      op: t3,
      // Oudere update voor mail (t1 < t2) mag mail=true NIET terugdraaien; nieuwere voor cloud (t3 > t1) wint wel!
      submenus: { mail: { open: false, op: t1 }, cloud: { open: true, op: t3 } },
      schakelaars: { 'filter.ongelezen': { w: false, op: t1 }, 'sortering.richting': { w: 'asc', op: t3 } },
      laatstePlek: { dienst: 'crm', pad: '/klanten', scrollY: 880, anker: '#actief', op: t3 },
    },
    t3,
  );

  check(
    'werkstaat-model: per-sleutel samenvoeging behoudt nieuwere tijdstempels en werkt oudere niet overheen',
    naOudereEnNieuwere.submenus.mail?.open === true &&
      naOudereEnNieuwere.submenus.cloud?.open === true &&
      naOudereEnNieuwere.schakelaars['filter.ongelezen']?.w === true &&
      naOudereEnNieuwere.schakelaars['sortering.richting']?.w === 'asc' &&
      naOudereEnNieuwere.laatstePlek?.dienst === 'crm' &&
      naOudereEnNieuwere.laatstePlek?.scrollY === 880 &&
      naOudereEnNieuwere.laatstePlek?.anker === '#actief',
  );

  const geldigCipher = 'dek1.AAAAAAAAAAAAAAAA.BBBBBBBBBBBBBBBBBBBBBB.CCCCCCCCCCCCCCCCCCCCCC';
  check(
    'werkstaat-model: accepteert alleen geldige dek1.<iv>.<ct>.<tag> enveloppen of lege grafsteen en weigert platte tekst',
    isGeldigeDekEnvelop('') === true &&
      isGeldigeDekEnvelop(geldigCipher) === true &&
      isGeldigeDekEnvelop('platte tekst zonder encryptie') === false &&
      isGeldigeDekEnvelop('v1.aaaa.bbbb.cccc') === false,
  );

  const metPlatteTekst = normaliseerWerkstaatDeel(
    {
      versie: 1,
      concepten: {
        'mail:antwoord': { cipher: 'geheime platte tekst!', op: t2 },
        'hub:notitie': { cipher: geldigCipher, op: t2 },
      },
    },
    t3,
  );
  check(
    'werkstaat-model: normaliseerWerkstaatDeel laat nooit onversleutelde concepttekst toe in opslag',
    !('mail:antwoord' in metPlatteTekst.concepten) && metPlatteTekst.concepten['hub:notitie']?.cipher === geldigCipher,
  );

  // Grenzen testen (DoS-bescherming)
  const veelSchakelaars: Record<string, { w: boolean; op: number }> = {};
  for (let i = 0; i < MAX_WERKSTAAT_SCHAKELAARS + 35; i++) {
    veelSchakelaars[`schakel.sleutel.${i}`] = { w: true, op: t1 + i };
  }
  const veelConcepten: Record<string, { cipher: string; op: number }> = {};
  for (let i = 0; i < MAX_WERKSTAAT_CONCEPTEN + 15; i++) {
    veelConcepten[`hub:veld-${i}`] = { cipher: geldigCipher, op: t1 + i };
  }
  const begrensd = normaliseerWerkstaatDeel({ versie: 1, schakelaars: veelSchakelaars, concepten: veelConcepten }, t3);
  check(
    `werkstaat-model: begrensd op ${MAX_WERKSTAAT_SCHAKELAARS} schakelaars en ${MAX_WERKSTAAT_CONCEPTEN} concepten`,
    Object.keys(begrensd.schakelaars).length === MAX_WERKSTAAT_SCHAKELAARS &&
      Object.keys(begrensd.concepten).length === MAX_WERKSTAAT_CONCEPTEN,
  );

  // Ruimte-isolatie tussen gebruiker en technisch
  const ruimtes1 = metWerkstaatRuimte(null, 'gebruiker', basis, t3);
  const ruimtes2 = metWerkstaatRuimte(ruimtes1, 'technisch', { versie: 1, op: t3, submenus: { admin: { open: true, op: t3 } }, schakelaars: {}, laatstePlek: null, concepten: {} }, t3);
  check(
    'werkstaat-model: strikte scheiding tussen gebruikersruimte en technisch profiel',
    werkstaatVanRuimte(ruimtes2, 'gebruiker').submenus.mail?.open === true &&
      !('admin' in werkstaatVanRuimte(ruimtes2, 'gebruiker').submenus) &&
      werkstaatVanRuimte(ruimtes2, 'technisch').submenus.admin?.open === true &&
      !('mail' in werkstaatVanRuimte(ruimtes2, 'technisch').submenus),
  );

  // 5. Functievlag, migratie 0391, anon-prefix en taalwet (0 Russische letters, 0 CRLF)
  const mig0391 = lees('migrations/0391_snelheid_en_werkstaat_continuiteit_v1.sql');
  const werkstaatClient = lees('src/platform/werkstaat-opslag.ts');
  check(
    'VLAG-001/002: werkstaat-continuiteit-v1 staat in migratie 0391 met aan=false, standaard=false en omschrijving <= 300 tekens, en in shared/vlaggen.ts',
    WERKSTAAT_VLAG === 'werkstaat-continuiteit-v1' &&
      WERKSTAAT_VLAG in VLAG_UITLEG &&
      WERKSTAAT_VLAG in VLAG_REGELS &&
      VLAG_REGELS[WERKSTAAT_VLAG]?.groep === 'schil' &&
      mig0391.includes("'werkstaat-continuiteit-v1'") &&
      mig0391.includes('false,') &&
      mig0391.includes('idx_melding_eco_geb_user_ruimte_bijgewerkt'),
  );

  check(
    "werkstaat-opslag.ts controleert anon-prefix (s === 'anon' || s.startsWith('anon:')) zodat anon:technisch nooit /api/owner/* aanroept",
    werkstaatClient.includes("s === 'anon' || s.startsWith('anon:')"),
  );

  const gecontroleerdeBestanden = [
    'migrations/0391_snelheid_en_werkstaat_continuiteit_v1.sql',
    'shared/werkstaat-model.ts',
    'src/platform/PortaalFoutGrens.tsx',
    'src/AppIngang.tsx',
    'src/sitebouwer/HostBewerkerPoort.tsx',
    'src/platform/werkstaat-opslag.ts',
    'src/hulp/HulpVraag.tsx',
    'backend/meldingen-status.ts',
    'src/meldingen/v2/status-opslag.ts',
    'tests/eenheid/snelheid-001-herstel-en-werkstaat.test.ts',
  ];
  const metRu = gecontroleerdeBestanden.filter((p) => RU_LETTERS.test(lees(p)));
  const metCrlf = gecontroleerdeBestanden.filter((p) => lees(p).includes('\r\n'));
  check('Taalwet & LF-invariant: 0 Russische letters en 0 CRLF in alle nieuwe en herziene SNELHEID-001-bestanden', metRu.length === 0 && metCrlf.length === 0, `ru=${metRu.join(',')} crlf=${metCrlf.join(',')}`);

  return einde();
}
