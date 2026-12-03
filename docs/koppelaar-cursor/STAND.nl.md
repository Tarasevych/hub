> 🌐 **Мова / Taal:** [Українська](СТАН.uk.md) · **Nederlands** · [Plan](PLAN.nl.md)

# Stand van het werk: plug-in en koppelaar Cursor

Tak `feature/koppelaar-cursor-20261203-102846` vanaf `1576d1f2` (KOPPELAARS-001).

## Waar we zijn gebleven
- M1 klaar: Cursor-documentatie (bronnen D1–D15 in [PLAN.nl.md](PLAN.nl.md)), audit, plan.
- M2 klaar: openbare repository `Tarasevych/mijn-ruimte-cursor` (plug-ins `mijn-ruimte` en `mijn-ruimte-sleutel`), manifesten door de officiële Cursor-validator, gitleaks zonder lekken.
- M3 klaar: vlag `koppelaar-cursor-v1` (migratie 0355), strikte OAuth-terugkeeradressen, `tvh_`-sleutel voor cursor, recept, regel «Plug-in Cursor», `deploy/cursor-plugin/`; tests 59/59 (10 op een tijdelijke Postgres 17 met migraties 0001–0355); typecontrole en build — code 0; schermafbeeldingen in `beelden/`; instructie en telefooncontrole.
- Updatepakket gebouwd in `uitvoer/` (buiten git); release vastgelegd in `orchestratie/taken/KOPPELAAR-CURSOR-001.json`.

## Volgende stap
- Release publiceren in GitHub Releases van `Tarasevych/hub` (kant-en-klare opdracht en notities in het uitvoerdersverslag) na bevestiging door de eigenaar; daarna installeert de eigenaar het archief en loopt [ПЕРЕВІРКА-З-ТЕЛЕФОНА.uk.md](ПЕРЕВІРКА-З-ТЕЛЕФОНА.uk.md) door.
- M4 (alleen plan): tweerichtingssamenwerking site → Cursor via Cloud Agents API en webhooks.

## Niet gecontroleerd
- Echte installatie van de plug-in in Cursor, live OAuth-aanmelding en cloudagenten met de plug-invariabele.
- Of de eigenaar Teams/Enterprise heeft; zonder dat zijn «Team marketplaces» niet beschikbaar (D8).
- Of bestaande Cursor-koppelingen precies de gedocumenteerde terugkeeradressen gebruiken (met de vlag aan worden andere geweigerd).
