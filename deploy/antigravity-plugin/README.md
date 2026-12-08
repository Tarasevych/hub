> 🌐 **Мова / Taal:** Українська · [Nederlands](#nederlands)

# Mijn Ruimte — плагін для Google Antigravity і ZCode

Плагін з'єднує Antigravity і ZCode із сервісами Mijn Ruimte (`*.tarasevych.com`) через власні адреси MCP.
Antigravity входить через OAuth. ZCode отримує ключ `tvh_` у прихованому полі налаштувань плагіна. Ключів у файлах немає.

## Склад
| Файл | Для чого |
|---|---|
| `plugin.json` | маніфест Antigravity (схема `https://antigravity.google/schemas/v1/plugin.json`) |
| `mcp_config.json` | сервер MCP для Antigravity: `serverUrl` → `https://mcp.tarasevych.com/antigravity` |
| `.zcode-plugin/plugin.json` | маніфест ZCode: сервер `https://mcp.tarasevych.com/zcode`, заголовок `Authorization: Bearer ${user_config.sleutel}` |
| `marketplace.json` | ринок плагінів для ZCode з одним плагіном `mijn-ruimte` (`source: "./"`) |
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


## ZCode
1. На сторінці https://mcp.tarasevych.com/agenten#agent/zcode натисніть «Створити ключ для ZCode» і скопіюйте ключ `tvh_…`.
   Ключ показують один раз; він діє лише на адресі `/zcode`, 30 днів, і дає лише безпечне читання приватного простору.
2. У ZCode: «Plugin Marketplace → Add → Add plugin marketplace», введіть `Tarasevych/mijn-ruimte-antigravity`,
   поставте позначку про перевірку джерела й натисніть «Add marketplace».
3. У розділі «Personal» знайдіть `mijn-ruimte`, натисніть «Install» і ввімкніть.
4. «Manage plugins → mijn-ruimte → Advanced details → Configuration»: вставте ключ у поле «Ключ tvh_ для ZCode»
   і натисніть «Save configuration».

Без плагіна: допишіть сервер у `~/.zcode/cli/config.json` → `mcp.servers` (або в `.zcode/config.json` проєкту;
тоді ZCode під'єднає його лише після кнопки «Trust»).
З'єднувач `/zcode` працює, лише коли власник увімкнув прапорець `koppelaar-zcode-v1`.
Джерело: https://zcode.z.ai/en/docs/plugin, https://zcode.z.ai/en/docs/mcp-services.

## Безпека
- Antigravity: вхід лише через OAuth; токен прив'язаний до адреси `/antigravity` і відкликається на сайті.
- ZCode: ключ `tvh_` прив'язаний до адреси `/zcode`, ніде більше не діє і відкликається на сайті.
- Плагін не містить хуків і не запускає команд на комп'ютері.

---

## Nederlands

Plug-in die Antigravity en ZCode met de diensten van Mijn Ruimte verbindt via eigen MCP-adressen; geen sleutels in bestanden.
Antigravity: `agy plugin install https://github.com/Tarasevych/mijn-ruimte-antigravity` of een lokale map
(`.agents/plugins/` of `~/.gemini/config/plugins/`), aanmelden met OAuth.
ZCode: «Plugin Marketplace → Add → Add plugin marketplace» met `Tarasevych/mijn-ruimte-antigravity`, plug-in `mijn-ruimte`
installeren en de tvh_-sleutel (te maken op https://mcp.tarasevych.com/agenten#agent/zcode) in het verborgen veld van de
configuratie zetten. De koppelaar `/zcode` werkt alleen met de vlag `koppelaar-zcode-v1` aan.
