> 🌐 **Taal:** [Українська](2026-12-02-%D0%A5%D0%9C%D0%90%D0%A0%D0%90-002-%D0%96%D0%A3%D0%A0%D0%9D%D0%90%D0%9B-%D0%9F%D0%A0%D0%9E%D0%94%D0%9E%D0%92%D0%96%D0%95%D0%9D%D0%9D%D0%AF.uk.md) · **Nederlands** | Plan en auditregister: [SLIMME-RUIMTE-CLOUD-PLAN-EN-AUDIT.nl.md](../cloud/SLIMME-RUIMTE-CLOUD-PLAN-EN-AUDIT.nl.md)

# Levend voortzettings- en controlepuntenjournaal `CLOUD-002` (opdracht `CLOUD-001`)

Dit document is het **canonieke overdrachtspunt voor elke AI-agent** die taak `CLOUD-002` voortzet na een quotumonderbreking, herstart van de werkomgeving of overdracht tussen uitvoerders.

## 1. Taakpaspoort en protocol voor tussentijdse opslag op GitHub

- **GitHub-opslagplaats**: `Tarasevych/hub`
- **Werktak (enige canonieke tak voor dit werk)**: `feature/cloud-002-20261201-195600`
- **Basisvastlegging (actieve server `20261201-184603`)**: `3ff864c4d1f13228e1174e6c2adb3de201b3f653` (`regelsVersie: "1.8.0"`)
- **Geregistreerde taak**: [`orchestratie/taken/CLOUD-002.json`](../../orchestratie/taken/CLOUD-002.json) *(historische code `CLOUD-001` is bezet door de uitgave van 12.11.2026, daarom is `CLOUD-002` geregistreerd)*
- **Functiedossier**: [`orchestratie/onderwerpen/cloud-slimme-ruimte.json`](../../orchestratie/onderwerpen/cloud-slimme-ruimte.json)
- **Volledig architectuurplan `M1`–`M5` en register met 65 bevindingen**: [`docs/cloud/SLIMME-RUIMTE-CLOUD-PLAN-EN-AUDIT.nl.md`](../cloud/SLIMME-RUIMTE-CLOUD-PLAN-EN-AUDIT.nl.md)

### Verplicht tweestapsprotocol voor elke tussenstap op GitHub (opdracht eigenaar 02.12.2026)

1. **Nooit opnieuw beginnen**: voer eerst `git fetch origin && git status -sb && git log -n 5 --oneline` uit op `feature/cloud-002-20261201-195600` en lees hieronder **«Actief controlepunt»**.
2. **Elke tussenstap vóór én na uitvoering vastleggen en verzenden naar GitHub**:
   - **Vóór aanvang van tussenstap `КТ-N`**: noteer in dit journaal (en de Oekraïense tegenhanger) welke bestanden en functies worden gebouwd, leg dit vast (`git commit`) en verzend naar `origin/feature/cloud-002-20261201-195600`.
   - **Direct na afronding van tussenstap `КТ-N`**: draai typecontroles (`npm run typecheck:server`, `npx tsc --noEmit`), bewakers (`kaart-controle.mjs`, `meldingen-register-controle.mjs`, `l002-audit.mjs`, `pakket-geheimen`) en eenheidstests, markeer `КТ-N` als `AFGEROND`, zet `КТ-(N+1)` op `GESTART`, leg alles vast (`git commit`) en verzend direct naar GitHub (`git push origin feature/cloud-002-20261201-195600`).
3. **Onschendbare grenzen**:
   - Absolute taalwet (`uk` + `nl`, nul Russische alfabetletters, nul russismen, surzjyk, Engelse proza of technisch jargon; nieuwe codenamen uitsluitend in het Nederlands).
   - Raak `deploy/`, `.github/workflows/`, `service-worker.js` en `CSP` niet aan, schrijf nooit naar `voornaamst` of `integratie` en gebruik nooit geforceerd verzenden.

---

## 2. Actief controlepunt (WAAR WE NU ZIJN EN WAT NU WORDT UITGEVOERD)

- **Laatst volledig afgeronde en geverifieerde tussenstap**: **`КТ-8` (`M4b` — 7-groeps Centrum voor externe diensten `Integraties.tsx` met `MerkLogo` en SFTP, 92 officiële CC0-merktekens en 15 UA/BE-domeinen in `src/merk/`, gevoeligheidswaarschuwing en Zaak-delen in `DeelVenster.tsx` + `Gedeeld.tsx`, verwijdering van `window.confirm`/`prompt` in 4 bestanden, vernieuwing `zoek-ui-catalogus.mjs` (`2632` elementen) en `192/192` op Laag 1–2 — `100%` AFGEROND)**.
- **Huidige gestarte tussenstap**: **`КТ-9` (`E2E-B` + `M5` — Aanvaardingslagen 3–4 tot `230/230`, controle in schermloze `Chromium` op 3 schermgroottes × 3 paletten × 2 talen, prestatiemetingen `prestatie-meten`, Klimop-architectuurtoets, `ORCH`/`TRACE-001`, volledige bouw `npm run build` en eindverslag met 23 punten)** — **GESTART**.

