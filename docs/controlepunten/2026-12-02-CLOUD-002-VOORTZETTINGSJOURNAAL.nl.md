> 🌐 **Taal:** [Українська](2026-12-02-%D0%A5%D0%9C%D0%90%D0%A0%D0%90-002-%D0%96%D0%A3%D0%A0%D0%9D%D0%90%D0%9B-%D0%9F%D0%A0%D0%9E%D0%94%D0%9E%D0%92%D0%96%D0%95%D0%9D%D0%9D%D0%AF.uk.md) · **Nederlands** | Plan en auditregister: [SLIMME-RUIMTE-CLOUD-PLAN-EN-AUDIT.nl.md](../cloud/SLIMME-RUIMTE-CLOUD-PLAN-EN-AUDIT.nl.md)

# Levend voortzettings-, overdrachts- en controlepuntenjournaal `CLOUD-002` (opdracht `CLOUD-001`)

Dit document bevat het **volledige overdrachtsdossier voor elke AI-agent** die taak `CLOUD-002` voortzet na een quotumonderbreking of sessiewissel: de exacte stand van de code op GitHub, alle besproken ontwerpkeuzes, alle reeds bewezen testresultaten (om dubbel werk uit te sluiten), de volledige specificatie van Laag 4 (`L4-001`..`L4-014`) en de 23 verplichte onderdelen van het eindverslag.

---

## 1. Taakpaspoort en protocol voor directe opslag op GitHub

- **GitHub-opslagplaats**: `Tarasevych/hub`
- **Enige canonieke werktak**: `feature/cloud-002-20261201-195600`
- **Actieve serverbasis (`20261202-142540`)**: `08229f03954266a3d48dc226749d8cea0cd7d43a` (`regelsVersie: "1.8.0"`, samengevoegd met `--no-ff` en `100%` behoud van `SLEUTEL-001`, `AGENTEN-001`, `IDENTITEIT-016` en `GITHUB-001`; oorspronkelijk gestart op `3ff864c4d1f13228e1174e6c2adb3de201b3f653`)
- **Geregistreerde taak**: [`orchestratie/taken/CLOUD-002.json`](../../orchestratie/taken/CLOUD-002.json) *(code `CLOUD-001` is bezet door de uitgave van 12.11.2026)*
- **Uitgavedossier (`TRACE-001`)**: [`orchestratie/ontwikkelarchieven/CLOUD-002.json`](../../orchestratie/ontwikkelarchieven/CLOUD-002.json)
- **Functiedossier**: [`orchestratie/onderwerpen/cloud-slimme-ruimte.json`](../../orchestratie/onderwerpen/cloud-slimme-ruimte.json)
- **Architectuurplan `M1`–`M5` en register met 65 bevindingen**:
  - [`docs/cloud/SLIMME-RUIMTE-CLOUD-PLAN-EN-AUDIT.nl.md`](../cloud/SLIMME-RUIMTE-CLOUD-PLAN-EN-AUDIT.nl.md)
  - [`docs/cloud/РОЗУМНИЙ-ПРОСТІР-ХМАРА-ПЛАН-ТА-АУДИТ.uk.md`](../cloud/%D0%A0%D0%9E%D0%97%D0%A3%D0%9C%D0%9D%D0%98%D0%99-%D0%9F%D0%A0%D0%9E%D0%A1%D0%A2%D0%86%D0%A0-%D0%A5%D0%9C%D0%90%D0%A0%D0%90-%D0%9F%D0%9B%D0%90%D0%9D-%D0%A2%D0%90-%D0%90%D0%A3%D0%94%D0%98%D0%A2.uk.md)

### Onvoorwaardelijke regels bij voortzetting

1. **Nooit opnieuw beginnen of reeds bewezen stappen overdoen**: draai eerst `git fetch origin && git status -sb && git log -n 8 --oneline` op `feature/cloud-002-20261201-195600` en lees secties 2 t/m 5 hieronder.
2. **Elke deelstap onmiddellijk vastleggen en verzenden naar GitHub** (`git commit` + `git push origin feature/cloud-002-20261201-195600`) samen met dit tweetalige journaal.
3. **Grenzen**: Absolute taalwet (`uk` + `nl`), nul kosten (`0 €`), geen geheimen, geen omzeiling van aanmeldcontroles (`Itsme`, `Diia`, `OAuth`, `MFA`), geen enkel gebruik van systeemtijdelijke mappen (bewaker `L2-081` scant ook `tests/eenheid/cloud-002-*.test.ts`!), en raak `deploy/`, `.github/workflows/`, `service-worker.js` en `CSP` nooit aan.

