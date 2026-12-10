# ПАІ · Контракт API (крок А)

Джерело істини для типів — `shared/proactief/contract.ts` (маршрути, входи й виходи) і `shared/proactief/model.ts` (перелічення, правила, коди помилок). Цей документ лише пояснює їх простими словами і показує приклади. Усі дані в прикладах вигадані.

## Зміни 10.12.2026 (рішення власника)
- Права ПАІ — у `app.ai_grants`, пропозиції — у `app.ai_bevestiging`, журнал — спільний `app.audit`. Таблиць `proactief_toestemming`, `proactief_voorstel`, `proactief_journaal` більше немає (міграція `0383`).
- `journaal/wissen` замінено на `gegevens/wissen` (п. 9): журнал лише додається.
- Стан рушія «binnenkort» прибрано: лише `beschikbaar` і `niet-ingericht` (зі справжньою перевіркою в `motor/status`).
- Права `kanaal.telegram` немає; брифінг у Telegram — п. 14.
- `Voorstel.bevestigingId` і `VoorstelBesluitUit.bevestigingId` — завжди.
- Поза ПАІ, для фронтенду: `POST /api/mcp/tokens` і `POST /api/owner/ai-bord/token` тепер **вимагають** `termijn` (`1d · 7d · 30d · 90d · altijd`), без нього `400 TERMIJN_KEUZE_NODIG` (тихих 30 днів більше немає). Строки MCP-підключень — один список `MCP_TERMIJNEN` у `shared/termijnen.ts`: `1u · 8u · 1d · 7d · 30d · 90d · altijd` (через `DUREN` у `shared/ai-verbinding.ts`).

## Загальні правила

- Усі маршрути — `POST`, префікс `/api/owner/proactief/`, JSON на вході й виході.
- Потрібна сесія зі станом «схвалено». Ідентифікатор людини береться із сесії, ніколи з тіла запиту.
- Лише особистий простір (`prive`). У технічному вкладці: `PROACTIEF_RUIMTE_TECHNISCH` (403).
- Успіх: `{ "ok": true, … }`. Помилка: `{ "error": "КОД" }` з кодом стану з таблиці нижче.
- Головний прапорець вимкнений: `PROACTIEF_VLAG_UIT` (403). Виняток — `overzicht`: він повертає `vlagAan: false`, щоб інтерфейс міг сховатися.
- **Поки майстер не завершено**, усе, крім шести маршрутів із переліку «Без майстра», дає `PROACTIEF_INSTELLEN_NODIG` (409). Фонова перевірка теж нічого не робить.
- Право з таблиці нижче, що вимагає свіжого підтвердження входу, без нього дає наявний код `STEP_UP_STRONG_REQUIRED` (403). Інтерфейс показує наявний екран підтвердження (`src/platform/stap-op.ts`) і повторює запит.
- Час — мілісекунди від 1970 року (UTC). Дати — `РРРР-ММ-ДД` за Брюсселем.
- Кожна зміна пишеться в журнал і її можна зупинити.

### Без майстра

`overzicht`, `instellen/opslaan`, `instellen/afronden`, `toestemming/verlenen`, `toestemming/intrekken`, `alles-stoppen`.

### Рішення власника, зашиті в контракт

- **Строк дозволу вибирає людина:** `uit · 1d · 7d · 30d · altijd`. `altijd` означає `verlooptOp: null`, тобто справді без строку. Системної стелі немає.
- **Рушій аналізу вибирає людина:** `regels · ollama · extern`. Типового вибору немає: `motor: null`, доки людина не вибере. Усі три завжди є у відповіді; `beschikbaarheid` чесно каже, чи їх можна вибрати зараз.
- **Зовнішній AI** потребує права `analyse.extern` (окрема згода).

## Права (`recht`)

| Право | Тип | Ризик | Свіже підтвердження входу | «!» |
|---|---|---|---|---|
| `lezen.koppen` | читання | низький | ні | ні |
| `lezen.inhoud` | читання | середній | так | так |
| `concept.mail` | дія | середній | так | так |
| `mail.verzenden` | дія | високий | так | так |
| `agenda.verplaatsen` | дія | високий | так | так |
| `analyse.extern` | аналіз | високий | так | так |

