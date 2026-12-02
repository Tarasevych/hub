> 🌐 **Taal:** [Українська](%D0%A0%D0%9E%D0%97%D0%A3%D0%9C%D0%9D%D0%98%D0%99-%D0%9F%D0%A0%D0%9E%D0%A1%D0%A2%D0%86%D0%A0-%D0%A5%D0%9C%D0%90%D0%A0%D0%90-%D0%9F%D0%9B%D0%90%D0%9D-%D0%A2%D0%90-%D0%90%D0%A3%D0%94%D0%98%D0%A2.uk.md) · **Nederlands** | Levend voortzettingsjournaal: [2026-12-02-CLOUD-002-VOORTZETTINGSJOURNAAL.nl.md](../controlepunten/2026-12-02-CLOUD-002-VOORTZETTINGSJOURNAAL.nl.md)

# Architectuurplan en auditregister `CLOUD-002`: hervorming van Mijn Ruimte Cloud tot slimme digitale werkruimte

- **Dienstadres**: `https://cloud.tarasevych.com/`
- **Werktak**: `feature/cloud-002-20261201-195600`
- **Basisvastlegging (actieve server `20261202-142540`)**: `08229f03954266a3d48dc226749d8cea0cd7d43a` (oorspronkelijk gestart op `3ff864c4d1f13228e1174e6c2adb3de201b3f653`)
- **Taak-ID**: `CLOUD-002` (uitvoering van opdracht `CLOUD-001`; historische code `CLOUD-001` is bezet door de uitgave van 12.11.2026)

---

## 1. Doelarchitectuur en laaggrenzen

### 1.1. Kerngedachte van de slimme werkruimte
`cloud.tarasevych.com` groeit van een gewone bestandsopslag uit tot het centrale werk- en informatiepunt van het hele Mijn Ruimte-ecosysteem. Elk bestand is een rijk object met herkende gegevens, een urgentieniveau op 4 schalen met eerlijke onderbouwing, een levenscategorie, versiegeschiedenis, pagina- of regelgebonden opmerkingen, koppelingen met Zaken, tweerichtingsbruggen naar E-mail, Agenda, GitHub, Apparaten en Meldingen, een Universele bestandswerkbank voor 12 formaatfamilies en een contextbewust AI-paneel met bronnenmandje.

### 1.2. Vier opbouwlagen
1. **Gedeelde contracten (`shared/`)** — zuivere TypeScript-modellen zonder Node.js-afhankelijkheden (`klant-servergrens-controle.mjs`): 11 hoofdonderdelen, 8 snelle filters, 8 weergavemodi, 8+ instelbare categorieën, 4 urgentieniveaus, modellen voor herkenning, Zaken, Postvak In, bewerken en opmerkingen, Contextuele AI, Slimme automatiseringen, Delen, een catalogus van 59 externe diensten in 7 groepen en functievlag `CLOUD_SLIMME_RUIMTE_VLAG = 'cloud-slimme-ruimte-v1'` (`VLAG-001`).
2. **Opslag, cryptografie en database (`migrations/0351_slimme_opslag_zaken_ai.sql` + `backend/cloud-opslag-versleuteling.ts`)** — 16 relationele tabellen in schema `app` met `(user_id, ruimte)` onder afgedwongen `ENABLE + FORCE ROW LEVEL SECURITY`, rechten in `migrations/rechten.sql`, volledige registratie in `LadeUitvoerder` en `shared/account-wissen.ts`, en blokgewijze stroomversleuteling `MRCF1` (`AES-256-GCM` in blokken van `1 MiB` onder een bestandssleutel `FDEK` verpakt met de persoonlijke ruimtesleutel `Sleutelkluis`, bereiklezen in `O(1)` geheugen en een eerlijke `423 SLEUTELKLUIS_GESLOTEN`-respons bij een gesloten kluis).
3. **Slimme serverdiensten en ecosysteembruggen (`backend/cloud-*.ts`)** — eigenaarsroutes onder `POST /api/owner/cloud/vnext/*` binnen `ladePoort('cloud', ownerRequireSession, ...)` met controle van `rejectForeignOwnerUserId`, rechten `'cloud.read' | 'cloud.write'` en registratie in `app.cloud_gebeurtenissen` en `shared/beheer-journaal.ts` zonder categorie `'overig'` (`MELDINGEN-REGISTER-001`).
4. **Clientlaag (`src/cloud-vnext/`, `src/merk/`, `src/MailExternOpslaanDialoog.tsx`)** — volledig binnen het geldende inhoudsbeveiligingsbeleid (`CSP`), zonder wijziging aan `service-worker.js`, zonder `!important`, zonder nieuwe `position: fixed`, zonder harde `#hex`-kleuren (uitsluitend ontwerpvariabelen uit `src/ontwerp/tokens.css`), zonder `innerHTML` en zonder `window.confirm`/`prompt`.

