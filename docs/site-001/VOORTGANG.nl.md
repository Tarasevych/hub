> 🌐 **Taal:** [Українська](ПЕРЕБІГ-РОБІТ.uk.md) · **Nederlands**

# SITE-001 — gereedheid van de site Mijn Ruimte: voortgang

- **Taak:** SITE-001 · agent `antigravity` · vertakking `feature/site-001-20261125-232500`
- **Basis:** `origin/integratie` `8890f85a1c34c9f12e945eb78bd2e8588cceb56a` · regels `1.8.0`
- **Toestemming van de eigenaar:** samenvoegen in `integratie` na groene controles (25.11.2026).
- **Schermafdrukken «voor» en «na»:** [`schermafdrukken/`](schermafdrukken/) — lokale bouw van de site, Chromium zonder venster.

## Hoe een andere agent het werk voortzet

1. `git fetch origin && git switch feature/site-001-20261125-232500`
2. Lees dit bestand: de tabel hieronder toont welk punt klaar is en welk het volgende is.
3. Neem het eerste punt met de status «wacht» of «bezig», maak een schermafdruk «voor», de verbetering, een schermafdruk «na», een vastlegging en een verzending.
4. Werk na elk punt de tabel en het logboek onderaan bij.

## Status per punt

| Nr. | Punt | Status | Samenvatting |
|---|---|---|---|
| 1 | Privacybeleid | ✅ klaar | Bestaande `/privacy` gecontroleerd (13 delen, uk + nl); taalzuivering, `meta description`, canonieke adres, pictogram, contactplaatshouder hersteld |
| 2 | Gebruiksvoorwaarden | ✅ klaar | Bestaande `/terms` gecontroleerd; punt «Wijziging van de voorwaarden» toegevoegd (uk + nl), naam van de eigenaar in de Oekraïense versie, taalzuivering |
| 3 | Openliggende sleutels en geheimen verwijderen | ✅ klaar | Geen echte geheimen in de boom of de geschiedenis (1063 vastleggingen); `.gitleaks.toml` + werkstroom «Geheimscan» |
| 4 | HTTPS | ✅ klaar | Alle 11 subdomeinen: http → 301 naar https, HSTS voor een jaar met subdomeinen, alleen TLS 1.3, certificaat tot 21.02.2027; geen codewijziging nodig |
| 5 | Toestemmingsbalk voor cookies | ✅ klaar | Nieuwe toestemmingsbalk met twee gelijkwaardige knoppen op alle pagina's, uk + nl, opnieuw te openen vanaf de aanmeldpagina; 24/24 tests |
| 6 | Paginatitels en `meta description` | ✅ klaar | Alle tabbladtitels «<розділ> — Мій простір» / «<onderdeel> — Mijn Ruimte» (was «— Tarasevych», «Tarasevych-beheer», «Mijn ruimte», «— Mijn Ruimte» in het Oekraïens) |
| 7 | Voorbeeldafbeelding voor sociale netwerken | ✅ klaar | `public/og-afbeelding.png` 1200×630 (61 kB), `og:image` met alternatieve tekst en `twitter:card` in de toepassing en op de juridische pagina's |
| 8 | Sitepictogram (favicon) | ✅ klaar | **Fout op de productiesite:** `favicon-192.png` en `favicon-512.png` beschadigd; alle pictogrammen opnieuw getekend uit `favicon.svg`, `favicon.ico` toegevoegd, manifest met «any» en «maskable» |
| 9 | `sitemap.xml` en `robots.txt` | ✅ klaar | `sitemap.xml` met alleen `/privacy` en `/terms`; `robots.txt` met `Sitemap:`-regel en toegang tot pictogrammen en voorbeeldafbeelding, rest van de site gesloten |
| 10 | Alternatieve teksten bij afbeeldingen | ✅ klaar | Alle 51 afbeeldingen hebben `alt`; vlag en wapen van een plaats kregen een beschrijvende tekst; bewakingstest 4/4 |
| 11 | Afbeeldingen comprimeren | ✅ klaar | PNG-pictogrammen en voorbeeldafbeelding: 69 319 → 47 395 B (−32 %); 1744 webp al gecomprimeerd; officiële logo's onveranderd (SHA-256) |
| 12 | Laadsnelheid | ✅ klaar | Kern `App` losgekoppeld van `/toegang` (666 → 220 kB, −67 %), `TechLaag` en `MeldingenPortaal` uitgesteld zonder sessie (`id/`: 1013 → 873 kB, LCP 572 → 308 ms, netwerkstilte 15,5 → 1,48 s, 4xx: 2 → 0, CPU-blokkering op telefoon −72 %); bewakingstest 9/9 |
| 13 | Kleurcontrast | ✅ klaar | Bewaker groen (2190 paren); axe-core vond 22 knooppunten op `/privacy` en `/terms`; verholpen, nu 0 in lichte en donkere weergave |
| 14 | Geschiktheid voor mobiel | ✅ klaar | 174 → 0 fouten op breedtes 320–768: zijwaarts schuiven van juridische pagina's, te kleine tekst, te kleine aanraakdoelen; Fastmail kreeg een plek op de e-mailbaan; test 18/18 |
| 15 | Eigen 404-pagina | ✅ klaar | Echte statuscode 404 voor onbekende adressen (was 200); zonder aanmelding een losse pagina zonder menu; pad gedecodeerd; test 24/24; axe 0 |
| 16 | Kapotte koppelingen | ✅ klaar | 305 interne en 3 externe adressen: één echt kapotte koppeling (bevestigingsvenster op mcp/api leidde naar 404) — verholpen; naam «Умови використання» gelijkgetrokken; bewakingstest 6/6 |
| 17 | Validatie van alle formulieren | ✅ klaar | Server: 400 kapotte verzoeken op 50 openbare formulieren — 0 crashes. Browser: 7 fouten (Cyrillische dubbelgangers in de gastcode, fouten niet aan velden gekoppeld, focus ging verloren) — alle verholpen; bewakingstest 22/22 |
| 18 | Bescherming tegen spam | ✅ klaar | 56 openbare POST-routes: 23 met een strikte limiet per IP, 33 met eigen bescherming (pogingenteller, handtekening, toegangstoken); live controle — 6 van 6 limieten werken exact; nieuwe bewakingstest 50/50 laat geen nieuwe route zonder bescherming door |
| 19 | Siteanalyse | ✅ klaar | Eigen anonieme analyse werkt nu echt en alleen met toestemming; tabblad «Bezoeken» voor de beheerder; 12/12 tests |
| 20 | Één duidelijke oproep tot actie | ✅ klaar | Op 6 kernschermen precies 1 hoofdactie: bij een bewaard account op het toestel is de gebruikerskaart de hoofdactie en wordt de Google-knop rustig secundair; op `/privacy` en `/terms` een duidelijke terugkeerknop naar de ruimte toegevoegd; bewakingstest 8/8 |
| 21 | Knoppen en interactieve elementen | ✅ klaar | 4 → 0 fouten in live controle zonder en met aanmelding (`knoppen.mjs`): `aria-label` van taalwisselaar op `/toegang`, 404 op `/api/owner/workspaces/list` verholpen, `document.title` werkt bij na aanmelden, kaart en knoppen voor leeg werkblad in `WerkbladV3`; bewakingstest 7/7 |
| 22 | Foutregistratie en bewaking | ✅ klaar | `proces-vangnet`, `/__gezondheid?diep=1` (`ALLEEN_LOKAAL`), 401/403/404-tellers, register van 333 acties en `nazorg` gecontroleerd; `server/rook.ts` aangepast voor `tech-ruimtes-v2` (code 2 → 0, alle 3 cookies) en `rook-controle`-test hersteld (40/40); bewakingstest 7/7 |
| 23 | Reservekopieën van de database | ✅ klaar | Live keten `backup-maken.sh` → `age` → `SHA256SUMS` → `age -d \| pg_restore` op PostgreSQL 18.7 getest (208/208 migraties, 224/224 tabellen, 3322/3322 rijen, 193/193 RLS-tabellen); onverenigbaar `postgresql-17` → `postgresql-18` hersteld in `archief-herstellen.sh` (dumpindeling `1.16-0`); bewakingstest 6/6 |
| 24 | Beveiligingskoppen en aanvraagbeperking | ✅ klaar | `BASE_HEADERS` in `server/start.ts` aangevuld tot 9 beveiligingskoppen (`COOP: same-origin-allow-popups`, `CORP: same-site` met `cross-origin` voor pictogrammen/voorbeeldafbeelding en Telegram-venster, `X-Permitted-Cross-Domain-Policies: none`); IPv6 `/64`-maskering, `rateLimit` (`failClosed`), `pogingReserveren` en `Origin`/`Host`-weigering geverifieerd; bewakingstest 7/7 |
| 25 | Registratie, aanmelding en wachtwoordherstel | ✅ klaar | Volledige live controle op PostgreSQL 18.7 met afgedwongen RLS (11 reeksen, 432/432 controles): registratie `new→pending→approved`, aanmelden met toegangssleutel, wachtwoord + TOTP, herstelcodes, vervanging van vergeten wachtwoord en `mustChange`-reset, 7-daags methodeherstel en 30-daags accountherstel; vlaggencache direct geleegd in `accountMeteenWissen` en 2 testreeksen; bewakingstest 12/12 |

## Gevonden fouten die nog op hun punt wachten

_Alle eerder genoteerde fouten zijn verholpen (waaronder `server/rook.ts` → `409 GEBRUIK_RUIMTES_V2` in punt 22)._

## Verslagen per punt

### 1. Privacybeleid

De pagina `/privacy` bestond al (`backend/juridisch.ts`, server-HTML zonder JavaScript). Volledigheid volgens de AVG gecontroleerd: verantwoordelijke, doelen, grondslagen, termijnen, verwerkers, rechten, toezichthouder — alles aanwezig.
Verbeterd: Engelse leenwoorden in de Oekraïense tekst, `meta description`, canonieke adres, sitepictogram en themakleur toegevoegd, datum bijgewerkt naar 2026-11-26, contactplaatshouder zonder omgevingsvariabele nu «на запит / op aanvraag» (was tweemaal Nederlands).
Test `tests/eenheid/juridisch.test.ts`: 11/11, waarvan 2 nieuwe SITE-001-controles.

| Voor | Na |
|---|---|
| ![voor](schermafdrukken/p01-privacy-voor.webp) | ![na](schermafdrukken/p01-privacy-na.webp) |

> [!IMPORTANT]
> Ter controle door de eigenaar: de zin «AI-functies staan in de dienst momenteel uit» (punt 4) klopt mogelijk niet meer — de toepassing heeft een AI-werkruimte. De tekst is niet gewijzigd omdat het een juridische verklaring over gegevensverwerking is.

### 2. Gebruiksvoorwaarden

De pagina `/terms` bestond al. Punt «Wijziging van de voorwaarden» toegevoegd (melding minstens 14 dagen vooraf), de Oekraïense versie gelijkgetrokken met de Nederlandse (naam van de eigenaar), «spam of malware» vervangen door «ongevraagde massaberichten of schadelijke software».

| Voor | Na |
|---|---|
| ![voor](schermafdrukken/p02-voorwaarden-voor.webp) | ![na](schermafdrukken/p02-voorwaarden-na.webp) |

### 3. Openliggende sleutels en geheimen

gitleaks 8.30.1 (officiële uitgave, SHA-256 gecontroleerd): 56 treffers in de boom en 129 in de geschiedenis. Elk handmatig gecontroleerd — namen van omgevingsvariabelen, kunstmatige testwaarden, een voorbeeldsleutel uit RFC 6455, publieke AAGUID's van toegangssleutels en de publieke sleutel van de extensie. **Geen echte geheimen**; herschrijven van de geschiedenis is niet nodig.
Toegevoegd: `.gitleaks.toml` met toegelichte uitzonderingen en de werkstroom `.github/workflows/geheimen-scan.yml` die elke verzending en elk samenvoegverzoek controleert.

| Voor | Na |
|---|---|
| ![voor](schermafdrukken/p03-geheimen-voor.webp) | ![na](schermafdrukken/p03-geheimen-na.webp) |

### 4. HTTPS

De productiesite is uitsluitend lezend gecontroleerd (zonder wijzigingen): alle 11 subdomeinen sturen `http://` met code 301 door naar `https://` en geven `Strict-Transport-Security: max-age=31536000; includeSubDomains`. Het certificaat van Google Trust Services WE1 is geldig tot 21.02.2027. TLS 1.0 en 1.1 worden geweigerd; in de `openssl`-controle antwoordt alleen TLS 1.3. Er was geen codewijziging nodig, dus de schermafdruk «voor» is gelijk aan «na».
Opmerking: het hoofddomein `tarasevych.com` (zonder subdomein) antwoordt niet — dat is een kwestie van de naaminstellingen van de eigenaar, niet van de toepassing.

| Voor = na (geen wijziging nodig) |
|---|
| ![na](schermafdrukken/p04-https-na.webp) |

### 5. Toestemmingsbalk voor cookies

Er was geen toestemmingsbalk, terwijl het beleid analyse alleen met toestemming beloofde. Toegevoegd: [`src/toestemming/`](../../src/toestemming/) — een balk onderaan elke pagina (ook de aanmeldpagina zonder sessie) met twee **gelijkwaardige** knoppen «Alleen noodzakelijke» en «Analyse toestaan» (zelfde grootte en uitzicht, geen vooraf gekozen toestemming), een koppeling naar het beleid en teksten in uk + nl. De keuze wordt in de lokale opslag van de browser bewaard (`mr-toestemming-v1`), niet in een cookie; op pagina's met een sessie gaat ze ook naar de server (`POST /api/owner/privacy/toestemming`). De koppeling «Cookie-instellingen» op de aanmeldpagina opent de balk opnieuw. Delen 9 en 10 van het beleid zijn aangevuld.
Test `tests/eenheid/site-001-toestemming.test.ts`: 24/24.

| Voor | Na |
|---|---|
| ![voor](schermafdrukken/p05-toestemming-voor.webp) | ![na](schermafdrukken/p05-toestemming-na.webp) |
| ![voor](schermafdrukken/p05-toestemming-mobiel-voor.webp) | ![na](schermafdrukken/p05-toestemming-mobiel-na.webp) |
| — | ![na de keuze](schermafdrukken/p05-toestemming-gekozen-na.webp) |

### 6–9. Titels, voorbeeldafbeelding, pictogrammen, sitemap.xml en robots.txt

- **6.** De tabbladtitels hadden drie vormen: beheer — «Адміністрування — Tarasevych» / «Tarasevych-beheer», Nederlands — «Mijn ruimte», gasttoegang — «Гостьовий доступ — Mijn Ruimte» (Nederlandse naam in een Oekraïense titel). Nu overal «<розділ> — Мій простір» / «<onderdeel> — Mijn Ruimte». Het aanmeldscherm op `id.tarasevych.com/` had voor iemand zonder sessie de titel «Налаштування — Мій простір»; nu «Вхід — Мій простір» / «Aanmelden — Mijn Ruimte» (instellingenpagina's na aanmelden houden «Instellingen»). De `meta description` van 20–160 tekens per onderdeel bestond al en blijft.
- **7.** Voorbeeldafbeelding van 1200×630 met het sitemerk (dezelfde vorm als `favicon.svg`) en de naam in beide talen. Tags `og:image`, `og:image:alt`, `og:site_name`, `twitter:card` in `index.html` en op `/privacy`, `/terms` (daar ook eigen `og:title`, `og:description`, `og:url`).
- **8.** Fout gevonden die ook op de productiesite staat: `favicon-192.png` en `favicon-512.png` zijn niet te ontcijferen (beschadigde gegevensstroom), dus het app-pictogram op telefoons en in het manifest werkte niet. Alle PNG-pictogrammen opnieuw getekend uit `favicon.svg`; `favicon.ico` (16/32/48) toegevoegd omdat browsers het zelf opvragen (was 404).
- **9.** `public/sitemap.xml` met alleen de twee openbare pagina's; de site is privé, de rest blijft `Disallow`. `robots.txt` laat pictogrammen en de voorbeeldafbeelding toe, anders kunnen sociale netwerken de afbeelding niet tonen.

Test `tests/eenheid/site-001-metadata.test.ts`: 21/21 (met volledige PNG-controle op controlegetallen).

Terloops een fout uit punt 19 verholpen: het tabblad «Bezoeken» las het serverantwoord zonder het veld `data` en werd een zwarte pagina; het antwoord wordt nu juist gelezen, test `site-001-analyse` aangevuld (13/13).

| Voor | Na |
|---|---|
| ![voor](schermafdrukken/p06-09-voor.webp) | ![na](schermafdrukken/p06-09-na.webp) |
| — | ![aanmeldscherm met nieuwe titel](schermafdrukken/p06-vhid-na.webp) |
| — | ![voorbeeld](schermafdrukken/p07-og-na.webp) |
| ![voor](schermafdrukken/p08-iconen-voor.webp) | ![na](schermafdrukken/p08-iconen-na.webp) |

### 10. Alternatieve teksten bij afbeeldingen

Alle 51 JSX-afbeeldingen in `src/` en `index.html` gecontroleerd: geen afbeelding zonder `alt`-attribuut. Een lege `alt` (29 plaatsen) alleen bij decoratieve beelden (avatar naast de naam, miniatuur in een knop met `aria-label`), zoals WCAG 1.1.1 vraagt. Fout: vlag en wapen van een plaats (`src/merk/PlaatsKeten.tsx`) hadden een lege `alt`, hoewel ze inhoud dragen; nu «Vlag: <naam>» / «Wapen: <naam>».
Nieuwe bewakingstest `tests/eenheid/site-001-alt.test.ts`: 4/4 — laat geen nieuwe afbeelding zonder `alt` door.

| Voor | Na |
|---|---|
| ![voor](schermafdrukken/p10-voor.webp) | ![na](schermafdrukken/p10-na.webp) |

### 11. Afbeeldingen comprimeren

Overzicht: 1835 afbeeldingen, 8,38 MB; daarvan 1744 wapens en vlaggen in `webp` (gemiddeld 4,7 kB — al gecomprimeerd), 67 `svg`, 24 `png`. De officiële logo's `src/merk/officieel/*.png` zijn met SHA-256 in `HERKOMST.json` vastgelegd als originelen van de aanbieder — bewust niet gewijzigd. Pictogrammen en voorbeeldafbeelding gecomprimeerd met `pngquant` + `optipng` zonder zichtbaar verlies: 69 319 → 47 395 B (−32 %), voorbeeldafbeelding 61 → 43 kB.

| Na (omvangtabel) | Voorbeeldafbeelding voor / na |
|---|---|
| ![na](schermafdrukken/p11-na.webp) | ![vergelijking](schermafdrukken/p11-og-na.webp) |

### 12. Laadsnelheid van de site

**Meetopstelling en werkwijze (`prestatie-meten`).** De metingen zijn uitgevoerd op de gebouwde productiebundels (`vite build` + `dist-server` met `brotli`/`gzip` in het geheugen en `Cache-Control: public, max-age=31536000, immutable`) in twee scenario's van telkens **3 herhalingen na een opwarmronde** per adres:
1) lokaal netwerk (`1366×900`);
2) trage mobiele telefoon (`390×844`, `4×` CPU-vertraging, `150 ms` netwerkvertraging, `9 / 3 Mbit/s`).

**Vastgestelde oorzaken van vertraging:**
1. In `src/main.tsx` werd `App` statisch op het hoogste niveau geïmporteerd, waardoor de lichte gastpagina `/toegang` en het `OAuth`-terugkeervenster de volledige kern van 511 kB gecomprimeerde code (666 kB totaal) ophaalden en verwerkten.
2. Op openbare aanmeldschermen zonder sessie werden `TechLaag` + `HulpVraag` (~131 kB gecomprimeerd) en ~30 modules van het luie `MeldingenPortaal` (dat bij een gesloten paneel meteen `null` teruggaf) voortijdig geladen.
3. `regels-opslag.ts` en `uitrol-achtergrond-beheer.ts` riepen eigenaarsroutes aan zonder sessie (twee nutteloze `401`-antwoorden waardoor het netwerk 15,5 s niet stilviel) en stuurden geen `meldingLichaam()` / `tabContext` mee, wat zelfs na aanmelding `401` gaf.

**Verbeteringen:** `App` wordt dynamisch geladen (`import('./App')`) alleen in de hoofdtak; `TechLaag` wacht op sessiebevestiging (`ecosystemSessionLikely` / `wachtOpSessieHint` / `listenCanonicalAuthChanges`); `MeldingenPortaal` wordt pas gemonteerd bij het openen van het paneel of een actieve minimale pil; `meldingen/regels` en `uitrol/achtergrond` controleren eerst de sessie en sturen de tabbladcontext mee. Nieuwe bewakingstest `tests/eenheid/site-001-snelheid.test.ts` — `9/9`, `maquette-mobiel-prestatie` — `19/19`, `perf-001` — `41/41`, `tech-bundels-controle` — `OK`.

