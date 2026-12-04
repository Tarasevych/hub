# Аудит піддомену id.tarasevych.com (Identity)

**Дата аудиту:** 2026-12-05
**Сервіс:** identity
**Домен:** id.tarasevych.com
**Default tab:** personalization

## Конфігурація сервісу

Згідно з `public/canonical-service.js`:

```javascript
{
  domain: 'id.tarasevych.com',
  default: 'personalization',
  tabs: ['personalization', 'menu', 'themes', 'languages', 'widgets', 'sharing',
         'identity', 'account', 'sessions', 'methods', 'security', 'recovery']
}
```

## Slug-маппінг (URL → внутрішній id)

| Tab ID | URL slug (нідерландською) |
|--------|---------------------------|
| personalization | personalisatie |
| menu | menu |
| themes | themas |
| languages | talen |
| widgets | blokken |
| sharing | delen |
| identity | identiteit |
| account | account |
| sessions | sessies |
| methods | aanmeldmethoden |
| security | beveiliging |
| recovery | herstel |

## Знайдені посилання та кнопки

Всього знайдено **9 валідних посилань** на id.tarasevych.com:

### 1. Прямі посилання на домен

| Файл | URL | Статус |
|------|-----|--------|
| `src/mcp-catalogus.ts:18` | `https://id.tarasevych.com/personalization` | ✅ Валідний |
| `src/EigenaarIdentiteitAutoriseer.tsx:26` | `https://id.tarasevych.com/` (redirect URI) | ✅ Валідний |
| `src/ToegangslaagWeergave.tsx:33` | `https://id.tarasevych.com/` (redirect URI) | ✅ Валідний |
| `src/aanmeld-omleiding.ts:35` | `https://id.tarasevych.com/` (allow-list) | ✅ Валідний |
| `src/GastToegang.tsx:1` | `/toegang` (гостьова сторінка) | ✅ Валідний |
| `src/Toegangscodes.tsx:95,105` | `id.tarasevych.com/toegang` (у тексті) | ✅ Валідний |

### 2. canonicalNavigationUrl виклики

| Файл | Виклик | Tab | Статус |
|------|--------|-----|--------|
| `src/tech/ruimtes/UitloggenKeuze.tsx:32` | `canonicalNavigationUrl('identity', 'sessions', taal)` | sessions | ✅ Валідний |
| `src/uitrol/Zijkant.tsx:66` | `canonicalNavigationUrl('identity', 'methods', lang)` | methods | ✅ Валідний |
| `src/CanoniekOmlijsting.tsx:185` | `canonicalNavigationUrl('identity', 'menu', lang)` | menu | ✅ Валідний |
| `src/connector-v2/ConnectorsTab.tsx:560` | `canonicalNavigationUrl('identity', 'methods', lang)` | methods | ✅ Валідний |

### 3. Логічні перевірки

| Файл | Перевірка | Статус |
|------|-----------|--------|
| `src/App.tsx:208` | `host === 'id.tarasevych.com'` для Google OAuth callback | ✅ Коректна |
| `src/main.tsx:28` | `location.hostname === 'id.tarasevych.com'` для гостьової сторінки | ✅ Коректна |
| `src/impersonatie/herschrijf.ts:2` | `id.tarasevych.com → identity` маппінг | ✅ Коректна |

## Результат аудиту

**Статус:** ✅ Усі посилання та кнопки для id.tarasevych.com є валідними.

**Висновок:** Піддомен id.tarasevych.com налаштований коректно. Усі 12 tabs визначені в конфігурації, усі знайдені посилання ведуть на існуючі сторінки. Google OAuth redirect URI коректно налаштований на `https://id.tarasevych.com/`. Гостьова сторінка `/toegang` обробляється окремим маршрутом у `src/main.tsx`.

## Рекомендації

- Зберегти поточну конфігурацію без змін
- Розглянути додавання unit-тесту, який перевіряє, що всі URL-и в `ESTATE` (mcp-catalogus.ts) відповідають існуючим tabs