### Wat er in `КТ-9` (`E2E-B` + `M5`) wordt uitgevoerd — exacte instructie bij onderbreking

1. **Aanvaardingssuites Laag 3 en Laag 4 (`230 / 230`)**:
   - Bouw [`tests/eenheid/cloud-002-aanvaarding-laag3.test.ts`](../../tests/eenheid/cloud-002-aanvaarding-laag3.test.ts) (`24` kruisfunctionele ketens `L3-001`..`L3-024`) en [`tests/eenheid/cloud-002-aanvaarding-laag4.test.ts`](../../tests/eenheid/cloud-002-aanvaarding-laag4.test.ts) (`14` realistische levensscenario's voor Oekraïne en België `L4-001`..`L4-014`) zonder enig gebruik van systeemtijdelijke mappen.
   - Draai `node scripts/cloud-002-aanvaarding.mjs` en bewijs **`230 / 230` (`100%`)** geslaagde controles.
2. **Productiebouw, schermloze `Chromium` en prestatiemetingen (`prestatie-meten`)**:
   - Voer `npm run build` uit met alle systeembewakers.
   - Verifieer de gebouwde applicatie tegen een verse PostgreSQL 16 in schermloze `Chromium` op `390×844`, `768×1024` en `1440×900` in lichte en donkere modus en `palet-maquette` in `uk` en `nl` (`scrollWidth <= innerWidth`, toetsenbordnavigatie, `0` consolefouten) en voer herhaalbare prestatiemetingen uit met CPU- en netwerkbeperking.
3. **Klimop-toets, documentatie en `ORCH` / `TRACE-001`-overdracht**:
   - Werk [`docs/cloud/SLIMME-RUIMTE-CLOUD-PLAN-EN-AUDIT.nl.md`](../cloud/SLIMME-RUIMTE-CLOUD-PLAN-EN-AUDIT.nl.md) en `.uk.md` bij met het sluitende bewijs van alle 65 auditbevindingen, de 15-punts Klimop-controle en de prestatiemetingen.
   - Werk [`orchestratie/onderwerpen/cloud-slimme-ruimte.json`](../../orchestratie/onderwerpen/cloud-slimme-ruimte.json) bij, registreer `node scripts/orch.mjs bijdrage --taak CLOUD-002`, stel [`orchestratie/ontwikkelarchieven/CLOUD-002.json`](../../orchestratie/ontwikkelarchieven/CLOUD-002.json) (`TRACE-001`), `ORCH-OVERDRACHT.json` en `TESTRESULTATEN.json` samen, ruim alle tijdelijke werkbestanden op, draai `orch controleer` en `orch versheid --fase overdracht`, leg de eindstand vast en verzend naar GitHub.

---

## 3. Overzicht van reeds voltooide en geverifieerde tussenstappen (`КТ-1` t/m `КТ-8`)

- **`КТ-1` (`M1` + `E2E-A`, vastlegging `abb51449`)**: 16 tabellen in `0349` onder `FORCE RLS`, `MRCF1`-blokversleuteling, bestands- en archiefbeveiliging, gebeurtenissenlogboek, eenheidstests (`31/31`) en 192 aanvaardingscontroles Laag 1–2.
- **`КТ-2` (`M2a`, vastlegging `aed9d055`)**: `backend/cloud-herkenning.ts` en `backend/cloud-zaken.ts` (`100%` geslaagd op Laag 1 en Laag 2).
- **`КТ-3` (`M2b`, vastlegging `7a57a032`)**: `backend/cloud-inkomend.ts` en `backend/cloud-bewerken.ts`.
- **`КТ-4` (`M2c`, vastlegging `6b710f34`)**: `backend/cloud-ai.ts`, `backend/cloud-automatiseringen.ts`, `backend/cloud-zoeken.ts`, `backend/cloud-diensten.ts`, 4 nieuwe MCP-hulpmiddelen en meldingen.
- **`КТ-5` (`M3a`, vastlegging `5de728e4`)**: 18 tabbladen, `CloudZijbalk.tsx`, `WeergaveKiezer.tsx`, `HerkenningEnBelang.tsx`, 6 zones in `Overzicht.tsx`, 8 weergavemodi in `Bestanden.tsx` en 4 nieuwe onderdelen.
- **`КТ-6` (`M3b`, vastlegging `0917c5b7`)**: `CloudBestandWerkbank.tsx` (12 formaatfamilies), `CloudAiPaneel.tsx`, `cloud-vnext-werkbank.css`, `DetailPaneel.tsx` en `cloud-002-m3-werkbank-ai-ui.test.ts` (`3/3`).
- **`КТ-7` (`M4a`, vastlegging `8fb62f6d`)**: `ZaakWerkruimte.tsx`, `Werkruimtes.tsx`, `PostvakIn.tsx` (9 snelle acties), `Zoeken.tsx` (facetfilters), `Vastleggen.tsx` (> 6 MB), `Bron.tsx` en `MailExternOpslaanDialoog.tsx`.
- **`КТ-8` (`M4b`, `100%` AFGEROND)**: Enig merkregister `src/merk/` uitgebreid (`92` officiële CC0-logo's + 15 UA/BE-domeinen), `Integraties.tsx` gekoppeld aan de 7 dienstgroepen met `MerkLogo` en SFTP, `DeelVenster.tsx` en `Gedeeld.tsx` uitgebreid met gevoeligheidswaarschuwing en Zaak-delen, systeempop-ups verwijderd in 4 bestanden, `zoek-ui-catalogus.mjs` vernieuwd (`2632` elementen), `cloud-002-m4-ecosysteem-ui.test.ts` (`4/4`) en **Laag 1 = `96 / 96` (`100%`) + Laag 2 = `96 / 96` (`100%`) — totaal `192 / 192` zonder fouten**.

---

## 4. Routekaart van alle controlepunten (`КТ-1` t/m `КТ-9`)

| Code | Fase | Inhoud en hoofdbestanden | Status |
|---|---|---|---|
| **`КТ-1`** | `M1` + `E2E-A` | 16 tabellen `0349` met `FORCE RLS`, `MRCF1`-versleuteling, bestands- en archiefbeveiliging, gebeurtenissen, taalzuivering server, 192 aanvaardingscontroles Laag 1–2 | **AFGEROND** |
| **`КТ-2`** | `M2a` | Documentherkenning UA/BE, categorieën en 4 urgentieniveaus (`backend/cloud-herkenning.ts`) + serverzijde Zaken (`backend/cloud-zaken.ts`) | **AFGEROND** |
| **`КТ-3`** | `M2b` | Postvak In en inkomende bruggen (`backend/cloud-inkomend.ts`) + bewerken, concepten, `409 VERSIE_CONFLICT`, opmerkingen, `.zip`, `.7z`, `RAW` en mediastromen (`backend/cloud-bewerken.ts`) | **AFGEROND** |
| **`КТ-4`** | `M2c` | Contextuele AI (`backend/cloud-ai.ts`), automatiseringen met proefloop (`backend/cloud-automatiseringen.ts`), facetzoeken (`backend/cloud-zoeken.ts`), 7 dienstgroepen (`backend/cloud-diensten.ts`), routekoppeling in `backend/index.ts`, AI-hulpmiddelen en tests `M2` | **AFGEROND** |
| **`КТ-5`** | `M3a` | Additieve navigatie van 11 onderdelen, inklapbare `CloudZijbalk.tsx` (8 filters), slim `Overzicht.tsx` (6 zones), 8 weergavemodi `WeergaveKiezer.tsx` + `Bestanden.tsx` en `HerkenningEnBelang.tsx` | **AFGEROND** |
| **`КТ-6`** | `M3b` | Universele bestandswerkbank `CloudBestandWerkbank.tsx` (12 formaatfamilies, ingebouwde bewerkers, automatisch opslaan, versievervanging, opmerkingen) + `CloudAiPaneel.tsx` en `DetailPaneel.tsx` + `cloud-vnext-werkbank.css` + tests `M3` | **AFGEROND** |
| **`КТ-7`** | `M4a` | Zaakwerkruimte `ZaakWerkruimte.tsx` + `Werkruimtes.tsx`, `PostvakIn.tsx` (9 snelle acties) + `Vastleggen.tsx`, `Bron.tsx` schrijfacties, facetzoeken `Zoeken.tsx` en e-mailbrug `MailExternOpslaanDialoog.tsx` | **AFGEROND** |
| **`КТ-8`** | `M4b` | 7-groeps Centrum voor externe diensten met `MerkLogo`, `DeelVenster.tsx` (gevoeligheidswaarschuwing en Zaak-delen), vervanging systeempop-ups, bijwerking `zoek-ui-catalogus.mjs` en tests `M4` (`192/192`) | **AFGEROND** |
| **`КТ-9`** | `E2E-B` + `M5` | Aanvaardingslagen 3–4 (tot 230 controles), `100%` groen resultaat, controle in schermloze `Chromium` (`390px`/`768px`/`1440px`, licht/donker/Maquette, `uk`/`nl`, toetsenbord), prestatiemetingen, Klimop-toets, `TRACE-001` en eindverslag (23 punten) | **GESTART** |
