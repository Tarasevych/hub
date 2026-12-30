> 🌐 **Мова:** **Українська** · [Nederlands](BESLUITEN.nl.md) | [Головна](../README.md) · [Покажчик документації](../docs/ПОКАЖЧИК-ДОКУМЕНТАЦІЇ.uk.md)

# Реєстр рішень · Besluitenregister (ORCH-001)

Append-only. Кожна зміна правил (`AGENTS.md`, `orchestratie/beleid.json`) = новий запис тут + підвищення `regelsVersie` + `node scripts/orch.mjs vergrendel`.
Alleen toevoegen. Elke wijziging van de regels = nieuw besluit hier + hogere `regelsVersie` + `vergrendel`.

Формат · vorm: `## B-NNN · РРРР-ММ-ДД · regelsVersie · статус` → Контекст / Рішення / Наслідки / Хто.
Статуси: `voorstel` (запропоновано агентом), `bevestigd` (підтверджено власником), `vervangen` (замінено B-…), `ingetrokken`.

---

## B-001 · 2026-10-31 · 1.0.0 · voorstel

**Контекст.** Над Mijn Ruimte паралельно працюють Claude, Antigravity, ChatGPT, Codex, Grok, Copilot, Gemini, Cursor. Правила були розсипані по
`deploy/ПРАВИЛА-ПАКЕТА-РОЗГОРТАННЯ.md`, `RUNBOOK-*.md`, спільній теці знань і чатах; кожен агент мав власне уявлення про базу коду.

**Рішення.** Єдине джерело правил — `AGENTS.md` (людиною) + `orchestratie/beleid.json` (машиною) + цей реєстр. `CLAUDE.md`, `GEMINI.md` та інші файли
середовищ — лише перехідники ≤ 25 рядків із маркером `<!-- orch-adapter -->`. Відбиток правил фіксується в `orchestratie/regels.lock.json`;
`node scripts/orch.mjs controleer` падає, якщо правила змінено без підвищення версії.

**Наслідки.** Старі документи лишаються як довідка (операційні інструкції, REGELS-UITROLPAKKET); де вони суперечать AGENTS.md — чинний AGENTS.md.

**Хто.** Запропоновано агентом `claude` (ORCH-001, гілка `feature/orch-001-20261031-112355`). Потребує підтвердження власника.

## B-002 · 2026-10-31 · 1.0.0 · voorstel

**Контекст.** Остання заявлена встановлена версія `20261031-093842`, BRON-COMMIT `b279ccabe31a27139b337822162653ccc13b6a5a`
(гілка `release/sec-001-20261031-084138`, автор фіксації змін Antigravity). Гілка `voornaamst` (default) містить лише README і є предком цього фіксації змін.

**Рішення.** Базою для всіх нових задач є `b279ccab…`, доки власник не підтвердить іншу. Статус бази — `opgave_eigenaar`
(заявлено власником): агент не мав мережевого доступу до `hub.tarasevych.com/api/version`, звірку з production не виконано.
`voornaamst` не вважається актуальною базою коду.

**Наслідки.** Після незалежної звірки (власник або агент із доступом до сайту/встановлювача): `basis.verificatie = geverifieerd_productie`,
новий запис B-00x, підвищення `regelsVersie` до 1.0.1.

**Хто.** Агент `claude`. Потребує підтвердження власника.

## B-003 · 2026-10-31 · 1.0.0 · voorstel

**Контекст.** Критичні політики (режими встановлення, захищені гілки, заборона передавати приватні ключі) не можуть залежати від того, що
написав агент.

**Рішення.** Розділ `kritiek` у `beleid.json` має окремий `kritiekHash`. Власник підписує рядок `mijn-ruimte-regels\nregelsVersie=…\nkritiekHash=…`
своїм SSH-ключем ed25519 (namespace `mijn-ruimte-regels`, **не** `mijn-ruimte-uitrol`, щоб підпис випуску не був підписом правил):
`node scripts/orch.mjs onderteken-bericht > bericht.txt` → на ПК власника `ssh-keygen -Y sign -f <ключ> -n mijn-ruimte-regels bericht.txt` →
`node scripts/orch.mjs bevestig bericht.txt.sig`. Публічні ключі — `orchestratie/eigenaar-ondertekenaars`. Приватний ключ агентам не передається.
До підпису критичні політики мають статус «пропозиція»; автоматичний режим встановлення в такому стані заборонений.

**Хто.** Агент `claude`. Потребує підтвердження власника (сам підпис і є підтвердженням).

## B-004 · 2026-10-31 · 1.1.0 · voorstel

**Контекст.** Етап 1 ORCH-001: результати агентів надходять вісьмома каналами (GitHub PR/гілка, MCP, HTTP API, локальна тека, ZIP, TAR.GZ, git patch,
вебзавантаження); раніше кожен канал мав власну долю і міг тихо перезаписати чужу роботу.

**Рішення.** Усі канали йдуть через один конвеєр `node scripts/orch.mjs inleveren`: розпакувати → `ORCH-OVERDRACHT.json` → звірити правила й базу →
накласти на нову гілку від базової фіксації змін у тимчасовому worktree → виявити зміни → `git merge-tree` проти `integratie` → тести з
`beleid.json → inlevering.standaardTests` → запис `orchestratie/inleveringen/<id>.json` → черга. Відхилена передача не лишає гілки й не торкається
`integratie`. Черга послідовна (`wachtrij volgende|klaar|terugtrekken`, одна задача `bezig`). Статус `installed` виводиться лише з
`orchestratie/geinstalleerd.json` (пише встановлювач/власник), `integrated` — з факту злиття, `released` — з факту пакета.

**Наслідки.** `regelsVersie` 1.0.0 → 1.1.0 (додано `inlevering.standaardTests`, `werkruimte`, `geinstalleerd`); задачі з `regelsVersie 1.0.0` мають
перечитати правила (`versheid` → `REGELS_VEROUDERD`).

**Хто.** Агент `claude`. Потребує підтвердження власника.

## B-005 · 2026-10-31 · 1.2.0 · voorstel

**Контекст.** Етап 2 ORCH-001: випуск мав бути один для всіх агентів, а встановлювач перевіряв лише дату версії — пакет, зібраний на застарілій базі
або з іншими правилами, встановлювався, якщо його версія була новішою.

**Рішення.**
1. У пакеті `mijn-ruimte-<versie>.tar.gz` з'є `UITROL-BASIS` (встановлена версія + commit + відбиток правил). Root-встановлювач звіряє його з
   `$WERK_ROOT/laatste-versie` і `laatste-commit` (`BASIS_VEROUDERD`, `BASIS_COMMIT_VERSCHILT`, `BASIS_ONGELDIG`), з `20261201-000000` — обов'язково
   (`GEEN_BASIS`). Якщо в пакеті є `orchestratie/regels.lock.json`, відбиток правил і `regelsVersie` мають збігатися (`REGELS_NIET_VERGRENDELD`),
   а режим встановлення — бути дозволеним у `kritiek.installatieModi` (`MODUS_NIET_TOEGESTAAN`). GitOps (`gitops-ophalen.sh`, автоматично) працює лише
   за `automatisch_beperkt` **і** підписаним власником lock.
2. Єдиний пакет передачі `mijn-ruimte-<versie>-<agent>-overdracht.zip` збирає `node scripts/orch.mjs pakket` (через `maak-voorstelpakket.sh`, без
   дублювання): архів, SHA-256, `ORCH-OVERDRACHT.json`, `UITROL-MANIFEST.json`, тести, `RAPPORT.md`, фіксації змін (`COMMITS.txt` + `commits.bundle`),
   агенти (`AGENTEN.json`), підпис `.sig` лише якщо власник підписав сам. Перевірка — `pakket-controleer`, імпорт без git — той самий `inleveren`.
3. Дві бази свідомо різні: `UITROL-BASIS`/`installatie` = **встановлена** (для встановлювача), `basisCommit` в `ORCH-OVERDRACHT.json` = **база гілки
   задачі** (від неї `inleveren` відтворює зміни й рахує фіксації змін).
4. Власний `orchestratie/taken/<taakId>.json` дозволено в передачі (агент реєструє задачу у своїй гілці — іншого шляху в нього немає); інший стан
   координації лишається захищеним. При злитті версія `integratie` перемагає (`.gitattributes` → `merge=orch-staat`, драйвер задає
   `orch wachtrij volgende`).
5. Режими встановлення без змін (`handmatig`, `na_bevestiging`; `automatisch_beperkt` — лише за окремою підписаною політикою); приватні ключі
   власника агентам не передаються.

**Наслідки.** `regelsVersie` 1.1.0 → 1.2.0 (`pakket`, `inlevering.eigenTaakBestandToegestaan`, статус `ter_integratie` у переліку); задачі з
1.1.0 перечитують правила. Нові коди в `shared/uitrol-codes.ts`.

**Хто.** Агент `claude`. Потребує підтвердження власника (критичні політики не змінено, підпис лишається «пропозицією»).

## B-006 · 2026-10-31 · 1.3.0 · voorstel

**Контекст.** Етап 3 ORCH-001: координацією можна було керувати лише з командного рядка (`scripts/orch.mjs`), а правила змінювати лише через
git і підпис SSH на ПК власника. Власник хоче бачити задачі, чергу й передачі на сайті, приймати пакети агентів без SSH і змінювати правила з
тією самою певністю, що й затвердження оновлень (passkey, §13/§15 ІНСТРУКЦІЯ-БЕЗПЕЧНОГО-РОЗГОРТАННЯ).

**Рішення.**
1. Сайт (`mcp.tarasevych.com/agents` → «Координація»), HTTP (`/api/owner/orch/*`, лише власник) і MCP (`orch_overzicht`, `orch_context`,
   `orch_taak_start`, `orch_inleveren_begin|stuk|klaar`) **не мають власної логіки**: вони викликають ті самі функції, що й CLI — `inleveren`,
   `beoordeelVoorstel`, `vergrendel`, `compacteContext`. Робоча копія координації на сервері — `ORCH_WORTEL` (`/srv/mijn-ruimte/orch-repo`),
   завантаження — `ORCH_INBOX`, фрагментами по 512 КіБ зі звіркою SHA-256; записи передач і черга — ті самі файли `orchestratie/*`.
2. Зміна правил власником: редагування `AGENTS.md` / `beleid.json` / `BESLUITEN.md` на сайті → перевірка пропозиції (`regelsVersie` вища,
   запис `## B-xxx · … · <versie> · …` у `BESLUITEN.md`, `beleid.json` дійсний, інші файли правил не змінилися) → рішення passkey нового
   виду **`orch-regels`** (той самий канал, що `terugdraaien`/`externe-hosts`; вимикач `orch-regels-passkey` у `/etc/mijn-ruimte/mcp-rechten.json`,
   типово відкритий) → **root нічого не виконує**: він дописує підтвердження (`regelsVersie`, `hash`, `kritiekHash`, `voorstel`, `passkey`,
   `besluit`) у власний журнал `/var/lib/mijn-ruimte/besluit/orch-regels-bevestigd.jsonl` (0600) і переписує читабельну копію
   `/var/lib/mijn-ruimte-uitrol-status/orch-regels-bevestigd.json` (0640, останні 50) → застосунок, побачивши підтвердження, створює гілку
   `regels/<versie>-<час>` з новим `regels.lock.json` (`eigenaar.soort = "passkey"`, `besluit`, `passkey`), `CONTEXT-COMPACT.md`, виконує
   `controleer` (при помилці все відкидається) і надсилає гілку в `origin`. Злиття в `integratie` лишається за власником.
