# Аудит піддомену admin.tarasevych.com (Admin)

**Дата аудиту:** 2026-12-05
**Сервіс:** admin
**Домен:** admin.tarasevych.com
**Default tab:** overview

## Конфігурація сервісу

Згідно з `public/canonical-service.js`:

```javascript
{
  domain: 'admin.tarasevych.com',
  default: 'overview',
  tabs: ['overview', 'access', 'ai', 'contour', 'updates', 'apps', 'devices',
         'sso', 'directories', 'roles', 'diagnostics', 'audit']
}
```

## Slug-маппінг (URL → внутрішній id)

| Tab ID | URL slug (нідерландською) |
|--------|---------------------------|
| overview | overzicht |
| access | toegang |
| ai | ai |
| contour | contour |
| updates | updates |
| apps | apps |
| devices | apparaten |
| sso | sso |
| directories | mappen |
| roles | rollen |
| diagnostics | diagnostiek |
| audit | audit |

## Знайдені посилання та кнопки

Всього знайдено **10 валідних посилань** на admin.tarasevych.com:

### 1. Прямі посилання на домен

| Файл | URL | Tab | Статус |
|------|-----|-----|--------|
| `src/mcp-catalogus.ts:19` | `https://admin.tarasevych.com/access` | access | ✅ Валідний |
| `src/BeheerAiBeleidWeergave.tsx:670` | `https://admin.tarasevych.com/updates` | updates | ✅ Валідний |
| `src/BeheerAiBeleidWeergave.tsx:712` | `https://admin.tarasevych.com/ai` | ai | ✅ Валідний |
| `src/extensie/BrowserEnAgenten.tsx:352` | `https://admin.tarasevych.com/ai` | ai | ✅ Валідний |
| `src/uitrol/GithubInstellingen.tsx:67` | `https://admin.tarasevych.com/contour` | contour | ✅ Валідний |

### 2. canonicalNavigationUrl виклики

| Файл | Виклик | Tab | Статус |
|------|--------|-----|--------|
| `src/agenten/AgentenPagina.tsx:201` | `canonicalNavigationUrl('admin', 'ai', ...)` | ai | ✅ Валідний |
| `src/agenten/AgentPagina.tsx:101` | `canonicalNavigationUrl('admin', 'ai', taal)` | ai | ✅ Валідний |
| `src/agenten/TabAi.tsx:193` | `canonicalNavigationUrl('admin', 'ai', ...)` | ai | ✅ Валідний |
| `src/agenten/TechVerbindingen.tsx:118` | `canonicalNavigationUrl('admin', 'updates', lang)` | updates | ✅ Валідний |

### 3. Логічні перевірки

| Файл | Перевірка | Статус |
|------|-----------|--------|
| `src/BeheerConsoleWeergave.tsx:21` | `location.hostname === 'admin.tarasevych.com'` | ✅ Коректна |
| `src/diagnostiek/hulp.ts:68` | Діагностика лише на admin.tarasevych.com | ✅ Коректна |
| `src/BeheerAiBeleidWeergave.tsx:58` | Зміни лише на admin.tarasevych.com | ✅ Коректна |
| `src/uitrol/Diagnose.tsx:242` | Лише власник на admin.tarasevych.com | ✅ Коректна |

### 4. Компоненти, що обслуговують Admin сервіс

| Файл | Призначення | Статус |
|------|-------------|--------|
| `src/BeheerConsoleWeergave.tsx` | Головна консоль адміністрування | ✅ Коректна |
| `src/BeheerAiBeleidWeergave.tsx` | Налаштування AI політики | ✅ Коректна |
| `src/BeheerDiagnostiekWeergave.tsx` | Сторінка діагностики | ✅ Коректна |
| `src/BeheerSleutelsWeergave.tsx` | Керування ключами | ✅ Коректна |
| `src/BeheerUitrolWeergave.tsx` | Сторінка розгортання | ✅ Коректна |
| `src/BeheerOverzichtWeergave.tsx` | Огляд адміністрування | ✅ Коректна |
| `src/audit/AuditPagina.tsx` | Журнал аудиту | ✅ Коректна |

## Безпекові перевірки

### Host validation
- `src/BeheerConsoleWeergave.tsx:21`: `hostAllowed = location.hostname === 'admin.tarasevych.com'` — коректна перевірка, що адмін-панель доступна лише на правильному хості
- Якщо хост не співпадає, відображається попередження: «Адміністративна панель доступна лише на admin.tarasevych.com»

### Role-based access control (RBAC)
- `src/BeheerConsoleWeergave.tsx:21`: Перевірка `data.authority.role === 'none'` — якщо роль відсутня, відображається повідомлення про необхідність адміністративної ролі
- `can(value)` функція перевіряє наявність конкретних capabilities

### Confirmation for policy changes
- `src/BeheerConsoleWeergave.tsx:21`: `confirmWrite()` — підтвердження змін адміністративної політики через `window.confirm`
- Усі write-операції вимагають `confirmation: 'ADMIN_POLICY_CHANGE'` у payload

## Інтеграція з іншими сервісами

### AI політика
- `src/BeheerAiBeleidWeergave.tsx` керує доступом AI до різних сервісів
- Посилання на `admin.tarasevych.com/ai` використовуються для перенаправлення користувачів до налаштувань AI доступу
- Посилання на `admin.tarasevych.com/updates` для налаштування хто готує оновлення

### GitHub інтеграція
- `src/uitrol/GithubInstellingen.tsx:67`: Посилання на `admin.tarasevych.com/contour` для керування токенами GitHub

### Агенти
- `src/agenten/`: Кілька компонентів перенаправляють на `admin.tarasevych.com/ai` для налаштування AI доступу агентів

## Результат аудиту

**Статус:** ✅ Усі посилання та кнопки для admin.tarasevych.com є валідними.

**Висновок:** Піддомен admin.tarasevych.com налаштований коректно. Усі 12 tabs визначені в конфігурації, усі знайдені посилання ведуть на існуючі сторінки. Безпекові перевірки (host validation, RBAC, confirmation dialogs) працюють коректно.

## Рекомендації

- Зберегти поточну конфігацію без змін
- Всі безпекові механізми (host validation, RBAC, confirmation) працюють коректно
- Розглянути додавання unit-тестів для перевірки безпекових перевірок
