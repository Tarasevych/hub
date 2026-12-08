> 🌐 **Taal / Мова:** [Українська](WIJZIGINGEN-20261207-RELEASE-001.uk.md) · **Nederlands** | [Hoofdpagina](../LEESMIJ.md) · [Documentatie-index](../docs/INDEX.nl.md)

# Uitgave `RELEASE-001` (`20261207-222132`) — 7 ecosysteemgolven en snelheidsoptimalisatie

- **Tag en versie:** `20261207-222132` (`487876e543bb926eb4a2797733c54c1f027c1e4e`)
- **Ontwikkeltak:** `feature/release-001-20261207-021000` → met `--no-ff` samengevoegd in `integratie` en `voornaamst`
- **Herkomst en bewijs:** [TRACE-001 dossier](../orchestratie/ontwikkelarchieven/RELEASE-001.json) · [Bewijsoverzicht](../docs/bewijs/release-001/OVERZICHT-RELEASE-001.nl.md)
- **Serverstatus:** Geïnstalleerd op `https://hub.tarasevych.com` (geverifieerd via `/api/version`)

## Wat zit in deze uitgave

1. **Golf 0 (`HYGIENE-001`):** synchronisatie van broncode en spiegel `bron/`, inschakeling van takbeveiliging op `integratie` en `voornaamst`, overdracht van componentverbeteringen (`extension/bewaker.js`, `shared/ai-toegang.ts`, `shared/mail-acties.ts`).
2. **Golf 1 (`KERN-GRAF-001`, migratie `0362`):** vlag `ecosysteem-koppelingen-v1`, tabel `app.ecosysteem_koppelingen` met `ENABLE + FORCE RLS`, uitbreiding van `DEELBARE_DIENSTEN` naar 13 diensten, `inLade()`-wrapper, `mr://`-parser en `GekoppeldeMiddelenBalk`.
3. **Golf 2 (`TAKEN-FED-001`, migratie `0363`):** federatie van 8 taakbronnen (`bord`, `geheugen`, `notities`, `crm`, `afstemming`, `github`, `agenda`, `nahaduvannya`), `/taken`-pagina en geheimevrije synchronisatie van `NAHADUVANNYA.md`.
4. **Golf 3 (`VERRIJK-001`, migratie `0364`):** 4 nieuwe vlaggen (standaard uitgeschakeld), pijplijnen Mail → Cloud → CRM → Agenda/Taken, 360°-CRM-dossier, WebDAV/S3-adapters en MQTT/Zigbee2MQTT-brug met blokkade voor kritieke acties.
5. **Golf 4 (`ZOEK-KENNIS-001`, migratie `0365`):** dienstbrede en hybride RRF-zoekopdracht (`app.zoek_vectoren` met `FORCE RLS`) plus zero-knowledge DEK-sessie-index (`backend/zoek-sleutelkluis-index.ts`).
6. **Golven 5–6 (`TOEGANG-BUS-001`, `KLIMOP-ECO-001`, migraties `0366`–`0367`):** MCP v2, OAuth 2.1 + PKCE `S256`, `/api/v1` met verboden bereiken, transactionele gebeurtenisbus, `WerkstromenBouwer` met `noodstop` en passieve Klimop-verificatie.
7. **Snelheidsaudit, UI-consolidatie en vlagbeheer (`R1–R5` / `VLAG-002`):**
   - bootstrap-hydratatie van vlaggen en lokale OFREP-evaluatie zonder herhaalde netwerkverzoeken;
   - verplaatsing van achtergrondtaken naar `server/achtergrond-werker.ts`;
   - consolidatie van 4 paletten, deduplicatie van `CanoniekAccountMenu` / `werkblad` SWR / SSE-luisteraar en eliminatie van vroege montage van de oude laag vóór `klaar`;
   - daling van HTTP-verzoeken in 16 vergelijkende scenario's van 6.020 naar 3.175 (-47,3%), OFREP-aanvragen 47 → 0 en fouten 38 → 0;
   - herstel van schone serverbuilds zonder `rapporten/` in `scripts/kleur-contrast-controle.mjs`, `scripts/thema-css.mjs` en `scripts/merk-officieel-maken.mjs`.