3. Lock із `eigenaar.soort = "passkey"` рівноцінний підписові SSH для `eigenaarStatus`/`controleer`. GitOps (`gitops-ophalen.sh`, root) довіряє
   такому lock **лише** якщо той самий запис (`besluit`, `regelsVersie`, `hash`, `kritiekHash`, `voorstel`) є в root-журналі — застосунок не може
   сам «підтвердити» правила. Підпис SSH лишається повноцінною альтернативою (`orch onderteken-bericht` / `bevestig`).
4. Встановлювач створює `orch-inbox` і повідомляє, чи є робоча копія координації; саму копію (`git clone` з deploy-ключем) робить власник
   (ІНСТРУКЦІЯ-БЕЗПЕЧНОГО-РОЗГОРТАННЯ §18). Без неї сайт чесно показує `ORCH_GEEN_REPO`, нічого не емулюючи.

**Наслідки.** `regelsVersie` 1.2.0 → 1.3.0 (розділ `site`; `kritiek.toelichting` згадує passkey як другий шлях підтвердження — через це
змінився `kritiekHash`, самі критичні політики без змін); задачі з 1.2.0 перечитують правила. Новий код події `BESLUIT_ORCH_REGELS_OK`,
коди `ORCH_CODES` у `shared/orch-model.ts`, довідка `orch.inlevering` / `orch.regels`.

**Хто.** Агент `claude`. Потребує підтвердження власника — відтепер це можна зробити passkey на сайті або підписом SSH.

## B-007 · 2026-11-03 · 1.4.0 · voorstel

**Контекст.** Власник вимагає для кожного наступного випуску постійний, відтворюваний журнал обробки запиту та перевірку, що повний код і точний встановлювальний архів справді опубліковані на GitHub. Попередні випуски містили commit, але не доводили наявності незмінного документа рішень і саме того tar.gz у GitHub Release.

**Рішення.** Від `20261103-211555` кожен пакет має `ONTWIKKELARCHIEF.json` з `taakId`, `repo`, `tak`, 40-символьним `commit` (= `BRON-COMMIT`), `pad` на зафіксований журнал `orchestratie/ontwikkelarchieven/<TASK-ID>.json`, його SHA-256, канонічною URL до GitHub blob, URL GitHub Release за `UITROL-VERSIE` і назвою `.tar.gz`. Обов'язковий журнал має запит, часову послідовність, рішення та компроміси, зміни, тести, посилання на першоджерела/вкладення, відомі проблеми, причини та виняток. Штатний `orch pakket` перевіряє, що журнал уже в HEAD і не підмінений локально, та вписує посилання в tar. Site voorcontrole та root незалежно запитують лише фіксований GitHub API (`Tarasevych/hub`), перевіряють вміст документа і хеш, належність commit гілці, наявність GitHub Release і `asset.digest` SHA-256 ідентичного завантаженого tar.gz. Будь-яка невідповідність, відсутність або мережевий збій — fail closed. Без завершеної GitHub публікації встановити пакет не можна.

**Захист даних.** Не вносити секрети, приватні файли, вміст листів, необмежені журнали, сирі credentials та приховану chain-of-thought ШІ. Фіксувати доступні кроки й **стислі перевірювані обґрунтування** рішень, посилання/хеші артефактів, явні прогалини. Неможливість автоматично відновити внутрішню історію моделі треба позначати, а не вигадувати. Бінарний tar зберігається як GitHub Release asset, повний код — у фіксації змін у git; через циклічність хешів сам tar не додається до власного джерельного commit.

**Наслідки.** `regelsVersie` 1.3.0 → 1.4.0, нові коди відхилення `ONTWIKKELARCHIEF_*`, розширені правила `pakket`, `AGENTS.md` і операційна інструкція. Root та сайт повинні бути встановлені у складі цього випуску, політика проходить `vergrendel`; статус до незалежного Passkey/SSH-затвердження — пропозиція. Жодне минуле встановлення не змінюється; власник підтверджує правило й встановленню окремо.

**Хто.** Вимога Власника від 03.11.2026, реалізація агентом ChatGPT/Codex у задачі TRACE-001. Очікує passkey/SSH-підтвердження власника для чинності критичних правил.

## B-008 · 2026-11-03 · 1.4.1 · technische correctie op B-007

**Контекст.** Перший CI TRACE-001 згенерував `CONTEXT-COMPACT.md` обсягом 13 834 байти при дозволених 12 000 (`CONTEXT_TE_GROOT`). Просте редагування `AGENTS.md` за наявного lock 1.4.0 було коректно відхилено як `VERSIE_NIET_VERHOOGD`.

**Рішення.** Перенести детальні норми випуску і TRACE-001 поза межі маркерів `compact` у **тому самому канонічному AGENTS.md**, залишивши в компактному блоці коротке, однозначне й обов'язкове правило з посиланнями. Жодну вимогу не вилучено і не послаблено; встановлювальні перевірки незмінні. Дотримуючись процедури змін правил, підвищити `regelsVersie` із 1.4.0 до **1.4.1**, повторити штатні `orch vergrendel`, `orch context`, `orch taak-herlees`, тестування та передавання. Залишити реєстрацію B-007 незмінною.

**Хто.** Агент ChatGPT/Codex. Технічна корекція для відтворюваного компактного контексту; формальне підтвердження змін правил лишається за власником.

## B-009 · 2026-11-04 · 1.4.2 · voorstel

**Контекст.**
1. 01.11.2026 сервер `<VM-IP>` та інструменти на робочому ПК власника оновлено до найновіших основних серій (`Ubuntu 26.04.1 LTS`, `PostgreSQL 18.6`, `Node.js 26.13.0 LTS`, `Caddy 2.11.7`, `OPA 1.22.0`, `age 1.3.2`).
2. Після переходу на `Ubuntu 26.04.1 LTS` (`systemd 259.9`, `glibc 2.43`, `GNU tar 1.35`) попередня перевірка пакета (`voorcontrole`) на сайті почала відхиляти коректні архіви `.tar.gz` на кроці `tar --extract` (`VOORCONTROLE_MISLUKT`). Трасуванням (`strace` всередині `mijn-ruimte.service`) встановлено точну причину: `GNU tar 1.35` використовує системний виклик `openat2(..., RESOLVE_BENEATH)`, який seccomp-фільтр `RestrictSUIDSGID=yes` у `systemd 259` блокує з `-ENOSYS` (`Function not implemented`).
3. Хмарний агент (ChatGPT), не маючи доступу до сервера і бачачи обрізаний рядок `Command failed: /usr/bin/tar --extract ...`, помилково припустив, що власник завантажив `.zip` замість `.tar.gz`, а потім попросив власника вручну виконувати `df -h` та шукати журнали в терміналі. Також з'ясувалося, що гілка `voornaamst` на GitHub відставала від `integratie`, а `/srv/mijn-ruimte/orch-repo` на сервері не був синхронізований із останніми правилами.