---

## 2. Contracten van de 11 onderdelen en 12 serverroutes

### 2.1. Navigatie en weergave
- **11 hoofdonderdelen**: `overview` (`/overzicht`), `files` (`/bestanden`), `inbox` (`/postvak-in`), `workspaces` (`/werkruimtes` — Zaken), `search` (`/zoeken`), `assistant` (`/assistent` — AI), `accounts` (`/accounts` — Externe diensten), `automations` (`/automatiseringen`), `shared` (`/gedeeld`), `activity` (`/activiteit`), `settings` (`/instellingen`).
- **8 snelle filters**: `'alle' | 'favorieten' | 'recent' | 'archief' | 'inkomend' | 'gedeeld' | 'externe-diensten' | 'prullenbak'`.
- **8 weergavemodi**: `'lijst' | 'raster' | 'galerij' | 'op-datum' | 'op-categorie' | 'op-zaak' | 'op-bron' | 'op-label'`.

### 2.2. Serverroutes `POST /api/owner/cloud/vnext/*`
1. `/overzicht` — slim hoofdscherm met 6 zones + zachte vorm in `ZACHTE_ROUTES`.
2. `/bestanden` — geïndexeerde selectie met filters op categorie, zaak, urgentie, bron, archief en versievervanging `vervangId`.
3. `/herkenning` — documentherkenning voor Oekraïne en België, categoriebeheer en 4 urgentieniveaus.
4. `/zaken` — volledige levenscyclus van Zaken, koppelingen, termijnen, betalingen, notities, leden, AI-samenvatting en agendaherinneringen.
5. `/inkomend` — wachtrij voor inkomend materiaal uit e-mail, downloads, GitHub, apparaten en externe bronnen met 9 verwerkingsacties.
6. `/bewerken` — lezen, automatische concepten, versiecontrole (`409 VERSIE_CONFLICT`), opmerkingen, `.zip` maken (`inpakken`), `.7z`-overzicht, `RAW`-gegevens, mediastukken en editorstatus.
7. `/ai` — contextuele AI met modelkeuze, uitsluitbare bronnen (`uitgeslotenBronIds`), citaten en verplichte bevestiging vóór wijziging van originelen.
8. `/automatiseringen-slim` — begrijpelijke regels met voorwaarden, bevestigingsmodus, geschiedenis en wijzigingsvrije proefloop (`proef`).
9. `/zoeken` — verenigd facetzoeken op inhoud, beeldtekst en alle herkende kenmerken.
10. `/diensten` — 7 groepen externe diensten × 8 eerlijke statusvelden inclusief WebDAV, SFTP met sleutelvingerafdruk en gecontroleerde bronnen voor Oekraïne en België.
11. `/gebeurtenissen` — tijdlijn en ruimte-instellingen.
12. Uitbreiding `bestanden-delen.ts` — waarschuwing voor gevoelige inhoud (`gevoeligWaarschuwing`) vóór het delen.

---

