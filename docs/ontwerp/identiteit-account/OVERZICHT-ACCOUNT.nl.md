> 🌐 **Taal / Мова:** [Українська](ОГЛЯД-ОБЛІКОВОГО-ЗАПИСУ.uk.md) · **Nederlands** | [Hoofdpagina](../../../LEESMIJ.md) · [Documentatie-index](../../INDEX.nl.md)

# Account: één samenhangend ontwerp (`OVERZICHT-ACCOUNT.nl.md`)

## Canonieke implementatie (`IDENTITEIT-016`)

Op het subdomein `id.tarasevych.com` geldt **één samenhangend ontwerp** voor de accountinstellingen in de sitebrede vormentaal van Mijn Ruimte (`src/ontwerp/tokens.css`, `src/ontwerp/modern.css`).
De vroegere alternatieve weergaven («Ontwerp»/Maquette, «Studio»/Atelier, afzonderlijke schillen en hun schakelaars) zijn volledig uit de broncode verwijderd; oude opslagsleutels en adresparameters (`?vormgeving=...`) worden veilig genegeerd en opgeruimd zonder verlies van bestaande gebruikersvoorkeuren.

Productiebestanden in de broncode:
- `src/identiteit/identiteit-groepen.ts` — definitie van de drie thematische groepen, dertien canonieke onderdelen, unieke pictogrammen, «?»-hulpkaarten, zoekverwijzing naar sociale netwerken (`netwerken`) en veilige opruiming van oude sleutels;
- `src/identiteit/IdentiteitAccountPagina.tsx` — rustige kop zonder dubbele profielfoto, directe zoekfilter zonder dubbele wisknop, geïntegreerde tweelaagse navigatie (`.ia-nav`) en contextpaneel van het actieve onderdeel;
- `src/identiteit/identiteit-account.css` en `src/instellingencentrum.css` — stijlbladen voor het eengemaakte ontwerp met strikte afbakening van formulierstijlen (`.settings-center.ia-inline`), één `100%`-breedtelijn, duidelijke kophiërarchie `<h1>` / `<h2>` / `<h3>`, ondersteuning voor alle paletten, licht/donker, verminderde beweging en mobiele schermen vanaf `320 px`;
- `src/identiteit/Profielfoto.tsx` en `src/identiteit/identiteit-tabs.ts` — profielfotobeheer en canonieke tabblad-id's.

## Drie thematische groepen en 13 onderdelen

1. **Uw ruimte (`ruimte`):** Dichtheid en beweging (`personalization`), Menu (`menu`), Weergave en kleuren (`themes`), Taal (`languages`), Blokken van de ruimte (`widgets`).
2. **Profiel en gegevens (`profiel`):** Profiel en gegevens (`account`, inclusief subonderdeel sociale netwerken `netwerken`), Werkprofiel (`identity`), Delen en toegang (`sharing`), Meldingen (`melding`).
3. **Aanmelden en beveiliging (`beveiliging`):** Sessies en apparaten (`sessions`), Aanmeldmethoden (`methods`), Beveiliging (`security`), Toegangsherstel (`recovery`).

## Kernprincipes voor opbouw, prestaties en veiligheid

- **Stapsgewijze weergave in plaats van een lange lijst:** er wordt tegelijk **slechts één actief onderdeel** in het document gemonteerd, zonder 12 verborgen componentbomen, zonder `IntersectionObserver` en zonder scrolltimers.
- **Samenhang van interne deelpanelen:**
  - in **Menu (`menu`, `AccountMenuV3Instellingen.tsx`)** biedt het uitklapbare accountmenu precies twee heldere weergaven — **«Foto-orbitaal (Modus A, standaard)»** (`orbita`) en **«Sectiekaart (Modus B)»** (`kaart`), waarbij verouderde waarden veilig naar `orbita` worden herleid;
  - in **Aanmeldmethoden (`methods`, `AanmeldVnextPanelen.tsx`, `ToegangslaagWeergave.tsx`)** geldt één uniforme weergave zonder alternatieve weergaveschakelaar, zonder extra binnenste zoekveld en zonder dubbele Telegram-tegel wanneer de actieve Telegram-sectie eronder wordt getoond;
  - in **Meldingen (`melding`, `MeldingEcosysteemPagina.tsx`, `MeldingRegisterVerkenner.tsx`)** staan de dagelijkse voorkeuren voor de Aandachtspuls, kanalen en stille uren direct bovenaan geopend, terwijl zes geavanceerde en diagnostische secties (geometrie, veeggebaren, bijlagespeler, AI-koppeling, zandbak, afleveringscontrole en het levende actieregister) standaard ingeklapt staan als `<details>` met automatische uitklap op anker `#melding-...`.
- **Rustige interface met «?»-hulpkaarten:** uitgebreide toelichtingen en randvoorwaarden staan onder ronde `<InfoTip>`-knoppen bij de hoofdtitel `<h1>` en de onderdeeltitel `<h2>` zonder regelbreuk; mechanische nummering `01..13` ontbreekt.
- **Direct zoeken en toetsenbordtoegankelijkheid:** het zoekveld in de kop vindt elk onderdeel op naam, samenvatting of trefwoord; de groepsstrook (`role="tablist"`) en onderdeelstrook ondersteunen pijltoetsen `ArrowLeft` / `ArrowRight` / `Home` / `End` en bieden op mobiel (`≤ 700 px`) een aanraakhoogte van minimaal `44 px`.
- **Profielfoto (`Profielfoto.tsx`):** de ronde profielfoto met camera-icoon rechtsonder (`22×22 px`) en herstelknop rechtsboven (`24×24 px` met aanraakvlak van `44×44 px`) opent het beveiligde keuzevenster (`z-index: 99500`).
- **Behoud van routes en beveiliging:** alle 13 canonieke paden (`/personalisatie`, `/menu`, `/themas`, `/talen`, `/blokken`, `/melding`, `/delen`, `/identiteit`, `/account`, `/sessies`, `/aanmeldmethoden`, `/beveiliging`, `/toegangsherstel`), het subonderdeel `/netwerken` en alle serverzijdige rechtencontroles en herbevestigingen blijven ongewijzigd van kracht.

## Gerelateerde documenten

- [`SPECIFICATIE-ACCOUNT-2026-11-04.nl.md`](./SPECIFICATIE-ACCOUNT-2026-11-04.nl.md) ([🇺🇦 UK](ТЕХНІЧНЕ-ЗАВДАННЯ-ОБЛІКОВОГО-ЗАПИСУ-2026-11-04.uk.md)) — technische specificatie (API-routes, staten, tests, acceptatiecriteria).
- [`IDENTITEITSDEKKING.nl.md`](./IDENTITEITSDEKKING.nl.md) ([🇺🇦 UK](ПОКРИТТЯ-ІДЕНТИЧНОСТІ.uk.md)) — dekkingsmatrix van de onderdelen van `identity`.
- [`ONTWERP-ACCOUNT-SAMENVATTING.nl.md`](./ONTWERP-ACCOUNT-SAMENVATTING.nl.md) ([🇺🇦 UK](ПІДСУМОК-ПРОЄКТУ-ОБЛІКОВОГО-ЗАПИСУ.uk.md)) — ontwerpsamenvatting en ontwikkelingsgeschiedenis.
