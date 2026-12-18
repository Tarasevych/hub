# Стан виправлення 16 вразливостей безпеки (SAST-16)

## Базова версія та гілка
- **Жива версія на сайті (`hub.tarasevych.com/api/version`):** `20261216-121259`, коміт `43099fe071b7c4364820a41782efd35fe95c1015` (`fix(TELEGRAM-010): виправлено колонки app.feature_flags у міграції 0386`).
- **Стан `origin/voornaamst`:** `fadd14b6` (відхилена від живого коміту, однак усі 10 цільових файлів мали 0 відмінностей між `43099fe0` і `origin/voornaamst`).
- **Робоча гілка:** `beveiliging/sast-16-20261218-233600`, створена безпосередньо від живого коміту `43099fe0`.
- **Коміти виправлень:**
  - P0 (#1–#4): `f0f32e22`
  - P1 (#5–#8): `a01b1f89`
  - P2 (#9–#16): `c595a453`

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
   - *Зміни:* додано перевірку `auth.user.status !== 'approved'` (403 `ACCOUNT_NOT_APPROVED`); `codewoordZetten` скидає `loginSessies: {}` при зміні кодового слова; `codewoordLoginVastleggen` виконує атомарний `jsonb_set` із `||`; у `production` без `CODEWOORD_PEPER` викидається помилка `CODEWOORD_PEPER_ONTBREEKT`.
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
- **Тести безпеки SAST-16 (`p0`, `p1`, `p2`):** 52 перевірки з 52 пройдено успішно (включно з прогоном із розпакованого архіву).
- **Повна виробнича збірка з розпакованого архіву (`git archive HEAD` → `NODE_ENV=production npm run build`):** успішно, включно з `scripts/plaatsing-controle.mjs` (перевірка накладання), `scripts/stap-op-register-controle.mjs`, `vite build`, `scripts/tech-bundels-controle.mjs`, `scripts/bouw-extensie.mjs` і `npm run build:server`.
- **Перевірка в Chrome на робочому вузлі:** встановлено Google Chrome 157.0.8103.78, однак автономний запуск `--headless=new --dump-dom` без живого сервера й БД завершився за таймаутом; інтерактивну перевірку всіх сценаріїв у Chrome потрібно виконати на тестовому середовищі з PostgreSQL перед випуском.

## Відомі обмеження та наступні кроки перед випуском
1. **Резервна копія на `R:\`:** на цьому робочому вузлі немає дисків `T:\` та `R:\` ПК користувача; резервну копію поточної версії на `R:\` слід створити на ПК `T` перед розгортанням.
2. **Інтерактивна перевірка в живому Chrome із PostgreSQL:** на робочому вузлі немає запущеного сервера PostgreSQL, тому інтеграційні сценарії входу з живою БД і зовнішніми OAuth-провайдерами (passkey, Google, Microsoft, GitHub, Telegram, кодове слово, handoff, імперсонація, PAT) потрібно додатково прогнати на тестовому середовищі з БД перед фінальним випуском.
3. **Підпис та затвердження випуску:** архів випуску підписує власник на ПК `T`, а встановлення затверджується через `admin.tarasevych.com/updates` власним passkey.