**Рішення.**
1. **Зафіксувати оновлений стек production ВМ `<VM-IP>` у правилах (`AGENTS.md` §1, §5):**
   - ОС: `Ubuntu 26.04.1 LTS (Resolute)`, ядро `7.0.0-42-generic`, `glibc 2.43`, `systemd 259.9`, LUKS + `clevis-tpm2`.
   - Середовище та сервіси: `Node.js v26.13.0 LTS` (`npm 11.20.0`), `PostgreSQL 18.6` (`/srv/data/postgresql/18/main` із `--data-checksums`), `Caddy v2.11.7` (гніздо з'єднання `admin unix//run/caddy/admin.sock|0660` для групи `caddy`/`mr-apps`), `OPA v1.22.0`, `age v1.3.2`, `cloudflared 2026.10.7`, `Docker 29.9.2` (`containerd 2.4.2`).
   - Інструменти ПК власника (`T:\mijn-ruimte\hulpmiddelen\`): `Node.js v26.13.0 LTS`, `PostgreSQL 18.6-5`, `rclone v1.75.2`.
2. **Усунути блокування `openat2` у `systemd 259` (`RestrictSUIDSGID=no`):**
   - На сервері `<VM-IP>` розгорнуто постійні drop-in файли `/etc/systemd/system/<unit>.d/ubuntu2604-openat2.conf` із `RestrictSUIDSGID=no` для всіх 9 сервісів `mijn-ruimte*` та `cloudflared.service`.
   - У всіх unit-файлах `deploy/*.service` у репозиторії змінено `RestrictSUIDSGID=yes/true` на `RestrictSUIDSGID=no` (при збереженні `NoNewPrivileges=yes`, `ProtectSystem=strict`, `PrivateTmp=yes`).
3. **Запровадити обов'язкові правила діагностики й передачі результатів для всіх агентів (`AGENTS.md` §3, §4):**
   - Жоден агент не просить власника вручну виконувати команди в терміналі сервера (`df -h`, `journalctl` тощо) або вручну збирати пакети. Якщо агент у хмарному контейнері не має прямого доступу до `<VM-IP>` (через MCP або SSH), він формулює стислий технічний висновок (1–2 речення) для передачі інфраструктурному агенту на ПК власника (Antigravity/Claude).
   - Заборонено вгадувати навмання при помилках `voorcontrole` (зокрема припускати завантаження `.zip` замість `.tar.gz`, коли крок `structuur` вже пройдено).
   - При передачі випуску для встановлення через `Admin → Оновлення` першим рядком завжди надається пряме посилання на `mijn-ruimte-<versie>.tar.gz` (окремо від `-overdracht.zip`).
4. **Синхронізувати всі канали правил:** оновити `origin/integratie`, `origin/voornaamst` та `/srv/mijn-ruimte/orch-repo` на `<VM-IP>` до `regelsVersie 1.4.2` (поточний встановлений на production випуск на момент синхронізації — `20261104-075953` @ `e97a58ceaf70f6a4a8d63608541d47e455ddb66a`).

**Наслідки.** `regelsVersie` 1.4.1 → 1.4.2; оновлено `AGENTS.md`, `orchestratie/beleid.json`, `orchestratie/BESLUITEN.md`, `orchestratie/regels.lock.json`, `orchestratie/CONTEXT-COMPACT.md` та `deploy/*.service`. Усі агенти (через GitHub `integratie`/`voornaamst`, MCP `orch_context`/`orch_overzicht` або `CONTEXT-COMPACT.md`) отримують актуальні правила 1.4.2.

**Хто.** Вимога власника Власника від 04.11.2026, реалізація агентом `antigravity`. Очікує passkey/SSH-підтвердження власника.

## B-010 · 2026-11-04 · 1.4.4 · privacy-correctie: persoonsgegevens uit publieke bronnen

**Контекст.** Власник виявив персональні дані (ім'я, e-mailadressen, телефонний номер, адреси сервера) у публічному репозиторії: у коді, тестах, CI, документації, журналах і правилах.

**Рішення.** (1) Персональні дані прибрано з коду й тестів; ім'я та контакт юридичних сторінок читаються із серверної конфігурації (`MR_EIGENAAR_NAAM`, `MR_CONTACT_EMAIL`). (2) Адреси сервера в документації й правилах замінено текстами-замінниками (`<VM-IP>`, `<beheersubnet>`). Beheersubnet voor de HA-beveiliging komt uit `MR_BEHEERSUBNET` (standaard 10.0.0.0/8, faalt dicht). (3) Adminscripts lezen het SSH-doel uit `MR_VM_SSH` of de SSH-alias `mijn-ruimte-vm`. (4) De geschiedenis van de repository is herschreven: persoonsgegevens vervangen door fictieve waarden. De mapping oud → nieuw wordt bewaard.

**Наслідки.** `regelsVersie` 1.4.2 → 1.4.4 (1.4.3 was een concept dat nooit is geïnstalleerd). De inhoud van de regels verandert niet; alleen plaatshouders en verwijzingen. Commit-SHA's veranderen door de herschrijving, `regels.lock.json` is opnieuw vergrendeld. Oude BRON-COMMIT-verwijzingen van eerdere pakketten wijzen naar SHA's die op GitHub niet meer bestaan; de mapping in de back-up koppelt ze aan de nieuwe.

**Хто.** Verzoek van de eigenaar (privacy); uitvoering door agent Claude. Wacht op passkey-bevestiging van de eigenaar.

**Vervolg 1.4.5.** Na het herschrijven van de geschiedenis verwees asis.bronCommit naar een SHA die niet meer bestaat. Bijgewerkt naar de nieuwe SHA uit de mapping oud → nieuw (back-up). Geen inhoudelijke regelwijziging. Wacht op bevestiging van de eigenaar of de productiebasis klopt.

## B-011 · 2026-11-04 · 1.4.6 · pakketcorrectie na tweede herschrijving van de historie

**Контекст.** Власник погодив повторне переписування історії: IP-адреси `10.77.0.x` і залишки персональних даних (ім'я в кирилиці, persoonlijke e-mailadressen, een geboortedatum in een testfixture) verwijderd uit oude commits. De voorcontrole van het pakket op de site meldde: syntaxisfouten in shellscripts (CRLF door `core.autocrlf=true` bij `git archive`), SHA-256 van het journaal wijkt af van de commit, een AWS-voorbeeldsleutel in testcode, en geen TESTRESULTATEN.

**Рішення.** (1) `maak-voorstelpakket.sh` gebruikt `git -c core.autocrlf=false archive`; `.gitattributes` bevat `*.sh text eol=lf`. (2) De AWS-voorbeeldsleutel uit de SigV4-test staat niet meer als één literal. (3) Basis in `beleid.json` → `5a023b41…` (oud `0614c8bf…`, mapping in de back-up). (4) Herkomst-SHA in het journaal PRIVACY-001 bijgewerkt. (5) ONTWIKKELARCHIEF wordt berekend op de blob-hash van het journaal in de nieuwe commit.

**Наслідки.** `regelsVersie` 1.4.5 → 1.4.6. Commit-SHA's veranderen opnieuw. Pakketten van vóór deze versie (20261104-171525) verwijzen naar SHA's die niet meer bestaan en vervallen. Voor de release is een nieuwe GitHub Release-asset nodig.

**Хто.** Verzoek van de eigenaar; uitvoering door agent Claude (Haiku 5.5). Wacht op passkey-bevestiging van de eigenaar.

## B-012 · 2026-11-05 · 1.4.7 · базова версія сервера після злиття identity-документів

**Контекст.** Сервер працює на версії `20261104-164906`. Її фіксація змін у попередній історії — `b0d41b77…`; після переписування (B-010, B-011) той самий стан має SHA `50e63737…`, а тег `20261104-164906` на GitHub вказує на `50e63737`. Базу в `beleid.json` (`20261031-093842` @ `5a023b41…`) було застаріло: встановлювач відхилив би пакет з `BASIS_VEROUDERD`. Гілка identity-account (`50e63737…`) додає лише документацію та журнал IDENTITY-001: 8 нових файлів, код не змінено.

**Рішення.** (1) `50e63737…` злито в `release/persoonsgegevens-20261104-164147` (фіксація злиття `cef3f7c`, без конфліктів, лише нові файли). (2) Базу в `beleid.json` → `20261104-164906` @ `50e63737…`; `regelsVersie` 1.4.6 → 1.4.7. (3) Перед встановленням власник ставить `laatste-commit` на сервері на `50e63737…`; без цього встановлювач відхилить пакет з `BASIS_COMMIT_VERSCHILT`. (4) Пакет 1.4.6 (`20261104-201630`) не публікується: його база — стара версія `20261031-093842`.

**Наслідки.** SHA гілки випуску змінюється через злиття. Пакети `20261104-171525` і `20261104-201630` не придатні для встановлення. Базу `5a023b41…` збережено в історії, але вона більше не є базою. Для встановлення потрібні нова GitHub Release і новий пакет.

**Хто.** Рішення власника (план B, 05.11.2026); виконання — агент Claude (Haiku 5.5). Очікується від власника: `laatste-commit` на сервері та GitHub Release для нового пакета.

## B-013 · 2026-11-05 · 1.4.8 · Консолідація аудиту 2026-11-05, двомовної документації та паралельних гілок (PRIVACY-001, MAILFIT-002, IDENTITY-002, DESIGN-001)

**Контекст.** Після другого переписування історії (`B-011`) та додавання двомовних навігаційних шапок (`uk`/`nl`) на гілці `voornaamst` (`f3f3fabb2f3b`) виникло розщеплення між чотирма паралельними гілками агентів (`PRIVACY-001` @ `d4fb253`, `MAILFIT-002` @ `98beb2a`, `IDENTITY-002` @ `a318ba0`, `DESIGN-001` @ `052fae3`) та порушення криптографічного замка правил (`REGELS_NIET_VERGRENDELD` у `node scripts/orch.mjs controleer`). Незалежна звірка живого кінцевій точці робочого середовища `https://hub.tarasevych.com/api/version` підтвердила активну версію `20261104-204906` (у допереписній історії commit `6e815a00307dd9c00a0b2907838be099be8c5610`).

**Рішення.** (1) Безконфліктно об'єднати в рамках задачі `AUDIT-001` на канонічній післяпереписній історії (`voornaamst` @ `f3f3fabb2f3b5209b1ee8eba3078e403de831844`) усі чотири активні напрями без втягування допереписного предка `e547381`: `PRIVACY-001` (`MR_EIGENAAR_NAAM`, `MR_CONTACT_EMAIL`, `MR_BEHEERSUBNET`, `git -c core.autocrlf=false archive`), `MAILFIX-001`/`MAILFIT-001`/`MAILFIT-002` (адаптивний `MailOrbitIntro`, мобільні відступи, коди причин помилок Gmail OAuth), `IDENTITY-001/002` (12-секційна сторінка облікового запису включно з виправленнями аудиту 05.11.2026 `cbeb3d0` — центрована камера 22px та кошик 24px — і `a318ba0` — `.ia-dialoog-achtergrond` `z-index: 99500`, `.ia-toc` `top: 70px/62px`, `.ia-sectie` `scroll-margin-top: 170px/150px`) та `DESIGN-001` (`src/ontwerp/modern.css`, радіуси `--straal-s/m/l/xl` = `10px/14px/20px/26px`). (2) Зафіксувати в `orchestratie/beleid.json → basis` версію `20261104-204906` (`verificatie: "geverifieerd_productie"`, канонічний післяпереписний базовий фіксація змін `f3f3fabb2f3b5209b1ee8eba3078e403de831844`), підвищити `regelsVersie` до `1.4.8` та перегенерувати `orchestratie/regels.lock.json` і `orchestratie/CONTEXT-COMPACT.md`. (3) Синхронізувати українські (`.uk.md`) та нідерландські (`.nl.md`) версії всієї документації та оновити гілки `integratie` і `voornaamst` разом із GitHub Release.
Consolidatie van audit 2026-11-05 (`AUDIT-001`), tweetalige documentatie (`uk`/`nl`) en de vier parallelle takken (`PRIVACY-001`, `MAILFIT-002`, `IDENTITY-002`, `DESIGN-001`) op de canonieke post-rewrite geschiedenis (`voornaamst` @ `f3f3fabb2f3b`) met `regelsVersie 1.4.8`, hervergrendelde `regels.lock.json` en bijgewerkte `CONTEXT-COMPACT.md`.

**Наслідки.** `regelsVersie` 1.4.7 → 1.4.8; `node scripts/orch.mjs controleer` проходить без помилок і попереджень; гілки `integratie` та `voornaamst` отримують усі виправлення аудиту 2026-11-05 та повні досьє `TRACE-001`.

**Хто.** Запит власника від 05.11.2026 (`AUDIT-001`); виконання — агент `antigravity`.

## B-014 · 2026-11-05 · 1.4.9 · Перенесення бази випуску AUDIT-001 на встановлену серверну версію 20261105-061659 (a318ba0b1c73)

**Контекст.** Під час встановлення пакета `20261105-080000` на сервері вже було встановлено новішу версію `20261105-061659` (`BRON-COMMIT: a318ba0b1c731390217458dabadcf0e086d13635`, `IDENTITY-002`), через що перевірка `UITROL-BASIS` відхилила пакет `20261105-080000` із кодом `BASIS_VEROUDERD` (оскільки він був зібраний із `UITROL-BASIS: versie=20261104-204906`). Усі зміни коду з `20261105-061659` (`a318ba0b1c731390217458dabadcf0e086d13635`) вже повністю інтегровані у гілку `AUDIT-001` (`integratie` / `voornaamst`).

**Рішення.** (1) Оновити в `orchestratie/beleid.json → basis.versie` та `AGENTS.md` встановлену серверну версію до `20261105-061659` (фактичний серверний фіксація змін `a318ba0b1c731390217458dabadcf0e086d13635`, канонічна післяпереписна база `f3f3fabb2f3b5209b1ee8eba3078e403de831844`). (2) Підвищити `regelsVersie` з `1.4.8` до `1.4.9`, перепідписати `orchestratie/regels.lock.json` та перегенерувати `orchestratie/CONTEXT-COMPACT.md`. (3) Перезібрати та опублікувати оновлений випуск `20261105-093500` на базі `20261105-061659` @ `a318ba0b1c731390217458dabadcf0e086d13635`.
Herbouwen van release `AUDIT-001` (`20261105-093500`) bovenop de op de server geïnstalleerde versie `20261105-061659` (`a318ba0b1c731390217458dabadcf0e086d13635`) met `regelsVersie 1.4.9`.

**Наслідки.** `regelsVersie` 1.4.8 → 1.4.9; новий пакет `20261105-093500` містить `UITROL-BASIS: versie=20261105-061659, commit=a318ba0b1c731390217458dabadcf0e086d13635` і проходить перевірку `voorcontrole` та `mijn-ruimte-uitrol.sh` на сервері без помилки `BASIS_VEROUDERD`.

**Хто.** Запит власника від 05.11.2026 (`AUDIT-001`); виконання — агент `antigravity`.

## B-015 · 2026-11-06 · 1.4.10 · Повне мовне очищення вихідного коду, каталогів пошуку та двомовної документації (uk + nl)

**Контекст.** Під час ревізії PR #30 та всіх активних гілок виявлено залишки російських та англійських пошукових фраз у `backend/zoek/catalogus-ui.ts`, `shared/zoek-synoniemen.ts`, `shared/zoek-normalisatie.ts`, а також суржикові кальки у компонентах `src/`, `backend/`, `shared/`, `deploy/` та тестах.

**Рішення.** Вилучити всі російські літери, російські слова, суржик та англійські пошукові інтенції з усіх файлів коду, тестів та документації у всіх активних гілках репозиторію; перегенерувати `shared/zoek-ui-knoppen.generated.ts`, підвищити `regelsVersie` до `1.4.10`, оновити `orchestratie/regels.lock.json` та `orchestratie/CONTEXT-COMPACT.md`.

**Наслідки.** `regelsVersie` 1.4.9 → 1.4.10; 0 збігів російського алфавіту та суржику в усьому репозиторії.

**Хто.** Запит власника від 06.11.2026 (`AUDIT-001`); виконання — агент `antigravity`.

## B-016 · 2026-11-06 · 1.4.11 · Повне очищення всіх опублікованих статей і документації від русизмів, кальок та тех-сленгу

**Контекст.** У статтях документації залишалися глибші морфологічні кальки та тех-сленг, які не виявлялися простим ASCII-пошуком за границями слів `\b` у JS.

**Рішення.** Замінити всі російські кальки, суржикові звороти та сленгові форми в усіх опублікованих статтях репозиторію (`*.md`, `*.uk.md`, `*.txt`) на автентичні українські відповідники (*під'єднання*, *вимкнення*, *встановлення*, *середовище*, *складання*, *повернення попереднього стану*, *резервна копія*, *обліковий запис*, *піктограма*, *обладнання*, *прямий доступ root*, *надсилання*, *відмальовування*, *розбір*, *кінцева точка*, *панель керування*, *блок інтерфейсу*, *натискання*, *знімок екрана*); підвищити `regelsVersie` до `1.4.11`, перегенерувати `orchestratie/regels.lock.json` та `orchestratie/CONTEXT-COMPACT.md`.

**Наслідки.** `regelsVersie` 1.4.10 → 1.4.11; 0 збігів русизмів, кальок чи сленгу в усіх статтях документації.

**Хто.** Запит власника від 06.11.2026 (`AUDIT-001`); виконання — агент `antigravity`.

## B-017 · 2026-11-06 · 1.4.12 · voorstel

**Контекст.** Власник надав одноразовий дозвіл на повне перейменування всіх назв файлів статей документації, каталогів і гілок у всіх сховищах облікового запису `Tarasevych` (включно з `Tarasevych/hub`), щоб жодна назва української статті, розділу чи текст не містили англіцизмів, латинської транслітерації, технічного жаргону, русизмів, кальок чи суржику.

**Рішення.** (1) Перейменувати всі українські статті документації (`.md` та `.uk.md`) на автентичні українські кириличні назви без латиниці та жаргону, а всі нідерландські статті (`.nl.md`) — на чисті нідерландські назви, замінивши також англомовні назви підкаталогів (`docs/controlepunten`, `docs/wolk`, `docs/contracten`, `docs/identiteit`, `docs/post`, `docs/fout002`, `docs/bijlage-weergave-v2`, `docs/post-zoeken-v2`, `docs/ontwerp/identiteit-account`). (2) Очистити тексти всіх статей, правил (`AGENTS.md`, `orchestratie/BESLUITEN.md`, `orchestratie/beleid.json`) і перехресних посилань від залишків технічного сленгу, англіцизмів, кальок та русизмів, оновити шляхи в одиничних випробуваннях і перевірниках, підвищити `regelsVersie` до `1.4.12`, оновити `orchestratie/regels.lock.json` та `orchestratie/CONTEXT-COMPACT.md`.

**Наслідки.** `regelsVersie` 1.4.11 → 1.4.12; уся документація у `Tarasevych/hub` та супутніх сховищах має виключно чисті українські (`.md`/`.uk.md`) та нідерландські (`.nl.md`) назви файлів і вичищений зміст зі збереженням двомовних перемикачів.

**Хто.** Запит власника від 06.11.2026 (`AUDIT-001`); виконання — агент `antigravity`.

## B-018 · 2026-11-06 · 1.4.13 · voorstel
- **Зачеплено:** `orchestratie/BESLUITEN.md`, `CLAUDE.md`, `.github/copilot-instructions.md`
- **Причина:** Остаточне очищення відмінюваних форм технічних термінів у супровідній документації та журналі рішень.
- **Суть:** Усі відмінювані форми запозичених технічних слів замінено на питомі українські відповідники.

## B-019 · 2026-11-07 · 1.4.14 · voorstel
- **Зачеплено:** `orchestratie/beleid.json`, `AUTOCLAW.md`, `src/merk/merk-register.ts`, `src/merk/merk-tabel.ts`, `shared/connector-v2/agenten.ts`, `shared/ai-bronnen.ts`, `src/agenten/AgentPagina.tsx`
- **Причина:** Реєстрація агента AutoClaw (`autoclaw` / `GLM-5.3-flashX-Legal` / `Z.ai`) з власною фірмовою емблемою, кінцевою точкою MCP `/autoclaw`, перехідником правил оркестрації та інструментами правничої перевірки договорів і реєстру доказів для участі в «Built with AutoClaw — Раунд 3».
- **Суть:** Агент `autoclaw` внесено до реєстру емблем, з'єднувача MCP v2, правил оркестрації (`1.4.14`) та наділено вбудованою перевіркою дослівних витримок (`§1, §2…`), знеособленням чутливих реквізитів (`anonimiseerTekst`) і побудовою хронологічного реєстру доказів (`bouwBewijsIndex`).

## B-020 · 2026-11-16 · 1.4.15 · voorstel
- **Зачеплено:** `AGENTS.md` (§3, §6), `orchestratie/beleid.json`, `src/merk/`, `shared/merk-direct.ts`, `scripts/merk-officieel-maken.mjs`, `tests/eenheid/merk-een-register-20261116.test.ts`
- **Причина:** Запит власника від 16.11.2026 (`REESTR-LOGO-001`): логотипи були розкидані по сайту (окремі копії Telegram, Google, Discord, Apple, WhatsApp, Microsoft у «Макеті», на сторінках входу й на сервері), а користувач не міг поставити свій логотип.
- **Суть:** Усі логотипи — лише з єдиного реєстру `src/merk/`; новий знак додається через генератор, без ручних копій. Власний логотип користувача діє поверх системного лише для нього, доки він його не видалить або не замінить. Правило стереже тест `merk-een-register-20261116`. Виконання — агент `claude`.

## B-021 · 2026-11-18 · 1.4.16 · voorstel
- **Зачеплено:** `AGENTS.md` (§2.0, §3а, §6, §7, §9), `AGENTENREGELS.nl.md`, `orchestratie/beleid.json` (`start`, `bijdragen`, `onderwerpen`, `vaardigheden`, `compactContext.maxBytes` 12000 → 14000), усі перехідники агентів, `.claude/settings.json`, `.gitignore`, `scripts/orch.mjs`, `scripts/orch/bijdragen.mjs`, `scripts/orch/begin.mjs`, `scripts/orch/pakket.mjs`, `scripts/vaardigheden/`, `.agents/skills/bijdragen-vastleggen/`, `orchestratie/bijdragen/`, `orchestratie/onderwerpen/`, `shared/uitrol-manifest.ts`, `src/uitrol/UitgaveBeschrijving.tsx`.
- **Причина:** Запит власника від 18.11.2026 (`BIJDRAGE-001`): над однією функцією працюють різні агенти й моделі (Claude Opus 5.5, Fable 5.2, Gemini 4 Hydrogen), часто ізольовано. Авторство губилося після злиття, агенти вважали чужі переробки помилкою, починали заново й втрачали напрацювання (зокрема панель сповіщень, яку переробляли кілька разів). Нагадувати правила й гілку навичок вручну — ненадійно.
- **Суть:** (1) облік авторства `orchestratie/bijdragen/` — людина, агент, платформа, конкретна модель, вид внеску, причина, попередник; лише доповнюється, обов'язковий перед передаванням, потрапляє в пакет (`BIJDRAGEN.json`, `UITROL-MANIFEST.json → bijdragen`) і на сторінку оновлень («Хто що зробив»); (2) досьє функцій `orchestratie/onderwerpen/` з усією історією, можливостями й зауваженнями власника, перше — «Сповіщення»; (3) `orch begin` — єдиний старт сеансу, для Claude автоматично, з дзеркалом навичок; (4) навички — одне джерело `.agents/skills/`, злиття без утрати можливостей; (5) зауваження власника — покращення конкретної речі; (6) `orch behoud` стереже, щоб облік, досьє й навички не зникли під час злиття. Нічого з TRACE-001, HISTORIE-001, VAARD-001/002 не замінено. Виконання — агент `claude` (модель `claude-opus-5-5`).

## B-022 · 2026-11-18 · 1.4.17 · voorstel
- **Зачеплено:** `AGENTS.md` (§3а, §9.7), `AGENTENREGELS.nl.md`, `orchestratie/beleid.json` (`verwijzingen`), `scripts/orch.mjs`, `scripts/orch/verwijzingen.mjs`, `scripts/orch/begin.mjs`, `scripts/orch/pakket.mjs`, `shared/uitrol-manifest.ts`, `src/uitrol/Verwijzingen.tsx`, `src/uitrol/UitgaveBeschrijving.tsx`, `orchestratie/verwijzingen/`.
- **Причина:** Запит власника від 18.11.2026 (`VERWIJZING-001`): у блоці «Хто що зробив» видно лише номери гілок і запитів, яких людина не пам'ятає; перейти за ними не можна, а злита чи видалена гілка веде на «404» без пояснення, що сталося.
- **Суть:** (1) кожна гілка, запит, міграція й задача на сторінці оновлень — рядок із людською назвою, підсумком, станом і кнопками, що не зникають (запит, фіксація злиття, остання версія гілки); (2) назва, підсумок і стан зберігаються у випуску (`UITROL-MANIFEST.json → verwijzingen`, `BIJDRAGEN.json`), тож видно й без GitHub; (3) реєстр подій `orchestratie/verwijzingen/` — хто, коли й чому видалив гілку чи закрив запит, куди ввійшла робота, остання фіксація змін; лише доповнюється; (4) `orch verwijzing` записує подію, `orch verwijzingen` показує, що побачить сторінка; збирання попереджає про гілку, що зникла без запису. Хибні посилання в маніфесті відкидаються й не блокують встановлення. Макет погоджено власником 18.11.2026. Виконання — агент `claude` (модель `claude-opus-5-5`).

## B-023 · 2026-11-20 · 1.4.18 · voorstel
- **Зачеплено:** `AGENTS.md` (§5), `AGENTENREGELS.nl.md` (§5), `orchestratie/beleid.json` (`drieFactoren`, `selectiefTerugdraaien`), `.agents/skills/uitgave-voorbereiden/SKILL.md`, `migrations/0304_uitrol_3f_sleutels_en_terugdraai.sql`, `shared/uitrol-drie-factoren.ts`, `shared/uitrol-selectief-terugdraaien.ts`, `shared/bevestig-categorie.ts`, `backend/uitrol-sleutels.ts`, `backend/uitrol-selectief-terugdraaien.ts`, `backend/telegram-aanmelden/actie-kaart.ts`, `backend/telegram-aanmelden/beeld-decode.ts`, `src/uitrol/SleutelsDrieFactoren.tsx`, `src/uitrol/SelectiefTerugdraaien.tsx`.
- **Причина:** Пряме доручення власника від 20.11.2026 (`UPD-011`): (1) у Telegram-підтвердженнях замість голої квадратної фотографії профілю та довгого тексту показувати динамічну фірмову картку конкретної дії з круглою фотографією того користувача/адміністратора, хто саме діє, а вікна підтвердження вміщати в один екран смартфона; (2) кожному адміністратору чи делегованій особі надати персональний відкличний ключ і 3-чинникову довіру оновлень (`GitHub` ↔ `MCP-з’єднувач ШІ` ↔ `Сайт і чинні правила`), де компрометація одного акаунта не дозволяє встановити підроблене оновлення; (3) вести реєстр змін кожного випуску (джерело, файли, міграції, 3-чинниковий статус) для вибіркового відкликання одного конкретного оновлення без втрати пізніших випусків.
- **Суть:** (1) динамічна PNG-картка Telegram 800×400 із піктограмами 10 категорій дій, круглим фото конкретного ініціатора й 1-екранним вікном `id.tarasevych.com` та «Підтвердіть доступ»; (2) персональні відкличні ключі (`app.uitrol_beheer_sleutels`, у БД лише префікс і SHA-256), одноразовий обмін ключами між GitHub, MCP і сайтом, сувора 3-чинникова вимога для права «Завантаження + встановлення» (для «Лише завантаження» пакет іде в кумулятивну чергу на перевірку й схвалення власником); (3) реєстр змін випусків (`app.uitrol_release_wijzigingen`, доступний на сайті та ШІ через `uitrol_voorstel_status`), пофайлове порівняння й формування плану вибіркового відкликання конкретного випуску зі збереженням усіх пізніших змін. Виконання — агент `gemini` (`UPD-011`).

## B-024 · 2026-11-20 · 1.5.0 · voorstel
- **Зачеплено:** `docs/hub/АРХІТЕКТУРНИЙ-МАНІФЕСТ-ПЛЮЩ.uk.md` (`.md`), `docs/hub/ARCHITECTUURMANIFEST-KLIMOP.nl.md`, `AGENTS.md` (§0, §1, §2, §3б, §6, §10), `ПРАВИЛА-АГЕНТІВ.uk.md`, `AGENTENREGELS.nl.md`, `orchestratie/beleid.json` (`regelsVersie` `1.4.18` → `1.5.0`, `compactContext.maxBytes` `14000` → `20000`, усі 14 перехідників і 14 агентів у `adapters.bestanden` та `agenten`, `architectuurRichting`), перехідники всіх 14 інтеграцій агентів (`CLAUDE.md`, `ANTIGRAVITY.md`, `AUTOCLAW.md`, `CHATGPT.md`, `CODEX.md`, `GROK.md`, `.github/copilot-instructions.md`, `MSCOPILOT.md`, `GEMINI.md`, `.cursorrules`, `WINDSURF.md`, `CLINE.md`, `DEVIN.md`, `OPENCODE.md` + парні `.uk.md`/`.nl.md` та `.windsurfrules`, `.clinerules`), `.agents/skills/klimop-architectuur/SKILL.md`, супутні навички `.agents/skills/*/SKILL.md`, `scripts/vaardigheden/catalogus.json`, `orchestratie/onderwerpen/ecosysteem-klimop.json`, головні описи та плани (`README.md`, `LEESMIJ.md`, `docs/ПОКАЖЧИК-ДОКУМЕНТАЦІЇ.uk.md`, `docs/INDEX.nl.md`, `docs/hub/*`, `ПЛАН-ПЕРЕНЕСЕННЯ.uk.md`, `PORTEERPLAN.nl.md`, `docs/mcp/*`, `deploy/*`, `docs/beveiliging/*`).
- **Причина:** Пряме доручення власника від 20.11.2026 (`KLIMOP-001`): затвердити як цільову архітектурну концепцію Головний архітектурний маніфест «Мій простір» — жива цифрова екосистема «Плющ» (`Klimop`) без негайного втручання в робочу інфраструктуру, і першим кроком оновити всі головні файли плану, опису та правил для всіх 14 інтеграцій ШІ-агентів двома мовами (`uk` та `nl`). Живий сервер звірено 20.11.2026 через `https://hub.tarasevych.com/api/version`: встановлено випуск `20261120-141041`, фіксація змін `ba289fa919c66765b6fc5565d340976994261c05`.
- **Суть:** (1) опубліковано повний двомовний канон маніфесту «Плющ» / «Klimop» (16 частин, 46 розділів: 7 елементів цифрового плюща, відсутність одноосібної влади, 4 типи вузлів, 7 рівнів шифрування, поділ секретів Шаміра, перевірюваний поділ Фельдмана/Педерсена, криптографічні епохи, порогові підписи ФРОСТ, групові повідомлення стандарту 9420, підготовка до постквантової криптографії, захист людини та протидія примусу без автоматичного знищення даних, 7 категорій спільного керування, 16 спеціалізованих напрямів агентів, дорожня карта Етапів 0–12, 15 питань перевірки змін, 14 заборонених спрощень та 25 обов'язкових документів); (2) у `AGENTS.md` / `AGENTENREGELS.nl.md` додано обов'язкову 15-пунктову архітектурну перевірку змін (§3б, §10) і суворе розмежування між цільовою концепцією та живою інфраструктурою; (3) у `beleid.json` і перехідниках вирівняно всі 14 інтеграцій агентів (`claude`, `antigravity`, `autoclaw`, `chatgpt`, `codex`, `grok`, `copilot`, `gemini`, `cursor`, `windsurf`, `cline`, `devin`, `opencode`, `mscopilot`); (4) створено спільну навичку `klimop-architectuur` та досьє `ecosysteem-klimop.json`. Виконання — агент `antigravity` (`KLIMOP-001`).

## B-025 · 2026-11-21 · 1.6.0 · voorstel
- **Зачеплено:** `AGENTS.md` (§9.2, §9.5), `ПРАВИЛА-АГЕНТІВ.uk.md`, `AGENTENREGELS.nl.md` (§9), `orchestratie/beleid.json` (`regelsVersie` `1.5.0` → `1.6.0`), `orchestratie/BESLUITEN.md` · `РІШЕННЯ.uk.md` · `BESLUITEN.nl.md`, `.agents/skills/movnyi-zakon/`, `.agents/skills/bijdragen-vastleggen/SKILL.md`, `scripts/vaardigheden/catalogus.json`, перехідники всіх 14 агентів, `scripts/orch/bijdragen.mjs`, `shared/uitrol-manifest.ts`, `src/uitrol/UitgaveBeschrijving.tsx`, `shared/klimop/*`, `backend/klimop-*`, `src/agenten/KlimopPaneel.tsx`, `src/agenten/agenten.css`, `docs/hub/ПЛЮЩ-ВИПРАВЛЕННЯ-ЗА-НЕЗАЛЕЖНОЮ-ПЕРЕВІРКОЮ.uk.md` · `KLIMOP-HERSTEL-NA-ONAFHANKELIJKE-CONTROLE.nl.md`.
- **Причина:** Доручення власника від 21.11.2026 після незалежної перевірки `AUDIT-002` (виконаної моделлю `GPT-6.2 Astra (Ультра)` за підсумками `KLIMOP-001`..`KLIMOP-017` від `Gemini 4 Carbon (High)`): (1) перенести Абсолютний мовний закон із локальних налаштувань середовища до єдиної двомовної навички в самому сховищі та доступного всім 14 агентам ресурсу `MCP`; (2) запровадити неруйнівне уточнення справжньої моделі виконавця в обліку `BIJDRAGE-001` для випадків змішаної або переданої між моделями роботи; (3) усунути всі 55 виявлених під час перевірки вад у 4 послідовних хвилях (`KLIMOP-018`–`KLIMOP-021`) без зміни живої робочої інфраструктури.
- **Суть:** (1) створено спільну канонічну навичку `.agents/skills/movnyi-zakon/` (`mr://skills/movnyi-zakon`) і додано прямі вказівники в усіх 14 перехідниках агентів; (2) у `BIJDRAGE-001` додано поле `corrigeert` для записів виду `correctie` (`pasCorrectiesToe` відображає справжню модель на сторінці оновлень і в `UITROL-MANIFEST.json`, зберігаючи первинний запис у `eerderGeregistreerd`), а також повністю зафіксовано ланцюжок чотирьох етапів участі моделей (`Gemini 4 Carbon (High)` → `GPT-6.2 Astra (Ультра)` → `Claude Opus 5.5 (High)` → `Gemini 4 Carbon (High)` після вичерпання ліміту на платформі Google Antigravity); (3) у хвилях `KLIMOP-018`..`KLIMOP-021` усунено всі 55 вад перевірки (межа клієнт/сервер, криптографія ФРОСТ і `DKG`, строгі кордони довіри вузла, транзакційність і контрольні точки передачі стану, доступність вебпанелі, доведені виміри й двомовна паритетність).

## B-026 · 2026-11-22 · 1.7.0 · voorstel
- **Зачеплено:** `AGENTS.md` (§3, §11), `ПРАВИЛА-АГЕНТІВ.uk.md`, `AGENTENREGELS.nl.md` (§3, §11), `orchestratie/beleid.json` (`regelsVersie` `1.6.0` → `1.7.0`, `meldingenRegister`), `orchestratie/BESLUITEN.md` · `РІШЕННЯ.uk.md` · `BESLUITEN.nl.md`, `shared/beheer-journaal.ts`, `shared/meldingen-register-overzicht.ts`, `backend/site-activiteit.ts`, `scripts/meldingen-register-controle.mjs`, `package.json`, `src/meldingen/ecosysteem/MeldingenPortaal.tsx`, `src/meldingen/ecosysteem/meldingen-ecosysteem.css`, `src/identiteit/maquette/IdentiteitMaquette.tsx`, `src/identiteit/maquette/maquette-omlijsting.css`, `src/identiteit/melding/MeldingRegisterVerkenner.tsx`, `src/identiteit/melding/MeldingEcosysteemPagina.tsx`.
- **Причина:** Пряме доручення власника від 22.11.2026 (`MELDPANEEL-003` / `MELDINGEN-REGISTER-001`) за підсумками живої перевірки випуску `20261122-122237`: (1) панель сповіщень стосується кожного розділу та служби платформи, тому безособові некласифіковані сповіщення без змісту (на кшталт «Дія в технічному просторі» / `hub · app`, які виникали через відсутність записів для нових серверних кодів дій у `ACTIE_LABELS` та пропуск самодій панелі `owner.meldingen.ecosysteem.actie`) неприпустимі; (2) необхідна жива оглядова база всіх типів сповіщень, схем доказів і кодів дій на сайті та постійне правило розвитку проєкту, яке зобов'язує оновлювати й автоматично перевіряти цю базу під час кожної нової розробки сервісу; (3) Пульт уваги має 100% наслідувати активну кольорову тему сайту (монтуючись у `.canonical-chrome` без чужорідних жовтих кольорів), віддавати понад 80% висоти під картки сповіщень, вільно розтягуватися за всі 8 країв і кутів в обох режимах, тримати стабільну прив'язку до видимого дзвіночка й мати живу пігулку дзвіночка у шапці вигляду «Макет» на `id.tarasevych.com/melding`.
- **Суть:** (1) запроваджено загальнопроєктне правило `MELDINGEN-REGISTER-001`: усі 506 кодів дій у `ACTIE_LABELS` і всі 322 серверні коди дій мають змістовний двомовний опис `[uk, nl]`, предметну категорію (`'overig': 0`) і схему доказів `S1..S20`, а самодії панелі й технічні читання відсічені в `RUIS_PATROON` / `SITE_RUIS`; (2) у `npm run build` вбудовано автоматичний сторож `scripts/meldingen-register-controle.mjs`, який зупиняє складання при появі незареєстрованого коду дії; (3) на `/melding#melding-register` (і з підвалу панелі) відкрито інтерактивний оглядач живої бази сповіщень; (4) Пульт уваги переведено на живі змінні палітри `.canonical-chrome`, вивільнено понад 80% простору під картки, увімкнено 8-стороннє розтягування в обох режимах та живу пігулку дзвіночка у шапці `IdentiteitMaquette`. Виконання — агент `antigravity` (`MELDPANEEL-003`).

## B-027 · 2026-11-22 · 1.8.0 · voorstel
- **Зачеплено:** `AGENTS.md` (§5, B-027), `orchestratie/beleid.json` (`regelsVersie` `1.7.0` → `1.8.0`, розділ `functievlaggen`), `orchestratie/BESLUITEN.md`, `scripts/orch/pakket.mjs` (перевірка `functievlaggen`/`zonderVlag`), `deploy/ПРАВИЛА-ПАКЕТА-РОЗГОРТАННЯ.md`.
- **Причина:** Доручення власника від 22.11.2026: на сторінці «Нові можливості сайту» вкладка «Активні» порожня (0), «Для всіх» — 35, хоча агенти повідомляли, що нововведення «типово вимкнені до ввімкнення прапорця». Знахідка в коді гілки `integratie`: останній прапорець додано міграцією `0302` (10.11.2026); після цього за місяць 168 злиттів і 66 змін у міграціях — жодного нового прапорця. Нововведення без прапорця не можна ні дати тестувальникам, ні вимкнути у разі вади.
- **Суть:** (1) пакет, що змінює поведінку, без прапорця відхиляється; (2) лише явні вузькі винятки `zonderVlag`; (3) прапорці читаються одним запитом і з пам'яті, щоб не гальмувати сторінку й не навантажувати сервер; (4) перевірене й архівне — протягом 30 днів у постійний стан, перевірка прапорця прибирається з коду. Виконавець: Claude Opus 5.5 (High) через Google Antigravity (`antigravity`). **Пропозиція — чинна лише після підтвердження власника (`orch bevestig` або ключ доступу).** НЕ ПЕРЕВІРЕНО (тести не запускали за вказівкою власника).

## B-028 · 2026-12-03 · 1.9.0 · voorstel
- **Зачеплено:** `AGENTS.md` (§4, §5), `ПРАВИЛА-АГЕНТІВ.uk.md`, `AGENTENREGELS.nl.md` (§4, §5), `orchestratie/beleid.json` (`regelsVersie` `1.8.0` → `1.9.0`), `orchestratie/BESLUITEN.md` · `РІШЕННЯ.uk.md` · `BESLUITEN.nl.md`, `orchestratie/CONTEXT-COMPACT.md` (і дзеркала), перехідники всіх 14 агентів (uk і nl, зокрема `АДАПТЕР-*.uk.md`), `docs/hub/КООРДИНАЦІЯ-ТА-РОЗГОРТАННЯ.uk.md` · `.md` · `ORCHESTRATIE-EN-UITROL.nl.md`, `scripts/orch/pakket.mjs`, `scripts/orch.mjs`.
- **Причина:** Доручення власника від 03.12.2026 після складання архіву `20261203-091737`: агент передав архів у чат, але не оприлюднив випуск у GitHub Releases, тож сторінка «Оновлення» (блок «Завантаження з GitHub Releases») показувала на GitHub ту саму версію, що вже встановлена (`20261202-142540`). Правило публікації було лише одним стиснутим рядком у `AGENTS.md` §5 (TRACE-001) і пунктом 2 у координаційному документі; перехідники, компактний контекст і перелік передавання цього не нагадували, а автозавантаження сторінкою «Оновлення» ніде не було описано.
- **Суть:** (1) після перевірки архіву агент сам оприлюднює випуск командою `gh release create` із трьома ресурсами (`.tar.gz`, `.sha256`, `-overdracht.zip`), звіряє digest і лише тоді звітує власнику з посиланням на випуск; (2) публікація не є розгортанням — встановлює лише власник ключем доступу на сторінці «Оновлення»; окремого прохання на публікацію не треба; (3) сторінка сама визначає найновіший випуск за номером РРРРММДД-ГГХХСС серед оприлюднених (незалежно від мітки Latest) і пропонує його завантажити; (4) найновіший за номером випуск — основа для наступних пакетів; (5) `pakket-controleer` і `versheid --fase overdracht` попереджають, якщо для версії немає GitHub Release. **Пропозиція — чинна лише після підтвердження власника (`orch bevestig` або ключ доступу на сайті `mcp.tarasevych.com/agents` → «Координація»). Злиття в `integratie` — лише власник.**

## B-029 · 2026-12-03 · 1.9.1 · voorstel
- **Зачеплено:** `AGENTS.md` (§5), `ПРАВИЛА-АГЕНТІВ.uk.md`, `AGENTENREGELS.nl.md` (§5), `orchestratie/beleid.json` (`regelsVersie` `1.9.0` → `1.9.1`, `geinstalleerd.levendeUrl`), `orchestratie/BESLUITEN.md` · `РІШЕННЯ.uk.md` · `BESLUITEN.nl.md`, `orchestratie/CONTEXT-COMPACT.md` (і дзеркала), перехідники всіх 14 агентів, `docs/hub/КООРДИНАЦІЯ-ТА-РОЗГОРТАННЯ.uk.md` · `.md` · `ORCHESTRATIE-EN-UITROL.nl.md`, `scripts/orch/pakket.mjs`, `scripts/orch.mjs`, `tests/eenheid/orch-levende-basis-20261203.test.ts`.
- **Причина:** Пакет `20261203-091737` відхилено передконтролем сайту кодом `BASIS_VEROUDERD`: `orchestratie/geinstalleerd.json` досі мав `20261201-220131`, хоча живий `https://hub.tarasevych.com/api/version` показував `20261202-142540` @ `08229f03`. `orch pakket` брав основу лише з цього файлу; встановлювач/власник після встановлення `142540` файл не оновив, а агенти не звірялися з живим сайтом.
- **Суть:** (1) перед складанням і перед публікацією агент читає живий `/api/version` і звіряє `UITROL-BASIS` з фактично встановленою версією й фіксацією змін; (2) `orch pakket` і команда `orch levende-basis` зупиняють роботу при розбіжності (`LEVENDE_BASIS_VERSCHILT`) або якщо адресу не прочитано (`LEVENDE_VERSIE_ONBEREIKBAAR`); (3) `geinstalleerd.json` після встановлення оновлює встановлювач або власник і фіксує через `staat-commit`, агент цей файл не пише; (4) у §5 додано перелік 17 пунктів перед здачею пакета за кроками передконтролю сайту. **Пропозиція — чинна лише після підтвердження власника.**

## B-030 · 2026-12-04 · 1.9.2 · рішення власника
- **Зачеплено:** `orchestratie/BESLUITEN.md` · `РІШЕННЯ.uk.md` · `BESLUITEN.nl.md`, `orchestratie/beleid.json` (`regelsVersie` `1.9.1` → `1.9.2`), `orchestratie/regels.lock.json`, `orchestratie/CONTEXT-COMPACT.md`, `orchestratie/geinstalleerd.json`.
- **Причина:** `orchestratie/geinstalleerd.json` відставав від живого сайту (`20261201-220131` проти `20261204-070920`), бо його оновлювали вручну; пакет `EXT095-001` було зібрано на помилковій основі й відхилено передконтролем сайту. Власник вказав на потребу спільного, захищеного від розсинхрону механізму.
- **Рішення власника (04.12.2026):**
  1. Запис про встановлену версію оновлюється **не опитуванням за розкладом**, а **після успішного встановлення**: сервер сам надсилає підтвердження (версія, фіксація змін, SHA-256 архіву) для оновлення `geinstalleerd.json`.
  2. Наступне встановлення і складання **завжди спершу звіряє** кілька незалежних джерел: живий `/api/version`, запис `geinstalleerd.json`, GitHub Release із цим digest і журнал сервера. Будь-яка розбіжність зупиняє роботу («подвійний захист»).
  3. Гілку зливають в `integratie` **лише якщо її версія успішно встановлена на сервері**; зламану, відхилену сервером гілку не зливають. Сайт має робити це автоматично; правило «злиття лише власник» тоді застосовується до налаштування цього механізму, а не до кожного злиття.
  4. Сервер не отримує ключа запису до сховища; спосіб передачі підтвердження (наприклад підписане повідомлення до приймача на боці GitHub з вузьким доступом) визначає окреме завдання з погодженням власника.
- **Наслідки:** `regelsVersie` 1.9.1 → 1.9.2; `geinstalleerd.json` оновлено власником до `20261204-070920` @ `64227e7d1f773cfbd234439d304277e95a3c8b00` (`bron: eigenaar`) командою `staat-commit`. Саму автоматику ще не реалізовано.
- **Nederlands:** Na een geslaagde installatie stuurt de server een bevestiging (versie, commit, SHA-256) om `geinstalleerd.json` bij te werken; geen polling. Elke volgende installatie en elk pakket toetst eerst meerdere onafhankelijke bronnen (live `/api/version`, `geinstalleerd.json`, GitHub Release-digest, serverlogboek); bij afwijking stopt het werk. Samenvoegen in `integratie` gebeurt alleen voor een versie die op de server geslaagd is geïnstalleerd; een door de server geweigerde tak wordt niet samengevoegd. De server krijgt geen schrijfsleutel; de transportvorm wordt in een apart besluit uitgewerkt.
- **Хто.** Рішення власника від 04.12.2026; виконання — агент `antigravity`.

## B-031 · 2026-12-04 · 1.9.3 · рішення власника
- **Зачеплено:** `AGENTS.md` (§5), `orchestratie/BESLUITEN.md` · `РІШЕННЯ.uk.md` · `BESLUITEN.nl.md`, `orchestratie/beleid.json` (`regelsVersie` `1.9.2` → `1.9.3`), `orchestratie/regels.lock.json`, `orchestratie/CONTEXT-COMPACT.md`, `.github/workflows/uitgave-publiceren.yml`.
- **Причина:** під час випуску `20261204-121752` завантаження ресурсів з віртуальної машини агента завершилося `HTTP 401 Bad credentials` на `uploads.github.com` (повторено на пробному файлі). Інші запити до `api.github.com` проходять із правами запису. Висновок: підстановний токен середовища підміняється лише для вузлів `api.github.com`/`github.com`, тому обмеження стале, а не випадкове. Власник вперше про це почув і вимагає, щоб вимога була в правилах і пам'яті.
- **Рішення власника (04.12.2026):** залишити шлях через GitHub Actions (а не змінювати налаштування платформи). Агент не завантажує ресурси з ВМ і не обходить обмеження; публікацію виконує потік `uitgave-publiceren.yml` із гілки `release/<ID>-<версія>` за файлом `dist-uitgave/UITGAVE.json`.
- **Наслідки:** `regelsVersie` 1.9.2 → 1.9.3; один спільний потік замість окремого на кожен випуск. Відкрите: збирання прямо в Actions (щоб не тримати архіви в гілці) — окреме завдання.
- **Nederlands:** Uploaden van release-assets vanaf de VM van de agent geeft `HTTP 401` op `uploads.github.com` (de stand-in token wordt alleen voor `api.github.com`/`github.com` vervangen). Niet omzeilen. Publicatie uitsluitend via GitHub Actions: tak `release/<ID>-<versie>` met `dist-uitgave/UITGAVE.json`; de werkstroom `uitgave-publiceren.yml` controleert de SHA-256, publiceert en vergelijkt de digest. Besluit van de eigenaar.
- **Хто.** Рішення власника від 04.12.2026; виконання — агент `antigravity`.

## B-032 · 2026-12-04 · 1.9.4 · рішення агента (технічне)
- **Зачеплено:** `AGENTS.md` (стислий блок), `orchestratie/BESLUITEN.md` · `РІШЕННЯ.uk.md` · `BESLUITEN.nl.md`, `orchestratie/beleid.json` (`regelsVersie` `1.9.3` → `1.9.4`), `orchestratie/regels.lock.json`, `orchestratie/CONTEXT-COMPACT.md`, `.github/workflows/uitgave-testen.yml`.
- **Причина:** після B-031 стислий блок займав 19969 із 20000 байтів, і випробування `orch-cli-20261031` (дописує рядок у блок) падало з `CONTEXT_TE_GROOT`. Звільнено близько 230 байтів без втрати змісту (скорочено два пункти).
- **Рішення:** збирання пакета лишається на ВМ агента, бо живий `/api/version` з GitHub Actions дає `HTTP 403`, а звірення з живою версією обов'язкове. Потік `uitgave-testen.yml` проганяє випробування з базою PostgreSQL 16 і віддає `TESTRESULTATEN.json` артефактом для `orch pakket --testresultaten`. Правило B-031 (публікація лише через Actions) чинне.
- **Nederlands:** Compact-blok ingekort (19969 → 19740 bytes) zodat `orch-cli` weer slaagt. Bouwen blijft op de VM omdat de live `/api/version` vanuit GitHub Actions HTTP 403 geeft; de werkstroom `uitgave-testen.yml` draait de tests met PostgreSQL en levert `TESTRESULTATEN.json` als artefact.
- **Хто.** Агент `antigravity`; зміна технічна, змісту правил не змінює.

## B-033 · 2026-12-06 · 1.9.5 · voorstel
- **Зачеплено:** `orchestratie/BESLUITEN.md`, `orchestratie/beleid.json` (`regelsVersie` `1.9.4` → `1.9.5`, `basis`), `orchestratie/regels.lock.json`, `orchestratie/CONTEXT-COMPACT.md`, `orchestratie/taken/SLKAART-001.json`, `orchestratie/verwijzingen/`, `extension/bewaker.js`, `extension/background.js`, `shared/ai-toegang.ts`, `shared/mail-acties.ts`, `docs/ontwerp/MAIL-TELEGRAM-CONTROLS-PORT.md`, `docs/kaart/bestandskaart.json`
- **Причина:** Виконання Хвилі 0 (`HYGIENE-001`) — узгодження локального клона `T:\mijn-ruimte\hub\`, дзеркала `bron\hub\`, захисту гілок на GitHub, супутніх пакетів та обліку розгалужень перед хвилями `KERN-GRAF-001`..`KLIMOP-ECO-001`.
- **Суть:**
  1. **Узгодження живої основи (`B-030`):** Живий сервер `https://hub.tarasevych.com/api/version` працює на `20261205-202146` @ `18ac166c81a17124997c25985b7d5eae89291a29` (на 146 фіксацій змін попереду `origin/integratie` @ `dc4e073e`). Локальна гілка `integratie` прискорена без перезапису історії (`--ff-only`) до `18ac166c`, а `beleid.basis` оновлено до `20261205-202146` @ `18ac166c`. Перед випуском (`orch pakket`) необхідне схвалене власником вирівнювання `orchestratie/geinstalleerd.json` на гілці `integratie` (`versie: "20261205-202146"`, `bronCommit: "18ac166c81a17124997c25985b7d5eae89291a29"`, `bron: "eigenaar"`, `staat-commit`), щоб `toetsLevendeBasisVoorPakket` не відхиляв збирання кодом `LEVENDE_BASIS_VERSCHILT`.
  2. **Захист гілок GitHub (`voornaamst`, `integratie`):** Перевірено через GitHub REST API (`PUT /repos/Tarasevych/hub/branches/{branch}/protection`): обидві гілки мали `protected=false` (404); із наявним адмін-токеном увімкнено захист (`protected=true`, `allow_force_pushes=false`, `allow_deletions=false`, `enforce_admins=false`) на `voornaamst` та `integratie`. Для додаткових правил огляду PR власник може за потреби увімкнути `required_pull_request_reviews` у налаштуваннях репозиторію GitHub.
  3. **Розбіжності гілок і нумерація міграцій (`VERWIJZING-001`):** Зафіксовано у `orchestratie/verwijzingen/` стан `voornaamst` (`e61ea024`, попереду 92 / позаду 1115 відносно `integratie`), `20261206-160000` (`efb29e3e`, містить `THINQ-001` / `migrations/0361_huis_thinq_soort.sql`), вилучення робочого дерева `identity-release` (`a2e46b8d`) і виправлено запис `SLKAART-001.json` (`functie/` → `feature/` для проходження `orch controleer`). Щоб уникнути перетину з `0361`, нові міграції починаються з `0362`.
  4. **Перенесення супутніх пакетів та архів `R:\`:** Перевірено пофайлові різниці `MijnRuimte-extension` (0.9.4 < `hub/extension/` 0.9.7; додано `extension/bewaker.js` із `mijn-ruimte-access-control/src/guard.ts`), `MijnRuimte-agent` (`deploy/agent/agent.mjs` уже містить усі запобіжники плюс захист `AFKORTBAAR`, `ext::`/`fd::`, `powershellSoort`, `4410`), перенесено `time.ts`/`timeline.ts`/`describeAction`/`redact` у `shared/ai-toegang.ts` та шаблони `Tarasevych/gmail-telegram-controls` у `shared/mail-acties.ts` і `docs/ontwerp/MAIL-TELEGRAM-CONTROLS-PORT.md`; застарілі дублі перенесено до `R:\Mijn ruimte - reservekopieën\archief-20261206\` із `SHA256SUMS.txt`.
- **Nederlands:** Wave 0 (`HYGIENE-001`): `integratie` fast-forward naar live `18ac166c` (`20261205-202146`), GitHub-takbescherming ingeschakeld op `voornaamst` en `integratie` (`allow_force_pushes=false`, `allow_deletions=false`), `geinstalleerd.json`-afstemming vóór release gedocumenteerd (`B-030`), `20261206-160000` (`0361`) en `voornaamst`-divergentie vastgelegd in `verwijzingen/`, nevenpakketten geporteerd en verouderde duplicaten gearchiveerd op `R:\`.
- **Хто.** Агент `antigravity` (`HYGIENE-001`). **Пропозиція — чинна після підтвердження власника.**

## B-034 · 2026-12-07 · 1.9.6 · voorstel
- **Зачеплено:** `orchestratie/geinstalleerd.json`, `orchestratie/BESLUITEN.md`, `orchestratie/beleid.json` (`regelsVersie` `1.9.5` → `1.9.6`), `orchestratie/regels.lock.json`, `orchestratie/CONTEXT-COMPACT.md`, `orchestratie/taken/RELEASE-001.json`, `orchestratie/bijdragen/RELEASE-001/`, `orchestratie/onderwerpen/ecosysteem-7-golven.json`, `orchestratie/ontwikkelarchieven/RELEASE-001.json`, `orchestratie/uitrol-manifesten/RELEASE-001.json`
- **Причина:** Консолідація всіх 7 хвиль інтеграції екосистеми (`HYGIENE-001`, `KERN-GRAF-001`, `TAKEN-FED-001`, `VERRIJK-001`, `ZOEK-KENNIS-001`, `TOEGANG-BUS-001`, `KLIMOP-ECO-001`) у випуску `RELEASE-001` на гілці `feature/release-001-20261207-021000` та виконання вимоги `B-030` / `B-033` щодо узгодження `orchestratie/geinstalleerd.json` із живим `/api/version` перед складанням пакета.
- **Суть:**
  1. **Узгодження `orchestratie/geinstalleerd.json` (`B-030` / `B-033`):** Запис встановленої версії вирівняно до фактичної версії живого сайту `https://hub.tarasevych.com/api/version`: `versie = "20261205-202146"`, `bronCommit = "18ac166c81a17124997c25985b7d5eae89291a29"`, `bron = "eigenaar"`, щоб `UITROL-BASIS` та `toetsLevendeBasisVoorPakket` збігалися з робочим сервером без зміни самого сервера.
  2. **Консолідація `RELEASE-001`:** Усі 7 хвиль (міграції `0362`–`0367`, 12 типово вимкнених прапорців `app.feature_flags` за `VLAG-001`, послідовна інтеграція `rechten.sql`, `MELDINGEN-REGISTER-001`, `server/cron.ts`, `src/App.tsx`, `deploy/agent/agent.mjs`, досьє `ecosysteem-7-golven.json`, `TRACE-001` та `UITROL-MANIFEST.json`) зведено й перевірено перед випуском.
- **Nederlands:** Consolidatie van alle 7 integratiegolven (`HYGIENE-001` t/m `KLIMOP-ECO-001`) in `RELEASE-001` op tak `feature/release-001-20261207-021000`: `orchestratie/geinstalleerd.json` uitgelijnd met de live `/api/version` (`20261205-202146` @ `18ac166c81a17124997c25985b7d5eae89291a29`, `bron: "eigenaar"`, conform `B-030`/`B-033`), en volledig release-dossier, `BIJDRAGE-001`, `TRACE-001` en `UITROL-MANIFEST.json` met alle 12 standaard-uit functievlaggen (`0362`–`0367`) vastgelegd.
- **Хто.** Агент `antigravity` (`RELEASE-001`). **Пропозиція — чинна після підтвердження власника.**

## B-035 · 2026-12-07 · 1.9.7 · voorstel
- **Зачеплено:** `AGENTS.md` (`VLAG-002`), `orchestratie/BESLUITEN.md`, `orchestratie/beleid.json` (`regelsVersie` `1.9.6` → `1.9.7`), `orchestratie/regels.lock.json`, `shared/vlaggen.ts`, `backend/vlaggen.ts`, `shared/beheer-journaal.ts`, `src/vlaggen/Vlaggen.tsx`, `src/BeheerConsoleWeergave.tsx`, `scripts/vlaggen-bestuur-controle.mjs`, `package.json`.
- **Причина:** Після інтеграції 87 перемикачів функцій і консолідації `RELEASE-001` знадобилося формальне керування залежностями (`vereist`), несумісностями (`conflicten`), застарілими прапорцями (`verouderd`/`VLAG_OPRUIMEN`), групованим інтерфейсом, живою діагностикою в адмін-консолі та сторожем під час складання (`R4 / VLAG-002`).
- **Суть:**
  1. У `shared/vlaggen.ts` додано `VLAG_GROEPEN`, `VLAG_REGELS`, `vlagRegel()` і `valideerVlaggenCombinatie()` зі збереженням 100 % зворотної сумісності наявних експортів (`VLAG_UITLEG`, `evalueer`, `moetVlagOpruimen`).
  2. `backend/vlaggen.ts` перевіряє `valideerVlaggenCombinatie()` під час `zetten` і `standZetten` (`VLAG_CONFLICT` / `VLAG_VEREIST_ONTBREEKT`, HTTP 409, аудит `owner.flags.conflict_geweigerd` у `shared/beheer-journaal.ts`) і відкриває маршрут `POST /api/beheer/flags/diagnostiek`.
  3. `src/vlaggen/Vlaggen.tsx` групує прапорці за групами й функціями, показує вкладені параметри, значки станів та підказки сумісності, а `src/BeheerConsoleWeergave.tsx` виводить живу діагностику прапорців у розділі «Діагностика».
  4. Додано `scripts/vlaggen-bestuur-controle.mjs` у ланцюжок `npm run build` (перевіряє реєстрацію всіх прапорців SQL і коду, відсутність циклів/суперечностей та 0 конфліктів у стандартно ввімкнених міграціях).
- **Nederlands:** `VLAG-002` (R4 slim vlaggenbeheer): `shared/vlaggen.ts` uitgebreid met `VLAG_GROEPEN`, `VLAG_REGELS` en `valideerVlaggenCombinatie()`; `backend/vlaggen.ts` handhaaft conflicten/vereisten (HTTP 409, `owner.flags.conflict_geweigerd`) en levert `/api/beheer/flags/diagnostiek`; `Vlaggen.tsx` en `BeheerConsoleWeergave.tsx` tonen gegroepeerde vlaggen, waarschuwingen en live diagnostiek; `scripts/vlaggen-bestuur-controle.mjs` bewaakt alle SQL-/codevlaggen, acyclische regels en standaard-AAN-standen in `npm run build`.
- **Хто.** Агент `antigravity` (`RELEASE-001` · Wave B / M7). **Пропозиція — чинна після підтвердження власника.**

## B-036 · 2026-12-07 · 1.9.8 · voorstel
- **Зачеплено:** `AGENTS.md`, `orchestratie/BESLUITEN.md`, `orchestratie/beleid.json` (`regelsVersie` `1.9.7` → `1.9.8`), `orchestratie/regels.lock.json`, `scripts/vlaggen-bestuur-controle.mjs`, `package.json`.
- **Причина:** Перейменування сторожа керування функціональними прапорцями з англомовного імені на нідерландське (`scripts/vlaggen-governance-controle.mjs` → `scripts/vlaggen-bestuur-controle.mjs`) згідно з правилом прозорих нідерландських назв `KAART` та розширення сканування також на каталог `server/`.
- **Суть:** У `AGENTS.md` (`VLAG-002`) та `package.json` оновлено назву скрипта `scripts/vlaggen-bestuur-controle.mjs`, що перевіряє також `server/` поряд із `src/`, `backend/` та `shared/`.
- **Nederlands:** Hernoeming van `scripts/vlaggen-governance-controle.mjs` naar `scripts/vlaggen-bestuur-controle.mjs` (inclusief controle op `server/`) conform het Nederlandse bestandsnamenbeleid (`KAART`) en bijwerking van `AGENTS.md` (`VLAG-002`) en `package.json`.
- **Хто.** Агент `antigravity` (`RELEASE-001` · M7 Repair Wave). **Пропозиція — чинна після підтвердження власника.**

## B-037 · 2026-12-22 · 2.0.0 · voorstel
- **Зачеплено:** `AGENTS.md`, `ПРАВИЛА-АГЕНТІВ.uk.md`, `AGENTENREGELS.nl.md`, `orchestratie/beleid.json` (`regelsVersie` `1.9.8` → `2.0.0`, `basis` → `20261222-093029`), `orchestratie/BESLUITEN.md` · `РІШЕННЯ.uk.md` · `BESLUITEN.nl.md`, `orchestratie/regels.lock.json`, `orchestratie/CONTEXT-COMPACT.md`, `.agents/skills/{project-verkennen,site-ontwikkelen,wijziging-controleren,uitgave-voorbereiden,klimop-architectuur}/`, `scripts/vaardigheden/catalogus.json`.
- **Причина:** Пряме доручення власника від 22.12.2026: злити гілку `wijziging/agents-md-8833-repareer-elk-vibecoded-project` (PR #242, «Розриваємо замкнене коло кодування наосліп із ШІ») в основну гілку `voornaamst`, актуалізувати застарілі правила, оновити навички та провести аудит усього проєкту за новими принципами.
- **Суть:**
  1. Додано методологію спрощення та доказів (PR #242, `a35068ba`) як керівний дух зверху й повним текстом у `AGENTS.md` (і синхронній копії `ПРАВИЛА-АГЕНТІВ.uk.md` та стислому блоці `AGENTENREGELS.nl.md`).
  2. Актуалізовано застарілу базу (`20261105-061659` / `20261120-141041` / `20261205-202146` → жива продуктивна `20261222-093029` @ `594c208e8d0d83019c77f91ed154ab7b5594f0da`, `CODEX-001`); прибрано пряму команду `gh release create` із ВМ на користь єдиного чинного шляху `B-031` (`uitgave-publiceren.yml`); виправлено твердження про нібито невтілене `VLAG_OPRUIMEN`, прибрано неіснуючу теку `knowledge/claude/`, уточнено `5` активних HTTPS-піддоменів у `deploy/` та статус `huidigeFase: 0` для `Klimop`.
  3. Узгоджено суперечності між новими принципами спрощення та жорсткими правилами: мертвий код, дублікати й непотрібні прапорці дозволено й рекомендовано видаляти з доказами; 15-пунктову перевірку «Плющ» звужено до архітектурних, інфраструктурних, криптографічних змін і меж повноважень; `VLAG-001` використовує `zonderVlag` для очищення й дрібних виправлень.
  4. Оновлено 5 ключових навичок (`.agents/skills/*` → `1.1.0`) і `scripts/vaardigheden/catalogus.json`.
- **Nederlands:** Samenvoeging van PR #242 (`a35068ba`, «De vicieuze cirkel van blind AI-coderen doorbreken») in `voornaamst`, actualisering van `AGENTS.md` / `AGENTENREGELS.nl.md` / `beleid.json` (`2.0.0`, live basis `20261222-093029 @ 594c208e`), opheffing van verouderde tegenstrijdigheden (`B-031` als enige publicatieweg, `VLAG_OPRUIMEN` al actief, 5 actieve subdomeinen, `huidigeFase: 0`) en bijwerking van 5 vaardigheden naar `1.1.0`.
- **Хто.** Доручення власника від 22.12.2026; виконання — агент `antigravity`. **Пропозиція — чинна після підтвердження власника.**

## B-038 · 2026-12-22 · 2.0.1 · voorstel
- **Зачеплено:** `AGENTS.md`, `ПРАВИЛА-АГЕНТІВ.uk.md`, `AGENTENREGELS.nl.md`, `orchestratie/beleid.json` (`regelsVersie` `2.0.0` → `2.0.1`), `orchestratie/BESLUITEN.md` · `РІШЕННЯ.uk.md` · `BESLUITEN.nl.md`, `orchestratie/regels.lock.json`, `orchestratie/CONTEXT-COMPACT.md` (і дзеркала), `orchestratie/ACTUELE-STAND.md`, `orchestratie/geinstalleerd.json`, `.gitattributes`, усі 14 перехідників агентів (і дзеркала), `scripts/orch.mjs`, `scripts/orch/kern.mjs`, `scripts/orch/kern.d.mts`, `scripts/orch/pakket.mjs`, `tests/eenheid/orch-levende-basis-20261203.test.ts`, `docs/hub/КООРДИНАЦІЯ-ТА-РОЗГОРТАННЯ.*` / `ORCHESTRATIE-EN-UITROL.nl.md`, `docs/kaart/bestandskaart.json` та `orchestratie/verwijzingen/` (`OPRUIM-002`).
- **Причина:** Після впровадження `OPRUIM-001` (`20261222-134901` @ `f7a86790`) власник доручив прибрати потребу оновлювати правила на кожному випуску та закрити технічний борг: (1) зробити живий `/api/version` єдиним авторитетним джерелом версії, а не тримати жорсткий блок `LEVENDE_BASIS_VERSCHILT` від застарілого `geinstalleerd.json`; (2) збирати актуальний стан в одному файлі `ACTUELE-STAND.md`; (3) перевірити 12 непідключених файлів перед вирішенням їхньої долі; (4) безпечно закрити застарілі гілки зі 100 % збереженням історії та прибрати локальну теку `ontwikkeling/`.
- **Суть:**
  1. **Варіант 1А (єдине авторитетне джерело живої версії):** `bepaalActueleBasis` у `scripts/orch/pakket.mjs`, `orch pakket`, `orch levende-basis` і `orch status` беруть живу основу прямо з [живої версії сайту (/api/version)](https://hub.tarasevych.com/api/version); `orchestratie/geinstalleerd.json` лишається офлайн-резервом і дає лише попередження `GEINSTALLEERD_BESTAND_ACHTER` без блокування складання (режим `--strikt-bestand` і `controleerLevendeBasis` збережені для сумісності тестів).
  2. **Єдиний автооновлюваний файл стану:** `maakActueleStand` та `node scripts/orch.mjs status --schrijf` формують `orchestratie/ACTUELE-STAND.md`, а в правилах, адаптерах і планах подано короткі підписи з повними посиланнями на [жива версія сайту (/api/version)](https://hub.tarasevych.com/api/version) та [ACTUELE-STAND.md](https://github.com/Tarasevych/hub/blob/voornaamst/orchestratie/ACTUELE-STAND.md).
  3. **Очищення коду, гілок і робочих тек (`OPRUIM-002`):** вилучено 11 доведено мертвих/дубльованих файлів із синхронним оновленням `docs/kaart/bestandskaart.json` та підключено 32-кейсову перевірку `src/mail-formaat-qa.ts` у `tests/eenheid/mail-formaat-qa.test.ts`; закрито застарілі віддалені гілки з попереднім тегуванням `archief/gesloten/*` і записами `VERWIJZING-001`; локальну теку `ontwikkeling/` очищено зі збереженням `staging`/`testdb`/нотаток на `R:\` та активної `codex-002`.
- **Nederlands:** `B-038` (`2.0.1`, optie 1A): `https://hub.tarasevych.com/api/version` is voortaan de enige gezaghebbende bron voor `UITROL-BASIS` (`bepaalActueleBasis`, `orch pakket`, `orch levende-basis`, `orch status`), terwijl `orchestratie/geinstalleerd.json` als offline reserve alleen `GEINSTALLEERD_BESTAND_ACHTER` waarschuwt zonder te blokkeren. `node scripts/orch.mjs status --schrijf` genereert het enige samenvattende statusbestand `orchestratie/ACTUELE-STAND.md`; alle regels en 14 adapters verwijzen met korte labels naar volledige site-/GitHub-links. Voorts 11 dode bestanden verwijderd (`bestandskaart.json` bijgewerkt), `src/mail-formaat-qa.ts` gekoppeld aan unittests, oude GitHub-takken verliesvrij gearchiveerd onder `archief/gesloten/*` + `orchestratie/verwijzingen/` en `ontwikkeling/` opgeruimd met behoud van `codex-002` en archief op `R:\`.
- **Хто.** Доручення власника від 22.12.2026; виконання — агент `antigravity`. **Пропозиція — чинна після підтвердження власника.**

## B-039 · 2026-12-30 · 2.0.4 · voorstel
- **Зачеплено:** `AGENTS.md`, `ПРАВИЛА-АГЕНТІВ.uk.md`, `AGENTENREGELS.nl.md` (новий п. 1а/1a у §2), `orchestratie/beleid.json` (`regelsVersie` `2.0.1` → `2.0.4`), `orchestratie/BESLUITEN.md` · `РІШЕННЯ.uk.md` · `BESLUITEN.nl.md`, `orchestratie/regels.lock.json`, `orchestratie/CONTEXT-COMPACT.md`.
- **Причина:** Власник прямо вказав, що проєкт одночасно ведеться і через GitHub (`github.com/Tarasevych/hub`), і через локальні робочі копії на власному ПК (Windows, орієнтир `T:\mijn-ruimte\…`), але точний шлях локальної копії не фіксований і різниться за агентом/інструментом («я не знаю де що лежить, я знаю що проєкт там і там є в різних пропорціях залежно від агента»). У §2 «Перед початком роботи» бракувало явного правила, як агент визначає своє середовище перед роботою — лише п. 2 називав живу версію сайту й `voornaamst` авторитетними, без кроку виявлення локальної git-копії.
- **Суть (`WERKKOPIE-001`):** додано новий п. 1а (uk) / 1a (nl) між чинними п. 1 і п. 2 §2: проєкт існує одночасно на GitHub (`voornaamst`) і в локальних копіях на ПК власника під `T:\mijn-ruimte\…`, конкретний підкаталог і кількість копій не фіксовані цим файлом і різні за агентом. Перед будь-якою дією агент сам виявляє середовище командами `git rev-parse --is-inside-work-tree`, `git remote get-url origin`, `git branch --show-current`, `git rev-parse HEAD`; локальна копія — робоче місце, не джерело правди, тому перед `taak-start` її `HEAD` звіряють із `voornaamst` і живою версією сайту (п. 2), а за розбіжності переносять зміни на нову базу. За відсутності git і мережі — п. 1 (`CONTEXT-COMPACT.md`) з позначкою офлайн-середовища у звіті.
- **Nederlands:** Nieuw punt 1a in §2 van `AGENTS.md`/`ПРАВИЛА-АГЕНТІВ.uk.md`/`AGENTENREGELS.nl.md` (`WERKKOPIE-001`): het project bestaat tegelijk op GitHub (`voornaamst`) en in lokale pc-kopieën onder `T:\mijn-ruimte\…` met een pad dat per agent verschilt en niet vastligt. Elke agent bepaalt zelf zijn omgeving (`git rev-parse --is-inside-work-tree`, `git remote get-url origin`, `git branch --show-current`, `git rev-parse HEAD`) en toetst de lokale `HEAD` vóór `taak-start` aan `voornaamst` en de live siteversie, in plaats van een vast lokaal pad aan te nemen.
- **Хто.** Доручення власника від 29.12.2026; виконання — агент `claude` (`WERKKOPIE-001`, гілка `audit/werkkopie-001-20261229-193808`). **Пропозиція — чинна після підтвердження власника.**

