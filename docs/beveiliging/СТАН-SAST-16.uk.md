# Стан виправлення 16 вразливостей безпеки (SAST-16)

## Базова версія та гілка
- **Жива версія на сайті (`hub.tarasevych.com/api/version`):** `20261216-121259`, коміт `43099fe071b7c4364820a41782efd35fe95c1015` (`fix(TELEGRAM-010): виправлено колонки app.feature_flags у міграції 0386`).
- **Стан `origin/voornaamst`:** `fadd14b6` (відхилена від живого коміту, однак усі 10 цільових файлів мали 0 відмінностей між `43099fe0` і `origin/voornaamst`).
- **Робоча гілка:** `beveiliging/sast-16-20261218-233600`, створена безпосередньо від живого коміту `43099fe0`.
- **Коміти виправлень:**
  - P0 (#1–#4): `f0f32e22`
  - P1 (#5–#8): `a01b1f89`
  - P2 (#9–#16): `c595a453`
  - Раунд 1 незалежного аудиту (8 зауважень): `dfac8ad5`
  - Раунд 2 незалежного аудиту (isTrustedProxyIp + 9 регресій): `b55efa0c48ccfc6666a20ead034a36b4a2a2910b`

## Перелік усіх 16 виправлень

### Група P0 — Критичні (блокери випуску)
1. **Обхід абсолютного TTL сесії, підміна `authenticatedAt` та підробка `authMethod` у передачі сесії** (`backend/eigenaar-sessie-overdracht.ts`).
   - *Зміни:* у `service_handoffs` зберігаються `sourceAuthenticatedAt`, `sourceAbsoluteExpiresAt` і `sourceAuthMethod` вихідної сесії; у `redeem` вони успадковуються без продовження TTL (також для `owner_tab_sessions_v1`), перевіряється `raw.status === 'approved'` для всіх служб, крім `identity`, а `Max-Age` cookie обмежено залишком TTL.
   - *Тест:* `tests/eenheid/beveiliging-sast16-p0.test.ts` (відтворено продовження TTL, прострочену сесію 410, зміну статусу на `pending` 401).
2. **Надмірне розкриття даних (`...raw`) у відповіді Handoff Redeem** (`backend/eigenaar-sessie-overdracht.ts`).
   - *Зміни:* спред `...raw` замінено на явний перелік дозволених полів `publicUser` (`id`, `email`, `name`, `role`, `status`).
   - *Тест:* `tests/eenheid/beveiliging-sast16-p0.test.ts` (перевірено відсутність `passwordHash`, `entitlements`, `secretNote` у відповіді).
3. **Вразливість Microsoft nOAuth та припущення верифікації публічного email GitHub** (`backend/aanmeld-koppel.ts`).
   - *Зміни:* для Microsoft переведено перевірку `xms_edov` у режим fail-closed (особисті акаунти `consumers` зберігають виняток за `MS_CONSUMERS_TID`, організаційні tenant без `xms_edov` отримують `emailVerified = false`); для GitHub статус `verified` завжди звіряється через `/user/emails`.
   - *Тест:* `tests/eenheid/beveiliging-sast16-p0.test.ts` (відтворено атаку з непідтвердженим email GitHub і org-tenant Microsoft без `xms_edov`, перевірено легітимні випадки).
4. **Обхід обмеження частоти за IP через підміну `X-Forwarded-For`** (`backend/aanmelden-methoden.ts`).
   - *Зміни:* `ipVan` довіряє заголовкам `cf-connecting-ip` або найправішому IP із `x-forwarded-for` лише тоді, коли `sourceIp` належить до `TRUSTED_PROXY_IPS` (loopback); інакше використовується безпосередній `sourceIp`.
   - *Тест:* `tests/eenheid/beveiliging-sast16-p0.test.ts` (недовірений `sourceIp`, довірений проксі з ланцюжком XFF, `cf-connecting-ip`).

### Група P1 — Високий пріоритет
5. **Відсутність перевірки `status === 'approved'` у `POST /api/owner/session/codewoord`, застарілі `loginSessies`, стан гонитви та перець** (`backend/codewoord.ts`).
   - *Зміни:* додано перевірку `auth.user.status !== 'approved'` (403 `ACCOUNT_NOT_APPROVED`); `codewoordZetten` скидає `loginSessies: {}` при зміні кодового слова; `codewoordLoginVastleggen` виконує атомарний `jsonb_set` із очищенням прострочених (>30 діб) та обмеженням до 40 найсвіжіших записів; `CODEWOORD_PEPER` узгоджено обрізається через `.trim()` у `peperActief()` і `materiaal()`, підтримує безпечну міграцію legacy-хешів (`peperVersie: 0 → 1`) з попередженням у `production` та суворий opt-in режим `CODEWOORD_PEPER_VEREIST=1` (`CODEWOORD_PEPER_ONTBREEKT`).
   - *Тест:* `tests/eenheid/beveiliging-sast16-p1.test.ts`.
6. **Відсутність сильного підтвердження (step-up) при випуску довгострокових токенів API (PAT)** (`backend/api-platform-tokens.ts`).
   - *Зміни:* перед створенням токена у `POST /api/owner/api-platform/tokens/create` викликається `gevoelig(auth)` із `backend/api-platform-kluis.ts`, із записом відмови в аудит.
   - *Тест:* `tests/eenheid/beveiliging-sast16-p1.test.ts` (перевірено відмову 403 без свіжого підтвердження).
7. **Збереження доступу до журналу імперсонації після відкликання прав і відсутність перевірки цілі в `lopend()`** (`backend/impersonatie.ts`, `backend/impersonatie-routes.ts`).
   - *Зміни:* `POST /api/impersonatie/journaal` передає `tab(b)`; у `sessieJournaal` для доступу до чужого журналу викликається `vereisTech(u, tab)`; у `lopend()` перевіряються поточний статус (`approved`), `deletedAt` і роль власника для цільового користувача.
   - *Тест:* `tests/eenheid/beveiliging-sast16-p1.test.ts`.
8. **Обрізання вибірки `limit: 100` — обхід лімітів `MAX_ITEMS = 120` і `MAX_LIVE = 8`** (`backend/api-platform-kluis.ts`, `backend/api-platform-tokens.ts`).
   - *Зміни:* `apiPlatformVaultItems`, `apiPlatformVaultCount`, `apiPlatformTokensForOwner` та `apiPlatformLiveTokenCount` переведено на прямі SQL-запити (`COUNT(*)`, `ORDER BY`, `LIMIT MAX_ITEMS + 50` / `LIMIT 500`).
   - *Тест:* `tests/eenheid/beveiliging-sast16-p1.test.ts`.

### Група P2 — Зміцнення безпеки
9. **Передчасний запис OAuth-токенів до перевірки прав та обхід прапорця реєстрації** (`backend/aanmelden-methoden.ts`).
   - *Зміни:* в `externTerugVoor` і `POST /api/aanmelden/extern/voltooien` додано перевірку `isAanbiederVoorGebruikers(aanbieder)`, перевірку `slimActief` для `actie === 'nieuw'`, а побічні записи (`koppelingVoorProfielBewaren`, `indexeerProfielSignalen`, `raaktProfielActief`) перенесено після успішного `afronden()`.
   - *Тест:* `tests/eenheid/beveiliging-sast16-p2.test.ts`.
10. **Передчасне списання одноразового `state` / `uitdagingId` до перевірки прив'язки браузера чи сесії** (`backend/aanmelden-methoden.ts`, `backend/github-oauth.ts`, `backend/github-koppeling-opslag.ts`).
    - *Зміни:* у всіх 5 точках (`passkey/voltooien`, `wachtwoord/voltooien`, `extern/voltooien`, `externTerugVoor`, `oauthTerugkeer`) спершу виконується перегляд без видалення (`uitdagingInzien`, `externKeuzeInzien`, `stateInzien`) та перевірка прив'язки, і лише потім — атомарне списання.
    - *Тест:* `tests/eenheid/beveiliging-sast16-p2.test.ts`.
11. **Захардкоджений запасний ключ шифрування та нестроге декодування Base64 у `vaultKey`** (`backend/aanmelden-methoden.ts`, `backend/api-platform-kluis.ts`).
    - *Зміни:* захардкоджений ключ у `externKeuzeSleutel` замінено на випадковий ключ процесу (`devEphemeralKey`), у `production` і `staging` без `SESSION_SECRET` викидається помилка; у `vaultKey` додано строгу перевірку `STRICT_B64_32_RE`.
    - *Тест:* `tests/eenheid/beveiliging-sast16-p2.test.ts`.
12. **Кеш захисту від повтору Telegram лише в пам'яті та дозвіл `meervoudig: true`** (`backend/aanmeld-koppel.ts`).
    - *Зміни:* `neemTelegramHashIn` перенесено в PostgreSQL (`INSERT INTO app.records ('aanmeld_tg_replay_v1', ...) ON CONFLICT DO NOTHING RETURNING id`); у `/vnext/start` заборонено `meervoudig` для `telegram`.
    - *Тест:* `tests/eenheid/beveiliging-sast16-p2.test.ts`.
13. **Ризик Stored XSS через `data:image/svg+xml` та неекранований `aanbieder` у `Location`** (`backend/geheimen.ts`, `backend/aanmeld-koppel.ts`).
    - *Зміни:* `svg+xml` виключено з `fotoVeilig`; параметр `aanbieder` перед підстановкою в `Location` валідується регулярним виразом і кодується через `encodeURIComponent`.
    - *Тест:* `tests/eenheid/beveiliging-sast16-p2.test.ts`.
14. **Відсутність перевірки `host` у GitHub OAuth `redirect_uri` та невідкликаний токен при відв'язці** (`backend/github-oauth.ts`, `backend/aanmeld-koppel.ts`).
    - *Зміни:* додано перелік дозволених доменів `TOEGESTANE_HOSTS` із `SERVICE_HOSTS` у `callbackUrlVoor` та `oauthStarten`; при відв'язці GitHub із `aanmelden-en-code` викликається `oauthOntkoppelen`.
    - *Тест:* `tests/eenheid/beveiliging-sast16-p2.test.ts`.
15. **Розкриття `backupPath`, відкритий текст у резервній копії при видаленні, застарілий кеш при перейменуванні та неповна перевірка власника на `/vnext/sleutels`** (`backend/api-platform-kluis.ts`, `backend/aanmeld-koppel.ts`).
    - *Зміни:* у `vault/:id/rename` додано `kluisCacheWissen()`; у `vault/:id/delete` прибрано розшифрування секрету для резервної копії (зберігається лише зашифрований `envelope`) і прибрано `backupPath` із відповіді та аудиту; на `/vnext/sleutels` додано перевірку `auth.service` (`admin`/`identity`) та `isOwnerEmail(auth.user.email)`.
    - *Тест:* `tests/eenheid/beveiliging-sast16-p2.test.ts`.
16. **Обрізання тексту до маскування секретів у `schoonTekst`** (`backend/api-platform-tokens.ts`).
    - *Зміни:* `maskeerGeheimen(...)` виконується до `.slice(0, max)`.
    - *Тест:* `tests/eenheid/beveiliging-sast16-p2.test.ts`.

## Результати перевірок
- **Типізація сервера (`npm run typecheck:server`):** 0 помилок.
- **Тести безпеки SAST-16 (`p0`, `p1`, `p2`, `auditor`):** 78 перевірок із 78 пройдено успішно (21 P0 + 14 P1 + 17 P2 + 26 аудиторських; `TOTAL_EXIT_CODE=0`).
- **Повна виробнича збірка з розпакованого архіву (`git archive HEAD` → `NODE_ENV=production npm run build`):** успішно, включно з `scripts/plaatsing-controle.mjs` (перевірка накладання), `scripts/stap-op-register-controle.mjs`, `vite build`, `scripts/tech-bundels-controle.mjs`, `scripts/bouw-extensie.mjs` і `npm run build:server`.
- **Перевірка в Chrome на робочому вузлі:** встановлено Google Chrome 157.0.8103.78, однак автономний запуск `--headless=new --dump-dom` без живого сервера й БД завершився за таймаутом; інтерактивну перевірку всіх сценаріїв у Chrome потрібно виконати на тестовому середовищі з PostgreSQL перед випуском.

## Відомі обмеження та наступні кроки перед випуском
1. **Резервна копія на `R:\`:** на цьому робочому вузлі немає дисків `T:\` та `R:\` ПК користувача; резервну копію поточної версії на `R:\` слід створити на ПК `T` перед розгортанням.
2. **Інтерактивна перевірка в живому Chrome із PostgreSQL:** на робочому вузлі немає запущеного сервера PostgreSQL, тому інтеграційні сценарії входу з живою БД і зовнішніми OAuth-провайдерами (passkey, Google, Microsoft, GitHub, Telegram, кодове слово, handoff, імперсонація, PAT) потрібно додатково прогнати на тестовому середовищі з БД перед фінальним випуском.
3. **Підпис та затвердження випуску:** архів випуску підписує власник на ПК `T`, а встановлення затверджується через `admin.tarasevych.com/updates` власним passkey.


## Закриття 8 зауважень незалежного аудитора (Етап 2)
1. **`CODEWOORD_PEPER` (`backend/codewoord.ts`):**
   - *Стан на живому сервері:* доступні інструменти читання не мають доступу до `/etc/mijn-ruimte/*.env`; у `deploy/Д-безпека-облікового-запису.uk.md:31` прямо зазначено, що `CODEWOORD_PEPER` може бути порожнім.
   - *Виправлення:* прибрано безумовне блокування входу без `CODEWOORD_PEPER` (залишено попередження в лог та opt-in `CODEWOORD_PEPER_VEREIST=1`); додано поле `peperVersie` (0/відсутнє = legacy без перцю, 1 = з перцем) і прозору міграцію legacy-хешів на `peperVersie: 1` при успішному вході після ввімкнення `CODEWOORD_PEPER`.
2. **`TRUSTED_PROXY_IPS` (`backend/aanmelden-methoden.ts`):**
   - *Продакшн-топологія:* за `deploy/cloudflared-config.yml`, `deploy/mijn-ruimte.service` та `server/start.ts:186–261`, `cloudflared` підключається на `127.0.0.1:8080`, а `buildEvent` записує реальний IP із `cf-connecting-ip` у `sourceIp`.
   - *Виправлення:* додано `isTrustedProxyIp` із підтримкою loopback за замовчуванням та змінної `process.env.TRUSTED_PROXY_IPS` (точні IP та IPv4 CIDR через кому, напр. Docker-міст `172.18.0.0/16`).
3. **Сумісність фронтенду зі step-up для PAT (`src/ApiPlatformWeergave.tsx`, `shared/stap-op-acties.ts`, `shared/stap-op-beschrijving.ts`):**
   - `src/platform/client.ts:424` автоматично перехоплює `403 STEP_UP_STRONG_REQUIRED`, відкриває внутрішньосторінкове вікно `BevestigToegang` і повторює POST після підтвердження.
   - Додано явне правило `/api-platform/tokens/create` у `shared/stap-op-acties.ts` (`'onbekend'` — ніколи не запам’ятовується на 12 год), двомовний опис uk+nl у `shared/stap-op-beschrijving.ts`, і виведення точного тексту помилки через `foutTekst` у `src/ApiPlatformWeergave.tsx`.
4. **Бекап при видаленні секрету (`backend/kluis-reservekopie.ts`, `backend/api-platform-kluis.ts`):**
   - Перевірено `maakKluisReservekopie` (рядки 134–144): приймає `plaintext: null` без помилок і шифрує `envelope` ключем age. Додано тест із викликом реальної `maakKluisReservekopie` та маршруту `vault/:id/delete` без заглушок бекапу (перевірено створення `.json.age`, статус 200 і відсутність `backupPath`).
5. **Доступ жертви до журналу імперсонації (`backend/impersonatie.ts`, `backend/impersonatie-routes.ts`):**
   - Підтверджено і перевірено тестом через реальний `impersonatieRoutes` (`POST /api/impersonatie/journaal` з передачею `tab(b)`): `vereisTech` вимагається лише при `v.doel_id !== u.id`; жертва (`doel_id === u.id`) отримує 200 без техпрофілю, а колишній адміністратор без техпрофілю — 403.
6. **Handoff `retiredAt`, `stand.updatedAt` та обмеження `Max-Age` (`backend/eigenaar-sessie-overdracht.ts`):**
   - Додано явні тести у `beveiliging-sast16-auditor.test.ts`: `retiredAt > 0` → 401, `stand.updatedAt >= createdAt` → 401, `Set-Cookie Max-Age` обмежено залишком `absoluteExpiresAt - now`.
7. **Очищення `aanmeld_tg_replay_v1` та аудит TOCTOU для 5 точок списання:**
   - У `neemTelegramHashIn` (`backend/aanmeld-koppel.ts`) додано `DELETE FROM app.records WHERE tbl = 'aanmeld_tg_replay_v1' AND COALESCE((data->>'verlooptOp')::bigint, 0) < $1`.
   - У `stateVerbruiken` (`backend/github-koppeling-opslag.ts`) виявлено неатомарну пару `db.list` + `db.delete` і замінено на атомарний `db.takeOne` (`DELETE ... RETURNING`). Інші 4 точки в `aanmelden-methoden.ts` уже використовують атомарний `UPDATE ... WHERE gebruikt_op IS NULL / gebruiktOp = 0 RETURNING`.
8. **Чесний аудит тестів:**
   - У `beveiliging-sast16-p1.test.ts` (#6) виявлено й виправлено слабкий тест: раніше використовував `OWNER_EMAILS` і `service: 'admin'`, отримуючи 403 ще на `ownerGate`; тепер використовує `OWNER_EMAIL` і `service: 'api'` і перевіряє саме `STEP_UP_*`.
   - Усі тести ганялися без живого PostgreSQL (із підміною `pg.Pool.prototype.query`, `db.*` та `globalThis.fetch`), за винятком чистих функцій (`ipVan`, `isTrustedProxyIp`, `vaultKey`, `externKeuzeSleutel`, `fotoVeilig`, `callbackUrlVoor`, `schoonTekst`, `actieVoorPad`, `beschrijfStapOp`) та реальної `maakKluisReservekopie` (запис реального файлу `.json.age` на диск).

## Закриття зауважень раунду 2 незалежного аудиту

1. **Три відсутні файли додано в пакет доказів повністю:**
   - `src/platform/client.ts` (рядки 422–431): перехоплення `403 STEP_UP_REQUIRED` / `STEP_UP_STRONG_REQUIRED`, виклик `stapOpVragen(...)` (відкриває `BevestigToegang`) та одноразове повторення вихідного `POST` після підтвердження.
   - `backend/kluis-reservekopie.ts` (рядки 134–144): з’ясовано причину `[beheer-journaal] LOGREGEL MISLUKT (owner.kluis.backup.created): Cannot read properties of undefined (reading 'id')` — це був артефакт тестового моку `pg.Pool.prototype.query`, який не повертав рядок `{ id, seq, hash }` для `SELECT id, seq, hash FROM app.audit_toevoegen(...)` (`server/platform/audit.ts:110`); у реальному PostgreSQL функція завжди повертає рядок. Мок виправлено, помилка з логів зникла.
   - `server/platform/db.ts` (рядки 343–356): підтверджено, що `db.takeOne` виконує один атомарний SQL-оператор `DELETE FROM app.records WHERE (tbl, id) = (SELECT tbl, id FROM app.records WHERE tbl = $1 AND data @> $2::jsonb ORDER BY seq LIMIT 1 FOR UPDATE SKIP LOCKED) RETURNING id, data, owner_id`.
2. **Критичний баг у `isTrustedProxyIp` (`backend/aanmelden-methoden.ts`):**
   - Заборонено порожній або нечисловий префікс (`"172.18.0.0/"`), зайві сегменти (`"172.18.0.0/16/abc"`) та `/0` (`"0.0.0.0/0"`) через сувору перевірку `parts.length === 2 && /^\d{1,2}$/.test(parts[1])` і діапазон `bits >= 1 && bits <= 32`.
   - Запроваджено симетричну нормалізацію `::ffff:` з обох боків порівняння (як для точних IP, так і для CIDR).
   - Додано явні перевірки в `beveiliging-sast16-auditor.test.ts`.
3. **Усі 9 регресій і недоробок виправлено:**
   - `src/ApiPlatformWeergave.tsx`: замінено `caught instanceof Error ? caught.message : ''` на `apiFout(caught)` та додано `lang` у залежності `useCallback`.
   - `tests/eenheid/beveiliging-sast16-p2.test.ts`: шпигун тесту `#10a` переведено з `db.delete` на `db.takeOne`; неіснуюче поле `startTransactie` у моках замінено на `start`.
   - `backend/codewoord.ts`: узгоджено `.trim()` у `peperActief()` і `materiaal()`; у `codewoordLoginVastleggen` повернено очищення прострочених (>30 діб) та обмеження до 40 найсвіжіших записів `loginSessies` всередині одного атомарного SQL `UPDATE`.
   - `backend/aanmelden-methoden.ts`: прибрано подвійний виклик `koppelingVoorProfielBewaren` для `actie === 'nieuw'` + GitHub `aanmelden-en-code` + `approved`.
   - `backend/aanmeld-koppel.ts`: уніфіковано перевірку власника на `/vnext/aanbieders/:id/beleid` — додано `!isOwnerEmail(auth.user.email)`.
   - `backend/eigenaar-sessie-overdracht.ts`: у гілці `reused: true` застосовано той самий `toPublicUser` allowlist полів, що й у Redeem.
   - `docs/beveiliging/СТАН-SAST-16.uk.md`: актуалізовано опис `CODEWOORD_PEPER` та кількість перевірок (78 із 78).