Кожне право — це звичайний дозвіл у спільній таблиці `app.ai_grants` (агент «ПАІ», платформа `proactief`): `lezen.koppen`/`lezen.inhoud` → `mail.read`, `concept.mail` → `mail.draft`, `mail.verzenden` → `mail.send`, `agenda.verplaatsen` → `calendar.write`, `analyse.extern` → `ai.extern`, з `scope: { bron, recht }`. Тому ті самі строки, «Стоп» і відкликання, що й для будь-якого іншого ШІ на сайті; `toestemming.id` = `ai_grants.id`. Окремого права «Telegram» немає (див. п. 14).

Правило: без активного права на дію асистент лише пропонує, і кожну пропозицію власник схвалює вручну. З активним правом асистент виконує сам, пише в журнал «автоматично за дозволом» і показує кнопку «Скасувати», якщо дію можна скасувати.

Права прив'язані до джерела: `mail:<id>`, `agenda:<id>`, `telegram`, `analyse`. Перевірка — `rechtPastBijBron()`.

## Коди помилок

| Код | HTTP | Коли |
|---|---|---|
| `PROACTIEF_VLAG_UIT` | 403 | головний прапорець вимкнений |
| `PROACTIEF_RUIMTE_TECHNISCH` | 403 | запит із технічного простору |
| `PROACTIEF_INSTELLEN_NODIG` | 409 | майстер не завершено |
| `PROACTIEF_MOTOR_NIET_GEKOZEN` | 409 | рушій не вибрано |
| `PROACTIEF_MOTOR_NIET_BESCHIKBAAR` | 409 | вибраний рушій зараз недоступний |
| `PROACTIEF_AANBIEDER_NODIG` | 400 | для зовнішнього AI не вибрано постачальника |
| `PROACTIEF_EXTERN_ZONDER_TOESTEMMING` | 409 | для зовнішнього AI немає чинної згоди |
| `PROACTIEF_REGEL_ONBEKEND` | 404 | правила немає |
| `PROACTIEF_REGEL_ONGELDIG` | 400 | правило заповнене неправильно |
| `PROACTIEF_BRON_ONBEKEND` | 404 | джерела немає або воно відключене |
| `PROACTIEF_TOESTEMMING_ONTBREEKT` | 409 | для цього потрібне право, якого немає |
| `PROACTIEF_TOESTEMMING_ONGELDIG` | 400 | право не підходить до джерела |
| `PROACTIEF_TERMIJN_ONGELDIG` | 400 | строку немає у списку |
| `PROACTIEF_VOORSTEL_ONBEKEND` | 404 | пропозиції немає |
| `PROACTIEF_VOORSTEL_AL_BESLOTEN` | 409 | рішення вже ухвалено |
| `PROACTIEF_VOORSTEL_VERLOPEN` | 410 | строк пропозиції минув |
| `PROACTIEF_HASH_KLOPT_NIET` | 409 | пропозиція змінилася, поки її дивилися |
| `PROACTIEF_TE_VEEL_VERZOEKEN` | 429 | забагато запитів |
| `PROACTIEF_INVOER_ONGELDIG` | 400 | загальна помилка введення |
| `STEP_UP_STRONG_REQUIRED` | 403 | потрібне свіже підтвердження входу (наявний код) |
| `OWNER_SESSION_REQUIRED` | 401 | сесія не підходить (наявний код) |

Тексти помилок для людини (uk і nl) — `FOUT_TEKST` у `shared/proactief/teksten.ts`.

## Стани пропозиції

`wacht-op-eigenaar` («Чекає власника») → `goedgekeurd` → `bezig` → `uitgevoerd` або `mislukt`. Також `afgewezen` і `verlopen` (строк очікування 7 днів). Завершені: `uitgevoerd · mislukt · afgewezen · verlopen`.

## Маршрути

### 1. `overzicht`

Вхід: `{}`. Вихід — усе, що потрібно екранам налаштувань, конфіденційності та майстру.

