> 🌐 **Мова:** **Українська** · [Nederlands](STAND-DOMEIN-001.nl.md) | [План](ПЛАН-ВЛАСНИХ-ДОМЕНІВ-DOMEIN-001.uk.md) · [Покажчик документації](../ПОКАЖЧИК-ДОКУМЕНТАЦІЇ.uk.md)

# Стан робіт `DOMEIN-001` — власні латинські й кириличні домени

Цей документ — єдина точка продовження. Хто має лише доступ до GitHub, читає його першим, далі план, і продовжує з розділу «Де зупинились».

- Гілка: `feature/domein-001-20261130-053646`
- Запит на злиття: [№ 215](https://github.com/Tarasevych/hub/pull/215) (чернетка, не зливати без слова власника)
- Основа: встановлений випуск `20261129-191312` на фіксації змін `be1a04125032`
- Прапорець: `eigen-domeinen-v1`, початково вимкнений (`aan = false`). Усе нове працює лише за ввімкненого прапорця.

## 1. Що перевірено на GitHub (30.11.2026, 11:00 за брюссельським часом)

| Фіксація змін | Хто | Що | Стан |
|---|---|---|---|
| `fca28fb4` | antigravity | Етап 0: парний план `.uk.md` / `.nl.md`, покажчики, досьє `orchestratie/` | є на GitHub |
| `1869e741` | antigravity | Супутнє виправлення `tests/eenheid/beveiliging-schakelaars.test.ts` | є на GitHub |
| `490129d9` | antigravity | Віха 1: міграції `0343`–`0346`, `rechten.sql`, прапорець, `backend/eigen-domeinen-sleutelkluis.ts` | є на GitHub |
| `40ab9160` | antigravity | Зміцнення Віхи 1: складені зовнішні ключі `(id, user_id, ruimte)`, обмеження `CHECK` | є на GitHub |

## 2. Чого на GitHub немає

- **Матриця наскрізних випробувань `TEST_INFRA.md` (за звітами 218 сценаріїв, понад 350 КБ) на GitHub відсутня.** У гілці, у запиті на злиття № 215 і в жодному файлі сховища її немає. Найімовірніше, вона лишилася на машині попереднього помічника, доступ до якої втрачено. Її вміст тут **не відтворюється і не вигадується**. Наскрізні випробування Віхи 7 доведеться укласти заново за розділом 8.2 плану.
- Звіти незалежних перевіряльників (`GATE_STATUS.md`, `progress.md`) теж на GitHub відсутні.
- Прогони міграцій на PostgreSQL 18.7, про які йдеться у звітах, у сховищі не задокументовано журналами. Частково їх повторив Grok Bot на PostgreSQL 17.12, див. розділ 4.5. На PostgreSQL 18 повторного прогону ще не було.

## 3. Хто що робив

- **antigravity** (Google Antigravity): етап 0 і Віха 1, фіксації змін вище. Робота обірвалася через вичерпаний ліміт.
- **Grok Bot** (з 30.11.2026): перевірка стану, цей документ, Віха 2 невеликими частинами. Кожна частина одразу надсилається на GitHub.

## 4. Віха 2 — перебіг

| Частина | Файли | Стан |
|---|---|---|
| 2.1 Ядро IDNA 2008 | `shared/domein-idna.ts`, `tests/eenheid/domein-001-idna.test.ts` | готово, 81/81 перевірок пройдено |
| 2.2 Модель режимів А/Б/В | `shared/eigen-domeinen-model.ts`, `tests/eenheid/domein-001-model.test.ts` | готово, 38/38 перевірок пройдено |
| 2.3 Вхідний поріг | `server/platform/eigen-domein-poort.ts`, `server/start.ts`, `tests/eenheid/domein-001-poort.test.ts` | готово за прапорцем, 38/38 перевірок пройдено |
| 2.4 Маршрутизація в клієнті | `public/canonical-service.js`, `index.html`, `public/__domein-kaart.js`, `server/platform/onbekend-pad.ts`, `tests/eenheid/domein-001-canoniek.test.ts` | готово, 33/33 перевірок пройдено |
| 2.5 Карта доменів із `LISTEN/NOTIFY` | `server/platform/eigen-domein-lader.ts`, `server/start.ts`, `tests/eenheid/domein-001-lader.test.ts` | готово за прапорцем, 18/18 перевірок пройдено (зокрема на справжній базі) |
| 2.6 Розгортання | `backend/eigen-domein-controle.ts`, `cron.json`, `deploy/mijn-ruimte-domein-controle.timer`, `tests/eenheid/domein-001-controle.test.ts` — готово, 21/21; `deploy/installeer-app.sh` (Caddy) — **ще не почато** | частково |

### 4.1. Частина 2.1 — що зроблено й перевірено

- Модуль `shared/domein-idna.ts`: нормалізація NFC, малі літери, ідеографічні крапки, власний перетворювач Punycode в обидва боки (RFC 3492), відмова `DOMEIN_GEMENGD_SCHRIFT` з позиціями підозрілих знаків, заборона `tarasevych.com`, поштова адреса EAI з ознакою SMTPUTF8.
- Перевірено: `node scripts/eenheidstests.mjs domein-001-idna.test.ts` — 81/81. Еталоном слугує вбудований у Node `url.domainToASCII`.
- Перевірено: `node scripts/klant-servergrens-controle.mjs` — гаразд; окрема перевірка типів модуля в суворому режимі — без помилок.
- Межа: повні таблиці UTS #46 не вбудовано. Дозволено лише літери, знаки, цифри й дефіс, тож модуль суворіший за UTS #46.
- Неточність плану: у розділі 8.2 плану було написано, що «пошта» дає `xn--80a1acny`. Правильне значення `xn--80a1acn3a`, тест перевіряє саме його. План виправлено на початку Віхи 3.
- Модуль ще ніде не підключено. `shared/app-domein.ts` і `backend/mail-afzender-bronnen.ts` поки не змінено.

### 4.2. Частина 2.2 — що зроблено й перевірено

- Модуль `shared/eigen-domeinen-model.ts`: готові мовні набори `uk` і `nl` (піддомени служб і слова вкладок), складання карти `bouwDomeinKaart` з рядків `app.eigen_domeinen` і `app.eigen_domein_routes`, розпізнавання адреси `herkenAdres` для режимів А, Б і В, зворотна адреса `adresVoor`, безпечне тіло `/__domein-kaart.js` (`domeinKaartScript`).
- Домовленість: `tab_aliassen` у базі має вигляд `{ id вкладки: власне слово }`, наприклад `{ "inbox": "головні" }`. У міграції це не записано, тож домовленість діє з цього модуля.
- Нідерландські сегменти `TAB_SLUG` лишаються дійсними синонімами. Тест бере їх просто з `public/canonical-service.js`, без копії.
- Перевірено: `node scripts/eenheidstests.mjs domein-001-model.test.ts` — 38/38; окрема сувора перевірка типів модуля — без помилок.
- Слова наборів (`розробка`, `клієнти`, `дім` тощо) — пропозиція. Остаточні слова має затвердити власник.
- Модуль ще ніде не підключено.

### 4.3. Частина 2.3 — що зроблено й перевірено

- Модуль `server/platform/eigen-domein-poort.ts`: сховище активних доменів у пам'яті (`EigenDomeinRegister`), обмеження нових хостів (`UitgifteLimiet`: 10 на годину на користувача, 60 на сервер), рішення `tlsToestaanBeslissing`, текст політики `mtaStsBeleid` (RFC 8461, без перенаправлень), відповіді `eigenDomeinAntwoord` і `standaardKaartAntwoord`.
- `tls-toestaan` пропускає лише сокет 127.0.0.1, ::1 або ::ffff:127.0.0.1 (порожня адреса не рахується), без заголовків тунелю `cf-connecting-ip`, `cf-ray`, `x-forwarded-for`, `cf-ipcountry`, `cdn-loop`, з `Host` 127.0.0.1:8080 або localhost:8080, і лише для хоста активного домену з підтвердженим TXT.
- `server/start.ts`: три невеликі вставки. Шлях `tls-toestaan` перехоплюється лише за ввімкненого прапорця. Власний домен отримує лише `mta-sts.txt` і `/__domein-kaart.js`, решта, як і раніше, отримує 421. На `*.tarasevych.com` шлях `/__domein-kaart.js` віддає порожній коментар `/* standaard */`.
- Прапорець у `server/start.ts` поки завжди вимкнений (`eigenDomeinenVlagAan = false`). Сховище порожнє, доки частина 2.5 не почне читати базу. Тож на робочому сервері поведінка не змінюється, окрім нового шляху `/__domein-kaart.js` з порожнім коментарем.
- Перевірено: `domein-001-poort.test.ts` — 38/38; `npm run typecheck:server` — без помилок; `node scripts/build-server.mjs` — складання пройшло; сторожі `kaart-controle`, `stap-op-register-controle`, `meldingen-register-controle`, `plaatsing-controle`, `hulp-vraagtekens-controle`, `l002-audit`, `klant-servergrens-controle` — без помилок.
- Наявні модульні випробування, які читають `server/start.ts` і не потребують бази, пройшли так само, як на попередній фіксації змін. Ті, що потребують бази (`DATABASE_URL`), тут не запускались.
- Ще не перевірено: справжній запит Caddy до `tls-toestaan` і реальний сертифікат. Це можна перевірити лише на сервері з Caddy.

### 4.4. Частина 2.5 — що зроблено й перевірено

- Модуль `server/platform/eigen-domein-lader.ts`: щохвилини читає загальний стан прапорця `eigen-domeinen-v1`. За ввімкненого прапорця під системною роллю читає лише активні домени з підтвердженим TXT, їхні маршрути й налаштування MTA-STS, без конвертів `dek1.` і без маркерів. Окреме з'єднання слухає канал `eigen_domeinen_gewijzigd` (спускові обробники з міграцій 0344 і 0346 уже є) і перечитує сховище не частіше ніж раз на 250 мс. Обрив з'єднання дає нову спробу через 5 с.
- Прапорець вимкнено, або сталася помилка читання: сховище порожнє, поріг вимкнено. Застарілої карти не буває.
- У `server/start.ts` додано запуск `startEigenDomeinLader` поруч із `startMailUtf8TerugvalVlag`.
- Перевірено: `domein-001-lader.test.ts` — 18/18. З них 10 перевірок на підставних джерелах, а 8 на справжній базі: прапорець, вибір лише активних доменів, MTA-STS, режим Б, `LISTEN`, оновлення після нової адреси й після призупинення домену без ручного виклику. `npm run typecheck:server` — без помилок.

### 4.5. Перевірка Віхи 1 на справжній базі (Grok Bot, PostgreSQL 17.12)

- Тимчасова база на машині Grok Bot, суперкористувач, без окремих ролей. `node dist-server/migrate.mjs` прогнав усі міграції `0001`–`0346` без помилок, другий запуск показав «niets te doen». Повторне виконання файлів `0343`–`0346` і `rechten.sql` поверх готової схеми пройшло без помилок, тобто вони повторостійкі.
- Прапорець `eigen-domeinen-v1` після міграцій вимкнений (`aan = false`).
- `sleutelkluis-20261020.test.ts` — 63/63, `account-wissen-20261026.test.ts` — 30/30.
- `beveiliging-schakelaars.test.ts` — 77/78. Єдина невдача: у тимчасовій базі немає ролі `mijnruimte_app`. Це вада середовища перевірки, а не коду.
- Не перевірено: ізоляція рядків під роллю `mijnruimte_app` (суперкористувач її обходить) і PostgreSQL 18.

### 4.6. Частина 2.4 — що зроблено й перевірено

- `index.html`: перед `canonical-service.js` додано `<script src="./__domein-kaart.js"></script>`. Файл `public/__domein-kaart.js` містить лише `/* standaard */`, тож і в складанні, і на `*.tarasevych.com` карта порожня.
- `public/canonical-service.js`: якщо є `window.__TSV_DOMEIN_KAART__` і хост є в карті, `resolve()` визначає службу й вкладку за картою (`resolveEigen`, ті самі правила, що в `herkenAdres`), повертає `eigenDomein: true`, `production: false`, і перенаправлень не буває. Без карти код іде старим шляхом.
- `server/platform/onbekend-pad.ts`: нова функція `onbekendEigenDomeinPad` дає справжню відповідь 404 для невідомих адрес власного домену за тими самими правилами. Поки власні домени до Віхи 3 отримують 421, її ще ніде не викликано.
- Перевірено: `domein-001-canoniek.test.ts` — 33/33. Тест звіряє рішення оглядача, `herkenAdres` і серверну 404 для режимів А і Б та набору `nl`. Також він перевіряє, що без карти системний домен поводиться як раніше.
- Перевірено: 111 наявних модульних випробувань, які читають `canonical-service.js`, `index.html` або `onbekend-pad.ts`, прогнано без бази тут і на попередній фіксації змін. Нових невдач немає. Відмінності лише у випадкових тимчасових шляхах і в більшій кількості перевірок там, де вже є тека `dist`. Невдача `ui-audit-g` (пункт 8c) була й раніше.
- Перевірено: усі кроки `npm run build` по черзі (сторожі, `vite build`, `huis-maquette`, `tech-bundels-controle`, `bouw-extensie`, `build:server`) — без помилок.
- Ціна для робочого сайту після встановлення: один маленький додатковий запит `/__domein-kaart.js` у шапці сторінки, з кешем на годину.

### 4.7. Частина 2.6 — що зроблено, що ні

- Зроблено: `backend/eigen-domein-controle.ts`, фонова перевірка запису `_mijnruimte-bevestiging.<домен>`. Домен у стані `wacht_op_txt` з правильним маркером переходить у `actief`, отримує `txt_bevestigd_op = now()` і `tls_status = 'gereed_voor_uitgifte'`. Сповіщення з бази одразу оновлює поріг. Якщо в активного домену маркер зник, домен не вимикається, записується лише `tls_laatste_fout = 'TXT_ONTBREEKT'`. Збій DNS нічого не змінює. Маркери не потрапляють ні в журнали, ні у відповіді.
- Зроблено: завдання `eigen-domein-controle` у `cron.json` щодесять хвилин і `deploy/mijn-ruimte-domein-controle.timer`. Таймер запускає наявний шаблон `mijn-ruimte-cron@.service`, де вже є `RestrictSUIDSGID=no` (B-009). Окремого `mijn-ruimte-domein-controle.service`, як було в плані, не створено, бо шаблон робить те саме.
- Таймер копіюється звичайним встановленням, але **не вмикається**, бо його немає в `TIMERS`. Увімкнути його можна лише за згодою власника: `systemctl enable --now mijn-ruimte-domein-controle.timer`. Без прапорця завдання нічого не робить.
- Перевірено: `domein-001-controle.test.ts` — 21/21, з них 2 перевірки на справжній базі; DNS у тесті підставний. `node dist-server/cron.mjs eigen-domein-controle` на тимчасовій базі відповів `VLAG_UIT`. `diagnostiek-account.test.ts` — 44/44, `site-001-backups.test.ts` — 6/6.
- **Не зроблено:** підкоманда `eigen-domeinen-inrichten` у `deploy/installeer-app.sh` для Caddy (`on_demand_tls { ask … }`, маршрути `:80`/`:443`, заголовок `X-MijnRuimte-Direct-Ip`). Тут немає Caddy, тож перевірити це неможливо. Крім того, це зміна робочого встановлювача, тому її краще робити окремим кроком з перевіркою на тестовій машині з Caddy 2.11.

## 4А. Віха 3 — перебіг

| Частина | Файли | Стан |
|---|---|---|
| 3.1 Чисте ядро входу: PKCE, підписаний реп'яшок `__Host-tsv_domein_pkce`, одноразовий квиток, реп'яшок `__Secure-tsv_eigen_sessie` | `backend/eigen-domein-aanmelden.ts`, `tests/eenheid/domein-001-aanmelden.test.ts` | готово, 43/43 |
| 3.2 Квиток на `id.tarasevych.com`, обмін на власному домені, сеанс зі спільним `grantId`, шлях 404/421 у `server/start.ts` | `backend/eigen-domein-aanmelden.ts`, `backend/index.ts`, `backend/agent-namens.ts`, `shared/beheer-journaal.ts`, `server/platform/eigen-domein-poort.ts`, `server/start.ts`, `tests/eenheid/domein-001-aanmelden-wissel.test.ts` | готово за прапорцем, 48/48 |
| 3.3 Прямий ключ доступу для `rp.id` власного домену з конвертом `omslag1.` у `Sleutelkluis` | `backend/eigen-domein-sleutel.ts`, `server/start.ts`, `tests/eenheid/domein-001-sleutel.test.ts` | серверна частина готова за прапорцем, 32/32; клієнтська частина — 3.6; конверт для нового прямого ключа — відкрите рішення (4А.6) |
| 3.4 Підтвердження входу на `id.tarasevych.com/toegang?domein_overdracht=…` | `src/domeinen/eigen-domein-overdracht.ts`, `src/domeinen/EigenDomeinOverdracht.tsx`, `src/App.tsx`, `tests/eenheid/domein-001-overdracht.test.ts` | готово, 24/24; у справжньому браузері не перевірено |
| 3.5 Застосунок на власному домені замість 421: міст `/api/*`, сеанс власного домену в `ownerRequireAnchor`, «Вийти» | `backend/eigen-domein-brug.ts`, `backend/index.ts`, `server/start.ts`, `backend/eigen-domein-aanmelden.ts`, `tests/eenheid/domein-001-brug.test.ts` | серверна частина готова за прапорцем, 48/48 |
| 3.6 Клієнт: кнопка «Увійти» на власному домені, вхід і додавання прямого ключа доступу 3.3, фільтр `rp_id` на сторінках `tarasevych.com` | `src/domeinen/eigen-domein-client.ts`, `src/domeinen/EigenDomeinAanmelden.tsx`, `src/App.tsx`, `backend/toegangssleutels.ts`, `backend/toegang-routes.ts`, `backend/extensie-ontgrendeling.ts`, `backend/sleutelkluis-routes.ts`, `backend/aanmelden-methoden.ts`, `backend/telegram-aanmelden/*.ts`, `tests/eenheid/domein-001-eigen-client.test.ts` | готово за прапорцем, 23/23; у справжньому браузері не перевірено |

- Виправлено план: у розділах 3 і 8.2 обох файлів плану мітку «пошта» тепер записано правильно — `xn--80a1acn3a`.

### 4А.1. Частина 3.1 — що зроблено й перевірено

- `backend/eigen-domein-aanmelden.ts`, лише чисті функції без бази. PKCE за RFC 7636 (S256), `code_verifier` 32 байти, `state` 16 байтів.
- Реп'яшок `__Host-tsv_domein_pkce` (10 хв, `HttpOnly; Secure; SameSite=Lax; Path=/`, без `Domain`) містить пакунок `v1.<вміст>.<підпис>` з HMAC-SHA-256. Ключ підпису береться з `EIGEN_DOMEIN_PKCE_SLEUTEL_V1` або виводиться з наявного `TOTP_ENCRYPTION_KEY_V1`; без ключа вхід на власному домені недоступний. Ключів у сховищі коду немає.
- Реп'яшок `__Secure-tsv_eigen_sessie`: у режимі А з `Domain=<основа в Punycode>`, у режимах Б і В без `Domain`. `Domain=tarasevych.com` неможливий.
- Шлях повернення після входу — лише відносний шлях на тому самому хості (не `//`, не `/api/`).
- Перевірка погашеного квитка: хост, `state`, `SHA256(code_verifier) = code_challenge`, хеш `User-Agent`; усі порівняння в сталому часі.
- Перевірено: `domein-001-aanmelden.test.ts` — 43/43, зокрема еталонне значення з RFC 7636, додаток B. Сторожі складання, `tsc -p tsconfig.server.json` і `orch controleer` — гаразд.

### 4А.2. Частина 3.2 — що зроблено й перевірено

- `POST /api/owner/domeinen/aanmelden/kaartje` (лише сеанс служби `identity`, тобто `id.tarasevych.com`, лише схвалений обліковий запис, лише за ввімкненого прапорця): квиток видається тільки власникові активного домену з підтвердженим TXT і тільки для хоста з карти цього домену. У базі зберігається лише SHA-256 квитка, строк дії 60 с, не більше 10 квитків за хвилину на людину. Відповідь: адреса `https://<власний-домен>/api/owner/domeinen/aanmelden/wissel?kaartje=…&state=…`.
- Агент ШІ не може просити квиток: шлях `/api/owner/domeinen/aanmelden/` додано до `AGENT_VERBODEN` у `backend/agent-namens.ts`.
- На власному домені (`server/start.ts`, лише за ввімкненого прапорця і лише для хоста з карти): `GET …/start` — PKCE і перенаправлення 303 на `id.tarasevych.com/toegang`; `GET …/wissel` — атомарне погашення квитка (`UPDATE … WHERE gebruikt_op IS NULL AND verloopt_op > now() RETURNING`), перевірка PKCE, `state`, хоста, `User-Agent`, власника домену, стану облікового запису й «Вийти всюди»; `GET …/status`; `POST …/uit` лише з `Origin` того самого хоста. Обмеження частоти запитів — той самий механізм, що й для `/api/` системного домену.
- Сеанс записується в `owner_service_sessions_v1` з `scope = 'eigen_domein'` і тим самим `grantId`. Через це `grantsIntrekkenMetSessie` («Вийти» з забуттям оглядача) і підвищення `revocationEpoch` («Вийти всюди») закривають і сеанс на власному домені. Сеанс власного домену не діє на `*.tarasevych.com`, бо `ownerRequireAnchor` приймає лише `scope = 'ecosystem'`.
- Шлях 404/421: на власному домені решта `/api/` дає 404 JSON `EIGEN_DOMEIN_PAD_ONBEKEND`; невідомий шлях застосунку дає 404 через `onbekendEigenDomeinPad`; відомі шляхи застосунку поки дають 421; прапорець вимкнено — усе як раніше (421).
- Коди журналу `owner.domein.aanmelden.kaartje`, `.gewisseld`, `.geweigerd`, `.afgemeld` з назвами uk/nl, категорія «Способи входу та доступ» (`shared/beheer-journaal.ts`).
- Перевірено: `domein-001-aanmelden-wissel.test.ts` — 48/48 на тимчасовій базі PostgreSQL 17.12 (36/36 без бази). Серед перевірок: підкинутий квиток в іншому оглядачі (захист від примусового входу), повторне й одночасне погашення (рівно одне вдале), квиток старший за 60 с, чужий власник, «Вийти всюди», вихід через спільний `grantId` на справжній базі, справжній HTTP-сервер для 303/404/421.
- Перевірено: 57 наявних випробувань, які читають змінені файли. Ті, що не проходять, так само не проходять і на `019c3db1` (до Віхи 3); поява нових вад не виявлена. Сторожі складання, `tsc`, `npm run build:server` і `orch controleer` — гаразд.
- Не зроблено в цій частині: застосунок на власному домені ще не віддається (відомі шляхи — 421), тож після входу сторінка повернення поки показує 421. Сторінка підтвердження на `id.tarasevych.com/toegang?domein_overdracht=…` — частина 3.4.

### 4А.3. Частина 3.3 — що зроблено й перевірено

- `backend/eigen-domein-sleutel.ts`, лише на власному домені, лише `POST` з `Origin` того самого хоста:
  - `…/sleutel/opties` і `…/sleutel/registreren` — лише з дійсним сеансом власного домену. `rp.id` — основа домену в Punycode, `origin` — `https://<цей хост>`. Ключ записується в `app.passkeys` з `rp_id = <основа>`, щонайбільше 10 ключів на домен. Оглядач може одразу передати конверт `omslag1.` (DEK простору `prive` під PRF цього ключа з `AANMELD_PRF_ZOUT`); сервер зберігає його через наявну `passkeyAanmeldOmslagOpslaan` (`soort = 'passkey-aanmelden'`, `houder = passkey.id`). Хибний конверт не скасовує реєстрацію ключа, лише повертає `omslagFout`.
  - `…/sleutel/aanmelden/opties` і `…/sleutel/aanmelden` — вхід без жодного звернення до `id.tarasevych.com`: лише ключі власника цього домену з `rp_id = <основа>`, перевірка `userHandle`, лічильника підписів і стану облікового запису. Після входу — новий сеанс `__Secure-tsv_eigen_sessie` і, як на `tarasevych.com`, конверт з одноразовим маркером (`naPasskeyAanmelding`).
  - `…/sleutel/ontgrendelen` — оглядач відкрив конверт і надсилає DEK (`aanmeldTokenGebruiken`), лише з дійсним сеансом власного домену.
- Виклики одноразові, у наявній таблиці `app.aanmeld_uitdagingen` (`soort = 'passkey'`), прив'язані до сеансу (реєстрація) або до домену й хоста (вхід). Нових міграцій немає.
- Вихід із сеансу власного домену також прибирає його як власника відкритого ключа сховища (`sleutelSluitenVoorHouder`).
- Коди журналу `owner.domein.passkey.toegevoegd`, `.geweigerd`, `.aanmelden` з назвами uk/nl.
- Перевірено: `domein-001-sleutel.test.ts` — 32/32 зі справжніми підписами WebAuthn (ES256 і Ed25519 з `tests/eenheid/hulp/nep-toegangssleutel.ts`), зокрема відмова для `rpId tarasevych.com`, чужої `origin`, чужого сеансу, повторного виклику, лічильника назад, чужого `userHandle`; на тимчасовій базі — одночасне погашення виклику, `rp_id`, межа 10 ключів. `domein-001-aanmelden-wissel.test.ts` тепер 50/50 (читання тіла `POST` у `server/start.ts`).
- Не зроблено: клієнтська частина (кнопка «Додати прямий ключ доступу для цього домену», `navigator.credentials.create/get`, запечатування DEK у `src/platform/sleutelkluis-client.ts`) — бо застосунок ще не віддається на власному домені. Конверт створюється лише для простору `prive`. Наявні сторінки `tarasevych.com` («Способи входу», відкриття сховища) показують ключі власного домену в загальному списку й рахують їх у загальну межу 10 ключів; фільтр за `rp_id` там ще не додано.

### 4А.4. Частина 3.4 — що зроблено й перевірено

- `src/domeinen/eigen-domein-overdracht.ts` (чисте ядро): читає `domein_overdracht`, `state`, `challenge` з адреси лише на `id.tarasevych.com`; домен проходить ту саму перевірку `canoniekDomein`, що й на сервері (системні домени, IP-адреси й змішане письмо відхиляються). Параметри зберігаються в `sessionStorage` цієї вкладки на 10 хв, щоб не загубитися, якщо людині спершу треба увійти на `id.tarasevych.com`.
- `src/domeinen/EigenDomeinOverdracht.tsx`: модальне вікно «Вхід на власному домені» з назвою домену в Unicode (і Punycode поруч, якщо вони різні), застереженням «Підтверджуйте лише тоді, коли самі щойно натиснули «Увійти» на цьому домені» і кнопками «Увійти» / «Скасувати». Лише після «Увійти» надсилається `POST /api/owner/domeinen/aanmelden/kaartje`; перехід дозволено лише на `https://<той самий хост>/api/owner/domeinen/aanmelden/wissel` без порту. Помилки 401/410, 403, 404 (прапорець вимкнено), 429 мають зрозумілі тексти uk/nl.
- `src/App.tsx`: вікно додано поруч із `CodewoordPoort` і `TweedeFactorPoort`; без параметра `domein_overdracht` воно нічого не показує.
- Перевірено: `domein-001-overdracht.test.ts` — 24/24 (адреса з `idOverdrachtUrl` і `wisselUrl` сервера туди й назад, відмови для підміни хоста, `http:`, іншого шляху, порту, `javascript:`, підробленого сховища). Повне `npm run build` (усі сторожі, `vite build`, `tech-bundels-controle`, серверний пакунок) — гаразд. 20 наявних випробувань, що читають `src/App.tsx`: ті, що не проходять, так само не проходять на `019c3db1`.
- Не перевірено: справжній браузер (відкриття вікна після входу на `id.tarasevych.com`, перехід на власний домен).

### 4А.5. Частина 3.5 — застосунок на власному домені (серверна частина)

- `server/start.ts`: на хості з карти (лише за ввімкненого прапорця) відомі шляхи віддають той самий застосунок (`index.html` зі збирання) з тією самою політикою безпеки вмісту `APP_CSP` (усе лише `'self'`, `frame-ancestors 'none'`); невідомі — 404, як і раніше. Прапорець вимкнено або хоста немає в карті — 421.
- `backend/eigen-domein-brug.ts` — міст для решти `/api/*` власного домену до наявного маршрутизатора:
  - запит, що змінює стан, — лише з `Origin` цього самого хоста; інакше 403;
  - без дійсного `__Secure-tsv_eigen_sessie` — 401 `OWNER_SESSION_INVALID`, до маршрутизатора запит не доходить;
  - шляхи входу й передавання сеансу системного домену, сполучників ШІ, керування сервером, секретів, термінала, підміни користувача, внутрішні й вебхуки — 404;
  - дозволені служби — з карти (режими А і В — ціль хоста; режим Б на основі — `hub` і служби шляхів), але ніколи `identity`, `admin`, `mcp`, `api`: керування входом, ключами, правами й сполучниками лишається на `*.tarasevych.com`;
  - «Вийти» застосунку (`/api/owner/session/logout*`) закриває сеанс власного домену й стирає реп'яшок; «Оновити сеанс» лише підтверджує, що він дійсний.
- Маршрутизатор отримує два внутрішні заголовки (`x-tsv-eigen-sessie`, `x-tsv-eigen-diensten`). `server/start.ts` стирає їх у кожному вхідному запиті, тож ззовні їх не підробити.
- `backend/index.ts`:
  - `ownerService` на власному домені приймає лише службу зі списку мосту;
  - `ownerRequireAnchor` у режимі мосту читає `__Secure-tsv_eigen_sessie` і вимагає `scope = 'eigen_domein'` та той самий ідентифікатор сеансу;
  - `ownerFindSession` розрізняє сеанси за полем `eigenDomeinId`: сеанс власного домену ніколи не діє як сеанс `*.tarasevych.com`, навіть якщо його значення покласти в реп'яшок системного домену;
  - виправлено знайдену під час перевірки ваду: `POST /api/owner/session/bootstrap` переписував `scope` на `'ecosystem'`; тепер сеанс власного домену зберігає `scope = 'eigen_domein'`.
- `GET …/aanmelden/status` тепер також повертає `directeSleutels` (скільки прямих ключів доступу має цей домен).
- Перевірено: `domein-001-brug.test.ts` — 48/48. Частина А — підставні залежності; частина Б — справжня база PostgreSQL 17.12 і справжній HTTP-сервер: `/` → 200 з CSP, `bootstrap` без сеансу → 401, із сеансом власного домену → 200 і правильна людина, після `bootstrap` сеанс лишається `eigen_domein`, підроблені заголовки на системному домені стерто, той самий токен як реп'яшок `tarasevych.com` → відмова, «Вийти» → сеанс закрито в базі. `domein-001-aanmelden-wissel.test.ts` — 51/51 (оновлено під міст).
- Не перевірено: справжній браузер; потік `GET /api/owner/stroom` (постійне з'єднання) на власному домені не підключено; вікно «Підтвердіть доступ» (ключ доступу `tarasevych.com`) на власному домені не працює, тож дії з сильним підтвердженням там недоступні.

### 4А.6. Частина 3.6 — клієнт на власному домені й фільтр `rp_id`

- `src/domeinen/EigenDomeinAanmelden.tsx` (лише на власному домені, де є `window.__TSV_DOMEIN_KAART__`):
  - без сеансу — вікно «Вхід · <домен>» з кнопкою «Увійти через id.tarasevych.com» → `GET /api/owner/domeinen/aanmelden/start?terug=<поточний шлях>`; якщо для домену вже є прямі ключі — ще «Увійти ключем доступу цього домену»;
  - після входу через `id.tarasevych.com`, якщо прямих ключів ще немає, — один раз пропозиція «Прямий ключ доступу для цього домену» («Додати ключ доступу» / «Не зараз»).
- `src/domeinen/eigen-domein-client.ts`: адреса кнопки «Увійти» (повернення лише на відносний шлях цього хоста, не `//`, не `/api/`); створення ключа з `rp.id` = основа домену й PRF-сіллю; вхід прямим ключем без звернення до `id.tarasevych.com` і відкриття сховища з конверта (`kekUitPrf` → `omslagOpenen` → `…/sleutel/ontgrendelen`).
- Фільтр `rp_id`: усі загальні читання й підрахунки `app.passkeys` на сторінках `tarasevych.com` («Способи входу», сховище ключів, розширення оглядача, вхід ключем доступу, правила Telegram) тепер мають `rp_id = 'tarasevych.com'`. Прямі ключі власних доменів не з'являються в загальному списку, не рахуються в загальну межу 10 і не беруть участі у вході на `tarasevych.com`.
- Перевірено: `domein-001-eigen-client.test.ts` — 23/23 (карта, захист адреси повернення, перетворення параметрів створення ключа, відкриття конверта справжнім WebCrypto, форма запитів входу прямим ключем, перевірка всіх змінених запитів на фільтр `rp_id`); `domein-001-brug.test.ts` перевіряє на справжній таблиці, що загальний підрахунок бачить лише ключ системного домену, а `status` показує прямі ключі домену. Повне `npm run build` — гаразд.
- Не зроблено: конверт `omslag1.` для нового прямого ключа. Його AAD містить ідентифікатор ключа, відомий лише після реєстрації, а сам `DEK` на `tarasevych.com` видається тільки після сильного підтвердження (`sterk`), якого на власному домені немає. Потрібне окреме рішення, як безпечно підтвердити видачу `DEK` на власному домені; до того вхід прямим ключем працює, а сховище відкривається звичним способом.

## 4Б. Віха 4 — перебіг

| Частина | Файли | Стан |
|---|---|---|
| 4.1 Єдиний порт DNS: модель запису, різниця лише для своїх пар, бар'єр 0 євро, конвеєр «читання → знімок → застосування → перевірка», ручний режим `BIND` | `backend/dns-aanbieders/poort.ts`, `backend/dns-aanbieders/bind.ts`, `tests/eenheid/domein-001-dns-poort.test.ts` | готово, 60/60; ще не підключено до маршрутів і бази |
| 4.2 Безкоштовна перевірка домену: DNS (`NS`/`SOA`), потім RDAP офіційного реєстру з IANA; `rdap.hostmaster.ua`, `.dp.ua`, дзеркальне резервування `.kyiv.ua`/`.kiev.ua`, `.укр` лише через DNS | `backend/domein-rdap.ts`, `tests/eenheid/domein-001-rdap-ua-ukr.test.ts` | готово, 26/26; ще не підключено до маршрутів |
| 4.3а Межа знімків зони (міграція 0347), маршрути `dns/{plan,toepassen,herstel,bind,momentopnamen}` і `beschikbaarheid` з межами частоти й журналом | `migrations/0347_eigen_domein_dns_momentopnamen_grens.sql`, `backend/eigen-domein-dns.ts`, `backend/eigen-domein-dns-bronnen.ts`, `backend/index.ts`, `backend/eigen-domein-brug.ts`, `shared/beheer-journaal.ts`, `tests/eenheid/domein-001-dns-routes.test.ts` | готово за прапорцем, 38/38 |
| 4.3б Перехідники `desec` і `cloudflare`, ключі лише з конверта `dek1.` | `backend/dns-aanbieders/desec.ts`, `backend/dns-aanbieders/cloudflare.ts`, `backend/dns-aanbieders/http.ts`, `backend/eigen-domein-dns-bronnen.ts`, `backend/eigen-domein-dns.ts`, `tests/eenheid/domein-001-dns-desec-cloudflare.test.ts` | готово за прапорцем, 46/46; справжніх звернень до постачальників не було |
| 4.3в Знаки постачальників DNS у `src/merk/` | `scripts/merk-officieel-maken.mjs`, `src/merk/officieel/{namecheap,porkbun}.svg`, `src/merk/officieel/HERKOMST.json`, `src/merk/merk-officieel.ts`, `src/merk/officieel-sleutels.ts`, `src/merk/merk-galerij.ts`, `shared/dns-aanbieders-merk.ts`, `tests/eenheid/domein-001-dns-merk.test.ts` | 6 із 10 зі справжнім знаком, 30/30; 4 — відкрите рішення |
| 4.4 Перехідники `hetzner` і `digitalocean` | `backend/dns-aanbieders/hetzner.ts`, `backend/dns-aanbieders/digitalocean.ts`, `backend/dns-aanbieders/desec.ts`, `backend/eigen-domein-dns-bronnen.ts`, `tests/eenheid/domein-001-dns-hetzner-digitalocean.test.ts` | 45/45, без справжніх звернень |
| 4.5 Перехідники `porkbun` і `transip` | `backend/dns-aanbieders/porkbun.ts`, `backend/dns-aanbieders/transip.ts`, `backend/eigen-domein-dns-bronnen.ts`, `tests/eenheid/domein-001-dns-porkbun-transip.test.ts` | 42/42, без справжніх звернень |
| 4.6 Перехідники `ovh` і `namecheap` | `backend/dns-aanbieders/ovh.ts`, `backend/dns-aanbieders/namecheap.ts`, `backend/dns-aanbieders/http.ts`, `backend/eigen-domein-dns-bronnen.ts`, `tests/eenheid/domein-001-dns-ovh-namecheap.test.ts` | 42/42, без справжніх звернень |
| 4.7 Перехідник `admtools` і режим `nicua` | `backend/dns-aanbieders/admtools.ts`, `backend/dns-aanbieders/nicua.ts`, `backend/eigen-domein-dns-bronnen.ts`, `backend/eigen-domein-dns.ts`, `tests/eenheid/domein-001-dns-admtools-nicua.test.ts` | 38/38; усі 10 постачальників мають перехідник |
| 4.8 Маршрути з'єднувача постачальника DNS | `backend/eigen-domein-dns-koppeling.ts`, `backend/eigen-domein-dns-bronnen.ts`, `backend/eigen-domein-dns.ts`, `backend/index.ts`, `shared/beheer-journaal.ts`, `tests/eenheid/domein-001-dns-koppeling.test.ts` | 50/50, частина Б на справжній базі |
| 4.8б Повна збірка й широке порівняння тестів | `npm run build`, 216 тестів одиниць | збірка гаразд; 160 зелених, 56 червоних — ті самі, що на базі `7182b649` |
| 4.9а Клієнт інтерфейсу, перелік доменів, спільні поля | `src/domeinen/eigen-domein-dns-client.ts`, `POST /api/owner/domeinen/lijst`, `shared/dns-koppeling-velden.ts` | `4bab2473`; 49/49 |
| 4.9б Сторінка DNS і з'єднувача за прапорцем | `EigenDomeinenDns.tsx`, `DnsDomeinPaneel.tsx`, `eigen-domeinen.css`, вкладка `identity/domeinen` | `344e7fa1`; 19/19 |
| 4.9в Знімки екрана на макетних даних | `scripts/domein-beelden/`, 24 PNG у `docs/domeinen/beelden/` | `d007c9b0`; усі перевірки знімання гаразд |
| 4.9г Повна збірка й широке порівняння | `npm run build`, 218 тестів одиниць | збірка гаразд; 162 зелених, 56 червоних |
| 4.10а Живі стани, значок сайту, піддомени (сервер) | `backend/eigen-domein-stand.ts`, `/api/owner/domeinen/{status,favicon,subdomein}` | `852a3f2c`, `3c3605d8`; 64/64 |
| 4.10б Довідка-картка, дерево піддоменів, кнопки стану, готові записи | `InfoTip` (kaart), `DomeinHulp.tsx`, `DomeinBoom.tsx`, `eigen-domein-stand-client.ts` | `428ae9af`; 40/40 |
| 4.10в Знімки в усіх палітрах, перевірка поведінки довідки | `scripts/domein-beelden/`, 64 PNG | `204ce394`; усі перевірки знімання гаразд |
| 4.10г Повна збірка й широке порівняння | `NODE_ENV=production npm run build`, 231 тестів одиниць | збірка гаразд; 175 зелених, 56 червоних |
| 4.11а Прототип власника й перелік відмінностей | `docs/domeinen/ontwerp/` | `0942b4e3` |
| 4.11б Нова будова сторінки, таблиця записів, стани словами | `EigenDomeinenDns.tsx`, `DnsRecords.tsx`, `DomeinBoom.tsx`, `eigen-domeinen.css` | `0b825d3c`; 38/38 |
| 4.11в Перевірка в оглядачі, знімки, порівняння, збірка | 109 подань, 88 PNG, 232 тестів одиниць | `81ea5829`; збірка гаразд; 176 зелених, 56 червоних |
| 4.12 Форма запису замість рядка (за зразком Cloudflare) | `dns-recordvorm.ts`, `DnsRecordVorm.tsx`, `Keuzelijst.tsx`, `DnsRecords.tsx`, 100 PNG | 43/43; збірка гаразд; 176 зелених, 56 червоних, нових червоних: 0 |

### 4Б.1. Частина 4.1 — єдиний порт DNS і ручний режим `BIND`

- `backend/dns-aanbieders/poort.ts`:
  - один формат запису для всіх постачальників (`A`, `AAAA`, `CNAME`, `MX`, `TXT`, `SRV`, `CAA`, `NS`): ім'я завжди повне, у нижньому регістрі, кирилиця в punycode (`пошта.укр` → `xn--80a1acn3a.xn--j1amh`), без кінцевої крапки; ім'я поза зоною — відмова; TTL від 60 до 86400;
  - TXT довше за 255 октетів ділиться на шматки без розриву літери (кирилиця — два октети);
  - `berekenPlan` торкається лише пар (ім'я, тип), якими керує застосунок: чужі `MX`, `SPF` та інші записи зони лишаються як є; `herstelPlan` повертає зону до знімка;
  - бар'єр 0 євро: для кожного з 10 постачальників (`cloudflare`, `desec`, `hetzner`, `transip`, `porkbun`, `namecheap`, `ovh`, `digitalocean`, `admtools`, `nicua`) — дозволений список хоста, методів і шляхів лише для записів зони; додатково заборонено все, що схоже на реєстрацію, продовження, перенесення, замовлення, рахунки, сертифікати чи сервери. Відмова `BETAALDE_ACTIE_GEBLOKKEERD` настає до будь-якого звернення в мережу (`veiligDnsVerzoek`). Для `nicua` список поки порожній, доки шляхи його програмного інтерфейсу не перевірено;
  - `voerPlanUit` — єдиний конвеєр: читання зони → різниця → знімок до першого запису (без знімка — `DNS_MOMENTOPNAME_MISLUKT`, нічого не записано) → застосування → повторне читання й перевірка; режим «лише переглянути» нічого не пише.
- `backend/dns-aanbieders/bind.ts` — ручний режим для будь-якого реєстратора: файл зони за RFC 1035 (`$ORIGIN`, `$TTL`, дужки на кількох рядках, коментарі, лапки, успадковане ім'я, відносні цілі доповнюються `$ORIGIN`; `SOA`, `$INCLUDE` і записи поза зоною пропускаються), картки для копіювання (ім'я відносно зони, тип, значення, TTL, пріоритет) і `HandmatigeAanbieder` для того самого конвеєра: після застосування перевірка чекає, доки людина внесе записи.
- Перевірено: `domein-001-dns-poort.test.ts` — 60/60 (імена й punycode, TXT, різниця без чужих пар, відновлення, 23 перевірки бар'єра 0 євро з тим, що заборонений запит не доходить до мережі, порядок конвеєра, зупинка без знімка, режим «лише переглянути», перевірка після застосування, файл `BIND` «створити → прочитати», ручний файл із дужками й коментарями, картки).
- Не зроблено: таблиця знімків у базі, маршрути, перехідники постачальників і перевірка шляхів їхніх програмних інтерфейсів на справжніх обліковках; жодного звернення до справжнього постачальника не було.

### 4Б.2. Частина 4.2 — перевірка, чи зайнятий домен (DNS + RDAP)

- `backend/domein-rdap.ts`, `controleerBeschikbaarheid`:
  1) DNS: є `NS` або `SOA` — «зайнятий», до RDAP не звертаємось;
  2) інакше — сервер реєстру з таблиці IANA `https://data.iana.org/rdap/dns.json` (24 години в пам'яті, найдовший збіг зони) і запит `…/domain/<ASCII-ім'я>` без жодних інших даних;
  3) переспрямування — щонайбільше 3 і лише на HTTPS; вихід у мережу тільки через `pinnedFetch` (без приватних адрес).
- Стани: `bezet`, `vrij`, `gereserveerd`, `onbekend`, `niet_ondersteund`. Збій мережі, DNS чи реєстру ніколи не дає «вільний».
- Форми відповідей перевірено 30.11.2026 запитами лише на читання до публічних `data.iana.org` і `rdap.hostmaster.ua`, і вони відрізняються від припущень плану:
  - дзеркальне резервування `.kyiv.ua`/`.kiev.ua` приходить з HTTP 200 (не 404) і `errorCode: 404` у тілі з описом «Domain name reserved for registrant …» — розбір дивиться на тіло, а не лише на код;
  - `.dp.ua` — переспрямування 302 на `rdap.dp.ua`, далі звичайна відповідь;
  - у таблиці IANA є `.ua`, `.nl`, `.com`, `.org`, але немає `.укр` (`xn--j1amh`), `.be`, `.de`, `.eu`: для них лише DNS, а без `NS` результат «невідомо» (`GEEN_RDAP_VOOR_ZONE`). Звернення до `whois.dotukr.com` (порт 43) не зроблено.
- Перевірено: `domein-001-rdap-ua-ukr.test.ts` — 26/26 на знеособлених формах справжніх відповідей (таблиця IANA, найдовший збіг, DNS спершу, вільний `.com.ua`, резервування `.kyiv.ua`, збій DNS за відомого реєстру, `.dp.ua` через 302, відмова від переспрямування на `http`, петля переспрямувань, 501, недоступний реєстр, `.укр` кирилицею, `.be` зі збоєм DNS, пам'ять на 24 години, неправильне введення без мережі). Живий режим `DOMEIN_001_LIVE=1` у цьому середовищі не пройти: DNS пісочниці підставляє адресу `198.18.0.1`, і `pinnedFetch` слушно відмовляє як приватній адресі.
- Не зроблено: маршрут, межа частоти, запис у журнал `owner.domein.rdap.gecontroleerd`, вікно в `src/domeinen/`.

### 4Б.3. Частина 4.3а — знімки зони, маршрути DNS і перевірка доменів
- `migrations/0347_eigen_domein_dns_momentopnamen_grens.sql` (повторостійка): стовпець `volgnr` для сталого порядку і спусковий обробник після вставки, який лишає на домен щонайбільше `max_momentopnamen_per_domein` (типово 20) найновіших знімків. Функція `SECURITY DEFINER` зі сталим `search_path`: роль застосунку системну таблицю квот не читає, але межа діє й для неї. Міграцію застосовано справжнім виконавцем `dist-server/migrate.mjs`.
- `backend/eigen-domein-dns.ts` — маршрути `POST /api/owner/domeinen/dns/{plan,toepassen,herstel,bind,momentopnamen}` і `POST /api/owner/domeinen/beschikbaarheid`:
  - прапорець вимкнено — 404 ще до сильного підтвердження;
  - лише системний домен: сеанс власного домену — 404, а міст `eigen-domein-brug.ts` ці шляхи на власному домені не пропускає; служби лише `identity`, `hub`, `admin`;
  - «Застосувати» й «Повернути» — із сильним підтвердженням (`sterkeStapOpVereist`) і лише з точним підсумком різниці, яку людина бачила (`verwacht`), інакше 409 `DNS_PLAN_VEROUDERD` з актуальною різницею;
  - знімок перед кожним записом (`voor_wijziging`, `herstel`); без знімка — 500 і нічого не записано;
  - без з'єднувача постачальника — ручний режим: зона береться з останнього знімка, відповідь містить картки для копіювання; з'єднувач без перехідника — 501 `DNS_AANBIEDER_NIET_BESCHIKBAAR`;
  - `bind`: «вивантажити» дає файл зони, «прочитати» лише зберігає знімок `bind_import` і показує різницю, нічого не пише;
  - межі частоти на людину: перегляд 60 за 10 хвилин, запис 10 за 10 хвилин, перевірка домену 20 за 10 хвилин;
  - журнал: `owner.domein.dns.toegepast`, `owner.domein.dns.hersteld`, `owner.domein.dns.bind_gelezen`, `owner.domein.rdap.gecontroleerd` (категорія «Технічний профіль») — лише коди, лічильники й ASCII-ім'я домену, без значень записів.
- `backend/eigen-domein-dns-bronnen.ts`: справжні джерела під `inDomeinRuimte` (FORCE RLS за людиною й простором). Випробування знайшло й виправило ваду: простір домену брався з циклу, а не з рядка бази, і знімок домену з простору «technisch» не записувався.
- Перевірено: `domein-001-dns-routes.test.ts` — 38/38. Частина А — підставні джерела: вимкнений прапорець, межа частоти, чужий домен, ручний режим, порядок «знімок → запис → перевірка», чужий `MX` лишається, журнал без значень, збій знімка, повернення, BIND, 501, сильне підтвердження, заборона на власному домені. Частина Б — справжня PostgreSQL 17: 25 знімків → 20, найстаріші видалено, межа слідує політиці (5), функція `SECURITY DEFINER`, план у ручному режимі на справжній таблиці. Також `migraties-pg16` 24/24, `migraties-terugdraaibaar` 56/56, `beheer-journaal` 48/48, міст 48/48.
- Не перевірено: ізоляція рядків під роллю `mijnruimte_app` (у цьому середовищі ролі немає), вікно в `src/domeinen/`.

### 4Б.4. Частина 4.3б — перехідники deSEC і Cloudflare
- `backend/dns-aanbieders/desec.ts`: читання `GET /api/v1/domains/<домен>/rrsets/` (сторінки через `Link: rel="next"`, лише та сама адреса), запис — один `PATCH` з повними наборами лише для зачеплених пар (ім'я, тип); порожній список видаляє набір. Записи вершини `NS`, чужі `MX` і `SPF` не чіпаються. TTL, менший за 3600 (найменший у deSEC), підіймається до 3600. Невідомі типи (`TLSA`, `DS`) пропускаються.
- `backend/dns-aanbieders/cloudflare.ts`: ідентифікатор зони з `GET /zones?name=` (точний збіг імені) або з відкритої частини з'єднувача; читання `GET /zones/<id>/dns_records` сторінками за `total_pages`; запис — один `POST …/dns_records/batch` (видалення за `id`, потім додавання), як описано в документації Cloudflare. TTL 1 («автоматично») читається як 300; нові `A`, `AAAA`, `CNAME` створюються без проксі, а позначку `proxied` наявних записів не змінюємо; `SRV` і `CAA` надсилаються полем `data`; довгий TXT ділиться на шматки по 255 октетів.
- `backend/dns-aanbieders/http.ts`: усі звернення лише через `veiligDnsVerzoek` (бар'єр 0 євро → `pinnedFetch`); статуси перетворюються на коди `DNS_AANBIEDER_SLEUTEL_GEWEIGERD`, `DNS_ZONE_NIET_GEVONDEN`, `DNS_AANBIEDER_TE_VEEL`, `DNS_AANBIEDER_FOUT`, `DNS_AANBIEDER_ONBEREIKBAAR`, `DNS_AANBIEDER_ANTWOORD_ONGELDIG`; ні тіло відповіді, ні ключ у повідомлення не потрапляють.
- `backend/eigen-domein-dns-bronnen.ts`, `koppelingFabriek`: з'єднувач домену → перехідник. Ключ розпечатується лише `ontzegelAlleenMetDek` з AAD `domeinDnsKoppelingAad` і живе в пам'яті на час одного запиту. Закрите сховище ключів → 423 `SLEUTELKLUIS_GESLOTEN`, вимкнене → 409; відкликаний з'єднувач → 409; постачальник без перехідника → 501, і секрет при цьому не розпечатується. Виправлено ваду з 4.3а: код закритого сховища не впізнавався й давав 500.
- Перевірено: `domein-001-dns-desec-cloudflare.test.ts` — 46/46 на знеособлених формах відповідей із публічної документації (мережа — підставна функція): читання всіх типів, DKIM зі шматків, SRV, CAA, сторінки, чужий `next`, увесь конвеєр «знімок → запис → перевірка» для обох постачальників, вміст `PATCH` і `batch`, мінімальний TTL deSEC, проксі Cloudflare, коди помилок без ключа в повідомленні, бар'єр 0 євро для всіх звернень, фабрика з'єднувачів і закрите сховище. Також `domein-001-dns-routes` 38/38, `domein-001-dns-poort` 60/60.
- Не перевірено: справжні облікові записи deSEC і Cloudflare (свідомо без звернень); створення з'єднувача й збереження ключа в `app.eigen_domein_dns_koppeling` (маршрут ще не зроблено).

### 4Б.5. Частина 4.3в — знаки постачальників DNS
- `shared/dns-aanbieders-merk.ts`: для кожного з 10 постачальників — назва, ключ знака й власний сайт. Знак показується лише через `<Merk>` з реєстру `src/merk/`, без намальованих форм.
- Справжні знаки з відкритих пакетів: Cloudflare, Hetzner, OVH, DigitalOcean (уже були в `src/merk/officieel/`) і нові Namecheap та Porkbun (`simple-icons` 15.22.0, CC0-1.0) — через генератор `scripts/merk-officieel-maken.mjs`, з `sha256` у `HERKOMST.json`; решта 83 знаки не змінилися.
- Галерея «Логотипи сервісів» отримала каталог «постачальники DNS» (`src/merk/merk-galerij.ts`), а Namecheap і Porkbun — людські назви.
- Відкрите рішення: TransIP, deSEC, NIC.UA і adm.tools знака у відкритих пакетах не мають. На їхніх сайтах (запити лише на читання 30.11.2026) є лише: значок TransIP 32×32 PNG, текстовий знак adm.tools 960×216, `favicon.svg` deSEC; у NIC.UA SVG немає. Вибір справжнього файла (`--ua`, `soort: 'officiele-site'`) лишаю власникові: зараз для них `merk` порожній і показується лише назва, без плитки з літерами.
- Від двох кроків плану свідомо відмовився, бо вони ламають чинні правила реєстру:
  - синоніми `hetznerdns`, `ovhcloud` тощо в `MERK_ALIAS` — `merk-register.test.ts` дозволяє синонім лише для знака з `merk-tabel.ts`;
  - вилучення `zoho` і `protonmail` з `merk-logos.ts` — ці ключі використовують каталоги пошти, календаря й сховищ (`mail-accounts-beheer`, `merk-galerij-volledig`), тож це окрема поштова частина плану.
- Перевірено: `domein-001-dns-merk.test.ts` — 30/30. Також `merk-officieel` 45/45, `merk-een-register` 12/12, `merk-galerij-volledig` 9/9, `merk-register` 38/38, `merk-bron` 56/56, `merk-gebruiker` 13/13, `mail-accounts-beheer` 52/52. Повне `npm run build` — гаразд.

### 4Б.6. Частина 4.4 — перехідники Hetzner і DigitalOcean
- Hetzner (`backend/dns-aanbieders/hetzner.ts`): лише новий Hetzner Cloud API `https://api.hetzner.cloud/v1` (стару консоль `dns.hetzner.com` наприкінці 2025 року перенесено в Hetzner Console, її не використовуємо). Читання — `GET /zones/<зона>/rrsets` зі сторінками `meta.pagination.next_page`; набір записів має ту саму форму значень, що й deSEC, тож перетворення спільне (`vanRrset`, `rrsetWijzigingen` з власним найменшим TTL 60). Запис: новий набір — `POST /zones/<зона>/rrsets`; зміна — `actions/set_records` і, коли TTL інший, `actions/change_ttl`; порожній набір — `DELETE /zones/<зона>/rrsets/<ім'я>/<тип>`. Вершина — «@», TTL `null` читається як 3600.
- DigitalOcean (`backend/dns-aanbieders/digitalocean.ts`): `GET /v2/domains/<домен>/records?per_page=200` зі сторінками `links.pages.next` (лише та сама адреса), `POST …/records`, `DELETE …/records/<id>`. Імена відносні («@»), цілі CNAME/MX/NS/SRV — з крапкою в кінці; SRV і CAA — в окремих полях (`priority`, `weight`, `port`, `flags`, `tag`). Спершу видалення, потім додавання; без `id` запис не видаляється (`DNS_RECORD_ID_ONTBREEKT`, нічого не записано).
- Обидва постачальники не мають одного атомарного запису: після запису конвеєр `voerPlanUit` перечитує зону й повертає те, чого бракує; знімок до запису обов'язковий, як і раніше.
- `koppelingFabriek` і `ADAPTERS_KLAAR` тепер знають `hetzner` і `digitalocean`; ключ відкривається лише з `dek1.`, як для deSEC і Cloudflare. Для постачальника без перехідника — 501 без відкриття ключа (тест тепер на `ovh`).
- Форми відповідей — з публічної документації й відкритих клієнтських бібліотек (лише читання), знеособлені; звернень до Hetzner і DigitalOcean не було.
- Перевірено: `domein-001-dns-hetzner-digitalocean.test.ts` — 45/45; також `dns-desec-cloudflare` 46/46, `dns-poort` 60/60, `dns-routes` 38/38, `dns-merk` 30/30; охоронці, `tsc` і ORCH — гаразд.

### 4Б.7. Частина 4.5 — перехідники Porkbun і TransIP
- Porkbun (`backend/dns-aanbieders/porkbun.ts`): `https://api.porkbun.com/api/json/v3`, ключі `apikey` і `secretapikey` лише в тілі POST (не в адресі й не в заголовках). `dns/retrieve/<домен>` — усі записи (повні імена, TTL текстом, `prio`); `dns/create/<домен>` — один запис із відносним ім'ям; `dns/delete/<домен>/<id>`. Найменший TTL — 600. Відповідь `status: "ERROR"` — `DNS_AANBIEDER_FOUT` без тіла й без ключів. Без `id` нічого не видаляється.
- TransIP (`backend/dns-aanbieders/transip.ts`): вхід `POST /v6/auth` з тілом {login, nonce, read_only, expiration_time, label, global_key} і заголовком `Signature` — підпис цього тіла RSA-SHA512 приватним ключем (base64). Отриманий токен «Bearer» — лише в пам'яті й один на весь конвеєр. Приватний ключ розпечатується з `dek1.` і нікуди не надсилається (тест перевіряє всі звернення). Читання `GET /v6/domains/<домен>/dns`; додавання — `POST` одного `dnsEntry`; видалення — `DELETE` з точною прочитаною формою запису. TTL (`expire`) — лише зі списку TransIP (60, 300, 3600, 14400, 28800, 57600, 86400). Цілі з відносними іменами й «@» читаються правильно.
- Секрет з'єднувача — JSON: для Porkbun {apikey, secretapikey}, для TransIP {login, privateKey}; інші — {token} або сам токен. Ключ RSA у тесті створюється на місці, справжніх ключів у сховищі немає.
- Перевірено: `domein-001-dns-porkbun-transip.test.ts` — 42/42; також `dns-desec-cloudflare` 46/46, `dns-hetzner-digitalocean` 45/45, `dns-poort` 60/60, `dns-routes` 38/38; охоронці, `tsc` і ORCH — гаразд.

### 4Б.8. Частина 4.6 — перехідники OVHcloud і Namecheap
- OVHcloud (`backend/dns-aanbieders/ovh.ts`): API 1.0, точка доступу з відкритих налаштувань (`eu` — типово, `ca`, `us`). Кожен запит підписано: `X-Ovh-Signature = "$1$" + SHA1(AS+CK+МЕТОД+АДРЕСА+ТІЛО+ЧАС)`; час — з `GET /auth/time`, різниця з власним годинником пам'ятається. Секрет застосунку ніколи не надсилається (тест перевіряє всі звернення). Читання — список id і один `GET` на запис (не більше 500 записів, інакше `DNS_ZONE_TE_GROOT`); запис — `DELETE` за id, `POST /record`, наприкінці `POST /refresh` (лише коли є зміни). TTL 0 читається як 3600; власні типи OVH (SPF, DKIM тощо) пропускаються.
- Namecheap (`backend/dns-aanbieders/namecheap.ts`): XML API, лише `namecheap.domains.dns.getHosts` і `setHosts`; параметри — у тілі POST, не в адресі. `setHosts` замінює весь список записів, тому перехідник надсилає прочитаний список повністю, разом із записами невідомих нам типів (URL301, ALIAS тощо), і змінює лише пари з плану. `EmailType=MX`, коли є записи MX. Дозволена IP-адреса (`clientIp`) — у відкритих налаштуваннях з'єднувача. SRV через цей API не підтримується — `DNS_TYPE_NIET_ONDERSTEUND`. Мінімальний читач XML без сторонніх бібліотек, з розкодуванням сутностей.
- `backend/dns-aanbieders/http.ts`: спільний «сирий» запит (`maakRuwVerzoek`) для відповідей текстом (XML, час OVH); `maakVerzoek` тепер побудований на ньому, поведінка та сама.
- Секрет з'єднувача: OVH {applicationKey, applicationSecret, consumerKey}; Namecheap {apiUser, apiKey, userName}.
- Перевірено: `domein-001-dns-ovh-namecheap.test.ts` — 42/42 (зокрема: команда `namecheap.domains.create` і шлях замовлення OVH відхиляються ще до мережі); також `dns-desec-cloudflare` 46/46, `dns-hetzner-digitalocean` 45/45, `dns-porkbun-transip` 42/42, `dns-poort` 60/60, `dns-routes` 38/38; охоронці, `tsc` і ORCH — гаразд.

### 4Б.9. Частина 4.7 — adm.tools і NIC.UA
- adm.tools (`backend/dns-aanbieders/admtools.ts`): `https://adm.tools/action/…/`, «Bearer», тіло form-urlencoded; успіх — лише `result: true`. `dns/list` знаходить `domain_id` за назвою домену (або береться `domainId` із з'єднувача), `dns/records_list`, `dns/record_add` {domain_id, type, record, data, priority}, `dns/record_delete` {subdomain_id — id самого запису}. TTL цей API не задає: зміна лише TTL не надсилає нічого. Коли `X-RateLimit-Remaining` падає до 2, перехідник зупиняється з `DNS_AANBIEDER_TE_VEEL`, щоб власник не отримував попереджень. SRV читається, але запис SRV — `DNS_TYPE_NIET_ONDERSTEUND` ще до будь-якого запису: поля окремої дії `dns/srv_add/` публічно не описані, і я їх не вгадую. `domain/register` і `billing/*` відхиляються ще до мережі.
- NIC.UA (`backend/dns-aanbieders/nicua.ts`): відкритого REST API в порталу немає, партнерський `api.nic.ua` у білому списку закрито — HTTP-звернень до NIC.UA немає взагалі. Зона читається запитами DNS до `ns10/ns11/ns12.uadns.com` за відомими іменами (стандартні `@`, `www`, `mail`, `_dmarc`, `_imaps._tcp` тощо плюс `namen` із відкритих налаштувань). REFUSED — замовлення «Сервери імен (NS)» ще не активоване: `DNS_NICUA_NS_NIET_ACTIEF` (409). «Застосування» — лише картки для копіювання, як у ручному режимі: план повертається з `handmatig: true` і `kaarten`, перевірка показує, що ще не внесено. Секрет для NIC.UA не відкривається.
- `backend/eigen-domein-dns.ts`: ознака «лише картки» тепер і для перехідника з `alleenKaarten` (NIC.UA), не лише для ручного режиму.
- Тепер перехідник мають усі 10 постачальників; 501 лишається лише для невідомого постачальника (тест оновлено).
- Не перевірено на справжньому обліковому записі: точна форма поля `record` в adm.tools («@» чи порожнє — читаються обидва) і чи приймає adm.tools ціль із крапкою в кінці; поля `dns/srv_add/`; відповіді справжніх серверів uadns.com.
- Перевірено: `domein-001-dns-admtools-nicua.test.ts` — 38/38; також усі інші тести DNS зелені; охоронці, `tsc` і ORCH — гаразд.

### 4Б.10. Частина 4.8 — створення, відкликання й стан з'єднувача
- Шляхи: `POST /api/owner/domeinen/dns/koppeling` (створити, сильне підтвердження), `…/koppeling/intrekken` (відкликати, сильне підтвердження), `…/koppeling/stand` (стан без секрету). Прапорець вимкнено — 404 ще до сильного підтвердження; сеанс власного домену — 404, міст ці шляхи не пропускає; дозволені служби — identity, hub, admin; межі частоти — як для запису (10 за 600 с) і для плану (60 за 600 с).
- Ключ: поля секрету для кожного з 10 постачальників задані списком (`GEHEIM_VELDEN`), відкриті налаштування — окремим списком (`OPEN_VELDEN`: `zoneId`, `eindpunt`, `clientIp`, `domainId`, `namen`); невідоме поле — 400. Форма ключа перевіряється тим самим шляхом, що й під час роботи (`koppelingFabriek`), але з мережею, що завжди відмовляє: під час створення до постачальника не йде жодного звернення. Потім ключ запечатується лише особистим ключем даних простору (`dek1.`, AAD з id нового з'єднувача): вимкнене сховище — 409 `SLEUTELKLUIS_UIT`, закрите — 423 `SLEUTELKLUIS_GESLOTEN`, і тоді нічого не зберігається.
- Збереження в одній транзакції: попередній з'єднувач домену відкликається, новий вставляється й прив'язується до домену. Відкликання ставить `ingetrokken_op` і відв'язує домен.
- Перевірка зв'язку — лише на прохання людини (`controleer: true`): одне читання зони; результат — лише код у `laatste_fout` або час у `laatst_goed_op`; з'єднувач лишається.
- Ні відповідь, ні журнал не містять ключа чи конверта; у журналі — `owner.domein.dns.koppeling_gemaakt` і `owner.domein.dns.koppeling_ingetrokken` (категорія «tech», назви двома мовами).
- Перевірено: `domein-001-dns-koppeling.test.ts` — 50/50. Частина Б на справжній базі: справжнє сховище ключів для проби вимкнене — 409 і жодного рядка; далі з конвертом у формі `dek1.`: рядок без відкритого ключа, домен вказує на новий з'єднувач, другий з'єднувач відкликає перший, чужа людина отримує 404, відкликання відв'язує домен. Також `dns-routes` 38/38, `beheer-journaal` 48/48, `brug` 48/48; охоронці, `tsc` і ORCH — гаразд.
- Не перевірено: запис під роллю `mijnruimte_app` з політиками RLS (тест іде від системної ролі) і справжнє запечатування з відкритим сховищем ключів.

### 4Б.11. Перевірка наприкінці кола (4.5–4.8)
- Повне `npm run build` на `86532d2b` — гаразд (близько 54 с, «Server-bundel klaar in dist-server/»).
- Широке порівняння: той самий список із 205 тестів одиниць, що й раніше, плюс усі тести `domein-001-*` (разом 216). Зелених — 160, червоних — 56. Набір червоних тестів збігається з базою `7182b649` рядок у рядок: нових падінь немає, жоден колишній червоний не став зеленим. Усі 22 тести `domein-001-*` зелені.
- Причини 56 червоних на базі (поза DOMEIN-001) не розбирав: вони однакові до й після змін.

### 4Б.12. Інтерфейс DNS і з'єднувача (частина 4.9)
- Новий маршрут `POST /api/owner/domeinen/lijst` (за прапорцем, межа частоти «plan»): власні домени людини з обох просторів із назвою постачальника й міткою чинного з'єднувача; конвертів і секретів у відповіді немає. Шлях заборонений на власному домені (`EIGEN_API_VERBODEN`).
- `shared/dns-koppeling-velden.ts` — поля секрету й відкриті налаштування для кожного постачальника; спільні для сервера й форми.
- `src/domeinen/eigen-domein-dns-client.ts` — запити, різниця «було → стане» за парою «ім'я + тип», розбір бажаних записів із тексту (кожна помилка з номером рядка), повідомлення uk і nl для кожного коду, який повертає сервер DNS (тест звіряє з кодом сервера).
- `src/domeinen/EigenDomeinenDns.tsx` і `DnsDomeinPaneel.tsx` — рядок домену: назва, короткий стан, тонкий перемикач з'єднувача; подробиці в бічній панелі (`aanmeld-vnext/Laag`): «Зміни» (план, застосування через `BevestigDialoog`, картки для копіювання в ручному режимі й для NIC.UA), «Знімки» (перегляд відновлення з відповіді 409 і відновлення), «BIND» (експорт файлом, імпорт лише як знімок), «З'єднувач» (10 постачальників, `GeheimInvoer`, перевірка зони одним читанням). Один «?» на блок; стилі `eigen-domeinen.css` лише на змінних теми, без `!important` і `position: fixed`.
- Вкладка `identity/domeinen` з'являється лише з прапорцем `eigen-domeinen-v1`; у базі він вимкнений.
- Знімки екрана на макетних даних (`scripts/domein-beelden/`, Vite + Chromium, мережа назовні заблокована): 6 сцен × 390x844 і 1440x900 × світла й темна тема, мова uk — 24 PNG у `docs/domeinen/beelden/`. Під час знімання перевірено: один «?» на блок, без горизонтальної прокрутки, панель на телефоні на всю ширину, колір тексту відповідає темі, без помилок сторінки.
- Тести: `domein-001-dns-ui-model` 49/49 (частина Б на справжній базі), `domein-001-dns-ui-weergave` 19/19, `domein-001-dns-routes` 38/38 (сім маршрутів). Повне `npm run build` — гаразд. Широке порівняння: 218 тестів, зелених 162, червоних 56; набір червоних збігається з базою `7182b649`, нових падінь немає.
- Не перевірено: справжній вхід і підтвердження ключем доступу в оглядачі, справжні постачальники, показ вкладки в меню (у `shared/menu-model.ts` її ще немає — меню може не показати її в простому режимі), Unicode замість Punycode у значеннях карток для доменів .укр.

### 4Б.13. Зауваги власника до інтерфейсу: довідка, піддомени, живі стани, теми, значки сайтів (частина 4.10)
- Сервер (`backend/eigen-domein-stand.ts`, за прапорцем, сесія й ті самі перевірки, що в з'єднувача): `POST /api/owner/domeinen/status` (DNS, сертифікат, доступність, пошта — тон і конкретний код причини), `/favicon` (значок сайту як `data:`, кеш 6 год, до 500 хостів), `/subdomein` (рядок у `app.eigen_domein_routes` до однієї з 13 служб, журнал `owner.domein.dns.subdomein_toegevoegd`, готовий запис CNAME). Межі частоти: 120 / 60 / 20 за 10 хв.
- Захист від підробки серверних запитів: лише власний активний домен або його піддомен (до 3 міток); спершу DNS, далі з'єднання саме з перевіреною відкритою адресою (приватні, петлеві, локальні, CGNAT, групові, службові, IPv6 ULA і відображені адреси заборонені); лише https:443, без голих IP, 5 с, значок до 64 КБ і лише типи зображень, до 2 переспрямувань із повторною перевіркою кожного.
- Перелік доменів віддає піддомени, стан TLS і змінні сервера (`EIGEN_DOMEINEN_DOEL_IPV4`, `…_IPV6`, `…_CNAME`, назва застосунку); без змінних інтерфейс називає саму змінну.
- Інтерфейс: InfoTip отримав необов'язковий режим «kaart» (та сама кругла «?», картка з кроками, піктограмами й посиланнями «перейти», закриття ×/Esc/дотиком поза нею, на телефоні нижній аркуш); без «kaart» усе як було. Посилання відкривають потрібну вкладку, гортають до поля, ставлять фокус і підсвічують його. Дерево піддоменів із вертикальною лінією й формою «+ Піддомен» (після додавання — панель «Зміни» з уже вписаним CNAME). Кнопки стану з крапкою й «Зараз: …», натиск — повторна перевірка й причина. Готові записи «Копіювати» / «У список». Unicode у назвах, Punycode — дрібна мітка. GeheimInvoer у темних темах — на змінних теми.
- Знімки: 64 PNG у `docs/domeinen/beelden/` — 10 сцен у макетній світлій і темній темі, дерево / довідка / з'єднувач ще в класиці білій і чорній, фіалковій (темній) і кольоровій (світлій); 390x844 і 1440x900. Під час знімання перевірено поведінку довідки (Esc, ×, дотик поза карткою, фокус, підсвічування поля, перехід на вкладку), розміщення аркуша й картки, контраст GeheimInvoer, Unicode/Punycode, «Зараз: …».
- Тести: `domein-001-domein-stand` 64/64 (частина Б на справжній базі, мережа підставна), `domein-001-stand-ui` 40/40, `domein-001-dns-ui-model` 49/49, `domein-001-dns-ui-weergave` 19/19, `domein-001-dns-routes` 38/38, `domein-001-brug` 48/48. Повне `NODE_ENV=production npm run build` — гаразд. Широке порівняння: 231 тестів, зелених 175, червоних 56; набір червоних збігається з базою, нових падінь немає.
- Не перевірено: справжні перевірки DNS/TLS/https і справжні значки сайтів (лише підставна мережа), справжній вхід і ключ доступу в оглядачі, палітри «грифель» і «чиста» на знімках (лише за змінними), пункт меню `domeinen` у `shared/menu-model.ts`, нідерландська версія на знімках.

### 4Б.14. Редизайн сторінки «Власні домени» за прототипом власника (частина 4.11)
- Джерело: прототип власника `docs/domeinen/ontwerp/vlasni-domeny-koncept.html` (оригінал без змін, копія `.hersteld.html` з однією закритою дужкою для знімків), знімки прототипу 390x844 і 1440x900, перелік відмінностей `VERSCHILLEN.uk.md`.
- Сторінка: заголовок з описом, одним «?» і «Додати домен»; зведення зі справжніх чисел і кільце «Стан простору» (без перевірок — риска); пошук за Unicode, Punycode, піддоменами й постачальником; «Фільтри» (простір, керування DNS); пігулки «Усі / У нормі / Потребують уваги / Неактивні» з лічильниками; кожен домен — компактна картка зі значком сайту, станом словами й тонким перемикачем; піддомени вкладені тонкими лініями; перша проблема (спершу DNS) — примітка з порадою й кнопками «Виправити: готові записи» / «Перевірити ще раз»; керування й «+ Додати піддомен» унизу картки.
- Вкладка «Записи» (замість «Зміни»): таблиця поточних записів із серверного експорту BIND — пошук, фільтр за типом, «Колонки» (TTL, пріоритет), «Компактно», «Копіювати», «Змінити» (запис іде в список змін); на телефоні стиснуті рядки. Готові записи, редактор, знімки, BIND, з’єднувач, вхід на власному домені — без змін.
- Сервер, перевірки DNS і механізми не змінено. «Додати домен» відкриває перевірку доступності й чесну примітку: підключення нового домену з цієї сторінки ще не ввімкнено (на сервері немає такої дії; це Віха 6).
- Стиль лише на змінних теми; у світлій макетній темі — світло-фіалковий вигляд прототипу, решта палітр — ті самі пропорції зі своїми кольорами. Виправлено: `.edd button { font: inherit }` перекривало розміри шрифту пігулок і кнопок (тепер `:where(button)`).
- Знімки: 88 PNG у `docs/domeinen/beelden/` — 13 сцен у макетній світлій і темній темі, огляд / записи / довідка ще в класиці білій і чорній, фіалковій світлій і темній, кольоровій світлій і грифельній темній; 390x844 і 1440x900. Порівняння «прототип поруч із реалізацією»: `docs/domeinen/ontwerp/vergelijking-1440x900.png`, `vergelijking-390x844.png`.
- Перевірено в справжньому оглядачі (Chromium, макетні дані): 109 подань на ширинах 320/360/390/768/1440 без накладань, обрізаного тексту й горизонтальної прокрутки; контраст тексту WCAG AA; пошук, фільтри, порожній стан і скидання; примітка → «Записи» з підсвіченими готовими записами; Esc і повернення фокусу; Enter на назві, пробіл на перемикачі; повторна перевірка натиском пігулки; додавання піддомена → вписаний CNAME; фільтр типу, пошук, колонки, «Компактно», «Змінити» в таблиці; довідка (Esc, ×, дотик поза карткою, посилання).
- Тести: нове `domein-001-ontwerp` 38/38 (зокрема розбір експорту BIND збігається із серверним читачем), `domein-001-stand-ui` 40/40, `domein-001-dns-ui-weergave` 19/19. Повне `NODE_ENV=production npm run build` — гаразд. Широке порівняння: 232 тестів, зелених 176, червоних 56; набір червоних збігається з базою, нових падінь немає.
- Не перевірено: справжні перевірки DNS/TLS/https і справжні значки сайтів, читач екрана наживо, нідерландська версія й палітра «чиста» на знімках, сторінка всередині справжньої оболонки сайту (лише макет), додавання домену на сервері (немає).

### 4Б.15. Форма запису замість рядка «@ A 198.51.100.24» (частина 4.12, зауваги власника до живого перегляду)
- Вкладка «Записи»: «+ Додати запис» відкриває форму над таблицею; натиск на рядок (або «Змінити») розгортає ту саму форму на місці. Тип — випадний список із 21 типу (як у Cloudflare) з позначкою вибраного; TTL — список «Авто, 1/2/5/10/15/30 хв, 1/2/5/12 год, 1 доба» («Авто» — стандарт сервера, 1 год). Вручну — лише ім’я (підказка «@ = сам домен», кінець домену сірим поруч, Unicode → Punycode), значення й поля типу: MX — пріоритет; SRV — пріоритет, вага, порт, ціль; CAA — прапорець і мітка зі списку та значення.
- Активні типи: A, AAAA, CNAME, MX, TXT, SRV, CAA, NS — саме ті, що їх пишуть сервер (`DNS_TYPES`) і перехідники. Неактивні з поясненням: DS, DNSKEY (DNSSEC веде постачальник і реєстратор), PTR (зворотна зона власника IP), CERT, HTTPS, LOC, NAPTR, OPENPGPKEY, SMIMEA, SSHFP, SVCB, TLSA, URI (сервер і перехідники їх поки не пишуть); SRV вимкнено для Namecheap і admin.tools (їхні API не пишуть SRV). TTL: у deSEC значення менші за 1 год неактивні; для admin.tools TTL не задається (список вимкнено з поясненням).
- Перевірка на льоту з конкретною причиною («Це не IPv4-адреса: потрібні чотири числа через крапку», «Число «300» поза межами 0–255», «Тут потрібне ім’я вузла, а не IP-адреса», «Для iodef — адреса «mailto:…» або «https://…»» тощо); попередження без блокування (приватна адреса, CNAME поруч з іншими записами, NS самого домену, ім’я SRV). Швидкий вибір: адреса IPv4/IPv6 і ціль CNAME сервера.
- «Зберегти» кладе зміну в наявний список «було → стане» і одразу показує план; застосування — той самий механізм («Застосувати» + підтвердження, знімок перед зміною). Сервер замінює кожну пару «ім’я + тип» зі списку повністю, тож форма сама додає до списку й сусідні записи пари (наприклад, обидва наявні MX при додаванні третього). «Видалити» — лише з підтвердженням. «Скасувати» закриває форму. Рядкове введення лишилося як згорнутий розділ «Для досвідчених: вставити рядки»; «Очистити список» скидає зміни.
- Серверну логіку не змінено. Відкладено, бо потребує зміни сервера: (1) необов’язковий коментар до запису до 100 знаків — у `DnsRecord` і перехідниках немає поля для нього; (2) видалення ОСТАННЬОГО запису пари «ім’я + тип» — список без цієї пари її не зачіпає (`berekenPlan` уміє `extraParen`, але маршрут `plan`/`toepassen` його не приймає); кнопка «Видалити» тоді неактивна з поясненням, а зміна імені чи типу такого запису — з причиною. Не перенесено з Cloudflare: перемикач Proxy (властивість лише Cloudflare), масовий вибір і видалення, окремі кнопки імпорту й вивантаження (є вкладка BIND).
- Клавіатура: список відкривається ↓/↑, Enter чи пробілом; ↓/↑, Home/End, перша літера, Enter — вибір, Esc закриває список, а не панель, і фокус повертається на кнопку; Enter у формі — «Зберегти», Esc — «Скасувати». На телефоні рядки списку 44 px, список у потоці сторінки (нічого не накладається), тип і TTL на всю ширину. Стиль лише на змінних теми; одна «?» на блок форми.
- Перевірено: новий `domein-001-dns-recordvorm` 43/43 (зокрема повний шлях форма → рядок → `normaliseerRecord` + `berekenPlan`: новий MX +1 −0, один із двох MX −1, зміна CAA, порту SRV, TXT із пробілами, лише TTL — +1 −1); `domein-001-ontwerp` 38/38, `stand-ui` 40/40, `dns-ui-weergave` 19/19, `dns-ui-model` 44/44, `dns-poort` 60/60. Знімки: 100 PNG, 130 подань без накладань, обрізаного тексту й горизонтальної прокрутки, контраст AA; нові сцени `dns-vormtype-*` (відкритий список типів), `dns-vormttl-*` (відкритий список TTL і причина помилки IPv4), `dns-vormwijzig-*` (зміна MX на місці) — 390x844 і 1440x900, світла й темна. Дії в оглядачі: вибір мишею й клавіатурою, неактивний тип не вибирається, причини, швидкий вибір, TTL deSEC, «Зберегти» → «було → стане», видалення з підтвердженням, неактивне «Видалити» для останнього запису. Живий перегляд `docs/domeinen/ontwerp/vlasni-domeny-perehliad.html` перезібрано й перевірено через file:// на 390 і 1440 (додати, змінити на місці, видалити й застосувати через форму; без помилок консолі й запитів назовні). Виправлено складання перегляду: «$&» у зібраному коді розгорталося під час вбудовування (тепер заміна функцією). Повне `NODE_ENV=production npm run build` — гаразд. Широке порівняння: 232 тестів, зелених 176, червоних 56, нових червоних: 0.
- Не перевірено: справжній телефон і Safari/iOS (лише емуляція Chromium), читач екрана наживо, справжні постачальники DNS (лише макет і заглушка).

## 5. Де зупинились / Наступний крок

- Зупинились: Віха 3 завершена (3.1–3.6); з Віхи 4 надіслано 4.1–4.10, 4.11 (редизайн сторінки «Власні домени» за прототипом власника: зведення, пошук і фільтри, компактні картки, стани словами з порадою, таблиця записів) і 4.12 (форма запису замість рядка, за зразком Cloudflare). Усе за прапорцем `eigen-domeinen-v1` (вимкнено). Відкрите: знаки TransIP, deSEC, NIC.UA, adm.tools — поки лише назва; додавання домену на сервері — Віха 6; коментар до запису й видалення останнього запису пари — лише зі зміною сервера (див. 4Б.15).
- Наступний крок: власник порівнює `docs/domeinen/ontwerp/vergelijking-*.png` і нові знімки `dns-*` та дає зауваги; далі — Віха 5 (поштовий контур власного домену). Пункт меню `domeinen` у `shared/menu-model.ts` — у Вісі 6.
- Відкрите рішення для Віхи 3: як безпечно підтвердити видачу `DEK` для конверта прямого ключа на власному домені (див. 4А.6); перевірка всього входу в справжньому браузері на тестовій машині.
- Відкладено, записано як наступний крок після Віхи 3: підкоманда `eigen-domeinen-inrichten` у `deploy/installeer-app.sh` для Caddy (`on_demand_tls { ask http://127.0.0.1:8080/api/_intern/tls-toestaan }`, маршрути `:80`/`:443` з `tls { on_demand }` → `reverse_proxy 127.0.0.1:8080`, резервна копія й `caddy validate`). Тут Caddy немає, перевіряти треба на тестовій машині.
- Окремо: перевірити ізоляцію рядків під роллю `mijnruimte_app` на PostgreSQL 18 і заново укласти матрицю наскрізних випробувань замість втраченої `TEST_INFRA.md`.