---

## 2. Exact hervatpunt op dit moment (`КТ-9a` actief)

### 2.1. Wat zojuist voltooid, gecontroleerd en naar GitHub verzonden is

1. **`КТ-8` (`M4b`, vastlegging `02d87233`) — `100%` AFGEROND met `192 / 192` op Laag 1 en Laag 2**:
   - Merkregister `src/merk/` uitgebreid met 92 officiële CC0-logo's en 15 domeinen van Oekraïense en Belgische diensten; alle 4 merkbewakers `100%` groen.
   - `Integraties.tsx` (7 dienstgroepen met `MerkLogo` en SFTP), `DeelVenster.tsx`, `Gedeeld.tsx`, 4 bestanden zonder systeempop-ups, `zoek-ui-knoppen.generated.ts` (`2632` elementen) en `cloud-002-m4-ecosysteem-ui.test.ts` (`4/4`) voltooid.
   - **Live bewijs op PostgreSQL 16: `laag 1 = 96 / 96` (`0` fouten) en `laag 2 = 96 / 96` (`0` fouten) — samen `192 / 192` (`100%`)!** Herschrijf niets van `M1`–`M4` of `laag1`/`laag2`.
2. **Kruisfunctionele serverkoppelingen en aanvaardingssuite Laag 3 (`КТ-9a` — in deze vastlegging bewaard)**:
   - [`backend/cloud-bewerken.ts`](../../backend/cloud-bewerken.ts): actie `opslaan` draait direct `analyseerCloudBestand` zodat nieuwe bedragen en kenmerken na bewerking onmiddellijk vindbaar zijn in `/zoeken` (`L3-008`).
   - [`backend/cloud-herkenning.ts`](../../backend/cloud-herkenning.ts), [`shared/meldingen-catalogus.ts`](../../shared/meldingen-catalogus.ts) en [`shared/beheer-journaal.ts`](../../shared/beheer-journaal.ts): ontdubbelde urgente termijnmelding `cloud_termijn_dringend` (`< 48` uur, `L3-016`, `meldingen-register-controle` `OK`) en automatische overdracht van koppeling, termijn, betaling en urgentie naar een Zaak bij `bevestig` (`L3-002`).
   - [`backend/cloud-ai.ts`](../../backend/cloud-ai.ts): `zaakId` neemt zowel gekoppelde bestanden als ontsleutelde Zaak-notities op in de bronmand (`L3-004`) en koppelt gegenereerde bestanden in `maak-bestand` aan de Zaak (`L3-007`). `npm run typecheck:server` = `0`.
   - [`tests/eenheid/cloud-002-aanvaarding-laag3.test.ts`](../../tests/eenheid/cloud-002-aanvaarding-laag3.test.ts) (`24` ketens `L3-001`..`L3-024`) aangemaakt en het formaat van `profiel_id` in `app.tech_profielen` (`tech-${randomBytes(6).toString('hex')}`) gecorrigeerd.

### 2.2. Volgende stappen vanaf dit exacte punt tot `100%` afronding

1. **Deelstap `КТ-9a` afronden (`230 / 230` en direct naar GitHub verzenden)**:
   - Draai `node scripts/cloud-002-aanvaarding.mjs --laag 3` en bevestig **`24 / 24` (`0` fouten)**.
   - Maak [`tests/eenheid/cloud-002-aanvaarding-laag4.test.ts`](../../tests/eenheid/cloud-002-aanvaarding-laag4.test.ts) volgens de 14 realistische scenario's `L4-001`..`L4-014` in Sectie 4 hieronder.
   - Draai de volledige vierlaagse suite `node scripts/cloud-002-aanvaarding.mjs` en bevestig **`230 / 230` (`96 + 96 + 24 + 14`, eindcode `0`)**; leg vast en verzend naar GitHub.
