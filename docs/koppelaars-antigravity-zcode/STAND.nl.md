> 🌐 **Taal / Мова:** [Українська](СТАН.uk.md) · **Nederlands** · [Plan](PLAN.nl.md)

# Stand van zaken: koppelaars Antigravity en ZCode

Basis: uitgave `20261202-142540` @ `08229f03`. De volledige audit met bestandsnamen staat in [СТАН.uk.md](СТАН.uk.md).

## Waar we gebleven zijn
- Vastleggingen in hub: `3cca3395` (plan en stand), `077c2187` (geraamte achter vlaggen, migratie `0352`, tests 26/26).
- Conceptverzoek: https://github.com/Tarasevych/hub/pull/221.
- Privérepository van de plug-in: https://github.com/Tarasevych/mijn-ruimte-antigravity (`voornaamst`, `ec1164a`).
- De levende routering is niet gewijzigd; `NODE_ENV=production npm run build` geslaagd.
- Bevinding: `antigravity.google` staat niet in `WEB_HOSTS`, dus het OAuth-terugkeeradres van Antigravity wordt nu geweigerd.

## OAuth-terugkeeradressen van Antigravity
Alleen wat de documentatie noemt, als exacte gelijke tekenreeks, achter de vlag `koppelaar-antigravity-v2`, alleen voor de agent `antigravity`:
`https://antigravity.google/oauth-callback` en `https://antigravity.google.com/oauth/callback` (bron: https://antigravity.google/docs/mcp.md). Loopback (RFC 8252) gold al en is niet gewijzigd. Mobiele apps of eigen schema's staan **niet** in de documentatie en zijn dus niet toegestaan. Details en bronnen: [СТАН.uk.md](СТАН.uk.md).

## Recept en plug-in
Recept hersteld (`serverUrl` in `mcp_config.json`, `agy plugin install <git-URL>`); `deploy/antigravity-plugin/` is nu de nieuwe plug-in, de oude bestanden staan als verouderd in `verouderd/`; een test controleert het manifest tegen het levende schema.

## Volgende stap
- Mijlpaal M2 uit het [plan](PLAN.nl.md): `zcode` in `V2_AGENTEN`, `KlantId`, paden en migratie, alles achter `koppelaar-zcode-v1`.
- Besluit van de eigenaar: terugkeeradressen van Antigravity toestaan; het terugkeeradres van ZCode staat niet in de documentatie.
