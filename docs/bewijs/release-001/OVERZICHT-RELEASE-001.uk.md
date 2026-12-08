# Путівник випуску `RELEASE-001`: що є що, перебіг розробки, аудит швидкодії та докази

Цей документ пояснює **що є що** у випуску `RELEASE-001` екосистеми **«Мій простір · Mijn Ruimte»**: навіщо зроблено кожну зміну, де лежать вихідні коди, міграції, тимчасові файли, скрипти аудиту, візуальні докази «До / Після», рішення власника та автоматизовані перевірки.

---

## 1. Загальний зміст випуску `RELEASE-001`

Випуск поєднує **два великі етапи** роботи над єдиною екосистемою на базі живої версії сервера `20261205-202146` (`18ac166c81a17124997c25985b7d5eae89291a29`):

1. **Хвилі 0–7 інтеграції екосистеми (`HYGIENE-001` .. `KLIMOP-ECO-001`):**
   - **Хвиля 0 (`HYGIENE-001`):** синхронізація локального клона та дзеркала `bron` із живою основою, увімкнення захисту гілок, перенесення напрацювань супутніх проєктів (`extension/bewaker.js`, `shared/ai-toegang.ts`, `shared/mail-acties.ts`), фіксація `verwijzingen/` і правило `B-033`.
   - **Хвиля 1 (`KERN-GRAF-001`, міграція `0362`):** розширення `DEELBARE_DIENSTEN` до **13 служб**, URI-граф `mr://`, таблиця `app.ecosysteem_koppelingen` під `ENABLE + FORCE ROW LEVEL SECURITY`, транзакційна обгортка `inLade` і панель `GekoppeldeMiddelenBalk` у 9 службах.
   - **Хвиля 2 (`TAKEN-FED-001`, міграція `0363`):** федерація **8 сховищ завдань** (`bord`, `geheugen`, `notities`, `crm`, `afstemming`, `github`, `agenda`, `nahaduvannya`) на `/taken` та безпечна SHA-256 синхронізація `NAHADUVANNYA.md` через `scripts/nahaduvannya-sync.mjs` і `deploy/agent/agent.mjs` із фільтром секретів.
   - **Хвиля 3 (`VERRIJK-001`, міграція `0364`):** конвеєр `Пошта → Хмара → CRM → Календар / Завдання` (`207 SLEUTELKLUIS_GESLOTEN` при заблокованій Sleutelkluis), `360°`-досьє CRM (`KlantDossier360.tsx`), живе дерево WebDAV/S3 (`WebdavEnTaken.tsx`), міст `MQTT / Zigbee2MQTT`, некритичні правила Дому без `KRITIEKE_SOORTEN` і потік `GitHub ↔ Звірка ↔ Пам’ять`.
   - **Хвиля 4 (`ZOEK-KENNIS-001`, міграція `0365`):** повносервісний пошук по всіх службах (`ZOEK_BRONNEN`), нуль-знаннєвий оперативний індекс DEK у сесії (`backend/zoek-sleutelkluis-index.ts` із негайним очищенням RAM при блокуванні Sleutelkluis) і гібридний RRF + `pgvector` пошук у побічній таблиці `app.zoek_vectoren` під `FORCE RLS`.
   - **Хвилі 5–6 (`TOEGANG-BUS-001`, `KLIMOP-ECO-001`, міграції `0366`–`0367`):** розширений `MCP v2` (назви ≤ 64 символів), `OAuth 2.1 + PKCE (S256)`, `/api/v1` із прив’язкою до `prive`, `Idempotency-Key` і безумовною забороною 4 небезпечних областей (`site.deploy`, `source.write`, `vault.write`, `device.command`), транзакційна шина подій, `HMAC-SHA256` вебвиклики та конструктор потоків `WerkstromenBouwer` із `noodstop`, обмеженням глибини `diepte < 5` і пасивною звіркою «Плюща».
   - **Хвиля 7 (`RELEASE-001`):** зведення спільних файлів (`migrations/rechten.sql`, `MELDINGEN-REGISTER-001`, `server/cron.ts`, `src/App.tsx`), узгодження `orchestratie/geinstalleerd.json` із живою основою `20261205-202146` та інтеграційне приймальне тестування на PostgreSQL 18.6.