| Scenario (mediaan van 3 ronden, spreiding min–max) | Voor | Na | Verschil |
|---|---|---|---|
| `id/` · lokaal netwerk · omvang / `4xx`-fouten | `1013 kB` (`1013–1013`) / `2` | `873 kB` (`720–873`) / `0` | **−140 kB (−13,8 %)**, **`4xx`: 2 → 0** |
| `id/` · lokaal netwerk · `LCP` / netwerkstilte | `572 ms` (`508–604`) / `15 510 ms` | `308 ms` (`0–344`) / `1 475 ms` | **−46,2 % `LCP`**, **×10,5 snellere stilte** |
| `id/` · lokaal netwerk · lange taken (> 50 ms) | `2` (`262 ms`) | `2` (`148 ms`) | **−114 ms (−43,5 %)** |
| `id/` · telefoon 4G `×4` CPU · omvang / lange taken | `938 kB` (`937–1013`) / `7` (`1679 ms`) | `763 kB` (`763–763`) / `4` (`467 ms`) | **−175 kB (−18,7 %)**, **−72,2 % CPU-blokkering** |
| `id/toegang` · lokaal netwerk · omvang / `load` / `LCP` | `666 kB` / `329 ms` (`316–336`) / `352 ms` | `220 kB` / `210 ms` (`174–241`) / `236 ms` | **−446 kB (−67,0 %)**, **−36,2 % `load`** |
| `id/toegang` · lokaal netwerk · lange taken | `1` (`96 ms`) | `0` (`0 ms`) | **−100 % (0 lange taken)** |
| `id/toegang` · telefoon 4G `×4` CPU · zuivere ronde | `666 kB`, `load 2044 ms`, `LCP 2288 ms` (time-outs > 60 s) | `220 kB`, `load 1241 ms`, `LCP 1244 ms`, `FCP 664 ms` (0 time-outs) | **−39,3 % `load`**, **−45,6 % `LCP`** |
| `hub/privacy` · statische HTML · lokaal / telefoon | `32 kB`, `load 45 ms` / `711 ms` | `32 kB`, `load 73 ms` / `565 ms` | onveranderd lichte serverpagina |

*Grenzen van bewijskracht:* de metingen zijn verricht op de geïsoleerde lokale proefomgeving met een lege kunstmatige databank en `CDP`-vertraging boven een lokale `TLS`-verbinding (waarbij de planner van de headless browser in een VM zonder grafische versneller soms ~42 s timerpauze toevoegt, zichtbaar in de bovengrens van de `4G`-spreiding); deze cijfers bewijzen de kleinere netwerkomvang en lagere processorbelasting, maar vervangen geen meting over de echte tunnel van de productieserver.

| Voor | Na |
|---|---|
| ![voor: 1013 kB op aanmelden, 666 kB op /toegang](schermafdrukken/p12-kaart-voor.webp) | ![na: 873 kB op aanmelden, 220 kB op /toegang, 0 4xx-fouten](schermafdrukken/p12-kaart-na.webp) |

### 13. Kleurcontrast

De bewaker `scripts/kleur-contrast-controle.mjs` (2190 paren in 30 paletten, beide weergaven) is groen. Daarnaast zijn de weergegeven pagina's gecontroleerd met axe-core 4 (regel `color-contrast`, WCAG 2.1 AA): aanmelden met toestemmingsband, gasttoegang, pagina 404 en beheer — 0 schendingen. Op `/privacy` en `/terms` zijn twee fouten in `public/juridisch.css` gevonden:
- datum van de versie `#6a7580` op `#f7f8fa` — 4,42:1 (vereist 4,5:1) → `#5f6a75`, 5,19:1; in donkere weergave `#a3adb7`, 7,82:1;
- **in donkere weergave hadden alle koppelingen 2,64:1**: het blok `@media (prefers-color-scheme: dark)` stond boven de regel `a{color:#2f6f73}`, die het overschreef. Het blok staat nu aan het einde van het bestand — 7,15:1.

Na de correctie: 0 schendingen in lichte en donkere weergave.

| Voor | Na |
|---|---|
| ![voor](schermafdrukken/p13-voor.webp) | ![na](schermafdrukken/p13-na.webp) |
| ![voor, donker](schermafdrukken/p13-voor-donker.webp) | ![na, donker](schermafdrukken/p13-na-donker.webp) |

### 14. Geschiktheid voor mobiel

Nieuwe meting van weergegeven pagina's op breedtes van 320, 360, 390 en 768 pixels (zijwaarts schuiven, elementen voorbij de rechterrand, aanraakdoelen kleiner dan 24×24 volgens WCAG 2.2 · 2.5.8, tekst kleiner dan 12 pixels): aanmelden `id/`, gasttoegang `id/toegang`, `/privacy`, `/terms`, 404-pagina, e-mail. **Voor — 174 fouten, na — 0.** Verholpen:
- **`/privacy` en `/terms` schoven zijwaarts** op 320 (inhoudsbreedte 330 en 356 pixels): lange woorden en adressen braken niet af. Toegevoegd: `overflow-wrap:break-word` en `hyphens:auto`, voor `code` — `overflow-wrap:anywhere`; de kop `h1` schaalt met `clamp(1.4rem, 6.5vw, 1.7rem)`;
- **`code` was 11,44 pixels**: zonder uitdrukkelijke lettertypefamilie verkleint de browser het vastebreedtelettertype. Er is nu een uitdrukkelijke familie opgegeven;
- **te kleine aanraakdoelen**: de navigatiekoppelingen van de juridische pagina's, de koppelingen «Beleid» / «Voorwaarden» en het vakje «Onthouden» op het aanmeldscherm zijn nu minstens 24 pixels hoog; de taalknop — 0,76 rem;
- **Fastmail op de e-mailbaan** heeft een echte aanmeldknop (IMAP), maar had geen eigen plek en stond afgesneden in een hoek op een breed scherm. Nu staan de zeven enveloppen zonder overlapping: op een breed scherm staat Fastmail boven naast Outlook, op mobiel drie aan elke kant; de test `mail-orbit-001` controleert nu dat elk van de 7 aanbieders een plek op de baan heeft (voor de wijziging faalde hij: 16/17, nu 18/18).

Tests: `mail-orbit-001` 18/18, `mailmob-001` 22/22, `site-001-404` 24/24.

| Voor | Na |
|---|---|
| ![voor: 174 fouten](schermafdrukken/p14-kaart-voor.webp) | ![na: 0 fouten](schermafdrukken/p14-kaart-na.webp) |
| ![voor: privacy op 320](schermafdrukken/p14-privacy-320-voor.webp) | ![na](schermafdrukken/p14-privacy-320-na.webp) |
| ![voor: terms op 320](schermafdrukken/p14-terms-320-voor.webp) | ![na](schermafdrukken/p14-terms-320-na.webp) |
| ![voor: aanmelden op 320](schermafdrukken/p14-id-320-voor.webp) | ![na](schermafdrukken/p14-id-320-na.webp) |
| ![voor: Fastmail afgesneden in de hoek](schermafdrukken/p14-mail-breed-voor.webp) | ![na: Fastmail op de baan](schermafdrukken/p14-mail-breed-na.webp) |
| ![voor: e-mail, telefoon](schermafdrukken/p14-mail-mobiel-voor.webp) | ![na](schermafdrukken/p14-mail-mobiel-na.webp) |

### 15. Eigen 404-pagina

De pagina «Pagina niet gevonden» (`src/NietGevonden.tsx`) bestond al, maar had vier fouten — alle verholpen:
- **«zachte 404»:** de server antwoordde op elk onbekend adres met 200, zodat zoekmachines en koppelingscontroles het als echte pagina zagen. Nu voert `server/platform/onbekend-pad.ts` dezelfde functie `resolve` uit `canonical-service.js` uit als de browser (in een afgeschermde `vm`-context, zonder tweede lijst van tabbladen), en antwoordt de server bij een onbekend adres met **404**. Tabbladen, oude adressen en aliassen, gasttoegang `id/toegang`, OAuth-terugkeer en gedeelde cloudkoppelingen blijven 200. Bij elke fout in de controle: oud gedrag (200);
- **zonder aanmelding** zag men het hele dienstenmenu (op hub bedekte het op 1366 breed ook de kaart), en op andere diensten in plaats van 404 het aanmeldscherm. Nu staat de 404-pagina zonder aanmelding op zichzelf, gecentreerd; met aanmelding de gewone schil (geen bedekking);
- **gecodeerd pad** (`/%D1%89%D0%BE`) → getoond zoals een mens het leest (`/що`);
- titel van het tabblad — «Сторінку не знайдено — <служба>» / «Pagina niet gevonden — <dienst>».

Bewakingstest `tests/eenheid/site-001-404.test.ts` — 24/24. axe-core — 0 schendingen.

| Voor | Na |
|---|---|
| ![voor: menu bedekt de kaart](schermafdrukken/p15-voor.webp) | ![na](schermafdrukken/p15-na.webp) |
| ![voor: pad gecodeerd](schermafdrukken/p15-voor-kodovanyi.webp) | ![na: pad gedecodeerd](schermafdrukken/p15-na-kodovanyi.webp) |
| ![voor: e-mail toont aanmelden](schermafdrukken/p15-voor-mail.webp) | ![na: e-mail](schermafdrukken/p15-na-mail.webp) |
| ![voor: telefoon](schermafdrukken/p15-voor-mobiel.webp) | ![na: telefoon](schermafdrukken/p15-na-mobiel.webp) |
| ![voor: statuscodes](schermafdrukken/p15-kody-voor.webp) | ![na: statuscodes](schermafdrukken/p15-kody-na.webp) |
| | ![na: Nederlands](schermafdrukken/p15-na-nl.webp) |
| | ![na: aangemeld, zonder bedekking](schermafdrukken/p15-na-aangemeld.webp) |

### 16. Kapotte koppelingen

Een nieuw hulpmiddel doorloopt weergegeven pagina's zonder aanmelding (aanmelden, gasttoegang, `/privacy`, `/terms`, 404, e-mail), verzamelt alle `a`, `link`, `img`, `script`, leest `sitemap.xml` en voegt de vaste adressen uit de code toe (`src/`, `backend/`, `public/`, `index.html`). Gecontroleerd: 305 interne adressen op de proefopstelling en 3 externe (Google-beleidspagina, Belgische gegevensbeschermingsautoriteit) — alle externe werken.

De eerste ronde toonde 181 «kapotte» adressen, maar dat was een fout in het hulpmiddel zelf: verzoeken van Playwright negeerden de naamomleiding en gingen naar de productiesite met de oude bouw (de productiesite werd alleen gelezen). Na de verbetering bleven 9 kandidaten over, elk met de hand nagegaan:
- **echte fout:** het bevestigingsvenster (`src/platform/bevestig-toegang.tsx`) opent op elke dienst, ook mcp en api, maar de koppeling «naar aanmeldmethoden» was relatief (`/aanmeldmethoden`) — daar leidde ze naar 404. Nu is het adres absoluut `https://id.tarasevych.com/aanmeldmethoden`, zoals in `kluis-poort.tsx`;
- `/methods`, `/sharing`, `/audit`, `/ai` — niet kapot: deze onderdelen verschijnen alleen op hun eigen diensten (id en admin), waar de paden openen (200);
- `mcp.tarasevych.com/Grok`, `/claude`, `/mcp` — adressen van de aparte MCP-brug (poort 8091), die op de proefopstelling ontbreekt;
- `/bestaat-niet` — bewuste controle van de 404-pagina.

Daarnaast is de naam gelijkgetrokken: de pagina en de voetregel hadden «Умови користування», de app «Умови використання». Nu overal «Умови використання», zoals in de opdracht van de eigenaar. Zonder de variabele `MR_EIGENAAR_NAAM` belandde een tweetalige vervanging in een eentalige zin («власник — власник / eigenaar»). Nu heeft elke taal een eigen vervanging: «приватна особа» / «een particulier». Evenzo gaf het ontbreken van `MR_CONTACT_EMAIL` «…активність на на запит / op aanvraag». Nu heeft elke zin een natuurlijke vervanging in de eigen taal («meldt verdachte activiteit bij de eigenaar», «Adres op aanvraag»).

Nieuwe bewakingstest `tests/eenheid/site-001-koppelingen.test.ts` — 6/6: gedeelde onderdelen `src/platform/**` hebben geen relatieve `href`; `sitemap.xml` en `robots.txt` wijzen naar iets bestaands; elk vast bestand uit `index.html` en de juridische pagina's staat in `public/`. `juridisch.test.ts` — 12/12.

| Voor | Na |
|---|---|
| ![voor: kandidaten](schermafdrukken/p16-kaart-voor.webp) | ![na](schermafdrukken/p16-kaart-na.webp) |
| ![voor: «Умови користування», «власник — власник / eigenaar»](schermafdrukken/p16-terms-voor.webp) | ![na](schermafdrukken/p16-terms-na.webp) |

### 17. Validatie van alle formulieren

**Server.** Een nieuw hulpmiddel stuurt naar elk van de 50 openbare POST-routes (aanmelden, gasttoegang, toegangsverzoeken, registratie van aanmeldmethoden enz.) acht kapotte inhouden: geen JSON, een lijst, `null`, een tekenreeks, verkeerde typen, te lange tekenreeksen, stuurtekens, een inhoud van 2 MB — samen 400 gevallen. Geen enkele crash (500 of verbroken verbinding): 116 × 400, 100 × 413, 63 × 401, 42 × 404 (geen dergelijke poging, transactie of ingeschakelde methode), 12 × 403, 6 × 409, 1 × 429 — steeds met een redencode; 48 × 200 — alleen-lezen routes (catalogus) die de kapotte inhoud gewoon negeren. De enige 12 antwoorden 503 zijn `ACCESS_WEBAUTHN_DISABLED` op twee eigenaarsroutes waar deze mogelijkheid op de proefomgeving bewust uit staat; dat is geen fout.

**Browser.** Het hulpmiddel controleert het gastformulier en het wachtwoordformulier zoals een mens en een schermlezer ze zien. Op de oude bouw — 7 fouten:
- een gastcode getypt op een Oekraïense indeling (А, В, Е, К, М, Н, О, Р, С, Т, Х, І) werd door de server geweigerd, hoewel hij er juist uitziet;
- ongeldige tekens (bijvoorbeeld U of «!») werden pas na weigering door de server zichtbaar;
- na weigering werd het veld niet als onjuist gemarkeerd (`aria-invalid`), was de melding niet aan het veld gekoppeld (`aria-describedby`) en ging de focus verloren — hetzelfde in het wachtwoordformulier (adres en wachtwoord).

**Verbeteringen:**
- nieuwe module `src/gast-code.ts`: Cyrillische dubbelgangers worden al tijdens het typen Latijn; ongeldige tekens worden meteen met uitleg getoond (`role=alert`); teller «N van 16 ingevoerd»; de knop «Verzenden» werkt alleen bij een volledige code; een code uit de koppeling `#code=` krijgt dezelfde opschoning;
- `src/GastToegang.tsx`: het veld heeft `aria-invalid` en `aria-describedby` naar de hint, de tekenmelding en de serverfout; na weigering keren focus en selectie terug naar het veld;
- `src/aanmelden/AanmeldZonderGoogle.tsx`: de foutmelding heeft een eigen `id`, de velden adres, wachtwoord en code worden gemarkeerd en verwijzen ernaar; na weigering komt de focus in het wachtwoordveld; `src/geheim/GeheimInvoer.tsx` kreeg de eigenschap `ariaInvalid`.

Herhaalde controle in de browser — 0 fouten. Nieuwe bewakingstest `tests/eenheid/site-001-formulieren.test.ts` — 22/22.

| Voor | Na |
|---|---|
| ![voor: overzicht](schermafdrukken/p17-kaart-voor.webp) | ![na](schermafdrukken/p17-kaart-na.webp) |
| ![voor: ongeldige tekens niet zichtbaar](schermafdrukken/p17-gast-ongeldig-voor.webp) | ![na](schermafdrukken/p17-gast-ongeldig-na.webp) |
| ![voor: wachtwoordfout zonder veldmarkering](schermafdrukken/p17-wachtwoord-fout-voor.webp) | ![na](schermafdrukken/p17-wachtwoord-fout-na.webp) |

### 18. Bescherming tegen spam

De site heeft geen open formulieren voor anonieme berichten (contactformulier, vrije registratie): alles wat zonder aanmelding gegevens aanneemt, is aanmelden, de gastcode, gedeelde koppelingen, terugroepadressen van diensten en de MCP-connector. Bescherming tegen spam betekent hier dus snelheidslimieten, tellers voor mislukte pogingen en controle van handtekeningen. Een lokveld is niet nodig: er is geen formulier dat een robot zonder geheim kan invullen.

**Inventaris.** Van de 56 openbare POST-routes (zonder sessie) hebben er 23 een strikte limiet per IP in `server/start.ts` (`STRIKTE_LIMIETEN`; bij een databasestoring weigeren in plaats van doorlaten) en 33 alleen de algemene grens van 600/min. Voor elk van die 33 is uitgezocht waarom dat volstaat: een eigen teller (code in het Telegram-venster — pauze en uitschakeling; gedeelde koppelingen — code van 192 bits, 120/min per IP en 10 wachtwoordpogingen per 5 min), een verplichte handtekening (GitHub, Telegram, Google, Microsoft), een toegangstoken (extensie, agenten, MCP), alleen lezen of idempotent afmelden. Een toegangsverzoek van een nieuwe gebruiker heeft al een grens van 5/uur per account en 30/uur per IP, en de eigenaar krijgt maar één melding.

**Live controle op de proefomgeving.** De eerste ronde toonde twee limieten die «niet werkten» — de oorzaak lag bij de proefomgeving: `E2E_LOKALE_LIMIETEN=1` vermenigvuldigt de strikte limieten met 20 voor lokale browsertests. Zonder die factor, zoals op de productiesite, werken alle 6 gecontroleerde limieten precies volgens de instellingen: gastcode en oude wachtwoordaanmelding — blokkade na 5 mislukte pogingen; aanmelden met wachtwoord — 429 vanaf de 11e poging; start van aanmelden zonder Google — vanaf de 31e; registratie van een MCP-client — vanaf de 21e; gedeelde koppeling — vanaf de 121e. De vensters zijn vast (60 s), daarom zijn de reeksen 2 × de limiet plus marge lang. De mens ziet de uitleg «Te veel pogingen. Probeer het over ~N min opnieuw» (uk + nl).

**Nieuwe bewakingstest** `tests/eenheid/site-001-spam.test.ts` — 50/50. Hij leest `PUBLIEKE_ROUTES` en `STRIKTE_LIMIETEN` en eist voor elke openbare POST-route een strikte limiet of een vastgelegde eigen bescherming met een merkteken dat in de code te vinden is. Daarnaast controleert hij: raadbare geheimen (wachtwoorden, gastcode, koppelcode van een agent, Telegram-code, sessieoverdracht, MCP-registratie en -tokens) hebben juist een strikte limiet; alle strikte limieten weigeren bij een databasestoring; de factor ×20 werkt alleen bij de waarde `1` en ontbreekt in `deploy/`. Een nieuwe route zonder bescherming glipt er niet meer ongemerkt door.

| Voor | Na |
|---|---|
| ![voor: limieten niet aangetoond, geen bewaking](schermafdrukken/p18-kaart-voor.webp) | ![na: 6 van 6 limieten, bewaking 50/50](schermafdrukken/p18-kaart-na.webp) |

### 19. Siteanalyse (samen met punt 5 uitgevoerd)

De serverkant bestond al (`backend/privacy.ts`: toestemming standaard uit, anonieme dagtellers), maar de interface riep haar nooit aan en niemand las de tellers. Nu: na toestemming één gebeurtenis `bezoek.<dienst>` per tabbladsessie (zonder paginapad, id, IP of apparaat); een beheerdersroute `POST /api/owner/admin/analyse-overzicht` (`admin.read`, alleen lezen) en een tabblad «Bezoeken» in «Diagnostiek» met perioden van 7/30/90 dagen. Geen externe analysediensten — nul nieuwe kosten en geen doorgifte aan derden.
Test `tests/eenheid/site-001-analyse.test.ts`: 12/12 (met een echte PostgreSQL 18-database).

| Voor | Na |
|---|---|
| ![voor](schermafdrukken/p19-analyse-voor.webp) | ![na](schermafdrukken/p19-analyse-na.webp) |

### 20. Één duidelijke oproep tot actie

**Controle «voor».** Het hulpmiddel `cta.mjs` bekeek 6 kernschermen (`id/` nieuw toestel, `id/` met bewaard account, `mail/`, `id/toegang`, `id/bestaat-niet`, `hub/privacy`) en beoordeelde de visuele hiërarchie van de knoppen en koppelingen in het hoofdgebied (buiten de bovenbalk met taal/thema, de juridische voetregel en de wettelijk gelijkwaardige knoppen van de toestemmingsbalk). Twee fouten gevonden:
1. Op het aanmeldscherm met een bewaard account was de kaart van de gebruiker bleek en ondergeschikt, terwijl de knop «Aanmelden met Google» eronder donker gevuld bleef als hoofdactie — de nevenactie overschreeuwde het snelle aanmelden van de eigenaar van het toestel.
2. Op de openbare juridische pagina's `/privacy` en `/terms` ontbrak in de kop een herkenbare hoofdknop terug naar de ruimte (`0` hoofdacties — enkel gewone tekstkoppelingen).

**Verbeteringen:**
- In `src/CanoniekOmlijsting.tsx`, `src/aanmeld-herontwerp.css` en `src/maquette-kern/maquette-aanmelden.css` kreeg de eerste bewaarde accountkaart `data-hoofdactie="true"` en de opvallende opmaak van de hoofdknop (contrast > 10:1), terwijl de Google-knop en extra methoden eronder een rustige omlijnde weergave `data-hoofdactie="false"` krijgen. Zonder bewaard account blijft de eerste aanmeldmethode de enige hoofdactie.
- In `backend/juridisch.ts` en `public/juridisch.css` is de koppeling «Мій простір · Mijn Ruimte» in de kop vormgegeven als de enige opvallende pilknop (contrast 8,1:1 in lichte en 9,6:1 in donkere weergave; `axe-core` — 0 schendingen). Op de 404-pagina (`src/NietGevonden.tsx`) zijn hoofd- en nevenactie expliciet gemarkeerd.

Herhaalde controle met `cta.mjs` — **0 fouten** (6 van 6 schermen hebben precies 1 hoofdactie). Nieuwe bewakingstest `tests/eenheid/site-001-cta.test.ts` — `8/8`, `aanmelden-integ` — `43/43`, `juridisch` — `12/12`.

