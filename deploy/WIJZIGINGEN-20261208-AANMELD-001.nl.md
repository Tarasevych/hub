> 🌐 **Taal / Мова:** [Українська](WIJZIGINGEN-20261208-AANMELD-001.uk.md) · **Nederlands** | [Hoofdpagina](../LEESMIJ.md) · [Documentatie-index](../docs/INDEX.nl.md)

# Uitgave `AANMELD-001` (`20261208-093451`) — Slim multi-account aanmelden (GitHub, Microsoft, Apple) en profielecosysteem

- **Tag en versie:** `20261208-093451` (`c6474467bb49108db0b2fc750f2c998cef0c5ef6`)
- **Taak:** `AANMELD-001`
- **Ontwikkeltak:** `feature/aanmeld-001-20261208-095500` → met `--no-ff` samengevoegd in `integratie` en `voornaamst`
- **Herkomst en bewijs:** [TRACE-001 dossier](../orchestratie/ontwikkelarchieven/AANMELD-001.json)
- **Serverstatus:** Geïnstalleerd op `https://hub.tarasevych.com` (geverifieerd via `/api/version`)
- **Uitgavevlag:** `aanmelden-github-en-kluis-v1` (standaard `false` conform `VLAG-001`, door de eigenaar in te schakelen na sleutelopslag)

## Wat zit in deze uitgave

1. **Aanmelden en registreren via GitHub met rechtenkeuze (`shared/profiel-slim-model.ts`, `AanmeldZonderGoogle.tsx`, `AanbiederSleutelFormulier.tsx`):**
   - De knop «Aanmelden met GitHub» staat naast Google/Telegram en geeft de gebruiker expliciet de keuze tussen **«Alleen voor aanmelden»** (`read:user user:email`, waarbij `github.tarasevych.com` optioneel blijft en een ander GitHub-account gekoppeld mag worden) en **«Aanmelden + codeopslagplaatsen koppelen»** (`repo read:org read:project read:user user:email`).
2. **Versleutelde OAuth-webkluis zonder SSH (`backend/aanmeld-sleutels.ts`, `/api/owner/aanmeld/vnext/sleutels`):**
   - De eigenaar bewaart en test sleutels voor GitHub, Microsoft (`common` voor persoonlijke en werk-/schoolaccounts) en Apple (Services ID, Team ID, Key ID, `.p8` PEM met `form_post`) rechtstreeks via de webinterface in `owner_vault_v1`, zonder SSH en met automatische plaatsing op het hoofdaanmeldscherm.
3. **Multi-account en profielkeuze zonder stilzwijgende samenvoeging (`backend/aanmeld-koppel.ts`, `backend/aanmelden-methoden.ts`, `<ExternProfielKeuze />`):**
   - Meerdere externe accounts per aanbieder kunnen aan één profiel worden gekoppeld en individueel op `subject` worden losgemaakt.
   - Bij ongebonden of meervoudige OAuth-aanmelding voegt het systeem profielen **nooit** stilzwijgend samen op e-mailadres, maar toont `?extern_keuze=` om een bestaand profiel te kiezen of een apart profiel aan te maken.
4. **Verwante profielen, verliesvrij samenvoegen, herstel en automatische verwijdering (`0368`, `backend/profiel-verwantschap.ts`, `SlimmeProfielenSectie.tsx`):**
   - HMAC-SHA256-patroondetectie (`email`, `naam`, `handle`, `telefoon`, `apparaat`, `ip_prefix`, enz.) met «Later beslissen».
   - Verliesvrije overdracht na cryptografisch eigendomsbewijs van beide profielen en een eenmalige uiterlijkkeuze (`doel` / `bron` / `standaard`).
   - Herstel van verwijderde profielen, directe verwijdering van overtollige dubbelen en een 8-traps inactiviteitsbeleid (`1m`, `3m`, `6m`, `1y`, `2y`, `5y`, `10y`, `nooit`), altijd met bescherming van het eigenaarsaccount.
