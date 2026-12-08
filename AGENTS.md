> 🌐 **Мова:** **Українська** · [Nederlands](AGENTENREGELS.nl.md) | [Головна](README.md) · [Покажчик документації](docs/ПОКАЖЧИК-ДОКУМЕНТАЦІЇ.uk.md)

# AGENTS.md — єдині правила для всіх ШІ-агентів Mijn Ruimte · één regelset voor alle AI-agenten

**Статус · status:** канонічне джерело правил (ORCH-001). Версія правил: див. `orchestratie/beleid.json → regelsVersie`; відбиток — `orchestratie/regels.lock.json`.
`CLAUDE.md`, `GEMINI.md`, `.cursorrules` тощо — лише перехідники, що вказують сюди. Якщо інший документ суперечить цьому файлу — чинний цей.
Dit is de canonieke bron. Adapters (`CLAUDE.md`, `GEMINI.md`, …) verwijzen hierheen. Bij tegenspraak geldt dit bestand.

Зміна правил = запис у `orchestratie/BESLUITEN.md` + вища `regelsVersie` + `node scripts/orch.mjs vergrendel`. Інакше `orch controleer` падає.

---

<!-- compact:begin -->
## 0. Головний принцип · Hoofdprincipe

Одна пам'ять проєкту, одна система правил, одна інтеграційна черга, один узгоджений випуск — незалежно від кількості й типу агентів
(Claude, Antigravity, AutoClaw, ChatGPT, Codex, Grok, GitHub Copilot, Microsoft Copilot, Gemini, Cursor, Windsurf, Cline, Devin, OpenCode та майбутні).
Één projectgeheugen, één regelset, één integratiewachtrij, één afgestemde release — hoeveel en welke agenten er ook zijn.

## 1. Платформа та цільова архітектура «Плющ» · Platform en doelarchitectuur «Klimop»

- Чинна основа Mijn Ruimte — платформа власного розміщення на обладнанні користувача (віртуальна машина Ubuntu на обладнанні власника). Жодних сторонніх хмар для розміщення чи розгортання без погодження.
- **Цільова архітектурна концепція «Плющ» (`KLIMOP-001`, рішення `B-024`, повний канон: `docs/hub/АРХІТЕКТУРНИЙ-МАНІФЕСТ-ПЛЮЩ.uk.md` / `docs/hub/ARCHITECTUURMANIFEST-KLIMOP.nl.md`):** поступове перетворення централізованої системи на живу, розподілену, самовідновлювану та криптографічно захищену екосистему з незалежними вузлами, перевірюваними зв'язками, розмежованими повноваженнями й здатністю працювати без постійної участі єдиного творця. **Маніфест є цільовою концепцією і НЕ є дозволом на негайну зміну робочої інфраструктури чи вимкнення чинних серверів (§3б, §10).**
- Випуски атомарні: `mijn-ruimte-YYYYMMDD-HHMMSS.tar.gz`, SHA-256, встановлення лише через `/usr/local/sbin/mijn-ruimte-installeer`
  (`deploy/uitrol/mijn-ruimte-uitrol.sh`). Правила пакета: `deploy/ПРАВИЛА-ПАКЕТА-РОЗГОРТАННЯ.md` (UITROL-VERSIE, AUTEUR, AGENT, SAMENVATTING, BRON-COMMIT, UITROL-MANIFEST.json з 20261101).
- Жодного прямого доступу root: дії від робочого користувача (`beheer`), системні зміни через заздалегідь написані файли налаштувань і системні служби. Нічого не розпаковувати в `/root`.
- Простори користувачів ізольовані й шифровані їхнім методом входу; власник сервера не має змоги їх розшифрувати.
- Мови: спілкування і звіти — українською; коментарі в коді — українською або нідерландською; тексти інтерфейсу — українською/нідерландською.
  Англійська лише для неперекладних технічних ідентифікаторів протоколів. Шляхи/адреси — нідерландською (`/verbindingen`, не `/connections`).
- Стек ВМ `<VM-IP>` (B-009): `Ubuntu 26.04.1 LTS` (`kernel 7.0`, `glibc 2.43`, `systemd 259.9`), `Node.js 26.13.0 LTS`, `PostgreSQL 18.6`,
  `Caddy 2.11.7` (`admin.sock|0660`), `OPA 1.22.0`, `age 1.3.2`, `cloudflared 2026.10.7`, `Docker 29.9.2`. У `deploy/*.service` — `RestrictSUIDSGID=no` (інакше seccomp блокує `openat2` у `tar 1.35`).

## 2. Перед початком роботи · Vóór je begint (обов'язково)

0. **Перший крок кожного сеансу (BIJDRAGE-001):** `node scripts/orch.mjs begin --agent <id> [--taak <ID>] [--onderwerp <назва>] [--tekst "<завдання>"]` — перевірка правил, навички (завантажуються в теку агента самі), досьє функції з усією історією, хто працював і хто працює паралельно. Claude запускає це автоматично (`.claude/settings.json`). Деталі — §9.
1. Прочитай цей файл (або `orchestratie/CONTEXT-COMPACT.md`, якщо нема доступу до репозиторію), `orchestratie/beleid.json` та при архітектурних змінах — `docs/hub/АРХІТЕКТУРНИЙ-МАНІФЕСТ-ПЛЮЩ.uk.md`.
2. База коду: `beleid.json → basis.bronCommit` (базова віха `f3f3fabb…`, версія `20261105-061659`, статус `geverifieerd_productie`, див. B-014; живий сервер звірено 20.11.2026 через `/api/version` — випуск `20261120-141041` @ `ba289fa919c66765b6fc5565d340976994261c05`, див. B-024).
   Робочі гілки створюють від актуальної інтеграційної/встановленої основи. Якщо маєш доступ до сайту — звір `/api/version` і зафіксуй результат у BESLUITEN.md.
3. Зареєструй задачу: `node scripts/orch.mjs taak-start --id ORCH-001 --agent claude --basis <sha> --tak feature/orch-001-YYYYMMDD-HHMMSS`
   (без репозиторію — створи `ORCH-OVERDRACHT.json` вручну за зразком `orchestratie/sjablonen/ORCH-OVERDRACHT.json`).
4. Запусти `node scripts/orch.mjs controleer` і `node scripts/orch.mjs versheid --taak <ID> --fase start`. Червоне — не починай, спершу перенеси зміни на нову базу/перечитай правила.

## 3. Під час роботи · Tijdens het werk

- Власна гілка `feature|fix|audit|release/<тема>-YYYYMMDD-HHMMSS` від базової фіксації змін. Один Task ID (`ABC-001`) на задачу; він у назві гілки, фіксації змін, PR, пакеті.
- Ніколи не пиши в чужі гілки, `voornaamst`, `integratie`, `release/*`. Ніколи не примусового відправлення, не переписуй історію, не видаляй резервні копії.
- Тихе перезаписування чужих змін заборонене: при конфлікті — перенесення бази на інтеграційну гілку, конфлікти розв'язати явно, згадати в звіті.
- Виявив стару помилку — виправ (окремою фіксацією змін), не ігноруй. Нічого не прибирай «щоб запрацювало»: кнопку, вкладку, тест, перевірку.
- Секрети, маркери доступу, приватні ключі, вміст листів — ніколи в чат, журнал, фіксація змін чи пакет. Приватні ключі власника агентам не передаються.
- Робоче середовище, основна гілка, резервні копії, критичні дозволи — тільки після явного погодження власника (не іншого агента).
- Логотипи (REESTR-LOGO-001): лише з реєстру `src/merk/` (`<Merk>`, `MerkLogo`); новий знак — через `scripts/merk-officieel-maken.mjs`, без копій `<svg>`. Деталі — §6.
- База сповіщень і дій (MELDINGEN-REGISTER-001, B-026): кожна нова служба чи код дії сервера обов'язково отримує людську назву `[uk, nl]`, предметну категорію (без `overig`) і схему доказів у `shared/beheer-journaal.ts` / `shared/meldingen-catalogus.ts`, а технічний шум — фільтр у `RUIS_PATROON`; перевіряє `node scripts/meldingen-register-controle.mjs` (§11).
- Діагностика (B-009): не просити власника вручну виконувати команди в терміналі чи збирати пакети; без доступу до `<VM-IP>` дати стислий висновок для інфраструктурного агента. Не вгадувати причину збою `voorcontrole`. Деталі нижче, B-009.

