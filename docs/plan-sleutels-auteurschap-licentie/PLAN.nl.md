# Plan: sleutels, auteurschap, rollen in een release, vaardigheden, licentie (samenvatting)

> Fase 1: alleen een plan; geen code gewijzigd. Basis: geïnstalleerde release 20261205-160126, commit `100e7ad2`. Volledige tekst in het Oekraïens: `ПЛАН.uk.md`; inventaris: `ПЕРЕВІРКА.uk.md`; acties: `ДІЇ.uk.md`.

## Kern
- **Versleutelen** verbergt inhoud (gegevens en geheimen). **Ondertekenen** verbergt niets, maar bewijst wie iets maakte. Code wordt dus niet versleuteld (agenten moeten hem lezen); auteurschap wordt bewezen met handtekeningen.
- Elke functie komt in een kleine release achter een vlag die standaard uit staat.

## Fasen
| Fase | Inhoud | Vlag |
|---|---|---|
| F0 | dit plan, besluiten van de eigenaar — **klaar 2026-12-05** (`РІШЕННЯ.uk.md`) | — |
| F1 | sleutelkaart (A) en vaste links `/go/<naam>` (G) | `sleutelkaart-v1`, `vaste-links-v1` |
| F2 | eigen ondertekensleutel (SSH ed25519) per agent en mens, publieke sleutel in het profiel, ondertekende bijdragen; server bepaalt platform via MCP `clientInfo`; alleen de eigen sleutel van de agent, niet-ondertekende onderdelen meteen niet installeerbaar (B) | `agent-handtekening-v1` |
| F3 | ondertekende rollen per release: gebouwd, gecontroleerd, geïnstalleerd, teruggedraaid (C-1) | `uitrol-rollen-v1` |
| F4 | register van regels en vaardigheden (wijzigingen alleen na passkey van Pavlo, agenten stellen voor) met code `REGELS_VEROUDERD`, conflictdetectie; hervatbaar etappebestand per taak (D, E) | `regels-register-v1`, `etappe-geheugen-v1` |
| F5 | sleutels van agenten in het persoonlijke kabinet: metadata, eenmalig tonen, roteren, intrekken, herkomst; uitgifte via apparaatcode (RFC 8628) zonder kopiëren; DPoP (RFC 9449); code `SLEUTEL_VERVANGEN` met vaste link (F) | `sleutelkluis-kabinet-v1` |
| F6 | gedelegeerde installatie door een agent: teksten, uiterlijk, foutoplossingen, functies achter uitgeschakelde vlaggen en aanvullende databasewijzigingen; toestemming met passkey, 7 dagen, met één knop intrekbaar; beveiliging en sleutels blijven bij Pavlo; automatisch terugdraaien (C-2) | `uitrol-delegatie-v1` |
| F7 | drie modi (eigen ruimte op onze server / eigen server + subdomein van tarasevych.com met eigen `rpId`, gebruiksvoorwaarden en knop «Loskoppelen» / eigen server + eigen domein), installatieprogramma voor Linux en Windows (WSL2; Windows voorlopig zonder codehandtekening, met geïllustreerde handleiding), wizard zonder codewijzigingen (H) | `zelf-hosten-v1` |
| F8 | licentie, merk, vrijwillige bijdragen (I) | — |

## Licentie (besluit 2026-12-05)
- **PolyForm Noncommercial 1.0.0**; commercieel gebruik alleen met schriftelijke licentie. Andere opties vervallen.
- Er was nooit een licentiebestand, dus de keuze geldt voor de hele geschiedenis.
- Voorlopig geen merk en geen advocaat. Eerlijke grens: gebruik op eigen hardware is niet automatisch zichtbaar; geen verborgen telemetrie.

Bronnen staan bij elk onderdeel in `ПЛАН.uk.md`.
