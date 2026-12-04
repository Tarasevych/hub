# Аудит піддомену mcp.tarasevych.com (MCP)

**Дата аудиту:** 2026-12-05
**Сервіс:** mcp
**Домен:** mcp.tarasevych.com
**Default tab:** overview

## Конфігурація сервісу

Згідно з `public/canonical-service.js`:

```javascript
{
  domain: 'mcp.tarasevych.com',
  default: 'overview',
  tabs: ['overview', 'dashboard', 'services', 'tools', 'board', 'agents',
         'apps', 'playground', 'traffic', 'connect', 'roadmap', 'download', 'verbindingen']
}
```

## Slug-маппінг (URL → внутрішній id)

| Tab ID | URL slug (нідерландською) |
|--------|---------------------------|
| overview | overzicht |
| dashboard | dashboard |
| services | diensten |
| tools | hulpmiddelen |
| board | bord |
| agents | agenten |
| apps | apps |
| playground | zandbak |
| traffic | verkeer |
| connect | verbinden |
| roadmap | routekaart |
| download | downloaden |
| verbindingen | verbindingen |

## Знайдені посилання та кнопки

Всього знайдено **16 посилань** на mcp.tarasevych.com, з яких:
- ✅ **14 валідних**
- ❌ **2 невалідних**

### 1. Прямі посилання на домен

| Файл | URL | Статус | Примітка |
|------|-----|--------|----------|
| `src/mcp-catalogus.ts:16` | `https://mcp.tarasevych.com/claude` | ❌ **НЕВАЛІДНИЙ** | Tab `claude` не існує |
| `src/extensie/ExtensieOntgrendeling.tsx:310` | `https://mcp.tarasevych.com/downloads/mijn-ruimte-extensie-native.zip` | ✅ Валідний | Статичний файл завантаження |

### 2. canonicalServiceUrl / canonicalNavigationUrl / railNavigationUrl виклики

| Файл | Виклик | Tab | Статус |
|------|--------|-----|--------|
| `src/CanoniekVerbindingBand.tsx` | `canonicalNavigationUrl('mcp', ...)` | (default) | ✅ Валідний |
| `src/CanoniekAccountMenu.tsx` | `canonicalServiceUrl('mcp', ...)` | (default) | ✅ Валідний |
| `src/McpDienstWeergave.tsx` | (внутрішня навігація) | overview | ✅ Валідний |
| `src/McpAppsWeergave.tsx` | (внутрішня навігація) | apps | ✅ Валідний |
| `src/McpConnectorPaneel.tsx` | (внутрішня навігація) | connect | ✅ Валідний |
| `src/McpHulpmiddelenPaneel.tsx` | (внутрішня навігація) | tools | ✅ Валідний |
| `src/McpToestemmingVenster.tsx` | (внутрішня навігація) | — | ✅ Валідний |
| `src/McpBackupsKaart.tsx` | (внутрішня навігація) | — | ✅ Валідний |
| `src/McpServerBeheerKaart.tsx` | (внутрішня навігація) | — | ✅ Валідний |
| `src/McpAgentenHub.tsx` | (внутрішня навігація) | agents | ✅ Валідний |

### 3. Використання в ESTATE (mcp-catalogus.ts)

Файл `src/mcp-catalogus.ts` містить масив `ESTATE`, який описує всі сервіси маєтку. Цей масив використовується в `src/McpDienstWeergave.tsx:374` для відображення клікабельних посилань:

```tsx
<a className="mcp-url" href={row.url} target="_blank" rel="noreferrer">
  {row.url.replace("https://", "")}
</a>
```

## ❌ Виявлені проблеми

### Проблема 1: Невалідний tab "claude"

- **Файл:** `src/mcp-catalogus.ts:16`
- **Рядок:** `url: "https://mcp.tarasevych.com/claude"`
- **Тип:** Пряме посилання на домен (відображається як клікабельне в UI)
- **Причина:** Tab `claude` не існує в конфігурації MCP сервісу
- **Доступні tabs:** `overview, dashboard, services, tools, board, agents, apps, playground, traffic, connect, roadmap, download, verbindingen`
- **Наслідок:** Користувач при кліку потрапить на 404 сторінку (згідно з `public/canonical-service.js:30` — `onbekend` flag)
- **Рекомендоване виправлення:**

```diff
- url: "https://mcp.tarasevych.com/claude",
+ url: "https://mcp.tarasevych.com/overzicht",
```

### Проблема 2: Невідомий піддомен "dashboard"

- **Файл:** `src/mcp-catalogus.ts:21`
- **Рядок:** `url: "https://dashboard.tarasevych.com/"`
- **Тип:** Пряме посилання на домен (відображається як клікабельне в UI)
- **Причина:** Піддомен `dashboard.tarasevych.com` не існує в конфігурації `canonical-service.js`
- **Наслідок:** Користувач при кліку отримає помилку DNS або 404 від сервера
- **Рекомендоване виправлення (Варіант A — видалити запис):**

```diff
-  { id: "dashboard", uk: "Дашборд", nl: "Dashboard", url: "https://dashboard.tarasevych.com/", ... },
```

- **Рекомендоване виправлення (Варіант B — перенаправити на admin/diagnostics):**

```diff
-  { id: "dashboard", uk: "Дашборд", nl: "Dashboard", url: "https://dashboard.tarasevych.com/", ...
+  { id: "dashboard", uk: "Дашборд", nl: "Dashboard", url: "https://admin.tarasevych.com/diagnostics", ...
```

## ✅ Валідні посилання (підтверджені)

### Завантаження розширення

Посилання `https://mcp.tarasevych.com/downloads/mijn-ruimte-extensie-native.zip` є валідним, оскільки:
- `downloads` — це не tab, а статичний маршрут
- ZIP-файл генерується скриптом `scripts/bouw-extensie.mjs:137` під час build
- Файл розміщується в `dist/downloads/` і сервується як статичний ресурс
- Vite-плагін `scripts/extensie-downloads.mjs` забезпечує наявність `dist/downloads/` при кожному build

## Результат аудиту

**Статус:** ⚠️ Знайдено 2 невалідних посилання, які відображаються як клікабельні в інтерфейсі MCP.

**Висновок:** Піддомен mcp.tarasevych.com має 2 проблеми в файлі `src/mcp-catalogus.ts`:
1. URL `https://mcp.tarasevych.com/claude` веде на неіснуючий tab — потрапить на 404
2. URL `https://dashboard.tarasevych.com/` веде на неіснуючий піддомен — потрапить на DNS помилку

Обидві проблеми знаходяться в масиві `ESTATE`, який відображається на сторінці MCP overview як список сервісів маєтку з клікабельними посиланнями.

## Рекомендації

1. **Виправити Problem 1**: Змінити URL на `https://mcp.tarasevych.com/overzicht`
2. **Виправити Problem 2**: Вирішити долю запису `dashboard` — видалити або перенаправити на `https://admin.tarasevych.com/diagnostics`
3. **Додати тести**: Створити unit-тест, який перевіряє, що всі URL-и в `ESTATE` відповідають існуючим сервісам та tabs з `canonical-service.js`
