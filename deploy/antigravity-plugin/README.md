> 🌐 **Мова / Taal:** Українська · [Nederlands](#nederlands)

# Mijn Ruimte — плагін для Google Antigravity і ZCode

Плагін з'єднує Antigravity і ZCode із сервісами Mijn Ruimte (`*.tarasevych.com`) через власні адреси MCP з OAuth.
Ключів у файлах немає.

## Склад
| Файл | Для чого |
|---|---|
| `plugin.json` | маніфест Antigravity (схема `https://antigravity.google/schemas/v1/plugin.json`) |
| `mcp_config.json` | сервер MCP для Antigravity: `serverUrl` → `https://mcp.tarasevych.com/antigravity` |
| `.zcode-plugin/plugin.json` | маніфест ZCode із сервером `https://mcp.tarasevych.com/zcode` (з'єднувач ще за вимкненим прапорцем) |
| `skills/mijn-ruimte-diensten/SKILL.md` | перша навичка: робота із сервісами й зв'язок між ними |

## Встановлення в Antigravity
```bash
agy plugin validate --strict .
agy plugin install https://github.com/Tarasevych/mijn-ruimte-antigravity
# або з локальної теки
agy plugin install /шлях/до/mijn-ruimte-antigravity
```
Також можна покласти теку в `.agents/plugins/` проєкту або в `~/.gemini/config/plugins/`.
Джерело: https://antigravity.google/docs/plugins.md, https://antigravity.google/docs/build-plugins.md.

Репозиторій приватний: встановлення за посиланням потребує доступу git до нього на цьому комп'ютері (не перевірено).

## ZCode
Додай цю теку як власний ринок: «Plugin Marketplace → Add → Add plugin marketplace» (тека або репозиторій).
Джерело: https://zcode.z.ai/en/docs/plugin.

## Безпека
- Вхід лише через OAuth; токен прив'язаний до адреси цього з'єднання і відкликається на сайті.
- Плагін не містить хуків і не запускає команд на комп'ютері.

---

## Nederlands

Plug-in die Antigravity en ZCode met de diensten van Mijn Ruimte verbindt via eigen MCP-adressen met OAuth; geen sleutels in
bestanden. Installeren: `agy plugin install https://github.com/Tarasevych/mijn-ruimte-antigravity` of een lokale map
(`.agents/plugins/` of `~/.gemini/config/plugins/`). ZCode: deze map toevoegen als eigen markt. De koppelaar `/zcode` staat nog
achter een uitgezette vlag.