2. **Deelstap `КТ-9b` (`npm run build`, schermloze `Chromium` en `prestatie-meten` → naar GitHub verzenden)**:
   - Draai `npm run build`.
   - Verifieer de gebouwde interface in schermloze `Chromium` tegen een verse PostgreSQL 16 op `390×844`, `768×1024`, `1440×900` in lichte modus, donkere modus en `palet-maquette` in `uk` en `nl` (`scrollWidth <= innerWidth`, toetsenbordnavigatie, `0` consolefouten) en noteer CPU-/netwerkbeperkte prestatiemetingen.
   - Werk `docs/cloud/SLIMME-RUIMTE-CLOUD-PLAN-EN-AUDIT.nl.md` en `.uk.md` bij met het sluitende bewijs van alle 65 punten, de 15-punts Klimop-controle en de prestatiemetingen; verzend naar GitHub.
3. **Deelstap `КТ-9c` (`ORCH` / `TRACE-001`, schone werkboom en eindverslag met 23 punten)**:
   - Werk `orchestratie/onderwerpen/cloud-slimme-ruimte.json` bij, draai `node scripts/orch.mjs bijdrage --taak CLOUD-002`, stel `orchestratie/ontwikkelarchieven/CLOUD-002.json` (`TRACE-001`), `ORCH-OVERDRACHT.json` en `TESTRESULTATEN.json` op, verwijder niet-gevolgde tijdelijke mappen, draai `orch controleer` en `orch versheid --taak CLOUD-002 --fase overdracht`, verzend de eindvastlegging naar GitHub en lever het 23-punts Oekraïense eindverslag op met de voltooiingsmarkering.

---

## 3. Vastgelegde ontwerpkeuzes en reeds bewezen controles (NIET HERHALEN)

- **Reeds bewezen suites**: `tsc --noEmit` (`0`), `typecheck:server` (`0`), Laag 1 (`96/96`), Laag 2 (`96/96`), `m1` (`31/31`), `m3` (`3/3`), `m4` (`4/4`), `cloud-vnext-ui-20261029` (`76/76`), `cloud-vnext-zoek-20261029` (`31/31`), `cloud-vnext-catalogus` (`68/68`), `pakket-geheimen` (`146/146`), 4 merkbewakers (`100%`), `meldingen-register-controle` (`0`), `kaart-controle` (`0`), `kleur-contrast-controle` (`0`).
- **Technische invarianten voor `laag3` en `laag4`**:
  - Geen Russische letters en geen enkel gebruik van systeemtijdelijke paden in `tests/eenheid/cloud-002-*.test.ts` (`L2-079`, `L2-081`); gebruik uitsluitend `/home/antigravity/.gemini/jetski/scratch/teamwork_tmp`.
  - Construeer testsleutels via `nepGeheim('voorvoegsel_', 'deel_', ...)` zodat `pakket-geheimen` groen blijft.
  - Gebruik in `app.tech_profielen` altijd `` `tech-${randomBytes(6).toString('hex')}` `` voor `profiel_id`.

---

## 4. Volledige specificatie van Laag 4 (`tests/eenheid/cloud-002-aanvaarding-laag4.test.ts` — 14 scenario's `L4-001`..`L4-014`)

