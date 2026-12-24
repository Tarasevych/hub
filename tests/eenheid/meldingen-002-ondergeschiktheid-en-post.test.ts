// MELDINGEN-001 Wave 3B: випробування підпорядкування системних банерів і розшифрування панелі сповіщень,
// деталізованих сповіщень про вхідні листи, сучасного модального вікна налаштувань (Контрастні капсули 2026)
// та збереження позначок перегляду ✓ / ✓✓ без регресій CSS або швидкодії.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  MAIL_MELDING_MODI,
  interpreteerGebeurtenis,
  normaliseerGebeurtenis,
  normaliseerProfiel,
  standaardMailMeldingVoorkeuren,
  standaardProfiel,
} from '../../shared/meldingen-ecosysteem';
import { herkenMerkEnAnker } from '../../shared/meldingen-puls/kern';
import {
  haalPaginaSignalenOp,
  isOndergeschiktAanMeldingencentrum,
  verwijderPaginaSignaal,
  voerPaginaSignaalActieUit,
  zetActiefMeldingencentrum,
} from '../../src/canoniek-meldingen';
import CanonicalConnectionBanner from '../../src/CanoniekVerbindingBand';
import ExtensieUpdateBand from '../../src/ExtensieBijwerkBand';
import MeldingEcosysteemPagina from '../../src/identiteit/melding/MeldingEcosysteemPagina';
import {
  bouwInkomendePostMeldingLink,
  bouwInkomendePostMeldingPayload,
  classificeerInkomendBericht,
  moetInkomendBerichtMelden,
  scheidAfzender,
} from '../../src/mail/inkomende-post-meldingen';
import MeldingInstellingenVenster from '../../src/meldingen/ecosysteem/MeldingInstellingenVenster';
import MeldingenPortaal from '../../src/meldingen/ecosysteem/MeldingenPortaal';
import { PulsBronTeken, PulsOntvangstVinkjes } from '../../src/meldingen/puls/PulsVisueelAnker';
import { meldServerAntwoord } from '../../src/platform/nieuwe-versie';
import NieuweVersieBand from '../../src/platform/NieuweVersieBand';
import {
  kluisGesloten,
  kluisPoortReset,
  kluisPoortStandNu,
  kluisPoortTestPost,
  meldeKluisPaneelGesloten,
} from '../../src/platform/kluis-poort';
import { nepBrowser } from './hulp/nep-browser';
import { checker } from './hulp/nep-google';

const VERBODEN_LETTERS = /[\u0401\u0451\u042a\u044a\u042b\u044b\u042d\u044d]/;
const lees = (pad: string) => readFileSync(resolve(pad), 'utf8');