## 3. Samenvattend auditregister van alle 65 bevindingen en hun status

### Deel A. Beveiliging, ruimte-isolatie, cryptografie en taalzuiverheid op de server (`CLD-SEC-001` t/m `CLD-SEC-011`)

| ID | Beschrijving | Locatie | Categorie | Ernst | Status / Tussenstap |
|---|---|---|---|---|---|
| `CLD-SEC-001` | Bestanden op schijf en metadata nog niet versleuteld onder persoonlijke ruimtesleutel `Sleutelkluis` | `shared/sleutelkluis.ts`, `backend/cloud-opslag-versleuteling.ts` | Cryptografie | Kritiek | **OPGELOST (`M1` / `КТ-1`)** |
| `CLD-SEC-002` | Ontbrekende controle van magische bytes en uitvoerbare binaire bestanden bij ontvangst | `backend/cloud-beveiliging.ts` | Bestandsveiligheid | Hoog | **OPGELOST (`M1` / `КТ-1`)** |
| `CLD-SEC-003` | Ontbrekende inkomende stroomcontrole op archiefbommen, padoverschrijding en symbolische koppelingen | `backend/cloud-beveiliging.ts`, `cloud-vnext-bestanden.ts` | Archiefveiligheid | Hoog | **OPGELOST (`M1` / `КТ-1`)** |
| `CLD-SEC-004` | Handelingen in `cloud-vnext` werden nog niet vastgelegd in een gebeurtenissenregister | `backend/cloud-gebeurtenissen.ts` | Waarneembaarheid | Hoog | **OPGELOST (`M1` / `КТ-1`)** |
| `CLD-SEC-005` | Bestanden in de prullenbak (`verwijderdOp`) bleven zichtbaar in zoeken en startblokken | `backend/zoek/bronnen.ts`, `globaal-zoek.ts`, `hub-blok-gegevens.ts` | Prullenbak & privacy | Hoog | **OPGELOST (`M1` / `КТ-1`)** |
| `CLD-SEC-006` | Eerdere bestandsversies gingen verloren bij overdracht van een bevroren technische ruimte | `backend/ruimte-cloud-agenda.ts` | Ruimte-isolatie | Middel | **OPGELOST (`M1` / `КТ-1`)** |
| `CLD-SEC-007` | Gebruik van systeemmap `os.tmpdir()` in achtergrondtaken | `backend/cloud-vnext-taken.ts` | Opslaghygiëne | Middel | **OPGELOST (`M1` / `КТ-1`)** |
| `CLD-SEC-008` | Achtergrondtaken controleerden bevroren ruimte en gesloten `Sleutelkluis` niet | `backend/cloud-vnext-taken.ts` | Taakbeveiliging | Hoog | **OPGELOST (`M1` / `КТ-1`)** |
| `CLD-SEC-009` | Controle op gevoelige gegevens (`IBAN`, `RNOKPP`, `RRN`) vóór het aanmaken van deellinks | `backend/bestanden-delen.ts`, `DeelVenster.tsx` | Deelbeveiliging | Hoog | **Server OPGELOST (`M1`) / Venster in `КТ-8`** |
| `CLD-SEC-010` | `vnext/overzicht` in `ZACHTE_ROUTES` en verplichte controle `rejectForeignOwnerUserId` + `cloud.read` | `backend/ruimte-cloud-agenda.ts`, `cloud-beveiliging.ts` | Rechten & ruimtes | Middel | **OPGELOST (`M1` / `КТ-1`)** |
| `CLD-SEC-011` | Verboden taalcode in tekstherkenning en Engelse commentaren in serverbestanden | `backend/zoek/tekst-extractie.ts`, `backend/cloud-*` | Absolute taalwet | Kritiek | **OPGELOST (`M1` / `КТ-1`)** |

### Deel B. Serverprestaties en slimme deelsystemen (`CLD-BE-001` t/m `CLD-BE-012`)