- **`L4-001` (België · Ziekenfonds `CM / MyCM` — referentiescenario §1)**: brief van `Christelijke Mutualiteit (CM)` met bijbetaling `EUR 84,20`, uiterste datum, `IBAN BE68539007547034` en geldige `OGM +++090/9337/55493+++` → herkenning (`gezondheid`, `dringend` met uitleg) → `bevestig` in Zaak → agendaherinnering → contextuele AI-uitleg in `uk` en antwoordconcept in `nl` als nieuw bestand via `maak-bestand` zonder wijziging van het origineel.
- **`L4-002` (België · Aanslagbiljet `MyMinfin / FOD Financiën` + `CAMT.053` en `CODA`)**: belastingaanslag + `CAMT.053 XML` en `CODA` → Zaak «Belastingen België 2026» → mutatievrije `proef` en automatisering → facetzoeken op instelling en bedragbereik in `EUR`.
- **`L4-003` (België · Wonen, foutieve `OGM` en `RRN`-bescherming)**: energiefactuur met ongeldige `OGM` (`+++090/9337/55494+++` → `OGM_CONTROLEGETAL_ONGELDIG`) en woonstattest met Belgisch `RRN` (`85.07.30-033.28`) → waarschuwing bij betaling in Zaak «Wonen» en `gevoeligWaarschuwing` (`RRN_BE_GEVONDEN`) met wachtwoord + `7d` + `bekijken` bij delen.
- **`L4-004` (België · Eerlijkheid van `Itsme`, `MyHealth`, `My eBox`)**: geen valse `gekoppeld: true` of omzeiling van `Itsme`, tweetalige beperkingen en officiële documentinvoer (`officieel-document-invoer`) met 64-teken `SHA-256` naar een Zaak.
- **`L4-005` (Oekraïne · Overheidsdocumenten, digitale handtekening `.p7s` en `Diia`-invoer)**: document + `.p7s` (`ASN.1 CMS pkcs7-signedData`) via Postvak In → herkenning en `.p7s`-structuurcontrole → `voeg-samen` in Zaak «Documenten Oekraïne» (`overheid`) → notitie en `MRCF1`-opslagbewijs.
- **`L4-006` (Oekraïne · Overeenkomst en factuur met `IBAN UA`, `EDRPOU`, `RNOKPP` en AI-bronuitsluiting)**: conceptovereenkomst zonder einddatum (`uitersteDatum === undefined`) + factuur `18 500,00 UAH` (`IBAN UA213223130000026007233566001`, `EDRPOU 14360570`) + bijlage met `RNOKPP 3124567896` → AI-vraag met `uitgeslotenBronIds` voor de `RNOKPP`-bijlage → fysieke afwezigheid van de uitgesloten bijlage in prompt, antwoord en citaten.
- **`L4-007` (Oekraïne · `Monobank` en `Nova Poshta` met sleutels in `sleutelkluis`)**: persoonlijke sleutels onder `dek1.` (`monobank-verbind`, `novaposhta-verbind`) → invoer van kwitantie en vrachtbrief in Zaak → `423 SLEUTELKLUIS_GESLOTEN` bij vergrendelde kluis en herstel na ontgrendeling.
- **`L4-008` (Ecosysteembrug: Mail + Apparaten + Duplicaatherkenning + Meldingen + Mailconcept)**: urgente factuur uit mailbijlage (`uit-mail`) + foto van apparaat (`uit-apparaat`) → `duplicaatVanId` bij tweede upload → exact één urgente melding `cloud_termijn_dringend` zonder ruis → mailconcept (`verzonden !== true`).
- **`L4-009` (Universele werkbank deel A: PDF, DOCX, XLSX/CSV, PPTX, MD, PNG/SVG en JSON/TS)**: upload, formaatfamilie, automatisch concept, versieverhoging met `409 VERSIE_CONFLICT`-bescherming en pagina-/regelopmerkingen.
- **`L4-010` (Universele werkbank deel B: `RAW .dng`, mediastroom `> 32 MB`, `.zip`/`.7z`/`.tar.gz`, `EPUB` en `3D/CAD .stl/.dxf`)**: `raw-info` met EXIF en ingebedde JPEG, `media-deel` op `33 MiB` `.mp4` zonder `TE_GROOT`, `inpakken` naar `.zip`, `zevenzip-info` op `.7z`, voltekstzoeken in `.epub` en classificatie van `.stl`/`.dxf`.
- **`L4-011` (Ontwikkelscenario: `GitHub ↔ Cloud` + SFTP + Contextuele AI)**: specificatie uit GitHub (`uit-github`) + logbestand van SFTP (`sftp-importeer` met `hostKeyFingerprint`) in Zaak «Project Klimop» (`werk`) → vergelijkende AI-analyse met citaten → eindrapport `.md` in de Zaak.
- **`L4-012` (Volledige reis langs 11 onderdelen, 6 zones van Overzicht, 8 snelle filters en 8 weergavemodi)**: controle van alle 11 secties, 6 overzichtszones, 8 zijbalkfilters (`favorieten`, `archief`, `prullenbak`) en deterministische groepering in alle 8 weergavemodi.
- **`L4-013` (Volledige verdedigingslinie onder belasting)**: twee accounts (`Eigenaar A` met `prive`/`technisch` en `sleutelkluis`, `Gebruiker B` als aanvaller) + vervalste `MZ`-PDF, `../../etc/passwd` in archief, directe query onder `mijnruimte_app` met `FORCE RLS`, vervalste `ownerUserId` en ingetrokken deellink — **100% geweerd**.
- **`L4-014` (Responsiviteit desktop/tablet/telefoon, licht/donker/`Maquette`, toetsenbord en 100% taalpariteit `uk` ↔ `nl`)**: `@media`-regels (`>= 44px`), `palet-maquette` voor alle 18 tabbladen, toetsenbordfocus in `Laag.tsx` en contextmenu, kleurcontrast en volledige taalzuiverheid `uk` ↔ `nl`.

