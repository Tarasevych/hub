> 🌐 **Taal / Мова:** [Українська](ПЛАН.uk.md) · **Nederlands** · [Stand van zaken](STAND.nl.md)

# Plan: Antigravity-plug-in en de koppelaars `/antigravity` en `/zcode` (03.12.2026)

Tak: `functie/koppelaars-antigravity-zcode-20261203`, afgetakt van uitgave `20261202-142540` (vastlegging `08229f03`).
Alle vlaggen van dit werk staan **uit**. Niets is uitgerold en niets is gewijzigd op `*.tarasevych.com`.

## 1. Wat de documentatie vastlegt (met bronnen)

### Google Antigravity
- Een plug-in is een map met het manifest `plugin.json` (of `.antigravity-plugin/plugin.json`) en optioneel `skills/`, `mcp_config.json`, `agents/`, `rules/`, `hooks.json`. Bron: https://antigravity.google/docs/build-plugins.md.
- Alleen `name` is verplicht (`^[a-z0-9]+(-[a-z0-9]+)*$`); schema `https://antigravity.google/schemas/v1/plugin.json` met `additionalProperties: false`. Bron: idem.
- Installeren: `agy plugin install https://github.com/<owner>/<repo>`, `agy plugin install </path/to/local/plugin>`, of een map in `.agents/plugins/` of `~/.gemini/config/plugins/`. Bron: https://antigravity.google/docs/plugins.md.
- Controle: `agy plugin validate --strict ./map`. Bron: build-plugins.md.
- MCP-servers van een plug-in staan in `<wortel>/mcp_config.json` (`mcpServers`); op afstand alleen Streamable HTTP via `serverUrl` (of `url`); `httpUrl` en het oude HTTP+SSE worden **niet** ondersteund. Hulpmiddelen krijgen de naamruimte `<plug-in>_<server>`. Bron: https://antigravity.google/docs/mcp.md.
- OAuth: ontdekking en dynamische registratie (RFC 7591); bij een lijst van toegestane terugkeeradressen: `https://antigravity.google/oauth-callback` en `https://antigravity.google.com/oauth/callback`. Bron: build-plugins.md.

### ZCode (Z.ai)
- ZCode is een «Agentic Development Environment» van Z.ai, afgestemd op GLM-5.4; aanmelden met een Z.ai-account of een API-sleutel. Bron: https://zcode.z.ai/en/docs.
- Bestanden: gebruiker `~/.zcode/cli/config.json` → `mcp.servers`; project `<project>/.zcode/config.json` → `mcp.servers`; compatibel `.agents/mcp.json` → `mcpServers`. Op afstand: `type` (`http`/`sse`), `url`, `headers`; zonder `Authorization` start ZCode zelf OAuth in de browser. Projectservers verbinden pas na «Trust». Bron: https://zcode.z.ai/en/docs/mcp-services.
- Plug-in: `.zcode-plugin/plugin.json` (of `.claude-plugin/plugin.json`), `skills/<naam>/SKILL.md`, MCP in `.mcp.json` of `mcpServers` in het manifest; een eigen markt kan uit een GitHub-repository, git-URL, `marketplace.json` of lokale map. Bron: https://zcode.z.ai/en/docs/plugin.

## 2. Wat hub al heeft
- `/antigravity` bestaat al als eigen koppelaar v2 (`shared/connector-v2/agenten.ts`, `server/start.ts`, `deploy/mcp/server.mjs`), met OAuth 2.1, dynamische registratie, tokens alleen als hash en intrekken.
- `deploy/antigravity-plugin/plugin.json` gebruikt een **eigen** vorm die het officiële schema afwijst.
- Het recept in `src/agenten/verbind-recepten.ts` geeft voor `antigravity` `httpUrl` in `~/.gemini/settings.json` (vorm van Gemini CLI), wat Antigravity niet leest.
- `/zcode` bestaat nog nergens.

## 3. Besluiten
1. **Eigen privérepository** `Tarasevych/mijn-ruimte-antigravity` met officieel `plugin.json`, `mcp_config.json` (`serverUrl` naar `/antigravity`, OAuth via ontdekking, geen sleutels) en de eerste vaardigheid `skills/mijn-ruimte-diensten/`; daarnaast `.zcode-plugin/plugin.json` voor ZCode (`/zcode`).
2. **Koppelaar `/zcode`** als nieuw item in `/agenten#connectors`, naar het voorbeeld van `autoclaw`. Deze ronde: alleen het geraamte achter een vlag.
3. **`/antigravity` v2**: het bestaande pad herstellen (recept, verwijzing naar de plug-in, terugkeeradressen).
4. **Gedeelde hulpmiddelen**: dezelfde catalogus `shared/connector-v2/catalogus.ts` voor elke koppelaar; de plug-in geeft geen nieuwe rechten.

## 4. Veiligheid
- Sleutels met beperkte rechten, gebonden aan het adres (RFC 8707); een token van `/zcode` werkt niet op `/antigravity`.
- Intrekken via `/oauth/revoke`, «Агенти → Токени й двері» en het root-bestand `mcp-intrekken`; alles in het journaal.
- Gevaarlijke handelingen (`_beheer`, uitrol, schrijven op de pc) alleen na bevestiging door de eigenaar.
- **Geen nieuwe wegen naar root**: de MCP-deur draait zonder `sudo` en zonder `child_process`; het in oktober gedichte `sudoers`-lek blijft dicht. Geen hooks met shellopdrachten in de plug-in.

## 5. Vlaggen (alle uit, migratie `0352`)
| Vlag | Wat ze aanzet |
|---|---|
| `koppelaar-zcode-v1` | pad `/zcode` en kaart in `/agenten#connectors` |
| `koppelaar-antigravity-v2` | twee exacte OAuth-terugkeeradressen van Antigravity voor de agent `antigravity` (besluit van de eigenaar, 03.12.2026); recept en plug-in zijn zonder vlag hersteld, want de oude versie was onjuist |

## 6. Mijlpalen
1. **M1 (nu):** documentatie, audit, plan, geraamte van de plug-in, zuivere module met configuraties en tests.
2. **M2:** `zcode` in `V2_AGENTEN` + migratie van de `klant`-beperkingen, pad achter de vlag, recept en logo.
3. **M3:** Antigravity-recept herstellen, terugkeeradressen in de deur, `agy plugin validate --strict` in CI.
4. **M4:** echte proef in Antigravity en ZCode na besluit van de eigenaar over uitrol.