| Voor | Na |
|---|---|
| ![voor: 2 fouten bij hoofdactie](schermafdrukken/p20-kaart-voor.webp) | ![na: 0 fouten op 6 schermen](schermafdrukken/p20-kaart-na.webp) |
| ![voor: Google-knop overschreeuwt bewaard account](schermafdrukken/p20-bewaard-voor.webp) | ![na: bewaard account is de enige hoofdactie](schermafdrukken/p20-bewaard-na.webp) |
| ![voor: kop van privacybeleid zonder hoofdknop](schermafdrukken/p20-privacy-voor.webp) | ![na: duidelijke knop terug naar de ruimte](schermafdrukken/p20-privacy-na.webp) |

### Taalzuivering op besluit van de eigenaar («акаунт» → «обліковий запис»)

Op uitdrukkelijk besluit van de eigenaar is het anglicisme «акаунт» in alle naamvallen en vormen overal vervangen door het zuivere Oekraïense «обліковий запис» in de interfacecode, gedeelde modules, servermeldingen, zoekwoordenboeken en uitrolscripts (`src/`, `shared/`, `backend/`, `server/`, `public/`, `deploy/`, `index.html` — samen 852 voorkomens in 285 bestanden; het ontwerp van het accountcentrum is opnieuw opgebouwd via `scripts/identiteit-maquette/bouw.mjs` en de zoekindex `shared/zoek-ui-knoppen.generated.ts` is bijgewerkt voor 2439 elementen). Het ondertekende browserextensiepakket `extension/` versie `0.9.7` bleef bewust ongewijzigd om de geldige `CRX3`-handtekening van de eigenaar te behouden tot herondertekening.

Een vergelijkende proef van alle 638 eenheidstestbestanden ten opzichte van de basis en gerichte nacontroles bevestigden 0 regressies (daarbij zijn de 404-verwachtingen in `maquette-001-kern.test.ts` en `ui-audit-g.test.ts` gelijkgetrokken). Bewakingstest `tests/eenheid/site-001-akaunt.test.ts` (8/8) toegevoegd. Dit onderdeel werd voorbereid door `Claude Opus 5.5 (High)` via `Antigravity Google` en na onderbreking door limietuitputting gecontroleerd en afgerond door `Gemini 4 Carbon High` van `Google Antigravity`.

| Voor | Na |
|---|---|
| ![voor: 852 voorkomens in 285 bestanden](schermafdrukken/akaunt-kaart-voor.webp) | ![na: 0 voorkomens, bewaking 8/8](schermafdrukken/akaunt-kaart-na.webp) |
| ![voor: oude Oekraïense formulering op gasttoegang](schermafdrukken/akaunt-toegang-voor.webp) | ![na: zuivere Oekraïense formulering op gasttoegang](schermafdrukken/akaunt-toegang-na.webp) |

### 21. Knoppen en interactieve elementen

**Controle «voor».** Het eind-tot-eindhulpmiddel `knoppen.mjs` controleerde op de lokale proefomgeving de interactieve elementen zowel zonder aanmelding (`id/`, `/toegang`, `/privacy`, 404-pagina) als met aanmelding als eigenaar op een eenmalige `rook`-server (`id/` instellingencentrum en het mobiele werkblad `hub/` op 390×844). Vier fouten gevonden:
1. Op de gasttoegangspagina `/toegang` (`src/GastToegang.tsx`) toonde de taalwisselaar `.gast-taal` de zichtbare tekst `NL` / `UA`, maar miste die zichtbare tekst in `aria-label` — een ernstige schending van WCAG 2.5.3 (`label-content-name-mismatch` in `axe-core`, breekt spraakbediening).
2. Aangemeld in het instellingencentrum `id/` stuurde het ontwerp `src/identiteit/maquette/IdentiteitMaquette.tsx` bij elke achtergrondlezing een verzoek `POST /api/owner/workspaces/list` naar een niet-bestaande route, wat telkens een `404`-netwerkfout veroorzaakte.
3. Na bevestiging van de sessie op `id/` bleef de tabbladtitel `document.title` staan op het aanvankelijke «Вхід — Мій простір» / «Aanmelden — Mijn Ruimte» in plaats van «Налаштування — Мій простір» / «Instellingen — Mijn Ruimte» (en bij taalwisseling in andere diensten werd de titel evenmin zonder herladen bijgewerkt).
4. Op een nieuw leeg werkblad `WerkbladV3` (`src/werkblad/WerkbladV3.tsx`) werd buiten de bewerkmodus enkel een leeg canvas getekend zonder verklarende kaart of knop om widgets toe te voegen of de standaardindeling te plaatsen.

**Verbeteringen:**
- `src/GastToegang.tsx`: de toegankelijke naam `aria-label` van `.gast-taal` begint nu met het zichtbare opschrift `MOVA_NAAM` (`NL — перемкнути мову на нідерландську` / `UA — taal wisselen naar Oekraïens`).
- `src/identiteit/maquette/IdentiteitMaquette.tsx`: de aanroep `/api/owner/workspaces/list` is vervangen door het canonieke `/api/owner/session/bootstrap`, dat de lijst `workspaces` zonder enige `404`-fout teruggeeft.
- `src/VerenigdDienstApp.tsx` en `src/App.tsx`: reactieve synchronisatie van `document.title` met de sessiestatus en de gekozen taal toegevoegd (met behoud van de `[ТЕХ]` / `[TECH]`-aanduiding van de technische strook en de eigen titel van de 404-pagina).
- `src/werkblad/WerkbladV3.tsx`: op een leeg werkblad verschijnt nu de uitnodigende kaart `.wb-leeg-stol` (`data-wb-leeg="1"`, `data-wb-aantal`) met twee acties — de hoofdknop «Uit bibliotheek toevoegen» en de nevenknop «Standaardindeling» (zet de standaardset voor de huidige toestelklasse klaar en bewaart haar). De zoekindex van de interface is bijgewerkt (2440 elementen).

