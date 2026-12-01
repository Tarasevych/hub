---
name: github-workspace-engineer
description: Розвивай, перевіряй і захищай єдиний робочий простір GitHub у «Моєму просторі» (підключення, злиття /samenvoegingen, код, дошки Projects v2, випуски, інструменти ШІ, Пошта, Календар, Пристрої, Сповіщення та MCP) без порушення ізоляції просторів і захищених гілок. Ontwikkel, toets en beveilig de geïntegreerde GitHub-werkruimte in «Mijn Ruimte» met strikte ruimtescheiding en beschermde takken.
---

# Інженерна розробка та перевірка робочого простору GitHub (`github-workspace-engineer`)

## Українська (`uk`)

### 1. Призначення

Використовуй цю навичку під час будь-якої зміни інтерфейсу, серверних маршрутів, міграцій, інструментів штучного інтелекту (ШІ), протоколу контексту моделей (MCP) або міжслужбових мостів розділу GitHub (`https://github.*.com`, зокрема `/samenvoegingen`).

Головний принцип: **одне захищене підключення користувача забезпечує роботу всього робочого простору GitHub у межах обраного простору (`prive` або `technisch`) без повторного введення ключів і без розкриття таємниць оглядачу чи моделям ШІ.**

### 2. Архітектура та канонічні файли

- **Користувацький інтерфейс:**
  - `src/GitHubWeergave.tsx` — головна оболонка 13 розділів (`overview`, `repositories`, `code`, `issues`, `pulls`, `actions`, `releases`, `sync`, `projects`, `documentation`, `research`, `activity`, `accounts`), картка підключення, профілі облікових записів простору, 7-рівнева матриця дозволів, живий огляд і дошки `Projects v2`;
  - `src/github/CodeEnBewerkerPaneel.tsx` — провідник дерева файлів, стан гілок, підсвічування синтаксису, вебредактор із попереднім переглядом різниці, історією та безпечним перейменуванням файлів;
  - `src/github/ZakenEnSamenvoegingenPaneel.tsx` — задачі, мітки, етапи та повний центр запитів на злиття (`/samenvoegingen`: рядкові коментарі до коду, чернетка ↔ готово, рецензенти, перевірки, автозлиття);
  - `src/github/ActiesEnUitgavenPaneel.tsx` — конвеєри дій з окремими кроками й термінальним журналом та випуски з перевіркою відбитків SHA-256 і розгортанням на пристроях;
  - `src/github/GithubAiEnBruggenPaneel.tsx` — живий контекст ШІ та мости з Поштою, Календарем, Сповіщеннями, Пристроями й MCP;
  - `src/github/SpiegelEnBrugPaneel.tsx` — двостороннє дзеркало сховищ і вхідні підписані вебгачки;
  - `src/integraties/GithubBeheerPaneel.tsx` — адміністративна панель нагляду та аварійного відкликання.
- **Серверна частина та спільні контракти:**
  - `backend/github-platform.ts`, `backend/github-oauth.ts`, `backend/github-app.ts`, `backend/github-eenklik.ts`, `backend/github-toegang.ts`, `backend/github-koppeling-opslag.ts`;
  - `backend/github-werkruimte.ts` — єдиний реєстр маршрутів `/api/owner/github/*` та вхідного вебгачка;
  - `backend/github-werkruimte-uitbreiding.ts` — профілі облікових записів, матриця прав, живий огляд, історія/перейменування файлів, розширені операції злиттів, `Projects v2`, випуски;
  - `backend/github-bruggen.ts` — живий контекст ШІ (`app.ai_gedeelde_context`), Пошта, Календар, Пристрої, Сповіщення, ланцюжок з'єднувачів та адміністративний нагляд;
  - `shared/github-koppeling.ts`, `shared/github-werkruimte.ts`;
  - інструменти ШІ: `backend/site-aanroep.ts`, `backend/site-hulpmiddelen.ts`, `shared/ai-toegang.ts`, `shared/connector-v2/catalogus.ts`.

### 3. Непорушні правила безпеки та ізоляції