```json
{
  "ok": true,
  "vlagAan": true,
  "vlaggen": {
    "proactief-v1": true,
    "proactief-briefing-v1": false
  },
  "instelling": {
    "ingesteldOp": null,
    "motor": null,
    "externAanbieder": null,
    "briefingTijd": null,
    "telegramTitels": false,
    "bijgewerkt": 0
  },
  "motoren": [
    {
      "id": "regels",
      "naam": [
        "Правила на сервері",
        "Regels op de server"
      ],
      "beschrijving": [
        "…",
        "…"
      ],
      "dataWaarheen": [
        "Дані нікуди не йдуть…",
        "Er gaat niets weg…"
      ],
      "beschikbaarheid": "beschikbaar",
      "vraagtToestemming": false
    },
    {
      "id": "ollama",
      "naam": [
        "Локальна модель Ollama",
        "Lokaal model Ollama"
      ],
      "beschrijving": [
        "…",
        "…"
      ],
      "dataWaarheen": [
        "…",
        "…"
      ],
      "beschikbaarheid": "niet-ingericht",
      "vraagtToestemming": false
    },
    {
      "id": "extern",
      "naam": [
        "Зовнішній AI",
        "Externe AI"
      ],
      "beschrijving": [
        "…",
        "…"
      ],
      "dataWaarheen": [
        "…",
        "…"
      ],
      "beschikbaarheid": "niet-ingericht",
      "vraagtToestemming": true
    }
  ],
  "wizardStap": "welkom",
  "bronnen": [
    {
      "id": "agenda:voorbeeld-1",
      "soort": "agenda",
      "label": "voorbeeld@example.org",
      "bruikbaar": true
    }
  ],
  "regels": [],
  "toestemmingen": [],
  "openVoorstellen": 0
}
```

`wizardStap` — наступний крок майстра: `welkom · motor · bronnen · acties · briefing · samenvatting`; `null`, коли завершено.

### 2. `instellen/opslaan`

Зберігає вибір людини (майстер і пізніші зміни). Усі поля необов'язкові; змінюється лише надіслане. Жодного типового значення сервер не підставляє. Зміна рушія пишеться в журнал.

```json
{
  "motor": "regels",
  "externAanbieder": null,
  "briefingTijd": "07:00",
  "telegramTitels": false
}
```

Вихід: `{ "ok": true, "instelling": { … } }`. Помилки: `PROACTIEF_MOTOR_NIET_BESCHIKBAAR`, `PROACTIEF_INVOER_ONGELDIG` (час поза форматом `ГГ:ХХ`).

### 3. `instellen/afronden`

Вхід: `{}`. Завершує майстер: `ingesteldOp` стає поточним часом. Блокується, якщо рушій не вибрано (`PROACTIEF_MOTOR_NIET_GEKOZEN`) чи недоступний (`PROACTIEF_MOTOR_NIET_BESCHIKBAAR`); для `extern` — без постачальника (`PROACTIEF_AANBIEDER_NODIG`) чи без чинної згоди (`PROACTIEF_EXTERN_ZONDER_TOESTEMMING`). Правило перевірки — `afrondenBlokkade()`.

```json
{
  "ok": true,
  "instelling": {
    "ingesteldOp": 1796893200000,
    "motor": "regels",
    "externAanbieder": null,
    "briefingTijd": "07:00",
    "telegramTitels": false,
    "bijgewerkt": 1796893200000
  }
}
```

### 4. `regel/opslaan`

Створює правило (без `id`) чи змінює наявне (з `id`). `intervalMin` не менше 15. Джерела мають існувати й давати право читання.

```json
{
  "soort": "agenda-overlap",
  "aan": true,
  "bronnen": [
    "agenda:voorbeeld-1"
  ],
  "criteria": {
    "vensterDagen": 7
  },
  "intervalMin": 15
}
```

Вихід: `{ "ok": true, "regel": { … } }`, наприклад:

```json
{
  "id": "b1f0c2de-0000-4000-8000-0000000000a1",
  "soort": "agenda-overlap",
  "aan": true,
  "bronnen": [
    "agenda:voorbeeld-1"
  ],
  "criteria": {
    "vensterDagen": 7
  },
  "intervalMin": 15,
  "laatstOp": null,
  "volgendeOp": null,
  "gestoptOp": null,
  "aangemaakt": 1796890000000
}
```

(Поля правила: `id, soort, aan, bronnen, criteria, intervalMin, laatstOp, volgendeOp, gestoptOp, aangemaakt`.)

### 5. `regel/stoppen`

Вхід: `{ "id": "…" }`. Вихід: `{ "ok": true, "regel": { …, "aan": false, "gestoptOp": … } }`. Запис у журнал «Зупинено».

