// DE SLEUTELKLUIS — gedeelde regels, teksten en het register van gevoelige tabellen (migratie 0092, backend/sleutelkluis.ts).
//
// Puur: geen Node, geen DOM. Server, browser en tests gebruiken dezelfde constanten, zodat de envelopvorm, de HKDF-tekst
// en de herstelcode op maar één plek staan.
//
// WIE KAN WAT LEZEN, EN WANNEER (het model in één tabel; de eenheidstest tests/eenheid/sleutelkluis-20261020.test.ts bewijst
// elke regel):
//   ┌──────────────────────────────────┬─────────────────────────────────────────────────────────────────────────────┐
//   │ wie                              │ leest 'dek1.…'-rijen …                                                      │
//   ├──────────────────────────────────┼─────────────────────────────────────────────────────────────────────────────┤
//   │ de mens, in een sessie           │ zodra hij zijn sleutel opende (passkey met PRF of herstelcode); tot uitloggen │
//   │ achtergrondtaken (cron)          │ alleen terwijl de sleutel voor die mens open staat (sessie of AI-verbinding) │
//   │ een AI-verbinding (MCP-token)    │ alleen met het eigen, nog geldige token; intrekken = dicht                   │
//   │ de serverbeheerder (DB + env)    │ NOOIT zonder een mens of een geldig agenttoken                               │
//   │ een technisch profiel            │ alleen de TECHNISCHE sleutel; de persoonlijke rijen gaan ermee niet open      │
//   │ een back-up van de database      │ niets: er staat geen omslag met een serversleutel in                         │
//   └──────────────────────────────────┴─────────────────────────────────────────────────────────────────────────────┘

/** Envelop onder de eigen gegevenssleutel (AES-256-GCM): 'dek1.<iv>.<ct>.<tag>'. 'v1.' is de oude envelop met de serversleutel. */
export const DEK_ENVELOP = 'dek1';
export const SERVER_ENVELOP = 'v1';
export const isDekEnvelop = (v: unknown): boolean => typeof v === 'string' && v.startsWith(`${DEK_ENVELOP}.`);
/** SEC-002 (geheimen-07): ook 'v2.' … 'v9.' (dezelfde serversleutel na rotatie, server/platform/beveiliging.ts) is de serverweg. */
export const isServerEnvelop = (v: unknown): boolean => typeof v === 'string' && /^v[1-9]\./.test(v);

/** HKDF-info (en PRF-salt-label) voor de KEK uit een passkey: browser en test rekenen exact hetzelfde. */
export const KEK_INFO = 'mijn-ruimte-sleutelkluis-kek-v1';
/**
 * KLUIS-AANMELDEN: vast PRF-zout voor de AANMELDING met een passkey. Bij het aanmelden weet de browser nog niet welke passkey
 * de mens kiest (geen allowCredentials), dus kan hij geen zout per passkey meegeven — wel dit ene. Het is geen geheim: de
 * PRF-uitkomst hangt af van de passkey zelf. Waarde = sha256('mijn-ruimte-sleutelkluis-aanmelden-prf-v1') in base64url.
 */
export const AANMELD_PRF_ZOUT = '0Hr7U5Nx5t7IEBLmorFEhMRYKDJ3FVpU4pW6RdhxnyA';
/** Omslag van de DEK (zelfde vorm voor passkey, herstelcode en grant): 'omslag1.<iv>.<ct>.<tag>'. */
export const OMSLAG = 'omslag1';
/** AAD van een omslag: aan mens, ruimte, soort en houder gebonden — een omslag van de ene ruimte gaat nooit open voor de andere. */
export const omslagAad = (userId: string, ruimte: string, soort: string, houder: string, deel = ''): string =>
  `sleutelkluis-omslag|${userId}|${ruimte}|${soort}|${houder}|${deel}`;

export type KluisStand = 'uit' | 'gesloten' | 'open';
export const SLEUTEL_GESLOTEN_CODE = 'SLEUTELKLUIS_GESLOTEN';
export const CLOUD_OPSLAG_KLUIS_TABEL = 'cloud_items_v1 / app.storage';

// ------------------------------------------------------------------------------------------------ herstelcode
/** 20 tekens uit een alfabet zonder O/0/I/1 (32 tekens → 100 bits). Getoond als 5 groepen van 4. */
export const HERSTELCODE_ALFABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const HERSTELCODE_LENGTE = 20;
export const normaliseerHerstelcode = (v: unknown): string => String(v ?? '').toUpperCase().replace(/[^A-Z2-9]/g, '');
export const herstelcodeGeldig = (v: unknown): boolean => { const n = normaliseerHerstelcode(v); return n.length === HERSTELCODE_LENGTE && [...n].every((c) => HERSTELCODE_ALFABET.includes(c)); };
export const opmaakHerstelcode = (c: string): string => (normaliseerHerstelcode(c).match(/.{1,4}/g) || [c]).join('-');

