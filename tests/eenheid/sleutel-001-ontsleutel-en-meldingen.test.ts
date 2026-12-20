// SLEUTEL-001 — комплексне модульне випробування вікна й овальної капсули розшифрування даних,
// альтернативних способів для технічного й особистого просторів (підпис ключем доступу, пароль, код відновлення),
// переходу до налаштувань через значок шестірні при єдиному активному способі та повної інтеграції з панелями сповіщень.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { nepBrowser } from './hulp/nep-browser';
import { checker } from './hulp/nep-google';
import { KLUIS_FOUT } from '../../shared/sleutelkluis';
import { beschrijfStapOp } from '../../shared/stap-op-beschrijving';
import { standaardProfiel, type MeldingGebeurtenis } from '../../shared/meldingen-ecosysteem';

const lees = (rel: string) => readFileSync(resolve(rel), 'utf8');

export async function main(): Promise<number> {
  const { check, einde } = checker('sleutel-001-ontsleutel-en-meldingen');

  nepBrowser('https://admin.tarasevych.com/updates', 'uk');

  const { createElement } = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const {
    haalPaginaSignalenOp,
    verwijderPaginaSignaal,
    voerPaginaSignaalActieUit,
  } = await import('../../src/canoniek-meldingen');
  const { begrensBandPlek } = await import('../../src/platform/uitrol-achtergrond-beheer');
  const {
    kluisGesloten,
    kluisPoortReset,
    kluisPoortStandNu,
    kluisPoortTestPost,
    kluisVoorbereiden,
    openKluisKaart,
  } = await import('../../src/platform/kluis-poort');
  const { default: MeldingVeegKaart } = await import('../../src/meldingen/ecosysteem/MeldingVeegKaart');

  // 1. Нові коди помилок пароля та опис сильного підтвердження (uk + nl)
  check(
    '1a KLUIS_FOUT містить двомовні коди для розшифрування та приєднання пароля',
    Boolean(
      KLUIS_FOUT.SLEUTELKLUIS_WACHTWOORD_ONGELDIG?.uk &&
      KLUIS_FOUT.SLEUTELKLUIS_WACHTWOORD_ONGELDIG?.nl &&
      KLUIS_FOUT.SLEUTELKLUIS_WACHTWOORD_GEBLOKKEERD?.uk &&
      KLUIS_FOUT.SLEUTELKLUIS_WACHTWOORD_GEBLOKKEERD?.nl &&
      KLUIS_FOUT.SLEUTELKLUIS_WACHTWOORD_GEEN_OMSLAG?.uk &&
      KLUIS_FOUT.SLEUTELKLUIS_WACHTWOORD_GEEN_OMSLAG?.nl &&
      KLUIS_FOUT.SLEUTELKLUIS_WACHTWOORD_ONTBREEKT?.uk &&
      KLUIS_FOUT.SLEUTELKLUIS_WACHTWOORD_ONTBREEKT?.nl,
    ),
  );

  const stapOpInfo = beschrijfStapOp('sleutelkluis', '/api/owner/sleutelkluis/wachtwoord/koppelen', {});
  check(
    '1b маршрут /sleutelkluis/wachtwoord/koppelen зареєстрований у stap-op-beschrijving двома мовами',
    stapOpInfo.bekend === true && stapOpInfo.uk.length > 15 && stapOpInfo.nl.length > 15,
  );

  // 2. Живий життєвий цикл kluis-poort та інтеграція зі сповіщеннями у технічному просторі
  kluisPoortReset();
  verwijderPaginaSignaal('band:sleutelkluis');

  kluisPoortTestPost(async (url: string) => {
    if (url.endsWith('/stand')) {
      return {
        data: {
          ruimte: 'technisch',
          stand: 'gesloten',
          omslagen: {
            herstelcode: { aangemaaktOp: Date.now() },
            wachtwoord: null,
            passkeys: [],
            apparaten: [],
          },
          passkeys: [{ id: 'pk-1', naam: 'Ключ власника', gekoppeld: false }],
          heeftWachtwoord: true,
          wachtwoordOpent: true,
        },
      };
    }
    return { data: { ok: true } };
  });

  // Запускаємо перевірку закритого ключа у технічному просторі
  const belofte = kluisGesloten({
    service: 'admin',
    tabContext: 'a'.repeat(48),
    sourceOrigin: 'https://admin.tarasevych.com',
  }, false);
  // Даємо промісу /stand завершитися та опублікувати сигнал
  await new Promise((r) => setTimeout(r, 40));

  const sigOpen = haalPaginaSignalenOp().find((s) => s.id === 'band:sleutelkluis');
  check(
    '2a при закритому ключі у технічному просторі відкривається картка й публікується сигнал band:sleutelkluis з ruimte=technisch та кнопкою «Розшифрувати»',
    kluisPoortStandNu() === 'kaart' &&
      sigOpen?.ruimte === 'technisch' &&
      sigOpen?.acties?.some((a) => a.id === 'ontgrendel-kaart' && a.labelUk === 'Розшифрувати' && a.labelNl === 'Ontsleutelen') === true &&
      sigOpen?.acties?.some((a) => a.id === 'kluis-instellingen') === true,
  );

  // Імітуємо повне прибирання вікна в панель сповіщень (sessionStorage прапорець + повторна фонова підготовка)
  sessionStorage.setItem('mr-kluis-naar-paneel:technisch', '1');
  // Розв'язуємо поточне очікування через відчинення/скидання й перевіряємо kluisVoorbereiden у стані «прибрано в панель»
  kluisPoortReset();
  sessionStorage.setItem('mr-kluis-naar-paneel:technisch', '1');
  kluisPoortTestPost(async () => ({
    data: {
      ruimte: 'technisch',
      stand: 'gesloten',
      omslagen: { herstelcode: { aangemaaktOp: Date.now() }, passkeys: [], apparaten: [] },
      passkeys: [{ id: 'pk-1', naam: 'Ключ власника', gekoppeld: false }],
      heeftWachtwoord: true,
      wachtwoordOpent: true,
    },
  }));
  kluisVoorbereiden({
    service: 'admin',
    tabContext: 'a'.repeat(48),
    sourceOrigin: 'https://admin.tarasevych.com',
  });
  await new Promise((r) => setTimeout(r, 40));
  void belofte;

  const sigInPaneel = haalPaginaSignalenOp().find((s) => s.id === 'band:sleutelkluis');
  check(
    '2b коли власник прибрав вікно з екрана (стан paneel), на екрані нічого не світиться, але в панелі сповіщень лишається активне сповіщення з кнопкою «Розшифрувати»',
    kluisPoortStandNu() === 'paneel' &&
      Boolean(sigInPaneel?.actief) &&
      sigInPaneel?.ruimte === 'technisch' &&
      sigInPaneel?.berichtUk.includes('прибрано сюди') === true,
  );

  // Натискання кнопки «Розшифрувати» в панелі сповіщень має знову розгорнути вікно розшифрування
  const actieUitgevoerd = await voerPaginaSignaalActieUit('band:sleutelkluis', 'ontgrendel-kaart');
  await new Promise((r) => setTimeout(r, 20));
  check(
    '2c натискання «Розшифрувати» у панелі сповіщень миттєво розгортає вікно розшифрування і скидає прапорець приховування',
    actieUitgevoerd === true &&
      kluisPoortStandNu() === 'kaart' &&
      sessionStorage.getItem('mr-kluis-naar-paneel:technisch') === null,
  );

  openKluisKaart();
  kluisPoortReset();
  verwijderPaginaSignaal('band:sleutelkluis');

  // 3. Обмеження координат перетягування капсули та вікна (begrensBandPlek)
  const begrensdLinksBoven = begrensBandPlek({ x: -120, y: -80 }, 390, 844, 260, 40);
  const begrensdRechtsOnder = begrensBandPlek({ x: 900, y: 1200 }, 390, 844, 260, 40);
  check(
    '3a begrensBandPlek утримує переміщувану капсулу й вікно розшифрування у видимих межах смартфона 390×844',
    begrensdLinksBoven.x >= 6 &&
      begrensdLinksBoven.y >= 6 &&
      begrensdRechtsOnder.x + 260 <= 390 &&
      begrensdRechtsOnder.y + 40 <= 844,
  );

  // 4. Перевірка відмальовування картки сповіщення в Пульті уваги (MeldingVeegKaart) — і згорнутої, і розгорнутої — із кнопкою «Розшифрувати»
  const { interpreteerGebeurtenis } = await import('../../shared/meldingen-ecosysteem');
  const profiel = standaardProfiel('technisch');
  const geb = interpreteerGebeurtenis(
    {
      id: 'band:sleutelkluis',
      externeSleutel: 'band:sleutelkluis',
      ruimte: 'technisch',
      bron: 'sleutelkluis',
      kanaal: 'beveiliging',
      subdomein: 'admin',
      soort: 'sleutel_dicht',
      ernst: 'kritiek',
      titel: 'Технічний простір: дані зашифровані',
      bericht: 'Вікно розшифрування прибрано сюди, щоб не заважати роботі.',
      contextLabel: 'technisch',
      link: 'https://id.tarasevych.com/aanmeldmethoden#aanmeldmethoden-sleutelkluis',
      acties: [
        { id: 'ps:band:sleutelkluis:ontgrendel-kaart', labelUk: 'Розшифрувати', labelNl: 'Ontsleutelen', soort: 'api' },
        { id: 'ps:band:sleutelkluis:kluis-instellingen', labelUk: 'Налаштування ⚙', labelNl: 'Instellingen ⚙', soort: 'api' },
      ],
      aangemaaktOp: Date.now(),
      meta: { paginaSignaalId: 'band:sleutelkluis' },
    },
    'technisch',
  );
  const kaartDichtHtml = renderToStaticMarkup(
    createElement(MeldingVeegKaart, {
      lang: 'uk',
      gebeurtenis: geb,
      profiel,
      standaardOpen: false,
      bijlageVoorkeur: profiel.bijlageWeergave,
      onStatus: () => undefined,
      onOpenActie: () => undefined,
      onOntleden: async () => ({} as never),
      onOpenBijlageModaal: () => undefined,
    }),
  );
  const kaartOpenHtml = renderToStaticMarkup(
    createElement(MeldingVeegKaart, {
      lang: 'uk',
      gebeurtenis: geb,
      profiel,
      standaardOpen: true,
      bijlageVoorkeur: profiel.bijlageWeergave,
      onStatus: () => undefined,
      onOpenActie: () => undefined,
      onOntleden: async () => ({} as never),
      onOpenBijlageModaal: () => undefined,
    }),
  );
  void (null as unknown as MeldingGebeurtenis);
  check(
    '4a картка сповіщення в MeldingVeegKaart (як згорнута під капсулою, так і розгорнута) відмальовує кнопки «Розшифрувати» та «Налаштування ⚙» замість «Це не я»',
    kaartDichtHtml.includes('Розшифрувати') &&
      kaartDichtHtml.includes('Налаштування ⚙') &&
      !kaartDichtHtml.includes('Це не я') &&
      kaartOpenHtml.includes('Розшифрувати') &&
      kaartOpenHtml.includes('Налаштування ⚙') &&
      !kaartOpenHtml.includes('Це не я'),
    JSON.stringify({
      dichtRoz: kaartDichtHtml.includes('Розшифрувати'),
      dichtNal: kaartDichtHtml.includes('Налаштування'),
      dichtNietIk: kaartDichtHtml.includes('Це не я'),
      openRoz: kaartOpenHtml.includes('Розшифрувати'),
      openNal: kaartOpenHtml.includes('Налаштування'),
      openNietIk: kaartOpenHtml.includes('Це не я'),
      acties: geb.acties.map((a) => a.id),
      meta: geb.meta,
    }),
  );

  // 5. Інженерні інваріанти коду та стилів
  const kluisTsx = lees('src/platform/kluis-poort.tsx');
  const kluisCss = lees('src/platform/kluis-poort.css');
  const bevestigTsx = lees('src/platform/bevestig-toegang.tsx');
  const sectieTsx = lees('src/SleutelkluisSectie.tsx');
  const panelenTsx = lees('src/aanmeld-vnext/AanmeldVnextPanelen.tsx');
  const techMeldTsx = lees('src/meldingen/TechMeldingen.tsx');
  const centrumTsx = lees('src/CanoniekMeldingencentrum.tsx');
  const veegTsx = lees('src/meldingen/ecosysteem/MeldingVeegKaart.tsx');
  const routesTs = lees('backend/sleutelkluis-routes.ts');
  const aanmeldenTs = lees('backend/sleutelkluis-aanmelden.ts');

  check(
    '5a серверні маршрути підтримують розшифрування паролем із обмеженням частоти та приєднання обгортки пароля із сильним підтвердженням',
    routesTs.includes('`POST ${P}/ontgrendelen/wachtwoord`') &&
      routesTs.includes('`POST ${P}/wachtwoord/koppelen`') &&
      routesTs.includes('ontgrendelMetWachtwoord(') &&
      routesTs.includes('wachtwoordOmslagKoppelen(') &&
      aanmeldenTs.includes('export async function ontgrendelMetWachtwoord(') &&
      aanmeldenTs.includes('export async function wachtwoordOmslagKoppelen('),
  );

  check(
    '5b вікно розшифрування та вікно підтвердження доступу мають значки шестірні налаштувань зі збереженням контексту вкладки bewaarTabOverdracht',
    kluisTsx.includes("data-kluis-instellingen-knop='1'") &&
      kluisTsx.includes("data-kluis-enkele-optie-instellingen='1'") &&
      kluisTsx.includes("data-kluis-koppel-passkey-snel='1'") &&
      kluisTsx.includes('bewaarTabOverdracht(') &&
      bevestigTsx.includes("data-bevestig-instellingen-knop='1'") &&
      bevestigTsx.includes('bewaarTabOverdracht(') &&
      panelenTsx.includes("'vault'") &&
      sectieTsx.includes('ontgrendelWachtwoord') &&
      sectieTsx.includes('wachtwoordKoppelen') &&
      sectieTsx.includes('GeheimInvoer'),
  );

  const portaalTsx = lees('src/meldingen/ecosysteem/MeldingenPortaal.tsx');
  check(
    '5c панелі сповіщень (Пульт уваги та Технічні сповіщення) показують активні сигнали простору з кнопкою «Розшифрувати»',
    techMeldTsx.includes('abonneerPaginaSignalen') &&
      techMeldTsx.includes('voerPaginaSignaalActieUit') &&
      centrumTsx.includes('actieveRuimteSignalen') &&
      centrumTsx.includes('actieveSignalen={actieveRuimteSignalen}') &&
      portaalTsx.includes("data-cnc-pagina-signalen='1'") &&
      veegTsx.includes("sigId === 'band:sleutelkluis'") &&
      veegTsx.includes('onOpenActie?.(actie)'),
  );

  check(
    '5d kluis-poort.css оформлено чистими змінними теми (0 шістнадцяткових кольорів, 0 !important) і капсула має border-radius: 999px на всіх екранах',
    !/#[0-9a-fA-F]{3,8}\b/.test(kluisCss) &&
      !/!important/.test(kluisCss) &&
      /\.kluis-poort\.kluis-poort-chip\s*\{[\s\S]*?border-radius:\s*999px/.test(kluisCss) &&
      /@media\s*\(max-width:\s*520px\)[\s\S]*?\.kluis-poort\.kluis-poort-chip[\s\S]*?border-radius:\s*999px/.test(kluisCss),
  );

  // 6. Перевірка АБСОЛЮТНОГО МОВНОГО ЗАКОНУ в усіх змінених файлах
  const gewijzigdeBestanden = [
    'shared/sleutelkluis.ts',
    'shared/stap-op-beschrijving.ts',
    'backend/sleutelkluis-aanmelden.ts',
    'backend/sleutelkluis-routes.ts',
    'src/canoniek-meldingen.ts',
    'src/CanoniekMeldingencentrum.tsx',
    'src/meldingen/TechMeldingen.tsx',
    'src/meldingen/ecosysteem/MeldingVeegKaart.tsx',
    'src/meldingen/ecosysteem/MeldingenPortaal.tsx',
    'src/meldingen/ecosysteem/ecosysteem-opslag.ts',
    'src/aanmeld-vnext/AanmeldVnextPanelen.tsx',
    'src/SleutelkluisSectie.tsx',
    'src/platform/kluis-poort.tsx',
    'src/platform/kluis-poort.css',
    'src/platform/bevestig-toegang.tsx',
    'src/platform/bevestig-toegang.css',
  ];
  const russischeLetters = /[\u0401\u0451\u042a\u044a\u042b\u044b\u042d\u044d]/;
  const geenRussisch = gewijzigdeBestanden.every((pad) => !russischeLetters.test(lees(pad)));
  check('6a у жодному зміненому файлі немає літер чужої абетки', geenRussisch);

  return einde();
}