## 3а. Авторство, досьє, навички · Auteurschap, dossiers, vaardigheden (BIJDRAGE-001, деталі — §9)

- Кожен внесок — запис `orchestratie/bijdragen/<ID>/…json` (`orch bijdrage`): людина, що доручила; агент, платформа, конкретна модель; що, чому, на чиїй роботі. Записи лише доповнюються.
- Перед зміною функції — її досьє `orchestratie/onderwerpen/<назва>.json`; доповни його. Можливості не видаляй: утрачене — `verloren` і поверни.
- Навички — лише `.agents/skills/` + каталог; злиття без втрати можливостей (непідтримувану кимось опцію позначай у `agenten`).
- Зауваження власника стосується конкретної речі: покращуй її, решту зберігай. Злиття лише `--no-ff`, без стискання історії.
- Перед видаленням гілки чи закриттям запиту без злиття — `orch verwijzing` (хто, чому, остання фіксація змін, куди ввійшло), щоб посилання не вело в «404» (§9.7).

## 3б. Екосистема «Плющ» та архітектурна перевірка · Ecosysteem «Klimop» en architectuurcontrole (KLIMOP-001, деталі — §10)

- **Головний принцип розподілу повноважень:** жоден окремий учасник, пристрій, сервер, ключ, адміністратор, постачальник чи ШІ-агент не має одноосібної необмеженої влади над усією екосистемою; права власника особистих даних, оператора вузла та зміни спільних правил відокремлені; випадкова більшість вузлів не отримує критичних прав; самовільне розростання («комп'ютерний хробак») заборонене.
- **Обов'язкова 15-пунктова перевірка кожної зміни (§10.4):** перед створенням чи зміною складника перевір відсутність нової єдиної точки відмови, прихованих повноважень, зайвих метаданих, примусових витрат ресурсів чи ризику для всієї мережі через один з'єднувач, а також збереження законного відновлення, відкликання дозволів, сумісності вузлів, ізоляції збоїв, захисту людини, перевірюваності та безпечного повернення стану.
- **Заборонені спрощення (§10.5):** не називати систему абсолютно невразливою; не вважати копії на одному сервері незалежними вузлами; не плутати поділ секретів Шаміра з поділом великих файлів (де потрібне шифрування + коди відновлення втрачених фрагментів); не прирівнювати пороговий підпис до шифрування чи звичайне серверне шифрування до повного нерозголошення; не вимикати чинні сервери й PostgreSQL до доведеної готовності незалежної заміни; не підміняти перевірені протоколи власними неперевіреними алгоритмами.
- **Порядок дій (§10.6):** Етап 0 (повний аудит дійсного стану; наявність файла в репозиторії ≠ робота наживо) → Етап 1 (цільова специфікація «Плющ») → порівняння технологій → поетапний план випусків → ізольовані випробування. Робочу інфраструктуру без окремого затвердження власника не змінювати.

## 4. Перед передаванням результату · Vóór overdracht

1. Усі зміни зафіксовано. `node scripts/orch.mjs versheid --taak <ID> --fase overdracht` — зелене (база не застаріла з перетином файлів, правила чинні).
2. Тести: `node scripts/eenheidstests.mjs <фільтр>`, `npm run typecheck:server` (де можливо). Результати — у `TESTRESULTATEN` (формат v2) і звіті.
3. Передача будь-яким каналом з `beleid.json → inlevering.kanalen` (PR, MCP, HTTP API, локальний файл, ZIP, TAR.GZ, git patch, вебзавантаження),
   але завжди з `ORCH-OVERDRACHT.json`: taakId, agent, basisCommit, regelsVersie, regelsHash, samenvatting, список змінених файлів, тести.
   Приймає все один конвеєр: `node scripts/orch.mjs inleveren --bron <файл|тека|гілка>` — нова гілка від бази, зміни, конфлікти з `integratie`
   (`git merge-tree`), тести, запис у `orchestratie/inleveringen/`, черга. Передача, що змінює файли стану (`orchestratie/taken`, `inleveringen`,
   `wachtrij.json`, `regels.lock.json`, `geinstalleerd.json`), відхиляється — їх пише лише `orch` або власник. Єдиний виняток — власний
   `orchestratie/taken/<ID>.json` (декларація агента з `taak-start`); при злитті лишається версія `integratie` (`.gitattributes` → `merge=orch-staat`).
4. Звіт українською: 1-м рядком — посилання на оприлюднений випуск у GitHub Releases (після обов'язкової публікації, §5, REGELS-RELEASES-001) і пряме посилання на ресурс `mijn-ruimte-<versie>.tar.gz` (окремо від `-overdracht.zip`); далі — що готово, що перевірено (фактично, не за метаданими), де результат, що наступне, що свідомо не зроблено.
5. Статус задачі: `in_progress` → `ter_integratie` (передано) → `integrated` (злито в `integratie`) → `released` (пакет зібрано) → `installed`
   (встановлено встановлювачем на сервері). Статус змінює лише той крок, що його здійснив; агент не ставить `installed` сам.
6. Випускний архів без оприлюдненого випуску в GitHub Releases не вважається готовим до звіту власнику (§5, REGELS-RELEASES-001).

## 5. Інтеграція та випуск · Integratie en release

- Одна послідовна черга: `orchestratie/wachtrij.json` (FIFO за базою; `wachtrij volgende|klaar|terugtrekken`, лише одна задача `bezig`).
  Злиття в `integratie` — завжди `--no-ff`, без force; конфлікт → `klaar --uitkomst afgewezen`, задача повертається агентові на перенесення бази.
- Пакет на застарілій базі (basisCommit не предок `integratie`, перетин файлів) не випускається й не встановлюється.
- Режими встановлення (`beleid.json → kritiek.installatieModi`): `handmatig`, `na_bevestiging` (Passkey/підпис власника; типовий),
  `automatisch_beperkt` — лише за окремо затвердженою й підписаною політикою. Зараз дозволені перші два.
- Критичні політики (`kritiek`) чинні лише з підтвердженням власника в `orchestratie/regels.lock.json → eigenaar`: підпис SSH (`orch bevestig`)
  або passkey на сайті (`eigenaar.soort = passkey`, запис у root-журналі); до того — «пропозиція».
- **TRACE-001 (з 20261103-211555):** обов'язковий `ONTWIKKELARCHIEF.json` і підтверджена точна GitHub Release-asset SHA-256. Журнал зафіксовано, сервер і root відхиляють відсутнє, неправильне чи недоступне. Детальні умови нижче, B-007, deploy/ПРАВИЛА-ПАКЕТА-РОЗГОРТАННЯ.md §7.
- **Обов'язкова публікація в GitHub Releases (REGELS-RELEASES-001):** після перевірки архіву агент сам оприлюднює випуск у `Tarasevych/hub` (`gh release create` із `.tar.gz`, `.sha256` і `-overdracht.zip`), звіряє digest і лише тоді звітує з посиланням. Публікація не є розгортанням. Повні умови нижче.
- **B-031:** з ВМ 401; лише `uitgave-publiceren.yml`.
- **Жива основа:** перед складанням і публікацією прочитай `/api/version` і звіри з `UITROL-BASIS`. Розбіжність — перенести й скласти знову. `geinstalleerd.json` пише встановлювач/власник. Перелік передконтролю — нижче.
<!-- compact:einde -->
### Повні умови випуску, журналу й перевірок (§5)

- **Публікація лише через GitHub Actions (B-031, REGELS-UPLOAD-001):** з віртуальної машини агента завантаження ресурсів випуску НЕ працює (`uploads.github.com` → `HTTP 401 Bad credentials`: підстановний токен підміняється лише для `api.github.com`/`github.com`; це обмеження середовища, не помилка). Обходити його заборонено. Тому агент збирає пакет через `orch pakket`, кладе готові файли в `dist-uitgave/` разом із `UITGAVE.json` на гілку `release/<ID>-<версія>` і відправляє її: потік `.github/workflows/uitgave-publiceren.yml` сам звіряє SHA-256, оприлюднює випуск (`.tar.gz`, `.sha256`, `-overdracht.zip`) і звіряє digest. Не пробувати завантажувати з ВМ повторно; після встановлення гілку `release/*` можна видалити.

- Зміна правил власником без SSH: сайт `mcp.tarasevych.com/agents` → «Координація» → редагування файлів правил → перевірка пропозиції (`regelsVersie`
  вища, запис у `BESLUITEN.md`, `beleid.json` дійсний) → ключ доступу (рішення `orch-regels`; root лише фіксує підтвердження у своєму журналі) →
  гілка `regels/<versie>-<час>` з новим lock і `CONTEXT-COMPACT.md` іде в `origin`. Злиття в `integratie` — лише власник. Сайт/MCP/HTTP викликають
  ті самі функції, що й CLI (`inleveren`, `beoordeelVoorstel`, `vergrendel`) — окремої логіки немає (`beleid.json → site`).
- **TRACE-001 (з випуску 20261103-211555):** кожен пакет містить `ONTWIKKELARCHIEF.json` із посиланням на `orchestratie/ontwikkelarchieven/<TASK-ID>.json` у тій самій фіксації змін на GitHub і посиланням на випуск `.tar.gz`. Журнал зберігає доступні тексти запитів, покрокові дії та спроби, фіксації змін, результати тестів, вкладення з посиланнями й хешами, тимчасові артефакти (або факт їх відсутності), обґрунтування рішень, компроміси й невиконане; не містить приватних ключів, маркерів доступу, вмісту пошти чи прихованих внутрішніх міркувань моделі. Дані з обмеженим доступом — лише опис і хеш без вмісту. Після складання файл випуску `mijn-ruimte-<versie>.tar.gz` публікують у GitHub Release з тегом версії. Серверна передперевірка і root-встановлювач окремо перевіряють незмінну фіксацію змін, її походження з вказаної гілки, SHA-256 журналу і точний SHA-256 архіву на GitHub; відсутність, помилка посилання, невідповідність чи недоступність GitHub **обов'язково блокують встановлення**. Жодних винятків «продовжити без перевірки» немає. Старіші пакети не змінюються. Потребує затвердження правил власником Ключ доступу/SSH і злиття у захищену інтеграцію.
  TRACE-001: elk nieuw pakket heeft een commitgebonden dossier én een werkelijk geüploade Release-asset met identieke SHA-256. De site en root weigeren bij ontbrekende, ongeldige of onbereikbare GitHub-herkomst. Geen geheime gegevens of verborgen modelredenering.

- **Обов'язкова публікація в GitHub Releases (REGELS-RELEASES-001, з 03.12.2026):** після успішної перевірки випускного архіву (`pakket-controleer` або повне складання `NODE_ENV=production npm run build` із розпакованого архіву, включно з `plaatsing-controle`) агент **сам** оприлюднює випуск у сховищі `Tarasevych/hub` і лише після цього звітує власнику. Окремого прохання власника на публікацію не потрібно.

  Команда (зразок):

  `gh release create <версія> -R Tarasevych/hub --target <повний 40-значний BRON-COMMIT> --title "<TASK-ID> · <назва> · <версія>" --notes-file <нотатки>`

  Обов'язкові ресурси випуску: `mijn-ruimte-<версія>.tar.gz`, `mijn-ruimte-<версія>.tar.gz.sha256`, `mijn-ruimte-<версія>-<agent>-overdracht.zip`. Після публікації агент звіряє digest ресурсу `.tar.gz` на GitHub із локальним SHA-256 (байт у байт). Розбіжність — вада: випуск не готовий, звіт власнику не надсилається, доки ресурс не виправлено.

  Публікація в GitHub Releases **не є розгортанням**. Встановлення виконує лише власник на сторінці «Оновлення» (Адміністрування, активний технічний профіль) своїм ключем доступу. Агент ніколи не розгортає і не змінює системи `*.tarasevych.com`.

  Найновіший за номером версії РРРРММДД-ГГХХСС оприлюднений випуск є основою для наступних пакетів (незалежно від мітки Latest на GitHub).

  Сторінка «Оновлення», блок «Завантаження з GitHub Releases» (`src/uitrol/Upload.tsx`, сервер `backend/uitrol-github-ontvangen.ts`): функція `vindNieuwsteGithubRelease` запитує перелік `/releases?per_page=30` і `/releases/latest` паралельно; відкидає чернетки та випуски без `.tar.gz`; сортує за номером версії РРРРММДД-ГГХХСС за спаданням (за рівності — прямий випуск перед копією `uitrol-*` тієї самої версії, далі — за часом оприлюднення), щоб застаріла мітка Latest або старі теги `uitrol-*` не пропонували стару версію; показує власнику «Встановлено:» (поточна версія на сервері) і «На GitHub:» (найновіший або обраний випуск); виділяє ролі «останній», «проміжний», «встановлений», «старіший»; захищає від повторного завантаження вже наявного пакета; після завантаження запускає ту саму передперевірку, і пропозиція чекає схвалення ключем доступу. `pakket-controleer` і `versheid --fase overdracht` попереджають кодом `GITHUB_RELEASE_ONTBREEKT`, якщо для версії ще немає випуску.
  REGELS-RELEASES-001: na controle van het archief publiceert de agent zelf de uitgave in GitHub Releases (`gh release create` met `.tar.gz`, `.sha256` en `-overdracht.zip`), vergelijkt de digest en brengt pas daarna verslag uit met de link. Publicatie is geen installatie: alleen de eigenaar installeert via de pagina «Updates» met zijn passkey. De nieuwste uitgave volgens nummer JJJJMMDD-UUMMSS is de basis voor volgende pakketten; de pagina «Updates» haalt die zelf op (blok «Ophalen uit GitHub Releases»).

- **Жива основа пакета (REGELS-RELEASES-001 / B-029, з 03.12.2026):** `orch pakket` і `deploy/uitrol/maak-voorstelpakket.sh` беруть `UITROL-BASIS` з `orchestratie/geinstalleerd.json` (інакше з `beleid.json → basis`). Цей файл часто відстає від дійсності, якщо його не оновили після встановлення. Тому перед складанням і знову перед публікацією в GitHub Releases агент **обов'язково** читає живий `https://hub.tarasevych.com/api/version` (поля `versie` і `commit`) і звіряє їх із основою пакета. Команда: `node scripts/orch.mjs levende-basis`. `orch pakket` сам зупиняє складання при розбіжності кодом `LEVENDE_BASIS_VERSCHILT` (або `LEVENDE_VERSIE_ONBEREIKBAAR`, якщо адресу не прочитано). Якщо живий сайт новіший за заявлену основу — не складати й не оприлюднювати: перенести зміни на фактично встановлену версію й скласти знову, інакше передконтроль сайту відхилить пакет кодом `BASIS_VEROUDERD` або `BASIS_COMMIT_VERSCHILT`.

  **Хто оновлює `orchestratie/geinstalleerd.json`:** після кожного успішного встановлення (або повернення) це робить **встановлювач** (`deploy/installeer-app.sh`) або **власник**, записуючи `versie`, `bronCommit` (40 hex) і `bron` (`installer` або `eigenaar`), і фіксує зміну командою `node scripts/orch.mjs staat-commit`. Агент цей файл не пише: передача, що змінює файли стану, відхиляється. Агент не підміняє файл «на око» — він звіряється з живим `/api/version` і, за потреби, просить власника оновити запис факту установки.

- **Перелік перед здачею пакета (передконтроль сайту, `backend/uitrol-voorcontrole.ts`, і обов'язкові кроки агента).** Кожен пункт має бути «так»; інакше архів не оприлюднювати й не звітувати власнику. У звіті познач пункти як виконані.

  1. Живий `/api/version` (`https://hub.tarasevych.com/api/version`) прочитано; `versie` й 40-значна фіксація змін збігаються з `UITROL-BASIS`.
  2. Запис `orchestratie/geinstalleerd.json` збігається з живим сайтом (якщо ні — див. вище: оновлює встановлювач/власник, агент переносить зміни).
  3. Структура архіву: одна верхня тека, звичайні файли й теки, без посилань, пристроїв і шляхів за межі, прийнятний розмір (`structuur`).
  4. `UITROL-VERSIE` має вигляд РРРРММДД-ГГХХСС, збігається із заявленою і **новіша** за встановлену (`versie`).
  5. `UITROL-BASIS` повний; немає `BASIS_VEROUDERD` і `BASIS_COMMIT_VERSCHILT` (`basis`).
  6. Метадані повні: `AUTEUR`, `AGENT`, `SAMENVATTING` (не менше 20 символів) (`metadata`).
  7. `UITROL-MANIFEST.json` дійсний: опис українською й нідерландською, перелік учасників (`manifest`; коди `GEEN_MANIFEST`, `MANIFEST_ONGELDIG`).
  8. `BRON-COMMIT` — повний 40-значний SHA (або явно `zonder-git:<причина>`) (`commit`; `GEEN_BRON_COMMIT` блокує).
  9. TRACE-001: у пакеті є `ONTWIKKELARCHIEF.json` на тій самій фіксації змін; GitHub підтвердив журнал, гілку й **точний** SHA-256 архіву `.tar.gz` (`ontwikkelarchief`; коди `GEEN_ONTWIKKELARCHIEF`, `ONTWIKKELARCHIEF_ONGELDIG`, `ONTWIKKELARCHIEF_PAKKET_SHA_VERSCHILT`, `ONTWIKKELARCHIEF_ONBEREIKBAAR` блокують встановлення).
  10. Синтаксис усіх `deploy/*.sh` перевірено (`bash -n`); є `deploy/installeer-app.sh` (`scripts`).
  11. Файли складання на місці: `package.json` зі скриптом `build`, `package-lock.json`, входи застосунку (`bouwen`).
  12. Міграції: правильні назви, без подвійних номерів; нові міграції пройшли пробу на копії схеми, SHA-256 SQL у архіві збігається з пробою (`migraties`, `migratie-proef`).
  13. У пакеті немає секретів (приватні ключі, маркери доступу, файли `.env`) (`geheimen`).
  14. Немає червоних прапорців ризику (файли root, залежності npm, процеси GitHub, права в базі) порівняно зі встановленою версією — або є пояснення, яке власник бачить перед схваленням (`risico`).
  15. Результати випробувань записано в `TESTRESULTATEN` (`tests`).
  16. Випуск оприлюднено в GitHub Releases із трьома ресурсами; digest `.tar.gz` збігається з локальним SHA-256 (REGELS-RELEASES-001).
  17. Безпосередньо перед публікацією живий `/api/version` прочитано знову: основа досі збігається.

  Помилка (`fout`) на кроках передконтролю блокує схвалення ключем доступу; попередження — ні. Кореневий встановлювач повторно перевіряє основу, журнал розробки й SHA-256 архіву на GitHub.

  REGELS-RELEASES-001 / B-029: vóór het bouwen en opnieuw vóór publicatie leest de agent `https://hub.tarasevych.com/api/version` en toetst of `UITROL-BASIS` gelijk is aan de echt geïnstalleerde versie en commit. Bij afwijking: wijzigingen overzetten en opnieuw bouwen. `geinstalleerd.json` wordt na installatie bijgewerkt door de installer of de eigenaar, niet door de agent. `orch pakket` stopt bij `LEVENDE_BASIS_VERSCHILT`. Checklist vóór inlevering: zie de punten hierboven.
- Випуск збирає лише `node scripts/orch.mjs pakket --taak <ID> --auteur "…" [--manifest …] [--testresultaten …] [--sig …]`: сумісний
  `mijn-ruimte-<versie>.tar.gz` (через `deploy/uitrol/maak-voorstelpakket.sh`, з файлом `UITROL-BASIS` = встановлена версія + commit + відбиток
  правил) і пакет передачі `mijn-ruimte-<versie>-<agent>-overdracht.zip` (архів, `.sha256`, `ORCH-OVERDRACHT.json`, `UITROL-MANIFEST.json`,
  `TESTRESULTATEN.json`, `RAPPORT.md`, `COMMITS.txt` + `commits.bundle`, `AGENTEN.json`, `.sig` — лише якщо власник підписав на своєму ПК).
  Перевірка без встановлення: `pakket-controleer --bron <zip>`; імпорт на іншому боці без git: `inleveren --bron <zip>` (той самий конвеєр).
- Встановлювач (root) відхиляє пакет: база старіша за встановлену (`BASIS_VEROUDERD`), інший встановлений commit (`BASIS_COMMIT_VERSCHILT`),
  без `UITROL-BASIS` із версії `20261201` (`GEEN_BASIS`), правила ≠ `regels.lock.json` (`REGELS_NIET_VERGRENDELD`), режим поза політикою
  (`MODUS_NIET_TOEGESTAAN`). GitOps (автоматично) працює лише за `automatisch_beperkt` **і** підписаним lock. Приватні ключі агентам не передаються.
- **B-009 (з 04.11.2026 · стек Ubuntu 26.04.1 LTS, `RestrictSUIDSGID=no` та правила комунікації з власником):**
  1. На ВМ `<VM-IP>` працюють `Ubuntu 26.04.1 LTS (Resolute)` (`kernel 7.0.0-42-generic`, `glibc 2.43`, `systemd 259.9`), `Node.js v26.13.0 LTS`, `PostgreSQL 18.6` (`/srv/data/postgresql/18/main` із `--data-checksums`), `Caddy v2.11.7` (`admin unix//run/caddy/admin.sock|0660`), `OPA v1.22.0` (`127.0.0.1:8181`), `age v1.3.2`, `cloudflared 2026.10.7`, `Docker 29.9.2`. На робочому ПК власника в `T:\mijn-ruimte\hulpmiddelen\` встановлено `Node.js v26.13.0`, `PostgreSQL 18.6-5`, `rclone v1.75.2`.
  2. У `Ubuntu 26.04.1 LTS` системний `GNU tar 1.35` під час `--extract` використовує системний виклик `openat2(..., RESOLVE_BENEATH)`. У `systemd 259` параметр `RestrictSUIDSGID=yes` у seccomp-фільтрі блокує `openat2` з `-ENOSYS` (`Function not implemented`), через що `voorcontrole` падав на розпакуванні `.tar.gz`. Тому в усіх `deploy/*.service` та серверних drop-in `/etc/systemd/system/<unit>.d/ubuntu2604-openat2.conf` має бути `RestrictSUIDSGID=no` (при збереженні `NoNewPrivileges=yes`, `ProtectSystem=strict`, `PrivateTmp=yes`).
  3. Якщо агент працює у хмарному/веб-контейнері без прямого доступу до сервера `<VM-IP>`, йому **заборонено** перекладати діагностику на власника (просити виконувати `df -h`, `journalctl` тощо) або вгадувати причину навмання (наприклад, звинувачувати власника у завантаженні `.zip` замість `.tar.gz`, коли `voorcontrole` вже пройшов крок `structuur`). Замість цього агент надає коротку технічну нотатку (1–2 речення) для інфраструктурного агента на ПК власника (Antigravity/Claude), який має прямий SSH-доступ до `beheer@<VM-IP>`.
  B-009: VM `<VM-IP>` draait op Ubuntu 26.04.1 LTS (`systemd 259.9`, `Node 26.13.0`, `PostgreSQL 18.6`, `Caddy 2.11.7`). In `deploy/*.service` is `RestrictSUIDSGID=no` verplicht omdat `systemd 259` anders `openat2` van `GNU tar 1.35` blokkeert met `-ENOSYS`. Agenten zonder directe servertoegang vragen de eigenaar nooit om handmatig terminalcommando's uit te voeren en gissen nooit blind bij `voorcontrole`-fouten; geef bij elke release op de eerste regel de directe link naar `mijn-ruimte-<versie>.tar.gz`.
- **B-023 (з 20.11.2026 · 3-чинникова довіра оновлень, персональні ключі та вибіркове відкликання випусків):**
  1. Кожен адміністратор або делегована особа працює під власним відкличним персональним ключем (`app.uitrol_beheer_sleutels`; у БД лише префікс і SHA-256). Завантаження в розумну кумулятивну чергу (`uploaden`) завжди перевіряється сайтом і чекає схвалення власника; право делегованого встановлення (`installeren`) дозволяється лише за повної взаємної синхронізації всіх 3 чинників (`GitHub + TRACE-001` ↔ `MCP-з’єднувач ШІ + чинні правила` ↔ `Обліковий запис і права на сайті`).
  2. Кожен випуск фіксується в реєстрі змін (`app.uitrol_release_wijzigingen` — джерело `github|mcp|site|ssh`, файли, міграції, 3-чинниковий статус), доступному власнику на сторінці оновлень і ШІ через `uitrol_voorstel_status`. Для скасування одного конкретного оновлення без втрати пізніших випусків агент будує план вибіркового відкликання (чистий відкат неперетинних файлів + акуратне збереження пізніших змін у перетинних файлах + жодного руйнівного видалення міграцій БД) і готує новий компенсаційний випуск.
  B-023: Driefactorvertrouwen (`GitHub + TRACE-001` ↔ `MCP AI + geldende regels` ↔ `Site-account en persoonlijke intrekbare sleutel`) is verplicht voor gedelegeerde installatie; voor selectief intrekken van één release zonder verlies van latere updates gebruikt de agent het wijzigingsregister (`uitrol_release_wijzigingen` / `uitrol_voorstel_status`) en bouwt een schone herstelrelease.
- **B-027 · VLAG-001 (з 22.11.2026 · обов'язкові прапорці нововведень, швидкість і перехід у постійний стан):**
  1. **Без прапорця — не випускається.** Кожен пакет, що змінює поведінку (файли в `src/`, `backend/`, `shared/`, `public/`, `deploy/`, крім тестів і документації), оголошує в `UITROL-MANIFEST.json` поле `functievlaggen`: перелік `{ "sleutel": "<назва>-vN", "migratie": "NNNN_….sql" }`. Кожен прапорець додається міграцією `INSERT INTO app.feature_flags (…, aan, standaard) VALUES (…, false, false) ON CONFLICT (sleutel) DO NOTHING` з двомовним описом, щоб він одразу з'явився на сторінці «Нові можливості сайту» у вкладці «Активні». З вимкненим прапорцем сайт поводиться як попередній випуск. Для пакетів від версії `20261123-000000` `orch pakket` відхиляє пакет без прапорця (`VLAG_ONTBREEKT`), з прапорцем без міграції (`VLAG_ZONDER_MIGRATIE`) або з прапорцем, що типово ввімкнений (`VLAG_STANDAARD_AAN`).
  2. **Винятки — лише явні й вузькі:** поле `zonderVlag: { "reden": "beveiliging|herstel|documentatie|vlag-opruiming", "toelichting": "…" }` — термінове виправлення безпеки; виправлення, що лише повертає попередню поведінку; лише документація; прибирання вже постійного прапорця (п. 4). Виняток видно власникові на сторінці оновлень; усе інше без прапорця відхиляється.
  3. **Прапорці не гальмують сторінку:** стан усіх прапорців читається одним запитом на сторінку і зберігається в пам'яті застосунку (`src/functievlag-lezen.ts`, `useVlag`); жодних окремих мережевих запитів на кожен компонент і жодного очікування відмальовування через прапорець — до відповіді діє типове значення (стара поведінка). Сервер віддає прапорці з пам'яті, а не окремим запитом до бази на кожне звертання. Новий код за прапорцем підвантажується ліниво, лише коли прапорець увімкнений.
  4. **Перевірене — у постійний стан:** коли функцію перевірено й увімкнено «Для всіх», власник переносить її в «Архів». Не пізніше ніж за 30 днів після перенесення в «Архів» наступний випуск прибирає перевірку прапорця з коду (нова поведінка стає постійною, стара — видаляється) з `zonderVlag.reden = "vlag-opruiming"` і міграцією, що видаляє рядок прапорця. Сторінка «Нові можливості сайту» і `orch controleer` мають попереджати про архівні прапорці, які довше за 30 днів лишаються в коді (`VLAG_OPRUIMEN`) — ще не втілено, наступний крок.
  5. Тестувальників і частку людей (лише я / вибрані / частина) власник регулює на сторінці «Нові можливості сайту»; у разі вади функцію вимикають перемикачем без нового випуску.
  B-027 · VLAG-001: elk pakket dat gedrag wijzigt, declareert `functievlaggen` in `UITROL-MANIFEST.json` met een migratie die de vlag standaard UIT toevoegt; zonder vlag weigert `orch pakket` (`VLAG_ONTBREEKT`), behalve met een expliciete, smalle `zonderVlag`-reden. Vlaggen worden één keer per pagina gelezen en in het geheugen gehouden; geteste functies gaan via «Archief» binnen 30 dagen naar een permanente toestand en de vlagcontrole verdwijnt uit de code.
- **B-035 · VLAG-002 (з 07.12.2026 · розумне керування прапорцями, залежності, конфлікти, застарілість і сторож складання):**
  1. **Реєстр правил `VLAG_REGELS`:** кожен прапорець у `migrations/*.sql` та в коді (`useVlag`, `useVlagStaat`, `isVlagAan`, `vlagNu`, `vlagPubliekActief`, `vlagActief`) обов’язково описується в `shared/vlaggen.ts` (`VLAG_UITLEG` і `VLAG_REGELS`: `functie`, `groep`, `status: 'actief' | 'verouderd' | 'experimenteel' | 'opruimen'`, необов’язкові `vereist`, `conflicten`, `verouderd`, `parameters`).
  2. **Перевірка сумісності:** `valideerVlaggenCombinatie(standen)` у `shared/vlaggen.ts` та серверний захист у `backend/vlaggen.ts` блокують взаємно несумісні (`VLAG_CONFLICT`) і неповні (`VLAG_VEREIST_ONTBREEKT`) комбінації з HTTP 409, фіксують відмови (`owner.flags.conflict_geweigerd`) в аудиті й публікують живі діагностичні зведення через `POST /api/beheer/flags/diagnostiek` у `Vlaggen.tsx` та `Адміністрування → Діагностика`.
  3. **Сторож складання:** `npm run build` виконує `node scripts/vlaggen-bestuur-controle.mjs --stil` і зупиняє складання при незареєстрованих прапорцях (у `migrations/`, `src/`, `backend/`, `shared/`, `server/`), циклах/суперечностях у `vereist`/`conflicten` або будь-яких конфліктах/відсутніх залежностях у стандартно ввімкнених (`aan=true, standaard=true`) міграціях.
  B-035 · VLAG-002: alle SQL- en codevlaggen staan in `shared/vlaggen.ts` (`VLAG_REGELS` met `functie`, `groep`, `status`, `vereist`, `conflicten`, `verouderd`, `parameters`); `valideerVlaggenCombinatie` en `backend/vlaggen.ts` weigeren conflicten/ontbrekende vereisten (HTTP 409, `owner.flags.conflict_geweigerd`), leveren `/api/beheer/flags/diagnostiek` aan UI/Beheer en `scripts/vlaggen-bestuur-controle.mjs` bewaakt dit in `npm run build`.

---

## 6. Де що лежить · Waar staat wat

| Що | Де |
|---|---|
| Правила (людині) | `AGENTS.md` (цей файл) |
| Політика (машині) | `orchestratie/beleid.json` |
| Реєстр рішень | `orchestratie/BESLUITEN.md` |
| Відбиток правил, підпис власника | `orchestratie/regels.lock.json` |
| Публічні ключі власника | `orchestratie/eigenaar-ondertekenaars` |
| Компактний контекст (без GitHub/MCP) | `orchestratie/CONTEXT-COMPACT.md` (генерується: `node scripts/orch.mjs context`) |
| Задачі агентів | `orchestratie/taken/<TASK-ID>.json` |
| Записи передач (усі канали, прийняті й відхилені) | `orchestratie/inleveringen/<TASK-ID>-<час>.json` |
| Черга інтеграції | `orchestratie/wachtrij.json` |
| Факт встановлення (пише встановлювач/власник) | `orchestratie/geinstalleerd.json` |
| Шаблони передачі | `orchestratie/sjablonen/` |
| Пакети випуску (локально, не в git) | `uitvoer/` — `mijn-ruimte-<versie>.tar.gz` + `mijn-ruimte-<versie>-<agent>-overdracht.zip` (`orch pakket`) |
| Стан координації при злитті | `.gitattributes` (`merge=orch-staat`: версія `integratie` перемагає) |
| Журнал розробки для випуску | `orchestratie/ontwikkelarchieven/<TASK-ID>.json` (у git), `ONTWIKKELARCHIEF.json` (у тар) |
| Правила пакета випуску | `deploy/ПРАВИЛА-ПАКЕТА-РОЗГОРТАННЯ.md`, `shared/uitrol-manifest.ts`, `shared/uitrol-codes.ts` |
| Безпечне розгортання, passkey, повернення стану | `deploy/ІНСТРУКЦІЯ-БЕЗПЕЧНОГО-РОЗГОРТАННЯ.md` (§13 passkey, §15 рішення власника, §18 координація на сервері) |
| Керування з сайту / HTTP / MCP (та сама логіка, що й CLI) | `src/agenten/TabOrch.tsx`, `backend/orch-routes.ts` (`/api/owner/orch/*`), `backend/orch-opslag.ts`, `backend/orch-hulpmiddelen.ts` (`orch_*`), `shared/orch-model.ts` |
| Робоча копія координації на сервері, завантаження | `ORCH_WORTEL` (`/srv/mijn-ruimte/orch-repo`), `ORCH_INBOX` (`/srv/mijn-ruimte/orch-inbox`) |
| Підтвердження правил passkey (пише лише root) | `/var/lib/mijn-ruimte/besluit/orch-regels-bevestigd.jsonl`; копія для застосунку `/var/lib/mijn-ruimte-uitrol-status/orch-regels-bevestigd.json` |
| Доступи агентів, MCP | `deploy/ІНСТРУКЦІЯ-АГЕНТІВ-0.4.md`, `deploy/ЗЄДНУВАЧ-ПРОТОКОЛУ-КОНТЕКСТУ.md`, `deploy/ЗЄДНУВАЧ-В2.md` |
| Afstemming (задачі/конфлікти/випуски на сайті) | `shared/afstemming-model.ts`, `backend/afstemming-*.ts`, `src/afstemming-vnext/` |
| Логотипи (REESTR-LOGO-001): єдиний реєстр, власні логотипи користувачів | `src/merk/` — `<Merk>`, `MerkLogo`, `MethodeMerk`, `Logo` із `src/mcp-ui.tsx`; сервер і перший екран — `shared/merk-direct.ts`. Новий офіційний знак — рядок у `KEUZE` генератора `scripts/merk-officieel-maken.mjs` (лише вільні ліцензії, без зовнішніх CDN; походження в `src/merk/officieel/HERKOMST.json`), а не копія `<svg>`/`<path>` у компоненті, CSS чи «Макеті». Власний логотип користувача (`app.merk_gebruiker`, міграція 0300, `backend/merk-gebruiker.ts`) діє поверх системного лише для нього й у його просторі, доки не видалить або не замінить. Сторож: `tests/eenheid/merk-een-register-20261116.test.ts` |
| Облік авторства (хто, модель, що, чому) — BIJDRAGE-001 | `orchestratie/bijdragen/<TAAK-ID>/<час>-<виконавець>.json` (`orch bijdrage`, `orch bijdragen`), логіка — `scripts/orch/bijdragen.mjs` |
| Досьє функцій (уся історія напрацювань) | `orchestratie/onderwerpen/<назва>.json` (`orch onderwerp`) |
| Старт сеансу агента | `node scripts/orch.mjs begin`; для Claude автоматично — `.claude/settings.json` |
| Навички (одне джерело) | `.agents/skills/` (зокрема `klimop-architectuur`), `scripts/vaardigheden/catalogus.json`; дзеркало для агента — `beleid.json → vaardigheden.spiegels` |
| Головний архітектурний маніфест «Плющ» (`KLIMOP-001`) | `docs/hub/АРХІТЕКТУРНИЙ-МАНІФЕСТ-ПЛЮЩ.uk.md` (`docs/hub/ARCHITECTUURMANIFEST-KLIMOP.nl.md`) та досьє `orchestratie/onderwerpen/ecosysteem-klimop.json` |
| Перехідники всіх 14 інтеграцій агентів | `CLAUDE.md`, `ANTIGRAVITY.md`, `AUTOCLAW.md`, `CHATGPT.md`, `CODEX.md`, `GROK.md`, `.github/copilot-instructions.md`, `MSCOPILOT.md`, `GEMINI.md`, `.cursorrules`, `WINDSURF.md`, `CLINE.md`, `DEVIN.md`, `OPENCODE.md` |
| Спільна тека знань (поза репозиторієм) | проєктна тека `knowledge/claude/` — довідка, не джерело правил |

## 7. Команди · Opdrachten

```bash
node scripts/orch.mjs controleer                     # beleid.json, lock, перехідники, задачі, черга — усе разом
node scripts/orch.mjs vergrendel                     # оновити regels.lock.json після зміни правил (+ вища regelsVersie)
node scripts/orch.mjs context                        # згенерувати orchestratie/CONTEXT-COMPACT.md
node scripts/orch.mjs taak-start --id ORCH-001 --agent claude --basis <sha40> --tak feature/orch-001-YYYYMMDD-HHMMSS
node scripts/orch.mjs versheid --taak ORCH-001 --fase start|overdracht
node scripts/orch.mjs taak-herlees --id ORCH-001     # «я перечитав правила» після їх зміни
node scripts/orch.mjs werkruimte --taak ORCH-001     # ізольоване робоче дерево (git worktree) для задачі
node scripts/orch.mjs inleveren --bron <zip|tar.gz|patch|тека|гілка> [--kanaal mcp|http_api|web_upload] [--overdracht od.json] [--taak ID] [--zonder-tests "причина"] [--push]
node scripts/orch.mjs wachtrij toon|volgende|klaar|terugtrekken   # послідовна черга інтеграції
node scripts/orch.mjs status                         # in_progress / integrated / released / installed по задачах
node scripts/orch.mjs staat-commit                   # зафіксувати лише файли стану координації
node scripts/orch.mjs pakket --taak ORCH-001 --auteur "Імʼя" [--manifest m.json] [--testresultaten t.json] [--sig p.sig] [--uit uitvoer]
                                                     # tar.gz (UITROL-BASIS) + <versie>-<agent>-overdracht.zip; задача → released
node scripts/orch.mjs pakket-controleer --bron uitvoer/mijn-ruimte-<versie>-<agent>-overdracht.zip   # перевірка без встановлення; після успіху — обов'язкова публікація в GitHub Releases (REGELS-RELEASES-001)
node scripts/orch.mjs onderteken-bericht             # рядок, який власник підписує (ssh-keygen -Y sign -n mijn-ruimte-regels)
node scripts/orch.mjs bevestig <bericht.sig>         # записати підпис власника в lock (альтернатива — passkey на сайті, §5)
node scripts/orch.mjs begin --agent claude [--taak X] [--onderwerp meldingen]   # BIJDRAGE-001: старт сеансу — правила, навички, досьє, хто працював і хто паралельно
node scripts/orch.mjs bijdrage --taak X --agent claude --platform "Claude Code" --model claude-opus-5-5 --opdrachtgever "Імʼя" --soort herwerkt --wat "…" --waarom "…" --bouwt-voort-op <id>
node scripts/orch.mjs bijdragen [--taak X] [--onderwerp n]   # хто що робив, переробляв, доробляв
node scripts/orch.mjs onderwerp meldingen            # досьє функції: уся історія, можливості, утрачене, зауваження власника
node scripts/orch.mjs behoud --tegen <ref>           # нічого не зникло: облік, досьє, навички та їхні можливості
node scripts/orch.mjs vaardigheden-spiegel --agent claude   # завантажити навички з .agents/skills/ у теку агента
node scripts/eenheidstests.mjs orch                  # тести координації (kern, cli, inleveren, pakket, uitrol-basis, site, besluit-root)
# Те саме з сайту/MCP (backend/orch-hulpmiddelen.ts): orch_overzicht, orch_context, orch_taak_start, orch_inleveren_begin|stuk|klaar
```

## 8. Що свідомо не є правилом · Wat géén regel is

Старі операційні інструкції і документи змін лишаються довідкою про те, як працює код. Вони не додають правил понад цей файл і не скасовують його.
Якщо в них знайдено суперечність — виправити документ або додати рішення в `BESLUITEN.md`, а не мовчки обрати одне з двох.

## 9. Авторство, історія функцій і навички · Auteurschap, functiegeschiedenis en vaardigheden (BIJDRAGE-001, з 18.11.2026)

**Навіщо.** Над однією функцією працюють різні агенти й моделі, часто ізольовано один від одного. Без обліку агент бачить чужі зміни, вважає їх помилкою, переробляє заново, витрачає ліміти й час і губить напрацювання попередників. Тепер кожен, хто бере роботу, бачить, **хто, якою моделлю, що, чому й на чиїй роботі** зробив, і хто працює паралельно.
*Waarom:* verschillende agenten en modellen werken aan dezelfde functie. Zonder registratie lijkt ander werk een fout en gaat het verloren.

### 9.1 Старт сеансу — сам, без нагадувань

1. `node scripts/orch.mjs begin --agent <id> [--taak <ID>] [--onderwerp <назва>] [--tekst "<завдання>"]`. Команда нічого не змінює в git і показує: чинність правил; перелік навичок і завантажує їх у теку агента (`beleid.json → vaardigheden.spiegels`, для Claude — `.claude/skills/`); досьє функцій, що стосуються завдання (за словами задачі й зміненими файлами); внески за задачею; незавершені паралельні задачі тієї ж функції.
2. Claude Code запускає `begin --kort` автоматично на старті сеансу (`.claude/settings.json`, подія SessionStart). Інші агенти виконують команду першим кроком (§2.0); їхні перехідники вказують сюди.
3. Перш ніж створювати щось нове, добери навичку: `node scripts/vaardigheden/kies.mjs "<завдання>"`, і прочитай досьє: `node scripts/orch.mjs onderwerp <назва>`.

### 9.2 Облік авторства в кожній гілці й запиті на злиття

- Запис: `node scripts/orch.mjs bijdrage --taak <ID> --agent <id> --platform "<Claude Code | Google Antigravity | …>" --model <конкретна модель> --opdrachtgever "<людина>" --soort <вид> --wat "<що>" [--waarom "<чому>"] [--bouwt-voort-op <id запису>] [--voorganger "<опис роботи без запису: гілка, фіксація, PR>"] [--onderwerp <назва>] [--pr <N>]`.
- Види: `begin`, `nieuw`, `herwerkt` (переробив), `afgerond` (доробив), `overname` (перейняв), `samenvoeging` (об'єднав), `herstel` (повернув утрачене), `controle`, `correctie` (виправив попередній запис). Для переробки, доробки, перейняття, повернення, об'єднання й виправлення обов'язкові «чому» і «на чому будує».
- Модель — конкретна (`claude-opus-5-5`, `claude-fable-5-2`, «Gemini 4 Hydrogen (high)»), не лише «Claude» чи «Gemini». `model.bron`: `omgeving` (підтвердило середовище), `auteur` (заявив агент), `eigenaar` (сказав власник).
- Мінімум один запис на задачу; `versheid --fase overdracht` без нього червоне. Записи **не редагують і не видаляють** (`orch behoud`): помилку виправляють новим записом `correctie` (зокрема з полем `corrigeert`, що уточнює модель виконавця й зберігає первинне значення у `eerderGeregistreerd`). Кожен запис — окремий файл, тож паралельні гілки не конфліктують, а злиття нічого не губить.
- У тексті запиту на злиття — розділ «Хто що зробив» з тими самими відомостями (людина, агент, модель, вид, причина). Фіксації змін можуть мати рядки `Bijdrage-Agent:` / `Bijdrage-Model:`; джерелом правди лишається файл обліку.
- Пакет випуску (`orch pakket`) бере всі нові записи від установленої версії у `BIJDRAGEN.json` і в `UITROL-MANIFEST.json → bijdragen` та доповнює `deelnemers`; сайт показує їх у згорнутому блоці «Хто що зробив» біля учасників випуску.

### 9.3 Досьє функції — уся історія в одному місці

- `orchestratie/onderwerpen/<назва>.json`: назва й опис, слова для пошуку, файли функції (`paden`), усі задачі/гілки/запити на злиття з агентом і моделлю (`werk`), можливості з незмінним `id`, походженням і станом (`actief`, `in-ontwikkeling`, `verloren`, `vervangen` + `vervangenDoor`, `ingetrokken` лише за рішенням власника), зауваження власника, відкриті питання.
- Хто змінює файли з `paden`, той доповнює досьє в тій самій гілці. Записи роботи, можливості й зауваження **не видаляють** — лише змінюють стан із причиною (`orch behoud` стереже).
- Переробляючи функцію, спершу звір перелік можливостей: нова версія має містити всі `actief`; що не вдалося перенести — `verloren` з причиною й наступним кроком.

### 9.4 Зауваження власника — покращення конкретної речі

«Мені не подобається X» означає: не подобається саме X (вигляд, поведінка, місце кнопки), а не вся функція. Запиши в досьє `opmerkingenEigenaar`: `betreft` (що саме), `uk` (суть словами власника), `behouden` (що лишається). Змінюй лише `betreft`; решту можливостей зберігай. Не заміняй цілий складник новим «з нуля», якщо власник цього прямо не сказав.

### 9.5 Навички — одне джерело, злиття без утрат

- Канонічне місце — `.agents/skills/<назва>/SKILL.md` + запис у `scripts/vaardigheden/catalogus.json` (версія SemVer, `mogelijkheden` з незмінними `id` і полем `agenten` — хто підтримує; зокрема спільні для всіх 14 агентів `movnyi-zakon` та `klimop-architectuur`). Окремих копій навичок у теках агентів не ведуть: дзеркало генерує `begin`/`vaardigheden-spiegel`, воно позначене `.gespiegeld.json` і не потрапляє в git.
- Створив навичку — збережи її там же на гілці `feature/vaardigheid-<назва>-<РРРРММДД-ГГХХСС>` (або у своїй гілці задачі), з записом обліку, і вона піде в спільний випуск. Навички з облікового запису власника (claude.ai тощо) переносять сюди з полем `ookBekendAls`.
- Злиття навичок: версія не зменшується, навички й можливості не зникають. Якщо агент не підтримує опцію, її **не видаляють**, а позначають у `agenten`. Вивести з ужитку — лише рішенням власника (`ingetrokken`, `ingetrokkenMogelijkheden`).
- Перевірка: `node scripts/vaardigheden/valideer.mjs`, `node scripts/orch.mjs behoud --tegen <база>`.

### 9.6 Історія не губиться

Злиття лише `--no-ff`, без стискання й переписування історії. Попередні випуски, гілки й запити на злиття лишаються; закривають їх із поясненням, куди увійшло. Якщо людина помітила втрату — знайди за досьє й обліком, хто і в якій гілці її мав, познач `verloren` і поверни (`herstel`).

### 9.7 Посилання без «404» (VERWIJZING-001)

На сторінці оновлень кожна гілка, запит на злиття, міграція й задача — рядок із людською назвою, підсумком і станом («відкрито», «злито», «закрито», «гілку видалено»), а не голий номер. `orch pakket` збирає це сам з історії git і реєстру `orchestratie/verwijzingen/` у `UITROL-MANIFEST.json → verwijzingen` та `BIJDRAGEN.json`, тому видно й без GitHub. Переглянути заздалегідь: `node scripts/orch.mjs verwijzingen --sinds <база>`.

1. Перед видаленням гілки: `node scripts/orch.mjs verwijzing --soort tak --id <гілка> --gebeurtenis verwijderd --wie "<хто>" --waarom "<чому>" [--opgenomen-in "№N"]` — остання фіксація змін підставиться сама, за нею гілку можна відновити.
2. Закриваючи запит без злиття: `--soort pr --id <N> --gebeurtenis gesloten --opgenomen-in "<куди ввійшло>" --waarom "…"`.
3. Людську назву й підсумок, якщо повідомлення злиття їх не дає: `--gebeurtenis beschrijving --titel "…" --samenvatting "…"`.
4. Записи лише доповнюються. Гілка, якої немає ні в сховищі, ні в історії злиттів, ні в реєстрі, дає попередження `VERWIJZING_ONVERKLAARD` під час збирання випуску.

---

## 10. Цільова жива цифрова екосистема «Плющ» · Levend digitaal ecosysteem «Klimop» (`KLIMOP-001` / `B-024`, з 20.11.2026)

Повний двомовний текст маніфесту: [`docs/hub/АРХІТЕКТУРНИЙ-МАНІФЕСТ-ПЛЮЩ.uk.md`](docs/hub/АРХІТЕКТУРНИЙ-МАНІФЕСТ-ПЛЮЩ.uk.md) · [`docs/hub/ARCHITECTUURMANIFEST-KLIMOP.nl.md`](docs/hub/ARCHITECTUURMANIFEST-KLIMOP.nl.md). Досьє пам'яті: [`orchestratie/onderwerpen/ecosysteem-klimop.json`](orchestratie/onderwerpen/ecosysteem-klimop.json). Навичка: [`.agents/skills/klimop-architectuur/SKILL.md`](.agents/skills/klimop-architectuur/SKILL.md).

### 10.1 Статус та межі дозволу

- Маніфест «Плющ» є **цільовою архітектурною концепцією** перебудови платформи від моделі «один головний сервер → спільне ядро → центральна база → усі служби» до моделі «незалежні вузли ↔ захищена мережа ↔ розподілене зберігання ↔ ізольовані служби ↔ незалежне керування».
- **Він НЕ є дозволом на негайну зміну робочої інфраструктури.** Чинна база PostgreSQL, сервери, резервні копії, 11 піддоменів, приватне сховище М7, ключі доступу, історія змін і затверджений порядок роботи агентів зберігаються без жодної втрати даних чи можливостей (§3.2, §35 маніфесту).
- Наявність програмного складника в репозиторії **ніколи не прирівнюється** до фактично впровадженої та перевіреної наживо можливості (§3.3).

### 10.2 Сім структурних елементів, вузли, захист даних і людини

1. **Сім елементів екосистеми (§1):** **Коріння** (незалежні основи довіри без одноосібної влади), **Стебла** (автентифіковані зашифровані зв'язки з альтернативними маршрутами й від'єднанням пошкоджених ділянок), **Листя** (ізольовані функціональні складники), **Вусики** (авторизоване, обмежене й відкличне розширення без самовільного встановлення), **Живлення** (добровільний і прозорий обмін ресурсами без примусу), **Імунна система** (спостереження без розкриття приватного вмісту, самовідновлення в межах правил і поступове поширення оновлень), **Насіння** (переносність і відтворення екосистеми без єдиного творця).
2. **Чотири типи вузлів (§4):** постійні незалежні (різні середовища й ризики відмови), особисті пристрої користувачів, спеціалізовані з обмеженими правами та перехідні вузли долучення (не єдиний шлях виявлення). Сусідній вузол ніколи не вважається довіреним лише через мережеву близькість (§5).
3. **Сім рівнів шифрування та криптографія (§6–§13):** пристрій → дані (`AES-256-GCM` / `ChaCha20-Poly1305`) → передавання → зберігання (шифрування + коди відновлення втрачених фрагментів) → повноваження → відновлення → порогове управління. Поділ секретів Шаміра (§7), перевірюваний поділ Фельдмана/Педерсена (§8), проактивне оновлення часток за криптографічними епохами (§9) та порогові підписи ФРОСТ (§10) застосовуються за своїм прямим призначенням з версіонуванням криптографічних форматів і підготовкою до стандартизованої постквантової криптографії (§13). Для групових повідомлень оцінюється стандарт 9420 (§12).
4. **Захист людини та 7 категорій спільного керування (§14–§20):** незалежні процедури для втрати пристрою/ключів, хвороби, тривалої відсутності, спадкування та фізичного чи психологічного примусу (без автоматичного знищення особистих даних при підозрі на примус, §15–§17); 7 розмежованих категорій повноважень (власні дані, особисті пристрої, операційне керування вузлом, супровід коду, криптографічне підтвердження критичних змін, надзвичайне відновлення, зміна правил усієї екосистеми) та часові затримки для особливо ризикових рішень без уповільнення щоденної пошти, файлів чи календаря (§19–§20).

### 10.3 Шістнадцять спеціалізованих напрямів відповідальності агентів (§32–§34)

1) загальна архітектура; 2) міжвузловий зв'язок; 3) криптографія; 4) розподілене зберігання; 5) ідентичність; 6) відновлення; 7) захист людини; 8) система спільного керування; 9) з'єднувачі зовнішніх служб; 10) самовідновлення; 11) захист випусків; 12) перевірка безпеки; 13) швидкодія та ресурси; 14) приватність; 15) сумісність і перенесення; 16) документація та супровід. Жоден агент не може одноосібно створити, затвердити й встановити критичну зміну.

### 10.4 Обов'язкова архітектурна перевірка кожної зміни (§42 маніфесту)

Перед створенням або зміною будь-якого програмного складника кожен із 14 агентів зобов'язаний дати відповідь на 15 питань:
1. Чи виникає нова єдина точка відмови?
2. Чи не розширюються приховані повноваження?
3. Чи залишається доступним законне відновлення?
4. Чи захищено інформацію на пристрої, під час передавання й у сховищі?
5. Чи не розкриваються непотрібні метадані?
6. Чи можна відкликати створені дозволи?
7. Чи не порушується сумісність між вузлами?
8. Чи зберігається можливість ізолювати несправний складник?
9. Чи не погіршується захист людини?
10. Чи залишається зміна перевірюваною?
11. Чи є спосіб безпечного повернення?
12. Чи не збільшується залежність від початкового автора?
13. Чи не витрачаються ресурси користувачів без їхньої згоди?
14. Чи не порушуються права власників даних?
15. Чи не створюється нова небезпека для всієї мережі через один з'єднувач?

Якщо зміна порушує основні гарантії — її необхідно переглянути до впровадження.

### 10.5 Заборонені спрощення (§43 маніфесту)

Категорично заборонено: (1) називати систему абсолютно невразливою; (2) вважати кілька копій на одному сервері незалежними вузлами; (3) плутати поділ секретів із поділом файлів; (4) називати звичайне серверне шифрування повним нерозголошенням; (5) вважати пороговий підпис універсальним шифруванням; (6) довіряти вузлам лише за фактом участі; (7) автоматично надавати права випадковій більшості; (8) вважати апаратну ізоляцію абсолютним захистом; (9) автоматично відновлювати доступ без належних підтверджень; (10) приховано використовувати пристрої користувачів; (11) вимикати чинні сервери до створення незалежних альтернатив; (12) замінювати перевірені протоколи власними неперевіреними алгоритмами; (13) позначати випробування успішними без доказів; (14) встановлювати критичні оновлення без належного погодження.

### 10.6 Послідовність етапів (0–12), обов'язкові документи (25) та перші дії агентів (§36, §44, §45)

- **Послідовність етапів (§36):** Етап 0 (повний аудит) → Етап 1 (архітектурне ядро) → Етап 2 (випробувальна мережа) → Етап 3 (шифрування та зберігання) → Етап 4 (розподілені ключі) → Етап 5 (незалежна ідентичність) → Етап 6 (розподілене керування) → Етап 7 (самовідновлення) → Етап 8 (перенесення служб) → Етап 9 (захист від примусу) → Етап 10 (ширше розгортання) → Етап 11 (незалежний аудит) → Етап 12 (постійний розвиток без залежності від початкового автора).
- **Перші дії агентів (§45):** 1) аудит дійсного проєкту й живого способу встановлення → 2) цільова схема «Плющ» → 3) порівняння перевірених технологій → 4) поетапний план незалежних випусків → 5) лише потім ізольовані випробування та реалізація без зміни робочого середовища без затвердження власника. Уся документація ведеться двомовно (`uk` + `nl`, перелік 25 обов'язкових документів — у §44 маніфесту).

---

## 11. Єдина жива база сповіщень і кодів дій · Eén levend register van meldingen en actiecodes (`MELDINGEN-REGISTER-001` / `B-026`, з 22.11.2026)

Панель сповіщень («Пульт уваги, спокою та дії») охоплює всі розділи й піддомени «Мого простору». Безособові порожні картки без змісту й контексту (на кшталт колишньої заглушки «Дія в технічному просторі») заборонені. Тому під час розроблення або розширення будь-якої служби, маршруту чи дії сервера діє постійне правило розвитку проєкту:

1. **Обов'язкова реєстрація кожного коду дії та сповіщення:** кожен новий виклик `schrijfBeheerAudit` / `audit_events` і кожне нове сповіщення сервісу в тій самій зміні обов'язково вносяться до `shared/beheer-journaal.ts` (`ACTIE_LABELS` зі змістовною людською назвою двома мовами `[uk, nl]` та прив'язкою в `CATEGORIEEN`, жодного потрапляння в `'overig'`) та/або `shared/meldingen-catalogus.ts` (`MELDINGEN` із прив'язкою до схеми доказів `S1..S20`), а також отримують правило перетворення у `backend/site-activiteit.ts` (`RULES`).
2. **Відсікання технічного шуму та самосповіщень:** службові читання списків і дії всередині самої панелі сповіщень (`owner.meldingen.ecosysteem.actie`, `owner.meldingen.ecosysteem.profiel`) заносяться до `RUIS_PATROON` і `SITE_RUIS` — вони зберігаються в журналі безпеки для перевірки, але ніколи не засмічують потік дзвіночка й не породжують сповіщень самі про себе.
3. **Живий перегляд на сайті та автоматичний сторож складання:** зведена база (`shared/meldingen-register-overzicht.ts`) відкрита для перегляду й пошуку на сторінці `/melding#melding-register` (та за кнопкою «База типів» у підвалі панелі). Кожне виконання `npm run build` запускає `node scripts/meldingen-register-controle.mjs` і зупиняє складання з помилкою, щойно в `backend/` або `server/` з'являється незареєстрований код дії або некласифікований запис `'overig'`.