### 6. `regel/nu`

Вхід: `{ "id": "…" }`. Одразу виконує перевірку цього правила (для кнопки «Перевірити зараз»).

```json
{
  "ok": true,
  "uitslag": {
    "gecontroleerd": 12,
    "gevonden": 1,
    "voorstellen": 1,
    "fouten": 0,
    "motor": "regels",
    "duurMs": 340
  }
}
```

### 7. `alles-stoppen`

Вхід: `{}`. Працює завжди, навіть без майстра. Вимикає всі правила, відкликає всі дозволи, відхиляє пропозиції, що чекають; налаштування рушія лишаються.

```json
{
  "ok": true,
  "regelsGestopt": 3,
  "toestemmingenIngetrokken": 4,
  "voorstellenAfgewezen": 1
}
```

### 8. `journaal`

Вхід: `{ "regelId"?: "…", "voor"?: <час>, "limiet"?: 50 }`. Пагінація назад у часі: `voor` = `volgendeVoor` з попередньої відповіді. Тексти без вмісту листів.

```json
{
  "ok": true,
  "rijen": [
    {
      "id": "b1f0c2de-0000-4000-8000-0000000000e1",
      "regelId": "b1f0c2de-0000-4000-8000-0000000000a1",
      "soort": "automatisch",
      "samenvatting": [
        "Перенесено подію «Зустріч А» на 11:00 за дозволом",
        "Afspraak «A» verplaatst naar 11:00 met toestemming"
      ],
      "aantal": 1,
      "gebeurtenisId": null,
      "voorstelId": "b1f0c2de-0000-4000-8000-0000000000c1",
      "op": 1796893300000,
      "toestemmingId": "b1f0c2de-0000-4000-8000-000000000001",
      "terugdraaibaar": true
    }
  ],
  "volgendeVoor": null
}
```

### 9. `gegevens/wissen` (замість `journaal/wissen`, 10.12.2026)

Журнал ПАІ — це спільний журнал сайту (`app.audit`, дії `owner.proactief.*`): записи лише додаються, їх не можна змінити чи стерти (ланцюжок хешів). Тому «Видалити» в центрі конфіденційності видаляє **дані асистента**, а не записи журналу.

Вхід: `{ "wat": ["regels", "inzichten", "samenvattingen"] }` (будь-яка непорожня підмножина). Вихід: `{ "ok": true, "regels": 2, "inzichten": 5, "samenvattingen": 1 }`.
- `regels` — правила ПАІ цієї людини (разом зі станом перевірок);
- `inzichten` — картки ПАІ в центрі сповіщень (`kanaal = 'proactief'`);
- `samenvattingen` — збережені брифінги.
Порожній чи невідомий `wat` → `400 PROACTIEF_INVOER_ONGELDIG`. Сама дія записується в журнал (`owner.proactief.journaal.stop`).

### 10. `voorstellen`

Вхід: `{ "status"?: "wacht-op-eigenaar" }`. Вихід: `{ "ok": true, "voorstellen": [ … ] }`. Параметри дії з сервера не виходять; людина бачить лише опис і `hash`.

```json
{
  "id": "b1f0c2de-0000-4000-8000-0000000000c1",
  "regelId": "b1f0c2de-0000-4000-8000-0000000000a1",
  "gebeurtenisId": "b1f0c2de-0000-4000-8000-0000000000d1",
  "soort": "agenda.verplaatsen",
  "titel": [
    "Перенести «Зустріч А» на 11:00",
    "«Afspraak A» verplaatsen naar 11:00"
  ],
  "samenvatting": [
    "Зустрічі А і Б накладаються у четвер о 10:00. Пропоную перенести А на годину пізніше.",
    "Afspraak A en B overlappen donderdag om 10:00. Ik stel voor A een uur later te zetten."
  ],
  "details": [
    {
      "label": [
        "Було",
        "Was"
      ],
      "waarde": "10:00–11:00"
    },
    {
      "label": [
        "Буде",
        "Wordt"
      ],
      "waarde": "11:00–12:00"
    }
  ],
  "risico": "hoog",
  "status": "wacht-op-eigenaar",
  "hash": "0000000000000000000000000000000000000000000000000000000000000000",
  "aangemaakt": 1796893200000,
  "verlooptOp": 1797498000000,
  "besloten": null
}
```

