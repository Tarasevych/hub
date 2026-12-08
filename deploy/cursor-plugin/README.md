# Mijn Ruimte для Cursor

> 🌐 **Українська** · [Nederlands](#nederlands)

Плагіни Cursor для сайту [tarasevych.com](https://tarasevych.com): пошта, календар, файли, дошка завдань і GitHub через власну адресу MCP **`https://mcp.tarasevych.com/cursor`**. Формат — плагін Cursor (`.cursor-plugin/plugin.json`), ринок із двох плагінів (`.cursor-plugin/marketplace.json`). Маніфести перевірено офіційною схемою `cursor/plugins/schemas`.

| Плагін | Що дає | Вхід |
|---|---|---|
| `mijn-ruimte` | навички `mijn-ruimte-diensten`, `mijn-ruimte-verbinding`; правила мови й безпеки; субагент `mijn-ruimte-assistent`; команда `mijn-ruimte-overzicht`; сервер MCP | OAuth у браузері |
| `mijn-ruimte-sleutel` | лише сервер MCP для хмарних агентів і команд | ключ `tvh_`, прив'язаний до Cursor, вводять у кабінеті Cursor |

Хуків немає. Секретів у репозиторії немає: у `mcp.json` лише заповнювач `${MIJN_RUIMTE_SLEUTEL}`.

## Встановлення
### А. Через кабінет Cursor (тариф Teams або Enterprise)
1. Відкрийте https://cursor.com/dashboard/plugins (Dashboard → **Plugins & MCPs**).
2. **Team marketplaces** → **New marketplace** → **Import from a repository** → вставте `https://github.com/Tarasevych/mijn-ruimte-cursor`.
3. Задайте доступ (**Marketplace access**) і за бажанням **Enable auto refresh**, збережіть.
4. У Cursor: **Customize** → знайдіть «Mijn Ruimte» → **Install** → оберіть «користувач».
5. Біля сервера `plugin-mijn-ruimte-mijn-ruimte` натисніть вхід → на сайті натисніть «Дозволити».

### Б. Без тарифу команди (лише на своєму комп'ютері)
1. Скопіюйте теку `plugins/mijn-ruimte` у `~/.cursor/plugins/local/mijn-ruimte`.
2. У Cursor виконайте **Developer: Reload Window**, потім **Customize** → перевірте навички, правила й сервер MCP.

### В. Лише сервер MCP
Кнопка «Додати в Cursor» на сайті: **Агенти → Cursor**.

## Ключ для хмарних агентів
1. На сайті: **Агенти → Cursor → «Створити ключ для Cursor»** (потрібен прапорець `koppelaar-cursor-v1`). Ключ показують один раз.
2. У кабінеті Cursor: плагін `mijn-ruimte-sleutel` → **Configure** → поле «Ключ tvh_ для Cursor».

## Адреси повернення OAuth
Сайт приймає лише документовані адреси Cursor: `https://www.cursor.com/agents/mcp/oauth/callback` і `http://localhost:8787/callback` (джерело: https://cursor.com/docs/context/mcp).

---

## Nederlands

Cursor-plug-ins voor [tarasevych.com](https://tarasevych.com) op het eigen MCP-adres **`https://mcp.tarasevych.com/cursor`**: `mijn-ruimte` (vaardigheden, regels, subagent, opdracht, MCP met OAuth) en `mijn-ruimte-sleutel` (alleen MCP met een aan Cursor gebonden `tvh_`-sleutel, in te vullen in het dashboard van Cursor). Geen hooks, geen geheimen in de repository.

Installeren: Dashboard → **Plugins & MCPs** → **Team marketplaces** → **New marketplace** → **Import from a repository** → `https://github.com/Tarasevych/mijn-ruimte-cursor` (Teams/Enterprise), daarna **Customize** → **Install**. Zonder teamabonnement: kopieer `plugins/mijn-ruimte` naar `~/.cursor/plugins/local/mijn-ruimte` en voer **Developer: Reload Window** uit.