---

## 5. Verplichte 23 onderdelen van het eindverslag aan de eigenaar (§23)

Het eindverslag in zuiver Oekraïens behandelt alle **23 punten** (met `<!-- GOAL_COMPLETE -->` onderaan): 1) primaire audit (65 bevindingen), 2) architectuur en 16 `FORCE RLS`-tabellen, 3) `MRCF1` en `sleutelkluis`, 4) bestands- en archiefbeveiliging, 5) 11 secties, zijbalk en 6 overzichtszones, 6) 8 weergavemodi, 7) universele werkbank voor 12 formaatfamilies, 8) UA/BE-herkenning, 9) 4 urgentieniveaus zonder verzonnen datums, 10) Zaken (`ZaakWerkruimte`), 11) Postvak In met 9 acties, 12) Contextuele AI met `uitgeslotenBronIds`, 13) facetzoeken, 14) 7 dienstgroepen en `src/merk/`, 15) ecosysteembruggen, 16) slimme automatiseringen met `proef`, 17) veilig delen en gevoeligheidswaarschuwingen, 18) `Activiteit` en `Instellingen`, 19) mobiel ontwerp, thema's, toetsenbord en taalwet, 20) vierlaagse aanvaarding (`230/230`), 21) prestatiemetingen, 22) 15-punts Klimop-toets, 23) bestandenoverzicht, `ORCH`/`TRACE-001` en menselijke vervolgstappen.

---

## 6. Routekaart van alle controlepunten (`КТ-1` t/m `КТ-9`)

| Code | Fase | Inhoud | Status op GitHub |
|---|---|---|---|
| **`КТ-1`** | `M1` + `E2E-A` | 16 tabellen `0349` met `FORCE RLS`, `MRCF1`, beveiliging, gebeurtenissen, Laag 1–2 (`abb51449`) | **AFGEROND** |
| **`КТ-2`** | `M2a` | `backend/cloud-herkenning.ts` en `backend/cloud-zaken.ts` (`aed9d055`) | **AFGEROND** |
| **`КТ-3`** | `M2b` | `backend/cloud-inkomend.ts` en `backend/cloud-bewerken.ts` (`7a57a032`) | **AFGEROND** |
| **`КТ-4`** | `M2c` | `cloud-ai.ts`, `cloud-automatiseringen.ts`, `cloud-zoeken.ts`, `cloud-diensten.ts` (`6b710f34`) | **AFGEROND** |
| **`КТ-5`** | `M3a` | 18 tabbladen, `CloudZijbalk.tsx`, `Overzicht.tsx` (6 zones), `Bestanden.tsx` (8 modi) (`5de728e4`) | **AFGEROND** |
| **`КТ-6`** | `M3b` | `CloudBestandWerkbank.tsx` (12 families), `CloudAiPaneel.tsx`, `cloud-vnext-werkbank.css` (`0917c5b7`) | **AFGEROND** |
| **`КТ-7`** | `M4a` | `ZaakWerkruimte.tsx`, `PostvakIn.tsx`, `Zoeken.tsx`, `Vastleggen.tsx`, `Bron.tsx`, `MailExternOpslaanDialoog.tsx` (`8fb62f6d`) | **AFGEROND** |
| **`КТ-8`** | `M4b` | `Integraties.tsx` (7 groepen, `MerkLogo`), `src/merk/`, `DeelVenster.tsx`, `zoek-ui-catalogus` — **`192/192` op Laag 1–2** (`02d87233`) | **AFGEROND** |
| **`КТ-9`** | `E2E-B` + `M5` | Kruisfunctionele serverkoppelingen en `laag3.test.ts` (24 ketens) **reeds op GitHub**; hierna run `laag3` + bouw `laag4.test.ts` (`230/230`), `npm run build`, schermloze `Chromium`, `prestatie-meten`, `ORCH`/`TRACE-001` en 23-punts eindverslag | **ACTIEF (`КТ-9a`)** |
