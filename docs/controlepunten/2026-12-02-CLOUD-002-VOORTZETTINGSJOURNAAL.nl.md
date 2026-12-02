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

- **Laatst volledig afgeronde en geverifieerde tussenstap**: **`КТ-2` (`M2a` — Serverzijde documentherkenning UA/BE, categorieën, 4 urgentieniveaus en serverzijde Zaken/Dossiers)** — **AFGEROND (`100%`)**.
- **Huidige gestarte tussenstap**: **`КТ-3` (`M2b` — Serverzijde Postvak In en werkbank voor bewerken, concepten, opmerkingen, archieven, RAW en mediastromen)** — **GESTART**.

### Wat er in `КТ-3` (`M2b`) wordt gebouwd — exacte instructie bij onderbreking

In `КТ-3` worden twee nieuwe servermodules gerealiseerd en gekoppeld binnen `ladePoort('cloud', ...)` in `backend/index.ts`:

1. **`backend/cloud-inkomend.ts`** — afhandelaar voor `POST /api/owner/cloud/vnext/inkomend` (`cloudInkomendRoutes`):
   - Tabel: `app.cloud_inkomend` onder `FORCE RLS` per `(lade.userId, lade.ruimte)`.
   - Ondersteunde acties: `'lijst'` (zonder afkap op de eerste 200 algemene bestanden zodat ook het 251e nieuwe item zichtbaar blijft — `L2-089`), `'uit-mail' | 'uit-github' | 'uit-apparaat' | 'uit-externe-dienst'` (altijd via `schrijfBestandBufferInLade` met een volledige 64-teken `sha256` — `L2-056`) en alle 9 snelle verwerkingsacties: `'plaats-in-zaak'`, `'bewaar-in-map'`, `'maak-taak'`, `'maak-herinnering'`, `'maak-mail-concept'` (**uitsluitend concept, nooit automatisch verzenden!** — `L1-041`), `'voeg-samen'`, `'stel-uit'`, `'archiveer'` en `'verwijder'`.
2. **`backend/cloud-bewerken.ts`** — afhandelaar voor `POST /api/owner/cloud/vnext/bewerken` (`cloudBewerkenRoutes`):
   - Controle op gesloten sleutelkluis (`423 SLEUTELKLUIS_GESLOTEN` — `L2-002`).
   - `'lees'`, `'concept-bewaar'`, `'concept-verwerp'` (aparte verzegelde conceptrij in `app.cloud_versies WHERE is_concept = true`) en `'opslaan'` met `verwachteSha256` → **`409 VERSIE_CONFLICT`** bij gelijktijdige wijziging zonder verlies van nieuwe versie of concept (`L2-043`, max 20 versies `L2-044`).
   - Opmerkingen per pagina en regel in `app.cloud_opmerkingen`: `'opmerkingen-lijst' | 'opmerking-bewaar' | 'opmerking-oplossen' | 'opmerking-verwijder'` met afwijzing van ongeldige ankers, lege of `> 4000` tekens tekst en ontsmetting van HTML (`L2-045`).
   - `'inpakken'` naar `.zip` (weigert vreemde of verwijderde bestanden in de prullenbak — `L2-036`) en `'zevenzip-info'` voor `.7z` met eerlijke tweetalige uitleg (`L1-044`).
   - `'raw-info'` voor `.dng`/RAW met grensveilige `TIFF/EXIF`-ontleding en ingesloten JPEG-voorvertoning (`L1-045`, `L2-047`), `'media-deel'` voor stromend lezen van grote mediabestanden `> 32 MB` (`L1-046`, `L2-046`) en `'editor-config'`.

---

## 3. Overzicht van reeds voltooide en geverifieerde tussenstappen (`КТ-1` en `КТ-2`)

