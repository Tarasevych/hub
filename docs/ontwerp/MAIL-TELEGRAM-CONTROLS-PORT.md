# Перенесення шаблонів `Tarasevych/gmail-telegram-controls` (`HYGIENE-001` → `VERRIJK-001`) · Porting van `gmail-telegram-controls`

**Статус / Status:** Перенесено у Хвилі 0 (`HYGIENE-001`) для використання у Хвилі 3A (`VERRIJK-001` · конвеєр Пошта → Хмара → CRM → Календар/Завдання та картки Telegram).  
**Джерело / Bron:** `https://github.com/Tarasevych/gmail-telegram-controls.git` (`main`, файли `apps-script/Code.gs`, `apps-script/MailClient.gs`, `apps-script/MultiAccount.gs`).  
**Модуль контракту / Contractmodule:** `shared/mail-acties.ts`.

---

## 1. Правила фільтрації та пріоритетів (`MAIL_FILTER_GRENZEN`, `evalueerMailRegels`)

- **Умови правила (`MailFilterVoorwaarden`):** `fromEmail`, `fromDomain`, `subjectContains` (≤ 240 символів), `labelId` у режимі `match: 'all' | 'any'`.
- **Межі:** до `50` правил (`MAX_RULES`), до `120` ручних пріоритетів (`MAX_MANUAL_THREADS`), назва до `80` символів.
- **Порядок оцінки:** ручне призначення має найвищий пріоритет; далі правила сортуються за рангом (`critical=4 > high=3 > medium=2 > low=1`) та часом оновлення `updatedAt`.
- **Інтеграція у Хвилі 3A:** `backend/mail-regels-pijplijn.ts` використовує `valideerMailFilterVoorwaarden`, `mailRegelPastOpBericht` і `evalueerMailRegels` у межах `Lade (userId, ruimte)` через `inLade()`.

---

## 2. Обмежений стан відкладення та ремонту (`BOT_SNOOZE_*`)

Зі сховища Apps Script (`BOT_SNOOZE_*` у `Code.gs`) перенесено інваріанти обмеженої черги та відновлення без загублених записів:

| Константа | Значення | Призначення (uk / nl) |
|---|---|---|
| `ACTIVE_HARD_LIMIT` | `60` | Гранична кількість активних відкладень (сумісність з наявними записами) / Maximaal aantal actieve uitstellen |
| `TRACKED_HARD_LIMIT` | `48` | Ліміт для нових записів / Limiet voor nieuwe actieve records |
| `REPAIR_HARD_LIMIT` | `48` | Ліміт черги відновлення після вичерпання спроб / Limiet van de herstelwachtrij |
| `MIN_DELAY_MS` | `60 000` (1 хв) | Мінімальне відкладення / Minimale uitsteltijd |
| `MAX_DELAY_MS` | `365 дн` | Максимальне відкладення / Maximale uitsteltijd |
| `LEASE_MS` | `120 000` (2 хв) | Оренда обробника перед повторним захопленням / Lease-duur van de verwerker |
| `MAX_ATTEMPTS` | `8` | Максимум спроб перед перенесенням до черги ремонту / Maximum pogingen vóór herstelwachtrij |
| `REPAIR_RESERVE_CHARS` | `3000` | Зарезервований запас сховища на запис ремонту / Gereserveerde opslagruimte voor herstelrecord |
| `LABEL_NAME` | `Telegram/Відкладені` | Видима мітка відкладених листів / Zichtbaar label voor uitgestelde berichten |

Перевірка часу виконується чистою функцією `valideerSnoozeTot(untilMs, nowMs)` (код помилки `INVALID_SNOOZE_TIME`).

---

## 3. Контракт швидких дій Telegram `callback_data` (`≤ 64` байти UTF-8)

Усі кнопки картки листа формуються й розбираються через `bouwMailCallbackData` та `parseMailCallbackData` із жорстким обмеженням `<= 64` байти UTF-8:

| Дія (`TelegramSnelleMailActie`) | Один обліковий запис | Кілька підключень (`connectionId`) | Значення (uk / nl) |
|---|---|---|---|
| `eml` | `mail.eml:<messageId>` | `e2.<connectionId>:<messageId>` | Оригінал `.eml` / Origineel `.eml` |
| `archive` | `m.a:<messageId>` | `m2.a:<connectionId>:<messageId>` | Архівувати / Archiveren |
| `trash` | `m.t:<messageId>` | `m2.t:<connectionId>:<messageId>` | До кошика (без безповоротного стирання) / Naar prullenbak |
| `spam` | `m.s:<messageId>` | `m2.s:<connectionId>:<messageId>` | Позначити як спам / Markeren als spam |
| `unsubscribe` | `m.u:<messageId>` | `m2.u:<connectionId>:<messageId>` | Відписатися (RFC 8058 / HTTPS / mailto) / Uitschrijven |

Додаткові коди скриньки (`MAILBOX_CALLBACK_CODES`): `inbox ('i')`, `untrash ('r')`, `notSpam ('n')`, `read ('d')`, `unread ('e')`, `star ('f')`, `unstar ('x')`, `important ('p')`, `notImportant ('o')`.

---

## 4. Інваріанти безпеки й транспорту (`MAIL_TRANSPORT_GRENZEN`)

1. **Безпека вкладень і посилань:** `MAX_SOURCE_REDIRECTS = 3`, `MAX_SOURCE_URL_CHARS = 2048`, `MAX_INCOMING_ATTACHMENT_BYTES = 15 MiB`, `MAX_OUTGOING_ATTACHMENT_BYTES = 10 MiB`, `MAX_OUTGOING_ATTACHMENTS = 20`, `MAX_OUTGOING_ATTACHMENTS_TOTAL_BYTES = 15 MiB`. Повторна перевірка публічного DNS/IP перед кожним переходом (SSRF-захист, `veilige-fetch`).
2. **Семантика «чернетка → явне надсилання» (fail-closed):** жодного прямого надсилання без попереднього збереження чернетки та явного підтвердження (`idempotent operationId`), а «Видалити» переміщує до кошика, а не знищує лист назавжди.
3. **Захищений RFC 8058 One-Click Unsubscribe:** виконується лише якщо присутні одиночні `List-Unsubscribe` + `List-Unsubscribe-Post: List-Unsubscribe=One-Click`, заголовок підписаний єдиним `DKIM-Signature` (`h=` містить `list-unsubscribe` і `list-unsubscribe-post`) і URL веде на публічний HTTPS-вузол.
4. **Тиха нічна доставка:** `22:00–08:00` (`Europe/Brussels`), картки та `.eml` надсилаються без звукового сповіщення.