// ------------------------------------------------------------------------------------------------ register
/**
 * ELKE tabel met persoonlijke gegevens staat hier — óf onder de eigen sleutel ('dek'), óf eerlijk als 'nog-niet' MET reden.
 * De eenheidstest vergelijkt dit register met de tabellen die de code aanraakt: een nieuwe gevoelige tabel zonder regel
 * hier laat de test falen. Klassen: 'geheim' (tokens, wachtwoorden: een lek = toegang tot een dienst van de mens),
 * 'persoonlijk' (inhoud: post, bestanden, afspraken, contacten), 'voorkeur' (instellingen, weergave, vensters).
 */
export type RegisterKlasse = 'geheim' | 'persoonlijk' | 'voorkeur';
export type RegisterStand = 'dek' | 'nog-niet';
export type RegisterRegel = {
  tabel: string; veld: string; klasse: RegisterKlasse; stand: RegisterStand; module: string;
  /** Alleen bij 'nog-niet': waarom (in beide talen), zodat de pagina het eerlijk kan zeggen. */
  reden?: { uk: string; nl: string };
};
export const SLEUTELKLUIS_REGISTER: readonly RegisterRegel[] = Object.freeze([
  // --- onder de eigen sleutel sinds dit uitrolpakket (nieuwe rijen; oude rijen blijven v1 tot «перешифрувати») ---
  { tabel: 'google_oauth_grant_v1', veld: 'ciphertext (refresh-token Google)', klasse: 'geheim', stand: 'dek', module: 'backend/google-suite-inrichting.ts' },
  { tabel: 'app.mail_imap_koppeling', veld: 'geheim (app-wachtwoord IMAP/SMTP)', klasse: 'geheim', stand: 'dek', module: 'backend/mail-imap.ts' },
  { tabel: 'app.agenda_abonnement', veld: 'geheim (CalDAV-wachtwoord)', klasse: 'geheim', stand: 'dek', module: 'backend/agenda-caldav.ts' },
  { tabel: 'github_koppeling_v1', veld: 'token/secret-zegels', klasse: 'geheim', stand: 'dek', module: 'backend/github-koppeling-opslag.ts' },
  { tabel: 'app.venster_stand', veld: 'vensters_versleuteld', klasse: 'voorkeur', stand: 'dek', module: 'backend/vensters-onthouden.ts' },
  { tabel: 'app.ai_bevestiging', veld: 'parameters/resultaat (verzoeken van AI ter bevestiging, 0094)', klasse: 'persoonlijk', stand: 'dek', module: 'backend/ai-bevestiging.ts' },
  { tabel: 'app.afzender_beeld', veld: 'data_versleuteld (foto\'s van afzenders: Google-contacten, vCard, Gravatar)', klasse: 'persoonlijk', stand: 'dek', module: 'backend/merk-bron.ts' },
  { tabel: 'app.merk_gebruiker', veld: 'data_versleuteld (власні логотипи користувача / eigen logo\'s van de gebruiker, 0300)', klasse: 'voorkeur', stand: 'dek', module: 'backend/merk-gebruiker.ts' },
  { tabel: 'app.geheugen_stroom_knopen', veld: 'inhoud_versleuteld (вузли довготривалої пам’яті ШІ / knopen van de geheugenstroom, 0280)', klasse: 'persoonlijk', stand: 'dek', module: 'backend/geheugen-stroom.ts' },
  { tabel: 'app.mail_beeld_voorraad', veld: 'data_versleuteld (зовнішні зображення нових листів, завантажені при отриманні / externe beelden van nieuwe brieven, bij ontvangst opgehaald, 0296)', klasse: 'persoonlijk', stand: 'dek', module: 'backend/mail-beelden-voorraad.ts' },
  { tabel: 'app.geheugen_agent_bots', veld: 'sleutel_versleuteld (окремий токен Telegram-бота агента / afzonderlijk bot-token per AI-agent, 0281)', klasse: 'geheim', stand: 'dek', module: 'backend/geheugen-agent-bots.ts' },
  { tabel: 'app.klantrelatieboek', veld: 'inhoud (досьє клієнтів, угоди, контакти й завдання / klantdossiers, kansen, contacten en taken, 0310)', klasse: 'persoonlijk', stand: 'dek', module: 'backend/klantrelatiebeheer-opslag.ts' },
  { tabel: 'app.cloud_webdav_koppelingen', veld: 'geheim_envelop (пароль застосунку мережевого сховища / toepassingswachtwoord WebDAV, 0317)', klasse: 'geheim', stand: 'dek', module: 'backend/cloud-vnext-webdav.ts' },
  { tabel: 'app.integratie_adapter_koppeling', veld: 'geheim (пароль застосунку WebDAV, таємний ключ S3 або пароль вузла MQTT / app-wachtwoord WebDAV, S3-geheim of MQTT-wachtwoord, 0324)', klasse: 'geheim', stand: 'dek', module: 'backend/integraties-koppelingen.ts' },
  { tabel: 'app.eigen_domein_dns_koppeling', veld: 'geheim_envelop (ключі постачальників DNS власних доменів / sleutels van DNS-aanbieders voor eigen domeinen, 0345)', klasse: 'geheim', stand: 'dek', module: 'backend/eigen-domeinen-sleutelkluis.ts' },
  { tabel: 'app.eigen_domein_mail_profiel', veld: 'mail_api_geheim_envelop, dkim_prive_envelop (ключ поштового постачальника та закриті ключі DKIM власного домену / sleutel van e-mailaanbieder en private DKIM-sleutels, 0346)', klasse: 'geheim', stand: 'dek', module: 'backend/eigen-domeinen-sleutelkluis.ts' },
  { tabel: 'cloud_items_v1 / app.storage', veld: 'bestandsinhoud en versies (поблокове потокове шифрування MRCF1 під FDEK/DEK / MRCF1-blokversleuteling onder FDEK/DEK, 0349)', klasse: 'persoonlijk', stand: 'dek', module: 'backend/cloud-opslag-versleuteling.ts, backend/cloud-vnext-bestanden.ts, backend/cloud-platform.ts' },
  { tabel: 'app.cloud_bestanden_meta', veld: 'fdek_omslag, verzegeld_kern (обгортка ключа файла FDEK та чутливе ядро реквізитів / FDEK-omslag en verzegelde kernmetadata, 0349)', klasse: 'persoonlijk', stand: 'dek', module: 'backend/cloud-opslag-versleuteling.ts' },
  { tabel: 'app.cloud_versies', veld: 'fdek_omslag, verzegeld_concept (обгортки ключів версій та зашифровані чернетки автозбереження / versie-omslagen en versleutelde concepten, 0349)', klasse: 'persoonlijk', stand: 'dek', module: 'backend/cloud-opslag-versleuteling.ts' },
  { tabel: 'app.cloud_herkenning', veld: 'verzegeld_velden (витягнуті чутливі реквізити документа / herkende gevoelige documentvelden, 0349)', klasse: 'persoonlijk', stand: 'dek', module: 'backend/cloud-opslag-versleuteling.ts' },
  { tabel: 'app.cloud_zaken', veld: 'verzegeld_inhoud (приватний опис, нотатки та підсумки справи / versleutelde zaaksamenvatting en notities, 0349)', klasse: 'persoonlijk', stand: 'dek', module: 'backend/cloud-opslag-versleuteling.ts' },
  { tabel: 'app.cloud_opmerkingen', veld: 'verzegeld_tekst (приватні коментарі до файлів, версій та справ / versleutelde opmerkingen bij bestanden en zaken, 0349)', klasse: 'persoonlijk', stand: 'dek', module: 'backend/cloud-opslag-versleuteling.ts' },
  { tabel: 'app.cloud_sftp_koppelingen', veld: 'geheim_envelop (облікові дані SFTP/NAS та персональні ключі зовнішніх служб / SFTP/NAS-inloggegevens en persoonlijke dienstsleutels, 0349)', klasse: 'geheim', stand: 'dek', module: 'backend/cloud-opslag-versleuteling.ts' },
  // --- nog niet: met reden ---
  { tabel: 'mail_oauth_tokens_v2', veld: 'token (Microsoft 365)', klasse: 'geheim', stand: 'nog-niet', module: 'backend/index.ts (Microsoft-tak)',
    reden: { uk: 'Гілка Microsoft у backend/index.ts — спільний файл; переносимо в окремому випуску після зняття блокування.', nl: 'De Microsoft-tak zit in backend/index.ts (gedeeld bestand); volgt in een eigen uitrol.' } },
  { tabel: 'owner_vault_v1', veld: 'ciphertext (kluis van de eigenaar)', klasse: 'geheim', stand: 'nog-niet', module: 'backend/api-platform-kluis.ts',
    reden: { uk: 'Секрети платформи (OAuth-клієнти, ключі) потрібні серверу БЕЗ людини (OAuth-колбеки, крони). Це не персональні дані користувача, а конфігурація сервера.', nl: 'Platformgeheimen (OAuth-clients) heeft de server ZONDER mens nodig (callbacks, cron). Dat is serverconfiguratie, geen persoonlijke inhoud.' } },
  { tabel: 'identity_totp_v1', veld: 'secretEnc (TOTP)', klasse: 'geheim', stand: 'nog-niet', module: 'backend/toegangslaag.ts',
    reden: { uk: 'TOTP перевіряється ДО відкриття ключа (це сам спосіб підтвердження). Шифрувати його DEK = замкнене коло.', nl: 'TOTP wordt gecontroleerd VÓÓR de sleutel open is (het is zelf de bevestiging). Onder de DEK zetten = kip-en-ei.' } },
  { tabel: 'mail_items_v1', veld: 'subject/body/snippet/senders', klasse: 'persoonlijk', stand: 'nog-niet', module: 'backend/mail-*.ts',
    reden: { uk: 'Проєкція пошти читається десятками маршрутів і фільтрується в SQL (jsonb @>). Шифрування полів ламає пошук і фільтри; потрібен окремий індекс (пошук по зашифрованих даних) — окремий випуск.', nl: 'De postprojectie wordt door tientallen routes gelezen en in SQL gefilterd (jsonb @>). Velden versleutelen breekt zoeken en filters; vraagt een eigen zoekindex — eigen uitrol.' } },
  { tabel: 'app.mail_afzenders / app.mail_contacten_scan', veld: 'adressen, namen', klasse: 'persoonlijk', stand: 'nog-niet', module: 'backend/mail-afzenders.ts',
    reden: { uk: 'Контакти шукаються за адресою в SQL (унікальні індекси). Те саме обмеження, що й у пошти.', nl: 'Contacten worden in SQL op adres gezocht (unieke indexen). Zelfde beperking als post.' } },
  { tabel: 'google_suite_drive_projection_v1', veld: 'name/description/webViewLink', klasse: 'persoonlijk', stand: 'nog-niet', module: 'backend/google-suite-sync.ts',
    reden: { uk: 'Проєкція Drive фільтрується в SQL за назвою; зашифровані назви = сліпий список. Окремий випуск разом із поштою.', nl: 'De Drive-projectie wordt in SQL op naam gefilterd; versleutelde namen = blinde lijst. Eigen uitrol, samen met post.' } },
  { tabel: 'google_suite_calendar_events_v1 / app.agenda_externe_gebeurtenis', veld: 'summary/description/location', klasse: 'persoonlijk', stand: 'nog-niet', module: 'backend/google-suite-agenda-sync.ts, backend/agenda-*.ts',
    reden: { uk: 'Події запитуються за часовим вікном у SQL і показуються у блоках хабу; план — шифрувати лише текстові поля після індексу.', nl: 'Afspraken worden in SQL op tijdvenster bevraagd; plan: alleen tekstvelden versleutelen zodra er een index is.' } },
  { tabel: 'app.mcp_console_items', veld: 'taken en notities', klasse: 'persoonlijk', stand: 'nog-niet', module: 'backend/mcp-console.ts',
    reden: { uk: 'Дошка читається агентами через MCP; потрібен грант-шлях (готовий у цьому випуску) + перенесення читання. Наступний випуск.', nl: 'Het bord wordt door agents via MCP gelezen; de grant-weg bestaat nu, het lezen verhuist in de volgende uitrol.' } },
  { tabel: 'owner_ui_preferences_v1 / app.ui_weergave / mail_view_preferences_v1', veld: 'weergave-instellingen', klasse: 'voorkeur', stand: 'nog-niet', module: 'backend/weergave.ts, backend/mail-weergave-voorkeuren.ts',
    reden: { uk: 'Теми й розкладка потрібні ДО входу (перший кадр) — не містять особистого змісту; низький клас чутливості.', nl: 'Thema en indeling zijn nodig VÓÓR het aanmelden (eerste beeld) en bevatten geen persoonlijke inhoud; lage gevoeligheid.' } },
  { tabel: 'app.browser_diag_archive', veld: 'sealed (diagnose van de extensie)', klasse: 'persoonlijk', stand: 'nog-niet', module: 'backend/browser-diag-archief.ts',
    reden: { uk: 'Архів пишеться агентом розширення без сесії сайту; потрібен грант-шлях для токена агента. Наступний випуск.', nl: 'Het archief wordt door de extensie-agent zonder sitesessie geschreven; vraagt de grant-weg voor agenttokens. Volgende uitrol.' } },
  { tabel: 'app.huis_integraties', veld: 'token_envelop (Home Assistant-koppeling van de woning)', klasse: 'geheim', stand: 'nog-niet', module: 'backend/huis-vnext.ts',
    reden: { uk: 'Інтеграція оселі спільна для учасників дому (app.huis_leden) та автоматизацій без сесії однієї людини; потрібен окремий ключ оселі.', nl: 'Een woningintegratie wordt gedeeld door leden van de woning (app.huis_leden) en automatiseringen zonder één mensensessie; vraagt een eigen woningsleutel.' } },
  { tabel: 'app.vaardigheden_eigen', veld: 'instructies van agentvaardigheden (0279)', klasse: 'voorkeur', stand: 'nog-niet', module: 'backend/vaardigheden-opslag.ts',
    reden: { uk: 'Настанови й рецепти навичок не містять секретів (валідатор блокує секретні ключі доступу) і читаються під час виявлення ресурсів MCP.', nl: 'Instructies van vaardigheden bevatten nooit geheimen (de validator weigert sleutels en tokens) en worden bij MCP-brondetectie gelezen.' } },
  { tabel: 'app.uitrol_telegram_instellingen / app.uitrol_telegram_archief / app.uitrol_telegram_updates / app.uitrol_github_ontvangen / app.uitrol_github_webhook_leveringen', veld: 'chat_id, manifest en ontvangststatus (geheimen zelf in owner_vault_v1)', klasse: 'voorkeur', stand: 'nog-niet', module: 'backend/uitrol-telegram.ts, backend/uitrol-github-ontvangen.ts',
    reden: { uk: 'Фонові процеси (приймачі подій GitHub і Telegram та архівування випусків у Telegram) читають ці налаштування без браузерної сесії; секретні ключі доступу й ключ шифрування зберігаються зашифрованими в owner_vault_v1.', nl: 'Achtergrondtaken (GitHub/Telegram-webhook en Telegram-releasearchief) lezen deze instellingen zonder browsersessie; tokens en de archiefsleutel staan versleuteld in owner_vault_v1.' } },
  { tabel: 'app.geheugen_telegram_bezorging', veld: 'titel/samenvatting/bestands_verwijzingen (пошукова черга доставлення в Telegram, 0281)', klasse: 'persoonlijk', stand: 'nog-niet', module: 'backend/geheugen-agent-bots.ts',
    reden: { uk: 'Усі заголовки, підсумки та посилання проходять обов’язкову перевірку фільтром таємниць (bevatGevoeligGeheim) і зберігаються без секретів для пошуку за завданням та агентом.', nl: 'Alle titels, samenvattingen en verwijzingen doorlopen verplicht het geheimenfilter (bevatGevoeligGeheim) en blijven zonder geheimen doorzoekbaar op taak en agent.' } },
  { tabel: 'app.geheugen_taken', veld: 'titel/doel/geheugen_sleutels (наскрізні задачі між сесіями й 13 агентами, 0284)', klasse: 'persoonlijk', stand: 'nog-niet', module: 'backend/geheugen-taken.ts',
    reden: { uk: 'Наскрізні задачі індексуються за taak_sleutel і проходять обов’язковий фільтр таємниць (bevatGevoeligGeheim) на вході, щоб наступний агент міг підхопити задачу без розблокування DEK.', nl: 'Doorlopende taken zijn geïndexeerd op taak_sleutel en doorlopen verplicht het geheimenfilter (bevatGevoeligGeheim), zodat een volgende agent kan overnemen zonder DEK-ontgrendeling.' } },
  { tabel: 'app.geheugen_taak_stappen', veld: 'samenvatting/bestands_verwijzingen (ланцюжок кроків передачі задач, 0284)', klasse: 'persoonlijk', stand: 'nog-niet', module: 'backend/geheugen-taken.ts',
    reden: { uk: 'Кроки естафети очищаються фільтром таємниць і посилаються на шифровані вузли пам’яті за knoop_id без зберігання приватних ключів або вмісту листів.', nl: 'Overdrachtsstappen worden door het geheimenfilter gecontroleerd en verwijzen naar versleutelde geheugenknopen via knoop_id zonder geheimen of mailinhoud.' } },
  { tabel: 'app.melding_ecosysteem_profiel', veld: 'instellingen (venstergeometrie, veegregels en kanalen per ruimte)', klasse: 'voorkeur', stand: 'nog-niet', module: 'backend/meldingen-ecosysteem.ts',
    reden: { uk: 'Налаштування геометрії й режимів порталу потрібні одразу при завантаженні сторінки до розблокування ключа; не містять секретів або листів.', nl: 'Portaalgeometrie en -voorkeuren zijn direct bij paginalaad nodig vóór het ontgrendelen van de sleutel; bevatten geen geheimen of berichten.' } },
  { tabel: 'app.melding_ecosysteem_gebeurtenissen', veld: 'titel/bericht/uitleg/bijlagen (uniforme meldingsstroom)', klasse: 'persoonlijk', stand: 'nog-niet', module: 'backend/meldingen-ecosysteem.ts',
    reden: { uk: 'Події сповіщень пишуться також від ПК-агента й розширення через WebSocket без сеансу оглядача та фільтруються в SQL; окреме шифрування через грант-обгортки заплановане в наступному випуску.', nl: 'Meldingen worden ook door pc-agent en extensie via WebSocket zonder browsersessie opgeslagen en in SQL gefilterd; aparte versleuteling via grant-omslagen volgt in een volgende uitrol.' } },
  { tabel: 'app.ai_agent_instellingen', veld: 'weergave_naam, beschrijving, toegestane_diensten en systeem_instructie (0350)', klasse: 'voorkeur', stand: 'nog-niet', module: 'backend/agenten-systeem.ts',
    reden: { uk: 'Налаштування окремого агента не містять секретів (перевіряються фільтром заборони таємниць) і читаються сервером на кожному виклику MCP до або без сеансу оглядача.', nl: 'Instellingen per agent bevatten nooit geheimen (gecontroleerd door het geheimenfilter) en worden bij elke MCP-aanroep gelezen zonder browsersessie.' } },
  { tabel: 'app.ai_kennis_bronnen', veld: 'titel, samenvatting en inhoud van Mijn Ruimte-kennisbronnen (0350)', klasse: 'persoonlijk', stand: 'nog-niet', module: 'backend/agenten-systeem.ts',
    reden: { uk: 'Джерела знань проходять суворий фільтр заборони секретів на вході й індексуються для повнотекстового пошуку та читання дозволеними агентами через MCP без зберігання ключів або листів.', nl: 'Kennisbronnen doorlopen bij opslag verplicht het geheimenfilter en worden geïndexeerd voor zoeken en lezen door gemachtigde agenten via MCP zonder sleutels of berichten.' } },
  { tabel: 'app.ai_samenwerking_sessies / app.ai_samenwerking_stappen', veld: 'titel, doel, opdracht en resultaat van agentsamenwerking (0350)', klasse: 'persoonlijk', stand: 'nog-niet', module: 'backend/agenten-systeem.ts',
    reden: { uk: 'Кроки контрольованої взаємодії агентів очищаються фільтром заборони таємниць на вході, щоб учасники сесії могли перевіряти стан без розблокування ключа оглядача.', nl: 'Stappen van gecontroleerde agentsamenwerking doorlopen het geheimenfilter, zodat deelnemende agenten de voortgang zonder browserontgrendeling kunnen lezen.' } },
  { tabel: 'app.ai_automatisering_stromen / app.ai_automatisering_runs', veld: 'doel, stappen en uitvoeringsresultaten van gecontroleerde automatisering (0350)', klasse: 'voorkeur', stand: 'nog-niet', module: 'backend/agenten-systeem.ts',
    reden: { uk: 'Описи робочих послідовностей і підсумки виконання містять лише ідентифікатори можливостей та очищені параметри без секретів чи вмісту пошти.', nl: 'Beschrijvingen van automatiseringsstromen en uitvoeringsresultaten bevatten alleen mogelijkheids-id’s en geschoonde parameters zonder geheimen of postinhoud.' } },
]);
export const registerVan = (stand: RegisterStand) => SLEUTELKLUIS_REGISTER.filter((r) => r.stand === stand);

