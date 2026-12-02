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

- **Laatst volledig afgeronde en geverifieerde tussenstap**: **`КТ-7` (`M4a` — Zaakwerkruimte `ZaakWerkruimte.tsx` + `Werkruimtes.tsx`, `PostvakIn.tsx` met 9 snelle acties, facetzoeken `Zoeken.tsx`, `Vastleggen.tsx` boven 6 MB, schrijfhandelingen in `Bron.tsx` en e-mailbrug `MailExternOpslaanDialoog.tsx` — `100%` AFGEROND)**.
- **Huidige gestarte tussenstap**: **`КТ-8` (`M4b` — 7-groeps Centrum voor externe diensten `Integraties.tsx` met `MerkLogo` en SFTP, merktekens `src/merk/`, gevoeligheidswaarschuwing en Zaak-delen in `DeelVenster.tsx` + `Gedeeld.tsx`, verwijdering van `window.confirm`/`prompt` in 4 bestanden, vernieuwing `zoek-ui-catalogus.mjs` en `192/192` op Laag 1–2)** — **GESTART**.

### Wat er in `КТ-8` (`M4b`) wordt gebouwd — exacte instructie bij onderbreking

1. **Enig merkregister `src/merk/` (`L1-091`, `L2-092`)**:
   - Voeg de 7 internationale merken uit CC0-pakketten (`protondrive`, `synology`, `backblaze`, `libreoffice`, `onlyoffice`, `adobe`, `canva`) toe aan `KEUZE` in `scripts/merk-officieel-maken.mjs` en `OFFICIEEL_NAMEN` in `src/merk/merk-galerij.ts` (zonder wijziging van `AFWEZIG`), voeg de 15 domeinen van Oekraïense en Belgische diensten toe aan `MERK_DOMEIN` in `shared/merk-domeinen.ts` en draai `node scripts/merk-officieel-maken.mjs`.
2. **Centrum voor externe diensten `src/cloud-vnext/onderdelen/Integraties.tsx` (`L1-087`)**:
   - Koppel de 7-groeps catalogus `/api/owner/cloud/vnext/diensten` met 8 eerlijke statusvelden per dienst via `MerkLogo`, SFTP-verbinding met verplichte `hostKeyFingerprint`, documentinvoer UA/BE en sleutelopslag Monobank / Nova Poshta, met behoud van `export function SleutelsChecklist`.
3. **Gevoeligheidswaarschuwing en Zaak-delen in `DeelVenster.tsx` en `Gedeeld.tsx` (`L1-089`, `L2-068`)**:
   - Toon `gevoeligWaarschuwing` met éénklik-beveiligingsprofiel (`7d` + `bekijken` + wachtwoord) en ondersteun het delen van een `zaak`.
4. **Volledige vervanging van `window.confirm` / `window.prompt` in 4 bestanden (`L2-083`)**:
   - Vervang systeempop-ups door ingebouwde bevestigings- en invoervelden in `src/DriveBrowser.tsx`, `src/CloudFunctioneelWeergave.tsx`, `src/cloud/CloudBeheerM6.tsx` en `src/cloud/CloudVerbindingCentrum.tsx`.
5. **Bijwerking van `scripts/zoek-ui-catalogus.mjs` (`L1-092`, `L2-096`)**:
   - Registreer `Automatiseringen`, `Activiteit`, `Instellingen` en `AiRuimte` in `PLEKKEN`, genereer `shared/zoek-ui-knoppen.generated.ts`, voeg `tests/eenheid/cloud-002-m4-ecosysteem-ui.test.ts` toe en bewijs **`192/192`** op Laag 1–2.

---

## 3. Overzicht van reeds voltooide en geverifieerde tussenstappen (`КТ-1` t/m `КТ-7`)

- **`КТ-1` (`M1` + `E2E-A`, vastlegging `abb51449`)**: 16 tabellen in `0349` onder `FORCE RLS`, `MRCF1`-blokversleuteling, bestands- en archiefbeveiliging, gebeurtenissenlogboek, eenheidstests (`31/31`) en 192 aanvaardingscontroles Laag 1–2.
- **`КТ-2` (`M2a`, vastlegging `aed9d055`)**: `backend/cloud-herkenning.ts` en `backend/cloud-zaken.ts` (`100%` geslaagd op Laag 1 en Laag 2).
- **`КТ-3` (`M2b`, vastlegging `7a57a032`)**: `backend/cloud-inkomend.ts` en `backend/cloud-bewerken.ts`.
- **`КТ-4` (`M2c`, vastlegging `6b710f34`)**: `backend/cloud-ai.ts`, `backend/cloud-automatiseringen.ts`, `backend/cloud-zoeken.ts`, `backend/cloud-diensten.ts`, 4 nieuwe MCP-hulpmiddelen en meldingen.
- **`КТ-5` (`M3a`, vastlegging `5de728e4`)**: 18 tabbladen, `CloudZijbalk.tsx`, `WeergaveKiezer.tsx`, `HerkenningEnBelang.tsx`, 6 zones in `Overzicht.tsx`, 8 weergavemodi in `Bestanden.tsx` en 4 nieuwe onderdelen.
- **`КТ-6` (`M3b`, vastlegging `0917c5b7`)**: `CloudBestandWerkbank.tsx` (12 formaatfamilies), `CloudAiPaneel.tsx`, `cloud-vnext-werkbank.css`, `DetailPaneel.tsx` en `cloud-002-m3-werkbank-ai-ui.test.ts` (`3/3`).
- **`КТ-7` (`M4a`, `100%` AFGEROND)**: `ZaakWerkruimte.tsx`, `Werkruimtes.tsx`, `PostvakIn.tsx` (9 snelle acties), `Zoeken.tsx` (facetfilters), `Vastleggen.tsx` (`voegUploadToe` boven 6 MB), `Bron.tsx` (`upload`/`hernoem`/`verplaats` via `BronLaag`) en `MailExternOpslaanDialoog.tsx` (rechtstreeks naar Mijn Ruimte Cloud / Zaak); Laag 1 gestegen naar **`92/96`**, Laag 2 naar **`93/96`**.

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
| **`КТ-8`** | `M4b` | 7-groeps Centrum voor externe diensten met `MerkLogo`, `DeelVenster.tsx` (gevoeligheidswaarschuwing en Zaak-delen), vervanging systeempop-ups, bijwerking `zoek-ui-catalogus.mjs` en tests `M4` (`192/192`) | **GESTART** |
| **`КТ-9`** | `E2E-B` + `M5` | Aanvaardingslagen 3–4 (tot 230 controles), `100%` groen resultaat, controle in schermloze `Chromium` (`390px`/`768px`/`1440px`, licht/donker/Maquette, `uk`/`nl`, toetsenbord), prestatiemetingen, Klimop-toets, `TRACE-001` en eindverslag (23 punten) | `GEPLAND` |