Herhaalde proef met `knoppen.mjs` — **0 fouten** (11 van 11 live scenario's geslaagd). Nieuwe bewakingstest `tests/eenheid/site-001-knoppen.test.ts` — `7/7`, aangrenzende tests `werkblad-hoek-20261115` (`9/9`) en `identiteit-maquette` (`56/56`) groen.

| Voor | Na |
|---|---|
| ![voor: 4 fouten bij interactieve elementen](schermafdrukken/p21-kaart-voor.webp) | ![na: 0 fouten in 11 live scenario's](schermafdrukken/p21-kaart-na.webp) |
| ![voor: leeg mobiel canvas zonder uitleg](schermafdrukken/p21-werkblad-voor.webp) | ![na: kaart voor leeg werkblad met acties](schermafdrukken/p21-werkblad-na.webp) |
| — | ![na klik op «Standaardindeling»](schermafdrukken/p21-werkblad-standaard-na.webp) |

### 22. Foutregistratie en bewaking

**Controle van de bestaande bewakings- en foutregistratielagen:**
- **Vangnet van het serverproces (`server/platform/proces-vangnet.ts`, `server/start.ts`):** onopgevangen uitzonderingen en afgewezen beloften worden zonder verzoekinhoud of geheimen in het serverjournaal vastgelegd, zodat één fout niet alle sessies en geheugensleutels verbreekt; bij meer dan 50 fouten binnen 60 s stopt het proces met code `1` voor een schone herstart via `systemd`. De vertraging van de gebeurtenislus wordt gemeten met `monitorEventLoopDelay`.
- **Gezondheidscontroles (`/__gezondheid` en `/__gezondheid?diep=1`, `backend/diepe-gezondheid.ts`):** de basiscontrole geeft `{"ok":true,"db":true}`; de diepe controle vanaf `127.0.0.1` toetst in 20 ms de database, een proefsessie van de technische ruimte v2, uitgifte en intrekking van het toegangskoekje voor `/assets/tech/*` en de aanwezigheid van de gebouwde modules, terwijl elk verzoek met een tunnelkop (`cf-connecting-ip`) `403 {"ok":false,"fout":"ALLEEN_LOKAAL"}` krijgt.
- **Ontvanger voor clientstoringen en lekvrije logboeken (`backend/toegangsfout-tellers.ts`, `shared/beheer-journaal.ts`):** `401`/`403`/`404`-antwoorden en meldingen van niet-geladen modules (`POST /api/storing/tech-bundel`) worden per uur in 6 groepen geteld zonder IP-adressen of gebruikers; `meldingen-register-controle.mjs` bevestigde alle 333 serveractiecodes en 537 tweetalige omschrijvingen (`overig: 0`). De nazorgdienst `deploy/uitrol/mijn-ruimte-nazorg.sh` bewaakt elke minuut de gezondheid en weergave en draait bij uitval automatisch terug naar de vorige uitgave.

**Gevonden en verholpen fouten:**
1. **De eenmalige weergavestand `server/rook.ts` stopte met code `2`** op een verse database met de vlag `tech-ruimtes-v2`: `POST /api/owner/tech/activeren` gaf `409 GEBRUIK_RUIMTES_V2`. Nu voert de stand bij `409 GEBRUIK_RUIMTES_V2` een herbevestiging op `hub` uit, start hij de technische ruimte v2 via `POST /api/owner/hub/tech/ruimtes/starten` en haalt hij via `POST /api/owner/tech/status` alle 3 cookies op (inclusief `mr_tech_asset` voor `/assets/tech/*`). Een live proef met het ongewijzigde `dist-server/rook.mjs` opende `https://admin.tarasevych.com/diagnostiek` in de technische ruimte met status `200` en `0` fouten.
2. **Verouderde verwachting in `tests/eenheid/rook-controle-20261022.test.ts` (`39/40`):** de test rekende op 13 pagina's in `paginaLijst` terwijl dat er na toevoeging van `crm` 14 zijn — bijgewerkt (`40/40`).

Nieuwe bewakingstest `tests/eenheid/site-001-monitoring.test.ts` — `7/7`, aangrenzende tests `rook-controle-20261022` (`40/40`), `beheer-diagnostiek-rook-20261022` (`26/26`) en `uitrol-nazorg-rook-20261022` (`13/13`) alle groen.

| Voor | Na |
|---|---|
| ![voor: server/rook.ts stopt met code 2 bij ruimtes v2](schermafdrukken/p22-kaart-voor.webp) | ![na: 0 fouten, alle controles groen](schermafdrukken/p22-kaart-na.webp) |
| — | ![live Diagnostiek-paneel in de technische ruimte via het herstelde rook.ts](schermafdrukken/p22-diagnostiek-na.webp) |

### 23. Reservekopieën van de database

**Controle van de reservekopieketen (`deploy/backup-maken.sh`, `mijn-ruimte-backup.timer`, `mijn-ruimte-backup.service`, `installeer-app.sh`):**
- Elke nacht om `03:30` (`Persistent=true`) en automatisch vóór elke uitgave-installatie en migratie (`installeer-app.sh` breekt de installatie na twee mislukte pogingen af) draait `mijn-ruimte-backup.service` onder een aparte gebruiker met `ProtectSystem=strict`, `NoNewPrivileges=yes` en `RestrictSUIDSGID=no`.
- `deploy/backup-maken.sh` ontleedt `DATABASE_URL_SYSTEM` naar `PG*`-omgevingsvariabelen met `unset DUMP_URL` (geen wachtwoorden in procesargumenten), stuurt `pg_dump --format=custom --compress=6` rechtstreeks door `age --encrypt --recipients-file` zonder klare tekst op schijf (de privésleutel blijft enkel offline bij de eigenaar), sluit geheimen uit het systeemarchief uit, berekent `SHA256SUMS` en schrijft als laatste atomair het merkteken `KLAAR`. Zonder een `BYPASSRLS`-rol weigert `pg_dump` zelf een opname, zodat een onvolledige kopie van RLS-tabellen onmogelijk is.

**Kritieke bevinding en verbetering:**
- In het noodherstelscript voor een lege machine `deploy/archief-herstellen.sh` (`vidnovyty.sh`), de toelichting in `deploy/archief-maken.sh` en de handleidingen `deploy/ВІДНОВЛЕННЯ.uk.md` / `deploy/HERSTEL.nl.md` stond nog **`postgresql-17` / `PostgreSQL 17`**, terwijl de productiedatabase op **PostgreSQL 18** draait en een dump van formaat `Dump Version: 1.16-0` maakt die door `pg_restore` 17 wordt geweigerd (`unsupported version (1.16) in file header`), en de migraties PostgreSQL 18 vereisen. Alle herstelscripts en handleidingen zijn bijgewerkt naar **`postgresql-18` (`postgresql-client-18`, `PostgreSQL 18`)**.

**Live proef van maken én terugzetten:**
- Met een proefsleutelpaar van `age` is `deploy/backup-maken.sh` echt uitgevoerd tegen de lokale PostgreSQL 18.7-database, zijn alle controlesommen met `sha256sum -c SHA256SUMS` en de kop `age-encryption.org/v1` geverifieerd.
- Via `age --decrypt | pg_restore --no-owner --role=mijnruimte` is de kopie teruggezet in een schone tijdelijke PostgreSQL 18.7-database: **100 % overeenkomst** met de brondatabase (`208/208` migraties, `224/224` `app`-tabellen, `3322/3322` rijen in `app.records`, `193/193` tabellen met actieve rijbeveiliging RLS).
- Nieuwe bewakingstest `tests/eenheid/site-001-backups.test.ts` — `6/6`, aangrenzende test `archief-herstellen-20261116` — `19/19`.

| Voor | Na |
|---|---|
| ![voor: onverenigbaar postgresql-17 in vidnovyty.sh voor PG 18-dumps 1.16-0](schermafdrukken/p23-kaart-voor.webp) | ![na: PostgreSQL 18 gelijkgetrokken, live keten backup-maken.sh + age + pg_restore 100 % sluitend](schermafdrukken/p23-kaart-na.webp) |

### 24. Beveiligingskoppen en aanvraagbeperking

**Controle van de bestaande beveiligingslagen (`server/start.ts`, `server/platform/beveiliging.ts`, `shared/ip-limiet.ts`):**
- Alle antwoorden hadden al 6 kernkoppen: `Strict-Transport-Security: max-age=31536000; includeSubDomains`, een strikte `Content-Security-Policy` zonder `'unsafe-eval'` en zonder ingebedde scripts (`default-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; upgrade-insecure-requests`), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin` en `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()`.
- Een onbekende `Host`-kop wordt geweigerd met code `421`, een vreemde `Origin` op `/api/*` met code `403`, en `Server-Timing` wordt weggelaten op gevoelige aanmeldpaden en `4xx/5xx`-antwoorden.
- De tweelaagse aanvraagbeperking groepeert IPv6-adressen per `/64`-subnet, begrenst het geheugen op `600/min` (`100 000` sleutels), bewaart strikte emmers in PostgreSQL (`app.rate_limits`, `failClosed: true`, `Retry-After`) en blokkeert herhaald raden oplopend via `app.login_lockouts` (`15 min → … → 24 uur` vanaf 5 mislukte pogingen).

**Aanvulling met isolatiekoppen tussen domeinen:**
- Aan `BASE_HEADERS` in `server/start.ts` zijn drie ontbrekende moderne beveiligingskoppen toegevoegd:
  1. `Cross-Origin-Opener-Policy: same-origin-allow-popups` — isoleert het tabblad tegen vreemde sites en houdt zelf geopende aanmeldvensters van Google OAuth en Telegram intact;
  2. `Cross-Origin-Resource-Policy: same-site` — verbiedt het insluiten van interne antwoorden en modules door derden terwijl uitwisseling tussen alle eigen `*.tarasevych.com`-subdomeinen behouden blijft (voor `/og-afbeelding.png`, `favicon*` en het ingebedde Telegram-venster geldt `cross-origin`);
  3. `X-Permitted-Cross-Domain-Policies: none`.

Live controle op de proefomgeving bevestigde alle **9 beveiligingskoppen**. Nieuwe bewakingstest `tests/eenheid/site-001-beveiliging.test.ts` — `7/7`, aangrenzende tests `site-001-spam` (`50/50`) en `telegram-venster-20261114` (`99/99`) groen.

| Voor | Na |
|---|---|
| ![voor: 6 van 9 beveiligingskoppen, zonder COOP/CORP/X-Permitted-Cross-Domain-Policies](schermafdrukken/p24-kaart-voor.webp) | ![na: volledige set van 9 beveiligingskoppen en geverifieerde limieten, bewaking 7/7](schermafdrukken/p24-kaart-na.webp) |

### 25. Registratie, aanmelding en wachtwoordherstel

De volledige levenscyclus van het account is gecontroleerd op een actieve PostgreSQL 18.7-database met de drie standaardrollen (`mijnruimte_migrator`, `mijnruimte_app`, `mijnruimte_system`), afgedwongen rijbeveiliging (`rls-aan`) en Chromium:

1. **Vertraging in het legen van het vlaggengeheugen (`VLAG-001`) opgespoord en verholpen:**
   - in `backend/account-wissen.ts` wordt na `COMMIT` van `accountMeteenWissen` direct `wisVlagGeheugen()` aangeroepen, zodat een gewist account niet alleen uit `app.feature_flags.gebruikers` in PostgreSQL verdwijnt, maar ook meteen uit het geheugen van de server (zonder 15 seconden wachttijd);
   - in `tests/eenheid/identiteit-015-herstel.test.ts` (`24/27 → 27/27`) en `tests/eenheid/identiteit-015-sleutels-gasten.test.ts` (`28/32 → 38/38`) is `wisVlagGeheugen()` toegevoegd na rechtstreekse SQL-bijwerkingen `UPDATE app.feature_flags`;
   - na het instellen van de standaardrollen via `deploy/db-rollen-instellen.sh instellen` en `rls-aan` slaagde `toegangscodes.test.ts` volledig (`54/56 → 56/56`).
2. **Nieuwe ketenbewaker `tests/eenheid/site-001-aanmelden-herstel.test.ts` (`12/12`):**
   - **registratie van een nieuw account:** eerste aanmelding maakt het account aan in de stand `new` en houdt de werkruimte dicht (`403`) → `POST /api/owner/access/request` zet de stand op `pending` en meldt dit aan de eigenaar → goedkeuring door de eigenaar via `POST /api/owner/admin/access-requests/:id` zet de stand op `approved` en maakt de eigen werkruimte aan;
   - **aanmelden zonder Google:** weigering van te korte wachtwoorden (`< 10` tekens), `scrypt`-opslag, inschakelen van tweestapsverificatie (`TOTP`) met uitgifte van 10 eenmalige herstelcodes (alleen HMAC-SHA256-controlewaarden in de database), gelijke weigering `401 ACCESS_CREDENTIALS_INVALID` bij onjuist wachtwoord of ontbrekende/hergebruikte `TOTP`-stap, en sessie-aanmaak met geldig wachtwoord + verse `TOTP` (`authMethod = 'password'`) en WebAuthn-toegangssleutel (`passkey`);
   - **wachtwoord- en accountherstel:** de dienst verstuurt bewust geen onversleutelde herstelberichten per e-mail — herstel verloopt via een eenmalige herstelcode (eerste code opent de sessie en verlaagt het saldo `10 → 9`, hergebruik van dezelfde code geeft `401`), `stap-op` met een herstelcode om een nieuw wachtwoord in te stellen, of een beheerdersreset (`mustChange: true` → weigering `403 ACCESS_PASSWORD_MUST_CHANGE` tot een eigen wachtwoord is ingesteld); daarnaast zijn het 7-daagse herstel van een ontkoppelde aanmeldmethode (`method/herstel`) en het 30-daagse herstel van een verwijderd account met werkruimte (`account/recover`) bevestigd.

Alle **11 integratiereeksen** zijn voor 100 % geslaagd (**432/432** controles groen).

| Voor | Na |
|---|---|
| ![voor: 3 testreeksen met afwijkingen door vlaggengeheugen VLAG-001 en ontbrekende RLS-rollen](schermafdrukken/p25-kaart-voor.webp) | ![na: 432/432 controles in 11 reeksen voor registratie, aanmelden en herstel groen](schermafdrukken/p25-kaart-na.webp) |
| ![live aanmeldformulier zonder Google: toegangssleutel, wachtwoord en veld voor tweestapscode of herstelcode](schermafdrukken/p25-aanmelden-wachtwoord.webp) | ![live beveiligings- en herstelomgeving van de eigenaar op id.tarasevych.com/recovery](schermafdrukken/p25-kabinet-herstel.webp) |

### Aanvullende verbetering op opmerking van de eigenaar: behoud van e-mail-, bijlage- en paginastatus tussen subdomeinen en bij terugkeer naar het tabblad (`Gemini 4 Argon High` · `Google Antigravity`)

- **Direct openen van e-mail vanuit andere subdomeinen (`src/MailFunctioneelWeergave.tsx`, `src/mail-aanbieder-toestand.ts`):** de e-mailopname wordt vanaf het eerste beeld synchroon hersteld uit de browseropslag (`tsv:mail-bootstrap-cache-v1`, `sessionStorage` + `localStorage`, `loading = false`), en de labels worden synchroon hersteld uit `tsv:mail-labels-snapshot-v1` met een versheidsvenster van 5 minuten (`LABELS_FRESH_TTL_MS = 300 000`).
- **Behoud van berichtenlijst, geopend bericht en bijlagen (`src/GoogleMailWerkruimte.tsx`, `src/mail-bijlage-cache.ts`):** het versheidsvenster van de berichtenlijst is verhoogd van 20 s naar 5 min (`freshCacheTtlMs = 300 000`) en dat van de kopcontrole naar 15 min (`900 000`); bijlagegegevens per rij (`attachmentsByMessage`) worden bewaard in `MailListViewSnapshot` en in de tijdelijke status `tsv:mail-ui-context-v3` (`sessionStorage` + `localStorage`); `openMessageById` en `openAttachment` openen een al geladen bericht en bijlage (`sourceBlob` uit `CacheStorage` `tsv-mail-private-v2`) direct zonder terug te vallen naar de laadstand.
- **Rustige terugkeer naar het tabblad zonder overbodige voortgangsbalk (`src/VerenigdDienstApp.tsx`, `src/App.tsx`, `src/tech/tech-opslag.ts`, `src/tech/ruimtes/ruimtes-opslag.ts`, `src/platform/client.ts`, `src/navigatie-snel.ts`):** bij ongewijzigd account en ongewijzigde ruimte loopt de achtergrondcontrole bij terugkeer naar het tabblad (`visibilitychange` / `focus`) hoogstens eens per 5 min (`300 000` ms) voor sessie/e-mail en eens per 60 s voor de ruimtestatus, en achtergrondroutes (`ACHTERGROND_PAD`) starten geen zichtbare bovenbalk `#tsv-voortgang` op een al getekende pagina. De bewakingstest `tests/eenheid/site-001-snelheid.test.ts` is uitgebreid naar `16/16`.

| Voor | Na |
|---|---|
| ![voor: herhaald herladen van e-mail, bijlagen en pagina's bij terugkeer naar het tabblad en tussen subdomeinen](schermafdrukken/p12-mail-behoud-voor.webp) | ![na: direct herstel van e-mail, labels, geopend bericht en bijlagen uit lokale opslag zonder herladen, bewaking 16/16](schermafdrukken/p12-mail-behoud-na.webp) |

### Aanvullende verbetering op opmerking van de eigenaar: betrouwbaar verzenden van berichten en antwoorden, achtergrondverzending tussen subdomeinen en meldingsbox (`Gemini 4 Argon High` · `Google Antigravity`)

- **Oplossing voor de fout «Het antwoord kon nu niet worden verzonden. De tekst blijft in de editor staan.» (`backend/google-suite-mail-browser.ts`, `backend/mail-opstel.ts`, `backend/google-suite-inrichting.ts`):**
  1. In `POST /api/owner/mail/google-suite/thread` en `POST /api/owner/mail/google-suite/reply` worden automatisch bewaarde concepten (`!(message.labelIds || []).includes('DRAFT')`) uitgefilterd. Als doelbericht voor het antwoord wordt het laatste inkomende bericht (`lastIncoming`, waarbij de afzender verschilt van `mine`) gekozen en worden alle deelnemers (`participants`) uit de hele conversatie verzameld. Dit voorkomt de onterechte fout `400 GOOGLE_MAIL_REPLY_RECIPIENT_INVALID` wanneer aan het einde van het gesprek een automatisch bewaard concept of een eigen bericht van de eigenaar stond (`to === mine`).
  2. In `_mailBrowserIntern.buildReplyRaw` zijn de delen `text/plain` en `text/html` omgezet van `8bit` zonder regeleinden (waarbij lange HTML-regels de RFC 5322-grens van 998 bytes overschreden) naar `Content-Transfer-Encoding: base64` met regels van hoogstens 76 tekens (`wrap64`), en voor de `Subject`-kop wordt `encodeWord` volgens RFC 2047 gebruikt.
  3. Terugval op de actieve postbus (`snapshot.account || snapshot.accounts[0]`) wanneer `accountId` leeg of `'all'` is, automatische herhaling van `POST /messages/send` zonder `threadId` bij HTTP 400/404 en opruiming van antwoordconcepten (`deleteDraftsForThread`) na geslaagde verzending.
- **Ononderbroken achtergrondverzending bij het wisselen tussen onderdelen en subdomeinen (`src/mail/uitgaande-post-achtergrond.ts`, `src/platform/client.ts`, `backend/mail-opstel.ts`, `backend/google-suite-mail-browser.ts`, `backend/ai-mail-assistent.ts`, `backend/mail-afzenders.ts`):**
  - E-mailroutes aanvaarden achtergrondverzoeken vanuit elk subdomein van `*.tarasevych.com` (`!auth.service`).
  - Verzending gebruikt `fetch` met `keepalive: true` (voor verzoeken ≤ 60 kB) en synchroniseert de taakstatus via de gedeelde cookie `mr_uitgaande_post_v1` (`Domain=.tarasevych.com`), `localStorage` (`tsv:uitgaande-post-wachtrij-v1`), `BroadcastChannel` en het serverconcept in PostgreSQL (`app.mail_drafts`). Bij overstap naar een ander subdomein (`hub.*`, `cloud.*`, `id.*`, `mcp.*`) neemt `controleerUitgaandePostOpSubdomein` in `src/CanoniekMeldingencentrum.tsx` de verzending op de achtergrond over.
- **Directe meldingsbox met knop «Opnieuw verzenden» op alle subdomeinen (`src/CanoniekMeldingencentrum.tsx`, `src/mail/uitgaande-post-achtergrond.ts`):**
  - Bij een verzendfout verschijnt op elk onderdeel en elk subdomein onmiddellijk (zonder 2,5 s typvertraging, `kind === 'error' || Boolean(notice.retain)`) een prominente meldingsbox `.canonical-notification-toast` (8 s zichtbaar, gepauzeerd bij aanwijzen of aanraken) met de duidelijke oorzaak, bevestiging dat het concept bewaard is en een directe actieknop **«Opnieuw verzenden»** (`data-qa-id="melding-actie-knop"`). De bewakingstest `tests/eenheid/site-001-snelheid.test.ts` is uitgebreid naar `22/22`.

| Voor | Na |
|---|---|
| ![voor: fout 400 GOOGLE_MAIL_REPLY_RECIPIENT_INVALID door DRAFT-concept, afbreken bij subdomeinwissel en ontbrekende meldingsbox](schermafdrukken/p12-mail-verzenden-voor.webp) | ![na: DRAFT-filtering, base64 MIME, achtergrondwachtrij mr_uitgaande_post_v1 + keepalive en meldingsbox met knop «Opnieuw verzenden», bewaking 22/22](schermafdrukken/p12-mail-verzenden-na.webp) |

### Aanvullende verbetering op opmerking van de eigenaar: compacte capsuleknop voor e-mailsecties tussen menuknop en zoekveld en adaptief zoekveld (`Gemini 4 Argon High` · `Google Antigravity`)

- **Vervanging van de lange overbodige onderbalk door een compacte capsuleknop direct in de bovenbalk (`src/GoogleMailWerkruimte.tsx`, `src/maquette-kern/maquette-oppervlakken.css`, `src/mail/mail-werkruimte-maquette.css`, `src/mail-mobiel.css`):**
  1. De afzonderlijke brede balk `.mq-anker-onderbalk` onder de bovenste opdrachtbalk van de e-mail (~60 px hoog + 14 px marge, die verticale ruimte boven de berichtenlijst innam) is verwijderd.
  2. `MaquetteAnkerRail` is rechtstreeks ingebed in de bovenste opdrachtbalk (`.mail-top-command-bar`) tussen de hoofdmenuknop (`☰`) en het zoekveld (`MailSearchField`) als een compacte capsuleknop `.mq-onderbalk-trekker` (`☰ Postvak IN ▾`), waarmee het sectiemenu met één tik openklapt.
- **Adaptief zoekveld voor e-mail (`src/MailZoekVeld.tsx`, `src/mail/mail-werkruimte-maquette.css`, `src/mail-mobiel.css`):**
  1. Via een `ResizeObserver` wordt de werkelijke resterende breedte van `.mail-top-search-area` tussen de capsuleknop en de rechter actieknoppen gemeten.
  2. Wanneer de resterende breedte voldoende is (`MAIL_ZOEK_WOORD_MIN_BREEDTE >= 168 px` voor «Zoeken» of `MAIL_ZOEK_VOLLEDIG_MIN_BREEDTE >= 248 px` voor «Zoeken in e-mail»), blijft het zoekveld open (`data-zoek-compact="veld"`) met een ruime binnenmarge (`padding-right: 16px` en `margin-left: 4px`) tussen het woord «Zoeken» en de zoekfilterknop (`.mail-top-search-tune`), zodat tekst en knop nooit samensmelten.
  3. Wanneer het woord «Zoeken» niet met voldoende afstand in de resterende breedte past (`< 168 px`) en het zoekveld niet actief is, krimpt het zoekveld tot een compact zoekpictogram (`🔍`, `data-zoek-compact="icoon"`) en klapt het bij aanraken of focus direct over de volle breedte van de bovenbalk open. De bewakingstest `tests/eenheid/site-001-snelheid.test.ts` is uitgebreid naar `25/25`.

| Voor | Na |
|---|---|
| ![voor: lange overbodige balk onder de bovenbalk van de e-mail en krap zoekveld](schermafdrukken/p14-mail-kapsuul-voor.webp) | ![na: compacte capsuleknop tussen menuknop en zoekveld en adaptief zoekveld, bewaking 25/25](schermafdrukken/p14-mail-kapsuul-na.webp) |

### Aanvullende verbetering op opmerking van de eigenaar: samenvoeging van drie bijlageweergaven tot één enkel «Compact paneel v2» met alle mogelijkheden (`Gemini 4 Argon High` · `Google Antigravity`)

- **Één enkele bijlageweergave in plaats van drie afzonderlijke vensters (`src/bijlage-v2/BijlageWerkbalk.tsx`, `src/bijlage-v2/Poort.tsx`, `src/bijlage-v2/BijlageV2Kop.tsx`, `src/GoogleMailWerkruimte.tsx`, `src/bijlage-weergave/Weergave.tsx`):**
  1. Uit het menu `•••` is de overbodige keuzeschakelaar tussen drie weergavemodi (`Gedeelde weergave`, `Compact paneel v2`, `Klassiek`) verwijderd. Voortaan opent altijd één uniforme weergave **Compact paneel v2** (`BijlageWerkbalk`) met een enkelrijige kop van `≤ 56 px`.
  2. **Alle mogelijkheden van het Compact paneel v2 behouden:** navigatie tussen bijlagen `[‹ 1/3 ›]`, nauwkeurig in- en uitzoomen `ZoomGroep` (`25–400%`), gesplitste knop `[⬇ Downloaden ▾]` (`Origineel downloaden`, `Opslaan in opslag…`, `Delen`), zij-/onderpaneel `✨ AI en vertaling`, zij-/onderpaneel `ⓘ Over bestand`, `🖨 Afdrukken`, `Weergave inklappen`, `Sluiten` en de compacte PDF-balk (`PdfWerkbalk`).
  3. **Alle mogelijkheden van de Gedeelde weergave geïntegreerd:**
     - veiligheidscontrole en echtheidsbewijs uit de eerste bytes (`bewijsUitBlob`: PDF zonder verborgen `/OpenAction` of `/JavaScript`, DOCX/XLSM op macro's `vbaProject.bin`, vermomde programma's `MZ`) en afzendercontrole (`metAfzender`) met statusstip in de kop;
     - uitgebreide technische gegevens (`technischeRijen`: documentsoort, formaat uit naam, werkelijk type uit inhoud, afbeeldingsafmetingen in pixels), veiligheidsbevindingen (`vertrouwen.bevindingen`) en snelle factuurkaart (`WeergaveSnelkaart`: bedrag, vervaldatum met spoedindicatie, factuurnummer) in het paneel `ⓘ Over bestand`;
     - actie en venster **«Betaling in Agenda»** (`KalenderBetalingVenster`);
     - actie en venster **«Wat is gewijzigd»** (`VersieVergelijk` — vergelijking met een eerdere versie van hetzelfde document in het gesprek);
     - actie en venster **«Zoeken in bijlagen»** (`ZoekVeld` — tekst- en OCR-zoekopdracht door alle bijlagen van het bericht);
     - actie **«Ondertekenen of markeren»** (`onOndertekenen`);
     - schakelaar **«Donkere documentpagina's»** (`data-donkere-paginas="ja"`);
     - contextacties (`contextActies`), onderste miniatuurstrook van alle bijlagen (`WeergaveStrook`), veegnavigatie op de telefoon (`useVeeg`), onthouden van de leesplek (`usePlekOnthouden`), inerte achtergrondkop (`useAchterInert`) en statusvenster (`WeergaveStaatVenster`).
  4. **Alle mogelijkheden van het Klassieke paneel behouden:** alle 30+ vakspecifieke bewerkingslabels (`bewerkLabel`), formaatlabel (`bewerkBadge`), weergavestatus (`weergaveLabel`), actie `Notitie uit bijlage maken` en de volledige lijst van acties in het menu `•••` op elke schermbreedte (`smal`, `midden`, `ruim`). De bewakingstest `tests/eenheid/site-001-snelheid.test.ts` is uitgebreid naar `28/28`.

| Voor | Na |
|---|---|
| ![voor: drie afzonderlijke bijlageweergaven met verspreide knoppen en modusschakelaar in menu •••](schermafdrukken/p15-bijlage-een-viewer-voor.webp) | ![na: één enkel Compact paneel v2 met alle samengevoegde mogelijkheden zonder modusschakelaar, bewaking 28/28](schermafdrukken/p15-bijlage-een-viewer-na.webp) |

### Aanvullende verbetering op opmerking van de eigenaar: witte tekst uitsluitend voor ongelezen berichten en grijze tint met bescheiden halfvet onderwerp (500) voor gelezen berichten (`Gemini 4 Argon High` · `Google Antigravity`)

- **Duidelijk onderscheid tussen ongelezen en gelezen berichten in de berichtenlijst (`src/mail/mail-lezer-opstel-maquette.css`, `src/mail/mail-lijst-klassiek.css`, `src/mail-gesprek-bewerker.css`, `src/mail-rij-2026-10-18.css`, `src/mail-minimum-rij.css`, `src/MailBerichtRij.tsx`, `src/MailMinimumBerichtRij.tsx`, `src/MailInstellingenVoorbeeld.tsx`, `src/mail-instellingen-voorbeeld.css`):**
  1. **Ongelezen berichten (`.google-mail-row.unread`):** het onderwerp (`.mail-row-subject-block > strong`, `.mail-minimum-subject`) en de afzender (`.mail-row-sender-copy > strong`, `.mail-minimum-sender > strong`) hebben de **witte / primaire heldere tekstkleur** (`var(--mq-tekst, var(--text))`) en een uitgesproken letterdikte **`font-weight: 650`** (datum — `600`), zodat ongelezen berichten direct opvallen.
  2. **Gelezen berichten (`.google-mail-row.read`):** de geforceerde witte kleur `var(--mq-tekst)` en dikte `700!important` op gelezen rijen zijn verwijderd. Voortaan hebben bij gelezen berichten zowel de afzender, het onderwerp, de inhoudelijke samenvatting als de datum een **grijze kleur** (`var(--mail-row-secondary, var(--mq-gedempt, var(--muted)))` met een gegarandeerd contrast `≥ 4,5:1` in alle 26 paletten).
  3. **Verzorgde, bescheiden halfvette dikte voor het onderwerp van gelezen berichten (`500` tegenover `400`):** voor het onderwerp van een gelezen bericht is een subtiele halfvette dikte **`font-weight: 500`** ingesteld, terwijl de inhoudelijke samenvatting en de afzendernaam in een gelezen bericht de gewone dikte **`font-weight: 400`** hebben. Dit zorgt voor een rustige uitstraling en een helder onderscheid tussen het onderwerp en de gewone berichttekst. De bewakingstest `tests/eenheid/site-001-snelheid.test.ts` is uitgebreid naar `29/29`.

| Voor | Na |
|---|---|
| ![voor: gelezen berichten hadden hetzelfde witte, vetgedrukte onderwerp (700) als ongelezen berichten](schermafdrukken/p16-mail-gelezen-ongelezen-voor.webp) | ![na: witte tekst (650) uitsluitend voor ongelezen berichten, en gelezen berichten grijs met een verzorgd halfvet onderwerp (500), bewaking 29/29](schermafdrukken/p16-mail-gelezen-ongelezen-na.webp) |

### Aanvullende verbetering op opmerking van de eigenaar: volledige weergave van afzenderbadges zonder afkapping en juiste classificatie van officiële afzenders (`Gemini 4 Argon High` · `Google Antigravity`)

- **Oplossing voor horizontale en verticale afkapping van het afzenderschild (`src/afzenders/afzenders.css`, `src/afzenders/AfzenderBadge.tsx`):**
  1. In `src/afzenders/afzenders.css` is op `.afz-groep` `overflow: hidden` gewijzigd in `overflow: visible`, en op `.afz-adres` is de niet-krimpbare buitenmarge `margin-inline-start: 6px` vervangen door `margin-inline-start: 0; padding-inline-start: 4px; box-sizing: border-box`. Voorheen kromp `.afz-adres` bij een lange afzendernaam in een groep van `min-width: 22px` weliswaar tot `0px`, maar bleven `margin-inline-start: 6px` + `4px` + `18px` samen `28px > 22px`, waardoor de rechter `6px` van het schild werd afgesneden! Voortaan neemt een gekrompen `.afz-adres` exact `0px` in en past `.afz-badge` (`3px + 18px = 21px <= 22px`) volledig zonder enige afkapping.
  2. Voor afzenderregels (`.mail-row-sender-copy:not([data-layout='inline'])`, `.mail-row-sender-copy[data-layout='inline']`, `.mail-minimum-sender`) en de kop van het geopende bericht (`.mail-thread-message-head > span:has(> .afz-groep)`) zijn `align-items: center`, `display: grid; min-width: 0` en afkapping met beletselteken op `strong` ingesteld, zodat het schild nooit bovenaan door `baseline` of rechts door een lange naam wordt afgesneden.
- **Oplossing voor het onterecht als verdacht markeren van officiële afzenders (`shared/mail-bekende-afzenders.ts`, `shared/mail-afzenders.ts`, `shared/afzender-regels.ts`, `backend/mail-afzenders.ts`, `src/afzenders/AfzenderBadge.tsx`):**
  1. In `shared/mail-bekende-afzenders.ts` is de lijst van officiële verzend- en regionale domeinen in `BEKENDE_DIENSTEN` uitgebreid (`rozetka.ua`, `postnl.be`, `postnl.com`, `chatgpt.com`, `claude.ai`, `monobank.com.ua`, `universalbank.com.ua`, `privat24.ua`, `pb.ua`, `oschadbank.com.ua`, `fuib.com`, `ukrgasbank.ua`, `sensebank.ua`, `novaposhta.com`, `np.ua`, `ukrposhta.com`, `office.com`, `office365.com`, `microsoftonline.com`, `microsoftsupport.com`, `onedrive.com`, `xbox.com`, `skype.com`, `azure.com`, `visualstudio.com`, `google.be`, `google.nl`, `google.com.ua`, `google.de`, `google.fr`, `google.co.uk`, `withgoogle.com`, `paypal.eu`, `paypal-communication.com`, `revolut.be`, `revolut.nl`, `revolut.eu`, `mollie.nl`, `mollie.be`, `bpost.cloud`, `bpost2.be`, `airbnbmail.com`, `airbnb.be`, `airbnb.nl`, `bstatic.com`, `licdn.com`, `meta.com`, `fb.com`, `whatsapp.com`, `itunes.com`, `githubstatus.com`, `github.io`, `toogoodtogo.com/.be/.nl`, `telegram.org`, `dhl.com/.be/.nl`, `dpd.be/.nl/.com`, `nmbs.be`, `delijn.be`).
  2. In `shared/mail-afzenders.ts` (`authGeslaagdVoor` en `classificeer`) telt een geldige DKIM-handtekening van een ander officieel domein van dezelfde dienst uit `BEKENDE_DIENSTEN` mee (bijv. `chatgpt.com` ondertekend door `openai.com`), zijn systeemadressen `noreply@icloud.com` toegestaan en zijn algemene dienstnamen (`Support`, `Info`, `No-Reply`, `Klantenservice`, `Customer Service`, `Notifications`, `Team`, `Service`, `Підтримка`, `Служба підтримки` — `isAlgemeneAfzenderNaam`) uitgesloten van `NAAM_VAN_CONTACT_ANDER_ADRES`.
  3. In `shared/afzender-regels.ts` is `AFZENDER_REGELS_VERSIE = 4` ingesteld, en in `backend/mail-afzenders.ts` (`herbeoordeelUitBewijs` en `afzenderStatus`) worden eerder opgeslagen onterechte automatische `verdacht`-statussen automatisch herbeoordeeld en is de luie `Authentication-Results`-controle verhoogd (`LAZY_PER_VERZOEK = 25`, `LAZY_PER_5MIN = 200`). De bewakingstest `tests/eenheid/site-001-snelheid.test.ts` is uitgebreid naar `30/30`.

| Voor | Na |
|---|---|
| ![voor: afzenderbadges werden rechts half afgesneden en officiële domeinen en algemene namen zoals Support kregen een rood schild](schermafdrukken/p17-afzender-markering-voor.webp) | ![na: schilden 18×18 px volledig zichtbaar zonder afkapping, en officiële diensten en domeinen bevestigd, bewaking 30/30](schermafdrukken/p17-afzender-markering-na.webp) |

### 12f. Herstel van opmaakbreuk bij meerkoloms-tabellen en tabelhandtekeningen in HTML-berichten op mobiel (opmerking van de eigenaar van 28.11.2026)

De eigenaar meldde met een mobiele schermafdruk (`Screenshot_20261128_094403_com.android.chrome.jpg`) dat in een bericht met een driekoloms-tabelhandtekening (logo links, afdelingsnaam + telefoon + website in het midden, vestigingsadressen rechts) de middelste kolom tot `24 px` werd samengedrukt en woorden (`Centrale Administratie`, telefoonnummer, webadres) letter voor letter verticaal over een hoogte van `876 px` afbrak. De oorzaak is vastgesteld en verholpen (`Gemini 4 Argon High` · `Google Antigravity`):
- **Grondoorzaak van de breuk:** in `prepareHtml` (`src/MailBerichtTekst.tsx`) werd op `body` en op elke tabelcel `<td>` / `<th>` geforceerd `overflow-wrap: anywhere` ingesteld. Volgens CSS Text 3 verlaagt `overflow-wrap: anywhere` (anders dan `break-word`) de minimale inhoudsbreedte (`min-content`) van een tekstcel in een tabel tot de breedte van **één enkele letter (`~8 px`)**. Wanneer in een driekoloms-tabel met `width="100%"` / `max-width: 100%` de eerste kolom een vaste breedte van `210 px` (`157.5 pt`) met een logo van `205 px` had en de derde kolom een vaste breedte van `115–130 px` (`97.5 pt`), namen de vaste breedtes (`325–340 px`) de volledige breedte van het mobiele venster (`~336 px`) in beslag en bleef voor de middelste kolom zonder vaste breedte slechts `24 px` over, waardoor elk woord letter voor letter verticaal brak en de buurcellen met `vertical-align: middle` halverwege de hoogte van 876 pixels zweefden;
- **Normalisatie van woordafbreking en tabelkolommen (`src/MailBerichtTekst.tsx`):**
  1. Voor `body` en tabelcellen `<td>` / `<th>` (`HTMLTableCellElement`) is het geforceerde `overflow-wrap: anywhere` vervangen door `overflow-wrap: break-word; word-break: normal` — het tabelalgoritme verlaagt de `min-content` van cellen niet meer onder de breedte van hele woorden en breekt gewone woorden nooit letter voor letter af; op koppelingen `<a>` wordt `overflow-wrap: anywhere` alleen toegepast wanneer de tekst een ononderbroken tekenreeks (`/\S{20,}/`) bevat;
  2. `normaliseerMailTabellen(doc)` toegevoegd in `prepareHtml`: zet `table-layout: fixed` om naar `auto`, herkent inhoudelijke kolommen in meerkoloms-tabellen (met tekst `>= 6` tekens of een breed beeld `> 64 px`, met behoud van smalle pictogramkolommen `<= 64 px`), verwijdert knellende vaste breedtes in `px`/`pt`/`in`/`cm`/`mm`, geeft elke inhoudelijke kolom een beschermde `min-width` (`88–92 px`) en begrenst bovenmatige zijmarges uit Word/Outlook (`padding-left/right > 16px`, `margin-left/right > 16px`, `|text-indent| > 16px`);
- **Live bewaking in `pasMailDocumentAan` (`src/mail-tekst-passend.ts`):** `herstelKnellendeTabelKolommen(doc)` toegevoegd, die vóór het meten van de documenthoogte de werkelijke `offsetWidth` en `offsetHeight` van cellen in meerkoloms-rijen in het `<iframe>` controleert en samengedrukte tekstkolommen (`w < 76 px` bij `h > 160 px`) automatisch herstelt. Bewakingstest `tests/eenheid/site-001-snelheid.test.ts` uitgebreid naar **31/31**.

| Voor | Na |
|---|---|
| ![voor: middelste kolom van de driekoloms-tabelhandtekening door aangrenzende vaste kolommen samengedrukt tot 24 px, waarbij overflow-wrap: anywhere Centrale Administratie letter voor letter over 876 px hoogte afbreekt](schermafdrukken/p18-mail-tabel-kolommen-voor.webp) | ![na: alle 3 kolommen van de handtekening in balans (100 px · 125 px · 95 px), woorden Centrale Administratie en telefoonnummer heel zonder letterbreuk, bewaking 31/31](schermafdrukken/p18-mail-tabel-kolommen-na.webp) |

### Aanvullende verbetering op opmerking van de eigenaar: compacte en moderne vormgeving van het venster «Toegang bevestigen» op telefoon en computer (`Gemini 4 Argon High` · `Google Antigravity`)

- **Profielfoto en accountpaspoort van het bevestigende account (`backend/toegangslaag.ts`, `src/platform/bevestig-toegang.tsx`, `src/platform/bevestig-toegang.css`):**
  1. In `POST /api/owner/access/stap-op/methoden` (`backend/toegangslaag.ts`) is de beperkte `googleusercontent.com`-controle vervangen door `veiligeFoto(u.picture)` (met ondersteuning voor eigen profielfoto’s `data:image/(jpeg|png|webp);base64,...`) en terugval op `accountBeeld(auth.user.id)` voor `foto` en `naam`, aangevuld met `lokaalAccountFallback()` op de client.
  2. De dubbele titel onder de vensterkop en de over drie regels samengedrukte tekst met het midden in het woord afgebroken e-mailadres (`tarasevych.pavlo@g` / `mail.com`) zijn vervangen door een verzorgd accountpaspoort (`.bevestig-toegang-wie`, `data-bevestigend-account="1"`) met een ronde profielfoto van `36×36 px`, schild `Aangemeld als · Bevestigt deze actie`, volledige naam (`.bevestig-toegang-naam`) en onafgebroken e-mailadres op één regel.
- **Samenhangende actiekaart met kroniek en meldingen (`.bevestig-toegang-wat`):**
  - Categoriepictogram, badge (`SERVER`), pil `Kroniek & meldingen` (`data-stap-op-kroniek="1"`), `Wat u bevestigt:` (zonder onterecht roze foutkader `.bevestig-toegang-fout` bij bekende acties), `Gevolg:` en de nieuwe toelichting **`Kroniek en meldingen: Wordt met dit account vastgelegd in het beveiligingslogboek en meldingencentrum.`** zijn samengebracht in één getinte kaart.
- **Verwijdering van 60 px hoge lege kaders op uitklapregels en te grote knoppen onder «Problemen?» (`.bevestig-toegang-extra`, `.bevestig-toegang-alt`, `.bevestig-toegang-voet`):**
  - De globale mobiele regel `min-height: var(--tik-hoogte-mobiel)` (`44 px`, specificiteit `(0,3,1)`) uit `src/ontwerp/mobiel.css` is overschreven voor `details.bevestig-toegang-extra > summary` (`display: flex; align-items: center; min-height: 22px`) en `.bevestig-toegang-alt button` (`min-height: 30px; padding: 4px 9px; flex-wrap: wrap`). Bewakingstest `tests/eenheid/site-001-snelheid.test.ts` is uitgebreid naar **32/32** en de contrastcontrole over alle 28 paletten `bevestig-toegang-opmaak-20261025.test.ts` slaagt met **19/19**.

| Voor | Na |
|---|---|
| ![voor: dubbele titel, over 3 regels samengedrukte tekst, afgebroken e-mailadres tarasevych.pavlo@g / mail.com, ontbrekende naam en kroniektoelichting, roze foutkader en 60 px lege kaders op summary](schermafdrukken/p19-bevestig-toegang-mobiel-voor.webp) | ![na: accountpaspoort met ronde profielfoto 36×36 px, naam en heel e-mailadres, samenhangende actiekaart met kroniek en meldingen, compacte uitklapregels en chipknoppen, bewaking 32/32](schermafdrukken/p19-bevestig-toegang-mobiel-na.webp) |

### Aanvullende verbetering op opmerking van de eigenaar: zuivere afgeronde hoeken van de bovenste berichtrij zonder witte driehoekjes en compacte meldingscapsule voor de technische ruimte met kroniekopslag (`Gemini 4 Argon High` · `Google Antigravity`)

- **Verwijdering van witte driehoekjes in de afgeronde hoeken van het bovenste bericht en dubbele linkerstreep op ongelezen berichten (`src/mail/mail-werkruimte-maquette.css`, `src/mail/mail-lijst-klassiek.css`, `src/mail-mobiel.css`):**
  1. In de studio-, klassieke en mobiele e-mailweergave had `.google-mail-list` een effen witte achtergrond (`background: var(--mq-kaart-2)`) zonder eigen `border-radius`, terwijl binnen `.google-mail-row` het kindelement `.mail-row-block-stream` een eigen rechthoekige achtergrond (`background: inherit`) zonder `border-radius: inherit` had. Daardoor stak onder de afgeronde bovenhoeken van het eerste bericht (`border-start-start-radius: 15px; border-start-end-radius: 15px`) een witte rechthoekige hoek uit, en tekenden bij een ongelezen bericht tegelijk twee linkerstrepen (`box-shadow: inset 3px 0 0` én `.google-mail-row.unread::before`).
  2. Op `.google-mail-list` zijn `border-radius: calc(var(--mq-straal-kaart) - 1px)` (`15px`) en `background: transparent` ingesteld (met `overflow: hidden` op het mobiele `.mail-list-viewport` en `.google-mail-list`), op `.mail-row-block-stream` `position: relative; z-index: 1; border-radius: inherit; background: transparent` (met `background: inherit` uitsluitend tijdens een actieve veegbeweging `:is(.mail-row-swiping,.mail-row-swipe-open)`), en op gewone ongelezen rijen `.google-mail-row.unread:not(.selected)` is de dubbele `box-shadow: inset 3px 0 0` verwijderd ten gunste van één enkele indicator `.google-mail-row.unread::before` (`z-index: 2`), die zuiver volgens de boog van de eerste rij wordt bijgesneden.
- **Compacte meldingscapsule van de technische ruimte op het formaat van de laadcapsule, automatische registratie in de meldingsgeschiedenis, uitdoving na 4 s en laag onder het menu (`src/tech/ruimtes/RuimteDok.tsx`, `src/tech/ruimtes/ruimtes.css`, `src/tech/tech-maquette.css`):**
  1. De melding `.rw-dok-melding` («De technische ruimte is nu niet beschikbaar.») is omgevormd van een vierkant kader (`border-radius: 10px` / `16px`) tot een verzorgde enkelregelige pilcapsule (`border-radius: 999px; min-height: 26px; max-width: min(280px, calc(100vw - 28px)); padding: 3.5px 9px; font-size: 11px; font-weight: 560`) met een amberkleurige stip `.rw-dok-stip`, een compacte tekstregel `.rw-dok-tekst` en een ronde sluitknop `.rw-dok-sluit` (`16×16 px`, `border-radius: 999px`) — precies in de maat en stijl van de paginalaadcapsule `#tsv-laad-kapsel`.
  2. In `src/tech/ruimtes/RuimteDok.tsx` wordt `r.uitleg` bij verschijnen automatisch via `emitCanonicalNotice` (`retain: true, alleenPaneel: true, source: 'tech-ruimte', kind: 'warning'`) aan het algemene meldingencentrum doorgegeven voor historische bewaring in het meldingspaneel en verdwijnt de capsule na **4 seconden** (`UITLEG_DUUR_MS = 4000`) vanzelf van het scherm.
  3. De stapelvolgorde van `.rw-dok-melding` is verlaagd van `z-index: 98901` naar `z-index: 230` (onder het zijmenu `.canonical-sidebar` met `z-index: 260` en het menuscherm `z-index: 250`), en de capsule wordt automatisch verborgen zodra het zijmenu (`sidebar-drawer`, `.am3-mobiel-laag`) of het meldingspaneel (`.canonical-notification-panel`) geopend is, zodat navigatieknoppen nooit worden bedekt. Bewakingstest `tests/eenheid/site-001-snelheid.test.ts` is uitgebreid naar **34/34**.

| Voor | Na |
|---|---|
| ![voor: witte rechthoekige achtergrond in de afgeronde hoeken van het bovenste bericht en dubbele linkerstreep op het ongelezen bericht](schermafdrukken/p20-mail-lijst-hoek-voor.webp) | ![na: zuivere afgeronde hoeken van het bovenste bericht zonder witte driehoekjes en één verzorgde linkerstreep op het ongelezen bericht](schermafdrukken/p20-mail-lijst-hoek-na.webp) |
| ![voor: vierkante melding van de technische ruimte blijft permanent hangen en bedekt de knoppen van het geopende menu](schermafdrukken/p21-ruimte-kapsel-voor.webp) | ![na: compacte capsule op het formaat van de laadcapsule die in de meldingsgeschiedenis wordt bewaard, na 4 s vanzelf verdwijnt en achter het geopende menu schuilt, bewaking 34/34](schermafdrukken/p21-ruimte-kapsel-na.webp) |

### Aanvullende verbetering op opmerking van de eigenaar: plaatsing van de capsuleknop voor pagina-onderdelen bovenaan tussen menuknop en zoekknop op alle subdomeinen volgens het principe van de e-maildienst (`Gemini 4 Argon High` · `Google Antigravity`)

- **Verplaatsing van `MaquetteAnkerRail` van onderaan naar bovenaan de pagina en verankering van de capsuleknop in de bovenbalk tussen menu (`☰`) en zoeken (`🔍`) (`src/BeheerConsoleWeergave.tsx`, `src/DomoticaWeergave.tsx`, `src/ApiPlatformWeergave.tsx`, `src/maquette-kern/maquette-oppervlakken.css`, `src/maquette-kern/maquette-klassiek.css`):**
  1. In `src/BeheerConsoleWeergave.tsx` (`admin.tarasevych.com`), `src/DomoticaWeergave.tsx` en `src/ApiPlatformWeergave.tsx` stond `MaquetteAnkerRail` helemaal aan het einde van de container na de volledige pagina-inhoud (`{pages[tab]||overview}{!laagOpen?(<MaquetteAnkerRail .../>):null}`), waardoor de capsuleknop `☰ Overzicht ▾` onderaan de pagina belandde en zijn doel als snelle toegang tot de onderdelen verloor. `MaquetteAnkerRail` staat nu als eerste element bovenaan de paginacontainer.
  2. Op mobiele schermen (`@media (max-width: 700px)`) is de capsuleknop in `src/maquette-kern/maquette-oppervlakken.css` voor alle diensten buiten e-mail (`.canonical-chrome:not([data-active-service="mail"]) .canonical-workspace .mq-anker-onderbalk`) rechtstreeks in de bovenbalk geplaatst (`position: fixed; top: 10px; left: 58px; max-width: calc(100vw - 58px - max(64px, calc(var(--plaats-boven-reserve, 64px) + 10px))); z-index: 215`) tussen de hoofdmenuknop (`☰`) en de zoekknop (`🔍`) — volgens precies hetzelfde harmonieuze principe als op het e-mailsubdomein.
  3. Wanneer een pagina deze bovenste capsuleknop heeft, wordt het statische kruimelpad `.canonical-mobile-crumb` automatisch verborgen (`.canonical-chrome:not([data-active-service="mail"]):has(.canonical-workspace .mq-anker-onderbalk) .canonical-mobile-crumb { display: none }`) zodat de onderdeelsnaam niet dubbel wordt getekend, en bij een geopend zijmenu, accountmenu of meldingspaneel schuilt de capsuleknop netjes achter het paneel. Bewakingstest `tests/eenheid/site-001-snelheid.test.ts` is uitgebreid naar **35/35**.

| Voor | Na |
|---|---|
| ![voor: de capsuleknop «☰ Overzicht ▾» stond onderaan de pagina na alle inhoud](schermafdrukken/p22-anker-bovenbalk-voor.webp) | ![na: de compacte capsuleknop «☰ Overzicht ▾» staat bovenaan de pagina tussen de menuknop en de zoekknop volgens het principe van de e-maildienst, bewaking 35/35](schermafdrukken/p22-anker-bovenbalk-na.webp) |

### Aanvullende verbetering op opmerking van de eigenaar: zuiver ronde ververs- en instellingenknoppen, doorlopende rotatie van de verversknop en live bovenste statuscapsule voor het controleren op nieuwe berichten (`Gemini 4 Argon High` · `Google Antigravity`)

- **Zuiver ronde omlijning van de verversknop (`.mail-top-refresh`) en snelle instellingen (`.mail-top-settings`) zonder ovale vervorming (`src/mail-mobiel.css`, `src/mail/mail-werkruimte-maquette.css`, `src/mail/mail-lijst-klassiek.css`):**
  1. Op smalle schermen (`@media (max-width: 440px)`) stelde `src/mail-mobiel.css` ongelijke zijden `width: 36px; height: 44px; min-width: 36px; min-height: 44px` in op `.mail-top-refresh` en `.mail-top-settings`, waardoor `border-radius: 50%` een verticaal ovaal (`36×44 px`) werd, en in het klassieke thema `src/mail/mail-lijst-klassiek.css` stond `border-radius: 9px`.
  2. Nu hebben `.mail-top-refresh`, `.mail-top-settings`, `.mail-search-submit`, `.mail-search-clear` en `.mail-top-search-tune` in alle thema's `flex: 0 0 auto; aspect-ratio: 1 / 1; border-radius: 50%` en gelijke zijden: `44×44 px` op `<= 700 px` en `40×40 px` (`flex: 0 0 40px`) op `<= 440 px`.
- **Doorlopend draaiende verversknop en live bovenste statuscapsule (`.mail-ververs-kapsel`) in de stijl en maat van de paginalaadcapsule (`src/GoogleMailWerkruimte.tsx`, `src/mail-mobiel.css`):**
  1. `@keyframes mail-ververs-draai` is toegevoegd voor `.mail-top-refresh svg.spin` en `.mail-top-refresh[aria-busy='true'] svg`, zodat het ververspictogram vloeiend blijft draaien zolang het bijwerken duurt, zonder dat de berichtenlijst op de achtergrond verdwijnt.
  2. Onder de bovenste opdrachtbalk verschijnt de statuscapsule `.mail-ververs-kapsel` (`border-radius: 999px; min-height: 26px; padding: 3.5px 10px 3.5px 8px; font-size: 11px; font-weight: 560`) in precies hetzelfde formaat en ontwerp als `#tsv-laad-kapsel`, die de fasen van het serververzoek toont:
     - `data-fase="verzonden"`: **«Verzoek verzonden…»** / `«Відправлено запит…»`;
     - `data-fase="controle"`: **«Nieuwe berichten controleren…»** / `«Відбувається перевірка нових листів…»`;
     - `data-fase="ontvangen"`: **«Antwoord ontvangen…»** / `«Отримання відповіді…»`;
     - `data-fase="klaar"` (groene achtergrond `var(--ok-vlak, #15803d)`, witte tekst en vinkje `✓`): **«Bijgewerkt: geen nieuwe berichten»** of **«1 nieuw bericht ontvangen» / «N nieuwe berichten ontvangen»** met registratie in het meldingspaneel en zachte uitdoving na 3,2 s;
     - `data-fase="fout"` (rode achtergrond `var(--fout-vlak, #b42318)`, witte tekst en aandachtspictogram): **«Verzoek kon niet worden afgeleverd · probeer opnieuw»** / **«Fout bij bijwerken · probeer opnieuw»**.
  3. Wanneer de gebruiker tijdens een lopend verzoek opnieuw op de verversknop drukt, wordt geen dubbel serververzoek gestart, maar toont de capsule direct **«Even geduld, het vorige verzoek wordt verwerkt…»** en schakelt na 1,1 s terug naar de actuele uitvoeringsfase. Een nieuw verzoek start pas nadat het vorige verzoek daadwerkelijk is voltooid of mislukt. Bewakingstest `tests/eenheid/site-001-snelheid.test.ts` is uitgebreid naar **36/36**.

| Voor | Na |
|---|---|
| ![voor: ovale omlijning van de knoppen 36×44 px en geen statuscapsule bij verversen](schermafdrukken/p23-mail-ververs-kapsel-voor.webp) | ![na: zuiver ronde knoppen 40×40 / 44×44 px, draaiende verversknop en live bovenste statuscapsule met fasen, groene voltooiing met vinkje en bescherming tegen herhaald klikken, bewaking 36/36](schermafdrukken/p23-mail-ververs-kapsel-na.webp) |

### Aanvullende verbetering op opmerking van de eigenaar: hoogteaansluiting van het aanmeldscherm en automatisch omlaagscrollen naar de uitgeklapte lijst «Andere aanmeldmethoden» (`Gemini 4 Argon High` · `Google Antigravity`)

- **Herstel van scrollblokkering op het aanmeldscherm en automatisch omlaagscrollen naar de uitgeklapte lijst «Andere aanmeldmethoden» (`src/aanmeld-herontwerp.css`, `src/AanmeldAndereOpties.tsx`):**
  1. In `src/canoniek-omlijsting.css` stond `position: fixed; inset: 0` alleen op `.canonical-chrome.theme-light`, terwijl `main.canonical-chrome` in de donkere en andere thema's (`theme-dark`, `theme-plum-dark`) de standaard `position: static; height: auto` kreeg. Toen `.canonical-chrome:has(.mr-sign-in) .canonical-workspace { position: relative }` de werkruimte op het aanmeldscherm in de gewone documentstroom plaatste, groeide `main.canonical-chrome` mee met de volledige uitgeklapte inhoud (`clientHeight === scrollHeight = 1260 px`), terwijl de bovenliggende `#root { height: 100%; overflow: hidden }` alles onder de vensterhoogte afsneed zonder mogelijkheid om te scrollen.
  2. In `src/aanmeld-herontwerp.css` heeft `html body main.canonical-chrome:has(.mr-sign-in)` nu `position: relative; height: 100%; max-height: 100dvh; overflow-x: hidden; overflow-y: auto; overscroll-behavior-y: contain; -webkit-overflow-scrolling: touch`, en bij een zichtbare toestemmingsband `.mr-toestemming` is extra onderruimte toegevoegd (`body:has(.mr-toestemming) .canonical-chrome[data-surface-model='flat-content'] .canonical-content .canonical-signed-out.mr-sign-in { padding-bottom: calc(310px + env(safe-area-inset-bottom, 0px)) }` op `<= 700 px` en `168px` op bredere schermen) zodat alle aanmeldmethoden, het onthoudvakje en de juridische koppelingen vrij boven de toestemmingsband kunnen worden gescrold.
  3. In `src/AanmeldAndereOpties.tsx` is automatisch vloeiend omlaagscrollen bij het indrukken van «Andere aanmeldmethoden» toegevoegd: direct na het uitklappen berekent de component de zichtbare ondergrens boven `.mr-toestemming` en scrolt de aanmeldhouder vloeiend omlaag (`houder.scrollBy({ top: delta, behavior: 'smooth' })`), zodat de uitgeklapte lijst direct in beeld komt. Bewakingstest `tests/eenheid/site-001-snelheid.test.ts` is uitgebreid naar **37/37**.

| Voor | Na |
|---|---|
| ![voor: uitgeklapte lijst «Andere aanmeldmethoden» verdwijnt achter de toestemmingsband en het aanmeldscherm scrolt niet (scrollTop = 0)](schermafdrukken/p24-aanmeld-andere-scroll-voor.webp) | ![na: het aanmeldscherm scrolt automatisch omlaag naar de uitgeklapte lijst «Andere aanmeldmethoden» en kan vrij tot helemaal onderaan boven de toestemmingsband worden gescrold, bewaking 37/37](schermafdrukken/p24-aanmeld-andere-scroll-na.webp) |

### Aanvullende verbetering op opmerking van de eigenaar: keuze uit alle beschikbare aanmeldmethoden bij het indrukken van «+» of «Aanmelden bij uw account» in het accountmenu (`Gemini 4 Argon High` · `Google Antigravity`)

- **Ingebouwde kaart met alle beschikbare aanmeldmethoden in het accountmenu in plaats van verplichte omleiding naar alleen Google (`src/aanmelden/AanmeldKeuzePaneel.tsx`, `src/aanmelden/aanmeld-keuze-paneel.css`, `src/accountmenu-v3/AccountMenuV3.tsx`, `src/CanoniekAccountMenu.tsx`, `src/aanmelden/AanmeldZonderGoogle.tsx`, `src/AanmeldAndereOpties.tsx`):**
  1. Voorheen sloot een druk op het orbitale plusje **«+»** (`.am3-orbit-node.is-add`), de hoofdknop **«Aanmelden bij uw account»** (`.am3-manage-pill.add-account`) of **«Aanmelden bij een ander account»** / **«Ander account toevoegen»** (`.am3-add-row-btn.add-account`, `.canonical-menu-action.add-account`) in `src/accountmenu-v3/AccountMenuV3.tsx` en `src/CanoniekAccountMenu.tsx` het menu onmiddellijk en riep `onAddAccount()` (`connect(user ? 'replace-tab' : 'login')`) aan, waardoor de gebruiker dwangmatig naar Google OAuth werd gestuurd zonder de andere op de site beschikbare aanmeldmethoden te kunnen kiezen.
  2. De gedeelde component `src/aanmelden/AanmeldKeuzePaneel.tsx` (`section.am3-aanmeld-keuze.canonical-signed-out.mr-sign-in`) is aangemaakt; deze leest `useAanmeldConfig()` en `aanmeldIndeling(aanmeldCfg)` en klapt bij het indrukken van «+», «Aanmelden bij uw account» of «Aanmelden bij een ander account» (zowel afgemeld als aangemeld) rechtstreeks binnen het accountmenu dezelfde volledige lijst aanmeldmethoden open als op het hoofdaanmeldscherm:
     - **«Aanmelden met Google»** (`onGoogle` → `onAddAccount()`);
     - **«Aanmelden met Telegram»** (`<AanmeldTelegram lang={lang} remember={rememberBrowser} intent={displayUser ? 'replace-tab' : 'login'} />`);
     - alle actieve methoden zonder Google uit `werkendZonderGoogle` (`<AanmeldZonderGoogle id={m} lang={lang} remember={rememberBrowser} intent={displayUser ? 'replace-tab' : 'login'} />` — toegangssleutel, wachtwoord, Microsoft, Discord, Apple);
     - de uitklapbare lijst **«Andere aanmeldmethoden»** (`<AanmeldAndereOpties lang={lang} ids={indeling.andere} extra={...} />`) met automatisch vloeiend meescrollen van `.canonical-account-panel`;
     - het keuzevakje **«Account op dit apparaat bewaren»** (`leesAanmeldenOnthouden` / `zetAanmeldenOnthouden`).
  3. In `src/aanmelden/AanmeldZonderGoogle.tsx` wordt `intent: 'login' | 'replace-tab'` nu meegegeven aan `/api/aanmelden/passkey/opties`, `/api/aanmelden/wachtwoord/start` en `/api/aanmelden/extern/start`, zodat het toevoegen of wisselen van een account in het tabblad voor elke aanmeldmethode gelijk werkt. Bewakingstest `tests/eenheid/site-001-snelheid.test.ts` is uitgebreid naar **38/38**.

| Voor | Na |
|---|---|
| ![voor: indrukken van «+» of «Aanmelden bij uw account» in het accountmenu sloot het menu direct en stuurde dwangmatig alleen naar Google](schermafdrukken/p25-accountmenu-aanmeldkeuze-voor.webp) | ![na: indrukken van «+» of «Aanmelden bij uw account» klapt in het accountmenu alle beschikbare aanmeldmethoden open (Google, Telegram, methoden zonder Google en «Andere aanmeldmethoden»), bewaking 38/38](schermafdrukken/p25-accountmenu-aanmeldkeuze-na.webp) |

- **Moderne ontwerpherziening van de vensters «De technische ruimte openen» en «Toegang bevestigen» met pictogrammen, visuele onderwerpen voor redenen en gevolgen en een evenwichtig knoppenraster (`src/tech/ruimtes/StartVenster.tsx`, `src/tech/ruimtes/ruimtes.css`, `src/platform/bevestig-toegang.tsx`, `src/platform/bevestig-toegang.css`):**
  1. De ouderwetse kaderopbouw («als in Windows 95») van beide vensters, het schreeflettertype op het kopje `h3` («Problemen?») en de kale tekstknoppen zonder pictogrammen of visuele onderwerpweergave zijn verholpen.
  2. In het venster **«De technische ruimte openen»** (`StartVenster.tsx` / `ruimtes.css`):
     - staan de duurkeuzes `.rs-tijden` in een evenwichtig `3×2`-raster van moderne keuzeblokken `.rs-chip` met klokpictogrammen `.rs-chip-icoon` (`<Clock />`) en verborgen standaard keuzerondjes, en kreeg de samenvattingsbalk `.rs-keuze` («Voor een tijd (tot HH:MM)») een getint medaillon `.rs-keuze-icoon`;
     - kregen de opties «Zonder tijdsgrens» `.rs-kaart` («Tot het einde van de technische sessie» en «Tot afmelden van het account op de site») duidelijke medaillons met onderwerppictogrammen `.rs-kaart-icoon` (`<Terminal />` en `<LogOut />`);
     - zijn de redensjablonen (`REDEN_SJABLONEN` / `.rs-sjabloon`) omgevormd van kale tekstpillen tot **visuele onderwerpkaarten in een 2+1-raster** met een getint pictogrammedaillon `.rs-sjabloon-icoon`, de redentitel `.rs-sjabloon-titel` en het visuele onderwerpbijschrift `.rs-sjabloon-onderwerp` («Controle van de site · Toezicht & diagnose» `<Activity />`, «Update installeren · Uitgavepakket» `<PackageCheck />`, «Vraag van een gebruiker · Hulp & melding» `<MessageSquare />`), en kregen de onderste actieknoppen `.tech-knoppen` de pictogrammen `<X />` en `<ShieldCheck />`.
  3. In het venster **«Toegang bevestigen»** (`bevestig-toegang.tsx` / `bevestig-toegang.css`):
     - zijn de actiedetails in `.bevestig-toegang-wat` omgevormd van drie opeenvolgende tekstregels tot gestructureerde **visuele onderwerpblokken `.bevestig-toegang-onderwerpen` / `.bevestig-toegang-onderwerp`** met eigen pictogrammedaillons `.bevestig-toegang-onderwerp-icoon` voor het onderwerp **«Gevolg»** (`<ArrowRight />`) en het onderwerp **«Kroniek en meldingen»** (`<Bell />`);
     - zijn de alternatieve bevestigingsmethoden `.bevestig-toegang-alt ul` omgezet van drie ongelijk brede knoppen in een linkerkolom naar een **harmonieus tweekolomsraster van kaartknoppen (`grid-template-columns: repeat(2, minmax(0, 1fr))` waarbij de oneven onderste knop de hele rij `1 / -1` beslaat)** met pictogrammedaillons `.bevestig-toegang-alt-icoon` (`24×24 px`), en zijn pictogrammen `<Lock />`, `<Clock />` en `<X />` toegevoegd aan de uitklapregels en de knop «Annuleren». Bewakingstest `tests/eenheid/site-001-snelheid.test.ts` controleert alle nieuwe invarianten (**39/39**).

| Voor | Na |
|---|---|
| ![voor: ouderwets formulier zonder pictogrammen, verspreide tijdpillen (4+2) en kale tekstknoppen voor redenen](schermafdrukken/p26-tech-ruimte-start-voor.webp) | ![na: modern venster «De technische ruimte openen» met 3×2-raster van duurtegels met pictogrammen, modusmedaillons en 3 visuele onderwerpkaarten voor redenen, bewaking 39/39](schermafdrukken/p26-tech-ruimte-start-na.webp) |
| ![voor: ouderwets venster «Toegang bevestigen» met gestapelde grijze kaders, kop met schreefletters en 3 ongelijk brede knoppen onder elkaar](schermafdrukken/p27-bevestig-toegang-modern-voor.webp) | ![na: modern venster «Toegang bevestigen» met visuele onderwerpen «Gevolg» en «Kroniek en meldingen» en een harmonieus tweekolomsraster van knoppen met pictogrammedaillons, bewaking 39/39](schermafdrukken/p27-bevestig-toegang-modern-na.webp) |

- **Linkerbinnenruimte voor de bestandsnaam naast de menuknop (`☰`) in de kop van de bijlageweergave op mobiele toestellen (`src/bijlage-v2/bijlage-v2.css`, `src/bijlage-weergave/weergave.css`, `src/mail-mobiel-passend.css`, `src/mail/posta-vensters.css`):**
  1. Op mobiele schermen (`<= 760px` / `<= 720px`) vult de schermvullende bijlageweergave (`.google-mail-attachment-backdrop:not([data-binnen-venster])`) het hele scherm tot linksboven (`left: 0; top: 0`), terwijl linksboven (`6..50 px`, met de meldingsteller `.plaats-menu-teller` tot `54 px`) de ronde hoofdmenuknop `.canonical-menu-toggle` (`☰`) staat. Omdat de kop van de bijlageweergave (`header.bv2-kop`, `.weergave-kop`, `.google-mail-attachment-preview[data-workbench-layout] > header`) slechts `padding-left: 10–12px` had, viel het begin van de bestandsnaam («Повідомлення…») recht onder de menuknop `☰` en werd het erdoor bedekt.
  2. In alle kopvarianten van de bijlageweergave op mobiele toestellen in de menuknopstand (`.canonical-chrome.sidebar-drawer-mode .google-mail-attachment-backdrop:not([data-binnen-venster])`) is een beschermde linkerbinnenruimte voor de zone van de menuknop `☰` toegevoegd (`padding-left: calc(var(--canonical-command-inline-start, 58px) - 6px)` bij `12px` kopmarge, zodat de bestandsnaam begint op `x = 64 px > 54 px`), en in de compacte kop `header.bv2-kop` (`bijlage-v2.css`) is op mobiel een tweeregelige indeling (`flex-wrap: wrap`) ingesteld: de bovenste rij `.bv2-titel` (`flex: 1 1 100%; min-height: 42px`) toont de volledige bestandsnaam rechts van `☰` tot aan de rechterrand, en de onderste rij `.bv2-werkbalk` (`flex: 1 1 100%; justify-content: flex-end`) plaatst de bedieningsknoppen compact eronder. Bewakingstest `tests/eenheid/site-001-snelheid.test.ts` is uitgebreid naar **40/40**.

| Voor | Na |
|---|---|
| ![voor: het begin van de bestandsnaam «Повідомлення…» (x = 12 px) in de kop van de bijlageweergave valt onder de menuknop ☰ en haar meldingsteller (x = 6..54 px)](schermafdrukken/p28-bijlage-titel-menu-voor.webp) | ![na: de bestandsnaam in de kop van de bijlageweergave begint rechts van de menuknop ☰ (x = 64 px > 54 px) en krijgt de volledige breedte van de bovenste rij, bewaking 40/40](schermafdrukken/p28-bijlage-titel-menu-na.webp) |

- **Verwijdering van dubbele achtergrond en dubbele omlijning onder de zoekknop en het zoekveld (`src/maquette-kern/maquette-oppervlakken.css`):**
  1. In het stijlblad `src/maquette-kern/maquette-oppervlakken.css` had het bovenste rechteranker `.canonical-topbar .canonical-account-anchor:not(.mr-guest-mobile-account)` (waaronder op mobiele toestellen `.canonical-account-anchor.plaats-boven-telefoon`) een eigen glazen capsule (`padding: 5px 8px; border-radius: 999px; border: 1px solid var(--mq-rand); background: var(--mq-bovenbalk-glas); box-shadow: var(--mq-schaduw-zacht); backdrop-filter: blur(22px)`), en in het technische profiel bovendien een groene rand `border-color: var(--mq-tech-lijn); box-shadow: 0 0 0 1px rgba(var(--mq-tech-markering-rgb), 0.14)`. Omdat de ronde zoekknop `.zk-trigger-mobiel` (`44×44 px`), het zoekveld `.zk-trigger` en de profielknop `.canonical-avatar-trigger` binnen deze houder al een eigen achtergrond, rand en schaduw hebben, werd rond de ronde zoekknop een overbodige tweede buitenring/capsule (`62×56 px`) met een tweede achtergrond en een tweede rand getekend.
  2. Van de houder `.canonical-topbar .canonical-account-anchor:not(.mr-guest-mobile-account)` en de gasthouder `.canonical-account-anchor.mr-guest-mobile-account > .canonical-account-menu` zijn de dubbele achtergrond, dubbele rand, tweede schaduw, achtergrondvervaging en binnenmarges verwijderd (`padding: 0; border-radius: 0; border: 0; background: transparent; box-shadow: none; -webkit-backdrop-filter: none; backdrop-filter: none`). Hierdoor worden de zoekknop `.zk-trigger-mobiel` (`44×44 px`) en het zoekveld `.zk-trigger` zuiver in één laag weergegeven zonder dubbele ringen of onderlagen. Bewakingstest `tests/eenheid/site-001-snelheid.test.ts` is uitgebreid naar **41/41**.

| Voor | Na |
|---|---|
| ![voor: de houder .canonical-account-anchor tekent een overbodige tweede capsule met achtergrond en rand (62×56 px) rond de ronde zoekknop .zk-trigger-mobiel (44×44 px)](schermafdrukken/p29-zoek-enkel-kader-voor.webp) | ![na: de houder .canonical-account-anchor is transparant (padding: 0; border: 0; background: transparent) — de zoekknop .zk-trigger-mobiel heeft één zuiver rond kader van 44×44 px, bewaking 41/41](schermafdrukken/p29-zoek-enkel-kader-na.webp) |

- **Opheffing van het afsnijden van randen en de ronde instellingenknop en toevoeging van proportioneel verkleinen en vergroten van blokken zonder inhoudsafkapping op het werkblad (`src/werkblad/werkblad-maquette.css`, `src/mobiel-ux.css`, `shared/werkblad-register.ts`, `src/werkblad/canvas/kern.ts`, `src/werkblad/canvas/Canvas.tsx`, `src/werkblad/WerkbladV3.tsx`):**
  1. In het stijlblad `src/werkblad/werkblad-maquette.css` werd voor `.canonical-chrome[data-surface-model="flat-content"] .canonical-content .werkblad:not(...)` wel `padding: 0` ingesteld, maar bleef de negatieve buitenmarge `margin: calc(-1 * var(--ruimte-3))` (`-12 px` op desktop) en `margin: calc(-1 * var(--ruimte-2))` (`-8 px` op telefoon) uit `src/werkblad/werkblad.css` actief, terwijl `.canonical-workspace` op mobiel een rechtergoot `scrollbar-gutter: stable` reserveerde. Daardoor stak `<section class="werkblad">` `16–24 px` buiten `.canonical-content` (`overflow-x: clip`) uit en werden de rechter- en linkerranden samen met de kaarten en de ronde werkblad-instellingenknop `.wb3-instellen-icoon` doormidden afgesneden. Toegevoegd: `margin-inline: 0;` in `src/werkblad/werkblad-maquette.css` en `scrollbar-gutter: auto` voor de mobiele `.canonical-workspace` in `src/mobiel-ux.css`.
  2. Drie oorzaken die het verkleinen en uitbreiden van blokken `.wbc-item` op `WerkbladV3` blokkeerden en hun inhoud afkapten, zijn verholpen:
     - in `shared/werkblad-register.ts` is de minimale breedte `minAfm.w` van widgets verlaagd van `w.minK * 100` (`300..900 px`, wat op een telefooncanvas van `390 px` bij kaartbreedte `366 px` verkleinen blokkeerde) naar `Math.min(stdW, Math.max(140, Math.round(w.minK * 60)))` met behoud van `minAfm.h >= RIJ_PX` (`96 px`);
     - in `src/werkblad/canvas/kern.ts` zijn de vlag `proportioneel?: boolean` in `Beleid`, de functie `schuifLagereBurenOmlaag` (zodat bij het omlaag uitbreiden of proportioneel vergroten van een blok in de stroom- of rasterstand `overlap: false` het blok niet terugspringt tegen lagere buren, maar lagere blokken netjes met een tussenruimte van `12 px` omlaag schuift) en de functie `stapProportioneel(l, id, factor, beleid, limieten)` met de contextmenu-acties `kleiner` («Proportioneel verkleinen (−)»), `groter` («Proportioneel vergroten (+)») en `standaardMaat` («Standaardformaat (100 %)») toegevoegd;
     - in `src/werkblad/canvas/Canvas.tsx` en `src/werkblad/WerkbladV3.tsx` zijn de modusschakelaar `data-wb3="proportioneel"` («Proportioneel», standaard aan) in de bovenbalk van de instelmodus, de knoppen `kleiner`, `groter`, `standaard-maat` in het contextmenu en de proportionele inhoudsschaal `inhoudSchaalVoor(rect, std)` (`zoom` / `--wb3-inhoud-schaal`) tijdens het slepen (`rect: r`) toegevoegd, zodat bij het verkleinen of vergroten van een blok de volledige inhoud proportioneel meeschaalt zonder afgesneden te worden. Bewakingstest `tests/eenheid/site-001-snelheid.test.ts` is uitgebreid naar **42/42**, `tests/eenheid/werkblad-canvas-kern.test.ts` naar **56/56**.

| Voor | Na |
|---|---|
| ![voor: rechterrand van het werkblad en ronde instellingenknop .wb3-instellen-icoon zijn doormidden afgesneden door negatieve margin: -8px en blokken kunnen op telefoon niet worden verkleind](schermafdrukken/p30-werkblad-rand-schaal-voor.webp) | ![na: alle randen en knop .wb3-instellen-icoon zijn volledig zichtbaar (margin-inline: 0), blokken zijn vrij proportioneel te verkleinen en uit te breiden met meeschalende inhoud zonder afkapping, bewaking 42/42](schermafdrukken/p30-werkblad-rand-schaal-na.webp) |

- **Slimme bepaling en voorvertoning van de nieuwste GitHub-versie vóór het downloaden, gedeelde voortgangsbalk met tijdklok, annuleren en hervatten vanaf het stoppunt en opnieuw proberen met het laatst op de server geladen archief zonder opnieuw te downloaden (`backend/uitrol-github-ontvangen.ts`, `backend/uitrol-goedkeuring.ts`, `shared/uitrol-hervatten.ts`, `src/platform/uitrol-achtergrond-beheer.ts`, `src/platform/UitrolAchtergrondBand.tsx`, `src/uitrol/Upload.tsx`, `src/uitrol/upload.css`, `src/uitrol/GithubInstellingen.tsx`, `src/uitrol/geschiedenis-tijdlijn.ts`, `src/uitrol/Geschiedenis.tsx`, `src/BeheerUitrolWeergave.tsx`):**
  1. **Waarom bij een leeg veld eerder een oude versie van GitHub werd opgehaald:**
     - Bij een leeg tagveld riep `haalGithubReleaseOp` alleen `GET /repos/${repo}/releases/latest` aan en viel zij pas terug op de lijst `/releases` wanneer `/releases/latest` `404` teruggaf.
     - Omdat in `.github/workflows/site-001-uitgave.yml` uitgaven werden aangemaakt met `--latest=false`, bleef de `Latest`-wijzer op GitHub staan op de oude uitgave `20261110-141448` van 10.11.2026. Daardoor gaf `/releases/latest` `200 OK` met de oude uitgave terug en haalde het systeem telkens die oude versie op in plaats van de werkelijk nieuwste uitgave.
     - **Oplossing:** in `backend/uitrol-github-ontvangen.ts` zijn `extraheerReleaseVersieEnAsset`, `vindNieuwsteGithubRelease` en `haalLaatsteGithubReleaseInfo` ingevoerd, die bij een leeg veld parallel de lijst van de laatste 30 uitgaven `/releases?per_page=30` én `/releases/latest` opvragen, concepten en uitgaven zonder `.tar.gz`-archief overslaan, het canonieke versienummer `YYYYMMDD-HHMMSS` uit de bestandsnaam `mijn-ruimte-YYYYMMDD-HHMMSS.tar.gz` of de tag halen en wiskundig de uitgave met het **hoogste versienummer `YYYYMMDD-HHMMSS` aflopend** kiezen (met terugval op `published_at`). In `.github/workflows/site-001-uitgave.yml` is bovendien `--latest=false` vervangen door `--latest`.
  2. **Voorvertoning van de vastgestelde nieuwste GitHub-versie VÓÓR het klikken op «Downloaden»:**
     - De serverroute `POST /api/owner/uitrol/github/laatste` en de live informatiebalk `.ut-gh-laatste-preview` (`[data-ut-gh-laatste-versie]`) in `src/uitrol/Upload.tsx` en `src/uitrol/GithubInstellingen.tsx` tonen al vóór het indrukken van de downloadknop welke versie het systeem op GitHub als nieuwste heeft vastgesteld (bijvoorbeeld `20261128-213511`), de omvang in MB, de publicatiedatum, de vergelijking met de geïnstalleerde serverversie («nieuwer dan geïnstalleerd» / «al geïnstalleerd op de server») en een knop «Vernieuwen». Bij een leeg versieveld toont de hoofdknop direct: **«Laatste (20261128-213511) van GitHub downloaden en controleren»**.
  3. **Gedeelde stap 3 («Uploaden») met slimme voortgangsbalk (`%`, `MB / MB`), live tijdklok, snelheid, knop «Downloaden annuleren» en «Hervatten vanaf het stoppunt» (HTTP `Range`):**
     - Het starten van een GitHub-download in `src/uitrol/Upload.tsx` schakelt de wizard nu naar de gedeelde stap 3 (`Uploaden`), die dezelfde voortgangsbalk `.ut-voortgang` (`%`), live tijdklok `[data-ut-upload-timer]`, overgedragen megabytes en snelheid (`MB / MB · MB/s`), geschatte resterende tijd en bovenste strook `UitrolAchtergrondBand.tsx` gebruikt als bij het kiezen vanaf een toestel, en na afloop automatisch doorgaat naar stap 4 (`Goedkeuren`).
     - Op de server (`actieveGithubDownloads`, `leesActieveGithubDownloads`, `annuleerGithubReleaseOp`, route `POST /api/owner/uitrol/github/annuleren`) kan een actieve downloadstroom direct worden geannuleerd via `AbortController` met behoud van het reeds opgehaalde `.deel`-bestand op schijf, en bij het klikken op **«Hervatten vanaf het stoppunt»** (`[data-ut-gh-hervat-knop]`, `hervatOntvangstId`) hasht de server eerst het bestaande `.deel`-bestand (`sha256BestandDeel`) en downloadt hij de resterende bytes vanaf GitHub via de HTTP-kop `Range: bytes=${bestaandeBytes}-` (`206 Partial Content`) in toevoegmodus (`flags: 'a'`).
  4. **Opnieuw proberen met het laatst op de server geladen archief zonder opnieuw te downloaden en twee duidelijk onderscheiden knoppen met tussenruimte:**
     - In `shared/uitrol-hervatten.ts`, `backend/uitrol-goedkeuring.ts` en `backend/uitrol-github-ontvangen.ts` blijft het `.tar.gz`-archief van de laatst op de server geladen versie in de voorstelmap op schijf bewaard, ook bij afwijzing door de voorcontrole (`VOORCONTROLE_MISLUKT`, `BASIS_VEROUDERD`, `BASIS_COMMIT_VERSCHILT`), en vindt `laatstGeladenHervatbaarVoorstel` het laatst geladen archief waarvan het bestand op de server aanwezig is (`bestandAanwezig: true`).
     - Op het keuzescherm (`[data-ut-laatste-geladen-archief]` in `src/uitrol/Upload.tsx`), in de statusstrook van het voorstel (`src/BeheerUitrolWeergave.tsx`) en in de geschiedeniskaarten (`src/uitrol/Geschiedenis.tsx`) staan twee duidelijk onderscheiden knoppen met tussenruimte `.ut-hervat-keuze-rij` (`gap: 12px`):
       - eerste (primaire knop `ut-knop ut-knop-primair`): **«Opnieuw proberen met geladen archief `<versie>` (zonder downloaden)»**;
       - tweede (secundaire knop `ut-knop`): **«Nieuw pakket kiezen»**.
     - Bewakingstest `tests/eenheid/site-001-snelheid.test.ts` is uitgebreid naar **43/43**, `tests/eenheid/uitrol-hervatten.test.ts` — **44/44**, `tests/eenheid/uitrol-geschiedenis-tijdlijn-20261022.test.ts` — **20/20**.

| Voor | Na |
|---|---|
| ![voor: een leeg GitHub-versieveld haalde via /releases/latest de oude uitgave 20261110-141448 op, toonde de vastgestelde laatste versie niet vooraf, miste een gedeelde voortgangsbalk met tijdklok, annuleren en hervatten en dwong tot opnieuw downloaden](schermafdrukken/p31-uitrol-github-stroom-voor.webp) | ![na: het systeem bepaalt de werkelijk nieuwste uitgave op basis van YYYYMMDD-HHMMSS en toont deze vooraf, gebruikt de gedeelde stap 3 met %-balk, MB/s, live tijdklok, annuleren en hervatten vanaf het stoppunt (Range) en biedt twee gescheiden knoppen met tussenruimte voor opnieuw proberen met het laatst geladen archief en het kiezen van een nieuw pakket, bewaking 43/43](schermafdrukken/p31-uitrol-github-stroom-na.webp) |

- **Stabiel uitstelvenster voor berichten en ingebouwde interactieve maandkalender zonder zelfstandig sluiten (`src/MailUitstelBediening.tsx`, `src/mail-uitstel-bediening.css`, `src/MailLezerWerkbalk.tsx`, `src/MailPlanningMenu.tsx`):**
  1. **Verwijdering van zelfstandig sluiten na 140 ms bij het klikken op de kalender (`src/MailUitstelBediening.tsx`):** van `.mail-snooze-popover` is `onPointerLeave={scheduleHoverClose}` (`hoverCloseRef`, `hoverArmedRef`) volledig verwijderd, waardoor het openen van de systeemkalender `<input type="date">` of `<input type="time">` niet langer een `pointerleave`-gebeurtenis veroorzaakt die het uitstelvenster na 140 ms vernietigt.
  2. **Volledige isolatie van React-gebeurtenisbubbling op het portaal (`createPortal`):** in React bubbelen gebeurtenissen vanuit een portaal in `document.body` omhoog door de React-boom naar de berichtenrij (`MailBerichtRij`), het `⋮`-menu (`MailLezerWerkbalk`) en de achtergrond van het leesvenster (`LeesVenster`). Op `.mail-snooze-popover` en de wortel-`span` is `stopBubble` (`event.stopPropagation()`) toegevoegd voor `onClick`, `onMouseDown`, `onMouseUp`, `onPointerDown`, `onPointerUp`, `onTouchStart`, `onTouchEnd`, `onContextMenu` en `onKeyDown` (waarbij `Escape` uitsluitend het uitstelvenster sluit).
  3. **Ingebouwde interactieve maandkalender en snelle tijdkeuze (`[data-mail-snooze-calendar="true"]`):** bij het indrukken van «Datum en tijd kiezen» klapt rechtstreeks in `.mail-snooze-popover` een volledig maandkalenderraster open (`.mail-snooze-cal-grid`, ma–zo, maandnavigatie `‹` / `›`, dagkeuze met één tik zonder sluiten van het venster), een rij snelle tijdchips (`07:00`, `09:00`, `13:00`, `18:00`, `20:00`) en gesynchroniseerde `<input type="date">`- en `<input type="time">`-velden met `nativePickerGuardUntilRef`, een verruimde breedte van `312 px` (`.mail-snooze-popover.is-custom-open` in plaats van de krappe `214 px`) en `z-index: 760` (boven het `⋮`-paneel `680` en de lezerkop `700`).
  4. **Afstemming met het `⋮`-menu en het menu «Later versturen» (`src/MailLezerWerkbalk.tsx`, `src/MailPlanningMenu.tsx`):** in `MailLezerWerkbalk.tsx` negeert `onPointerDown` klikken binnen `.mail-snooze-popover` en sluit een actie uit het `⋮`-menu de lijst netjes met verankering op de `summary`-knop; in `MailPlanningMenu.tsx` zijn gebeurtenisisolatie en `pickerGuardUntilRef` voor `datetime-local` toegevoegd. Bewakingstest `tests/eenheid/site-001-snelheid.test.ts` is uitgebreid naar **44/44**.

| Voor | Na |
|---|---|
| ![voor: klikken op de kalender in het uitstelmenu activeerde onPointerLeave -> scheduleHoverClose (140 ms) en sloot het venster en omliggende lagen, terwijl het datumveld in het 214 px venster tot 74 px werd samengedrukt](schermafdrukken/p32-mail-uitstel-kalender-voor.webp) | ![na: het uitstelvenster (312 px, z-index 760) bevat een ingebouwde interactieve maandkalender, tijdchips en gesynchroniseerde datum- en tijdvelden met volledige gebeurtenisisolatie zonder zelfstandig sluiten, bewaking 44/44](schermafdrukken/p32-mail-uitstel-kalender-na.webp) |

- **Slim lezen van meldingen volgens het chatprincipe zonder automatisch verdwijnen, grijze verouderde functieknoppen met redentoelichting en verberging onder de ingeklapte capsule, soorttabbladen en sortering, veeg naar links «Archiveren» en naar rechts «Ongelezen», directe paneelopening en bovenste laadcapsule (`shared/meldingen-ecosysteem/model.ts`, `src/meldingen/ecosysteem/MeldingenPortaal.tsx`, `src/meldingen/ecosysteem/MeldingVeegKaart.tsx`, `src/meldingen/ecosysteem/meldingen-ecosysteem.css`, `src/CanoniekMeldingencentrum.tsx`, `src/identiteit/melding/MeldingEcosysteemPagina.tsx`):**
  1. **Meldingen lezen zoals in een chat zonder dat het paneel zichzelf automatisch leegveegt en slim opruimen (`MeldingenPortaal.tsx`):**
     - *Oorzaak:* in het tabblad `statusFilter === 'actief'` («Aandacht») liet het filter uitsluitend `g.status === 'nieuw' || vereistBevestiging` door. Zodra de gebruiker het paneel opende, riep de `IntersectionObserver` in `MeldingVeegKaart.tsx` na 600 ms `onZichtGelezen()` aan en zette `g.status` om naar `'gelezen'`, waardoor alle bekeken kaarten direct voor de ogen van de gebruiker uit de lijst verdwenen.
     - *Oplossing:* met de sessieset `gelezenInSessieIds` krijgen bekeken meldingen in het geopende paneel het dubbele leesvinkje `✓✓` en wordt de teller op de bel verlaagd, maar **blijven de kaarten rustig in de lijst staan** totdat het paneel wordt gesloten of de gebruiker op de nieuwe knop **«Gelezen opruimen (N)»** (`data-qa-id="puls-ruim-gelezen-op"`) drukt (met `Ongedaan maken`).
  2. **Grijze verouderde functieknoppen met redentoelichting bij indrukken en automatische verberging onder de ingeklapte capsule (`model.ts`, `MeldingVeegKaart.tsx`):**
     - De zuivere functie `bepaalActieBeschikbaarheid(geb, actie, opties)` controleert of een actie al eerder is uitgevoerd (`uitgevoerdeSleutels`, `alUitgevoerd`, `actieUitgevoerd`), of de melding al `opgelost` of in `archief` staat, of de geldigheidsduur (`verlooptOp` / `actionExpiresAt`) is verstreken, of dat een nieuwere gebeurtenis in de stroom dit voorstel al heeft afgehandeld.
     - In **ingeklapte staat (`!open`)** toont `.puls-kapsel-onder-rij` **uitsluitend actuele functieknoppen** (`actueleEigenActies`); verouderde knoppen worden automatisch verborgen.
     - In **uitgeklapte staat (`open`)** worden verouderde functieknoppen **grijs** weergegeven (`.puls-bevestig-pil.is-actie-verouderd`, `aria-disabled="true"`), en toont een tik op zo’n grijze knop de toelichtingsstrook `.mel-verouderd-reden` met de reden waarom de knop niet meer beschikbaar is.
  3. **Overzichtelijke soorttabbladen en geordende sortering (`MeldingenPortaal.tsx`):**
     - Direct onder de statustabbladen staat een vaste rij snelle soorttabbladen (`.puls-type-tabs`: **«Alle soorten»**, **«Beveiliging»**, **«Post»**, **«AI»**, **«Systeem»**, **«Cloud»**, **«GitHub»**, **«Apparaten»**) met pictogrammen en tellers per soort, plus een sorteerschakelaar (`sorteerVolgorde`: **«Op tijd (nieuwste)»**, **«Ongelezen en prioriteit»**, **«Op dienstsoort»**).
  4. **Veeg naar links = archiveren («Archiveren»), veeg naar rechts = als ongelezen markeren («Ongelezen») met focusbehoud (`model.ts`, `MeldingVeegKaart.tsx`, `MeldingenPortaal.tsx`):**
     - De veegactie `'ongelezen'` is toegevoegd aan `VEEG_ACTIES` en ingesteld als standaard voor `rechts: 'ongelezen'` (`links: 'archief'`). Bij een veeg naar rechts krijgt de melding de status `'nieuw'` (ongelezen) en wordt haar `id` aan `handmatigOngelezenIds` toegevoegd voor de huidige paneelsessie, zodat `IntersectionObserver` haar niet opnieuw als gelezen markeert totdat het paneel opnieuw wordt geopend.
  5. **Direct openen van het paneel zonder vertraging en bovenste live laadcapsule (`CanoniekMeldingencentrum.tsx`, `MeldingenPortaal.tsx`):**
     - `CanoniekMeldingencentrum.tsx` laadt `MeldingenPortaal` vooraf op de achtergrond na aanmelding en bij aanraking/focus op de bel, zodat het paneel in `0 ms` opent met de reeds beschikbare meldingen.
     - Terwijl op de achtergrond nieuwe gegevens van de server worden opgehaald (`laden === true`), verschijnt bovenaan in de lijst de compacte laadcapsule `.puls-laad-kapsel` (`data-qa-id="puls-laad-kapsel"`, `border-radius: 999px`) met draaiend pictogram en de tekst *«Nieuwe meldingen ophalen…»*. Bewakingstest `tests/eenheid/site-001-snelheid.test.ts` is uitgebreid naar **45/45**.

| Voor | Na |
|---|---|
| ![voor: het paneel opende vertraagd zonder laadcapsule, verwijderde bekeken meldingen na 0,6 s automatisch uit de lijst, miste zichtbare soorttabbladen en sortering en liet verouderde actieknoppen actief onder de capsule staan](schermafdrukken/p33-meldingen-paneel-voor.webp) | ![na: directe opening met bovenste laadcapsule .puls-laad-kapsel, lezen zoals in een chat ✓✓ zonder automatisch verdwijnen + knop «Gelezen opruimen», soorttabbladen en sortering, veeg naar links «Archiveren» en naar rechts «Ongelezen», verberging van verouderde knoppen onder de ingeklapte capsule en grijze knoppen met redentoelichting bij uitklappen, bewaking 45/45](schermafdrukken/p33-meldingen-paneel-na.webp) |

## Logboek

- **25.11.2026 23:25** — vertakking gemaakt vanaf `integratie`, taak `SITE-001` geregistreerd, `orch controleer` groen. Eerste overzicht van bestaande onderdelen.
- **25.11.2026 23:40** — punten 1–3 klaar; lokale testomgeving (PostgreSQL 18, Node 24, Chromium) buiten de opslagplaats opgezet.
- **25.11.2026 23:58** — punt 4 gecontroleerd (geen wijziging nodig); punten 5 en 19 klaar, volledige bouw met bewakers en typecontrole van de server groen.
- **26.11.2026 00:25** — punten 6–9 klaar (titels, voorbeeldafbeelding, pictogrammen, `sitemap.xml`, `robots.txt`); zwarte pagina van het tabblad «Bezoeken» verholpen; volledige bouw groen.
- **26.11.2026 06:00** — punten 10 en 11 klaar. De eigenaar gaf opdracht «акаунт» overal in de interface te vervangen door «обліковий запис».
- **26.11.2026 06:20** — punt 13 klaar: datumkleur en koppelingen in donkere weergave op de juridische pagina's verholpen; axe-core 0 schendingen.
- **26.11.2026 06:40** — punt 15 klaar: echte 404 op de server, losse pagina zonder aanmelding, gedecodeerd pad.
- **26.11.2026 07:10** — punt 14 klaar: meting op breedtes 320–768 gaf 174 fouten, na de verbetering 0; Fastmail kreeg een plek op de e-mailbaan.
- **26.11.2026 07:30** — punt 16 klaar: één echt kapotte koppeling verholpen, naam van de voorwaarden gelijkgetrokken, nieuwe bewakingstest.
- **26.11.2026 07:55** — punt 17 klaar: de server doorstond 400 kapotte verzoeken zonder crash; 7 formulierfouten in de browser verholpen, nieuwe bewakingstest.
- **26.11.2026 08:00** — punt 18 klaar: snelheidslimieten live gecontroleerd (6 van 6), 56 openbare routes uitgezocht, nieuwe bewakingstest.
- **26.11.2026 22:55** — sessie overgenomen door `Gemini 4 Carbon High` (`Google Antigravity`) na stop door limietuitputting van `Claude Opus 5.5 (High)` (`Antigravity Google`) op vastlegging `204f9ec8`; vervanging naar «обліковий запис» in 285 bestanden afgerond met bewakingstest 8/8 en auteurschapsregistratie van beide modellen.
- **26.11.2026 23:35** — punt 12 klaar (`Gemini 4 Carbon High` · `Google Antigravity`): `/toegang` 67 % lichter (666 → 220 kB), `id/` versneld (`LCP` −46 %, netwerkstilte 15,5 → 1,48 s, CPU-blokkering op telefoon −72 %, `4xx`-fouten 2 → 0), bewakingstest 9/9 toegevoegd.
- **26.11.2026 23:52** — punt 20 klaar (`Gemini 4 Carbon High` · `Google Antigravity`): op alle 6 kernschermen precies één hoofdactie gewaarborgd (2 → 0 fouten), bewakingstest 8/8.
- **27.11.2026 00:21** — punt 21 klaar (`Gemini 4 Carbon High` · `Google Antigravity`): live controle van alle knoppen en interactieve acties zonder en met aanmelding (4 → 0 fouten: `aria-label` op `/toegang`, 404 `/api/owner/workspaces/list` verholpen, tabbladtitel na aanmelden, kaart voor leeg werkblad in `WerkbladV3`), bewakingstest 7/7.
- **27.11.2026 00:33** — punt 22 klaar (`Gemini 4 Carbon High` · `Google Antigravity`): alle lagen van foutregistratie en gezondheidsbewaking gecontroleerd (`/__gezondheid?diep=1`, `proces-vangnet`, `nazorg`, register van 333 acties); `server/rook.ts` aangepast voor `tech-ruimtes-v2` (code 2 → 0) en `rook-controle`-test hersteld (40/40), bewakingstest 7/7 toegevoegd.
- **27.11.2026 00:44** — punt 23 klaar (`Gemini 4 Carbon High` · `Google Antigravity`): live cyclus van versleutelde reservekopie `backup-maken.sh` + `age` en terugzetten `pg_restore` op PostgreSQL 18.7 uitgevoerd (100 % overeenkomst van 208 migraties, 224 tabellen en 3322 rijen); onverenigbaar `postgresql-17` → `postgresql-18` hersteld in `archief-herstellen.sh` en herstelgidsen, bewakingstest 6/6 toegevoegd.
- **27.11.2026 00:54** — punt 24 klaar (`Gemini 4 Carbon High` · `Google Antigravity`): `Cross-Origin-Opener-Policy`, `Cross-Origin-Resource-Policy` en `X-Permitted-Cross-Domain-Policies` toegevoegd (volledige 9/9 beveiligingskoppen met behoud van voorbeeldafbeelding en Telegram-venster), snelheidslimieten en blokkering geverifieerd, bewakingstest 7/7.
- **27.11.2026 01:18** — punt 25 klaar (`Gemini 4 Carbon High` · `Google Antigravity`): volledige ketencontrole van registratie, aanmelding en wachtwoord-/accountherstel afgerond (11 reeksen, 432/432 controles op PostgreSQL 18.7 met afgedwongen RLS), direct legen van vlaggengeheugen hersteld in `backend/account-wissen.ts` en twee testreeksen, ketenbewaker `site-001-aanmelden-herstel.test.ts` (12/12) toegevoegd. **Alle 25 van 25 punten zijn voltooid.**
- **27.11.2026 17:05** — aanvullende verbetering op opmerking van de eigenaar (`Gemini 4 Argon High` · `Google Antigravity`): direct behoud en herstel van e-mail, labels, geopend bericht en geladen bijlagen tussen subdomeinen en bij terugkeer naar het tabblad zonder herhaald herladen en zonder overbodige voortgangsbalk `#tsv-voortgang` (bewakingstest `site-001-snelheid.test.ts` uitgebreid naar 16/16).
- **27.11.2026 19:22** — aanvullende verbetering op opmerking van de eigenaar (`Gemini 4 Argon High` · `Google Antigravity`): verzending van antwoorden en nieuwe berichten hersteld (filtering van `DRAFT`-concepten, selectie van `lastIncoming`, `Content-Transfer-Encoding: base64` met regels ≤ 76 tekens en RFC 2047 `Subject` in `buildReplyRaw`, terugval op actieve postbus), achtergronddienst `src/mail/uitgaande-post-achtergrond.ts` (`mr_uitgaande_post_v1`, `keepalive: true`) tussen subdomeinen en directe meldingsbox `.canonical-notification-toast` met knop «Opnieuw verzenden» op alle subdomeinen toegevoegd (bewakingstest `site-001-snelheid.test.ts` uitgebreid naar 22/22).
- **27.11.2026 20:08** — aanvullende verbetering op opmerking van de eigenaar (`Gemini 4 Argon High` · `Google Antigravity`): lange mobiele balk `.mq-anker-onderbalk` omgevormd tot een compacte capsuleknop `.mq-onderbalk-trekker` direct in `.mail-top-command-bar` tussen de menuknop (`☰`) en het zoekveld (`MailSearchField`), en het zoekveld in `src/MailZoekVeld.tsx` adaptief gemaakt (krimpen tot zoekpictogram `🔍` bij resterende breedte `< 168 px` met openklappen bij aanraken, of duidelijke afstand tussen «Zoeken» en de filterknop bij voldoende breedte; bewakingstest `site-001-snelheid.test.ts` uitgebreid naar 25/25).
- **27.11.2026 20:50** — aanvullende verbetering op opmerking van de eigenaar (`Gemini 4 Argon High` · `Google Antigravity`): alle drie de bijlageweergaven («Gedeelde weergave», «Compact paneel v2», «Klassiek») samengevoegd tot één enkel **Compact paneel v2** (`src/bijlage-v2/BijlageWerkbalk.tsx`) met alle functionaliteit van de drie weergaven (byte- en afzendercontrole, factuurkaart, «Betaling in Agenda», «Wat is gewijzigd», «Zoeken in bijlagen», «Ondertekenen of markeren», «Donkere documentpagina's», onderste miniatuurstrook, veegnavigatie, onthouden van leesplek, zoom 25–400%, AI en vertaling, `PdfWerkbalk`, 30+ vakspecifieke bewerkingsacties en notitie uit bijlage) en zonder de overbodige modusschakelaar in `•••` (bewakingstest `site-001-snelheid.test.ts` uitgebreid naar 28/28).
- **27.11.2026 21:28** — aanvullende verbetering op opmerking van de eigenaar (`Gemini 4 Argon High` · `Google Antigravity`): kleuren en letterdiktes van gelezen en ongelezen berichten in de berichtenlijst geordend (`mail-lezer-opstel-maquette.css`, `mail-lijst-klassiek.css`, `mail-gesprek-bewerker.css`, `mail-rij-2026-10-18.css`, `mail-minimum-rij.css`, `MailBerichtRij.tsx`, `MailMinimumBerichtRij.tsx`, `MailInstellingenVoorbeeld.tsx`): witte / primaire heldere tekstkleur (`var(--mq-tekst, var(--text))`) en dikte `650` uitsluitend voor ongelezen berichten (`.unread`), en bij gelezen berichten (`.read`) een grijze tint (`var(--mail-row-secondary)`) voor zowel onderwerp, afzender als inhoud, waarbij het onderwerp van een gelezen bericht een bescheiden, verzorgde halfvette dikte `font-weight: 500` heeft tegenover `400` voor de gewone berichttekst (bewakingstest `site-001-snelheid.test.ts` uitgebreid naar 29/29).
- **27.11.2026 22:15** — aanvullende verbetering op opmerking van de eigenaar (`Gemini 4 Argon High` · `Google Antigravity`): afkapping van afzenderbadges (`.afz-groep` / `.afz-badge`) in alle lijstmodi en berichtkop verholpen (`overflow: visible`, `margin-inline-start: 0; padding-inline-start: 4px; box-sizing: border-box` op `.afz-adres`, `align-items: center`) en onterechte verdacht-markering van officiële afzenders opgelost (uitgebreide lijst officiële verzend- en regionale domeinen in `shared/mail-bekende-afzenders.ts`, DKIM van dezelfde dienst en algemene dienstnamen `Support` / `Info` / `Підтримка` in `shared/mail-afzenders.ts`, `AFZENDER_REGELS_VERSIE = 4` met automatische herbeoordeling in `backend/mail-afzenders.ts`; bewakingstest `site-001-snelheid.test.ts` uitgebreid naar 30/30).
- **28.11.2026 09:25** — aanvullende verbetering op opmerking van de eigenaar (`Gemini 4 Argon High` · `Google Antigravity`): opmaakbreuk van meerkoloms-tabellen en tabelhandtekeningen in HTML-berichten op mobiel verholpen (`src/MailBerichtTekst.tsx`, `src/mail-tekst-passend.ts`): geforceerde `overflow-wrap: anywhere` vervangen door `overflow-wrap: break-word; word-break: normal` op `body` en tabelcellen `<td>`/`<th>`, `normaliseerMailTabellen(doc)` toegevoegd (omzetting `table-layout: fixed` naar `auto`, verwijdering van knellende vaste breedtes in `px`/`pt`/`in`/`cm`, beschermde `min-width: 88–92 px` voor inhoudelijke kolommen met behoud van smalle pictogramkolommen `<= 64 px`, begrenzing van bovenmatige zijmarges uit Word/Outlook) en live bewaking `herstelKnellendeTabelKolommen(doc)` in `pasMailDocumentAan` toegevoegd (bewakingstest `site-001-snelheid.test.ts` uitgebreid naar 31/31).
- **28.11.2026 11:40** — aanvullende verbetering op opmerking van de eigenaar (`Gemini 4 Argon High` · `Google Antigravity`): mobiele en desktopweergave van het venster «Toegang bevestigen» heringericht (`src/platform/bevestig-toegang.tsx`, `src/platform/bevestig-toegang.css`, `backend/toegangslaag.ts`): ondersteuning voor eigen profielfoto’s `data:image/...` via `veiligeFoto` + `accountBeeld` en clientterugval `lokaalAccountFallback()`, accountpaspoort met ronde profielfoto `36×36 px`, schild «Aangemeld als · Bevestigt deze actie», volledige naam en onafgebroken e-mailadres, samenhangende actiekaart met pil «Kroniek & meldingen» en kroniektoelichting, compacte uitklapregels zonder 60 px lege kaders en chipknoppen voor alternatieve methoden (bewakingstest `site-001-snelheid.test.ts` uitgebreid naar 32/32, `bevestig-toegang-opmaak-20261025.test.ts` — 19/19).
- **28.11.2026 14:56** — aanvullende verbetering van twee opmerkingen van de eigenaar in één gezamenlijke uitgave (`Gemini 4 Argon High` · `Google Antigravity`): 1) witte rechthoekige driehoekjes in de afgeronde hoeken van het bovenste bericht en dubbele linkerstreep op ongelezen berichten in de berichtenlijst verholpen (`src/mail/mail-werkruimte-maquette.css`, `src/mail/mail-lijst-klassiek.css`, `src/mail-mobiel.css`: transparante achtergrond en `border-radius: 15px` op `.google-mail-list`, `border-radius: inherit; background: transparent; z-index: 1` op `.mail-row-block-stream`, één enkele indicator `.google-mail-row.unread::before` zonder dubbele `box-shadow: inset 3px 0 0`); 2) de melding van de technische ruimte `.rw-dok-melding` («De technische ruimte is nu niet beschikbaar.») omgevormd van een vierkant kader tot een compacte enkelregelige pilcapsule (`border-radius: 999px; min-height: 26px; padding: 3.5px 9px; font-size: 11px`) op het formaat van de laadcapsule `#tsv-laad-kapsel`, gekoppeld aan de meldingsgeschiedenis in het algemene meldingspaneel via `emitCanonicalNotice({ retain: true, alleenPaneel: true, source: 'tech-ruimte', kind: 'warning' })`, voorzien van automatische uitdoving na 4 s (`UITLEG_DUUR_MS = 4000`) en verlaagd naar `z-index: 230` met verberging achter het geopende zijmenu en meldingspaneel (`src/tech/ruimtes/RuimteDok.tsx`, `src/tech/ruimtes/ruimtes.css`, `src/tech/tech-maquette.css`; bewakingstest `site-001-snelheid.test.ts` uitgebreid naar 34/34).
- **28.11.2026 15:46** — aanvullende verbetering op opmerking van de eigenaar (`Gemini 4 Argon High` · `Google Antigravity`): `MaquetteAnkerRail` van onderaan naar bovenaan de pagina verplaatst in `src/BeheerConsoleWeergave.tsx`, `src/DomoticaWeergave.tsx` en `src/ApiPlatformWeergave.tsx`, en op mobiele schermen (`<= 700px`) in `src/maquette-kern/maquette-oppervlakken.css` en `src/maquette-kern/maquette-klassiek.css` de capsuleknop voor pagina-onderdelen `.mq-anker-onderbalk` rechtstreeks in de bovenbalk geplaatst (`position: fixed; top: 10px; left: 58px; z-index: 215`) tussen de hoofdmenuknop (`☰`) en de zoekknop (`🔍`) met automatische verberging van het dubbele `.canonical-mobile-crumb` — volgens hetzelfde principe als op het e-mailsubdomein (bewakingstest `site-001-snelheid.test.ts` uitgebreid naar 35/35).
- **28.11.2026 16:35** — aanvullende verbetering op opmerking van de eigenaar (`Gemini 4 Argon High` · `Google Antigravity`): ovale vervorming van de ververs- en instellingenknoppen verholpen (`.mail-top-refresh`, `.mail-top-settings` — zuiver ronde knoppen `40×40 px` op `<= 440 px` en `44×44 px` op `<= 700 px` met `aspect-ratio: 1/1; border-radius: 50%`), doorlopende rotatie van de verversknop `@keyframes mail-ververs-draai` en een live bovenste statuscapsule `.mail-ververs-kapsel` toegevoegd (fasen «Verzoek verzonden…» → «Nieuwe berichten controleren…» → «Antwoord ontvangen…» → groene capsule met vinkje «Bijgewerkt: geen nieuwe berichten» / «N nieuwe berichten ontvangen» of rode foutcapsule, en bij herhaald indrukken tijdens een lopend verzoek «Even geduld, het vorige verzoek wordt verwerkt…» zonder dubbele verzoeken; bewakingstest `site-001-snelheid.test.ts` uitgebreid naar 36/36).
- **28.11.2026 17:15** — aanvullende verbetering op opmerking van de eigenaar (`Gemini 4 Argon High` · `Google Antigravity`): hoogteaansluiting en scrollbaarheid van het aanmeldscherm hersteld (`src/aanmeld-herontwerp.css`: `position: relative; height: 100%; max-height: 100dvh; overflow-y: auto` op `main.canonical-chrome:has(.mr-sign-in)` en extra onderruimte bij geopende toestemmingsband `.mr-toestemming`) en automatisch vloeiend omlaagscrollen naar de uitgeklapte lijst bij het indrukken van «Andere aanmeldmethoden» in `src/AanmeldAndereOpties.tsx` toegevoegd (bewakingstest `site-001-snelheid.test.ts` uitgebreid naar 37/37).
- **28.11.2026 17:50** — aanvullende verbetering op opmerking van de eigenaar (`Gemini 4 Argon High` · `Google Antigravity`): in het accountmenu (`AccountMenuV3.tsx` en `CanoniekAccountMenu.tsx`) klapt het indrukken van het plusje «+», «Aanmelden bij uw account» of «Aanmelden bij een ander account» nu de ingebouwde kaart `src/aanmelden/AanmeldKeuzePaneel.tsx` open met alle op de site beschikbare aanmeldmethoden (Google, Telegram, actieve methoden zonder Google uit `AanmeldZonderGoogle` met `intent: 'login' | 'replace-tab'` en de uitklapbare lijst «Andere aanmeldmethoden» `AanmeldAndereOpties` + het onthoudvakje) in plaats van dwangmatig alleen naar Google door te sturen (bewakingstest `site-001-snelheid.test.ts` uitgebreid naar 38/38).
- **28.11.2026 18:58** — aanvullende verbetering op opmerking van de eigenaar (`Gemini 4 Argon High` · `Google Antigravity`): de vensters «De technische ruimte openen» (`StartVenster.tsx`, `ruimtes.css`) en «Toegang bevestigen» (`bevestig-toegang.tsx`, `bevestig-toegang.css`) samenhangend gemoderniseerd: ouderwetse kaderopbouw en schreeflettertype op `h3` verholpen, klokpictogrammen `.rs-chip-icoon` toegevoegd aan het 3×2-raster van duurtegels, onderwerpmedaillons `.rs-kaart-icoon` toegevoegd aan de modi zonder tijdsgrens, redensjablonen omgevormd tot visuele onderwerpkaarten `REDEN_SJABLONEN` met pictogrammedaillons `.rs-sjabloon-icoon` en onderwerpbijschrift `.rs-sjabloon-onderwerp`, en in «Toegang bevestigen» de actiedetails vormgegeven als visuele onderwerpblokken `.bevestig-toegang-onderwerp` («Gevolg» en «Kroniek en meldingen») met pictogrammedaillons en een tweekolomsraster van alternatieve methodeknoppen met medaillons `.bevestig-toegang-alt-icoon` (bewakingstest `site-001-snelheid.test.ts` — 39/39, `bevestig-toegang-opmaak-20261025.test.ts` — 19/19).
- **28.11.2026 19:33** — aanvullende verbetering op opmerking van de eigenaar (`Gemini 4 Argon High` · `Google Antigravity`): in de kop van de bijlageweergave op mobiele toestellen (`src/bijlage-v2/bijlage-v2.css`, `src/bijlage-weergave/weergave.css`, `src/mail-mobiel-passend.css`, `src/mail/posta-vensters.css`) in de menuknopstand (`.sidebar-drawer-mode`) een beschermde linkerbinnenruimte voor de menuknop `☰` en haar meldingsteller (`padding-left: calc(var(--canonical-command-inline-start, 58px) - 6px)` bij `12px` kopmarge, zodat de bestandsnaam begint op `x = 64 px > 54 px`) en een tweeregelige mobiele indeling van `header.bv2-kop` (volledige bestandsnaam in de bovenste rij rechts van `☰` en bedieningsknoppen in de onderste rij) toegevoegd, zodat de bestandsnaam nooit onder de menuknop valt (bewakingstest `site-001-snelheid.test.ts` — 40/40).
- **28.11.2026 20:03** — aanvullende verbetering op opmerking van de eigenaar (`Gemini 4 Argon High` · `Google Antigravity`): in `src/maquette-kern/maquette-oppervlakken.css` de overbodige tweede capsule, dubbele achtergrond, dubbele rand, tweede schaduw en binnenmarges (`padding: 5px 8px` → `0`, `border: 0`, `background: transparent`, `box-shadow: none`) van de houder `.canonical-topbar .canonical-account-anchor:not(.mr-guest-mobile-account)` en de gasthouder `.canonical-account-menu` verwijderd, zodat de zoekknop `.zk-trigger-mobiel` (`44×44 px`) en het zoekveld `.zk-trigger` één zuiver kader hebben zonder dubbele omlijning (bewakingstest `site-001-snelheid.test.ts` — 41/41).
- **28.11.2026 20:53** — aanvullende verbetering op opmerking van de eigenaar (`Gemini 4 Argon High` · `Google Antigravity`): het afsnijden van de rechter- en linkerranden van het werkblad en de ronde instellingenknop `.wb3-instellen-icoon` verholpen (`margin-inline: 0` in `src/werkblad/werkblad-maquette.css`, `scrollbar-gutter: auto` op de mobiele `.canonical-workspace` in `src/mobiel-ux.css`), het verkleinen en uitbreiden van blokken `.wbc-item` op telefoon vrijgemaakt (`minAfm.w` vanaf `140 px` in `shared/werkblad-register.ts`, automatisch omlaagschuiven van lagere buren `schuifLagereBurenOmlaag` bij uitbreiden in `src/werkblad/canvas/kern.ts`) en een modus voor proportioneel verkleinen en vergroten van blokken (`data-wb3="proportioneel"`, `stapProportioneel`, contextmenu-acties `kleiner` / `groter` / `standaard-maat`) met proportioneel meeschalen van de binneninhoud `inhoudSchaalVoor` (`zoom` / `--wb3-inhoud-schaal`) zonder afkapping toegevoegd (bewakingstest `site-001-snelheid.test.ts` — 42/42, `werkblad-canvas-kern.test.ts` — 56/56).
- **28.11.2026 22:25** — aanvullende verbetering op opmerking van de eigenaar (`Gemini 4 Argon High` · `Google Antigravity`): bepaling van de nieuwste uitgaveversie op GitHub hersteld (`vindNieuwsteGithubRelease` en `haalLaatsteGithubReleaseInfo` in `backend/uitrol-github-ontvangen.ts` vragen parallel `/releases?per_page=30` en `/releases/latest` op en kiezen de uitgave met het hoogste versienummer `YYYYMMDD-HHMMSS` in plaats van de oude `Latest`-wijzer, en in `.github/workflows/site-001-uitgave.yml` is `--latest` ingeschakeld), voorvertoning van de vastgestelde nieuwste GitHub-versie vóór het klikken op «Downloaden» toegevoegd (`POST /api/owner/uitrol/github/laatste`, `.ut-gh-laatste-preview` in `Upload.tsx` en `GithubInstellingen.tsx`), GitHub-downloads gekoppeld aan stap 3 van de wizard (`Upload.tsx`, `UitrolAchtergrondBand.tsx`) met voortgangsbalk `%` en `MB / MB`, live tijdklok `[data-ut-upload-timer]`, snelheid `MB/s`, knop «Downloaden annuleren» (`POST /api/owner/uitrol/github/annuleren`) en knop «Hervatten vanaf het stoppunt» (HTTP `Range: bytes=${bestaandeBytes}-` op het bewaarde `.deel`-bestand met `sha256BestandDeel`), en behoud van het laatst op de server geladen archief (ook bij `VOORCONTROLE_MISLUKT` / `BASIS_VEROUDERD`) met twee gescheiden knoppen met tussenruimte `.ut-hervat-keuze-rij` («Opnieuw proberen met geladen archief `<versie>` (zonder downloaden)» en «Nieuw pakket kiezen») in `Upload.tsx`, `BeheerUitrolWeergave.tsx` en `Geschiedenis.tsx` ingevoerd (bewakingstest `site-001-snelheid.test.ts` — 43/43, `uitrol-hervatten.test.ts` — 44/44, `uitrol-geschiedenis-tijdlijn-20261022.test.ts` — 20/20).
- **29.11.2026 06:35** — aanvullende verbetering op opmerking van de eigenaar (`Gemini 4 Argon High` · `Google Antigravity`): het zelfstandig sluiten van het uitstelvenster en omliggende lezer- en lijstlagen bij het openen van de kalender verholpen (`src/MailUitstelBediening.tsx`, `src/mail-uitstel-bediening.css`, `src/MailLezerWerkbalk.tsx`, `src/MailPlanningMenu.tsx`): sluitwekker `onPointerLeave={scheduleHoverClose}` (140 ms) verwijderd, React-gebeurtenisbubbling op het portaal `createPortal` geïsoleerd (`stopBubble` op alle gebeurtenissen van `.mail-snooze-popover`), een ingebouwde interactieve maandkalender (`.mail-snooze-cal-grid` met maandnavigatie `‹` / `›` en dagkeuze met één tik), snelle tijdchips (`07:00`, `09:00`, `13:00`, `18:00`, `20:00`) en gesynchroniseerde datum- en tijdvelden met `nativePickerGuardUntilRef`, breedte `312 px` en `z-index: 760` toegevoegd (bewakingstest `site-001-snelheid.test.ts` — 44/44).
- **29.11.2026 07:25** — aanvullende verbetering op opmerking van de eigenaar (`Gemini 4 Argon High` · `Google Antigravity`): weergave en interactie van het meldingspaneel verbeterd (`shared/meldingen-ecosysteem/model.ts`, `src/meldingen/ecosysteem/MeldingenPortaal.tsx`, `src/meldingen/ecosysteem/MeldingVeegKaart.tsx`, `src/meldingen/ecosysteem/meldingen-ecosysteem.css`, `src/CanoniekMeldingencentrum.tsx`, `src/identiteit/melding/MeldingEcosysteemPagina.tsx`): 1) lezen volgens het chatprincipe (`✓✓` zonder automatisch verdwijnen uit het geopende tabblad `gelezenInSessieIds`) en slimme opruimknop «Gelezen opruimen (N)» (`data-qa-id="puls-ruim-gelezen-op"`) ingevoerd; 2) beschikbaarheidsbepaling voor functieknoppen `bepaalActieBeschikbaarheid` met automatische verberging van verouderde knoppen onder de ingeklapte capsule (`actueleEigenActies`) en grijze knoppen (`.is-actie-verouderd`) met redentoelichting (`.mel-verouderd-reden`) bij uitklappen toegevoegd; 3) zichtbare rij soorttabbladen (`.puls-type-tabs`) en sorteerschakelaar (`sorteerVolgorde`) toegevoegd; 4) veeg naar links «Archiveren» (`links: 'archief'`) en veeg naar rechts «Ongelezen» (`rechts: 'ongelezen'`) met focusbehoud `handmatigOngelezenIds` ingesteld; 5) vooraf laden van `MeldingenPortaal` voor directe opening en bovenste laadcapsule `.puls-laad-kapsel` toegevoegd (bewakingstest `site-001-snelheid.test.ts` — 45/45).
- **29.11.2026 07:50** — aanvullende verbetering op opmerking van de eigenaar (`Gemini 4 Argon High` · `Google Antigravity`): interactiemodi van het afzendervenstertje naast de naam in de e-maildienst (`src/afzenders/AfzenderBadge.tsx`, `src/afzenders/afzenders.css`) gescheiden voor computermuis en aanraakschermen: bij muisbediening (`pointerType === 'mouse'`) opent `.afz-tip` bij aanwijzen en sluit automatisch zodra de muisaanwijzer het pictogram en het venstertje verlaat (`verbergBijMuis`), terwijl op een smartphone (`pointerType !== 'mouse'`) het aanraken van het pictogram het venstertje vastzet (`vastDoorAanraking = true`, `.is-vast-aanraking`) zodat het niet verdwijnt wanneer de vinger wordt opgetild en alle actieknoppen («Zelf controleren en bewaren in contacten», «Bewaren in contacten», «Alle contacten en het bewijs») rustig bediend kunnen worden, en pas sluit bij opnieuw aanraken van het pictogram, wegvegen van het venstertje (`bijTipPointerMove` / `bijTipPointerUp`), de sluitknop `×` (`data-qa-id="afzender-tip-sluit"`) of een tik buiten het venstertje (bewakingstest `site-001-snelheid.test.ts` — 46/46).
