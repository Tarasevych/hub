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
| 2.1 IDNA 2008-kern | `shared/domein-idna.ts`, `tests/eenheid/domein-001-idna.test.ts` | klaar, 81/81 controles geslaagd |
| 2.2 Model van modi A/B/C | `shared/eigen-domeinen-model.ts`, `tests/eenheid/domein-001-model.test.ts` | klaar, 38/38 controles geslaagd |
| 2.3 Toegangspoort | `server/platform/eigen-domein-poort.ts`, `server/start.ts`, `tests/eenheid/domein-001-poort.test.ts` | klaar achter de vlag, 38/38 controles geslaagd |
| 2.4 Routering in de client | `public/canonical-service.js`, `index.html`, `server/platform/onbekend-pad.ts` | nog niet begonnen |
| 2.5 Domeinkaart met `LISTEN/NOTIFY` | `server/start.ts` | nog niet begonnen |
| 2.6 Uitrol | `deploy/installeer-app.sh`, `deploy/mijn-ruimte-domein-controle.service` + `.timer` | nog niet begonnen |

### 4.1. Deel 2.1 — wat gedaan en gecontroleerd is

- Module `shared/domein-idna.ts`: normalisatie NFC, kleine letters, ideografische punten, eigen Punycode-omzetter in twee richtingen (RFC 3492), weigering `DOMEIN_GEMENGD_SCHRIFT` met posities van verdachte tekens, verbod op `tarasevych.com`, EAI-e-mailadres met SMTPUTF8-vlag.
- Gecontroleerd: `node scripts/eenheidstests.mjs domein-001-idna.test.ts` — 81/81. Referentie is de ingebouwde Node-functie `url.domainToASCII`.
- Gecontroleerd: `node scripts/klant-servergrens-controle.mjs` — in orde; aparte strikte typecontrole van de module — zonder fouten.
- Grens: de volledige UTS #46-tabellen zijn niet ingebouwd. Alleen letters, tekens, cijfers en koppelteken mogen, dus de module is strenger dan UTS #46.
- Onnauwkeurigheid in het plan: paragraaf 8.2 noemt voor «пошта» de waarde `xn--80a1acny`. Juist is `xn--80a1acn3a`, en de test controleert precies die waarde.
- De module is nog nergens aangesloten. `shared/app-domein.ts` en `backend/mail-afzender-bronnen.ts` zijn nog niet gewijzigd.

### 4.2. Deel 2.2 — wat gedaan en gecontroleerd is

- Module `shared/eigen-domeinen-model.ts`: kant-en-klare taalsets `uk` en `nl` (subdomeinen van diensten en woorden voor tabbladen), opbouw van de kaart `bouwDomeinKaart` uit rijen van `app.eigen_domeinen` en `app.eigen_domein_routes`, herkenning van een adres `herkenAdres` voor de modi A, B en C, terugweg `adresVoor`, veilige body van `/__domein-kaart.js` (`domeinKaartScript`).
- Afspraak: `tab_aliassen` in de database heeft de vorm `{ tabblad-id: eigen woord }`, bijvoorbeeld `{ "inbox": "головні" }`. De migratie legt dat niet vast, dus de afspraak geldt vanuit deze module.
- De Nederlandse `TAB_SLUG`-segmenten blijven geldige synoniemen. De test haalt ze rechtstreeks uit `public/canonical-service.js`, zonder kopie.
- Gecontroleerd: `node scripts/eenheidstests.mjs domein-001-model.test.ts` — 38/38; aparte strikte typecontrole van de module — zonder fouten.
- De woorden in de sets zijn een voorstel. De eigenaar moet de definitieve woorden goedkeuren.
- De module is nog nergens aangesloten.

### 4.3. Deel 2.3 — wat gedaan en gecontroleerd is

- Module `server/platform/eigen-domein-poort.ts`: geheugenregister van actieve domeinen (`EigenDomeinRegister`), limiet op nieuwe hosts (`UitgifteLimiet`: 10 per uur per gebruiker, 60 per server), beslissing `tlsToestaanBeslissing`, beleidstekst `mtaStsBeleid` (RFC 8461, zonder doorverwijzing), antwoorden `eigenDomeinAntwoord` en `standaardKaartAntwoord`.
- `tls-toestaan` laat alleen een socket vanaf 127.0.0.1, ::1 of ::ffff:127.0.0.1 door (een leeg adres telt niet), zonder tunnelkoppen `cf-connecting-ip`, `cf-ray`, `x-forwarded-for`, `cf-ipcountry`, `cdn-loop`, met `Host` 127.0.0.1:8080 of localhost:8080, en alleen voor een host van een actief domein met bevestigde TXT.
- `server/start.ts`: drie kleine invoegingen. Het pad `tls-toestaan` wordt alleen met de vlag aan onderschept. Een eigen domein krijgt alleen `mta-sts.txt` en `/__domein-kaart.js`, al het andere krijgt zoals voorheen 421. Op `*.tarasevych.com` levert `/__domein-kaart.js` een leeg commentaar `/* standaard */`.
- De vlag in `server/start.ts` staat voorlopig altijd uit (`eigenDomeinenVlagAan = false`). Het register blijft leeg tot deel 2.5 de database leest. Op de productieserver verandert dus niets, behalve het nieuwe pad `/__domein-kaart.js` met een leeg commentaar.
- Gecontroleerd: `domein-001-poort.test.ts` — 38/38; `npm run typecheck:server` — zonder fouten; `node scripts/build-server.mjs` — bundel gebouwd; bewakers `kaart-controle`, `stap-op-register-controle`, `meldingen-register-controle`, `plaatsing-controle`, `hulp-vraagtekens-controle`, `l002-audit`, `klant-servergrens-controle` — zonder fouten.
- Bestaande eenheidstests die `server/start.ts` lezen en geen database nodig hebben, geven hetzelfde resultaat als op de vorige commit. Tests die een database nodig hebben (`DATABASE_URL`), zijn hier niet gedraaid.
- Nog niet gecontroleerd: een echt Caddy-verzoek naar `tls-toestaan` en een echt certificaat. Dat kan alleen op een server met Caddy.

## 5. Waar we gebleven zijn / Volgende stap

- Gebleven: delen 2.1, 2.2 en 2.3 zijn af en staan op GitHub.
- Volgende stap: deel 2.5, de vlag en actieve domeinen uit de database in `EigenDomeinRegister` lezen onder de systeemrol, verversen via `LISTEN/NOTIFY` met een reserve-herlezing elke minuut (voorbeeld: `backend/mail-utf8-terugval-vlag.ts`). Daarna deel 2.4: `/__domein-kaart.js` aansluiten in `index.html` en `public/canonical-service.js`.
