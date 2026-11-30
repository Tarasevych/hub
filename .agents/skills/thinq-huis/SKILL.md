---
name: thinq-huis
description: >
  Інтеграція LG ThinQ API (особистий) і ThinQ Business API в huis.tarasevych.com
  (Мій простір / Huis vNext). Читати перед будь-якою зміною адаптера, каталогу
  інтеграцій, віджетів, Athom/Homey або адмінки дому. Не вигадувати стани.
---

# ThinQ для huis.tarasevych.com

Канон продукту — `src/huis/` і `shared/huis-model.ts` на гілці, з якої ви
працюєте. Ця навичка не скасовує `AGENTS.md` репозиторію. Не чіпати
`voornaamst`, `integratie`, `release/*` без явної згоди власника.

## Дві площини (обидві обов’язкові)

| Площина | Для кого | Що вміє | Чого не вміє цей випуск |
|---|---|---|---|
| ThinQ API | обліковий запис додатка LG ThinQ | Device, Push, Event, Client | не замінює Home Assistant |
| ThinQ Business API | партнер будівлі | HVAC, signage, Demand Response | немає публічного шлюзу без договору LG |

Офіційний портал: https://smartsolution.developer.lge.com  
PAT особистого API: Cloud Developer → ThinQ Connect.  
Країна `BE` → регіон `eic` → `https://api-eic.lgthinq.com`.

Заголовки особистого виклику (секрет — лише PAT власника):

- `Authorization: Bearer <PAT>`
- `x-api-key` — публічний ключ SDK ThinQ Connect, за замовчуванням з `shared/thinq-model.ts`, адмін може замінити
- `x-client-id` — унікальний UUID на клієнта, не плодити зайві
- `x-country`, `x-message-id`, `x-service-phase: OP`

Шляхи: `GET /devices`, `GET /devices/{id}/state`, `GET /devices/{id}/profile`, `POST /devices/{id}/control`. Відповідь часто в полі `response`.

Business: базовий URL дає LG партнеру. Поки URL порожній — площина `niet`, без вигаданих пристроїв.

## Чесність (як Huis vNext)

- Не малювати «увімкнено», якщо API не віддав стан.
- Вітрина завжди підписана `etalage` / `вітрина` і не змішується з живими id.
- Токен не логувати, не повертати клієнту повторно, не класти в git.
- Запис команд — окремий дозвіл власника. Замки й охорона цією площиною не керуються.
- Локальний Homey (`.local`, приватні IP) з публічного сайту не викликати. LAN — лише через довірений список сервера, як у Home Assistant.

## Куди лягає код

Уже додано на цій гілці (самодостатньо, ще **не** підключено до сторінки):

- `shared/thinq-model.ts` — регіони, типи пристроїв, картка каталогу, Athom-зразки
- `backend/huis-adapter-thinq.ts` — вихідний виклик особистого API й шлюзу Business
- `.agents/skills/thinq-huis/` — ця навичка
- `docs/thinq/ПРОДОВЖЕННЯ.uk.md` — де зупинились

Консоль-прототип (окремий застосунок Grok, не цей репозиторій) уже вміє:
підключення одним кроком, віджети, відділи сайту, адмінку, енергію DR як план,
Athom як каталог + перевірку публічного Homey, ШІ лише за кнопкою.

## Наступний агент робить саме це

1. Прочитати `docs/thinq/ПРОДОВЖЕННЯ.uk.md` і `src/huis/onderdelen/Integraties.tsx`.
2. Додати картки з `THINQ_KAARTEN` у `INTEGRATIE_CATALOGUS` (`shared/huis-model.ts`), не змінюючи текст наявних карток.
3. Зберегти PAT у сховищі секретів так само, як довгий токен Home Assistant (`HUIS_ADAPTER_SLEUTEL_V1`). Ніколи не віддавати його в JSON клієнту.
4. Підключити `thinqOntdekken` до майстра інтеграцій: спочатку читання, імпорт у модель пристрою Huis, синхронізація, окремий крок «дозволити команди».
5. Business лишається `gepland`, доки власник не дасть шлюз. Не симулювати HVAC.
6. Athom: не імпортувати 1000 програм. Лише перевірка Homey і чесний статус «у каталозі».
7. Тести: регіон `BE → eic`, відхилення приватної адреси, розбір `response`, порожній PAT → `INVUL`.
8. Не мержити в `voornaamst` без власника. Оновити `ORCH-OVERDRACHT.json` на **цій** гілці.

Мова UI — українська й нідерландська (`tr`). Коментарі — як у сусідніх файлах huis.
