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

- **Laatst volledig afgeronde en geverifieerde tussenstap**: **`КТ-1` (`M1` iteraties 1–2 + `E2E-A` iteraties 1–2)** — **AFGEROND (`100%`)**.
- **Huidige gestarte tussenstap**: **`КТ-2` (`M2a` — Serverzijde documentherkenning UA/BE, categorieën, 4 urgentieniveaus en serverzijde Zaken/Dossiers)** — **GESTART**.

### Wat er in `КТ-2` (`M2a`) wordt gebouwd — exacte instructie bij onderbreking

Boven op de reeds voltooide tabellen in `migrations/0349_slimme_opslag_zaken_ai.sql`, contracten in `shared/cloud-slimme-model.ts` en versleuteling in `backend/cloud-opslag-versleuteling.ts` worden twee servermodules gerealiseerd:

1. **`backend/cloud-herkenning.ts`** — afhandelaar voor `POST /api/owner/cloud/vnext/herkenning` (`verwerkCloudHerkenning`):
   - Ondersteunde acties: `'lees' | 'analyseer' | 'bevestig' | 'wijs-af' | 'wijzig' | 'categorieen-lijst' | 'categorie-bewaar' | 'categorie-verwijder'`.
   - Rechten- en sleutelkluiscontrole via `controleerCloudVerzoekRechten` en `kluisStand` (`423 SLEUTELKLUIS_GESLOTEN`).
   - Deterministische en tekstuele herkenning voor Oekraïne en België: bedragen en valuta (`EUR`, `UAH`, `USD`), `IBAN`-controlegetal (`UA`, `BE`), Belgische gestructureerde mededeling `OGM` (`modulo 97`), Febelfin `CODA 2.x` (128 tekens), `ISO 20022 CAMT.053 XML`, `.p7s`/`.asice`-containers, instellingen in België (`CM`, `MyMinfin`, `My eBox`, `OCMW`, `VDAB`, `DIV`, `bpost`) en Oekraïne (`Дія`, `ПФУ`, `ДПС`, `Monobank`, `Нова пошта`), echte datums en uiterste termijnen (**nooit termijnen verzinnen!**), 8 standaardcategorieën + eigen categorieën in `app.cloud_categorieen`, 4 urgentieniveaus (`dringend`, `belangrijk`, `aandacht`, `gewoon`) met tweetalige `belangRedenen`, duplicaatdetectie op `sha256` en sorteer-/naamvoorstellen in status `'voorstel'` (nooit stilzwijgend verplaatsen of hernoemen zonder bevestiging).
2. **`backend/cloud-zaken.ts`** — afhandelaar voor `POST /api/owner/cloud/vnext/zaken` (`verwerkCloudZaken`):
   - Ondersteunde acties: `'lijst' | 'detail' | 'nieuw' | 'wijzig' | 'archiveer' | 'koppel' | 'ontkoppel' | 'termijn-bewaar' | 'termijn-afvinken' | 'betaling-bewaar' | 'notitie-bewaar' | 'lid-bewaar' | 'lid-verwijder' | 'ai-samenvatting-bewaar' | 'maak-agenda-herinnering'`.
   - Opslag in `app.cloud_dossiers`, `app.cloud_zaak_koppelingen`, `app.cloud_zaak_termijnen`, `app.cloud_zaak_betalingen`, `app.cloud_zaak_notities` en `app.cloud_zaak_leden` onder `FORCE RLS` met veldversleuteling via `verzegelCloudVeld` / `ontzegelCloudVeld`, achterwaartse compatibiliteit met `cloud_workspaces_v1` en ontdubbelde agendaherinneringen in `onze-agenda`.
3. **Bijbehorende registraties**: tweetalige actiecodes in `shared/beheer-journaal.ts` (categorie `'cloud'`, geen `'overig'`) en bijwerking van `tests/eenheid/tech-ruimte-pagina-20261020.test.ts`.

---

## 3. Overzicht van reeds voltooide onderdelen (`КТ-1`)