export async function main(): Promise<number> {
  const { check, einde } = checker('meldingen-002-ondergeschiktheid-en-post');
  nepBrowser('https://mail.tarasevych.com/postvak-in', 'uk');

  // 1. Підпорядкування банера з’єднання, банера оновлення сайту та розширення центру сповіщень
  meldServerAntwoord(503, { route: 'GET /api/version' });
  zetActiefMeldingencentrum({
    actief: false,
    paneelOpen: false,
    toonBannersInCentrum: true,
    ruimte: 'prive',
  });
  const zonderCentrumHtml = renderToStaticMarkup(createElement(CanonicalConnectionBanner, { lang: 'uk' }));

  zetActiefMeldingencentrum({
    actief: true,
    paneelOpen: false,
    toonBannersInCentrum: true,
    ruimte: 'prive',
  });
  const metCentrumHtml = renderToStaticMarkup(createElement(CanonicalConnectionBanner, { lang: 'uk' }));
  const versieBandOndergeschiktHtml = renderToStaticMarkup(createElement(NieuweVersieBand));
  const extensieBandOndergeschiktHtml = renderToStaticMarkup(createElement(ExtensieUpdateBand));

  zetActiefMeldingencentrum({
    actief: true,
    paneelOpen: false,
    toonBannersInCentrum: false,
    ruimte: 'prive',
  });
  const uitgeschakeldOndergeschiktHtml = renderToStaticMarkup(createElement(CanonicalConnectionBanner, { lang: 'uk' }));

  check(
    '1a коли центр сповіщень активний (toonBannersInCentrum=true), окремий банер обриву з’єднання повністю зникає з екрана, а при вимкненні прапорця повертається',
    isOndergeschiktAanMeldingencentrum() === false &&
      zonderCentrumHtml.includes('canonical-connection-banner') &&
      zonderCentrumHtml.includes('503') &&
      metCentrumHtml === '' &&
      versieBandOndergeschiktHtml === '' &&
      extensieBandOndergeschiktHtml === '' &&
      uitgeschakeldOndergeschiktHtml.includes('canonical-connection-banner'),
  );

  meldServerAntwoord(200, { route: 'GET /api/version' });

  const versieBandBron = lees('src/platform/NieuweVersieBand.tsx');
  const extBandBron = lees('src/ExtensieBijwerkBand.tsx');
  check(
    '1b NieuweVersieBand та ExtensieBijwerkBand синхронізовані з useOndergeschiktAanMeldingencentrum і публікують сигнали сторінки',
    versieBandBron.includes('useOndergeschiktAanMeldingencentrum()') &&
      versieBandBron.includes('if (!moetTonen || ondergeschiktAanCentrum) return null;') &&
      versieBandBron.includes("publiceerPaginaSignaal({") &&
      extBandBron.includes('useOndergeschiktAanMeldingencentrum()') &&
      extBandBron.includes('if (!advies.toon || ondergeschiktAanCentrum) return null;') &&
      extBandBron.includes("publiceerPaginaSignaal({"),
  );

  // 2. Підпорядкування вікна розшифрування сховища ключів панелі сповіщень та вбудоване розкриття всередині панелі
  kluisPoortReset();
  verwijderPaginaSignaal('band:sleutelkluis');
  zetActiefMeldingencentrum({
    actief: true,
    paneelOpen: false,
    toonBannersInCentrum: true,
    ruimte: 'technisch',
  });
  kluisPoortTestPost(async () => ({
    data: {
      ruimte: 'technisch',
      stand: 'gesloten',
      omslagen: { herstelcode: { aangemaaktOp: Date.now() }, passkeys: [], apparaten: [] },
      passkeys: [{ id: 'pk-owner', naam: 'Ключ власника', gekoppeld: false }],
      heeftWachtwoord: true,
      wachtwoordOpent: true,
    },
  }));

  const kluisBelofte = kluisGesloten(
    {
      service: 'admin',
      tabContext: 'b'.repeat(48),
      sourceOrigin: 'https://admin.tarasevych.com',
    },
    false,
  );
  await new Promise((r) => setTimeout(r, 40));
  void kluisBelofte;

  const standNaSluiten = kluisPoortStandNu();
  const kluisSignaal = haalPaginaSignalenOp().find((s) => s.id === 'band:sleutelkluis');
  const focusGeopend = await voerPaginaSignaalActieUit('band:sleutelkluis', 'ontgrendel-kaart');
  const standNaKlik = kluisPoortStandNu();

  const profiel = {
    ...standaardProfiel('technisch'),
    mailMeldingen: standaardMailMeldingVoorkeuren(),
    toonBannersInCentrum: true,
  };
  const portaalMetKluisHtml = renderToStaticMarkup(
    createElement(MeldingenPortaal, {
      lang: 'uk',
      open: true,
      compactBijBel: false,
      ruimte: 'technisch',
      subdomeinNu: 'admin',
      profiel,
      stroom: [],
      laden: false,
      sound: true,
      actieveSignalen: haalPaginaSignalenOp(),
      ontgrendelInlineOpen: true,
      focusSignaalId: 'band:sleutelkluis',
      onSluiten: () => undefined,
      onOpenen: () => undefined,
      onToggleSound: () => undefined,
      onVervers: () => undefined,
      onSlaGeometrieOp: () => undefined,
      onStatusWijzigen: async () => undefined,
      onOntleden: async () => ({
        aanbieder: 'intern-lokaal',
        modus: 'intern',
        samenvatting: '',
        watGebeurde: '',
        waaromBelangrijk: '',
        aanbevolenStappen: [],
        veiligheidsOpmerking: '',
        gegenereerdOp: Date.now(),
      }),
      onMarkAll: () => undefined,
      onCompactModus: () => undefined,
    }),
  );

  meldeKluisPaneelGesloten();
  kluisPoortReset();
  verwijderPaginaSignaal('band:sleutelkluis');
  zetActiefMeldingencentrum({
    actief: false,
    paneelOpen: false,
    toonBannersInCentrum: true,
    ruimte: 'prive',
  });

  check(
    '2a при активному центрі розшифрування ховається у панель (stand=paneel, без плаваючої картки), а MeldingenPortaal рендерить форму всередині сигналу band:sleutelkluis',
    standNaSluiten === 'paneel' &&
      focusGeopend === true &&
      standNaKlik === 'paneel' &&
      Boolean(kluisSignaal?.actief) &&
      portaalMetKluisHtml.includes('data-signaal-id="band:sleutelkluis"') &&
      portaalMetKluisHtml.includes('data-qa-id="mel-kluis-inline-ontgrendeling"') &&
      !portaalMetKluisHtml.includes('kluis-poort-kaart'),
  );

  // 3. Деталізоване виявлення та швидкі дії для вхідних листів
  const afz = scheidAfzender('"Олена Коваль" <olena.koval@example.org>');
  const antwoordBericht = {
    id: 'msg-reply-101',
    threadId: 'thr-88',
    from: '"Олена Коваль" <olena.koval@example.org>',
    subject: 'Відп: Узгодження договору',
    snippet: 'Надсилаю підписаний файл із правками.',
    receivedAt: Date.now(),
    labelIds: ['INBOX', 'IMPORTANT'],
    unread: true,
    attachmentTypes: ['pdf', 'png'],
    sourceAccountId: 'acc-1',
  };
  const eigenBericht = {
    id: 'msg-self-1',
    threadId: 'thr-88',
    from: 'Pavlo Tarasevych <pavlo@tarasevych.com>',
    subject: 'Re: Узгодження договору',
    receivedAt: Date.now(),
    labelIds: ['SENT'],
    unread: false,
  };
  const promoBericht = {
    id: 'msg-promo-2',
    threadId: 'thr-99',
    from: 'Newsletter <no-reply@shop.example.com>',
    subject: 'Знижки тижня',
    receivedAt: Date.now(),
    labelIds: ['INBOX', 'CATEGORY_PROMOTIONS'],
    unread: true,
    unsubscribe: { oneClick: true },
  };

  const clsAntwoord = classificeerInkomendBericht(antwoordBericht, {
    eigenAdressen: ['pavlo@tarasevych.com'],
    eigenVerzondenThreads: new Set(['thr-88']),
  });
  const clsEigen = classificeerInkomendBericht(eigenBericht, {
    eigenAdressen: ['pavlo@tarasevych.com'],
  });
  const clsPromo = classificeerInkomendBericht(promoBericht, {
    eigenAdressen: ['pavlo@tarasevych.com'],
  });

  const stdVoorkeur = standaardMailMeldingVoorkeuren();
  const payloadUk = bouwInkomendePostMeldingPayload(antwoordBericht, clsAntwoord, stdVoorkeur, 'uk', 'acc-1');
  const antwoordLink = bouwInkomendePostMeldingLink('msg-reply-101', { accountId: 'acc-1', actie: 'antwoorden' });

  const modiKloppen =
    MAIL_MELDING_MODI.length === 5 &&
    moetInkomendBerichtMelden(clsAntwoord, { ...stdVoorkeur, modus: 'antwoorden_en_belangrijk' }).inPaneel === true &&
    moetInkomendBerichtMelden(clsAntwoord, { ...stdVoorkeur, modus: 'antwoorden_en_belangrijk', popUpVoorAntwoorden: false }).popUp === false &&
    moetInkomendBerichtMelden(clsAntwoord, { ...stdVoorkeur, modus: 'alleen_antwoorden' }).inPaneel === true &&
    moetInkomendBerichtMelden(clsPromo, { ...stdVoorkeur, modus: 'antwoorden_en_belangrijk' }).inPaneel === false &&
    moetInkomendBerichtMelden(clsPromo, { ...stdVoorkeur, modus: 'alle' }).inPaneel === true &&
    moetInkomendBerichtMelden(clsEigen, { ...stdVoorkeur, modus: 'alle' }).inPaneel === false &&
    moetInkomendBerichtMelden(clsAntwoord, { ...stdVoorkeur, modus: 'alleen_teller' }).inPaneel === false &&
    moetInkomendBerichtMelden(clsAntwoord, { ...stdVoorkeur, modus: 'uit' }).inPaneel === false;

  check(
    '3a класифікатор пошти розрізняє відповіді, вкладення, власні листи, розсилки й формує швидкі дії «Відповісти» та «В архів»',
    afz.naam === 'Олена Коваль' &&
      afz.adres === 'olena.koval@example.org' &&
      clsAntwoord.isAntwoord === true &&
      clsAntwoord.heeftBijlage === true &&
      clsAntwoord.isBelangrijk === true &&
      clsEigen.isVanEigenAdres === true &&
      clsPromo.isMassaalOfNieuwsbrief === true &&
      modiKloppen &&
      antwoordLink === '/postvak-in?open_message_id=msg-reply-101&open_mail_account=acc-1&mail_actie=antwoorden' &&
      payloadUk.soort === 'mail_antwoord' &&
      payloadUk.titel.includes('Відповідь від Олена Коваль') &&
      payloadUk.bericht.includes('pdf, png') &&
      payloadUk.acties.some((a) => a.id === 'mail-antwoorden' && a.href === antwoordLink) &&
      payloadUk.acties.some((a) => a.id === 'mail-openen') &&
      payloadUk.acties.some((a) => a.id === 'mail-archief' && a.statusDoel === 'archief'),
  );

  // 4. Гнучке модальне вікно налаштувань (4 вкладки) та тригери в порталі/Пошті/сторінці /melding
  const normaalProfiel = normaliseerProfiel(standaardProfiel('prive'));
  const vensterTabs = ['filter', 'mail', 'groepering', 'systeem'] as const;
  const ukTabHtmls = vensterTabs.map((tab) =>
    renderToStaticMarkup(
      createElement(MeldingInstellingenVenster, {
        lang: 'uk',
        open: true,
        initialTab: tab,
        ruimte: 'prive',
        profiel: normaalProfiel,
        stroom: [],
        techTypen: true,
        onWerkProfielBij: () => undefined,
        onSluiten: () => undefined,
      }),
    ),
  );
  const nlFilterHtml = renderToStaticMarkup(
    createElement(MeldingInstellingenVenster, {
      lang: 'nl',
      open: true,
      initialTab: 'systeem',
      ruimte: 'prive',
      profiel: normaalProfiel,
      stroom: [],
      onWerkProfielBij: () => undefined,
      onSluiten: () => undefined,
    }),
  );

  const mailGeb = interpreteerGebeurtenis(payloadUk, 'prive');
  const paginaHtml = renderToStaticMarkup(
    createElement(MeldingEcosysteemPagina, {
      lang: 'uk',
      profiel: normaalProfiel,
      stroom: [mailGeb],
    } as never),
  );

  check(
    '4a MeldingInstellingenVenster рендерить усі 4 вкладки (filter, mail, groepering, systeem) мовами uk і nl та має тригери з порталу й сторінки /melding',
    ukTabHtmls[0].includes('data-qa-id="mel-instellingen-inhoud-filter"') &&
      ukTabHtmls[0].includes('data-qa-id="mel-instellingen-duur-vast"') &&
      ukTabHtmls[1].includes('data-qa-id="mel-instellingen-inhoud-mail"') &&
      ukTabHtmls[1].includes('data-qa-id="mel-instellingen-mail-modus-antwoorden_en_belangrijk"') &&
      ukTabHtmls[2].includes('data-qa-id="mel-instellingen-inhoud-groepering"') &&
      ukTabHtmls[3].includes('data-qa-id="mel-instellingen-inhoud-systeem"') &&
      ukTabHtmls[3].includes('data-qa-id="mel-instellingen-ondergeschiktheid"') &&
      ukTabHtmls[3].includes('data-qa-id="mel-instellingen-auto-gelezen"') &&
      ukTabHtmls[3].includes('data-qa-id="puls-standaard-ingeklapt"') &&
      ukTabHtmls[3].includes('data-qa-id="puls-standaard-uitgeklapt"') &&
      nlFilterHtml.includes('Flexibele meldingsinstellingen') &&
      portaalMetKluisHtml.includes('data-qa-id="puls-open-regels"') &&
      paginaHtml.includes('data-qa-id="mp-open-flex-instellingen"') &&
      ukTabHtmls[0].includes('mel-instellingen-rijen') &&
      ukTabHtmls[0].includes('mel-instellingen-rij-modus') &&
      ukTabHtmls[0].includes('mel-instellingen-rij-meer') &&
      !ukTabHtmls[0].includes('mel-instellingen-tabel-kop') &&
      ukTabHtmls[3].includes('mel-schakelaar-2026'),
  );

  // 4б. Бездубльове відображення band:sleutelkluis у єдиному потоці 2026 (картка потоку + вбудована форма, без дублю у .cnc-pagina-signalen)
  const kluisInStroomGeb = interpreteerGebeurtenis(
    {
      id: 'band:sleutelkluis',
      externeSleutel: 'band:sleutelkluis',
      ruimte: 'technisch',
      bron: 'sleutelkluis',
      kanaal: 'beveiliging',
      subdomein: 'id',
      soort: 'beveiliging',
      ernst: 'waarschuwing',
      titel: 'Дані зараз зашифровані',
      bericht: 'Розшифрування прибрано сюди, щоб не заважати роботі.',
      acties: kluisSignaal?.acties?.map((a) => ({
        id: `ps:band:sleutelkluis:${a.id}`,
        labelUk: a.labelUk,
        labelNl: a.labelNl,
        soort: 'api' as const,
      })),
      aangemaaktOp: Date.now(),
      meta: { paginaSignaalId: 'band:sleutelkluis' },
    },
    'technisch',
  );
  const portaalDedupeHtml = renderToStaticMarkup(
    createElement(MeldingenPortaal, {
      lang: 'uk',
      open: true,
      compactBijBel: true,
      ruimte: 'technisch',
      subdomeinNu: 'id',
      profiel,
      stroom: [kluisInStroomGeb],
      laden: false,
      sound: true,
      actieveSignalen: haalPaginaSignalenOp(),
      ontgrendelInlineOpen: true,
      onSluiten: () => undefined,
      onOpenen: () => undefined,
      onToggleSound: () => undefined,
      onVervers: () => undefined,
      onSlaGeometrieOp: () => undefined,
      onStatusWijzigen: async () => undefined,
      onOntleden: async () => ({
        aanbieder: 'intern-lokaal',
        modus: 'intern',
        samenvatting: '',
        watGebeurde: '',
        waaromBelangrijk: '',
        aanbevolenStappen: [],
        veiligheidsOpmerking: '',
        gegenereerdOp: Date.now(),
      }),
      onMarkAll: () => undefined,
      onVensterModus: () => undefined,
    }),
  );
  const kluisAantalInStroom = (portaalDedupeHtml.match(/data-signaal-id="band:sleutelkluis"/g) || []).length;
  check(
    '4b активний сигнал band:sleutelkluis у потоці не дублюється в .cnc-pagina-signalen (рівно 1 картка, контрастні капсули та mel-ruimte-pil)',
    kluisAantalInStroom === 1 &&
      !portaalDedupeHtml.includes('cnc-pagina-signalen') &&
      portaalDedupeHtml.includes('data-qa-id="mel-kluis-inline-ontgrendeling"') &&
      portaalDedupeHtml.includes('data-qa-id="mel-ruimte-pil"') &&
      portaalDedupeHtml.includes('puls-citaat-inzet'),
    JSON.stringify({ kluisAantalInStroom }),
  );

  // 5. Збереження позначок перегляду ✓ / ✓✓, чистота CSS та мовна й LF-гігієна
  const wachtHtml = renderToStaticMarkup(createElement(PulsOntvangstVinkjes, { staat: 'wacht', lang: 'uk' }));
  const afgeleverdHtml = renderToStaticMarkup(createElement(PulsOntvangstVinkjes, { staat: 'afgeleverd', afgeleverdOp: Date.now(), lang: 'uk' }));
  const gelezenHtml = renderToStaticMarkup(createElement(PulsOntvangstVinkjes, { staat: 'gelezen', gelezenOp: Date.now(), lang: 'nl' }));

  const css = lees('src/meldingen/ecosysteem/meldingen-ecosysteem.css');
  const positionFixedAantal = (css.match(/position:\s*fixed/g) || []).length;
  const mailWerkruimteBron = lees('src/GoogleMailWerkruimte.tsx');
  const mailWeergaveBron = lees('src/MailFunctioneelWeergave.tsx');
  const portaalBron = lees('src/meldingen/ecosysteem/MeldingenPortaal.tsx');

  const gecontroleerdeBestanden = [
    'shared/meldingen-ecosysteem/model.ts',
    'shared/meldingen-ecosysteem/tolk.ts',
    'shared/meldingen-catalogus.ts',
    'src/canoniek-meldingen.ts',
    'src/CanoniekMeldingencentrum.tsx',
    'src/platform/NieuweVersieBand.tsx',
    'src/CanoniekVerbindingBand.tsx',
    'src/ExtensieBijwerkBand.tsx',
    'src/platform/kluis-poort.tsx',
    'src/meldingen/weergave-keuze.ts',
    'src/meldingen/ecosysteem/ecosysteem-opslag.ts',
    'src/meldingen/ecosysteem/MeldingVeegKaart.tsx',
    'src/meldingen/ecosysteem/MeldingGroepKaart.tsx',
    'src/meldingen/ecosysteem/MeldingenPortaal.tsx',
    'src/meldingen/ecosysteem/MeldingInstellingenVenster.tsx',
    'src/meldingen/ecosysteem/meldingen-ecosysteem.css',
    'src/mail/inkomende-post-meldingen.ts',
    'src/GoogleMailWerkruimte.tsx',
    'src/MailFunctioneelWeergave.tsx',
    'src/identiteit/melding/MeldingEcosysteemPagina.tsx',
    'orchestratie/onderwerpen/meldingen.json',
    'tests/eenheid/meldingen-002-ondergeschiktheid-en-post.test.ts',
  ];

  check(
    '5a позначки доставки ✓ / ✓✓, чистий CSS (0 !important, 0 backdrop-filter: blur, без нових fixed), глибокий перехід відповіді в пошті та LF-гігієна',
    wachtHtml.includes('data-ontvangst="wacht"') &&
      afgeleverdHtml.includes('data-ontvangst="afgeleverd"') &&
      gelezenHtml.includes('data-ontvangst="gelezen"') &&
      !css.includes('!important') &&
      !/backdrop-filter:\s*blur/i.test(css) &&
      positionFixedAantal === 4 &&
      !lees('src/meldingen/ecosysteem/MeldingInstellingenVenster.tsx').includes('<svg') &&
      mailWerkruimteBron.includes('MAIL_OPEN_ACTIE_EVENT') &&
      mailWeergaveBron.includes('mail-open-flex-instellingen') &&
      portaalBron.includes('puls-open-flex-instellingen') &&
      gecontroleerdeBestanden.every((b) => {
        const tekst = lees(b);
        return !tekst.includes('\r\n') && !VERBODEN_LETTERS.test(tekst);
      }),
  );

  // Хвиля 5: перевірка живого успадкування палітри сайту, 4-елементної шапки зі справжнім перемикачем простору,
  // свайпа для груп, герметичного розташування капсул усередині article та глибоких маршрутів 11 піддоменів
  const weergaveKeuzeBron = lees('src/meldingen/weergave-keuze.ts');
  const groepKaartBron = lees('src/meldingen/ecosysteem/MeldingGroepKaart.tsx');
  const instellingenVensterBron = lees('src/meldingen/ecosysteem/MeldingInstellingenVenster.tsx');
  const crmGeb = interpreteerGebeurtenis({ id: 'crm-1', titel: 'Угода CRM', bron: 'crm.deal' });
  const alleElfSubdomeinen = ['hub', 'mail', 'cloud', 'id', 'mcp', 'ai', 'github', 'crm', 'huis', 'api', 'admin'] as const;
  const diepeRoutesOk = alleElfSubdomeinen.every((s) => {
    const geb = interpreteerGebeurtenis({ id: `t-${s}`, titel: 'Подія', subdomein: s });
    const href = geb.acties[0]?.href || '';
    try {
      return new URL(href).pathname.length > 1;
    } catch {
      return false;
    }
  });
  const gevaarZonderLink = interpreteerGebeurtenis({
    id: 'gev-zonder-link',
    titel: 'Незнайомий вхід у сесію',
    bron: 'id.aanmelden',
    subdomein: 'id',
    kanaal: 'beveiliging',
    prioriteit: 'kritiek',
    meta: { schemaId: 'S01' },
  });
  gevaarZonderLink.acties = [];
  gevaarZonderLink.meta = { ...gevaarZonderLink.meta, link: '' };
  const gevaarKaartHtml = renderToStaticMarkup(
    createElement(MeldingenPortaal, {
      lang: 'uk',
      scope: 'test-wave5',
      open: true,
      compactBijBel: true,
      ruimte: 'prive',
      subdomeinNu: 'hub',
      profiel: standaardProfiel('test-wave5', 'prive'),
      stroom: [gevaarZonderLink],
      laden: false,
      sound: false,
      onSluiten: () => undefined,
      onOpenen: () => undefined,
      onToggleSound: () => undefined,
      onVervers: () => undefined,
      onSlaGeometrieOp: () => undefined,
      onStatusWijzigen: async () => undefined,
      onOntleden: async () => ({}),
      onMarkAll: () => undefined,
    }),
  );

  check(
    '5b Хвиля 5: реактивне успадкування палітри (usePortaalUiterlijk), 4-кнопкова шапка з меню простору [О Особистий ▾], герметичний свайп груп/карток і глибокі маршрути 11 піддоменів',
    weergaveKeuzeBron.includes('export function usePortaalUiterlijk') &&
      portaalBron.includes('usePortaalUiterlijk') &&
      !portaalBron.includes('<Moon') &&
      !instellingenVensterBron.includes('<Moon') &&
      portaalBron.includes("data-qa-id='mel-ruimte-menu'") &&
      portaalBron.includes('onWisselRuimte') &&
      groepKaartBron.includes('mel-veeg-kapsel-baan') &&
      groepKaartBron.includes('onGroepPointerDown') &&
      !css.includes('padding-left: 61px') &&
      !css.includes('padding-left: 52px') &&
      !/\.mel-schakelaar-2026\.is-aan\s*\{\s*background:\s*#16a34a/m.test(css) &&
      crmGeb.subdomein === 'crm' &&
      diepeRoutesOk &&
      gevaarKaartHtml.includes('data-qa-id="puls-onder-niet-ik"') &&
      gevaarKaartHtml.includes('href="https://id.tarasevych.com/sessies"'),
  );

  // 5в. Хвиля 6: круглі офіційні логотипи брендів, видимі іконки вкладок і кнопок, спокійне вікно налаштувань та плаский CSS
  const merkLogoBron = lees('src/merk/MerkLogo.tsx');
  const pulsAnkerBron = lees('src/meldingen/puls/PulsVisueelAnker.tsx');
  const veegKaartBron = lees('src/meldingen/ecosysteem/MeldingVeegKaart.tsx');
  const githubGeb = interpreteerGebeurtenis(
    {
      id: 'w6-gh',
      kanaal: 'github',
      subdomein: 'github',
      bron: 'github:ci',
      titel: 'GitHub Actions · Chrome на Ubuntu',
      bericht: 'Збірка успішна',
    },
    'technisch',
  );
  const safariLoginGeb = interpreteerGebeurtenis(
    {
      id: 'w6-safari',
      kanaal: 'beveiliging',
      subdomein: 'id',
      bron: 'aanmelden:sessie',
      titel: 'Новий вхід із Safari',
      bericht: 'Підтверджено сеанс браузера Safari',
    },
    'prive',
  );
  const aliasPostGeb = interpreteerGebeurtenis(
    {
      id: 'w6-alias-post',
      kanaal: 'post',
      subdomein: 'mail',
      bron: 'mail:gmail',
      titel: 'Вхідний лист',
      bericht: 'Тест синоніма каналу',
    },
    'prive',
  );
  const aliasWolkGeb = interpreteerGebeurtenis(
    {
      id: 'w6-alias-wolk',
      kanaal: 'wolk',
      subdomein: 'cloud',
      bron: 'cloud:nextcloud',
      titel: 'Файл синхронізовано через Nextcloud',
      bericht: 'Готово',
    },
    'prive',
  );
  const githubBronHtml = renderToStaticMarkup(
    createElement(PulsBronTeken, { anker: herkenMerkEnAnker(githubGeb, 'uk'), maat: 34 }),
  );
  const passkeyBronHtml = renderToStaticMarkup(
    createElement(PulsBronTeken, {
      anker: { merkSleutel: 'passkey', icoon: 'vingerafdruk', toon: 'beveiliging', label: 'Passkey' },
      maat: 34,
    }),
  );
  const aliasWolkNorm = normaliseerGebeurtenis({ id: 'w6-norm', kanaal: 'post', bron: 'mail:gmail' }, 'prive');
  const cssRegels = css.split('\n').length;

  check(
    '5c Хвиля 6: круглі логотипи без квадратів (vorm=rond), вектор для passkey, іконки вкладок/пілюль, спокійне вікно налаштувань і плаский CSS (<2900 рядків)',
    merkLogoBron.includes("vorm?: MerkVormSoort") &&
      merkLogoBron.includes('OFFICIEEL_SLEUTELS.has(sleutel)') &&
      pulsAnkerBron.includes("vorm='rond'") &&
      pulsAnkerBron.includes("anker.merkSleutel === 'passkey' ? 'vingerafdruk'") &&
      herkenMerkEnAnker(safariLoginGeb, 'uk').merkSleutel === 'safari' &&
      aliasPostGeb.kanaal === 'mail' &&
      aliasWolkNorm.kanaal === 'mail' &&
      aliasWolkGeb.kanaal === 'cloud' &&
      herkenMerkEnAnker(aliasWolkGeb, 'uk').merkSleutel === 'nextcloud' &&
      !githubBronHtml.includes('puls-bron-teken') &&
      githubBronHtml.includes('puls-bron-merk') &&
      passkeyBronHtml.includes('puls-bron-teken') &&
      !passkeyBronHtml.includes('<img') &&
      !css.includes('> .puls-icoon-symbool { display: none') &&
      css.includes('> .puls-icoon-symbool { display: inline-flex') &&
      veegKaartBron.includes('kiesActieIcoon') &&
      portaalBron.includes('<Maximize2') &&
      instellingenVensterBron.includes('mel-instellingen-rij-modus') &&
      !instellingenVensterBron.includes('mel-instellingen-tabel-kop') &&
      cssRegels < 2900,
  );

  const mailRefDeclIdx = mailWerkruimteBron.indexOf('const mailOpenActieRef=useRef');
  const mailRefAssignIdx = mailWerkruimteBron.indexOf('mailOpenActieRef.current=');

  check(
    '5d TDZ-захист mailOpenActieRef у GoogleMailWerkruimte і коректна властивість info.familie у MeldingVeegKaart',
    mailRefDeclIdx > 0 &&
      mailRefAssignIdx > mailRefDeclIdx &&
      veegKaartBron.includes('is-formaat-${info.familie}') &&
      !veegKaartBron.includes('info.soort'),
  );

  return einde();
}

main()
  .then((code) => process.exit(code))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