### 11. `voorstel/besluit`

Вхід: `{ "id", "keuze": "goedkeuren" | "afwijzen", "hash" }`. `hash` має збігатися з тим, що показано (інакше `PROACTIEF_HASH_KLOPT_NIET`). Кожна пропозиція — це запит у спільній черзі `app.ai_bevestiging` (вид `proactief.agenda-verplaatsen`, `proactief.mail-concept`, `proactief.mail-verzenden`; агент `proactief`, клієнт «ПАІ»), тому `voorstel.id` = `voorstel.bevestigingId`, і відповідь **завжди** має `bevestigingId`. Ці види чекають власника до 7 днів (`VOORSTEL_WACHT_DAGEN`), а не 30 хв, як звичайні запити ШІ. «Схвалити» йде тим самим шляхом, що й «Підтвердити» на сторінці підтверджень: для високого ризику (`mail.verzenden`, `agenda.verplaatsen`) потрібне свіже сильне підтвердження входу — інакше `403 STEP_UP_STRONG_REQUIRED`, після підтвердження клієнт повторює той самий запит.

```json
{
  "ok": true,
  "voorstel": {
    "id": "b1f0c2de-0000-4000-8000-0000000000c1",
    "regelId": "b1f0c2de-0000-4000-8000-0000000000a1",
    "gebeurtenisId": "b1f0c2de-0000-4000-8000-0000000000d1",
    "soort": "agenda.verplaatsen",
    "titel": [
      "Перенести «Зустріч А» на 11:00",
      "«Afspraak A» verplaatsen naar 11:00"
    ],
    "samenvatting": [
      "Зустрічі А і Б накладаються у четвер о 10:00. Пропоную перенести А на годину пізніше.",
      "Afspraak A en B overlappen donderdag om 10:00. Ik stel voor A een uur later te zetten."
    ],
    "details": [
      {
        "label": [
          "Було",
          "Was"
        ],
        "waarde": "10:00–11:00"
      },
      {
        "label": [
          "Буде",
          "Wordt"
        ],
        "waarde": "11:00–12:00"
      }
    ],
    "risico": "hoog",
    "status": "goedgekeurd",
    "hash": "0000000000000000000000000000000000000000000000000000000000000000",
    "aangemaakt": 1796893200000,
    "verlooptOp": 1797498000000,
    "besloten": {
      "op": 1796893400000,
      "door": "eigenaar"
    }
  },
  "bevestigingId": "b1f0c2de-0000-4000-8000-0000000000f1"
}
```

### 12. `toestemming/verlenen`

Вхід: `{ "bron", "recht", "termijn": "1d" | "7d" | "30d" | "altijd" }`. Для прав зі свіжим підтвердженням без нього — `STEP_UP_STRONG_REQUIRED`. Повторний виклик для тієї ж пари замінює дозвіл. Запис у журнал.

```json
{
  "bron": "agenda:voorbeeld-1",
  "recht": "agenda.verplaatsen",
  "termijn": "altijd"
}
```

Вихід: `{ "ok": true, "toestemming": { … } }`, наприклад:

```json
{
  "id": "b1f0c2de-0000-4000-8000-000000000001",
  "bron": "agenda:voorbeeld-1",
  "recht": "agenda.verplaatsen",
  "termijn": "altijd",
  "verleendOp": 1796893200000,
  "verlooptOp": null,
  "ingetrokkenOp": null,
  "stapOpAt": 1796893190000,
  "stand": "altijd",
  "risico": "hoog",
  "uitroepteken": true,
  "uitleg": [
    "Асистент може самому переносити події у вашому календарі, не питаючи щоразу (календар А) без строку, поки ви не зупините.",
    "De assistent mag zelf afspraken in uw agenda verplaatsen zonder elke keer te vragen (agenda A) zonder einddatum, totdat u stopt."
  ]
}
```

### 13. `toestemming/intrekken`

Вхід: `{ "id": "…" }` або `{ "bron": "…" }` (усі права цього джерела). Вихід: `{ "ok": true, "ingetrokken": 2 }`. Підтвердження входу не потрібне: стоп завжди доступний.

### 14. `briefing`

Вхід: `{ "datum"?: "2026-12-11" }` (типово сьогодні). Вихід: брифінг. Поле `telegram` чесно каже, що сталося.