2. **Хвиля 8 (12-пунктний аудит швидкодії, усунення дублювання шарів та єдина UI-архітектура за анкетою власника):**
   - Після скарги власника на гальмування й конфлікт старих та нових шарів проведено **живий аудит у Chromium + PostgreSQL 18.6** за 16 сценаріями (`commit afde75b8`), створено інтерактивну карту аудиту, отримано затвердження власника по всіх 12 пунктах (`beslissingen-eigenaar.uk.md`) та реалізовано оптимізацію в хвилях `R1–R5` (`10e24189`, `815d6877`, `d9bc2b77`).

---

## 2. Путівник «Що є що» на GitHub

### 2.1. Гілки та випуски (Releases)

| Назва в `Tarasevych/hub` | Призначення («що є що») |
| --- | --- |
| `feature/release-001-20261207-021000` | Основна гілка розробки `RELEASE-001`: містить усі 37+ комітів від базового `18ac166c`, повний код, міграції `0362–0367`, тести, досьє `TRACE-001` та докази в `docs/bewijs/release-001/`. |
| `artefact/release-001-20261207` | Гілка-артефакт із **сирими покадровими записами екрана** Chrome CDP `Page.startScreencast` (`screencasts-voor-afde75b8.tar.gz` та `screencasts-na-release001.tar.gz`, телеметрія та відповіді власника). Винесена окремо, щоб пакет оновлення не перевищив ліміт GitHub 100 МіБ на один файл. |
| `release/release-001-<VERSIE>` | Публікаційна гілка протоколу `B-031`, з якої робочий процес `.github/workflows/uitgave-publiceren.yml` створює офіційний GitHub Release із ресурсами `.tar.gz`, `.tar.gz.sha256` та `-antigravity-overdracht.zip`. |

### 2.2. Каталог доказів та тимчасових файлів (`docs/bewijs/release-001/`)

| Шлях | Що це і навіщо збережено |
| --- | --- |
| `OVERZICHT-RELEASE-001.uk.md` / `.nl.md` | Головний путівник випуску українською та нідерландською мовами. |
| `TIJDELIJKE-BESTANDEN-MANIFEST.json` | Машиночитний реєстр усіх тимчасових файлів і архівів із точними розмірами (у байтах) та контрольними сумами `SHA-256`. |
| `beslissingen-eigenaar.uk.md` / `.json` | Усі 12 затверджених рішень та коментарів власника з інтерактивної карти аудиту (оригінальна чернетка — `ontwerp-keuzes-concept.json`). |
| `audit-data-voor.json` | Повна мережева, таймінгова й шарова телеметрія Chrome CDP **ДО** оптимізації (`afde75b8`, `6 020` HTTP-запитів у 16 сценаріях, `47` OFREP, `38` помилок). |
| `audit-data-na.json` | Повна телеметрія **ПІСЛЯ** оптимізації (`9b7ad28d`, `3 175` HTTP-запитів у тих самих 16 сценаріях, `-47,3%`, `0` OFREP, `0` помилок + 17-й сценарій глобальної згоди cookie й `?lang=`). |
| `frames-voor/` (47 файлів `.jpg`) | Ключові скріншоти **ДО** оптимізації для кожного сценарію (початковий кадр, момент накладання шарів, усталений стан). |
| `frames-na/` (47 файлів `.jpg`) | Ключові скріншоти **ПІСЛЯ** оптимізації для візуального порівняння «До / Після» без втрати функціоналу. |
| `harnas/run-live-audit.ts` | Вихідний скрипт живого Playwright + CDP аудиту (17 сценаріїв, перехоплення OFREP/flags/bootstrap, вимірювання `CLS`, `FCP`, мутацій DOM і `Event Loop delay`). |
| `harnas/server.mjs` та `harnas/index.html` | Локальний веб-портал візуального порівняння «До / Після» та інтерактивної анкети рішень власника. |
| `testresultaten-release-001.json` | Структурований звіт результатів тестування формату `uitrol-manifest` v2 (включений також усередину архіву як `TESTRESULTATEN`). |

### 2.3. Оркестрація та верифікація випуску (`orchestratie/`)

- `orchestratie/ontwikkelarchieven/RELEASE-001.json` — офіційне досьє `TRACE-001` (завдання, хронологія, архітектурні рішення, `risicoUitleg` для `SEC-PAKKET-001`, перевірки, обмеження). Перевіряється сервером побайтно за `SHA-256` і `BRON-COMMIT` перед завантаженням оновлення.
- `orchestratie/uitrol-manifesten/RELEASE-001.json` — двомовний опис випуску для сторінки «Оновлення» та перелік усіх 12 нових прапорців `0362–0367`.
- `orchestratie/bijdragen/RELEASE-001/` — облік авторства `BIJDRAGE-001` (людський автор + ШІ-моделі та коміти кожного етапу).
- `orchestratie/taken/RELEASE-001.json` — картка задачі (`staat`, `basisCommit`, `releaseVersie`, `releaseSha256`).

