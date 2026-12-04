> 🌐 **Taal / Мова:** [Українська](СТАН.uk.md) · **Nederlands** · [Plan](PLAN.nl.md)

# Stand van zaken: koppelaars Antigravity en ZCode

Basis: uitgave `20261202-142540` @ `08229f03`. De volledige audit met bestandsnamen staat in [СТАН.uk.md](СТАН.uk.md).

## Waar we gebleven zijn
- Vastleggingen in hub: `3cca3395` (plan en stand), `077c2187` (geraamte achter vlaggen, migratie `0352`, tests 26/26).
- Conceptverzoek: https://github.com/Tarasevych/hub/pull/221.
- Openbare repository van de plug-in: https://github.com/Tarasevych/mijn-ruimte-antigravity (`voornaamst`, `ea379fe`), met `marketplace.json` en `.zcode-plugin/plugin.json`.
- Bevinding: `antigravity.google` staat niet in `WEB_HOSTS`, dus het OAuth-terugkeeradres van Antigravity wordt nu geweigerd.

## OAuth-terugkeeradressen van Antigravity
Alleen wat de documentatie noemt, als exacte gelijke tekenreeks, achter de vlag `koppelaar-antigravity-v2`, alleen voor de agent `antigravity`:
`https://antigravity.google/oauth-callback` en `https://antigravity.google.com/oauth/callback` (bron: https://antigravity.google/docs/mcp.md). Loopback (RFC 8252) gold al en is niet gewijzigd. Mobiele apps of eigen schema's staan **niet** in de documentatie en zijn dus niet toegestaan. Details en bronnen: [СТАН.uk.md](СТАН.uk.md).

## Recept en plug-in
Recept hersteld (`serverUrl` in `mcp_config.json`, `agy plugin install <git-URL>`); `deploy/antigravity-plugin/` is nu de nieuwe plug-in, de oude bestanden staan als verouderd in `verouderd/`; een test controleert het manifest tegen het levende schema.

## Mijlpaal M2 (/zcode): klaar, achter `koppelaar-zcode-v1`
- `zcode` in `V2_AGENTEN`, `KlantId`, `server/start.ts`, `deploy/mcp/server.mjs`, catalogus, logo (officieel, `zcode.z.ai`) en recept.
- Vlag uit: `/zcode` antwoordt 404 `koppelaar_uit`; de interface verbergt ZCode in alle lijsten.
- Hoofdweg: een handmatige `tvh_`-sleutel in `Authorization: Bearer`, gebonden aan zcode (migratie `0354`), alleen lezen, privéruimte. OAuth alleen via loopback (RFC 8252).
- Het script `mijn-ruimte Verbind` schrijft voor Antigravity `serverUrl` in `~/.gemini/config/mcp_config.json`; de Gemini CLI-modus is ongewijzigd.

## Niet gecontroleerd
- Tests met database, migraties op levende Postgres, echte ZCode- en Antigravity-clients, levende OAuth.
