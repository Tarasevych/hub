> 🌐 **Мова / Taal:** [Українська](СТАН.uk.md) · **Nederlands** · [Plan](PLAN.nl.md)

# Stand van het werk: plug-in en koppelaar Cursor

Tak `feature/koppelaar-cursor-20261203-102846` vanaf `1576d1f2` (KOPPELAARS-001).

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