- **`КТ-1` (`M1` + `E2E-A`, vastlegging `abb51449`)**: 16 tabellen in `0349_slimme_opslag_zaken_ai.sql` onder `FORCE RLS`, `MRCF1`-blokversleuteling, bestands- en archiefbeveiliging, gebeurtenissenlogboek, taalzuivering van 40+ servermodules, eenheidstest `cloud-002-m1-opslag-beveiliging.test.ts` (`31/31`) en 192 aanvaardingscontroles voor Laag 1–2.
- **`КТ-2` (`M2a`, `100%` AFGEROND)**:
  - `backend/cloud-herkenning.ts` (`POST /api/owner/cloud/vnext/herkenning`): herkenning voor Oekraïne en België (`IBAN` ISO 13616, Belgische `OGM` modulo 97 inclusief randgeval `0 -> 97`, `CAMT.053 XML`, Febelfin `CODA 2.x`, `.p7s` CMS-handtekening, 8 standaardcategorieën + eigen categorieën, 4 urgentieniveaus met tweetalige `belangRedenen`, duplicaatdetectie en strikt verbod op verzonnen datums).
  - `backend/cloud-zaken.ts` (`POST /api/owner/cloud/vnext/zaken`): volledige serverzijde Zaken met `cloud_workspaces_v1`-compatibiliteit, kruisdienstkoppelingen met `prive ↔ technisch`-isolatie, termijnen, betalingen, verzegelde notities, gecontroleerde AI-samenvattingen, leden en idempotente agendaherinneringen.
  - Geverifieerde controles: `L1-023..L1-038` (`16/16`), `L1-095..L1-096` (`2/2`), `L2-007..L2-010` (`4/4`), `L2-049..L2-055` (`7/7`), `tech-ruimte-pagina-20261020` (`57/57`), `typecheck:server` (`0`), `meldingen-register-controle` (`0`).

---

## 4. Routekaart van alle controlepunten (`КТ-1` t/m `КТ-9`)

| Code | Fase | Inhoud en hoofdbestanden | Status |
|---|---|---|---|
| **`КТ-1`** | `M1` + `E2E-A` | 16 tabellen `0349` met `FORCE RLS`, `MRCF1`-versleuteling, bestands- en archiefbeveiliging, gebeurtenissen, taalzuivering server, 192 aanvaardingscontroles Laag 1–2 | **AFGEROND** |
| **`КТ-2`** | `M2a` | Documentherkenning UA/BE, categorieën en 4 urgentieniveaus (`backend/cloud-herkenning.ts`) + serverzijde Zaken (`backend/cloud-zaken.ts`) | **AFGEROND** |
| **`КТ-3`** | `M2b` | Postvak In en inkomende bruggen (`backend/cloud-inkomend.ts`) + bewerken, concepten, `409 VERSIE_CONFLICT`, opmerkingen, `.zip`, `.7z`, `RAW` en mediastromen (`backend/cloud-bewerken.ts`) | **GESTART** |
| **`КТ-4`** | `M2c` | Contextuele AI (`backend/cloud-ai.ts`), automatiseringen met proefloop (`backend/cloud-automatiseringen.ts`), facetzoeken (`backend/cloud-zoeken.ts`), 7 dienstgroepen (`backend/cloud-diensten.ts`), routekoppeling in `backend/index.ts`, AI-hulpmiddelen en tests `M2` | `GEPLAND` |
| **`КТ-5`** | `M3a` | Additieve navigatie van 11 onderdelen, inklapbare `CloudZijbalk.tsx` (8 filters), slim `Overzicht.tsx` (6 zones), 8 weergavemodi `WeergaveKiezer.tsx` + `Bestanden.tsx` en `HerkenningEnBelang.tsx` | `GEPLAND` |
| **`КТ-6`** | `M3b` | Universele bestandswerkbank `CloudBestandWerkbank.tsx` (12 formaatfamilies, ingebouwde bewerkers, automatisch opslaan, versievervanging, opmerkingen) + `CloudAiPaneel.tsx` en `AiRuimte.tsx` + tests `M3` | `GEPLAND` |
| **`КТ-7`** | `M4a` | Zaakwerkruimte `ZaakWerkruimte.tsx` + `Werkruimtes.tsx`, `PostvakIn.tsx` (9 snelle acties) + `Vastleggen.tsx`, facetzoeken `Zoeken.tsx` en e-mailbrug `MailExternOpslaanDialoog.tsx` | `GEPLAND` |
| **`КТ-8`** | `M4b` | 7-groeps Centrum voor externe diensten met `MerkLogo`, `Automatiseringen.tsx`, `DeelVenster.tsx` (gevoeligheidswaarschuwing), `Activiteit.tsx`, `Instellingen.tsx`, bijwerking `zoek-ui-catalogus.mjs` en tests `M4` | `GEPLAND` |
| **`КТ-9`** | `E2E-B` + `M5` | Aanvaardingslagen 3–4 (tot 230 controles), `100%` groen resultaat, controle in schermloze `Chromium` (`390px`/`768px`/`1440px`, licht/donker/Maquette, `uk`/`nl`, toetsenbord), prestatiemetingen, Klimop-toets, `TRACE-001` en eindverslag (23 punten) | `GEPLAND` |
