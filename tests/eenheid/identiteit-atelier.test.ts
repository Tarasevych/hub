// IDENTITEIT-003 / IDENTITEIT-016: перевірка єдиного оформлення центру облікового запису, повного видалення
// застарілого режиму «Студія» та збереження ізоляції розділів доступу (methods, security, recovery).
import { existsSync, readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { evalueer, VLAG_UITLEG, type Vlag } from '../../shared/vlaggen';
import { IDENTITEIT_GROEPEN, IDENTITEIT_ONDERDELEN } from '../../src/identiteit/identiteit-groepen';
import { IDENTITEIT_TABS } from '../../src/identiteit/identiteit-tabbladen';
import { AccessPlanePanels } from '../../src/toegangslaag-panelen';
import { checker } from './hulp/nep-google';

export async function main(): Promise<number> {
  const { check, einde } = checker('identiteit-atelier');
  const pagina = readFileSync('src/identiteit/IdentiteitAccountPagina.tsx', 'utf8');
  const stijl = readFileSync('src/identiteit/identiteit-account.css', 'utf8');
  const vlagLezer = readFileSync('src/functievlag-lezen.ts', 'utf8');
  const migratie = readFileSync('migrations/0199_identiteit_account_atelier.sql', 'utf8');
  const toegang = readFileSync('src/toegangslaag-panelen.tsx', 'utf8');
  const toegangWeergave = readFileSync('src/ToegangslaagWeergave.tsx', 'utf8');
  const aanmeldWeergave = readFileSync('src/aanmeld-vnext/AanmeldVnextPanelen.tsx', 'utf8');
  const basisMigratie = readFileSync('migrations/0038_feature_flags.sql', 'utf8');
  const omschrijvingGrens = Number(basisMigratie.match(/CHECK\s*\(char_length\(omschrijving\)\s*<=\s*(\d+)\)/)?.[1]);
  const omschrijving = migratie.match(/VALUES\s*\(\s*'identiteit-account-atelier',\s*'((?:''|[^'])*)'\s*,\s*false,\s*false\s*\)/s)?.[1]?.replaceAll("''", "'");
  const sleutel = 'identiteit-account-atelier';
  const vlag: Vlag = { sleutel, omschrijving: '', aan: false, standaard: false, percentage: 0, gebruikers: [] };

  check('застарілі файли «Студії» та перемикача оформлення повністю видалені зі сховища',
    ![
      'src/identiteit/IdentiteitAtelier.tsx',
      'src/identiteit/identiteit-atelier.css',
      'src/identiteit/atelier-illustraties.css',
      'src/identiteit/atelier-v49-gegevens.json',
      'src/identiteit/atelier-inhoud.ts',
      'src/identiteit/VormgevingKiezer.tsx',
      'src/identiteit/identiteit-vormgeving.ts',
    ].some((pad) => existsSync(pad)));

  check('єдине оформлення охоплює всі тринадцять чинних розділів у трьох логічних групах',
    IDENTITEIT_TABS.length === 13 &&
    IDENTITEIT_GROEPEN.length === 3 &&
    IDENTITEIT_GROEPEN.flatMap((g) => g.ids).length === 13 &&
    IDENTITEIT_TABS.every((tab) => Boolean(IDENTITEIT_ONDERDELEN[tab.id]?.icoon)));

  check('сторінка облікового запису не має перемикачів макетів і відмальовує лише обраний розділ',
    !pagina.includes('VormgevingKiezer') &&
    !pagina.includes('IdentiteitAtelier') &&
    !pagina.includes('IdentiteitKlassiekMaquette') &&
    pagina.includes('actieveSectie.inhoud'));

  check('історична міграція 0199 зберігає коректні обмеження бази даних',
    /false, false\)\s*ON CONFLICT/.test(migratie) &&
    Number.isInteger(omschrijvingGrens) && omschrijvingGrens > 0 && !!omschrijving && [...omschrijving].length <= omschrijvingGrens);

  check('механізм оцінки прапорців і двомовний словник активних прапорців залишаються справними, а застарілий identiteit-account-atelier вилучено',
    !('identiteit-account-atelier' in VLAG_UITLEG) &&
    evalueer(sleutel, undefined, 'eigenaar').value === false &&
    evalueer(sleutel, vlag, 'eigenaar').value === false &&
    evalueer(sleutel, { ...vlag, aan: true, gebruikers: ['eigenaar'] }, 'eigenaar').value === true &&
    evalueer(sleutel, { ...vlag, aan: true, gebruikers: ['eigenaar'] }, 'ander').value === false &&
    !!VLAG_UITLEG['apparaat-bevestiging-v1'] && VLAG_UITLEG['apparaat-bevestiging-v1'].wat.every((x) => x.length > 20));

  check('сторінка не чекає прапорців вигляду й одразу показує єдине оформлення без стрибка між режимами',
    vlagLezer.includes('export const vlaggenBekend') && !pagina.includes('if (!vlaggenBekend())') && !pagina.includes("vormgeving === 'maquette'"));

  check('мобільні медіазапити розташовані наприкінці таблиці стилів і підтримується зменшений рух',
    stijl.lastIndexOf('@media (max-width: 640px)') > stijl.lastIndexOf('@container') &&
    stijl.includes('prefers-reduced-motion: reduce'));

  check('пошук знаходить розділи за назвами, описами й ключовими словами обома мовами',
    pagina.includes('zoekResultaten') && pagina.includes('zoekwoordenUk') && pagina.includes('zoekwoordenNl'));

  check('вбудована панель доступу не перехоплює прокрутку сторінки при відкритті й відокремлює три розділи у режимі identity',
    toegang.includes(".closest?.('.ia-inline')") &&
    toegangWeergave.includes("mode==='identity'&&['methods','security','recovery'].includes(tab)") &&
    toegangWeergave.includes('alleen={alleen}'));

  check('aanmelden bevat alleen de aanmeldmethoden; passkeys en toegangscodes staan bij beveiliging',
    toegang.includes("p.alleen==='methods'") && toegang.includes('{toonMethoden&&<section') && toegang.includes('{toonBeveiliging&&<Toegangscodes') && toegang.includes("id='aanmeldmethoden-sleutels'") && toegang.includes('data-passkeys-verwijzing'));
  check('beveiliging toont herstelcodes alleen eenmalig na het instellen van de authenticator',
    toegang.includes('(toonHerstel||(toonBeveiliging&&recovery.length>0))&&<HerstelcodesSectie'));
  check('beveiliging bevat authenticator en sleutelkluis, niet de herstelcodes',
    toegang.includes("p.alleen==='security'") && toegang.includes('{toonBeveiliging&&<SleutelkluisSectie') && toegang.includes('{toonBeveiliging&&<section'));
  check('herstel toont herstelcodes en tijdelijke wachtwoorden precies één keer',
    toegang.includes("p.alleen==='recovery'") && toegang.includes('{(toonHerstel||(toonBeveiliging&&recovery.length>0))&&<HerstelcodesSectie') && (toegang.match(/<HerstelcodesSectie/g) || []).length === 1 && toegang.includes('{toonHerstel&&p.tempPassword'));
  check('een tweede aanmeldweergave toont geen beveiligings- of herstelkaarten',
    aanmeldWeergave.includes("['google', 'password', 'passkey', 'vault', 'guest-code'].includes(k.id)") && aanmeldWeergave.includes('!p.alleen&&<Hero') && aanmeldWeergave.includes("['alles', 'inloggen', 'passkey', 'delegatie']"));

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
  check('het beheerpaneel zonder alleen toont alle onderdelen voor de beheeromgeving',
    ['google', '2fa', 'recovery'].every(deel => verdeeld.legacy.includes(`data-access-section="${deel}"`)));
  return einde();
}