### 2.4. Ключові зміни в коді (`migrations/`, `server/`, `backend/`, `src/`, `shared/`)

- **Міграції (`migrations/0362`..`0367` + `migrations/rechten.sql`):** 6 повторостійких SQL-міграцій із 12 прапорцями (усі типово вимкнені: `aan=false, standaard=false` за `VLAG-001`), доповненням метаданих `VLAG-002` (залежності, конфлікти, застарівання) та суворими політиками `ENABLE + FORCE ROW LEVEL SECURITY`.
- **Продуктивність і фонові процеси:**
  - Єдина гідратація прапорців на старті (`bootstrap` у `index.html` + `/api/owner/session/bootstrap`) і локальна ОФРЕП-оцінка на клієнті — прибрала **47 паралельних OFREP-викликів** і **15× `POST /api/flags`** на старті/навігації.
  - Поділ важких бандлів (`manualChunks`) і безперезавантажне оновлення `?lang=` через `history.replaceState` у `canonical-service.js`.
  - Окремий робочий потік `server/achtergrond-werker.ts` (worker thread) для важких фонових синхронізацій замість блокування основного `Event Loop` HTTP-сервера.
  - Поодинкова дедуплікація в клієнті (`d9bc2b77`): очікування `{ aan, klaar }` у `ToegangslaagWeergave.tsx` без монтажу старого шару, `loadInFlightRef` + 3 с кеш у `CanoniekAccountMenu.tsx`, 12 с SWR + злиття паралельних викликів у `werkblad/blokken/api.ts`, спільний SSE-підписник у `apparaat-bevestiging/Luisteraar.tsx`.
- **Єдина UI-архітектура (за 12 рішеннями власника):**
  - Спільний React-портал `src/gedeeld/LaagPortaal.tsx` замість 5 розрізнених коренів React у `main.tsx`.
  - Відокремлені **4 палітри** (`Standaard`, `Maquette`, `Klassiek Wit`, `Klassiek Zwart`) від перемикача `День / Ніч` у `src/paletten.css`, зі збереженням акцентних кольорів кожного піддомену (`scripts/thema-css.mjs`).
  - Глобальна міжпіддоменна згода на cookie (`src/gedeeld/KoekjesToestemming.tsx`).
  - Єдине полотно `Werkblad v3` (із лінивою сумісністю сітки блоків), єдине меню `AccountMenuV3` («Орбіта світлин» + розкривний список акаунтів), єдині сповіщення `MeldingenPortaal.tsx` без v1/v2 дублів, оновлений живий пульт `Huis vNext` з елементами макета без мертвого `SmartHomeOud`, єдиний переглядач вкладень і кешування Пошти, єдине дерево адаптерів Хмари, зрозумілий UX розблокування сейфа `423` у CRM та виправлення хибних `401 /uitrol/achtergrond` і `403 /taken`.
  - Розумне керування прапорцями `VLAG-002`: правила залежностей/конфліктів у `shared/vlaggen.ts`, статична перевірка `scripts/vlaggen-bestuur-controle.mjs` і закріплення в `orchestratie/BESLUITEN.md` (`B-035`).

---

## 3. Хід думок і результати «До / Після» (Chromium + PostgreSQL 18.6)

### Зведена таблиця живого аудиту (16 порівнянних сценаріїв `01`–`14`)

| Показник | ДО (`afde75b8`) | ПІСЛЯ (`RELEASE-001`) | Зміна |
| --- | ---: | ---: | ---: |
| Сумарна кількість HTTP-запитів | 6 020 | 3 175 | **-47,3%** |
| Запити OFREP (`ofrepCount`) | 47 | 0 | **-100%** |
| Перезавантаження `POST /api/flags` (`flagRefreshes`) | 15 | 0 | **-100%** |
| Помилки HTTP / консолі (`errors`) | 38 | 0 | **-100%** |
| Дублювання ендпоінтів за сценарій (`duplicateEndpoints`) | 170 | 117 *(додатково зменшено в `d9bc2b77`)* | **-31,2%** |
| Переданий трафік (сумарно за 16 сценаріїв) | 44,03 МБ | 39,46 МБ | **-10,4%** |

### По-сценарна таблиця («До → Після») і ключові кадри