| ID | Beschrijving | Locatie | Categorie | Ernst | Status / Tussenstap |
|---|---|---|---|---|---|
| `CLD-BE-001` | Inlezen van tot 20.000 rijen in geheugen vervangen door geïndexeerde SQL op `app.cloud_bestanden_meta` | `backend/cloud-vnext-bestanden.ts` | Prestaties | Hoog | **OPGELOST (`M1` / `КТ-1`)** |
| `CLD-BE-002` | Lege `sha256` bij externe import vervangen door echte 64-tekens `SHA-256` | `backend/cloud-vnext-taken.ts`, `cloud-platform.ts` | Gegevensintegriteit | Middel | **OPGELOST (`M1` / `КТ-1`)** |
| `CLD-BE-003` | Rechtstreeks opslaan van e-mailbijlagen in eigen Cloud en Zaken | `backend/cloud-inkomend.ts`, `MailExternOpslaanDialoog.tsx` | Brug E-mail ↔ Cloud | Hoog | Gepland → `КТ-3` / `КТ-7` |
| `CLD-BE-004` | Onmiddellijke aanmelding bij zoekindex na upload, hernoemen en herstel | `backend/zoek/bronnen.ts`, `cloud-vnext-bestanden.ts` | Zoeksnelheid | Middel | **OPGELOST (`M1` / `КТ-1`)** |
| `CLD-BE-005` | Hervatbare stroomoverdracht > 5 MB naar Google Drive | `backend/cloud-vnext-taken.ts` | Externe opslag | Middel | **OPGELOST (`M1` / `КТ-1`)** |
| `CLD-BE-006` | Documentherkenning UA/BE, 8+ categorieën, duplicaten en 4 urgentieniveaus met uitleg | `backend/cloud-herkenning.ts` | Herkenning & urgentie | Kritiek | **GESTART (`КТ-2`)** |
| `CLD-BE-007` | Volwaardig serverdeelsysteem voor Zaken (`dossiers`) | `backend/cloud-zaken.ts` | Zaken | Kritiek | **GESTART (`КТ-2`)** |
| `CLD-BE-008` | Serverwachtrij Postvak In en bewerkings-/opmerkingenlaag met `409 VERSIE_CONFLICT` | `backend/cloud-inkomend.ts`, `cloud-bewerken.ts` | Postvak In & bewerken | Kritiek | Gepland → `КТ-3` |
| `CLD-BE-009` | Contextuele AI-dienst voor Cloud met uitsluitbare bronnen en bevestigingsplicht | `backend/cloud-ai.ts`, `ai-werkruimte.ts` | Contextuele AI | Kritiek | Gepland → `КТ-4` |
| `CLD-BE-010` | Slimme automatiseringen met wijzigingsvrije proefloop `proef` | `backend/cloud-automatiseringen.ts` | Automatiseringen | Hoog | Gepland → `КТ-4` |
| `CLD-BE-011` | Verenigd facetzoeken op herkende documentgegevens | `backend/cloud-zoeken.ts` | Zoeken | Hoog | Gepland → `КТ-4` |
| `CLD-BE-012` | Servercentrum voor alle 7 groepen externe diensten inclusief SFTP en bronnen UA/BE | `backend/cloud-diensten.ts` | Externe diensten | Hoog | Gepland → `КТ-4` |

### Deel C. Ecosysteemintegraties, AI en bestandsformaten (`CLD-AI-001..004`, `CLD-FMT-001..006`, `CLD-INT-001..008`)

