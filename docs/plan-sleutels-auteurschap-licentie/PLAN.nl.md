# Plan: sleutels, auteurschap, rollen in een release, vaardigheden, licentie (samenvatting)

> Fase 1: alleen een plan; geen code gewijzigd. Basis: geïnstalleerde release 20261205-160126, commit `100e7ad2`. Volledige tekst in het Oekraïens: `ПЛАН.uk.md`; inventaris: `ПЕРЕВІРКА.uk.md`; acties: `ДІЇ.uk.md`.

## Kern
- **Versleutelen** verbergt inhoud (gegevens en geheimen). **Ondertekenen** verbergt niets, maar bewijst wie iets maakte. Code wordt dus niet versleuteld (agenten moeten hem lezen); auteurschap wordt bewezen met handtekeningen.
- Elke functie komt in een kleine release achter een vlag die standaard uit staat.

## Fasen
| Fase | Inhoud | Vlag |
|---|---|---|
| F0 | dit plan, besluiten van de eigenaar | — |
| F1 | sleutelkaart (A) en vaste links `/go/<naam>` (G) | `sleutelkaart-v1`, `vaste-links-v1` |
| F2 | eigen ondertekensleutel (SSH ed25519) per agent en mens, publieke sleutel in het profiel, ondertekende bijdragen; server bepaalt platform via MCP `clientInfo`; drie vertrouwensniveaus (eigen sleutel / server tekent namens de agent / niet ondertekend) (B) | `agent-handtekening-v1` |
| F3 | ondertekende rollen per release: gebouwd, gecontroleerd, geïnstalleerd, teruggedraaid (C-1) | `uitrol-rollen-v1` |
| F4 | ondertekend register van regels en vaardigheden met code `REGELS_VEROUDERD`, conflictdetectie; hervatbaar etappebestand per taak (D, E) | `regels-register-v1`, `etappe-geheugen-v1` |
| F5 | sleutels van agenten in het persoonlijke kabinet: metadata, eenmalig tonen, roteren, intrekken, herkomst; uitgifte via apparaatcode (RFC 8628) zonder kopiëren; DPoP (RFC 9449); code `SLEUTEL_VERVANGEN` met vaste link (F) | `sleutelkluis-kabinet-v1` |
| F6 | gedelegeerde installatie door een agent: door de eigenaar met passkey ondertekende, beperkte en intrekbare toestemming; risicovolle klassen blijven bij de eigenaar; automatisch terugdraaien (C-2) | `uitrol-delegatie-v1` |
| F7 | drie modi (eigen ruimte op onze server / eigen server + ons subdomein met eigen `rpId` / eigen server + eigen domein), installatieprogramma voor Linux en Windows (WSL2), wizard zonder codewijzigingen (H) | `zelf-hosten-v1` |
| F8 | licentie, merk, vrijwillige bijdragen (I) | — |

## Licentie (geen juridisch advies; laten toetsen door een advocaat in België/EU)
- Er is **geen licentiebestand**; zonder licentie geldt het gewone auteursrecht. Er is nooit een open licentie geweest, dus de keuze geldt voor de hele geschiedenis.
- Aanbeveling: **PolyForm Noncommercial 1.0.0** + schriftelijke commerciële licentie; alternatief BSL 1.1 met wijzigingsdatum, of AGPL-3.0 + commerciële licentie.
- Echte bescherming: **merkregistratie** (BOIP of EUIPO); beschrijvende namen kunnen geweigerd worden.
- Eerlijke grens: gebruik op eigen hardware is niet automatisch zichtbaar; geen verborgen telemetrie.

Bronnen staan bij elk onderdeel in `ПЛАН.uk.md`.