// ------------------------------------------------------------------------------------------------ teksten
export const KLUIS_TEKST = Object.freeze({
  stand: {
    uit: { uk: 'Вимкнено: дані захищені лише ключем сервера', nl: 'Uit: gegevens alleen met de serversleutel beschermd' },
    gesloten: { uk: 'Увімкнено, ключ закритий у цій сесії', nl: 'Aan, sleutel gesloten in deze sessie' },
    open: { uk: 'Увімкнено, ключ відкритий у цій сесії', nl: 'Aan, sleutel open in deze sessie' },
  },
  gesloten: {
    uk: 'Ключ закритий: синхронізація продовжиться після входу або розблокування.',
    nl: 'Sleutel gesloten: synchronisatie gaat verder na aanmelden of ontgrendelen.',
  },
  geenPrf: {
    uk: 'Цей passkey не підтримує PRF (старіший пристрій або браузер). Розблокувати можна кодом відновлення; додайте passkey на новішому пристрої, щоб не вводити код.',
    nl: 'Deze passkey ondersteunt geen PRF (ouder apparaat of browser). Ontgrendelen kan met de herstelcode; voeg een passkey toe op een nieuwer apparaat om de code niet te hoeven typen.',
  },
  // SEC-002 (geheimen-04): de nieuwe herstelcode wacht op bevestiging; tot dan werkt de vorige nog.
  codeWacht: {
    uk: 'Новий код відновлення ще не підтверджено. Доки ви не підтвердите, що зберегли його, попередній код теж відкриває ключ. Після підтвердження попередній код перестане діяти назавжди.',
    nl: 'De nieuwe herstelcode is nog niet bevestigd. Tot u bevestigt dat u hem bewaard hebt, opent ook de vorige code de sleutel. Na bevestiging werkt de vorige code nooit meer.',
  },
  codeWachtZonderCode: {
    uk: 'Якщо ви не встигли зберегти новий код — не підтверджуйте: натисніть «Новий код», щоб отримати інший (усі попередні коди тоді перестануть діяти).',
    nl: 'Hebt u de nieuwe code niet kunnen bewaren, bevestig dan niet: kies «Nieuwe code» voor een andere (alle eerdere codes werken dan niet meer).',
  },
  // SEC-002 (geheimen-04): kluis «aan» zonder één omslag — niets te openen; opruimen is zonder verlies.
  zonderOmslag: {
    uk: 'Шифрування позначене як увімкнене, але ключ не має жодного способу відкриття (збій під час увімкнення). Під цим ключем ще немає даних, тож нічого не втрачається: скиньте цей стан і ввімкніть шифрування заново. Доки цього не зроблено, нові підключення пошти, календаря й хмари в цьому просторі не зберігаються.',
    nl: 'Versleuteling staat als ingeschakeld, maar de sleutel heeft geen enkele manier om open te gaan (storing tijdens het inschakelen). Onder deze sleutel staan nog geen gegevens, dus er gaat niets verloren: zet deze toestand terug en schakel de versleuteling opnieuw in. Tot dan worden nieuwe koppelingen van post, agenda en cloud in deze ruimte niet bewaard.',
  },
  // IDENTITEIT-014 (herstel): наслідки втрати ключа і різниця між двома кодами — один текст для розділу «Відновлення».
  // Gevolgen van sleutelverlies en het verschil tussen de twee codes — één tekst voor het onderdeel «Herstel».
  verlies: {
    uk: 'Втрата коду відновлення сховища й усіх passkey, що відкривають ключ, означає втрату зашифрованих даних: ніхто не зможе їх відновити — ні ви, ні власник сайту. Вхід в обліковий запис при цьому можна повернути, а дані під цим ключем — ні.',
    nl: 'Wie de herstelcode van de kluis én alle passkeys die de sleutel openen kwijt is, verliest de versleutelde gegevens: niemand kan ze terughalen — u niet en de eigenaar van de site niet. De toegang tot het account komt wel terug, de gegevens onder deze sleutel niet.',
  },
  tweeCodes: {
    uk: 'Це два різні коди. Коди відновлення облікового запису (10 штук, вигляд XXXX-XXXX-XXXX) підтверджують дії й вимикають автентифікатор, але не відкривають зашифровані дані. Код відновлення сховища ключів (один, 5 груп по 4 символи) відкриває лише ключ даних і не підходить для входу.',
    nl: 'Dit zijn twee verschillende codes. De herstelcodes van het account (10 stuks, vorm XXXX-XXXX-XXXX) bevestigen handelingen en zetten de authenticator uit, maar openen geen versleutelde gegevens. De herstelcode van de sleutelkluis (één, 5 groepen van 4 tekens) opent alleen de gegevenssleutel en werkt niet om aan te melden.',
  },
});
export const KLUIS_FOUT: Readonly<Record<string, { uk: string; nl: string }>> = Object.freeze({
  SLEUTELKLUIS_GESLOTEN: { uk: 'Ключ даних закритий. Розблокуйте його passkey або кодом відновлення.', nl: 'De gegevenssleutel is gesloten. Ontgrendel hem met een passkey of de herstelcode.' },
  SLEUTELKLUIS_APPARAAT_ONBEKEND: { uk: 'Цей пристрій більше не запам’ятано. Розшифруйте passkey або кодом відновлення.', nl: 'Dit apparaat is niet meer onthouden. Ontsleutel met een passkey of de herstelcode.' },
  SLEUTELKLUIS_APPARAAT_VERLOPEN: { uk: 'Пам’ять цього пристрою закінчилася (30 днів без використання). Розшифруйте ще раз, і пристрій запам’ятається знову.', nl: 'Het geheugen van dit apparaat is verlopen (30 dagen ongebruikt). Ontsleutel opnieuw en het apparaat wordt weer onthouden.' },
  SLEUTELKLUIS_AANMELD_TOKEN: { uk: 'Час на розшифрування після входу минув. Розшифруйте в картці вгорі сторінки.', nl: 'De tijd om na het aanmelden te ontsleutelen is voorbij. Ontsleutel via de kaart bovenaan de pagina.' },
  SLEUTELKLUIS_UIT: { uk: 'Шифрування ще не ввімкнено.', nl: 'Versleuteling staat nog niet aan.' },
  SLEUTELKLUIS_AL_AAN: { uk: 'Шифрування вже ввімкнено для цього простору.', nl: 'Versleuteling staat al aan voor deze ruimte.' },
  SLEUTELKLUIS_HERSTELCODE_ONGELDIG: { uk: 'Код відновлення не підійшов.', nl: 'De herstelcode klopt niet.' },
  SLEUTELKLUIS_HERSTELCODE_GEBLOKKEERD: { uk: 'Забагато спроб. Зачекайте й спробуйте знову.', nl: 'Te veel pogingen. Wacht even en probeer opnieuw.' },
  SLEUTELKLUIS_WACHTWOORD_ONGELDIG: { uk: 'Пароль не підійшов.', nl: 'Het wachtwoord klopt niet.' },
  SLEUTELKLUIS_WACHTWOORD_GEBLOKKEERD: { uk: 'Забагато спроб введення пароля. Зачекайте кілька хвилин і спробуйте знову.', nl: 'Te veel wachtwoordpogingen. Wacht een paar minuten en probeer opnieuw.' },
  SLEUTELKLUIS_WACHTWOORD_GEEN_OMSLAG: { uk: 'Для цього простору розшифрування паролем ще не підключено.', nl: 'Voor deze ruimte is ontsleutelen met wachtwoord nog niet gekoppeld.' },
  SLEUTELKLUIS_WACHTWOORD_ONTBREEKT: { uk: 'В обліковому записі ще не встановлено власний пароль.', nl: 'Er is nog geen eigen wachtwoord ingesteld op dit account.' },
  SLEUTELKLUIS_DEK_ONGELDIG: { uk: 'Розгорнутий ключ не відповідає контрольному значенню.', nl: 'De aangeboden sleutel komt niet overeen met de controlewaarde.' },
  SLEUTELKLUIS_PASSKEY_GEEN_OMSLAG: { uk: 'Для цього passkey ще немає обгортки ключа.', nl: 'Voor deze passkey bestaat nog geen omslag van de sleutel.' },
  SLEUTELKLUIS_PEPPER_ONTBREEKT: { uk: 'На сервері немає перцю для обгорток ШІ-підключень (SLEUTELKLUIS_SLEUTEL_V1).', nl: 'De server mist de pepper voor omslagen van AI-verbindingen (SLEUTELKLUIS_SLEUTEL_V1).' },
  SLEUTELKLUIS_TE_VAAK: { uk: 'Цю дію виконано забагато разів за короткий час. Спробуйте пізніше.', nl: 'Deze actie is te vaak uitgevoerd in korte tijd. Probeer het later opnieuw.' },
  SLEUTELKLUIS_BEZET: { uk: 'Сервер зараз зайнятий обчисленням ключів. Спробуйте за хвилину.', nl: 'De server is nu bezet met het berekenen van sleutels. Probeer het over een minuut opnieuw.' },
  SLEUTELKLUIS_HEEFT_OMSLAGEN: { uk: 'Скинути можна лише ключ без жодного способу відкриття. У цього ключа вони є — розблокуйте його passkey або кодом відновлення.', nl: 'Terugzetten kan alleen voor een sleutel zonder enige manier om hem te openen. Deze sleutel heeft die wel — ontgrendel hem met een passkey of de herstelcode.' },
  // IDENTITEIT-015: повторне шифрування кроками з продовженням.
  HERVERSLEUTELEN_BEZIG: { uk: 'Повторне шифрування вже триває в іншій вкладці. Дочекайтеся завершення — перебіг оновиться тут.', nl: 'Het herversleutelen loopt al in een ander tabblad. Wacht tot het klaar is — de voortgang verschijnt hier.' },
  HERVERSLEUTELEN_NIETS_TE_HERVATTEN: { uk: 'Незавершеного повторного шифрування немає. Щоб почати знову, натисніть «Перешифрувати мої дані зараз».', nl: 'Er is geen onafgemaakt herversleutelen. Kies «Mijn gegevens nu herversleutelen» om opnieuw te beginnen.' },
  STEP_UP_REQUIRED: { uk: '', nl: '' },
  STEP_UP_STRONG_REQUIRED: { uk: '', nl: '' },
});