```json
{
  "ok": true,
  "briefing": {
    "datum": "2026-12-11",
    "gegenereerdOp": 1796886000000,
    "blokken": [
      {
        "soort": "agenda",
        "titel": [
          "Сьогодні",
          "Vandaag"
        ],
        "items": [
          {
            "tijd": "09:30",
            "tekst": "Зустріч А"
          }
        ]
      },
      {
        "soort": "voorstellen",
        "titel": [
          "Чекають на вас",
          "Wachten op u"
        ],
        "items": [
          {
            "tijd": null,
            "tekst": "1 пропозиція",
            "link": "/proactief/voorstellen"
          }
        ]
      }
    ],
    "telegram": {
      "status": "verstuurd",
      "chats": 1
    }
  }
}
```

`telegram.status`: `niet-gevraagd`, `verstuurd` (з `chats`), `uitgesteld` із причиною `stille-uren` і `tot` (мс), `overgeslagen` із причиною `geen-recht · geen-chat · vlag-uit`.

Telegram (10.12.2026): лише наявним шляхом `naarTelegrams()` — у прив’язані чати з правом «Сповіщення» (`geen-recht`, якщо такого чату немає), з тихими годинами людини (`meldingVoorkeurenVan` + `stilNu`) і прапорцями `proactief-briefing-telegram-v1` → `proactief-briefing-v1` + `telegram-v2` (`vlag-uit`). Окремого права `kanaal.telegram` більше немає.

### 15. `motor/status` (додано 10.12.2026, PROACTIEF-002/003)
Справжній стан кожного рушія аналізу, щойно виміряний сервером (не «Скоро»). Працює й до завершення майстра.
- Вхід: `{ "opnieuw": true }` — перевірити заново, без кешу (інакше результат Ollama до 60 с береться з пам'яті).
- Вихід: `{ "ok": true, "statussen": [ { "motor": "ollama", "code": "model-ontbreekt", "detail": ["…", "…"], "instellenPad": "https://mcp…/agents#technisch", "gecontroleerdOp": 1796895440685 } ] }`.
- `code`: `werkt` · `model-ontbreekt` · `niet-ingericht` · `geen-verbinding` · `geen-sleutel`. `instellenPad` — повна адреса наявної сторінки, де це налаштовується (Ollama: вкладка «Технічне» на `mcp…/agents`; ключ зовнішнього AI: сховище `api…/vault`); `null`, якщо нічого налаштовувати не треба.
- Зовнішній AI з ключем має `code: "werkt"`; якщо згоди `analyse.extern` ще немає, `detail` про це каже, і жоден запит назовні не йде.

### 16. `journaal/terugdraaien` (додано 10.12.2026)
Скасувати автоматичну дію з журналу (`soort: "automatisch"`, `terugdraaibaar: true`), наприклад повернути перенесену подію на попередній час.
- Вхід: `{ "id": "<id запису журналу>" }`. Вихід: `{ "ok": true, "teruggedraaid": true }`.
- Помилки: `PROACTIEF_INVOER_ONGELDIG` (запис не скасовний), `PROACTIEF_VOORSTEL_ONBEKEND`; конфлікт версії в календарі — `teruggedraaid: false`, нічого не перезаписано.

### Правило «Оголошення» (`soort: "advertenties"`, додано 10.12.2026)
Той самий `regel/opslaan`; `bronnen` — поштові джерела; `criteria`: `{ "sites": ["2dehands.be"], "prijsMin": 0, "prijsMax": 250000, "plaats": "Gent", "straalKm": 10, "trefwoorden": ["appartement"] }`. Поки без окремого прапорця: діє прапорець `proactief-prijs-mail-v1`. Що сервер робить із `straalKm`, чесно пояснює `ADVERTENTIE_STRAAL_UITLEG`.

Тіло кожного запиту може містити `service`, `tabContext`, `sourceOrigin` (їх додає `src/platform/client.ts`); сервер їх не відхиляє.

## Прапорці (усі типово вимкнені)

`proactief-v1` (головний), `proactief-prijs-mail-v1`, `proactief-agenda-overlap-v1`, `proactief-briefing-v1`, `proactief-briefing-telegram-v1`. Підпрапорці потребують головного (`vereist` у `shared/vlaggen.ts`).
