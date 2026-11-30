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
| 3.3 Прямий ключ доступу для `rp.id` власного домену з конвертом `omslag1.` у `Sleutelkluis` | `backend/eigen-domein-sleutel.ts`, `server/start.ts`, `tests/eenheid/domein-001-sleutel.test.ts` | серверна частина готова за прапорцем, 32/32; клієнтська частина — разом із застосунком на власному домені |
| 3.4 Підтвердження входу на `id.tarasevych.com/toegang?domein_overdracht=…` | `src/domeinen/eigen-domein-overdracht.ts`, `src/domeinen/EigenDomeinOverdracht.tsx`, `src/App.tsx`, `tests/eenheid/domein-001-overdracht.test.ts` | готово, 24/24; у справжньому браузері не перевірено |
| 3.5 Застосунок на власному домені замість 421: міст `/api/*`, сеанс власного домену в `ownerRequireAnchor`, «Вийти» | `backend/eigen-domein-brug.ts`, `backend/index.ts`, `server/start.ts`, `backend/eigen-domein-aanmelden.ts`, `tests/eenheid/domein-001-brug.test.ts` | серверна частина готова за прапорцем, 48/48 |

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

## 5. Де зупинились / Наступний крок

- Зупинились: частини 3.1–3.4 і серверна частина 3.5 надіслані на GitHub, усе за прапорцем `eigen-domeinen-v1` (вимкнено).
- Наступний крок: клієнтська частина — кнопка «Увійти» на власному домені (`GET /api/owner/domeinen/aanmelden/start`), вхід і додавання прямого ключа доступу 3.3, фільтр `rp_id` на сторінках `tarasevych.com`.
- Відкладено, записано як наступний крок після Віхи 3: підкоманда `eigen-domeinen-inrichten` у `deploy/installeer-app.sh` для Caddy (`on_demand_tls { ask http://127.0.0.1:8080/api/_intern/tls-toestaan }`, маршрути `:80`/`:443` з `tls { on_demand }` → `reverse_proxy 127.0.0.1:8080`, резервна копія й `caddy validate`). Тут Caddy немає, перевіряти треба на тестовій машині.
- Окремо: перевірити ізоляцію рядків під роллю `mijnruimte_app` на PostgreSQL 18 і заново укласти матрицю наскрізних випробувань замість втраченої `TEST_INFRA.md`.
