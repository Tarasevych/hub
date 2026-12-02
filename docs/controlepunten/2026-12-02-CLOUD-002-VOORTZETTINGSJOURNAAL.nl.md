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

- **Laatst volledig afgeronde en geverifieerde tussenstap**: **`КТ-4` (`M2c` — Serverzijde contextuele AI, slimme automatiseringen met `proef`, facetzoeken, 7 dienstgroepen, AI-hulpmiddelen en meldingen; `100%` van alle serveronderdelen `M1`+`M2` AFGEROND)**.
- **Huidige gestarte tussenstap**: **`КТ-5` (`M3a` — Additieve navigatie van 11 onderdelen, taalzuivering van de client, inklapbare `CloudZijbalk.tsx`, slim `Overzicht.tsx` met 6 zones, 8 weergavemodi `WeergaveKiezer.tsx` + `Bestanden.tsx` en `HerkenningEnBelang.tsx`)** — **GESTART**.

### Wat er in `КТ-5` (`M3a`) wordt gebouwd — exacte instructie bij onderbreking

1. **Additieve navigatie van 18 tabbladen (`L1-059`, `L1-060`, `L2-085`)**:
   - Voeg `'assistant', 'automations', 'activity', 'settings'` toe aan `MENU_PAGINAS.cloud` in `shared/menu-model.ts` en `public/canonical-service.js` met Nederlandse paden (`assistent`, `automatiseringen`, `activiteit`, `instellingen`), unieke pictogrammen (`ai-access`, `workflows`, `activity`, `tune`) in `shared/werkblad-register.ts` en `src/menu-voorkeuren.tsx` en tweetalige labels in `src/dienst-tab-labels.ts`.
2. **Eén schil zonder onderschepping van `accounts` en zonder flikkering (`L1-061`, `L2-086`)**:
   - Werk `src/CloudVnextWissel.tsx`, `src/cloud-vnext/cloud-vlag.ts` en `preloadCurrentView` in `src/VerenigdDienstApp.tsx` bij zodat `accounts` binnen `CloudPagina` blijft en er geen verouderd scherm vooraf wordt geladen.
3. **Taalzuivering aan de clientzijde (`L1-065`, `L2-082`)**:
   - Zuiver `src/cloud-vnext/tekst.ts`, `src/CloudFunctioneelWeergave.tsx`, `src/cloud-aanbieder-i18n.ts`, `src/bestand/UniverseelBestandVenster.tsx`, `src/cloud-vnext/**` en `src/cloud/**` van elke `'en'`-tak en elk verboden jargonwoord.
4. **Inklapbare zijbalk en 6 overzichtszones (`L1-062..L1-064`, `L1-067..L1-068`, `L2-094`)**:
   - Bouw `src/cloud-vnext/CloudZijbalk.tsx` (11 secties, 8 snelfilters, sneltoets `[`), breid `src/cloud-vnext/CloudPagina.tsx` uit voor alle 18 tabbladen incl. veilige `HELD_TEKST`-terugval voor Maquette, en bouw de 6 slimme zones in `src/cloud-vnext/onderdelen/Overzicht.tsx` met behoud van `cvn-ov-*`.
5. **8 weergavemodi, herkenningskaart, luie miniaturen en toetsenbordmenu (`L1-066`, `L1-069..L1-072`, `L2-087`, `L2-088`, `L2-093`)**:
   - Bouw `src/cloud-vnext/WeergaveKiezer.tsx` (`groepeerBestanden`), `src/cloud-vnext/HerkenningEnBelang.tsx`, breid `BestandKaart.tsx` uit met `revokeObjectURL`, verbeter het toetsenbordcontextmenu in `Bestanden.tsx` (`getBoundingClientRect` bij `clientX === 0`, pijltjestoetsen en focusherstel) en voeg spatiebalkondersteuning toe in `Recent.tsx`.

---

## 3. Overzicht van reeds voltooide en geverifieerde tussenstappen (`КТ-1` t/m `КТ-4`)

