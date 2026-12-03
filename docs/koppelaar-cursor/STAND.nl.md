> 🌐 **Мова / Taal:** [Українська](СТАН.uk.md) · **Nederlands** · [Plan](PLAN.nl.md)

# Stand van het werk: plug-in en koppelaar Cursor

Tak `feature/koppelaar-cursor-20261203-102846` vanaf `1576d1f2` (KOPPELAARS-001).

## Waar we zijn gebleven (gezamenlijke uitgave 20261203-120528)
- Besluit van de eigenaar: één pakket voor Antigravity, ZCode en Cursor. De Cursor-tak `feature/koppelaar-cursor-20261203-102846` (CURSOR-001, PR №222) is hierin samengevoegd, evenals `origin/integratie` (dc4e073e, regels 1.9.1).
- Pakket `mijn-ruimte-20261203-120528.tar.gz` gebouwd op de live basis `20261202-142540` @ `08229f03` (UITROL-BASIS), BRON-COMMIT `84418085a3005a99c4c305b9c03d98f71c4785db`. Vervangt het afgewezen `20261203-091737`; het proefpakket `20261203-101943` wordt niet gepubliceerd.
- Lokaal groen: `tsc` (beide projecten), tests (16398 geslaagd; alle fouten staan ook op de basis of zijn verklaard), 227 migraties op een schone Postgres 17, archief met de echte `tar-lezen`, volledige `NODE_ENV=production npm run build` met `plaatsing-controle`, voorcontrole van de site: ok=true, 17 rode vlaggen (uitgelegd).
- De browserextensie is bewust niet gewijzigd, zodat de ondertekende CRX geldig blijft.

## Volgende stap
- De eigenaar rolt uit: Beheer → Updates → «Downloaden van GitHub Releases» → 20261203-120528; daarna de vlaggen aanzetten volgens de controlelijst voor de telefoon.
- Apart (alleen eigenaar of installatie): `orchestratie/geinstalleerd.json` bijwerken (nog `20261201-220131`).
- Eventueel later: ZCode opnemen in de extensiebestanden en de CRX ondertekenen op de pc van de eigenaar.

## Waar we zijn gebleven
- M1 klaar: Cursor-documentatie (bronnen D1–D15 in [PLAN.nl.md](PLAN.nl.md)), audit, plan.
- M2 klaar: openbare repository `Tarasevych/mijn-ruimte-cursor` (plug-ins `mijn-ruimte` en `mijn-ruimte-sleutel`), manifesten door de officiële Cursor-validator, gitleaks zonder lekken.
- M3 klaar: vlag `koppelaar-cursor-v1` (migratie 0355), strikte OAuth-terugkeeradressen, `tvh_`-sleutel voor cursor, recept, regel «Plug-in Cursor», `deploy/cursor-plugin/`; tests 59/59 (10 op een tijdelijke Postgres 17 met migraties 0001–0355); typecontrole en build — code 0; schermafbeeldingen in `beelden/`; instructie en telefooncontrole.
- `origin/integratie` (dc4e073e, regels 1.9.1) samengevoegd met `--no-ff`. Orch-taak-id `CURSOR-001`.
- Proefpakket `20261203-101943` (alleen lokaal, NIET gepubliceerd): UITROL-BASIS = live `/api/version` 20261202-142540 @ 08229f03 (bouwparameter; `geinstalleerd.json` ongewijzigd). Lokale voorcontrole: alles groen behalve de GitHub-controle (pas na publicatie).

## Volgende stap
- Wachten op de versie van het nieuwe Antigravity/ZCode-pakket, basis kiezen, pakket opnieuw bouwen en publiceren in GitHub Releases van `Tarasevych/hub`; daarna installeert de eigenaar het archief en loopt [ПЕРЕВІРКА-З-ТЕЛЕФОНА.uk.md](ПЕРЕВІРКА-З-ТЕЛЕФОНА.uk.md) door.
- M4 (alleen plan): tweerichtingssamenwerking site → Cursor via Cloud Agents API en webhooks.

## Niet gecontroleerd
- Echte installatie van de plug-in in Cursor, live OAuth-aanmelding en cloudagenten met de plug-invariabele.
- Of de eigenaar Teams/Enterprise heeft; zonder dat zijn «Team marketplaces» niet beschikbaar (D8).
- Of bestaande Cursor-koppelingen precies de gedocumenteerde terugkeeradressen gebruiken (met de vlag aan worden andere geweigerd).