| ID | Beschrijving | Locatie | Categorie | Ernst | Status / Tussenstap |
|---|---|---|---|---|---|
| `CLD-AI-001` | Toelating van dienst `'cloud'` in `backend/ai-werkruimte.ts` | `backend/ai-werkruimte.ts` | AI / Server | Kritiek | Gepland → `КТ-4` |
| `CLD-AI-002` | Contextueel AI-paneel naast document, map en zaak | `CloudAiPaneel.tsx`, `AiRuimte.tsx` | AI / Weergave | Kritiek | Gepland → `КТ-6` |
| `CLD-AI-003` | Synchronisatie van actief Cloud-object in `app.ai_gedeelde_context` | `backend/cloud-ai.ts` | AI / Ecosysteem | Hoog | Gepland → `КТ-4` |
| `CLD-AI-004` | Tweetalige AI-hulpmiddelen voor eigen Cloud-opslag, herkenning en Zaken | `backend/site-hulpmiddelen.ts` | AI / Hulpmiddelen | Hoog | Gepland → `КТ-4` |
| `CLD-FMT-001` | Veilige ontvangst en neutralisatie van `.svg`, `.html`, `.js` met `nosniff` | `backend/cloud-beveiliging.ts`, `cloud-vnext-bestanden.ts` | Formaten / Veiligheid | Kritiek | **OPGELOST (`M1` / `КТ-1`)** |
| `CLD-FMT-002` | Universele bestandswerkbank met ingebouwde bewerkers en automatisch opslaan | `CloudBestandWerkbank.tsx` | Bewerken | Kritiek | Gepland → `КТ-6` |
| `CLD-FMT-003` | Classificatie, indexering (inclusief DRM-detectie) en weergave van `EPUB` en `3D/CAD` | `shared/`, `tekst-kern.ts`, `CloudBestandWerkbank.tsx` | Formaten | Middel | **Server OPGELOST (`M1`) / Werkbank in `КТ-6`** |
| `CLD-FMT-004` | Ingesloten voorvertoning/EXIF uit `RAW` en stroomweergave van media `> 32 MB` | `backend/cloud-bewerken.ts`, `CloudBestandWerkbank.tsx` | Media & foto | Middel | Gepland → `КТ-3` / `КТ-6` |
| `CLD-FMT-005` | Aanmaken van `.zip`-archieven (`inpakken`) en kopanalyse van `.7z` | `backend/cloud-bewerken.ts`, `CloudBestandWerkbank.tsx` | Archieven | Middel | Gepland → `КТ-3` / `КТ-6` |
| `CLD-FMT-006` | Pagina- en regelgebonden opmerkingen bij bestanden | `backend/cloud-bewerken.ts`, `CloudBestandWerkbank.tsx` | Samenwerking | Middel | Gepland → `КТ-3` / `КТ-6` |
| `CLD-INT-001` | Tweerichtingsbrug E-mail ↔ eigen Cloud en Zaken | `MailExternOpslaanDialoog.tsx`, `cloud-inkomend.ts` | E-mail ↔ Cloud | Kritiek | Gepland → `КТ-3` / `КТ-7` |
| `CLD-INT-002` | Tweerichtingsbrug Agenda ↔ termijnen van documenten en Zaken | `backend/cloud-zaken.ts`, `ZaakWerkruimte.tsx` | Agenda ↔ Cloud | Hoog | **GESTART (`КТ-2` / `КТ-7`)** |
| `CLD-INT-003` | Tweerichtingsbrug GitHub ↔ Cloud en Zaken | `backend/github-bruggen.ts`, `cloud-inkomend.ts` | GitHub ↔ Cloud | Hoog | Gepland → `КТ-3` / `КТ-4` / `КТ-7` |
| `CLD-INT-004` | 7-groeps Centrum voor externe diensten met levende status en SFTP | `cloud-vnext-integraties.ts`, `cloud-diensten.ts`, `Integraties.tsx` | Externe diensten | Hoog | **Deels OPGELOST (`M1`) → `КТ-4` / `КТ-8`** |
| `CLD-INT-005` | Ontleding van documenten en afschriften voor Oekraïne en België (`CODA`, `CAMT.053`, `OGM`, `.p7s`) | `backend/cloud-herkenning.ts`, `cloud-diensten.ts` | Oekraïne & België | Hoog | **GESTART (`КТ-2` / `КТ-4`)** |
| `CLD-INT-006` | Aanvulling van het centrale merkregister `src/merk/` voor regionale en kantoordiensten | `src/merk/` | Merkregister | Middel | Gepland → `КТ-8` |
| `CLD-INT-007` | Uitbouw van `PostvakIn.tsx` en `Werkruimtes.tsx` + `ZaakWerkruimte.tsx` | `src/cloud-vnext/onderdelen/` | Zaken & Postvak In | Hoog | Gepland → `КТ-7` |
| `CLD-INT-008` | Gerichte meldingen voor belangrijke documenttermijnen zonder ruis | `shared/meldingen-catalogus.ts` | Meldingen | Middel | Gepland → `КТ-4` |