| Сценарій | Служба / URL | HTTP (До → Після) | Помилки | OFREP | Кадри |
| --- | --- | ---: | ---: | ---: | --- |
| `01-hub-cold-boot-pass1` | `hub.tarasevych.com/` | 204 → 107 | 1 → 0 | 1 → 0 | `01-hub-cold-boot-pass1__*.jpg` |
| `02-hub-cold-boot-release001` | `hub.tarasevych.com/` | 203 → 106 | 1 → 0 | 1 → 0 | `02-hub-cold-boot-release001__*.jpg` |
| `03-hub-tabs-layer-flash` | Вкладки Нотатки / Завдання / Пошук | 956 → 525 | 6 → 0 | 10 → 0 | `03-hub-tabs-layer-flash__*.jpg` |
| `04-notifications-bell-layers` | Дзвоник сповіщень | 208 → 106 | 1 → 0 | 1 → 0 | `04-notifications-bell-layers__*.jpg` |
| `05-account-menu-and-palettes` | `AccountMenuV3` + 4 палітри | 208 → 119 | 1 → 0 | 1 → 0 | `05-account-menu-and-palettes__*.jpg` |
| `06-cloud-preload-vs-vnext` | `cloud.tarasevych.com/` | 447 → 227 | 2 → 0 | 4 → 0 | `06-cloud-preload-vs-vnext__*.jpg` |
| `07a-huis-oud` | `huis.tarasevych.com/` | 196 → 110 | 2 → 0 | 1 → 0 | `07a-huis-oud__*.jpg` |
| `07b-huis-static-maquette` | `/huis-maquette/` | 4 → 4 | 1 → 0 | 0 → 0 | `07b-huis-static-maquette__*.jpg` |
| `07c-huis-vnext-live` | `huis.tarasevych.com/` (`vNext`) | 198 → 111 | 2 → 0 | 1 → 0 | `07c-huis-vnext-live__*.jpg` |
| `08-mail-workspace-attachments` | `mail.tarasevych.com/` | 485 → 288 | 2 → 0 | 3 → 0 | `08-mail-workspace-attachments__*.jpg` |
| `09-id-security-settings` | `id.tarasevych.com/beveiliging` | 628 → 339 | 3 → 0 | 6 → 0 | `09-id-security-settings__*.jpg` |
| `10-crm-ecosysteem-360` | `crm.tarasevych.com/` | 195 → 105 | 3 → 0 | 1 → 0 | `10-crm-ecosysteem-360__*.jpg` |
| `11-ai-mcp-orchestration` | `ai.tarasevych.com/` (`MCP v2`) | 949 → 395 | 4 → 0 | 7 → 0 | `11-ai-mcp-orchestration__*.jpg` |
| `12-afstemming-and-github` | `api.tarasevych.com/afstemming` | 408 → 226 | 4 → 0 | 2 → 0 | `12-afstemming-and-github__*.jpg` |
| `13-admin-tech-flags-updates` | `admin.tarasevych.com/contour` | 524 → 297 | 4 → 0 | 7 → 0 | `13-admin-tech-flags-updates__*.jpg` |
| `14-hub-workspace-dual-layers` | `Werkblad v3` (редагування) | 207 → 110 | 1 → 0 | 1 → 0 | `14-hub-workspace-dual-layers__*.jpg` |
| `15-r1-r4-consent-and-lang` *(новий)* | Згода cookie + `?lang=uk` | — → 328 | — → 0 | — → 0 | `15-r1-r4-consent-and-lang__*.jpg` |

---

## 4. Обмеження та застереження

- **Замір `audit-data-na.json` vs фінальні правки:** виміри Chromium виконувалися на коміті `9b7ad28d`; фінальний коміт коду `d9bc2b77` додатково прибрав поодинокі дублі викликів у меню акаунта, блоках полотна, `ToegangslaagWeergave` та SSE-слухачі (що підтверджено регресійними unit-тестами `paletten-swr-en-taal-regressie-20261207.test.ts`).
- **Обмеження вибору набору тестів:** під час підготовки фінального випуску запущено всі 14 профільних модульних тест-наборів безпеки, оркестрації, прапорців і R1–R5 регресій (див. `testresultaten-release-001.json`); повний історичний набір усіх legacy-тестів у цьому фінальному кроці окремо не перезапускався (усі 12 нових прапорців випуску вимкнено за замовчуванням).
- **Живий сервер не змінювався:** жодні зміни напряму на `10.77.0.10` не розгорталися; встановлення виконує виключно власник через сторінку «Оновлення» та Passkey.
