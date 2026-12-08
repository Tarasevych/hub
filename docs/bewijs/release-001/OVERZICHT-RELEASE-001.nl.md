# Releasegids `RELEASE-001`: wat is wat, ontwikkelverloop, snelheidsaudit en bewijzen

Dit document legt uit **wat wat is** in release `RELEASE-001` van het ecosysteem **«Mijn Ruimte · Мій простір»**: het doel van iedere wijziging, de locatie van broncode, migraties, tijdelijke auditbestanden, visuele voor/na-bewijzen, eigenaarsbeslissingen en uitgevoerde controles.

---

## 1. Overzicht van release `RELEASE-001`

De release bundelt **twee grote fasen** bovenop de live productieversie `20261205-202146` (`18ac166c81a17124997c25985b7d5eae89291a29`):

1. **Ecosysteemgolven 0–7 (`HYGIENE-001` t/m `KLIMOP-ECO-001`):**
   - **Golf 0 (`HYGIENE-001`):** synchronisatie met de live basis, takbeveiliging, overname uit nevenpakketten (`extension/bewaker.js`, `shared/ai-toegang.ts`, `shared/mail-acties.ts`) en `verwijzingen/`.
   - **Golf 1 (`KERN-GRAF-001`, migratie `0362`):** uitbreiding van `DEELBARE_DIENSTEN` naar **13 diensten**, `mr://`-koppelingengraaf, `app.ecosysteem_koppelingen` onder `FORCE ROW LEVEL SECURITY`, transactionele `inLade`-isolatie en `GekoppeldeMiddelenBalk` in 9 diensten.
   - **Golf 2 (`TAKEN-FED-001`, migratie `0363`):** federatie van **8 takenbronnen** op `/taken` inclusief SHA-256-synchronisatie van `NAHADUVANNYA.md` (`scripts/nahaduvannya-sync.mjs`, `deploy/agent/agent.mjs`).
   - **Golf 3 (`VERRIJK-001`, migratie `0364`):** `Mail → Cloud → CRM → Agenda/Taken`-pijplijn, CRM `360°`-dossier (`KlantDossier360.tsx`), live `WebDAV / S3`-boom, `MQTT / Zigbee2MQTT`-brug, niet-kritieke huisregels en `GitHub ↔ Afstemming ↔ Geheugen`.
   - **Golf 4 (`ZOEK-KENNIS-001`, migratie `0365`):** zoeken over alle diensten (`ZOEK_BRONNEN`), zero-knowledge DEK-sessie-index (`backend/zoek-sleutelkluis-index.ts`) en hybride RRF + `pgvector`-zoekfunctie in `app.zoek_vectoren`.
   - **Golven 5–6 (`TOEGANG-BUS-001`, `KLIMOP-ECO-001`, migraties `0366`–`0367`):** uitgebreide `MCP v2`, `OAuth 2.1 + PKCE (S256)`, `/api/v1` met vaste `prive`-binding en 4 verboden scopes, gebeurtenissenbus, `HMAC-SHA256`-webhooks en `WerkstromenBouwer` met `noodstop`, `diepte < 5` en passieve Klimop-pariteit.
   - **Golf 7 (`RELEASE-001`):** integratie op gedeelde bestanden, afstemming van `orchestratie/geinstalleerd.json` op `20261205-202146` en acceptatietest op PostgreSQL 18.6.
2. **Golf 8 (12-punts snelheidsaudit, lagenschoonmaak en uniforme UI-architectuur):**
   - Naar aanleiding van de melding over traagheid en overlappende v1/v2/v3-lagen is een live Chromium + PG 18.6 audit uitgevoerd over 16 scenario's (`afde75b8`), gevolgd door alle 12 eigenaarsbeslissingen (`beslissingen-eigenaar.uk.md`) en optimalisatie in golven `R1–R5` (`10e24189`, `815d6877`, `d9bc2b77`).

---

## 2. Wegwijzer «Wat is wat» op GitHub

### 2.1. Takken en uitgaven

| Tak in `Tarasevych/hub` | Betekenis |
| --- | --- |
| `feature/release-001-20261207-021000` | Hoofdontwikkeltak met de volledige geschiedenis vanaf `18ac166c`, migraties `0362–0367`, testen, `TRACE-001`-dossier en `docs/bewijs/release-001/`. |
| `artefact/release-001-20261207` | Artefact-tak met de **ruwe Chrome CDP screencast-archieven** (`screencasts-voor-afde75b8.tar.gz`, `screencasts-na-release001.tar.gz`), zodat het installatiepakket onder de GitHub-grens van 100 MiB blijft. |
| `release/release-001-<VERSIE>` | Publicatietak voor `.github/workflows/uitgave-publiceren.yml` (`B-031`), die automatisch de officiële GitHub Release met `.tar.gz`, `.sha256` en `-overdracht.zip` aanmaakt. |

### 2.2. Bewijsmap (`docs/bewijs/release-001/`)

- `OVERZICHT-RELEASE-001.uk.md` / `.nl.md` — tweetalige releasegids.
- `TIJDELIJKE-BESTANDEN-MANIFEST.json` — inventaris met exacte bestandsgroottes en `SHA-256`-controlesommen van alle tijdelijke auditbestanden en screencastarchieven.
- `beslissingen-eigenaar.uk.md` / `.json` — alle 12 goedgekeurde eigenaarsbeslissingen (voorontwerp: `ontwerp-keuzes-concept.json`).
- `audit-data-voor.json` en `audit-data-na.json` — netwerk-, timing- en lagentelemetrie vóór (`afde75b8`) en na (`9b7ad28d`) de optimalisatie.
- `frames-voor/` (47 `.jpg`) & `frames-na/` (47 `.jpg`) — visuele voor/na-schermafbeeldingen per scenario.
- `harnas/run-live-audit.ts`, `server.mjs`, `index.html` — het gebruikte Playwright/CDP-auditharnas en de interactieve voor/na-beslissingspagina.
- `testresultaten-release-001.json` — gestructureerd testrapport in `uitrol-manifest`-formaat 2 (ook ingesloten als `TESTRESULTATEN` in het installatiepakket).

---

## 3. Resultaten live audit «Voor / Na» (Chromium + PostgreSQL 18.6)

| Metriek (16 vergelijkbare scenario's `01`–`14`) | VOOR (`afde75b8`) | NA (`RELEASE-001`) | Verschil |
| --- | ---: | ---: | ---: |
| Totaal HTTP-verzoeken | 6.020 | 3.175 | **-47,3%** |
| OFREP-aanroepen | 47 | 0 | **-100%** |
| `POST /api/flags`-herladingen | 15 | 0 | **-100%** |
| HTTP-/consolefouten | 38 | 0 | **-100%** |
| Dubbele eindpunten per scenario | 170 | 117 *(verder verlaagd in `d9bc2b77`)* | **-31,2%** |
| Verwerkt dataverkeer | 44,03 MB | 39,46 MB | **-10,4%** |

*(Geen enkele wijziging is op de live server `10.77.0.10` geïnstalleerd; de eigenaar keurt de installatie uitsluitend zelf goed via Passkey op de pagina «Updates».)*
