> 🌐 **Taal / Мова:** [Українська](СТАН.uk.md) · **Nederlands** · [Plan](PLAN.nl.md)

# Stand van zaken: koppelaars Antigravity en ZCode

Basis: uitgave `20261202-142540` @ `08229f03`. De volledige audit met bestandsnamen staat in [СТАН.uk.md](СТАН.uk.md).

## Waar we zijn gebleven (gezamenlijke uitgave 20261203-120528)
- Besluit van de eigenaar: één pakket voor Antigravity, ZCode en Cursor. De Cursor-tak `feature/koppelaar-cursor-20261203-102846` (CURSOR-001, PR №222) is hierin samengevoegd, evenals `origin/integratie` (dc4e073e, regels 1.9.1).
- Pakket `mijn-ruimte-20261203-120528.tar.gz` gebouwd op de live basis `20261202-142540` @ `08229f03` (UITROL-BASIS), BRON-COMMIT `84418085a3005a99c4c305b9c03d98f71c4785db`. Vervangt het afgewezen `20261203-091737`; het proefpakket `20261203-101943` wordt niet gepubliceerd.
- Lokaal groen: `tsc` (beide projecten), tests (16398 geslaagd; alle fouten staan ook op de basis of zijn verklaard), 227 migraties op een schone Postgres 17, archief met de echte `tar-lezen`, volledige `NODE_ENV=production npm run build` met `plaatsing-controle`, voorcontrole van de site: ok=true, 17 rode vlaggen (uitgelegd).
- De browserextensie is bewust niet gewijzigd, zodat de ondertekende CRX geldig blijft.

## Volgende stap
- De eigenaar rolt uit: Beheer → Updates → «Downloaden van GitHub Releases» → 20261203-120528; daarna de vlaggen aanzetten volgens de controlelijst voor de telefoon.
- Apart (alleen eigenaar of installatie): `orchestratie/geinstalleerd.json` bijwerken (nog `20261201-220131`).
- Eventueel later: ZCode opnemen in de extensiebestanden en de CRX ondertekenen op de pc van de eigenaar.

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
