# Аудит піддомену ai.tarasevych.com (AI)

**Дата аудиту:** 2026-12-05
**Сервіс:** ai
**Домен:** ai.tarasevych.com
**Default tab:** workspace

## Конфігурація сервісу

Згідно з `public/canonical-service.js`:

```javascript
{
  domain: 'ai.tarasevych.com',
  default: 'workspace',
  tabs: ['workspace', 'agents', 'runs', 'workflows', 'verbindingen']
}
```

## Slug-маппінг (URL → внутрішній id)

| Tab ID | URL slug (нідерландською) |
|--------|---------------------------|
| workspace | werkgebied |
| agents | agenten |
| runs | processen |
| workflows | werkstromen |
| verbindingen | verbindingen |

## Знайдені посилання та кнопки

Всього знайдено **5 валідних посилань** на ai.tarasevych.com:

### 1. Прямі посилання на домен

| Файл | URL | Статус |
|------|-----|--------|
| `src/mcp-catalogus.ts:22` | `https://ai.tarasevych.com/` | ✅ Валідний (default tab) |
| `src/agenten/matrix.ts:32` | `ai.tarasevych.com` (у списку hosts) | ✅ Валідний |

### 2. canonicalServiceUrl / canonicalNavigationUrl виклики

| Файл | Виклик | Tab | Статус |
|------|--------|-----|--------|
| `src/CanoniekVerbindingBand.tsx` | `canonicalNavigationUrl('ai', ...)` | (default) | ✅ Валідний |
| `src/CanoniekAccountMenu.tsx` | `canonicalServiceUrl('ai', ...)` | (default) | ✅ Валідний |
| `src/AIDienstWeergave.tsx` | (внутрішня навігація) | workspace | ✅ Валідний |

### 3. Компоненти, що обслуговують AI сервіс

| Файл | Призначення | Статус |
|------|-------------|--------|
| `src/AIDienstWeergave.tsx` | Головна сторінка AI сервісу | ✅ Коректна |
| `src/AiWerkruimte.tsx` | Робочий простір (workspace tab) | ✅ Коректна |
| `src/AiWerkruimteChat.tsx` | Чат інтерфейс | ✅ Коректна |
| `src/AiToestemmingen.tsx` | Налаштування дозволів | ✅ Коректна |
| `src/AgentenPaneel.tsx` | Панель агентів (agents tab) | ✅ Коректна |
| `src/AgentInrichtingWizard.tsx` | Майстер налаштування агентів | ✅ Коректна |
| `src/ai-site-acties.ts` | Дії AI сайту | ✅ Коректна |

## Логічні перевірки

### Сервісна навігація
- `src/canoniek-navigatie.ts:12`: `serviceFromLocation()` повертає `'ai'` для сервісу `'hub'` — це коректна поведінка для відображення, оскільки hub використовує AI для відображення контенту
- `src/canoniek-navigatie.ts:14`: `sessieDienst()` повертає фактичний сервіс хоста — коректна поведінка для сесійних запитів

### Сумісність з іншими сервісами
- AI сервіс коректно інтегрований з MCP через `src/agenten/matrix.ts:32` (список hosts для навігації агентів)
- AI сервіс коректно інтегрований з Identity через авторизацію

## Результат аудиту

**Статус:** ✅ Усі посилання та кнопки для ai.tarasevych.com є валідними.

**Висновок:** Піддомен ai.tarasevych.com налаштований коректно. Усі 5 tabs визначені в конфігурації, усі знайдені посилання ведуть на існуючі сторінки. Інтеграція з MCP та Identity працює коректно.

## Рекомендації

- Зберегти поточну конфігурацію без змін
- Розглянути додавання unit-тестів для перевірки навігації між AI tabs
