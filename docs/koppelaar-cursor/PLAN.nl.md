> 🌐 **Мова / Taal:** [Українська](ПЛАН.uk.md) · **Nederlands** · [Stand](STAND.nl.md)

# Plan: plug-in en koppelaar Cursor (`https://mcp.tarasevych.com/cursor`)

Opdracht van de eigenaar (t492u, 03.12.2026): een aparte, werkende plug-in voor Cursor volgens het schema van Antigravity/ZCode, eigen adres `/cursor`, volledige steun van de site, toevoegen via `cursor.com/dashboard/plugins`, samenwerking in twee richtingen. Aparte uitgave na het archief KOPPELAARS-001.

Basis: tak KOPPELAARS-001 `feature/koppelaars-antigravity-zcode-20261203-084729` @ `1576d1f2` (boven uitgave `20261202-142540` @ `08229f03`). Tak van dit werk: `feature/koppelaar-cursor-20261203-102846`.

## 1. Wat de documentatie van Cursor zegt (gelezen op 03.12.2026)

`cursor.com/docs/...` verwijst nu door naar `docs.grok.com/build/agents-window/...`; de inhoud is gelijk. De volledige tabel met bronnen (D1–D15) staat in [ПЛАН.uk.md](ПЛАН.uk.md); kort:

- D1–D5: twee formaten (Agent Plugins met `plugin.json` in de wortel; Cursor-plug-ins met `.cursor-plugin/plugin.json`), enig verplicht veld `name`, officieel JSON-schema in `cursor/plugins/schemas` (commit `ee0b0d82`), automatische ontdekking van `skills/`, `rules/*.mdc`, `agents/`, `commands/`, `hooks/hooks.json`, `mcp.json`; meerdere plug-ins via `.cursor-plugin/marketplace.json`.
- D6: `variables` = JSON-schema; waarden alleen in het dashboard (Plugins → Configure), nooit in de repository.
- D7–D9: installeren via Customize; officiële markt alleen na beoordeling; **Dashboard → Plugins & MCPs → Team marketplaces → Import from a repository** alleen op Teams/Enterprise; lokaal via `~/.cursor/plugins/local/<naam>`.
- D10–D13: externe MCP met `url` (+ `headers`); OAuth met PKCE, RFC 9728/8707, dynamische registratie; **vaste terugkeeradressen** `https://www.cursor.com/agents/mcp/oauth/callback` en `http://localhost:8787/callback`; installatielink `cursor://anysphere.cursor-deeplink/mcp/install`; team-MCP-servers voor cloudagenten.
- D14–D15: richting site → Cursor via Cloud Agents API v1 (bèta, `POST https://api.cursor.com/v1/agents`, inline `mcpServers`); webhooks alleen in v0 (`statusChange`, HMAC-SHA256-handtekening).

## 2. Wat er al is
- Agent `cursor` bestaat al (agentenlijst, route `/cursor`, recept met «Add to Cursor», logo). Beide gedocumenteerde terugkeeradressen worden al aanvaard, maar te ruim (elk adres op `*.cursor.com`, elke loopbackpoort, schema `cursor://`).
- Er is geen Cursor-plug-in en geen aan Cursor gebonden `tvh_`-sleutel.

## 3. Besluiten
1. Openbare repository `Tarasevych/mijn-ruimte-cursor` (tak `voornaamst`) met twee plug-ins: `mijn-ruimte` (vaardigheden, regels, subagent, opdracht, `mcp.json` met OAuth) en `mijn-ruimte-sleutel` (kop `Authorization: Bearer ${MIJN_RUIMTE_SLEUTEL}`, waarde alleen in het dashboard). Geen hooks. Controle met het officiële schema.
2. Vlag `koppelaar-cursor-v1` (standaard uit, migratie `0355`): nieuwe knoppen en stappen in het recept, regel «Plug-in Cursor» op de kaart in Connectors, **alleen de twee gedocumenteerde terugkeeradressen als exacte tekenreeks** voor agent `cursor`, en een aan `cursor` gebonden `tvh_`-sleutel op `/cursor`.
3. Richting site → Cursor: alleen gepland (mijlpaal B4), achter een eigen vlag, na een woord van de eigenaar.

## 4. Mijlpalen
1. B1: documentatie, audit, plan, stand, tak, concept-PR.
2. B2: plug-inrepository, schemacontrole, geheimencontrole, openbaar maken.
3. B3 (deze uitgave): vlag, migratie 0355, strikte terugkeeradressen, `tvh_` voor `cursor`, recept, Connectors, tests, beelden, archief.
4. B4 (volgende uitgave): site → Cursor via Cloud Agents API en webhooks.