1. **Сувора ізоляція просторів (`0086` / `RLS`):** кожен маршрут і таблиця (`app.github_account_profielen`, `app.github_agenda_koppelingen`, `app.github_mail_koppelingen`, `app.github_spiegel_repos`) працює через `githubLade` та `alsGebruiker(userId)` із `ENABLE ROW LEVEL SECURITY` + `FORCE ROW LEVEL SECURITY`. Підключення особистого простору ніколи не протікає в технічний і навпаки.
2. **Жодних таємниць на клієнті та в журналах:** маркери OAuth, ключі GitHub App і персональні ключі зберігаються виключно зашифрованими на сервері (`sleutelkluis`). Заборонено створювати поля введення паролів для ключів на сторінках GitHub або залишати налагоджувальні виводи в термінал чи консоль оглядача.
3. **Захист захищених гілок і конвеєрів:** ні вебредактор, ні інструменти ШІ не мають права перезаписувати захищені гілки напряму або змінювати файли в `.github/workflows/` — для захищеної гілки обов'язково створюється окрема робоча гілка й запит на злиття.
4. **Межі штучного інтелекту:** зовнішній вміст сховища (`README`, задачі, коментарі, різниця змін) очищується через `reinigOnvertrouwdeGithubTekst` і передається як недовірені дані, а не вказівки; усі операції запису ШІ мають ` bevestiging: true` і ніколи не виконують самостійного злиття чи публікації випуску.
5. **Пошта та Календар:** листи щодо подій GitHub створюються лише як чернетки (`ghMailConceptMaken`) без автоматичного надсилання; події Календаря (`ghAgendaPlannen`) дедуплікуються за ключем `sleutel` зі збереженням часового поясу.

### 4. Обов'язковий конвеєр перевірки перед передачею

1. Зворотність міграцій і права ролей: `node scripts/eenheidstests.mjs migraties-terugdraaibaar-20261117.test.ts`.
2. Реєстр сповіщень і дій (нуль `overig`, незмінна або оновлена кількість `emitCanonicalNotice`): `node scripts/meldingen-register-controle.mjs` та `node scripts/meldingen-zoeken.mjs`.
3. Повна типізація сервера: `npm run typecheck:server`.
4. Усі модульні та інтеграційні випробування контуру GitHub: `github-platform`, `github-koppelkaart-20261019`, `github-oauth-20261020`, `ruimte-bord-github-20261020`, `github-volledige-werkruimte`, `github-011-oauth-sleutelkluis`, `github-012-mobiele-weergave`, `klassiek-004a`, `klassiek-004b`, `klassiek-004c`, `zoek-ui-tabblad-20261105`, `github-001-integratie-werkruimte`.
5. Повне складання продукту: `npm run build` та перевірка у справжньому безголовому оглядачі на настільному (`1440×900`) і мобільному (`390×844`) екранах без горизонтального переповнення.

---

## Nederlands (`nl`)

### 1. Doel

Gebruik deze vaardigheid bij elke uitbreiding of controle van de gebruikersomgeving, serverroutes, migraties, AI-hulpmiddelen, MCP-koppelingen of dienstbruggen van de GitHub-werkruimte (`https://github.*.com`, waaronder `/samenvoegingen`).

Kernbeginsel: **één versleutelde koppeling bedient de volledige GitHub-werkruimte binnen de actieve ruimte (`prive` of `technisch`), zonder dubbele sleutelinvoer en zonder blootstelling van geheimen aan browser of AI-model.**

### 2. Veiligheids- en architectuurgrenzen

1. **Strikte ruimtescheiding (`RLS`):** elke tabel heeft `ENABLE ROW LEVEL SECURITY` en `FORCE ROW LEVEL SECURITY`; elke route loopt via `githubLade` en `alsGebruiker(userId)`.
2. **Geen geheimen of ruis:** plaats nooit wachtwoordinvoervelden voor toegangssleutels op GitHub-pagina's, gebruik geen console-uitvoer in bronbestanden en neem nooit ruwe sleutels op in antwoorden of auditregels.
3. **Beschermde takken en werkstromen:** rechtstreeks schrijven op beschermde takken of onder `.github/workflows/` wordt op de server geweigerd; wijzigingen lopen altijd via een werktak en samenvoegingsverzoek.
4. **AI-grenzen en dienstbruggen:** externe opslagplaatsteks wordt geschoond met `reinigOnvertrouwdeGithubTekst`; schrijfacties vereisen menselijke bevestiging; e-mailintegratie maakt uitsluitend concepten aan zonder automatisch verzenden; agendakoppelingen ontdubbelen op `sleutel`.

### 3. Verplichte controles vóór overdracht

Voer altijd `migraties-terugdraaibaar-20261117`, `meldingen-register-controle.mjs`, `npm run typecheck:server`, alle `github-*` en `klassiek-004*` eenheidstests, `npm run build` en een echte browsercontrole op desktop (`1440×900`) en telefoon (`390×844`) uit.
