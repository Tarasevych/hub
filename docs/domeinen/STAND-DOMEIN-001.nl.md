> 🌐 **Taal:** [Українська](СТАН-DOMEIN-001.uk.md) · **Nederlands** | [Plan](PLAN-EIGEN-DOMEINEN-DOMEIN-001.nl.md) · [Documentatie-index](../INDEX.nl.md)

# Stand van `DOMEIN-001` — eigen Latijnse en cyrillische domeinen

Dit document is het enige vertrekpunt om verder te werken. Wie alleen GitHub-toegang heeft, leest eerst dit, daarna het plan, en gaat verder vanaf «Waar we gebleven zijn».

- Tak: `feature/domein-001-20261130-053646`
- Samenvoegverzoek: [nr. 215](https://github.com/Tarasevych/hub/pull/215) (concept, niet samenvoegen zonder akkoord van de eigenaar)
- Basis: geïnstalleerde uitgave `20261129-191312` op commit `be1a04125032`
- Vlag: `eigen-domeinen-v1`, standaard uit (`aan = false`). Alles nieuws werkt alleen met de vlag aan.

## 1. Gecontroleerd op GitHub (30.11.2026, 11:00 Brusselse tijd)

| Commit | Wie | Wat | Stand |
|---|---|---|---|
| `fca28fb4` | antigravity | Fase 0: plan in paar `.uk.md` / `.nl.md`, indexen, dossiers in `orchestratie/` | aanwezig |
| `1869e741` | antigravity | Bijkomende correctie in `tests/eenheid/beveiliging-schakelaars.test.ts` | aanwezig |
| `490129d9` | antigravity | Mijlpaal 1: migraties `0343`–`0346`, `rechten.sql`, vlag, `backend/eigen-domeinen-sleutelkluis.ts` | aanwezig |
| `40ab9160` | antigravity | Versteviging mijlpaal 1: samengestelde vreemde sleutels `(id, user_id, ruimte)`, `CHECK`-beperkingen | aanwezig |

## 2. Wat ontbreekt op GitHub

- **De matrix van end-to-endtests `TEST_INFRA.md` (volgens verslagen 218 scenario's, meer dan 350 kB) staat niet op GitHub.** Niet in de tak, niet in samenvoegverzoek nr. 215, in geen enkel bestand. Waarschijnlijk is ze achtergebleven op de machine van de vorige assistent, die niet meer bereikbaar is. De inhoud wordt hier **niet nagemaakt of verzonnen**. De end-to-endtests van mijlpaal 7 moeten opnieuw worden opgesteld volgens paragraaf 8.2 van het plan.
- Ook de verslagen van de onafhankelijke controleurs (`GATE_STATUS.md`, `progress.md`) ontbreken.
- De in de verslagen genoemde migratieruns op PostgreSQL 18.7 zijn niet met logboeken in de opslagplaats vastgelegd. Beschouw ze als ongecontroleerd tot iemand de run herhaalt.

## 3. Wie deed wat

- **antigravity** (Google Antigravity): fase 0 en mijlpaal 1, commits hierboven. Het werk stopte door een uitgeput tegoed.
- **Grok Bot** (vanaf 30.11.2026): controle van de stand, dit document, mijlpaal 2 in kleine delen. Elk deel gaat meteen naar GitHub.

## 4. Mijlpaal 2 — voortgang

| Deel | Bestanden | Stand |
|---|---|---|
| 2.1 IDNA 2008-kern | `shared/domein-idna.ts`, `tests/eenheid/domein-001-idna.test.ts` | nog niet begonnen |
| 2.2 Model van modi A/B/C | `shared/eigen-domeinen-model.ts`, test | nog niet begonnen |
| 2.3 Toegangspoort | `tls-toestaan`, `mta-sts.txt`, `/__domein-kaart.js` in `server/` | nog niet begonnen |
| 2.4 Routering in de client | `public/canonical-service.js`, `index.html`, `server/platform/onbekend-pad.ts` | nog niet begonnen |
| 2.5 Domeinkaart met `LISTEN/NOTIFY` | `server/start.ts` | nog niet begonnen |
| 2.6 Uitrol | `deploy/installeer-app.sh`, `deploy/mijn-ruimte-domein-controle.service` + `.timer` | nog niet begonnen |

## 5. Waar we gebleven zijn / Volgende stap

- Gebleven: stand gecontroleerd, standdocument aangemaakt.
- Volgende stap: deel 2.1, kern `shared/domein-idna.ts` met eenheidstest.
