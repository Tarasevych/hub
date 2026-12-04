# Аудит кнопок та посилань піддоменів tarasevych.com

**Дата аудиту:** 2026-12-05
**Гілка:** `audit/knoppen-onderdomen-20261205`
**Базовий коміт:** `e61ea0249d5c4c9aeb70994461372478faf64172` (voornaamst)
**Аудитор:** Z.ai Assistant

## Мета аудиту

Перевірити всі доступні кнопки та посилання інтерфейсу сайту `*.tarasevych.com` на актуальність та коректність налаштування. Виявити неактуальні посилання, які ведуть на неіснуючі сторінки або піддомени, і надати рекомендації з їх виправлення.

## Обсяг аудиту

Проаналізовано **868 файлів** `.tsx/.ts` у директорії `src/`. Знайдено **80 кнопок/посилань**, з яких:
- ✅ **77 валідних** — ведуть на існуючі сторінки
- ❌ **3 невалідних** — ведуть на неіснуючі tab або піддомени

## Структура піддоменів

Конфігурація сервісів визначена у `public/canonical-service.js`:

| Піддомен | Сервіс | Default tab | Кількість tabs |
|----------|--------|-------------|----------------|
| `hub.tarasevych.com` | hub | overview | 7 |
| `ai.tarasevych.com` | ai | workspace | 5 |
| `mail.tarasevych.com` | mail | inbox | 17 |
| `cloud.tarasevych.com` | cloud | overview | 13 |
| `github.tarasevych.com` | github | overview | 7 |
| `huis.tarasevych.com` | huis | overview | 13 |
| `id.tarasevych.com` | identity | personalization | 12 |
| `api.tarasevych.com` | api | access | 4 |
| `admin.tarasevych.com` | admin | overview | 12 |
| `mcp.tarasevych.com` | mcp | overview | 13 |

## Статус по сервісах

| Сервіс | Домен | Валідних | Проблем |
|--------|-------|----------|--------|
| hub | hub.tarasevych.com | 16 | 0 |
| ai | ai.tarasevych.com | 5 | 0 |
| mail | mail.tarasevych.com | 6 | 0 |
| cloud | cloud.tarasevych.com | 6 | 0 |
| github | github.tarasevych.com | 4 | 0 |
| huis | huis.tarasevych.com | 1 | 0 |
| identity | id.tarasevych.com | 9 | 0 |
| api | api.tarasevych.com | 3 | 0 |
| admin | admin.tarasevych.com | 10 | 0 |
| mcp | mcp.tarasevych.com | 16 | 2 |

## Виявлені проблеми

### Проблема 1: Невалідний tab "claude" у MCP сервісі

- **Файл:** `src/mcp-catalogus.ts:16`
- **URL:** `https://mcp.tarasevych.com/claude`
- **Тип:** Пряме посилання на домен
- **Статус:** ❌ Невалідний
- **Причина:** Tab `claude` не існує в конфігурації MCP сервісу. Користувач при кліку потрапить на 404 сторінку.
- **Доступні tabs MCP:** `overview, dashboard, services, tools, board, agents, apps, playground, traffic, connect, roadmap, download, verbindingen`
- **Рекомендоване виправлення:** Змінити URL на `https://mcp.tarasevych.com/overzicht` (default tab)
- **Контекст:** Цей URL відображається як клікабельне посилання в `src/McpDienstWeergave.tsx:374` у секції "Маєток" (ESTATE) на сторінці MCP.

### Проблема 2: Невідомий піддомен "dashboard"

- **Файл:** `src/mcp-catalogus.ts:21`
- **URL:** `https://dashboard.tarasevych.com/`
- **Тип:** Пряме посилання на домен
- **Статус:** ❌ Невалідний
- **Причина:** Піддомен `dashboard.tarasevych.com` не існує в конфігурації `canonical-service.js`. Користувач при кліку отримає помилку DNS або 404.
- **Рекомендоване виправлення:**
  - Варіант A: Видалити запис з `ESTATE`, якщо dashboard не планується як окремий сервіс
  - Варіант B: Змінити URL на існуючий сервіс, наприклад `https://admin.tarasevych.com/diagnostics` (адмін-консоль має diagnostics tab)
- **Контекст:** Цей URL відображається як клікабельне посилання в `src/McpDienstWeergave.tsx:374` у секції "Маєток" (ESTATE).

### Примітка: Хибне спрацьовування на /downloads/

- **Файл:** `src/extensie/ExtensieOntgrendeling.tsx:310`
- **URL:** `https://mcp.tarasevych.com/downloads/mijn-ruimte-extensie-native.zip`
- **Статус:** ✅ Валідний (хибне спрацьовування аудиту)
- **Пояснення:** `downloads` — це не tab, а статичний маршрут для завантаження файлів. ZIP-файл генерується скриптом `scripts/bouw-extensie.mjs:137` під час build і розміщується в `dist/downloads/`. Посилання коректне.

## Детальні звіти по піддоменах

Дивіться окремі звіти:
- [id.tarasevych.com (Identity)](./01-id-tarasevych-com.md)
- [mcp.tarasevych.com (MCP)](./02-mcp-tarasevych-com.md)
- [ai.tarasevych.com (AI)](./03-ai-tarasevych-com.md)
- [admin.tarasevych.com (Admin)](./04-admin-tarasevych-com.md)

## Рекомендовані дії

1. **Виправити Problem 1**: Змінити URL `https://mcp.tarasevych.com/claude` на `https://mcp.tarasevych.com/overzicht` у файлі `src/mcp-catalogus.ts:16`
2. **Виправити Problem 2**: Вирішити долю запису `dashboard` в `ESTATE` — або видалити, або перенаправити на `https://admin.tarasevych.com/diagnostics`
3. **Додати тести**: Додати unit-тести, які перевіряють, що всі URL-и в `ESTATE` відповідають існуючим сервісам та tabs
4. **Регулярний аудит**: Запускати скрипт `scripts/audit/audit-knoppen.js` при кожному PR для запобігання регресії

## Методологія

Аудит проведено за допомогою скрипта `scripts/audit/audit-knoppen.js`, який:
1. Збирає всі `.tsx/.ts` файли з `src/`
2. Знаходить виклики `canonicalServiceUrl`, `canonicalNavigationUrl`, `railNavigationUrl`
3. Знаходить прямі посилання на `*.tarasevych.com`
4. Знаходить `writeHubTab`, `writeLocalTab`, `window.open` виклики
5. Перевіряє кожне посилання на відповідність конфігурації `canonical-service.js`
6. Виявляє неіснуючі tabs та піддомени

Повний JSON-звіт: `audit-knoppen-report.json`
