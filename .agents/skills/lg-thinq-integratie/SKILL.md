---
name: lg-thinq-integratie-ingenieur
description: >
  Інтеграція LG ThinQ у Mijn Ruimte (huis.tarasevych.com): особистий ThinQ Connect
  і чесний статус ThinQ Business. Читати перед зміною адаптера, каталогу дому,
  майстра інтеграцій, віджетів або секретів PAT. Не вигадувати стани й не
  замінювати правила AGENTS.md.
---

# LG ThinQ — інженер інтеграції

Канон правил — `AGENTS.md` і `orchestratie/beleid.json`. `GROK.md` лише вказівник.
Завдання: `THINQ-001`. Гілка за шаблоном `feature/thinq-001-YYYYMMDD-HHMMSS`.
`voornaamst`, `integratie`, `release/*` не чіпати без власника.

## Дві площини, не один вигаданий API

| Площина | Статус у цьому випуску | Джерело |
|---|---|---|
| ThinQ Personal | дім `beperkt`; реєстр `werkend` (шлях у коді, не живий акаунт) | офіційний ThinQ Connect, PAT |
| ThinQ Business | `niet_ondersteund` | пресреліз LG 17.12.2024; публічного шлюзу немає |

Невідома країна не стає `eic`. Таблиця — з SDK LG `country.py` (Apache-2.0).
BE, NL, UA → `eic`. US → `aic`. KR → `kic`.

## Чесність дому

- Можливість лише якщо в профілі пристрою є `mode` з `r` або `w`.
- Кнопка лише для підтвердженого `POWER_ON`/`POWER_OFF` або діапазону температури з профілю.
- Замок, охорона, дим, газ — без запису.
- Команда `voltooid` лише після повторного читання стану (`komtOvereen`).
- PAT лише в AES-256-GCM (`HUIS_ADAPTER_SLEUTEL_V1`), AAD = оселя + інтеграція. У відповідь, журнал і git не потрапляє.
- Немає вікна «входу LG». Користувач сам створює PAT на https://connect-pat.lgthinq.com
- Business: `thinqBusiness()` завжди `PARTNER_VEREIST`, без довільної URL.
- Athom/Homey не шлюз. Картка `binnenkort` / `gepland`.
- Картка дому `lg-thinq` не `beschikbaar`: живий обліковий запис не підтверджено.
- Реєстр `werkend` = повний шлях у коді (підключити, перевірити, від’єднати). `nogTeDoen` каже, що живий PAT не перевірявся.
- Каталог сайту `klaar` веде на `huis/integrations`. Business і Homey — `binnenkort`, без кнопки.

## Де код

- `shared/thinq-model.ts` — регіони, профіль, payload, віджет
- `shared/huis-widget.ts` — реекспорт віджета
- `backend/huis-adapter-thinq.ts` — виклик
- `backend/huis-vnext.ts` — `thinqInstellen`, спільні відкриття/імпорт/синхронізація/команди
- `migrations/0200_huis_thinq_soort.sql`
- `src/huis/onderdelen/Integraties.tsx` — майстер
- `docs/thinq/ДОСЛІДЖЕННЯ.uk.md` — докази
- `tests/eenheid/thinq-001.test.ts`

## Наступний агент

1. Прочитати `docs/thinq/ПРОДОВЖЕННЯ.uk.md` і `ORCH-OVERDRACHT.json`.
2. Не мержити в `voornaamst`.
3. Живий PAT власника не просити в чат. Перевірка — лише на сервері власника.
4. Push/event/MQTT і енергоспоживання окремим ендпоінтом не підключені навмисно.
5. Міграцію 0200 застосовує встановлювач, не цей агент на проді.