- **Gedeelde contracten (`shared/`)**: `cloud-slimme-model.ts`, `cloud-externe-catalogus.ts` (59 diensten in 7 groepen), `vlaggen.ts` (`cloud-slimme-ruimte-v1`), `sleutelkluis.ts`, `account-wissen.ts`, `bestandsformaten.ts`, `zoek-formaten.ts`, `beheer-journaal.ts`.
- **Databasemigratie (`migrations/`)**: `0349_slimme_opslag_zaken_ai.sql` (16 tabellen onder `ENABLE + FORCE ROW LEVEL SECURITY`) en `rechten.sql`.
- **Versleuteling, beveiliging en gebeurtenissen (`backend/`)**: `cloud-opslag-versleuteling.ts` (`MRCF1`), `cloud-beveiliging.ts` (magische bytes, archiefbommen, gevoelige gegevens, `nosniff`), `cloud-gebeurtenissen.ts`, bijwerking en taalzuivering van 40+ servermodules.
- **Eenheids- en aanvaardingstests (`tests/` en `scripts/`)**: `cloud-002-m1-opslag-beveiliging.test.ts` (`31/31` geslaagd op PostgreSQL), `scripts/cloud-002-aanvaarding.mjs`, `cloud-002-aanvaarding-laag1.test.ts` (`96` controles) en `cloud-002-aanvaarding-laag2.test.ts` (`96` controles).

---

## 4. Routekaart van alle controlepunten (`КТ-1` t/m `КТ-9`)

| Code | Fase | Inhoud en hoofdbestanden | Status |
|---|---|---|---|
| **`КТ-1`** | `M1` + `E2E-A` | 16 tabellen `0349` met `FORCE RLS`, `MRCF1`-versleuteling, bestands- en archiefbeveiliging, gebeurtenissen, taalzuivering server, 192 aanvaardingscontroles Laag 1–2 | **AFGEROND** |
| **`КТ-2`** | `M2a` | Documentherkenning UA/BE, categorieën en 4 urgentieniveaus (`backend/cloud-herkenning.ts`) + serverzijde Zaken (`backend/cloud-zaken.ts`) | **GESTART** |
| **`КТ-3`** | `M2b` | Postvak In en inkomende bruggen (`backend/cloud-inkomend.ts`) + bewerken, concepten, `409 VERSIE_CONFLICT`, opmerkingen, `.zip`, `.7z`, `RAW` en mediastromen (`backend/cloud-bewerken.ts`) | `GEPLAND` |
| **`КТ-4`** | `M2c` | Contextuele AI (`backend/cloud-ai.ts`), automatiseringen met proefloop (`backend/cloud-automatiseringen.ts`), facetzoeken (`backend/cloud-zoeken.ts`), 7 dienstgroepen (`backend/cloud-diensten.ts`), routekoppeling in `backend/index.ts`, AI-hulpmiddelen en tests `M2` | `GEPLAND` |
| **`КТ-5`** | `M3a` | Additieve navigatie van 11 onderdelen, inklapbare `CloudZijbalk.tsx` (8 filters), slim `Overzicht.tsx` (6 zones), 8 weergavemodi `WeergaveKiezer.tsx` + `Bestanden.tsx` en `HerkenningEnBelang.tsx` | `GEPLAND` |
| **`КТ-6`** | `M3b` | Universele bestandswerkbank `CloudBestandWerkbank.tsx` (12 formaatfamilies, ingebouwde bewerkers, automatisch opslaan, versievervanging, opmerkingen) + `CloudAiPaneel.tsx` en `AiRuimte.tsx` + tests `M3` | `GEPLAND` |
| **`КТ-7`** | `M4a` | Zaakwerkruimte `ZaakWerkruimte.tsx` + `Werkruimtes.tsx`, `PostvakIn.tsx` (9 snelle acties) + `Vastleggen.tsx`, facetzoeken `Zoeken.tsx` en e-mailbrug `MailExternOpslaanDialoog.tsx` | `GEPLAND` |
| **`КТ-8`** | `M4b` | 7-groeps Centrum voor externe diensten met `MerkLogo`, `Automatiseringen.tsx`, `DeelVenster.tsx` (gevoeligheidswaarschuwing), `Activiteit.tsx`, `Instellingen.tsx`, bijwerking `zoek-ui-catalogus.mjs` en tests `M4` | `GEPLAND` |
| **`КТ-9`** | `E2E-B` + `M5` | Aanvaardingslagen 3–4 (tot 230 controles), `100%` groen resultaat, controle in schermloze `Chromium` (`390px`/`768px`/`1440px`, licht/donker/Maquette, `uk`/`nl`, toetsenbord), prestatiemetingen, Klimop-toets, `TRACE-001` en eindverslag (23 punten) | `GEPLAND` |