### Deel D. Clientarchitectuur, navigatie, vormgeving en toegankelijkheid (`CLD-UI-001` t/m `CLD-UI-027`)

| ID | Beschrijving | Locatie | Categorie | Ernst | Status / Tussenstap |
|---|---|---|---|---|---|
| `CLD-UI-001` | Voorkomen van kort flitsen van oude weergave bij openen van een vers tabblad | `cloud-vlag.ts`, `CloudVnextWissel.tsx` | Clientstart | Hoog | Gepland → `КТ-5` |
| `CLD-UI-002` | Verwijderen van overbodig vooraf inladen van verouderde `CloudFunctioneelWeergave` | `VerenigdDienstApp.tsx` | Prestaties | Middel | Gepland → `КТ-5` |
| `CLD-UI-003` | Volledige tweetalige labels `[uk, nl]` voor alle 11 Cloud-tabbladen | `src/dienst-tab-labels.ts` | Taalpariteit | Middel | Gepland → `КТ-5` |
| `CLD-UI-004` | Volledige taalzuivering van alle clientbestanden in Cloud (`uk`/`nl`) | `src/cloud-vnext/*`, `src/cloud/*` | Absolute taalwet | Kritiek | Gepland → `КТ-5` |
| `CLD-UI-005` | Additieve uitbreiding naar de 11 hoofdonderdelen van Cloud | `canonical-service.js`, `menu-model.ts`, `CloudPagina.tsx` | Navigatie | Kritiek | Gepland → `КТ-5` |
| `CLD-UI-006` | Inklapbare zijbalk `CloudZijbalk.tsx` met 8 snelle filters en archiefstatus | `CloudZijbalk.tsx` | Ergonomie | Hoog | Gepland → `КТ-5` |
| `CLD-UI-007` | Slim hoofdscherm `Overzicht.tsx` met alle 6 contextzones | `Overzicht.tsx` | Hoofdscherm | Hoog | Gepland → `КТ-5` |
| `CLD-UI-008` | Kiezer voor 8 weergavemodi en levende miniaturen | `WeergaveKiezer.tsx`, `Bestanden.tsx`, `BestandKaart.tsx` | Weergavemodi | Hoog | Gepland → `КТ-5` |
| `CLD-UI-009` | Aansluiting van ingebouwde bewerkers in `CloudBestandWerkbank.tsx` | `CloudBestandWerkbank.tsx` | Bestandswerkbank | Kritiek | Gepland → `КТ-6` |
| `CLD-UI-010` | Expliciete versievervanging `vervangId`, statusbalk voor automatisch opslaan en opmerkingen | `DetailPaneel.tsx`, `CloudBestandWerkbank.tsx` | Versies & opmerkingen | Hoog | Gepland → `КТ-6` |
| `CLD-UI-011` | Stroomweergave voor media `> 32 MB` en stroom-hash in `cloud-client.ts` | `CloudBestandWerkbank.tsx`, `cloud-client.ts` | Media & geheugen | Hoog | Gepland → `КТ-6` |
| `CLD-UI-012` | Contextueel AI-paneel `CloudAiPaneel.tsx` en onderdeel `AiRuimte.tsx` | `src/cloud-vnext/` | Contextuele AI | Kritiek | Gepland → `КТ-6` |
| `CLD-UI-013` | Kaarten voor herkende gegevens, 4 urgentieniveaus en bevestiging van sorteervoorstellen | `HerkenningEnBelang.tsx` | Herkenning | Kritiek | Gepland → `КТ-5` |
| `CLD-UI-014` | Clientwerkruimte voor Zaken `ZaakWerkruimte.tsx` | `Werkruimtes.tsx`, `ZaakWerkruimte.tsx` | Zaken | Kritiek | Gepland → `КТ-7` |
| `CLD-UI-015` | Koppeling `PostvakIn.tsx` aan serverroute met groepering en 9 snelle acties | `PostvakIn.tsx` | Postvak In | Hoog | Gepland → `КТ-7` |
| `CLD-UI-016` | Uitgebreid facetzoeken en snelle rij-acties in `Zoeken.tsx` | `Zoeken.tsx` | Zoeken | Hoog | Gepland → `КТ-7` |
| `CLD-UI-017` | Schrijfbewerkingen in `Bron.tsx` en grote overdrachten `> 6 MB` in `Vastleggen.tsx` | `Bron.tsx`, `Vastleggen.tsx` | Externe opslag & upload | Hoog | Gepland → `КТ-7` / `КТ-8` |
| `CLD-UI-018` | 7-groeps Centrum voor externe diensten met 8 statusvelden en `MerkLogo` | `Integraties.tsx` | Externe diensten | Hoog | Gepland → `КТ-8` |
| `CLD-UI-019` | Afstemming van bestaand Deelcentrum (`0210`) op gevoeligheid en Zaken | `Gedeeld.tsx`, `DeelVenster.tsx` | Delen | Hoog | Gepland → `КТ-8` |
| `CLD-UI-020` | Clientonderdeel Slimme automatiseringen `Automatiseringen.tsx` met proefloop | `Automatiseringen.tsx` | Automatiseringen | Hoog | Gepland → `КТ-8` |
| `CLD-UI-021` | Onderdelen `Activiteit.tsx` en `Instellingen.tsx` | `src/cloud-vnext/onderdelen/` | Geschiedenis & instellingen | Hoog | Gepland → `КТ-8` |
| `CLD-UI-022` | Vervanging van systeemdialogen `window.confirm`/`prompt` en bijwerking `zoek-ui-catalogus.mjs` | `DriveBrowser.tsx`, `zoek-ui-catalogus.mjs` | Eenheid van bediening | Middel | Gepland → `КТ-8` |
| `CLD-UI-023` | Toetsenbordbediening van contextmenu `.cvn-ctx` en aanraakhoogte `>= 44px` | `Bestanden.tsx`, `Recent.tsx`, `cloud-vnext*.css` | Toegankelijkheid | Middel | Gepland → `КТ-5` |
| `CLD-UI-024` | Rustige vormgeving op basis van `tokens.css` in licht en donker thema | `cloud-vnext-werkbank.css`, `cloud-vnext-mobiel.css` | Vormgeving | Middel | Gepland → `КТ-5` / `КТ-6` |
| `CLD-UI-025` | Route `accounts` in `CloudVnextWissel.tsx` onderbrengen binnen `CloudPagina` | `CloudVnextWissel.tsx` | Navigatie | Kritiek | Gepland → `КТ-5` |
| `CLD-UI-026` | Volledige dekking van `HELD_TEKST` en `OVERLAP_SELECTOR` voor palet «Maquette» | `CloudPagina.tsx` | Maquette-stabiliteit | Hoog | Gepland → `КТ-5` |
| `CLD-UI-027` | Gevoeligheidswaarschuwing met beveiligd profiel in `DeelVenster.tsx` en delen vanuit Zaak | `DeelVenster.tsx`, `Gedeeld.tsx` | Deelbeveiliging | Middel | Gepland → `КТ-8` |
