// IDENTITEIT-003: de eigenaar kan het nieuwe uiterlijk uitzetten zonder bestaande handelingen te verliezen.
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { evalueer, VLAG_UITLEG, type Vlag } from '../../shared/vlaggen';
import { IDENTITEIT_TABS } from '../../src/identiteit/identiteit-tabs';
import { AccessPlanePanels } from '../../src/toegangslaag-panelen';
import { checker } from './hulp/nep-google';

export async function main(): Promise<number> {
  const { check, einde } = checker('identiteit-atelier');
  const pagina = readFileSync('src/identiteit/IdentiteitAccountPagina.tsx', 'utf8');
  const atelier = readFileSync('src/identiteit/IdentiteitAtelier.tsx', 'utf8');
  const stijl = readFileSync('src/identiteit/identiteit-atelier.css', 'utf8');
  const kunst = readFileSync('src/identiteit/atelier-illustraties.css', 'utf8');
  const vlagLezer = readFileSync('src/functievlag-lezen.ts', 'utf8');
  const gegevens = JSON.parse(readFileSync('src/identiteit/atelier-v49-gegevens.json', 'utf8'));
  const migratie = readFileSync('migrations/0199_identiteit_account_atelier.sql', 'utf8');
  const toegang = readFileSync('src/toegangslaag-panelen.tsx', 'utf8');
  const toegangWeergave = readFileSync('src/ToegangslaagWeergave.tsx', 'utf8');
  const aanmeldWeergave = readFileSync('src/aanmeld-vnext/AanmeldVnextPanelen.tsx', 'utf8');
  const basisMigratie = readFileSync('migrations/0038_feature_flags.sql', 'utf8');
  const omschrijvingGrens = Number(basisMigratie.match(/CHECK\s*\(char_length\(omschrijving\)\s*<=\s*(\d+)\)/)?.[1]);
  const omschrijving = migratie.match(/VALUES\s*\(\s*'identiteit-account-atelier',\s*'((?:''|[^'])*)'\s*,\s*false,\s*false\s*\)/s)?.[1]?.replaceAll("''", "'");
  const sleutel = 'identiteit-account-atelier';
  const vlag: Vlag = { sleutel, omschrijving: '', aan: false, standaard: false, percentage: 0, gebruikers: [] };

  check('de nieuwe weergave heeft dertien bestaande onderdelen', IDENTITEIT_TABS.length === 13);
  check('alle onderdelen hebben een eigen inhoudelijk symbool', IDENTITEIT_TABS.every((tab) => atelier.includes(`${tab.id === 'identity' ? 'identities' : tab.id}: `)));
  check('de oorspronkelijke dertien illustraties zijn overgenomen', gegevens.secties.length === 13 && gegevens.secties.every((s: { art: { uk: string; nl: string } }) => s.art.uk.includes('class="art art-') && s.art.nl.includes('class="art art-')));
  check('de oorspronkelijke zevenenveertig groepen behouden', Object.values(gegevens.groepen).flat().length === 47);
  check('de oorspronkelijke honderddrieënzeventig keuzen behouden', (Object.values(gegevens.groepen).flat() as { рядки: unknown[] }[]).reduce((a, g) => a + g.рядки.length, 0) === 173);
  check('de nieuwe weergave ontvangt de bestaande onderdelen en hun handelingen', pagina.includes('secties={secties}') && atelier.includes("<div className='mr-at-paneel-inhoud ia-at-werkelijk'>{inhoud}</div>"));
  check('класична довга сторінка лишається єдиним виглядом центру облікового запису', pagina.includes("<div className='ia-account mq-schil'>") && !pagina.includes("vormgeving === 'studio'") && !pagina.includes('<IdentiteitAtelier '));
  // IDENTITEIT-007: de gebruiker kiest zelf de weergave; zonder vlag blijft alles klassiek en zonder kiezer.
  const vormgeving = readFileSync('src/identiteit/identiteit-vormgeving.ts', 'utf8');
  const kiezerBron = readFileSync('src/identiteit/VormgevingKiezer.tsx', 'utf8');
  check('перемикач Макет/Студія/Класичний прибрано зі сторінки; файл Студії лишається в сховищі', !pagina.includes('VormgevingKiezer') && !pagina.includes("vormgeving === 'studio'") && atelier.includes("<VormgevingKiezer lang={lang} className='mr-at-vormgeving'/>"));
  check('de weergavekeuze valt zonder opslag terug op de Studio en accepteert alleen bekende waarden', vormgeving.includes("return beschikbaar[0] ?? 'studio';") && vormgeving.includes('(beschikbaar as readonly string[]).includes(v)') && vormgeving.includes("'identiteit-account-maquette'") && kiezerBron.includes('VORMGEVINGEN.map(') && kiezerBron.includes('disabled={!kan}'));
  check('elke weergave heeft uitleg over de gevolgen in beide talen', /ukUitleg: '[^']{40,}'/.test(vormgeving) && /nlUitleg: '[^']{40,}'/.test(vormgeving) && kiezerBron.includes('title={uitleg}') && kiezerBron.includes("role='radiogroup'"));
  check('de databasevlag staat aanvankelijk uit', /false, false\)\s*ON CONFLICT/.test(migratie));
  check('de vlagomschrijving past binnen de werkelijke databasegrens', Number.isInteger(omschrijvingGrens) && omschrijvingGrens > 0 && !!omschrijving && [...omschrijving].length <= omschrijvingGrens);
  check('een ontbrekende of uitgeschakelde vlag toont het oude uiterlijk', evalueer(sleutel, undefined, 'eigenaar').value === false && evalueer(sleutel, vlag, 'eigenaar').value === false);
  check('de eigenaar kan de nieuwe vorm alleen voor zichzelf inschakelen', evalueer(sleutel, { ...vlag, aan: true, gebruikers: ['eigenaar'] }, 'eigenaar').value === true && evalueer(sleutel, { ...vlag, aan: true, gebruikers: ['eigenaar'] }, 'ander').value === false);
  check('de schakelaar heeft uitleg in beide talen', !!VLAG_UITLEG[sleutel] && VLAG_UITLEG[sleutel].wat.every((x) => x.length > 20));
  check('de ontwikkelmogelijkheden zijn standaard ingeklapt', atelier.includes("<details className='mr-at-toekomst' open={open}") && atelier.includes('const [toekomstOpen, setToekomstOpen] = useState(false)') && !atelier.includes("<details open"));
  check('de toegangsmethode heeft een herkenbaar eigen teken', gegevens.secties.some((s: { id: string; art: { uk: string } }) => s.id === 'methods' && s.art.uk.includes('methods-art-brand')));
  check('de pictogrammen behouden hun contrasterende achtergrond', stijl.includes('.mr-at.iconen-kleur .mr-at-glief') && stijl.includes('background:color-mix(in srgb,var(--a) 15%,transparent)'));
  check('de kleurrijke pictogrammen volgen de werkelijke menuvoorkeur in alle onderdelen', atelier.includes('useZijbalkVoorkeuren') && atelier.includes("zijbalk.icoonStijl === 'kleur'") && atelier.includes('data-jump={s.id}') && atelier.includes("iconen-kleur"));
  check('alleen het gekozen onderdeel wordt getoond (geen dertien verborgen formulieren tegelijk)', atelier.includes('const inhoud = secties.find(item => ontwerp(item.id) === huidig.id)?.inhoud;'));
  check('de illustraties gebruiken een eigen schaal en een eigen naamruimte', kunst.includes('.mr-kunst{position:absolute') && !kunst.includes('.ia-at-v49') && (kunst.match(/\.mr-kunst /g) || []).length > 150);
  check('сторінка не чекає прапорців вигляду: класичний вигляд показано одразу, без стрибка між режимами', vlagLezer.includes('export const vlaggenBekend') && !pagina.includes('if (!vlaggenBekend())') && !pagina.includes("vormgeving === 'maquette'"));
  check('het mobiele blok staat aan het einde van het stijlbestand', /@media \(max-width:640px\)[\s\S]*$/.test(stijl) && stijl.lastIndexOf('@media (max-width:640px)') > stijl.lastIndexOf('@container'));
  check('de koppen erven het lettertype in plaats van de algemene Georgia-regel', stijl.includes('.mr-at :is(h1,h2,h3,h4){font-family:inherit}'));
  check('het zoeken doorzoekt onderdelen, groepen en keuzen in beide talen', atelier.includes('bouwIndex') && atelier.includes('zoekTreffers') && atelier.includes('toonInPaneel'));
  check('het ingesloten toegangspaneel springt niet naar onderen bij het laden', toegang.includes(".closest?.('.ia-inline')"));
  check('verminderde beweging wordt gerespecteerd', stijl.includes('prefers-reduced-motion:reduce'));
  check('de nieuwe accountvorm scheidt de toegangsfuncties van het oude formulier',
    atelier.includes('<AtelierInhoud.Provider value={true}>') && toegangWeergave.includes('useContext(AtelierInhoud)') && toegangWeergave.includes('alleen={alleen}'));
  // IDENTITEIT-011: passkeys en toegangscodes voor anderen horen bij «Beveiliging» (ontwikkelkaart); «Aanmelden» verwijst ernaar.
  check('aanmelden bevat alleen de aanmeldmethoden; passkeys en toegangscodes staan bij beveiliging',
    toegang.includes("p.alleen==='methods'") && toegang.includes('{toonMethoden&&<section') && toegang.includes('{toonBeveiliging&&<Toegangscodes') && toegang.includes("id='aanmeldmethoden-sleutels'") && toegang.includes('data-passkeys-verwijzing'));
  check('beveiliging toont herstelcodes alleen eenmalig na het instellen van de authenticator',
    toegang.includes('(toonHerstel||(toonBeveiliging&&recovery.length>0))&&<HerstelcodesSectie'));
  check('beveiliging bevat authenticator en sleutelkluis, niet de herstelcodes',
    toegang.includes("p.alleen==='security'") && toegang.includes('{toonBeveiliging&&<SleutelkluisSectie') && toegang.includes('{toonBeveiliging&&<section'));
  check('herstel toont herstelcodes en tijdelijke wachtwoorden precies één keer',
    toegang.includes("p.alleen==='recovery'") && toegang.includes('{(toonHerstel||(toonBeveiliging&&recovery.length>0))&&<HerstelcodesSectie') && (toegang.match(/<HerstelcodesSectie/g) || []).length === 1 && toegang.includes('{toonHerstel&&p.tempPassword'));
  check('een tweede aanmeldweergave toont geen beveiligings- of herstelkaarten in het atelier',
    aanmeldWeergave.includes("['google', 'password', 'passkey', 'guest-code'].includes(k.id)") && aanmeldWeergave.includes('!p.alleen&&<Hero') && aanmeldWeergave.includes("['alles', 'inloggen', 'passkey', 'delegatie']"));
  const basis = {
    tab: 'methods', lang: 'uk' as const,
    data: {
      architecture: 'access-plane-v1',
      contour: { clientId: '', redirectUri: '', credentialsConfigured: true, source: '', hasVaultOverride: false, hasPlatformSecret: false, missing: [], lockProtected: false, updatedAt: 0 },
      policy: { enabled: {}, mfa: 'optional' as const },
      methods: [{ id: 'google', enabled: true, configured: true, status: 'active' }],
      factors: [{ id: 'totp', enabled: true, enrolled: false, status: 'not_enrolled' }],
      bindings: [], usableCount: 1, lockout: { protected: false, reason: '' },
      password: { configured: false, mustChange: false }, totp: { enrolled: false },
    },
    busy: false, notice: '', password: '', setPassword: (_: string) => {},
    otpauth: '', secret: '', code: '', setCode: (_: string) => {},
    recovery: [], tempPassword: '', context: {},
    write: async () => {}, load: async () => {}, nieuweHerstelcodes: async () => {},
    totpUitschakelen: async () => {}, recoverySaved: async () => {},
  };
  const uitkomst = (alleen?: 'methods' | 'security' | 'recovery') => renderToStaticMarkup(createElement(AccessPlanePanels, { ...basis, tab: alleen || 'methods', alleen }));
  const verdeeld = { methods: uitkomst('methods'), security: uitkomst('security'), recovery: uitkomst('recovery'), legacy: uitkomst() };
  check('werkelijk gerenderde aanmeldpagina heeft enkel de aanmeldsectie',
    verdeeld.methods.includes('data-access-section="google"') && !verdeeld.methods.includes('data-access-section="2fa"') && !verdeeld.methods.includes('data-access-section="recovery"'));
  check('werkelijk gerenderde beveiligingspagina heeft geen Google of herstelcodes',
    verdeeld.security.includes('data-access-section="2fa"') && !verdeeld.security.includes('data-access-section="google"') && !verdeeld.security.includes('data-access-section="recovery"'));
  check('werkelijk gerenderde herstelpagina bevat de codes slechts één keer',
    verdeeld.recovery.includes('data-access-section="recovery"') && !verdeeld.recovery.includes('data-access-section="2fa"') && !verdeeld.recovery.includes('data-access-section="google"'));
  check('het oorspronkelijke paneel toont alle onderdelen bij uitgeschakelde nieuwe vorm',
    ['google', '2fa', 'recovery'].every(deel => verdeeld.legacy.includes(`data-access-section="${deel}"`)));
  return einde();
}