- **`КТ-1` (`M1` + `E2E-A`, vastlegging `abb51449`)**: 16 tabellen in `0349` onder `FORCE RLS`, `MRCF1`-blokversleuteling, bestands- en archiefbeveiliging, gebeurtenissenlogboek, eenheidstests (`31/31`) en 192 aanvaardingscontroles Laag 1–2.
- **`КТ-2` (`M2a`, vastlegging `aed9d055`)**: `backend/cloud-herkenning.ts` en `backend/cloud-zaken.ts` (`100%` geslaagd op Laag 1 en Laag 2).
- **`КТ-3` (`M2b`, vastlegging `7a57a032`)**: `backend/cloud-inkomend.ts` (`POST /api/owner/cloud/vnext/inkomend`) en `backend/cloud-bewerken.ts` (`POST /api/owner/cloud/vnext/bewerken`).
- **`КТ-4` (`M2c`, `100%` AFGEROND)**: `backend/cloud-ai.ts`, `backend/cloud-automatiseringen.ts`, `backend/cloud-zoeken.ts`, `backend/cloud-diensten.ts`, 4 nieuwe MCP-hulpmiddelen in `site-hulpmiddelen.ts` + `connector-v2/catalogus.ts`, en `tests/eenheid/cloud-002-m2-slimme-diensten.test.ts` (`9/9`); alle servercontroles `L1-001..L1-058`, `L1-093`, `L1-095`, `L1-096` en `L2-001..L2-067`, `L2-069..L2-081` zijn `100%` geslaagd op PostgreSQL 16.

---

## 4. Routekaart van alle controlepunten (`КТ-1` t/m `КТ-9`)

| Code | Fase | Inhoud en hoofdbestanden | Status |
|---|---|---|---|
| **`КТ-1`** | `M1` + `E2E-A` | 16 tabellen `0349` met `FORCE RLS`, `MRCF1`-versleuteling, bestands- en archiefbeveiliging, gebeurtenissen, taalzuivering server, 192 aanvaardingscontroles Laag 1–2 | **AFGEROND** |
| **`КТ-2`** | `M2a` | Documentherkenning UA/BE, categorieën en 4 urgentieniveaus (`backend/cloud-herkenning.ts`) + serverzijde Zaken (`backend/cloud-zaken.ts`) | **AFGEROND** |
| **`КТ-3`** | `M2b` | Postvak In en inkomende bruggen (`backend/cloud-inkomend.ts`) + bewerken, concepten, `409 VERSIE_CONFLICT`, opmerkingen, `.zip`, `.7z`, `RAW` en mediastromen (`backend/cloud-bewerken.ts`) | **AFGEROND** |
| **`КТ-4`** | `M2c` | Contextuele AI (`backend/cloud-ai.ts`), automatiseringen met proefloop (`backend/cloud-automatiseringen.ts`), facetzoeken (`backend/cloud-zoeken.ts`), 7 dienstgroepen (`backend/cloud-diensten.ts`), routekoppeling in `backend/index.ts`, AI-hulpmiddelen en tests `M2` | **AFGEROND** |
| **`КТ-5`** | `M3a` | Additieve navigatie van 11 onderdelen, inklapbare `CloudZijbalk.tsx` (8 filters), slim `Overzicht.tsx` (6 zones), 8 weergavemodi `WeergaveKiezer.tsx` + `Bestanden.tsx` en `HerkenningEnBelang.tsx` | **GESTART** |
| **`КТ-6`** | `M3b` | Universele bestandswerkbank `CloudBestandWerkbank.tsx` (12 formaatfamilies, ingebouwde bewerkers, automatisch opslaan, versievervanging, opmerkingen) + `CloudAiPaneel.tsx` en `AiRuimte.tsx` + tests `M3` | `GEPLAND` |
| **`КТ-7`** | `M4a` | Zaakwerkruimte `ZaakWerkruimte.tsx` + `Werkruimtes.tsx`, `PostvakIn.tsx` (9 snelle acties) + `Vastleggen.tsx`, facetzoeken `Zoeken.tsx` en e-mailbrug `MailExternOpslaanDialoog.tsx` | `GEPLAND` |
| **`КТ-8`** | `M4b` | 7-groeps Centrum voor externe diensten met `MerkLogo`, `Automatiseringen.tsx`, `DeelVenster.tsx` (gevoeligheidswaarschuwing), `Activiteit.tsx`, `Instellingen.tsx`, bijwerking `zoek-ui-catalogus.mjs` en tests `M4` | `GEPLAND` |
| **`КТ-9`** | `E2E-B` + `M5` | Aanvaardingslagen 3–4 (tot 230 controles), `100%` groen resultaat, controle in schermloze `Chromium` (`390px`/`768px`/`1440px`, licht/donker/Maquette, `uk`/`nl`, toetsenbord), prestatiemetingen, Klimop-toets, `TRACE-001` en eindverslag (23 punten) | `GEPLAND` |
