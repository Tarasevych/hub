> 🌐 **Taal / Мова:** [Українська](ПЛАН-ВЛАСНИХ-ДОМЕНІВ-DOMEIN-001.uk.md) · **Nederlands** | [Hoofdpagina](../../LEESMIJ.md) · [Documentatie-index](../INDEX.nl.md)

# Uitputtend technisch uitvoerings- en testplan voor taak `DOMEIN-001`
**Deelsysteem voor eigen Latijnse en cyrillische gebruikersdomeinen, taalsubdomeinen en -paden, zelfstandige aanmelding, e-mail op eigen domein en rechtstreeks beheer van `DNS`-aanbieders in het platform «Mijn Ruimte»**

- **Taakcode**: `DOMEIN-001`
- **Opslagplaats**: `Tarasevych/hub`
- **Werktak**: `feature/domein-001-20261130-053646`
- **Uitgangsbasis**: actieve geïnstalleerde uitgave `20261129-191312` op vastlegging `be1a04125032bce5480c0d4d789a5a5bb2df574f` (`regelsVersie 1.8.0`)
- **Functievlag (`VLAG-001`)**: `eigen-domeinen-v1` (begintoestand in de migratie: `aan = false, standaard = false`)
- **Status van de huidige stap**: tussentijdse bewaring van het volledige technische plan, de 8 door de eigenaar goedgekeurde besluiten en de verkenningsresultaten in werktak `feature/domein-001-20261130-053646` en een conceptsamenvoegingsverzoek op `GitHub`; wijziging van broncode en migraties vindt uitsluitend plaats na persoonlijke goedkeuring van het plan door de eigenaar.

> [!IMPORTANT]
> **Machtigingsgrens van de planningsfase.** Dit document vormt de tussentijdse vastlegging van het volledige tweetalige technische plan van taak `DOMEIN-001` in werktak `feature/domein-001-20261130-053646` voor rechtstreekse beoordeling en persoonlijke goedkeuring door de eigenaar én voor 100% continuïteit tussen alle AI-agenten die uitsluitend toegang hebben tot `GitHub`. Binnen deze planningsvastlegging wordt geen enkele regel programmacode (`src/`, `backend/`, `server/`, `shared/`, `public/`, `deploy/`, `scripts/`) en geen enkele databasemigratie (`migrations/`) aangepast vóór goedkeuring van het plan door de eigenaar.

---

## 0. Eindconclusie en bevindingen van de voorafgaande codebasisverkenning

De voorgestelde architectuur van `DOMEIN-001` stelt elke goedgekeurde gebruiker van «Mijn Ruimte» in staat een eigen Latijns of cyrillisch domein te koppelen (bijvoorbeeld `` `мійпростір.укр` `` of `` `voorbeeld.nl` ``), subdomeinen en paginapaden in de eigen taal of met zelfgekozen woorden in te richten, op het eigen domein aan te melden zowel via een directe cryptografische sessie-uitwisseling met `id.tarasevych.com` als volledig zelfstandig met een eigen toegangssleutel (`WebAuthn`), e-mail met het eigen domein te koppelen (inclusief cyrillische adressen zoals `` `ім'я@мійдомен.укр` ``, automatische uitgifte van `MTA-STS`, dubbele ondertekening met `DKIM Ed25519 + RSA-2048` en een profiel voor een afzonderlijk `Stalwart`-postknooppunt) en `DNS`-records rechtstreeks vanuit de website te beheren via 10 aanbieders van de eerste reeks of een universele `BIND`-zonebewerker — met strikte naleving van de regel van **0 euro kosten**, eind-tot-eind-versleuteling van aanbiederssleutels in `Sleutelkluis` (`dek1.`), afgedwongen rij-isolatie in `PostgreSQL 18.6` (`FORCE ROW LEVEL SECURITY`) per ruimte `prive` / `technisch`, volledige onveranderlijkheid van de systeemketen `*.tarasevych.com` en alle 15 eisen van het manifest «Klimop» (`KLIMOP-001`).

### 0.1. Vastgestelde feiten uit de codebasisverkenning van de opslagplaats

Voorafgaand aan het opstellen van dit plan is een doorlopende verkenning van de codebasis en de actieve omgeving uitgevoerd langs zes assen:

1. **Toestand van opslagplaats, regels en actieve server**:
   - Geldende versie van de coördinatieregels: `1.8.0` (`orchestratie/beleid.json:3`, afdruk `a0d8153f3da9...`, controle `orch.mjs controleer` geslaagd).
   - Op de actieve server `https://hub.tarasevych.com/api/version` draait uitgave **`20261129-191312`** op vastlegging **`be1a04125032bce5480c0d4d789a5a5bb2df574f`** (werktak `feature/site-001-20261125-232500`, geopend samenvoegingsverzoek nr. 214, dat 138 vastleggingen vóórloopt op `origin/integratie`; in `orchestratie/geinstalleerd.json` staat nog de eerdere basismarkering `20261129-182307` op `c3bb91cd9415`, zodat de geverifieerde actieve serverstatus als bron van waarheid is genomen).
   - Het hoogste migratienummer voor `PostgreSQL` in de opslagplaats is **`0342_tg_rechtstreeks_bevestigen.sql`** (nieuwe migraties starten vanaf `0343`). De lokale `Docker`-voorziening, `Google Chrome` en `Playwright` zijn beschikbaar voor migratieproeven op `PostgreSQL 18` en ketentests.
2. **Domeinkern, toegangspoort en `TLS`-certificaten**:
   - In `backend/deployment-identiteit.ts:13-44` zijn `PUBLIC_DOMAIN = 'tarasevych.com'`, de 11 subdomeinen `SERVICE_HOSTS`, `DASHBOARD_HOST` en `COOKIE_SCOPE = 'Domain=.tarasevych.com; Path=/'` statisch vastgelegd.
   - De webserver `server/start.ts:70, 343-356, 585-587` weigert elke onbekende `Host` met statuscode `421` en elke vreemde `Origin` met statuscode `403 CSRF_ORIGIN_DENIED`.
   - Het openbare netwerkverkeer van `*.tarasevych.com` komt via de `cloudflared`-tunnel binnen op `127.0.0.1:8080`, terwijl `Caddy 2.11.7` uitsluitend via de afgeschermde lokale aansluiting `/run/caddy/admin.sock` wordt aangestuurd (`deploy/installeer-app.sh:1504-1664`). Voor eigen Latijnse en cyrillische gebruikersdomeinen is `Caddy On-Demand TLS` vereist met een lokaal `ask`-controlepunt op `127.0.0.1:8080`, dat certificaatuitgifte alleen toestaat voor via `DNS TXT` bevestigde domeinen in de database.
   - De bewaker `scripts/l002-audit.mjs:36, 44, 45` vereist het behoud van de canonieke constanten `id.tarasevych.com` en `admin.tarasevych.com` in de broncode; ondersteuning voor eigen domeinen breidt de kern dus naast deze constanten uit zonder ze te verwijderen.
3. **Sessies, externe aanmelding (`OAuth`), toegangssleutels (`WebAuthn`) en sleutelkluis (`Sleutelkluis`)**:
   - Sessiecookies met `Domain=.tarasevych.com` worden niet meegestuurd naar een eigen domein van de gebruiker; op het eigen domein is een afzonderlijke domeincookie vereist die in `owner_service_sessions_v1` gekoppeld blijft voor gelijktijdige intrekking bij afmelden.
   - Externe aanmelding (`OAuth` bij `Google`, `Microsoft`, `Apple`, `Discord` en aanmelding via `Telegram`) gebruikt een vast terugkeeradres op `https://id.tarasevych.com/`, waardoor voor terugkeer naar het eigen domein een beveiligd tweefasig sessiekaartje met initiatiefnemerscontrole (`PKCE`) nodig is zonder afhankelijkheid van een gedeelde domeincookie.
   - `WebAuthn`-toegangssleutels en hun `PRF`-uitbreiding (die de omhulsleutel `KEK` afleidt voor het ontsleutelen van de gegevenssleutel `DEK` in `Sleutelkluis`, `backend/sleutelkluis-routes.ts:78-92`) zijn hardwarematig gebonden aan `rpId`. Daarom wordt transparante domeinoverschrijdende aanmelding via `id.tarasevych.com` gecombineerd met de mogelijkheid om rechtstreeks op het eigen domein een toegangssleutel te registreren (`rpId` van het eigen domein in `Punycode` + extra omslag `omslag` van dezelfde `DEK` in `Sleutelkluis`).
4. **Cyrillische domeinen (`IDN` / `Punycode`), subdomeinen en taalpaden van pagina's**:
   - In `shared/mail-afzenders.ts:45-67` bestaan reeds de decodeerder `vanPunycode` en de controle op gemengd schrift (`gemengdSchrift`), maar in `shared/app-domein.ts:11` en `backend/mail-afzender-bronnen.ts:143` wijzen reguliere expressies onvertaald cyrillisch en `Punycode`-topleveldomeinen zoals `` `.укр` `` (`xn--j1amh`, wegens `[a-z]{2,63}` zonder cijfers en koppeltekens) nog af. Een zuivere gemeenschappelijke `IDNA 2008`-canonicalisatiemodule zonder `node:*`-invoer is noodzakelijk.
   - De paginaroutering in `public/canonical-service.js` en `server/platform/onbekend-pad.ts` werkt reeds tweelagig (onveranderlijke interne aanduidingen + externe segmenten `TAB_SLUG` met `decodeURIComponent`), zodat een dynamische kaart van subdomeinen en taalpaden van het eigen domein via het gelijknamige bronpad `/__domein-kaart.js` aan de browser kan worden geleverd zonder schending van `APP_CSP` en zonder ingebedde scripts in `index.html`.
5. **E-mail op eigen domein, koppelingen voor `DNS`-aanbieders en gegevensbeveiliging**:
   - Op de hoofd-VM staat geen open mailserver op poort `25`; `shared/mail-aanbieders.ts:10-137` beperkt `IMAP` tot vijf vaste aanbieders, `backend/mail-opstel.ts:3` verstuurt berichten uitsluitend via de `Gmail`-koppeling en `backend/mail-mime.ts:77` plaatst een vast achtervoegsel `@mail.tarasevych.com` in `Message-ID`. De uitbreiding voor eigen domeinen omvat een veilige modus `imap-eigen-domein` + verzending via `SMTP` onder bescherming van `pinnedLookup` (`backend/veilige-fetch.ts:22`), volledige controle en opbouw van `MX`, `SPF`, `DKIM`, `DMARC`, `MTA-STS` (`/.well-known/mta-sts.txt`), `TLS-RPT`, `BIMI`, `SRV` en beheer van e-mailaliassen en doorstuurregels via de programmaverbinding van de aanbieder.
   - Sleutels van `DNS`-aanbieders worden uitsluitend verzegeld in het `dek1.`-formaat (`shared/sleutelkluis.ts` met opname in `SLEUTELKLUIS_REGISTER`, `registreerHerversleutelaar` en `shared/account-wissen.ts`) in tabellen met verplichte rijbeveiliging `ENABLE + FORCE ROW LEVEL SECURITY` op `(user_id, ruimte)` en rechten in `migrations/rechten.sql`, met een strikte standaardblokkade op betaalde handelingen (`0` euro kosten).
6. **Platformbewakers en architectuur «Klimop» (`KLIMOP-001`)**:
   - De wijziging vereist een functievlag volgens `VLAG-001` (`false, false` in de migratie + `shared/vlaggen.ts`), volledige registratie van alle actiecodes en meldingen volgens `MELDINGEN-REGISTER-001` (`shared/beheer-journaal.ts`, `shared/meldingen-catalogus.ts`, `backend/site-activiteit.ts`), beschrijvingen voor verhoogde bevestiging in `shared/stap-op-beschrijving.ts`, hulptekens `<HulpVraag>` volgens de regel van één vraagteken per kop in `shared/hulp-register.ts`, Nederlandse bestandsnamen voor nieuwe bestanden (`kaart-controle.mjs`), registratie in `scripts/zoek-ui-catalogus.mjs` (`PLEKKEN`), beeldmerken van aanbieders uitsluitend uit `src/merk/` (`REESTR-LOGO-001`) en overeenstemming met de 15 controlevragen van «Klimop» (koppeling van het domein aan doel-knooppunten `klm1_...` van de gebruiker en isolatie van verbinders volgens `KlimopExterneVerbinderContract`). Alle 8 architectuurvragen uit de verkenning zijn tijdens de stapsgewijze afstemming door de eigenaar beantwoord en in Hoofdstuk 2 uitgewerkt.

---

## 1. Algemene architectuur en doorlopend wisselwerkingsschema (`mermaid`)

De architectuur berust op het beginsel van **aanvullende kernuitbreiding zonder aantasting van de systeemketen**:
1. Het canonieke netwerkverkeer van `*.tarasevych.com` blijft via de ongewijzigde `cloudflared`-tunnel binnenkomen op de lokale poort `127.0.0.1:8080`, met behoud van alle invarianten in `backend/deployment-identiteit.ts` en de bewaker `scripts/l002-audit.mjs`.
2. Het verzoekverkeer van externe Latijnse en cyrillische (`Punycode` `xn--...`) gebruikersdomeinen loopt via een beveiligde `Caddy 2.11.7`-keten (rechtstreeks op poorten `80`/`443` van de server of via een afzonderlijk toegangsknooppunt van het «Klimop»-netwerk volgens het protocol «Stengels»). `Caddy` geeft een `TLS`-certificaat op aanvraag (`on_demand_tls`) **uitsluitend** uit wanneer het lokale interne punt `http://127.0.0.1:8080/api/_intern/tls-toestaan` bevestigt dat dit domein of subdomein in `PostgreSQL 18.6` is geregistreerd én de eigendomscontrole via `DNS TXT` reeds heeft doorstaan.
3. De ingangspoort `server/start.ts` herkent het eigen domein via een snelle geheugenbuffer van actieve routes (gesynchroniseerd met de database via `PostgreSQL LISTEN/NOTIFY` met onmiddellijke vernieuwing bij wijziging of opschorting van het domein en een bovengrens van 5 seconden), toetst `Origin` dynamisch aan de bevestigde gebruikersdomeinen, levert het openbare beleid `https://mta-sts.<domein>/.well-known/mta-sts.txt` uit en serveert het domeingebonden routekaartscript `/__domein-kaart.js` (volledig verenigbaar met het geldende beleid `APP_CSP: script-src 'self'`).
4. Toegangsbewijzen voor de programmaverbindingen van de 10 `DNS`-aanbieders en e-maildiensten worden uitsluitend verzegeld met de persoonlijke gegevenssleutel `DEK` van de ruimte in het formaat `dek1.<iv>.<ct>.<tag>` (`Sleutelkluis`), zodat zelfs de servereigenaar met toegang tot de database en omgevingsvariabelen deze fysiek niet kan ontsleutelen.

```mermaid
flowchart TB
  subgraph Buitenwereld["Externe programma's, registers en aanbieders"]
    U_SYS["Browser op *.tarasevych.com"]
    U_OWN["Browser op eigen domein<br/>(mijndomein.nl / post.mijndomein.nl)"]
    CF_TUN["Tunnel cloudflared<br/>(ongewijzigde keten *.tarasevych.com)"]
    KLIMOP_GW["Toegangsknooppunt «Klimop»<br/>(optionele ingang via Stengels)"]
    ACME["Certificaatautoriteit Let's Encrypt<br/>(ACME HTTP-01 / TLS-ALPN-01)"]
    DNS10["10 DNS-aanbieders API<br/>(Cloudflare, TransIP, NIC.UA, Adm.tools,<br/>Namecheap, Porkbun, Hetzner, deSEC, OVH, DO)"]
    RDAP_NET["Openbare DNS + IANA RDAP<br/>(rdap.hostmaster.ua / gezaghebbende NS)"]
    MAIL_EXT["E-mailketen van het domein<br/>(IMAPS:993 / SMTPS:465 / STARTTLS:587<br/>of postknooppunt Stalwart in «Klimop»)"]
  end

  subgraph Inkomende_Poort["Inkomende keten op VM (Ubuntu 26.04.1 LTS)"]
    CADDY["Caddy 2.11.7 (:80 / :443, admin.sock 0660)<br/>on_demand_tls met limieten en ask-controle"]
  end

  subgraph Platformserver["Server Mijn Ruimte (127.0.0.1:8080)"]
    START["server/start.ts<br/>• /api/_intern/tls-toestaan (enkel lokale lus 127.0.0.1 zonder cf-connecting-ip)<br/>• https://mta-sts.*/.well-known/mta-sts.txt<br/>• /__domein-kaart.js + dynamische Origin/Host"]
    RESOLVER["Herkenner voor domeinen en paden<br/>(IDNA 2008 Punycode ↔ Unicode,<br/>modi A / B / C, canonical-service.js)"]
    AUTH_BRIDGE["Zelfstandige aanmelding op eigen domein<br/>• Tweefasige PKCE-uitwisseling via id.tarasevych.com<br/>• Directe WebAuthn-toegangssleutel (rpId van domein)"]
    KLUIS["Sleutelkluis (AES-256-GCM dek1.)<br/>Persoonlijke DEK van ruimte prive / technisch<br/>+ extra omslag omslag1. voor domeinsleutel"]
    DNS_PORT["Eenduidige poort voor DNS-aanbieders<br/>(pinnedFetch + NUL_EURO_GRENS,<br/>wijzigingsverschil, herstelmomentopnamen, BIND)"]
    MAIL_CORE["E-mailkern voor eigen domeinen<br/>(imap-eigen-domein, smtpTransport, SMTPUTF8,<br/>MX/SPF/DKIM Ed25519+RSA/DMARC/MTA-STS/TLS-RPT/BIMI)"]
    MCP_GATE["Poort voor AI-agenten MCP v2<br/>• Lezen van diagnose (domeinen_diagnose)<br/>• Conceptwijziging onder toegangssleutel (eigenBevestiging)"]
  end

  subgraph Gegevensopslag["PostgreSQL 18.6 (ENABLE + FORCE ROW LEVEL SECURITY)"]
    PG["Tabellen van migraties 0343–0346<br/>• app.eigen_domeinen (quota, TXT-bevestiging, TLS)<br/>• app.eigen_domein_routes (modi A/B/C, taalpaden)<br/>• app.eigen_domein_dns_koppeling (geheim ~ '^dek1\\.')<br/>• app.eigen_domein_dns_momentopnamen & voorstellen<br/>• app.eigen_domein_mail_profiel & aliassen<br/>• app.eigen_domein_sessie_kaartjes (PKCE)<br/>• app.passkeys (+ rp_id)"]
  end

  U_SYS --> CF_TUN --> START
  U_OWN --> CADDY
  KLIMOP_GW --> CADDY
  CADDY -- "1. Toestemmingscontrole ask (127.0.0.1)" --> START
  CADDY <-- "2. Certificaatuitgifte na DNS TXT" --> ACME
  CADDY -- "3. Doorgifte van verzoek met oorspronkelijke Host" --> START
  START --> RESOLVER
  START --> AUTH_BRIDGE
  AUTH_BRIDGE --> KLUIS
  RESOLVER --> PG
  KLUIS --> DNS_PORT
  KLUIS --> MAIL_CORE
  MCP_GATE -- "Enkel concept in app.ai_bevestiging" --> PG
  DNS_PORT -- "HTTPS via pinnedFetch (0 €)" --> DNS10
  DNS_PORT -- "Controle TXT / RDAP" --> RDAP_NET
  MAIL_CORE -- "TLS-verbindingen via pinnedLookup (zonder poort 25 op VM)" --> MAIL_EXT
  DNS_PORT --> PG
  MAIL_CORE --> PG
```

---

## 2. Technische uitwerking van alle 8 door de eigenaar goedgekeurde besluiten

### 2.1. Besluit 1 — Inkomend verkeer van externe domeinen, verenigbaarheid met `cloudflared`, `Caddy On-Demand TLS` en «Klimop»

1. **Volledige onaantastbaarheid van het systeemkanaal `*.tarasevych.com`**:
   - De instellingen in `/etc/cloudflared/config.yml` (`deploy/cloudflared-config.yml:8-66`) en de constanten `PUBLIC_DOMAIN = 'tarasevych.com'`, `SERVICE_HOSTS`, `DASHBOARD_HOST`, `OWNER_IDENTITY_ORIGIN = 'https://id.tarasevych.com'` en `COOKIE_SCOPE = 'Domain=.tarasevych.com; Path=/'` in `backend/deployment-identiteit.ts:13-44` blijven zonder enige verwijdering behouden en voldoen aan alle invarianten van `scripts/l002-audit.mjs:36, 44, 45`.
2. **Beveiligde keten `Caddy 2.11.7` met certificaatuitgifte op aanvraag (`on_demand_tls`)**:
   - Het beheer van `Caddy` blijft afgeschermd op de lokale aansluiting `/run/caddy/admin.sock` met rechten `0660` van groep `caddy` (`deploy/installeer-app.sh:1504, 1584-1590`).
   - In `deploy/installeer-app.sh` wordt een herhaalbestendige deelopdracht `eigen-domeinen-inrichten` toegevoegd (en het blok `modus publiek` in `apps_inrichten` uitgebreid), die in de globale sectie van `/etc/caddy/Caddyfile` het volgende activeert:
     ```caddyfile
     on_demand_tls {
       ask http://127.0.0.1:8080/api/_intern/tls-toestaan
     }
     ```
     en de afhandelingsroute toevoegt voor bevestigde eigen domeinen op `:80` (doorverwijzing naar `https://` en `ACME HTTP-01`-antwoorden) en `:443` (`tls { on_demand }` → `reverse_proxy 127.0.0.1:8080` met behoud van de kopregel `Host` en doorgifte van het geverifieerde clientadres in een afzonderlijke interne kopregel `X-MijnRuimte-Direct-Ip` uitsluitend vanuit de lokale `Caddy`), terwijl op positie `0` de containerroutes `@id: "mr-app-<name>"` behouden blijven (`deploy/agent/agent.mjs:372-398`).
3. **Dubbele beveiliging van het interne eindpunt `GET /api/_intern/tls-toestaan` in `server/start.ts`**:
   - Wordt afgehandeld in `handle(req, res)` direct na `/__gezondheid` (`server/start.ts:578`) **vóór** de controle op `APP_HOSTS`.
   - Aanvaardt een verzoek **uitsluitend** wanneer tegelijkertijd aan drie voorwaarden is voldaan:
     1) het externe aansluitingsadres behoort tot `LOOPBACK_SOCKET` (`127.0.0.1`, `::1`, `::ffff:127.0.0.1`);
     2) de tunnelkopregels `cf-connecting-ip`, `cf-ray` en `x-forwarded-for` zijn **afwezig** (zodat geen enkele externe bezoeker via de `Cloudflare`-tunnel ooit een `ask`-aanroep kan nabootsen);
     3) de kopregel `Host` is gelijk aan `127.0.0.1:8080` of `localhost:8080`.
   - Zet de parameter `?domain=` om naar kleine `ASCII Punycode`-letters, weert `IP`-adressen, `*.tarasevych.com` en ongeldige labels en past een uitgiftelimiet toe (maximaal 10 nieuwe certificaten per uur per gebruiker en 60 per server).
   - Geeft **uitsluitend** `200 OK` terug wanneer de exacte naam (het hoofddomein, een ingesteld dienstsubdomein of het e-mailbeleidssubdomein `mta-sts.<domein>`) toebehoort aan een rij in `app.eigen_domeinen` met `status = 'actief'` en een bevestigd veld `txt_bevestigd_op IS NOT NULL` (gecontroleerd via `DNS TXT` op `_mijnruimte-bevestiging.<domein>` met het eenmalige cryptografische bewijs `mr-domein-v1=<43 tekens base64url>`). In alle overige gevallen volgt `403 Forbidden`, waarna `Caddy` de verbinding direct afbreekt zonder contact op te nemen met `Let's Encrypt`.
4. **Verenigbaarheid met rechtstreekse poorten `80`/`443`, toegangsknooppunten van «Klimop» en besluit `B-009`**:
   - Wanneer poorten `80`/`443` rechtstreeks op de hoofd-VM bereikbaar zijn, beëindigt `Caddy` de `TLS`-verbinding lokaal. Wanneer een extern toegangsknooppunt van «Klimop» (`knooppuntId: klm1_...`) het internetverkeer opvangt, loopt de netwerkstroom via het wederzijds geverifieerde kanaal «Stengels» (`shared/klimop/stengels.ts`) of draait `Caddy` op het toegangsknooppunt met een ondertekende lijst van toegestane `Punycode`-domeinen.
   - Alle nieuwe en bijgewerkte dienstbestanden `deploy/*.service` (waaronder de nieuwe achtergrondcontrole voor `DNS`/`TLS`-status `deploy/mijn-ruimte-domein-controle.service` + `.timer`) bevatten verplicht `RestrictSUIDSGID=no` in `[Service]` overeenkomstig besluit `B-009` (`AGENTS.md §1`), zodat het `seccomp`-filter in `systemd 259.9` de systeemaanroep `openat2` niet blokkeert.

---

### 2.2. Besluit 2 — Subdomeinen, Latijns en cyrillisch schrift (`IDNA 2008` / `Punycode`) en 3 modi voor taalpaden

1. **Zuivere gemeenschappelijke module voor `IDNA 2008`-canonicalisatie en bescherming tegen homografen (`shared/domein-idna.ts`)**:
   - Geschreven in zuiver `TypeScript` **zonder enige `node:*`-invoer** (slaagt voor de grensbewaker `scripts/klant-servergrens-controle.mjs`).
   - Voert `Unicode NFC`-normalisatie uit, splitst op puntscheidingstekens (inclusief ideografische puntvarianten) en verzorgt tweezijdige omzetting tussen `Unicode U-label` ↔ `ASCII Punycode A-label` (`xn--...` volgens `RFC 3492` en de regels van `RFC 5891` / `UTS #46`), waarmee `Punycode`-topleveldomeinen zoals `` `.укр` `` (`xn--j1amh`) volledig werken en de oude beperking `[a-z]{2,63}` in `shared/app-domein.ts:11` en `backend/mail-afzender-bronnen.ts:143` wordt opgeheven.
   - **Bescherming tegen gemengd schrift (homografen)**: binnen elk afzonderlijk domein- of subdomeinlabel wordt de schrifteenheid gecontroleerd (`gemengdSchrift`, voortbouwend op `shared/mail-afzenders.ts:158`): een zuiver Oekraïens cyrillisch label (`` `пошта` `` in `` `пошта.мійдомен.укр` `` of `` `пошта.company.com` ``) en een zuiver Latijns label (`mail` in `` `mail.мійдомен.укр` ``) zijn volledig geldig, maar het mengen van cyrillische en Latijnse letters binnen **hetzelfde** label (zoals een Latijnse `a` of `o` in het cyrillische woord `` `пoштa` ``) wordt geweigerd met foutcode `DOMEIN_GEMENGD_SCHRIFT` en duidelijke markering van de verdachte tekens.
   - In de database wordt elke naam gelijktijdig bewaard als `domein_ascii` (canonieke sleutel voor `Host`, `DNS`, `ACME`, `rpId`, `Message-ID`) en `domein_unicode` (menselijke weergave in de gebruikersomgeving).
2. **Drie volwaardige routeringsmodi voor eigen domeinen van de gebruiker** (het systeemdomein `*.tarasevych.com` behoudt ongewijzigd de bestaande Nederlandse paden):
   - **Modus A — Subdomeinen en paden via kant-en-klare taalbundels (`uk` / `nl`) of eigen woorden in elk gewenst schrift**:
     - Het hoofddomein (`` `мійдомен.укр` ``) opent de hoofdruimte `hub`, en elke dienst krijgt ofwel een subdomein uit een canonieke taalbundel (`uk`: `` `пошта.мійдомен.укр/вхідні` ``, `` `хмара.мійдомен.укр/файли` ``, `` `ші.мійдомен.укр` ``, `` `налаштування.мійдомен.укр/домени` ``; `nl`: `post.mijndomein.nl/postvak-in`, `wolk.mijndomein.nl/bestanden`, `instellingen.mijndomein.nl/domeinen`), ofwel **vrij gekozen aliassen** voor subdomeinen en tabbladen in elke taal en elk schrift (bijvoorbeeld `` `листи.мійдомен.укр/головні` ``), met een verbod op het overschrijven van de gereserveerde systeemvoorvoegsels `/api`, `/assets`, `/__` en `/.well-known`.
   - **Modus B — Één enkel domein zonder subdomeinen (alle diensten onder padvoorvoegsels op één domein)**:
     - De gebruiker volstaat met één enkel `A`/`AAAA`- (of `CNAME`-)record op `` `мійдомен.укр` ``: het eerste padsegment bepaalt de dienst (`` `мійдомен.укр/пошта/вхідні` ``, `` `мійдомен.укр/хмара/файли` ``, `` `мійдомен.укр/налаштування/домени` ``), terwijl de wortel `/` `hub` opent.
   - **Modus C — Gerichte koppeling van een domein of subdomein aan één specifieke dienst, gedeelde map of etalage**:
     - Het domein of subdomein opent rechtstreeks één gekozen bestemming: een specifieke dienst (bijvoorbeeld `` `пошта-родини.укр` `` → direct `mail`), een openbare gedeelde map van Wolk (`/gedeeld/:code` zonder dienstvoorvoegsel), een etalage of een containertoepassing.
3. **Levering van de routekaart vanaf hetzelfde domein (`GET /__domein-kaart.js`)**:
   - In `index.html:29` wordt vóór `<script src="./canonical-service.js"></script>` de regel `<script src="./__domein-kaart.js"></script>` opgenomen.
   - Op `*.tarasevych.com` levert `/__domein-kaart.js` een leeg commentaar `/* standaard */` met `Cache-Control: public, max-age=3600`, zodat het bestaande gedrag voor 100% behouden blijft.
   - Op een bevestigd eigen domein vormt de server vanuit de geheugenbuffer een compact bevroren object `window.__TSV_DOMEIN_KAART__ = Object.freeze({ modus: 'A'|'B'|'C', basisAscii, basisUnicode, hosts, padNaarDienst, dienstNaarPad, padNaarTab, tabNaarPad, doel })` met `Content-Type: text/javascript; charset=utf-8`, `Cache-Control: no-cache`, `Vary: Host`. Dit gebruikt geen ingebedde scripts in `index.html` (slaagt voor `scripts/beveiliging-bouw.mjs` en `APP_CSP: script-src 'self'`).
   - De interne aanduidingen van diensten (`hub`, `mail`, `cloud`, `identity`...) en tabbladen (`inbox`, `domeinen`...) in `React`-onderdelen blijven ongewijzigd, en de bestaande Nederlandse `TAB_SLUG`-segmenten worden altijd als geldige synoniemen herkend (zodat interne verwijzingen vanuit meldingen en zoekresultaten nooit breken). De servercontrole voor onbekende paden `server/platform/onbekend-pad.ts:43-65` geeft dezelfde kaart door aan `node:vm`, wat in alle modi A, B en C een echte `404`-status garandeert voor niet-bestaande paden.

---

### 2.3. Besluit 3 — Zelfstandige aanmelding op eigen domein (`PKCE`-uitwisseling + directe `WebAuthn` + `Sleutelkluis`-omslag)

Omdat een browser volgens `RFC 6265` een cookie met `Domain=.tarasevych.com` niet meestuurt naar een ander domein, externe aanmeldaanbieders (`Google`, `Microsoft`, `Apple`, `Discord`, `Telegram`) enkel een vooraf geregistreerde terugkeerkoppeling op `https://id.tarasevych.com/` aanvaarden en de hardware-uitbreiding `WebAuthn PRF` haar geheim afleidt op basis van `rpId`, wordt een **gecombineerd zelfstandig tweesporenmodel** ingevoerd:

1. **Spoor 1 (Werkt onmiddellijk na domeinkoppeling) — Tweefasige cryptografische sessie-uitwisseling via `id.tarasevych.com` met `PKCE`-bescherming**:
   - Zodra de gebruiker op het eigen domein (`` `https://мійдомен.укр` ``) op «Aanmelden» klikt, voert de server van het eigen domein (`POST /api/owner/domeinen/aanmelden/start`) drie stappen uit:
     1) genereert een willekeurige `code_verifier` (32 bytes `base64url`) en `state` (16 bytes);
     2) plaatst op **het eigen domein zelf** een kortstondige (10 min) beveiligde initiatiefcookie `__Host-tsv_domein_pkce` (`HttpOnly; Secure; SameSite=Lax; Path=/`) met een door de server ondertekend pakket `{ state, codeVerifier, hostAscii, exp }`;
     3) stuurt de browser door naar `https://id.tarasevych.com/toegang?domein_overdracht=<aanvraagId>&state=<state>&challenge=<SHA256(codeVerifier)>`.
   - Op `id.tarasevych.com` bevestigt de gebruiker de aanmelding via een reeds actieve sessie, een bestaande toegangssleutel of `Google`/`Microsoft`/`Apple`/`Discord`/`Telegram`, waarna de server in `app.eigen_domein_sessie_kaartjes` een eenmalig sessiekaartje met een geldigheidsduur van **60 seconden** opslaat — strikt gekoppeld aan `domein_id`, `host_ascii`, `code_challenge`, `state` en de hash van de `User-Agent`-kopregel — en de browser terugleidt naar `https://<eigen-domein>/api/owner/domeinen/aanmelden/wissel?kaartje=<code_64>&state=<state>`.
   - Het eindpunt `wissel` op het eigen domein verifieert `__Host-tsv_domein_pkce`, verzilvert het kaartje atomair (`UPDATE ... SET gebruikt_op = now() WHERE gebruikt_op IS NULL AND verloopt_op > now() RETURNING *`), controleert `SHA256(codeVerifier) === code_challenge` (volledige bescherming tegen opgedrongen aanmelding op andermans account `Login-CSRF` zonder gedeelde domeincookie!) en reikt de domeinsessiecookie `__Secure-tsv_eigen_sessie` uit (in Modus A met `Domain=.<basisAscii>; Path=/; HttpOnly; Secure; SameSite=Lax`, in Modi B/C zonder `Domain`-attribuut), gekoppeld in `owner_service_sessions_v1` onder dezelfde `grantId`, zodat «Overal afmelden» (`grantsIntrekkenMetSessie` in `backend/sessie-grant-intrekken.ts:65-71`) alle sessies op alle domeinen tegelijk intrekt.
2. **Spoor 2 (Volledige onafhankelijkheid van het auteursdomein) — Registratie met één knop van een directe `WebAuthn`-toegangssleutel voor het eigen domein met omslag in `Sleutelkluis`**:
   - Aan de tabel `app.passkeys` wordt de kolom `rp_id text NOT NULL DEFAULT 'tarasevych.com'` toegevoegd.
   - Wanneer de gebruiker op het eigen domein is aangemeld en diens persoonlijke `Sleutelkluis` in de actieve sessie geopend is (de gegevenssleutel `DEK` van de ruimte is in het geheugen aanwezig of er is een herstelcode ingevoerd), verschijnt op het tabblad «Domeinen» en bij «Aanmeldmethoden» de knop **«Directe toegangssleutel voor dit domein toevoegen»**:
     1) de browser roept rechtstreeks op de herkomst `https://<eigen-domein>` `navigator.credentials.create` aan met `rp.id = "<basisAscii>"` (in `Punycode`-vorm voor een cyrillisch domein) en de ingeschakelde uitbreiding `prf: { eval: { first: salt } }`;
     2) uit de verkregen `PRF`-uitvoer leidt de browser lokaal (`src/platform/sleutelkluis-client.ts`) de omhulsleutel `KEK = HKDF-SHA-256(PRF)` af en verzegelt de actieve gegevenssleutel `DEK` in een standaardomslag `omslag1.<iv>.<ct>.<tag>` met `AAD = omslagAad(userId, ruimte, 'passkey-aanmelden', passkeyId)`;
     3) de server controleert de `WebAuthn`-verklaring tegen `rpId = basisAscii` en `origin = https://<eigen-domein>` (`deploy/goedkeuring/webauthn-kern.mjs:219-292`), slaat de sleutel op in `app.passkeys` met `rp_id = basisAscii` en voegt de omslag toe in `app.sleutelkluis_omslag` (`soort = 'passkey-aanmelden'`, `houder = passkey.id::text`).
   - Vanaf dat ogenblik meldt de gebruiker zich aan en ontsleutelt hij zijn `Sleutelkluis` rechtstreeks op `` `https://мійдомен.укр` `` met 0 doorverwijzingen en zonder enige netwerkafhankelijkheid van `id.tarasevych.com`! (De hoogste systeemgoedkeuring voor serveruitrollen door de eigenaar in `deploy/goedkeuring/webauthn-kern.mjs:305` blijft uitsluitend gebonden aan het canonieke eigenaarskanaal).

---

### 2.4. Besluit 4 — E-mail met eigen domein (`IMAPS`/`SMTP`, `EAI / SMTPUTF8`, e-mailrecords, aliassen en knooppuntprofiel `Stalwart`)

Op de hoofd-VM worden geen open luisterpoorten op poort `25` geopend — het platform verenigt **Spoor 1 (koppeling van e-maildiensten op eigen domein plus beheer van records en adressen)** met het **kant-en-klare profiel van Spoor 2 (koppeling van een afzonderlijk eigen postknooppunt in het «Klimop»-netwerk)**:

1. **Koppeling van postvakken van het eigen (ook cyrillische) domein via `IMAPS` + volwaardige verzending via `SMTP`**:
   - In `shared/mail-aanbieders.ts` worden de koppelwijze `'imap-eigen-domein'` en kant-en-klare profielkaarten voor eigen domeinen toegevoegd (**`Migadu`**, **`Fastmail`**, **`Mailbox.org`**, **`Purelymail`**, **`Zoho Mail`**, **`Proton Mail Bridge / Business`**, **`Ukraine.com.ua / Adm.tools` E-mail**, **eigen knooppunt `Stalwart`** en een universeel handmatig profiel met automatische herkenning van serveradressen en poorten via `SRV`-records volgens `RFC 6186`: `_imaps._tcp.<domein>` en `_submission._tcp.<domein>`).
   - In `app.mail_imap_koppeling` komen kolommen voor de eigen server (`imap_host`, `imap_poort` `993`, `smtp_host`, `smtp_poort` `465|587`, `smtp_tls_modus` `'implicit'|'starttls'`, `smtputf8_steun boolean`, `eigen_domein_id uuid`).
   - **Bescherming tegen interne netwerkbenadering (`SSRF`)**: in `backend/mail-imap.ts`, `backend/mail-imap-lezen.ts` en het nieuwe verzendkanaal `smtpTransport` in `backend/mail-opstel.ts` loopt elke `tls.connect`- / `net.connect`-verbinding **uitsluitend via `pinnedLookup`** (`backend/veilige-fetch.ts:22`), die lokale, besloten en tunnel-`IP`-adressen weigert (`SSRF_ADRES_GEWEIGERD`), met strikt ingeschakelde `TLS`-certificaatcontrole (`rejectUnauthorized: true`) en bescherming tegen `CR`/`LF`-injectie.
   - In `backend/mail-opstel.ts` wordt een volwaardig `smtpTransport` gebouwd (verzenden van brieven, antwoorden en bijlagen via de gekoppelde `SMTPS:465`- of `STARTTLS:587`-verbinding), en in `backend/mail-mime.ts:77` wordt het vaste achtervoegsel `@mail.tarasevych.com` in de `Message-ID`-kopregel vervangen door het canonieke `ASCII Punycode`-domein van het afzenderadres (`<uuid@xn--...>`).
2. **Volledige ondersteuning voor cyrillische e-mail (`EAI / SMTPUTF8`, `RFC 6530–6533` en `RFC 6855`)**:
   - Het domeingedeelte achter `@` (`` `мійдомен.укр` ``) wordt steeds naar `NFC` genormaliseerd en omgezet naar een `A-label` (`xn--...`) voor `DNS` en `TLS SNI`.
   - Het lokale gedeelte vóór `@` (`` `ім'я` `` in `` `ім'я@мійдомен.укр` ``) wordt nooit omgezet naar `Punycode`:
     - bij een Latijns lokaal gedeelte (`` `olena@мійдомен.укр` `` → `olena@xn--...`) is het bericht zonder uitbreidingen verenigbaar met 100% van alle mailservers wereldwijd;
     - bij een cyrillisch lokaal gedeelte (`` `олена@мійдомен.укр` ``) controleert het programma de aankondiging `250-SMTPUTF8` in het `EHLO`-antwoord (`SMTP`), schakelt `ENABLE UTF8=ACCEPT` (`IMAP`, `RFC 6855`) in en verstuurt het omhulsel `MAIL FROM:<...> SMTPUTF8`. Ondersteunt de uitgaande server geen `SMTPUTF8`, dan volgt de eerlijke foutcode `MAIL_SMTP_GEEN_SMTPUTF8` met een knop om direct een verenigbare Latijnse alias aan te maken.
3. **Stappenplan, generator en rechtstreekse controleur voor alle 7 groepen e-mailrecords**:
   - Breidt `backend/mail-afzender-bronnen.ts` en `shared/mail-afzenders.ts` uit voor controle en éénknopspublicatie via de gekoppelde `DNS`-aanbieder:
     1) **`MX`**: prioriteiten, afsluitende punten, afwezigheid van botsing met `CNAME` op de zonewortel en met een nul-`MX` (`RFC 7505`);
     2) **`SPF`**: opbouw `v=spf1 ... ~all|-all`, geen dubbele `v=spf1`-records en telling van de `DNS`-opzoekdiepte `<= 10` (`RFC 7208 §4.6.4`);
     3) **`DKIM` (`RFC 6376` / `RFC 8301` + `RFC 8463`)**: controle van willekeurig veel selectoren `<selector>._domainkey.<domein>` plus ingebouwde generator voor een dubbel sleutelpaar van het eigen postknooppunt — **`Ed25519`** (in veld `p=` exact 44 `Base64`-tekens van de ruwe 32-byte publieke sleutel **zonder** `ASN.1 DER`-omhulsel conform `RFC 8463 §4.2`!) en **`RSA-2048`** (`SubjectPublicKeyInfo DER` met automatische splitsing in gekoppelde delen `<= 250` bytes tussen aanhalingstekens binnen de `DNS TXT`-grens van 255 octetten); privésleutels worden enkel in `dek1.` verzegeld;
     4) **`DMARC`**: `_dmarc.<domein>`, stapsgewijze overgang `p=none` → `quarantine` → `reject`, afstemming `adkim`/`aspf` en rapportageadres `rua`;
     5) **`MTA-STS` (`RFC 8461`)**: publicatie van het `_mta-sts.<domein>` `TXT`-record (`v=STSv1; id=<stempel>;`, waarbij `id` bij elke beleidswijziging automatisch meeverandert) **ÉN automatische uitlevering door de server van «Mijn Ruimte»** van het bestand `https://mta-sts.<domein>/.well-known/mta-sts.txt` met status `200 OK` zonder enige `3xx`-doorverwijzing (`Content-Type: text/plain; charset=utf-8`, velden `version: STSv1`, `mode: testing|enforce|none`, `mx:`-regels zonder afsluitende punt, `max_age`);
     6) **`TLS-RPT` (`RFC 8460`)**: `_smtp._tls.<domein>` `TXT` (`v=TLSRPTv1; rua=mailto:...`);
     7) **`BIMI` + `SRV` (`RFC 6186`)**: `default._bimi.<domein>` en automatische instellingsrecords voor e-mailprogramma's `_imaps._tcp` / `_submission._tcp`.
4. **Aanmaken van e-mailadressen, aliassen en doorstuurregels rechtstreeks vanuit de website + profiel voor `Stalwart`-knooppunt in «Klimop»**:
   - De eenduidige poort `backend/domein-mail-aanbieders/` beheert postvakken, aliassen (`` `ім'я@мійдомен.укр` ``) en doorstuurregels via officiële programmaverbindingen (sleutels in `dek1.`):
     - **`Cloudflare Email Routing`** (`/zones/{zone_id}/email/routing/rules` + controle `verified !== null` op `/accounts/{account_id}/email/routing/addresses`);
     - **`Migadu`** (`Basic`-aanmelding op `https://api.migadu.com/v1/domains/{domain}/mailboxes|aliases|identities|rewrites`);
     - **`Purelymail`** (`POST https://purelymail.com/api/v0/createUser|createRoutingRule|listRoutingRules` met kopregel `Purelymail-Api-Token`);
     - **`Fastmail JMAP`** (`GET /jmap/session` → `Identity/set` en `MaskedEmail/set` voor het gebruikersdomein);
     - **`Ukraine.com.ua / Adm.tools` E-mail** (`POST https://adm.tools/action/mail/box/create/save/|alias/create/|redirect/save/`);
     - **Profiel voor eigen postknooppunt `Stalwart Mail Server` in het «Klimop»-netwerk (Spoor 2)**: herkent tijdens het koppelen automatisch de generatie van de programmaverbinding van het knooppunt — voor hedendaags **`Stalwart v0.16+ / v1.0`** gebruikt het de nieuwe **`JMAP Management API` `POST /jmap/`** (`x:Domain/set`, `x:Account/set` met `emails`-reeks voor hoofdpostvak en cyrillische aliassen, `x:AppPassword/set`, `x:DkimSignature/set` met bijpassende `tenantId`), en voor klassiek **`Stalwart <= v0.15.x`** ondersteunt het `POST|PATCH /api/principal` (met verplichte reeks `enabledPermissions` en bewerkingsreeks in `PATCH`) en `POST /api/dkim`, waarna de gegenereerde publieke `DKIM`-sleutels en `MX/SPF/DMARC/MTA-STS`-records automatisch in de `DNS`-zone van het domein worden weggeschreven!

---

### 2.5. Besluit 5 — Eenduidige poort voor `DNS`-aanbieders, alle 10 adapters van de eerste reeks, handmatige `BIND`-modus, `RDAP`-controle en de regel van 0 euro kosten

1. **Architectuur van de eenduidige naamzonepoort (`backend/dns-aanbieders/poort.ts`) en strikte grens van 0 euro kosten (`NUL_EURO_GRENS`)**:
   - Aangezien onder de 10 aanbieders 4 uiteenlopende protocolmodellen bestaan (losse records op `id`, `RRSet`-bundels op `(name, type)`, tweefasige opslag met `/refresh` en volledige vervanging van de gehele zone via `setHosts`), werkt de poort met een **declaratief wijzigingsplan (`DnsWijzigingPlan`)**:
     1) uitlezen van de actuele zonetoestand (`leesZone`);
     2) bewaren van een automatische onveranderlijke herstelmomentopname (`app.eigen_domein_dns_momentopnamen`) **vóór** elke schrijfbewerking;
     3) opbouwen van het exacte wijzigingsverschil («was → wordt») ter inzage door de gebruiker;
     4) uitvoeren van de wijzigingen (`pasWijzigingenToe`) via `pinnedFetch` (`backend/veilige-fetch.ts:59`);
     5) rechtstreekse controle van de gezaghebbende naamservers via `node:dns/promises`.
   - **Technische waarborg van 0 euro kosten (`NUL_EURO_GRENS`)**: in elke adapter staat een onveranderlijke witte keurlijst van toegestane padpatronen en `HTTP`-werkwoorden (`TOEGESTANE_PADEN`). Alle paden voor aankoop, verlenging of verhuizing van domeinen, betaalde certificaten, huurservers of saldoverhoging ontbreken fysiek in de code en worden bovendien vóór elke netwerkaanroep tegengehouden met foutcode `BETAALDE_ACTIE_GEBLOKKEERD`. Elke verbinder doorloopt `valideerExterneVerbinder(...)` (`shared/klimop/diensten.ts:550`).

2. **Exacte specificaties van alle 10 `DNS`-adapters van de eerste reeks**:

| Nr. | Aanbieder (sleutel) | Basisadres en aanmelding (inhoud `dek1.`) | Routes voor lezen / schrijven van de zone | Verwerkte protocoleigenschappen en keurlijst 0 € |
|---|---|---|---|---|
| **1** | **`Cloudflare`** (`cloudflare`) | `https://api.cloudflare.com/client/v4`<br/>`Authorization: Bearer <apiToken>`<br/>`dek1.`: `{apiToken, zoneId, accountId?}` | `GET /zones?name={ascii}`, `GET /zones/{z}/dns_records`, `POST /zones/{z}/dns_records/batch` (`deletes`, `patches`, `posts`) | Object `data` in plaats van `content` voor `SRV`/`CAA`; afgedwongen `proxied: false` op e-mailrecords en `TXT`/`CNAME`-bewijzen; controle via `GET /zones` (geschikt voor accountgebonden bewijzen). Geblokkeerd: `/registrar/*`, `/subscription`. |
| **2** | **`TransIP`** (`transip`) | `https://api.transip.nl/v6`<br/>Ondertekening `RSA-SHA512` in kopregel `Signature` op `POST /auth` → kortstondige `Bearer <JWT>`<br/>`dek1.`: `{login, privateKeyPem, globalKey}` | `GET /domains/{d}`, `GET\|POST\|PATCH\|DELETE /domains/{d}/dns` | Levensduur heet `expire`; prioriteit van `MX`/`SRV`/`CAA` zit in `content` met afsluitende punt; bij meerdere records met gelijke `(name, type)` wordt in plaats van `PATCH` een exacte `DELETE` (met 4 velden in het `JSON`-lichaam) + `POST` uitgevoerd. Geblokkeerd: `POST /domains`, `/vps`, `/invoices`. |
| **3** | **`NIC.UA`** (`nicua`) | Rechtstreekse controle van gezaghebbende servers `ns10..12.uadns.com` + tweevoudige adapter (invulkaarten voor het besteloverzicht «Naamservers (`NS`)» / partnerbewijs `Bearer` op `https://api.nic.ua` in `dek1.`: `{apiToken?}`) | Gezaghebbende ontleding van zonerecords + partnerlezing/bijwerking van `NS`-bestelling | Het consumentenportaal van `nic.ua` heeft geen openbare `REST API` (externe pakketten op internet horen bij een onverwant systeem): het stappenplan herkent een niet-geactiveerde `NS`-bestelling (`REFUSED`), toont exacte formuliervelden met afsluitende punten en biedt éénstapsdelegatie naar gratis `deSEC`/`Cloudflare` of directe partnerkoppeling. 0 € kosten. |
| **4** | **`Ukraine.com.ua / Adm.tools`** (`admtools`) | `https://adm.tools/action/`<br/>`Authorization: Bearer <authToken>`, `form-urlencoded`<br/>`dek1.`: `{authToken, domainId?}` | `POST dns/list/`, `dns/records_list/`, `dns/record_add/`, apart `dns/srv_add/`, `dns/record_edit/`, `dns/record_delete/` (`subdomain_id`) | Controle op `"result": true` in het `200 OK`-lichaam; bewaking van `X-RateLimit-Remaining` (grens 60/min om waarschuwingsmeldingen bij de eigenaar te voorkomen); weergave van het externe `IP`-adres van de server voor de keurlijst; herlezen van de zone na toevoeging van `TXT` onder `*.domein`. Geblokkeerd: `domain/register`, `dns/order/bill`, `billing/*`. |
| **5** | **`Namecheap`** (`namecheap`) | `https://api.namecheap.com/xml.response`<br/>Parameters `ApiUser`, `ApiKey`, `UserName`, `ClientIp` (uitsluitend `IPv4`!)<br/>`dek1.`: `{apiUser, apiKey, userName, clientIp}` | `POST` `XML`: `domains.dns.getList`, `domains.dns.getHosts`, `domains.dns.setHosts` (`SLD` + `TLD`, incl. `com.ua`) | **Bescherming tegen zonewissing**: `setHosts` overschrijft alle records `1..n` tegelijk — de adapter leest verplicht eerst `getHosts`, behoudt `EmailType` en een momentopname in de database en stopt bij elke `XML`-fout; verplichte `IPv4` (`family: 4`); eerlijke handmatige kaart voor `SRV`. Geblokkeerd: `domains.create`, `renew`, `ssl.*`. |
| **6** | **`Porkbun`** (`porkbun`) | `https://api.porkbun.com/api/json/v3`<br/>`JSON` `POST` met `{apikey, secretapikey}`<br/>`dek1.`: `{apiKey, secretApiKey}` | `POST /ping`, `/dns/retrieve/{d}`, `/dns/create/{d}`, `/dns/edit/{d}/{id}`, `/dns/delete/{d}/{id}` | In `retrieve` bevat `name` de volledige naam, maar in `create`/`edit` enkel het subdomein (`""` voor de wortel); minimale `ttl >= 600`; herkenning van `API_ACCESS_DISABLED` met aanwijzing om de schakelaar per domein aan te zetten; ondersteuning voor `dryRun`. Geblokkeerd: `/domain/create/*`, `/ssl/*`. |
| **7** | **`Hetzner DNS`** (`hetzner`) | Nieuwe hoofdketen `https://api.hetzner.cloud/v1` (`Bearer <token>`) + verenigbare `https://dns.hetzner.com/api/v1` (`Auth-API-Token`)<br/>`dek1.`: `{apiToken, apiVariant: 'cloud'\|'legacy'}` | `Cloud`: `GET /zones/{z}/rrsets`, `POST /rrsets`, `POST .../actions/set_records\|change_ttl`, `DELETE /rrsets/{name}/{type}` | Houdt rekening met de `Hetzner`-zoneovergang van 2025–2026 naar `Hetzner Console`; in `Cloud API` wordt op een bestaande bundel `actions/set_records` aangeroepen in plaats van `POST` (`409`), en lange `TXT`-records (`DKIM RSA-2048`) worden gesplitst in delen tussen aanhalingstekens `<= 255` tekens. Strikt geblokkeerd: `/servers`, `/volumes`, `/load_balancers`. |
| **8** | **`deSEC`** (`desec`) | `https://desec.io/api/v1`<br/>`Authorization: Token <secret>`<br/>`dek1.`: `{apiToken}` | `GET /domains/{d}/`, `GET /domains/{d}/rrsets/`, gebundelde `PATCH /domains/{d}/rrsets/` (`records: []` voor verwijdering) | In het `URL`-pad heet de wortel `@` (`/rrsets/@/A/`), maar in `JSON` verplicht `"subname": ""`; ondergrens `ttl >= domain.minimum_ttl` (`3600`); afsluitende punt bij `CNAME`/`MX`/`SRV` en interne aanhalingstekens in `TXT`; verwerking van `429 Retry-After`. Volledig niet-commerciële kosteloze naamzoneopslag (0 €). |
| **9** | **`OVH`** (`ovh`) | `https://{eu\|ca}.api.ovh.com/1.0` of `api.us.ovhcloud.com/1.0`<br/>Ondertekening `X-Ovh-Signature: $1$SHA1(...)` met tijdmeting `/auth/time`<br/>`dek1.`: `{endpoint, appKey, appSecret, consumerKey}` | `GET /domain/zone/{z}/record`, `GET /domain/zone/{z}/export`, `POST\|PUT\|DELETE .../record/{id}` + afsluitende `POST /domain/zone/{z}/refresh` | Klokverschuiving afgestemd via `/auth/time`; begrensde gelijktijdigheid voor record-aanduidingen of snelle `BIND`-ontleding via `/export`; verplichte enkelvoudige `/refresh` na een wijzigingsreeks. Geblokkeerd: `/order/*`, `/domain/cart/*`, `/me/bill/*`. |
| **10** | **`DigitalOcean`** (`digitalocean`) | `https://api.digitalocean.com/v2`<br/>`Authorization: Bearer <dop_v1_...>`<br/>`dek1.`: `{apiToken}` | `GET /domains/{d}`, `GET\|POST\|PUT\|PATCH\|DELETE /domains/{d}/records*` | Normalisatie van de afsluitende punt `.` in veld `data` bij schrijven van `CNAME`/`MX`/`SRV` (`422` zonder punt, terwijl `GET` zonder punt teruggeeft); afzonderlijke getalvelden `flags`/`tag`/`port`/`weight`; `ttl >= 30`. Geblokkeerd: `/droplets`, `/databases`, `/kubernetes`, `/apps`. |

3. **Universele handmatige modus, in- en uitvoer van `BIND`-zones en kosteloze beschikbaarheidscontrole (`RDAP` + `DNS`)**:
   - Voor elke domeinbeheerder wereldwijd zonder gekoppelde programmaverbinding werkt een overzichtelijke handmatige modus met éénklikskopieerkaarten per veld, een ontleder en opbouwer voor standaard `BIND`-zonebestanden (`RFC 1035`, met voorafgaand wijzigingsverschil) en een reeks zonemomentopnamen met herstelknop.
   - Kosteloze beschikbaarheidscontrole van domeinen (`backend/domein-rdap.ts`, 0 euro kosten, zonder commerciële tussenpartijen):
     1) controleert gezaghebbende `NS`/`SOA`-records in `DNS` (indien aanwezig — status `bezet`);
     2) volgt bij `NXDOMAIN` of ontbrekende `NS` rechtstreeks de officiële registerserver uit de `IANA`-tabel `https://data.iana.org/rdap/dns.json` (24 uur in geheugen bewaard), waaronder **`https://rdap.hostmaster.ua/domain/{ascii}`** voor `.ua`, `.com.ua`, `.kyiv.ua`, `.org.ua` (met herkenning van `reserved for registrant` in het `404`-antwoord voor gespiegelde geografische paren `.kyiv.ua`/`.kiev.ua` als status `gereserveerd`, en statuscode `501` voor regionale deelzones zoals `.dp.ua`);
     3) combineert voor de cyrillische zone **`` `.укр` `` (`xn--j1amh`)**, die geen `RDAP`-ingang in het `IANA`-register heeft, de controle van de gezaghebbende naamservers met een facultatieve rechtstreekse kosteloze opvraging bij het canonieke register `whois.dotukr.com` (uitsluitend de `Punycode`-domeinnaam zonder enige persoonsgegevens).

---

### 2.6. Besluit 6 — Tweetalige gebruikersomgeving (`uk` / `nl`), studiokader «Maquette» en overzichtspaneel van de eigenaar

1. **Afzonderlijk tabblad «Domeinen» / «Домени» in het Accountcentrum (`id.tarasevych.com/domeinen`)**:
   - Interne tabbladaanduiding: `'domeinen'`, canoniek pad: `/domeinen`, botsingsvrij pictogram: **`Globe`** uit `lucide-react` (geverifieerd op afwezigheid van duplicaten in `MENU_CATALOG`, `LOCAL_ICONS.identity` en `LOCAL_ICONS.admin` ten behoeve van `tests/eenheid/menu-v2.test.ts`).
   - Opgebouwd op het studiokader **`MaquetteHeld` + `MaquetteAnkerRail` + `TabsRij`** (`src/maquette-kern/`) met de in de kop ingebouwde schakelaar **`ModusSchakelaar` («Eenvoudig / Uitgebreid»)** (`src/weergave/Weergave.tsx`) en 4 deeltabbladen:
     - **«Mijn domeinen» (`mijn-domeinen`)**: in *Eenvoudig* — kaarten van Latijnse en cyrillische domeinen (`` `мійпростір.укр` ``), statuslichten (Website, `TLS`-certificaat, E-mail, `DNS`-aanbieder), kosteloze beschikbaarheidscontrole en stapsgewijs koppelplan naar het model van `WizardV2`; in *Uitgebreid* — technische `Punycode`-labels (`xn--...`), `TXT`-verificatiecode, toewijzing van doel-knooppunten in «Klimop» (`klm1_...`), `CAA`-records en directe `WebAuthn`-toegangssleutel van dit domein.
     - **«Pagina's en subdomeinen» (`subdomeinen`)**: in *Eenvoudig* — keuze tussen modus A / B / C, éénknopstaalbundels (`Oekraïens cyrillisch`, `Nederlands`) of eigen benamingen per onderdeel (`` `пошта.мійдомен.укр/вхідні` ``); in *Uitgebreid* — volledige routematrix, doorverwijzingen `@` ↔ `www`, koppeling aan gedeelde map `/gedeeld/:code` en homografentoets.
     - **«E-mail op eigen domein» (`domein-post`)**: in *Eenvoudig* — koppeling van `IMAPS`/`SMTP`-postvak, aanmaken van adressen en aliassen (`` `ім'я@мійдомен.укр` ``), éénknopsconfiguratie van e-mailrecords via de `DNS`-aanbieder; in *Uitgebreid* — rechtstreekse inspecteur voor `MX`, `SPF` (teller `<= 10` opzoekingen), dubbele `DKIM` (`Ed25519` + `RSA-2048`), `DMARC`, beheer van `MTA-STS`-modus (`testing`/`enforce`), `TLS-RPT`, `BIMI` en koppeling van een eigen `Stalwart`-postknooppunt.
     - **«Aanbieders en DNS-zone» (`aanbieders-en-dns`)**: in *Eenvoudig* — koppeling van elk van de 10 aanbieders via het afgeschermde invoerveld `GeheimInvoer` (`{...verborgenVoorAi}`) of kopieerkaarten; in *Uitgebreid* — professionele tabelbewerker voor de volledige `DNS`-zone met wijzigingsverschil vóór opslaan, reeks herstelmomentopnamen en in-/uitvoer van een `BIND`-zonebestand.
2. **Snelkoppeling op het werkblad `hub` en snelle overgangen vanuit «Post» en «Verbindingen»**:
   - Op het werkblad `hub`: automatische paginasnelkoppeling `pg:identity/domeinen` en veilige snelle actie `cmd:domein-beheren` («Eigen domeinen» / «Власні домени» in `OPDRACHTEN` van `shared/werkblad-register.ts` en `SnelleActies` in `src/werkblad/widgets/Start.tsx`).
   - In «Post» (`src/MailAccountsHub.tsx`): kaart «E-mail met eigen domein» met overgang naar `id.*/domeinen` en directe opening van het profiel `imap-eigen-domein`.
   - In «Verbindingen» (`src/verbindingen/VerbindingenCentrum.tsx`): kaart voor snelle overgang naar het beheer van eigen domeinen en `DNS`-aanbieders.
3. **Overzichtspaneel van alle domeinen en certificaten op `admin.tarasevych.com/domeinen` voor de servereigenaar**:
   - Nieuw onderdeel van het technische profiel `src/beheer/domeinen/BeheerDomeinenWeergave.tsx` (`// @tech-asset`), in `src/BeheerConsoleWeergave.tsx` **uitsluitend ingeladen via `lazyTech(() => import(...))`** (scheiding van besloten technische bundels volgens `scripts/tech-bundels-controle.mjs`).
   - Toont de gezondheid van `Caddy On-Demand TLS`, het aantal gekoppelde domeinen per ruimte, vervaldatums van certificaten, tellers van `ask`-aanroepen en de mogelijkheid om een noodroute of misbruikroute op te schorten en quota bij te stellen — **zonder enige toegang tot de versleutelde `dek1.`-omslagen met `DNS`-sleutels van gebruikers**.
4. **Schermgeschiktheid, kleurpaletten en zoekfunctie**:
   - Alle stijlen gebruiken uitsluitend semantische variabelen uit `src/ontwerp/tokens.css` (`WCAG AA`-contrastcontrole over 26+ lichte en donkere paletten via `scripts/kleur-contrast-controle.mjs`), een aanraakhoogte `>= 44px` op smalle schermen `<= 700px` zonder horizontale verschuiving (`TabsRij`, `.tabel-rol`), exact één `<HulpVraag>` per sectiekop (`scripts/hulp-vraagtekens-controle.mjs`) en volledige opname in `PLEKKEN` (`scripts/zoek-ui-catalogus.mjs`) en `INTENTIES` (`backend/zoek/catalogus-ui.ts`).

---

### 2.7. Besluit 7 — Beveiliging, scheiding van ruimtes `prive`/`technisch`, quota, `Sleutelkluis` en beleid voor AI-agenten (`MCP`)

1. **Afgedwongen scheiding van ruimtes en gebruikers (`FORCE ROW LEVEL SECURITY`)**:
   - Alle gebruikerstabellen van het deelsysteem bevatten `user_id text NOT NULL` en `ruimte text NOT NULL CHECK (ruimte IN ('prive', 'technisch'))`, hebben `ENABLE ROW LEVEL SECURITY` én `FORCE ROW LEVEL SECURITY` ingeschakeld en worden op de server uitsluitend bevraagd via `alsGebruiker(userId, ...)` met `set_config('app.ruimte', ruimte, true)`, waarbij `ruimte` rechtstreeks wordt vastgesteld via `gegevensRuimteVeilig` (nooit uit de inhoud van het clientverzoek!).
2. **Aantalsgrenzen (quota)**:
   - Standaard gelden beschermende quota (instelbaar door de servereigenaar in de systeembeleidstabel): maximaal **10 eigen domeinen** per gebruikersruimte, maximaal **25 subdomeinroutes** per domein, maximaal **20 bewaarde zonemomentopnamen** per domein en frequentiegrenzen voor rechtstreekse `DNS`-/`RDAP`-controles.
3. **Eind-tot-eind-versleuteling van aanbiederssleutels uitsluitend met de persoonlijke `Sleutelkluis`-sleutel (`dek1.`)**:
   - In tegenstelling tot de algemene helper `verzegel(...)`, die bij een uitgeschakelde kluis terugvalt op de serversleutel `v1.`, roept `backend/domein-dns-koppelingen.ts` **uitsluitend `sleutelOpen(lade)` + `verzegelMetDek(dek, plaintext, aad)`** aan, terwijl in de `SQL`-tabel de harde voorwaarde `CHECK (geheim_envelop ~ '^dek1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$')` geldt.
   - Is `Sleutelkluis` bij de gebruiker nog uitgeschakeld of in de actieve sessie vergrendeld, dan antwoordt de server met `409 SLEUTELKLUIS_UIT` / `423 SLEUTELKLUIS_GESLOTEN` en een knop om de sleutelkluis in te schakelen of te ontgrendelen. De servereigenaar heeft technisch nooit de mogelijkheid om `DNS`- of e-mailsleutels van een gebruiker te ontsleutelen.
4. **Veilige `MCP` v2-hulpmiddelen voor alle 14 AI-agentkoppelingen**:
   - **`domeinen_diagnose` (`write: false`, bereik `site.read`, ruimtes `prive` en `technisch`)**: levert uitsluitend geschoonde diagnosegegevens van de domeinen in de actieve ruimte (`TXT`-bevestigingsstatus, `TLS`-certificaatstatus, toetsing van `MX/SPF/DKIM/DMARC/MTA-STS` en eventuele routeverschillen) zonder enig geheim of ruwe sleutel.
   - **`domein_dns_voorstel` (`write: true`, `eigenBevestiging: true`, bereik `domeinen.write` met `standaardAan: false`)**: registreert het bevestigingssoort `'domein.dns-voorstel'` via `registreerBevestigSoort` (`backend/ai-bevestiging.ts`, `risico: 'hoog'`, waarbij `stapOpNodig('hoog') === true`). De AI-agent zet enkel een gecontroleerd concept van `DNS`- of subdomeinwijzigingen klaar met een overzichtelijke vergelijkingstabel «was → wordt»; de daadwerkelijke uitvoering vindt **uitsluitend plaats na persoonlijke bevestiging door de mens met een verse toegangssleutel op de website**!

---

### 2.8. Besluit 8 — Volgorde voor werktak, tussentijdse bewaring op `GitHub`, auteurschapsregistratie en uitgave na goedkeuring van het plan door de eigenaar

In opdracht van de eigenaar wordt in deze tussenstap dit tweetalige plan samen met het ontwikkelgeheugen op `GitHub` vastgelegd (zonder wijziging van broncode of migraties), waarna na persoonlijke goedkeuring van het plan door de eigenaar de uitvoering volgt volgens de strikte canonieke volgorde van `AGENTS.md §2–§5`:
1. Startcontrole van de sessie uitvoeren:
   `node scripts/orch.mjs begin --agent antigravity --taak DOMEIN-001 --onderwerp eigen-domeinen --tekst "Власні латинські й кириличні домени користувачів, мовні піддомени й шляхи, самодостатній вхід, пошта та 10 постачальників DNS"`.
2. De versheid van de actieve basis op `https://hub.tarasevych.com/api/version` verifiëren (`20261129-191312` @ `be1a04125032bce5480c0d4d789a5a5bb2df574f`) en de werktak rechtstreeks vanaf deze vastlegging afsplitsen volgens `beleid.json → takPatroon`:
   `git checkout -b feature/domein-001-20261130-053646 be1a04125032bce5480c0d4d789a5a5bb2df574f`.
3. De taak registreren en de regels controleren:
   `node scripts/orch.mjs taak-start --id DOMEIN-001 --agent antigravity --basis be1a04125032bce5480c0d4d789a5a5bb2df574f --tak feature/domein-001-20261130-053646`
   en `node scripts/orch.mjs controleer && node scripts/orch.mjs versheid --taak DOMEIN-001 --fase start`.
4. Het functiedossier `orchestratie/onderwerpen/eigen-domeinen.json` bijhouden (en tijdens de code-uitvoering het raakvlak in `orchestratie/onderwerpen/vertaling-en-integraties.json` aanvullen), alle bijdragen vastleggen via `node scripts/orch.mjs bijdrage --taak DOMEIN-001 ...` met de concrete modelnaam (`BIJDRAGE-001`) en elke tussenstand bewaren in de werktak en het conceptsamenvoegingsverzoek op `GitHub`.
5. Na goedkeuring van het plan door de eigenaar en het doorlopen van alle uitvoeringsmijlpalen, eenheids- en ketentests en `npm run build` — het ontwikkeldossier `orchestratie/ontwikkelarchieven/DOMEIN-001.json` (`TRACE-001`) bijwerken, `orch.mjs versheid --taak DOMEIN-001 --fase overdracht` draaien, het pakket `node scripts/orch.mjs pakket --taak DOMEIN-001` samenstellen met `functievlaggen: ["eigen-domeinen-v1"]` in `UITROL-MANIFEST.json`, het `.tar.gz`-archief publiceren in een `GitHub`-uitgave met `SHA-256`-verificatie en overdragen ter persoonlijke bevestiging met de toegangssleutel van de eigenaar (met herinnering om vooraf de versheid van de reservekopie op `R:\mijn-ruimte-reservekopie\` te controleren).

---

## 3. Volledig databaseschema voor `PostgreSQL 18.6` en rijbeveiligingsbeleid (`RLS`)

De laatste bestaande migratie in de opslagplaats heeft nummer `0342_tg_rechtstreeks_bevestigen.sql`, zodat het schema van `DOMEIN-001` wordt ingevoerd via vier herhaalbestendige aanvullende migraties `0343`–`0346` en een gelijktijdige uitbreiding van `migrations/rechten.sql`. Voor automatische meeneming bij volledige accountwissing (`shared/account-wissen.ts` en `tests/eenheid/account-wissen-20261026.test.ts`) gebruiken alle gebruikerstabellen de eigenaarskolom **`user_id text NOT NULL`** en vermijden zij bewust dubbelzinnige kolomnamen `doel_id` / `account_id` (in plaats daarvan gelden eenduidige namen `domein_id`, `koppeling_id`, `doel_pad_code`).

### 3.1. Overzicht van nieuwe migraties

1. **`migrations/0343_eigen_domeinen_vlag.sql`** (`VLAG-001`):
   - Registreert de functievlag `eigen-domeinen-v1` in `app.feature_flags` in uitgeschakelde stand:
     ```sql
     INSERT INTO app.feature_flags (sleutel, omschrijving, aan, standaard)
     VALUES (
       'eigen-domeinen-v1',
       'Власні латинські та кириличні домени, мовні шляхи, пошта на своєму домені й постачальники DNS. | Eigen Latijnse en cyrillische domeinen, taalpaden, e-mail op eigen domein en DNS-aanbieders.',
       false, false
     )
     ON CONFLICT (sleutel) DO NOTHING;
     ```

2. **`migrations/0344_eigen_domeinen_kern_en_routes.sql`** (domeinen, routes A/B/C, domeinoverschrijdende `PKCE`-kaartjes en `rp_id` van toegangssleutels):
   - **`app.eigen_domeinen`** — hoofdtabel van gekoppelde gebruikersdomeinen:
     - `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
     - `user_id text NOT NULL`
     - `ruimte text NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch'))`
     - `domein_ascii text NOT NULL UNIQUE CHECK (domein_ascii ~ '^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{2,59})$' AND domein_ascii !~ '(^|\.)tarasevych\.com$')`
     - `domein_unicode text NOT NULL CHECK (length(domein_unicode) BETWEEN 4 AND 253)`
     - `routering_modus text NOT NULL DEFAULT 'A' CHECK (routering_modus IN ('A', 'B', 'C'))`
     - `taal_bundel text NOT NULL DEFAULT 'uk' CHECK (taal_bundel IN ('uk', 'nl', 'eigen'))`
     - `verificatie_token text NOT NULL CHECK (verificatie_token ~ '^mr-domein-v1=[A-Za-z0-9_-]{43}$')`
     - `txt_bevestigd_op timestamptz`
     - `status text NOT NULL DEFAULT 'wacht_op_txt' CHECK (status IN ('wacht_op_txt', 'actief', 'opgeschort_gebruiker', 'opgeschort_beheer', 'fout'))`
     - `tls_status text NOT NULL DEFAULT 'wacht' CHECK (tls_status IN ('wacht', 'gereed_voor_uitgifte', 'actief', 'fout'))`
     - `tls_verloopt_op timestamptz`, `tls_laatste_fout text NOT NULL DEFAULT '' CHECK (length(tls_laatste_fout) <= 300)`
     - `doel_knooppunten jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(doel_knooppunten) = 'array' AND pg_column_size(doel_knooppunten) <= 4096)` *(koppeling aan «Klimop»-knooppunten `klm1_...` of de hoofdketen)*
     - `dns_koppeling_id uuid` *(facultatieve verwijzing naar de gekoppelde `DNS`-aanbieder van dezelfde gebruiker en ruimte)*
     - `aangemaakt_op timestamptz NOT NULL DEFAULT now()`, `bijgewerkt_op timestamptz NOT NULL DEFAULT now()`
     - Indexen: `(user_id, ruimte, aangemaakt_op DESC)`, `(status) WHERE status = 'actief'`.
   - **`app.eigen_domein_routes`** — tabel voor subdomeinen, taalvoorvoegsels en doelverwijzingen (modi A, B, C):
     - `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
     - `domein_id uuid NOT NULL REFERENCES app.eigen_domeinen(id) ON DELETE CASCADE`
     - `user_id text NOT NULL`
     - `ruimte text NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch'))`
     - `subdomein_ascii text NOT NULL DEFAULT '' CHECK (length(subdomein_ascii) <= 120)` *(`''` = wortel van het domein, of label `xn--80a1acn3a` / `post`)*
     - `subdomein_unicode text NOT NULL DEFAULT '' CHECK (length(subdomein_unicode) <= 120)`
     - `pad_voorvoegsel text NOT NULL DEFAULT '' CHECK (length(pad_voorvoegsel) <= 80 AND pad_voorvoegsel !~ '^/(api|assets|__|\.well-known)(/|$)')`
     - `doel_dienst text NOT NULL CHECK (doel_dienst IN ('hub', 'identity', 'ai', 'mail', 'cloud', 'github', 'crm', 'huis', 'api', 'admin', 'mcp', 'gedeeld_map', 'vitrine'))`
     - `vaste_tab text NOT NULL DEFAULT '' CHECK (length(vaste_tab) <= 60)`
     - `doel_pad_code text NOT NULL DEFAULT '' CHECK (length(doel_pad_code) <= 120)` *(bijvoorbeeld de code van een gedeelde map `/gedeeld/:code` in Modus C)*
     - `tab_aliassen jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(tab_aliassen) = 'object' AND pg_column_size(tab_aliassen) <= 8192)` *(woordenboek van eigen tabbladnamen per taal)*
     - `actief boolean NOT NULL DEFAULT true`
     - `UNIQUE (domein_id, subdomein_ascii, pad_voorvoegsel)`
   - **`app.eigen_domein_sessie_kaartjes`** — eenmalige 60-secondenkaartjes voor sessie-uitwisseling via `id.tarasevych.com` met `PKCE`:
     - `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
     - `user_id text NOT NULL`
     - `ruimte text NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch'))`
     - `domein_id uuid NOT NULL REFERENCES app.eigen_domeinen(id) ON DELETE CASCADE`
     - `host_ascii text NOT NULL CHECK (length(host_ascii) BETWEEN 4 AND 253)`
     - `kaartje_hash text NOT NULL UNIQUE CHECK (kaartje_hash ~ '^[0-9a-f]{64}$')`
     - `pkce_challenge text NOT NULL CHECK (pkce_challenge ~ '^[A-Za-z0-9_-]{43}$')`
     - `state_waarde text NOT NULL CHECK (state_waarde ~ '^[A-Za-z0-9_-]{22,64}$')`
     - `grant_ref text NOT NULL CHECK (length(grant_ref) BETWEEN 8 AND 120)`
     - `auth_methode text NOT NULL CHECK (length(auth_methode) BETWEEN 2 AND 40)`
     - `ua_hash text NOT NULL CHECK (ua_hash ~ '^[0-9a-f]{64}$')`
     - `aangemaakt_op timestamptz NOT NULL DEFAULT now()`, `verloopt_op timestamptz NOT NULL`, `gebruikt_op timestamptz`
   - **Uitbreiding van `app.passkeys`** (Besluit 3 — directe toegangssleutel op het eigen domein):
     - `ALTER TABLE app.passkeys ADD COLUMN IF NOT EXISTS rp_id text NOT NULL DEFAULT 'tarasevych.com' CHECK (length(rp_id) BETWEEN 4 AND 253 AND rp_id = lower(rp_id));`
     - Index `passkeys_user_rpid_idx ON app.passkeys (user_id, rp_id)`. De tabel `app.sleutelkluis_omslag` behoeft geen schemawijziging, omdat de `omslag1.`-omslag reeds gekoppeld is via `houder = app.passkeys.id::text`.
   - **`app.eigen_domein_beleid`** (systeemtabel voor globale quota van de servereigenaar, uitsluitend toegankelijk voor `mijnruimte_system`):
     - `sleutel text PRIMARY KEY DEFAULT 'standaard' CHECK (sleutel = 'standaard')`, `max_domeinen_per_ruimte integer NOT NULL DEFAULT 10 CHECK (max_domeinen_per_ruimte BETWEEN 1 AND 200)`, `max_routes_per_domein integer NOT NULL DEFAULT 25 CHECK (max_routes_per_domein BETWEEN 1 AND 200)`, `max_momentopnamen_per_domein integer NOT NULL DEFAULT 20`, `on_demand_tls_aan boolean NOT NULL DEFAULT true`, `bijgewerkt_op timestamptz NOT NULL DEFAULT now()`.

3. **`migrations/0345_eigen_domein_dns_aanbieders.sql`** (koppelingen voor 10 `DNS`-aanbieders, herstelmomentopnamen en concepten):
   - **`app.eigen_domein_dns_koppeling`** — versleutelde sleutels van `DNS`-aanbieders (uitsluitend `dek1.`!):
     - `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
     - `user_id text NOT NULL`
     - `ruimte text NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch'))`
     - `aanbieder text NOT NULL CHECK (aanbieder IN ('cloudflare', 'transip', 'nicua', 'admtools', 'namecheap', 'porkbun', 'hetzner', 'desec', 'ovh', 'digitalocean'))`
     - `etiket text NOT NULL CHECK (length(etiket) BETWEEN 1 AND 80)`
     - `openbare_config jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(openbare_config) = 'object' AND pg_column_size(openbare_config) <= 2048)` *(niet-gevoelige metagegevens: regio `eu|ca|us`, `apiVariant: 'cloud'|'legacy'`, `globalKey`)*
     - **`geheim_envelop text NOT NULL CHECK (geheim_envelop ~ '^dek1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$')`** *(waarborg van nultoegang voor de server op databaseniveau!)*
     - `klimop_verbinder_contract jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(klimop_verbinder_contract) = 'object')`
     - `laatst_goed_op timestamptz`, `laatste_fout text NOT NULL DEFAULT '' CHECK (length(laatste_fout) <= 200)`
     - `verloopt_op timestamptz`, `ingetrokken_op timestamptz`
     - `aangemaakt_op timestamptz NOT NULL DEFAULT now()`, `bijgewerkt_op timestamptz NOT NULL DEFAULT now()`
   - **`app.eigen_domein_dns_momentopnamen`** — momentopnamen van de naamzone vóór elke wijziging (voor onmiddellijk herstel en `BIND`-uitvoer):
     - `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`, `domein_id uuid NOT NULL REFERENCES app.eigen_domeinen(id) ON DELETE CASCADE`, `user_id text NOT NULL`, `ruimte text NOT NULL CHECK (ruimte IN ('prive', 'technisch'))`, `bron text NOT NULL CHECK (bron IN ('voor_wijziging', 'handmatig', 'bind_import', 'herstel'))`, `records_json jsonb NOT NULL CHECK (jsonb_typeof(records_json) = 'array' AND pg_column_size(records_json) <= 262144)`, `bind_tekst text NOT NULL DEFAULT '' CHECK (length(bind_tekst) <= 262144)`, `samenvatting text NOT NULL DEFAULT '' CHECK (length(samenvatting) <= 240)`, `aangemaakt_op timestamptz NOT NULL DEFAULT now()`.

4. **`migrations/0346_eigen_domein_mail_en_mtasts.sql`** (e-mailprofielen, `MTA-STS`, `DKIM`, aliassen en uitbreiding van `mail_imap_koppeling`):
   - **`app.eigen_domein_mail_profiel`**:
     - `domein_id uuid PRIMARY KEY REFERENCES app.eigen_domeinen(id) ON DELETE CASCADE`
     - `user_id text NOT NULL`, `ruimte text NOT NULL CHECK (ruimte IN ('prive', 'technisch'))`
     - `modus text NOT NULL DEFAULT 'geen' CHECK (modus IN ('geen', 'externe_dienst', 'eigen_knooppunt_stalwart'))`
     - `aanbieder text NOT NULL DEFAULT 'handmatig' CHECK (aanbieder IN ('handmatig', 'cloudflare_routing', 'migadu', 'purelymail', 'fastmail', 'admtools_mail', 'zoho', 'mailboxorg', 'proton', 'stalwart'))`
     - `mail_api_geheim_envelop text CHECK (mail_api_geheim_envelop IS NULL OR mail_api_geheim_envelop ~ '^dek1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$')`
     - `dkim_prive_envelop text CHECK (dkim_prive_envelop IS NULL OR dkim_prive_envelop ~ '^dek1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$')` *(privésleutels `Ed25519` + `RSA-2048` indien lokaal opgewekt)*
     - `dkim_selectoren jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(dkim_selectoren) = 'array')`
     - `mta_sts_modus text NOT NULL DEFAULT 'uit' CHECK (mta_sts_modus IN ('uit', 'testing', 'enforce', 'none'))`
     - `mta_sts_policy_versie text NOT NULL DEFAULT '' CHECK (mta_sts_policy_versie ~ '^([A-Za-z0-9]{1,32})?$')`
     - `mta_sts_mx jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(mta_sts_mx) = 'array')`
     - `mta_sts_max_age integer NOT NULL DEFAULT 86400 CHECK (mta_sts_max_age BETWEEN 3600 AND 31557600)`
     - `tls_rpt_rua text NOT NULL DEFAULT '' CHECK (length(tls_rpt_rua) <= 320)`
     - `laatste_dns_diagnose jsonb NOT NULL DEFAULT '{}'::jsonb`, `gecontroleerd_op timestamptz`, `bijgewerkt_op timestamptz NOT NULL DEFAULT now()`.
   - **`app.eigen_domein_mail_aliassen`** — overzicht van via de website aangemaakte postvakken en domeinaliassen (inclusief `` `ім'я@мійдомен.укр` ``):
     - `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`, `domein_id uuid NOT NULL REFERENCES app.eigen_domeinen(id) ON DELETE CASCADE`, `user_id text NOT NULL`, `ruimte text NOT NULL CHECK (ruimte IN ('prive', 'technisch'))`, `lokaal_deel text NOT NULL CHECK (length(lokaal_deel) BETWEEN 1 AND 64 AND lokaal_deel !~ '[[:space:]@]'), vereist_smtputf8 boolean NOT NULL DEFAULT false`, `soort text NOT NULL CHECK (soort IN ('postvak', 'alias', 'doorsturen', 'vangnet'))`, `doel_adressen jsonb NOT NULL DEFAULT '[]'::jsonb`, `externe_regel_ref text NOT NULL DEFAULT ''`, `actief boolean NOT NULL DEFAULT true`, `aangemaakt_op timestamptz NOT NULL DEFAULT now()`, `UNIQUE (domein_id, lokaal_deel)`.
   - **Aanvullende uitbreiding van `app.mail_imap_koppeling`** (`migrations/0089_mail_imap_en_vensters.sql`):
     - facultatieve kolommen `eigen_domein_id uuid REFERENCES app.eigen_domeinen(id) ON DELETE SET NULL`, `imap_host text CHECK (imap_host IS NULL OR length(imap_host) BETWEEN 4 AND 253)`, `imap_poort integer CHECK (imap_poort IS NULL OR imap_poort IN (993, 143))`, `smtp_host text CHECK (smtp_host IS NULL OR length(smtp_host) BETWEEN 4 AND 253)`, `smtp_poort integer CHECK (smtp_poort IS NULL OR smtp_poort IN (465, 587))`, `smtp_tls_modus text CHECK (smtp_tls_modus IS NULL OR smtp_tls_modus IN ('implicit', 'starttls'))`, `smtputf8_steun boolean NOT NULL DEFAULT false`.

### 3.2. Rij-isolatiebeleid (`ENABLE + FORCE ROW LEVEL SECURITY`), rolrechten en `SLEUTELKLUIS_REGISTER`

- Op elk van de 7 nieuwe gebruikerstabellen (`app.eigen_domeinen`, `app.eigen_domein_routes`, `app.eigen_domein_sessie_kaartjes`, `app.eigen_domein_dns_koppeling`, `app.eigen_domein_dns_momentopnamen`, `app.eigen_domein_mail_profiel`, `app.eigen_domein_mail_aliassen`) wordt het volgende ingeschakeld:
  ```sql
  ALTER TABLE app.<tabel> ENABLE ROW LEVEL SECURITY;
  ALTER TABLE app.<tabel> FORCE ROW LEVEL SECURITY;
  CREATE POLICY <tabel>_isolatie ON app.<tabel>
    USING (
      current_user::text <> 'mijnruimte_app'
      OR (
        user_id = NULLIF(current_setting('app.user_id', true), '')
        AND ruimte = NULLIF(current_setting('app.ruimte', true), '')
      )
    )
    WITH CHECK (
      current_user::text <> 'mijnruimte_app'
      OR (
        user_id = NULLIF(current_setting('app.user_id', true), '')
        AND ruimte = NULLIF(current_setting('app.ruimte', true), '')
      )
    );
  ```
- In `migrations/rechten.sql` worden `GRANT SELECT, INSERT, UPDATE, DELETE` toegekend aan `mijnruimte_app` en `mijnruimte_system` op alle 7 gebruikerstabellen, terwijl op de systeemtabel voor quota `app.eigen_domein_beleid` `REVOKE ALL ON app.eigen_domein_beleid FROM mijnruimte_app; GRANT SELECT, INSERT, UPDATE, DELETE ON app.eigen_domein_beleid TO mijnruimte_system;` geldt.
- In `shared/sleutelkluis.ts` (`SLEUTELKLUIS_REGISTER`) komen twee regels met `stand: 'dek'`, `klasse: 'geheim'` (`app.eigen_domein_dns_koppeling` en `app.eigen_domein_mail_profiel`), en in de bijbehorende servermodules wordt bij het laden `registreerHerversleutelaar(...)` aangeroepen zodat `tests/eenheid/sleutelkluis-20261020.test.ts` gegarandeerd slaagt.

---

## 4. Volledig gelaagd overzicht van nieuwe en te wijzigen bestanden

Alle nieuwe bestanden krijgen zuiver **Nederlandse bestandsnamen** conform de eisen van de bewaker `scripts/kaart-controle.mjs`.

### Laag 1. Databasemigraties en rechten (`migrations/`)
- *[Nieuw]* `migrations/0343_eigen_domeinen_vlag.sql` — functievlag `eigen-domeinen-v1` (`false, false`).
- *[Nieuw]* `migrations/0344_eigen_domeinen_kern_en_routes.sql` — tabellen `app.eigen_domeinen`, `app.eigen_domein_routes`, `app.eigen_domein_sessie_kaartjes`, `app.eigen_domein_beleid` en `rp_id` in `app.passkeys`.
- *[Nieuw]* `migrations/0345_eigen_domein_dns_aanbieders.sql` — tabellen `app.eigen_domein_dns_koppeling` (`CHECK geheim_envelop ~ '^dek1\.'`) en `app.eigen_domein_dns_momentopnamen`.
- *[Nieuw]* `migrations/0346_eigen_domein_mail_en_mtasts.sql` — tabellen `app.eigen_domein_mail_profiel`, `app.eigen_domein_mail_aliassen` en uitbreiding van `app.mail_imap_koppeling`.
- *[Wordt aangepast]* `migrations/rechten.sql` — rechten voor `mijnruimte_app` en `mijnruimte_system` op de nieuwe tabellen.

### Laag 2. Gemeenschappelijke zuivere modellen, contracten en registers (`shared/` — zonder enige `node:*`-invoer!)
- *[Nieuw]* `shared/domein-idna.ts` — tweezijdige `IDNA 2008`-omzetter `Unicode` ↔ `Punycode` (`xn--...`, incl. `` `.укр` `` = `xn--j1amh`), controle op gemengd schrift `gemengdSchrift` en normalisatie van lokale en domeindelen van `EAI`-postadressen.
- *[Nieuw]* `shared/eigen-domeinen-model.ts` — typen voor domeinen, modi A/B/C, kant-en-klare taalbundels (`uk`, `nl`), kaartsjablonen voor 10 `DNS`-aanbieders en 7 e-maildiensten, schema's voor `DNS`-records (`A`, `AAAA`, `CNAME`, `MX`, `TXT`, `SRV`, `CAA`), ontleder en opbouwer van `BIND`-zones, berekening van wijzigingsverschillen en `SPF`-limiet van 10 opzoekingen.
- *[Nieuw]* `shared/hulp-domeinen.ts` — vierlagige tweetalige toelichtingen (`wat`, `gevolg`, `risico`, `dev`) voor alle onderdelen van de domeinenpagina en het beheerderspaneel.
- *[Wordt aangepast]* `shared/app-domein.ts` — uitbreiding van de topleveldomeincontrole voor `Punycode` (`xn--[a-z0-9-]{2,59}`) via `shared/domein-idna.ts`.
- *[Wordt aangepast]* `shared/mail-aanbieders.ts` — toevoeging van koppelwijze `'imap-eigen-domein'` en profielen voor e-maildiensten op eigen domein.
- *[Wordt aangepast]* `shared/mail-afzenders.ts` — ontleding van `DKIM` (`Ed25519` en `RSA`), `MTA-STS`, `TLS-RPT` en `SRV` (`RFC 6186`).
- *[Wordt aangepast]* `shared/sleutelkluis.ts` — opname van de nieuwe tabellen in `SLEUTELKLUIS_REGISTER`.
- *[Wordt aangepast]* `shared/vlaggen.ts` — tweetalige uitleg voor `eigen-domeinen-v1` in `VLAG_UITLEG`.
- *[Wordt aangepast]* `shared/menu-model.ts`, `shared/melding-link.ts`, `shared/werkblad-register.ts` — registratie van tabblad `'domeinen'` in `identity` en `admin`, pictogram `domeinen` en snelle actie `cmd:domein-beheren`.
- *[Wordt aangepast]* `shared/beheer-journaal.ts`, `shared/meldingen-catalogus.ts`, `shared/melding-soorten.ts` — registratie van alle actiecodes, rubrieken, ruisfilters en meldingskaarten (`MELDINGEN-REGISTER-001`).
- *[Wordt aangepast]* `shared/stap-op-beschrijving.ts`, `shared/stap-op-acties.ts`, `shared/hulp-register.ts` — omschrijvingen van gevoelige paden in `PER_PAD` en aansluiting van `HELP_DOMEIN`.
- *[Wordt aangepast]* `shared/integraties-catalogus.ts`, `shared/integraties-register.ts`, `shared/merk-domeinen.ts` — kaarten, bewijsverwijzingen van aanbieders en officiële domeinen voor beeldmerken.
- *[Wordt aangepast]* `shared/connector-v2/catalogus.ts`, `shared/ai-ruimte.ts`, `shared/ai-toegang.ts`, `shared/ai-beleid/catalogus.ts`, `shared/hulpmiddel-teksten.ts` — registratie van `MCP`-hulpmiddelen (`domeinen_diagnose`, `domein_dns_voorstel`).

### Laag 3. Inkomende webserver en kern voor client-serverroutering (`server/`, `public/`, `index.html`)
- *[Wordt aangepast]* `server/start.ts` — intern punt `GET /api/_intern/tls-toestaan` (enkel lokale lus `127.0.0.1` / `::1` zonder tunnelkopregels), openbare levering van `https://mta-sts.<domein>/.well-known/mta-sts.txt` (`200 OK`, zonder `3xx`), levering van `/__domein-kaart.js` en uitbreiding van de controle op toegestane `Host` en `Origin` op basis van de geheugenbuffer van actieve eigen domeinen.
- *[Wordt aangepast]* `server/platform/auth-poort.ts` — opname van de openbare paden `tls-toestaan` en `mta-sts.txt` in `PUBLIEKE_ROUTES`.
- *[Wordt aangepast]* `server/platform/onbekend-pad.ts` — doorgifte van `domeinKaart` aan `node:vm` voor nauwkeurige `404`-afhandeling in modi A, B en C.
- *[Wordt aangepast]* `public/canonical-service.js` en `index.html` — inladen van `<script src="./__domein-kaart.js"></script>` en ondersteuning voor `window.__TSV_DOMEIN_KAART__` naast het ongewijzigde `*.tarasevych.com`.

### Laag 4. Serverdomeinkern, aanmelding, `RDAP` en `MCP` (`backend/`)
- *[Nieuw]* `backend/eigen-domeinen-kern.ts` — geheugenbuffer van actieve domeinroutes op het knooppunt (met onmiddellijke vernieuwing bij `DNS TXT`-bevestiging, routewijziging of opschorting door beheer `opgeschort_beheer` via `PostgreSQL LISTEN/NOTIFY` en een uiterste geldigheid van 5 seconden), opbouw van `/__domein-kaart.js`, controle van `DNS TXT`-eigendom, afhandeling van `tls-toestaan` en uitlevering van `mta-sts.txt`.
- *[Nieuw]* `backend/eigen-domeinen-routes.ts` — routes voor beheer van domeinen, modi A/B/C, taalpaden, `BIND`-zonemomentopnamen en beheerdersoverzicht.
- *[Nieuw]* `backend/eigen-domein-aanmelden.ts` — tweefasige domeinoverschrijdende sessie-uitwisseling met `PKCE` via `id.tarasevych.com` en beheer van de domeincookie `__Secure-tsv_eigen_sessie`.
- *[Nieuw]* `backend/domein-rdap.ts` — kosteloze tweetrapsbeschikbaarheidscontrole (`DNS NS/SOA` + `IANA RDAP Bootstrap`, incl. `rdap.hostmaster.ua` voor `.ua`/`.kyiv.ua` en controle voor `` `.укр` ``).
- *[Nieuw]* `backend/domein-dns-koppelingen.ts` — verzegeling van aanbiederssleutels uitsluitend in `dek1.` (`sleutelOpen` + `verzegelMetDek`), `registreerHerversleutelaar`, rechtstreekse proef, toepassing van het wijzigingsplan en direct herstel vanuit een momentopname.
- *[Nieuw]* `backend/domein-ai-voorstel.ts` — registratie van `registreerBevestigSoort('domein.dns-voorstel', ...)` met `risico: 'hoog'` voor goedkeuring van AI-concepten met een verse toegangssleutel.
- *[Wordt aangepast]* `backend/index.ts`, `backend/toegangssleutels.ts`, `backend/aanmelden-methoden.ts`, `backend/sleutelkluis-routes.ts`, `backend/eigenaar-sessie-overdracht.ts` — ondersteuning voor eigen `Host`/`Origin`, `rp_id` van het eigen domein in `app.passkeys` en extra `omslag1.`-omslag van dezelfde `DEK`.
- *[Wordt aangepast]* `backend/site-activiteit.ts`, `backend/site-hulpmiddelen.ts`, `backend/site-aanroep.ts`, `backend/connectors-hulpmiddelen.ts`, `backend/connector-v2-erfenis.ts`, `backend/zoek/catalogus-ui.ts`.

### Laag 5. Adapters voor 10 `DNS`-aanbieders (`backend/dns-aanbieders/`)
- *[Nieuw]* `backend/dns-aanbieders/poort.ts` — eenduidig adaptercontract, witte keurlijst `NUL_EURO_GRENS` (`BETAALDE_ACTIE_GEBLOKKEERD`), splitsing van `TXT <= 255` octetten en normalisatie van afsluitende punten.
- *[Nieuw — 10 adapters]*:
  1. `backend/dns-aanbieders/cloudflare.ts`
  2. `backend/dns-aanbieders/transip.ts`
  3. `backend/dns-aanbieders/nicua.ts`
  4. `backend/dns-aanbieders/admtools.ts`
  5. `backend/dns-aanbieders/namecheap.ts`
  6. `backend/dns-aanbieders/porkbun.ts`
  7. `backend/dns-aanbieders/hetzner.ts` (`cloud` + `legacy`)
  8. `backend/dns-aanbieders/desec.ts`
  9. `backend/dns-aanbieders/ovh.ts`
  10. `backend/dns-aanbieders/digitalocean.ts`

### Laag 6. E-mailketen voor eigen domeinen (`backend/domein-mail-aanbieders/` en `backend/mail-*.ts`)
- *[Nieuw]* `backend/domein-mail-aanbieders/poort.ts` — eenduidige poort voor beheer van postvakken, aliassen en doorstuurregels plus generator voor `DKIM`-sleutels (`Ed25519` ruwe 32 bytes volgens `RFC 8463` + `RSA-2048` `SPKI DER` volgens `RFC 8301`).
- *[Nieuw — adapters voor e-mailprogrammaverbindingen]*: `cloudflare-routing.ts`, `migadu.ts`, `purelymail.ts`, `fastmail-jmap.ts`, `admtools-mail.ts`, `stalwart.ts` (automatische herkenning van `JMAP v0.16+/v1.0` en `REST <= v0.15`).
- *[Wordt aangepast]* `backend/mail-imap.ts`, `backend/mail-imap-lezen.ts`, `backend/mail-opstel.ts`, `backend/mail-mime.ts`, `backend/mail-afzender-bronnen.ts` — koppeling van `imap-eigen-domein` onder bescherming van `pinnedLookup`, verzender `smtpTransport`, uitbreiding `SMTPUTF8` / `UTF8=ACCEPT`, dynamische `Message-ID` op het `Punycode`-domein van de afzender en controle van `DKIM`/`MTA-STS`/`TLS-RPT`.

### Laag 7. Register van officiële beeldmerken (`src/merk/` en `scripts/merk-officieel-maken.mjs`)
- *[Wordt aangepast]* `scripts/merk-officieel-maken.mjs`, `src/merk/merk-register.ts`, `src/merk/merk-logos.ts`, `src/merk/merk-galerij.ts` + gegenereerde bestanden `src/merk/officieel/*.svg`, `src/merk/officieel/HERKOMST.json`, `src/merk/officieel-sleutels.ts`, `src/merk/merk-officieel.ts` (uitgewerkt in Hoofdstuk 5).

### Laag 8. Gebruikersomgeving en stijlbladen (`src/`)
- *[Nieuwe onderdelen van het domeinencentrum in `src/domeinen/`]*:
  - `src/domeinen/EigenDomeinenCentrum.tsx` — hoofdpagina op het kader `MaquetteHeld` + `MaquetteAnkerRail` + `TabsRij` + `ModusSchakelaar`.
  - `src/domeinen/MijnDomeinenTab.tsx` — domeinoverzicht, `RDAP`-beschikbaarheidscontrole en stapsgewijs koppelplan.
  - `src/domeinen/SubdomeinenEnPadenTab.tsx` — samensteller voor modi A, B en C, taalbundels (`uk`/`nl`) en eigen aliassen met homografencontrole.
  - `src/domeinen/DomeinPostTab.tsx` — e-mailstappenplan voor eigen domein, inspecteur van 7 records, aanmaken van adressen/aliassen en `Stalwart`-profiel.
  - `src/domeinen/AanbiedersEnDnsTab.tsx` — koppeling van 10 aanbieders via `GeheimInvoer`, tabelbewerker van de `DNS`-zone, venster met wijzigingsverschil, herstelmomentopnamen en in-/uitvoer van `BIND`.
  - `src/domeinen/eigen-domeinen.css` — schaalbare stijlen op variabelen van `tokens.css` (zonder `!important` en zonder `position: fixed`).
- *[Nieuw technisch onderdeel voor de servereigenaar]*:
  - `src/beheer/domeinen/BeheerDomeinenWeergave.tsx` (`// @tech-asset`, ingeladen via `lazyTech`).
- *[Wordt aangepast]* `src/identiteit/identiteit-tabs.ts`, `src/InstellingencentrumWeergave.tsx`, `src/VerenigdDienstApp.tsx`, `src/BeheerConsoleWeergave.tsx`, `src/menu-voorkeuren.tsx`, `src/dienst-tab-labels.ts`, `src/navigatie-urls.ts`, `src/sessie-overdracht.ts`, `src/aanmeld-omleiding.ts`, `src/werkblad/widgets/Start.tsx`, `src/werkblad/bibliotheek/actie-doel.ts`, `src/MailAccountsHub.tsx`, `src/verbindingen/VerbindingenCentrum.tsx`, `src/mcp-teksten.ts`, `src/connector-activiteit.ts`, `scripts/zoek-ui-catalogus.mjs`.

### Laag 9. Uitrolinrichting `Caddy` / `systemd` (`deploy/`) en gekoppelde documentatie (`docs/`)
- *[Nieuwe eenheden voor achtergrondcontrole met `RestrictSUIDSGID=no`]*: `deploy/mijn-ruimte-domein-controle.service`, `deploy/mijn-ruimte-domein-controle.timer`, met ingang toegevoegd aan `server/cron.ts`.
- *[Wordt aangepast]* `deploy/installeer-app.sh` (deelopdracht `eigen-domeinen-inrichten` voor `Caddy On-Demand TLS` met behoud van `cloudflared` en toetsing via `caddy validate`), `deploy/goedkeuring/webauthn-kern.mjs` (ondersteuning voor verklaringstoetsing op een doorgegeven `rpId` van het eigen domein voor gebruikerssessies zonder wijziging van de eigenaarsketen).
- *[Aangemaakte planartikelen en nieuwe beoogde gekoppelde documentatieartikelen (`uk` + `nl`)]*:
  - `docs/domeinen/ПЛАН-ВЛАСНИХ-ДОМЕНІВ-DOMEIN-001.uk.md` ↔ `docs/domeinen/PLAN-EIGEN-DOMEINEN-DOMEIN-001.nl.md` *(aangemaakt in de huidige planningsfase)*
  - `docs/domeinen/ВЛАСНІ-ДОМЕНИ-ПОШТА-ТА-DNS.uk.md` ↔ `docs/domeinen/EIGEN-DOMEINEN-POST-EN-DNS.nl.md` *(gebruikers- en beheerdersdocumentatie bij uitvoering)*
  - `deploy/ШЛЮЗ-ВЛАСНИХ-ДОМЕНІВ-CADDY.uk.md` ↔ `deploy/EIGEN-DOMEINEN-CADDY-POORT.nl.md`
- *[Wordt aangepast]* `docs/ПОКАЖЧИК-ДОКУМЕНТАЦІЇ.uk.md`, `docs/ПОКАЖЧИК-ДОКУМЕНТАЦІЇ.md` (byte-identieke spiegelkopie) en `docs/INDEX.nl.md`.

### Laag 10. Eenheids-, protocol-, database- en browserproeven (`tests/eenheid/` en `scripts/`)
- *[Nieuwe testbundels in `tests/eenheid/`]* (uitgewerkt in Hoofdstuk 8):
  - `domein-001-idna-en-routes.test.ts`
  - `domein-001-aanmelden-pkce-toegangssleutel.test.ts`
  - `domein-001-dns-10-aanbieders-echte-vorm.test.ts`
  - `domein-001-rdap-ua-ukr.test.ts`
  - `domein-001-mail-mtasts-dkim-smtputf8.test.ts`
  - `domein-001-rls-sleutelkluis-mcp.test.ts`
  - `domein-001-ui-en-wachters.test.ts`

---

## 5. Register van officiële beeldmerken `src/merk/` (`REESTR-LOGO-001`)

Geen enkel onderdeel van `DOMEIN-001` bevat handmatige `<svg>`- of `<path>`-merkvormen — alle beeldmerken komen uitsluitend uit `<Merk>` en `MerkLogo` (`src/merk/`). Rechtstreekse controle van `src/merk/officieel-sleutels.ts`, `src/merk/merk-logos.ts` en de in `node_modules` aanwezige pakketten (`@iconify-json/logos@1.2.17` en `simple-icons@15.22.0`, beide onder vrije `CC0-1.0`-licentie) bepaalt voor elk van de 17 beeldmerken de exacte stap:

| Nr. | Aanbieder / Dienst | Sleutel (`merkSleutel`) en synoniemen in `MERK_ALIAS` | Staat in de opslagplaats | Exacte handeling via `scripts/merk-officieel-maken.mjs` |
|---|---|---|---|---|
| 1 | **`Cloudflare`** (`DNS` + E-mail) | `'cloudflare'` | **Reeds in `officieel/`** (`cloudflare.svg`) | Direct bruikbaar zonder aanpassing. |
| 2 | **`Hetzner DNS`** (`DNS`) | `'hetzner'` (`'hetznerdns'`, `'hetzner-dns'`) | **Reeds in `officieel/`** (`hetzner.svg`) | Synoniemen `'hetznerdns': 'hetzner'`, `'hetzner-dns': 'hetzner'` toevoegen aan `MERK_ALIAS` (`src/merk/merk-register.ts`). |
| 3 | **`OVH`** (`DNS`) | `'ovh'` (`'ovhcloud'`) | **Reeds in `officieel/`** (`ovh.svg`) | Synoniem `'ovhcloud': 'ovh'` toevoegen aan `MERK_ALIAS`. |
| 4 | **`DigitalOcean`** (`DNS`) | `'digitalocean'` | **Reeds in `officieel/`** (`digitalocean.svg`) | Direct bruikbaar zonder aanpassing. |
| 5 | **`Fastmail`** (E-mail) | `'fastmail'` | **Reeds in `officieel/`** (`fastmail.svg`) | Direct bruikbaar zonder aanpassing. |
| 6 | **`Namecheap`** (`DNS`) | `'namecheap'` | Aanwezig in lokaal `@iconify-json/logos` (`namecheap`) en `simple-icons` (`siNamecheap`) | `{ sleutel: 'namecheap', pakket: '@iconify-json/logos', icoon: 'namecheap' }` opnemen in `KEUZE` en de generator uitvoeren. |
| 7 | **`Porkbun`** (`DNS`) | `'porkbun'` | Aanwezig in lokaal `simple-icons` (`siPorkbun`, `#EF7878`) | `{ sleutel: 'porkbun', pakket: 'simple-icons', icoon: 'siPorkbun' }` opnemen in `KEUZE` en de generator uitvoeren. |
| 8 | **`Migadu`** (E-mail) | `'migadu'` | Aanwezig in lokaal `simple-icons` (`siMigadu`, `#0043CE`) | `{ sleutel: 'migadu', pakket: 'simple-icons', icoon: 'siMigadu' }` opnemen in `KEUZE` en de generator uitvoeren. |
| 9 | **`Mailbox.org`** (E-mail) | `'mailboxorg'` (`'mailbox.org'`, `'mailboxdotorg'`) | Aanwezig in lokaal `simple-icons` (`siMailboxdotorg`, `#76BB21`) | `{ sleutel: 'mailboxorg', pakket: 'simple-icons', icoon: 'siMailboxdotorg' }` opnemen in `KEUZE` + synoniemen in `MERK_ALIAS`. |
| 10 | **`Zoho Mail`** (E-mail) | `'zoho'` (`'zohomail'`) | Aanwezig in `merk-logos.ts` en in `@iconify-json/logos` (`zoho`) | `{ sleutel: 'zoho', pakket: '@iconify-json/logos', icoon: 'zoho' }` opnemen in `KEUZE` **én verplicht de oude sleutel `"zoho"` wissen uit `src/merk/merk-logos.ts`** (`merk-een-register-20261116.test.ts:87-89`!). |
| 11 | **`Proton Mail`** (E-mail) | `'protonmail'` (`'proton'`) | Aanwezig in `merk-logos.ts` en in `simple-icons` (`siProtonmail`, `#6D4AFF`) | `{ sleutel: 'protonmail', pakket: 'simple-icons', icoon: 'siProtonmail' }` opnemen in `KEUZE` **én verplicht `"protonmail"` wissen uit `src/merk/merk-logos.ts`**. |
| 12 | **`TransIP`** (`DNS`) | `'transip'` | Afwezig in vrije iconenpakketten | `transip: 'transip.nl'` opnemen in `MERK_SITE_DOMEIN` (`shared/merk-domeinen.ts`) en de geschoonde officiële vector ophalen vanaf `https://www.transip.nl` via `merk-officieel-maken.mjs --ua` (`soort: 'officiele-site'`). |
| 13 | **`NIC.UA`** (`DNS`) | `'nicua'` (`'nic.ua'`) | Afwezig in vrije iconenpakketten | `nicua: 'nic.ua'` opnemen in `MERK_SITE_DOMEIN` en de officiële vector ophalen vanaf `https://nic.ua` via `--ua`. |
| 14 | **`Ukraine.com.ua / Adm.tools`** (`DNS` + E-mail) | `'admtools'` en `'ukrainecomua'` (`'adm.tools'`, `'ukraine.com.ua'`) | Afwezig in vrije iconenpakketten | `admtools: 'adm.tools'` en `ukrainecomua: 'ukraine.com.ua'` opnemen in `MERK_SITE_DOMEIN` en beide officiële vectoren ophalen via `--ua`. |
| 15 | **`deSEC`** (`DNS`) | `'desec'` (`'desec.io'`) | Afwezig in vrije iconenpakketten | `desec: 'desec.io'` opnemen in `MERK_SITE_DOMEIN` en de officiële vector ophalen vanaf `https://desec.io` via `--ua`. |
| 16 | **`Stalwart Mail Server`** (E-mail «Klimop») | `'stalwart'` | Afwezig in vrije iconenpakketten | `stalwart: 'stalw.art'` opnemen in `MERK_SITE_DOMEIN` en de officiële vector ophalen vanaf `https://stalw.art` via `--ua`. |
| 17 | **`Purelymail`** (E-mail) | `'purelymail'` | Afwezig in vrije iconenpakketten | `purelymail: 'purelymail.com'` opnemen in `MERK_SITE_DOMEIN` en de officiële vector ophalen vanaf `https://purelymail.com` via `--ua`. |

Bovendien wordt de catalogus van `DNS`- en e-mailaanbieders uit `shared/eigen-domeinen-model.ts` aangesloten op `galerijBronnen()` in `src/merk/merk-galerij.ts:43-66`, zodat elke gebruiker desgewenst elk van deze beeldmerken door een eigen logo kan vervangen onder «Dienstlogo's» (`app.merk_gebruiker`) en de proef `merk-galerij-volledig-20261116.test.ts` volledig slaagt.

---

## 6. Register van meldingen en actiecodes `MELDINGEN-REGISTER-001` (`B-026`)

Opdat de bewaker `node scripts/meldingen-register-controle.mjs` en `tests/eenheid/meldingen-catalogus-20261117.test.ts` **`0` niet-geclassificeerde regels en `0` plaatsingen onder `'overig'`** tonen:

### 6.1. Uitbreiding van reguliere expressies in `CATEGORIEEN` (`shared/beheer-journaal.ts:20-34`) en `RULES` (`backend/site-activiteit.ts:27-40`)
1. In `CATEGORIEEN` (aangezien de eerste passende rubriek in de reeks wint: `'geheimen'` op regel 24 → `'beheer'` op regel 28 → `'toegang'` op regel 29):
   - aan rubriek `'geheimen'` (regel 24) `owner\\.domein\\.dns_sleutel\\.` toevoegen;
   - aan rubriek `'beheer'` (regel 28) de vooruitkijkende uitsluitingsvoorwaarde `owner\\.domein\\.(?!(?:aanmelden|passkey|dns_sleutel)\\.)|owner\\.admin\\.domein\\.` toevoegen (zodat aanmeld- en toegangssleutelgebeurtenissen niet worden afgevangen!);
   - aan rubriek `'toegang'` (regel 29) `owner\\.domein\\.(aanmelden|passkey)\\.` toevoegen;
   - e-mailhandelingen op het eigen domein krijgen het voorvoegsel `owner.mail.domein.*` en vallen reeds onder rubriek `'mail'` (`^(owner\\.mail\\.|mail\\.)`), terwijl AI-concepten het voorvoegsel `owner.ai.domein.*` dragen en onder rubriek `'ai'` vallen.
2. In `RULES` (`backend/site-activiteit.ts:33`): `|^owner\.domein\.` toevoegen aan de bronregel `'identity'`.

### 6.2. Volledig overzicht van nieuwe actiecodes in `ACTIE_LABELS` (`shared/beheer-journaal.ts`) en `MELDINGEN` (`shared/meldingen-catalogus.ts`)

| Actiecode (`ACTIE_LABELS`) | Inhoudelijke rubriek | Oekraïense naam (`uk`) | Nederlandse naam (`nl`) | Kanaal en schema in `MELDINGEN` |
|---|---|---|---|---|
| `owner.domein.toegevoegd` | `'beheer'` | ``Додано власний домен до простору`` | Eigen domein aan werkruimte toegevoegd | `bel` + `activiteit` (`S13`, `systeem`) |
| `owner.domein.txt_geverifieerd` | `'beheer'` | ``Підтверджено володіння власним доменом через запис DNS TXT`` | Eigendom van eigen domein bevestigd via `DNS TXT`-record | `bel` + `toast` + `activiteit` (`S13`, `systeem`) |
| `owner.domein.tls_uitgegeven` | `'beheer'` | ``Випущено сертифікат безпеки TLS для власного домену`` | `TLS`-beveiligingscertificaat uitgegeven voor eigen domein | `bel` + `activiteit` (`S15`, `systeem`) |
| `owner.domein.tls_mislukt` | `'beheer'` | ``Не вдалося оновити сертифікат безпеки TLS власного домену`` | Vernieuwen van `TLS`-certificaat voor eigen domein mislukt | `bel` + `telegram` (`S17`, `beveiliging`, `gevaar`) |
| `owner.domein.routes_bijgewerkt` | `'beheer'` | ``Оновлено піддомени та мовні шляхи власного домену`` | Subdomeinen en taalpaden van eigen domein bijgewerkt | `toast` + `activiteit` (`S13`, `systeem`) |
| `owner.domein.opgeschort` | `'beheer'` | ``Тимчасово призупинено маршрутизацію власного домену`` | Routering van eigen domein tijdelijk opgeschort | `bel` + `activiteit` (`S13`, `beveiliging`) |
| `owner.domein.verwijderd` | `'beheer'` | ``Від'єднано та видалено власний домен із простору`` | Eigen domein losgekoppeld en uit werkruimte verwijderd | `bel` + `activiteit` (`S13`, `beveiliging`) |
| `owner.domein.dns_sleutel.bewaard` | `'geheimen'` | ``Збережено зашифрований ключ постачальника DNS у сховищі ключів`` | Versleutelde sleutel van `DNS`-aanbieder opgeslagen in `Sleutelkluis` | `bel` + `activiteit` (`S16`, `beveiliging`) |
| `owner.domein.dns_sleutel.ingetrokken` | `'geheimen'` | ``Відкликано та стерто ключ постачальника DNS`` | Sleutel van `DNS`-aanbieder ingetrokken en gewist | `bel` + `activiteit` (`S16`, `beveiliging`) |
| `owner.domein.dns_wijziging.toegepast` | `'beheer'` | ``Застосовано зміни записів у зоні DNS власного домену`` | Recordwijzigingen toegepast in `DNS`-zone van eigen domein | `toast` + `activiteit` (`S19`, `systeem`) |
| `owner.domein.dns_momentopname.hersteld` | `'beheer'` | ``Відновлено попередній знімок зони DNS власного домену`` | Vorige momentopname van `DNS`-zone hersteld | `bel` + `activiteit` (`S19`, `systeem`) |
| `owner.domein.aanmelden.gewisseld` | `'toegang'` | ``Виконано захищений міждоменний вхід на власному домені`` | Beveiligde domeinoverschrijdende aanmelding op eigen domein voltooid | `activiteit` (`S1`, `toegang`) |
| `owner.domein.passkey.geregistreerd` | `'toegang'` | ``Зареєстровано прямий ключ доступу для власного домену`` | Directe toegangssleutel geregistreerd voor eigen domein | `bel` + `telegram` + `activiteit` (`S2`, `beveiliging`) |
| `owner.mail.domein.gekoppeld` | `'mail'` | ``Підключено поштову скриньку на власному домені`` | Postvak op eigen domein gekoppeld | `bel` + `activiteit` (`S8`, `post`) |
| `owner.mail.domein.dns_gepubliceerd` | `'mail'` | ``Опубліковано поштові захисні записи MX, SPF, DKIM, DMARC і MTA-STS`` | E-mailbeveiligingsrecords `MX`, `SPF`, `DKIM`, `DMARC` en `MTA-STS` gepubliceerd | `toast` + `activiteit` (`S20`, `post`) |
| `owner.mail.domein.alias_gewijzigd` | `'mail'` | ``Оновлено поштову адресу або псевдонім на власному домені`` | E-mailadres of alias op eigen domein bijgewerkt | `toast` + `activiteit` (`S8`, `post`) |
| `owner.ai.domein.voorstel_gemaakt` | `'ai'` | ``ШІ-агент підготував чернетку змін DNS на підтвердження`` | AI-agent heeft een concept voor `DNS`-wijzigingen klaargezet ter bevestiging | `bel` (`S11`, `ai`, `besluit`) |
| `owner.admin.domein.beleid_gewijzigd` | `'beheer'` | ``Оновлено серверні квоти та політику власних доменів`` | Serverquota en beleid voor eigen domeinen bijgewerkt | `bel` + `activiteit` (`S15`, `tech.server`) |

### 6.3. Filtering van technische ruis in `RUIS_PATROON`, `SITE_RUIS` en `STILLE_SITE_CODES`
De volgende louter lezende en hoogfrequente achtergrondcontroles worden gelijktijdig opgenomen in `RUIS_PATROON` (`shared/beheer-journaal.ts:52`), `SITE_RUIS` (`backend/site-activiteit.ts:25`) en `STILLE_SITE_CODES` (`scripts/meldingen-register-controle.mjs:14`), zodat zij het activiteitenoverzicht van de gebruiker niet vervuilen:
- `owner.domein.overzicht.bekeken` (openen van het tabblad domeinen);
- `owner.domein.rdap.gecontroleerd` (informatieve beschikbaarheidscontrole van een domein);
- `owner.domein.dns.gelezen` (uitlezen van de zonerecordtabel zonder aanpassingen);
- `intern.domein.tls_toestaan.gecontroleerd` (lokale `ask`-toestemmingscontrole vanuit `Caddy`, enkel geteld in diagnosetellers zonder persoonsgegevens).

---

## 7. Verplichte 15-punts architectuurcontrole van «Klimop» (`KLIMOP-001`) en uitsluiting van 14 verboden vereenvoudigingen

Het ontwerp van `DOMEIN-001` voldoet volledig aan de programmatische toetser `beoordeelKlimopWijziging(...)` (`shared/klimop/kern.ts:527-577`, `raaktProductieDirectZonderGoedkeuring: false`):

### 7.1. Toetsing aan alle 15 controlevragen (`KLIMOP_CONTROLE_VRAGEN_IDS`, §10.4 / §42 van het manifest)

| Nr. | Programmasleutel in `shared/klimop/kern.ts` | Controlevraag uit het manifest «Klimop» | Status | Controleerbaar technisch bewijs in plan `DOMEIN-001` |
|---|---|---|---|---|
| 1 | `geen_nieuw_spof` | Ontstaat er een nieuw enkelvoudig uitvalpunt? | **VOLDAAN** | De systeemketen `*.tarasevych.com` draait onafhankelijk van eigen domeinen; elk eigen domein ondersteunt een directe `WebAuthn`-toegangssleutel (`rp_id` van het domein) en toewijzing aan een reeks onafhankelijke doel-knooppunten `doel_knooppunten` (`klm1_...`) zonder vaste binding aan één enkele server. |
| 2 | `geen_verborgen_bevoegdheden` | Worden er geen verborgen bevoegdheden uitgebreid? | **VOLDAAN** | De servereigenaar heeft geen toegang tot de met `dek1.` verzegelde sleutels van `DNS`-aanbieders; AI-agenten kunnen via `MCP` niets wegschrijven zonder persoonlijke goedkeuring met een toegangssleutel (`eigenBevestiging: true`); externe domeinen ontvangen geen cookies van `.tarasevych.com`. |
| 3 | `wettig_herstel_beschikbaar` | Blijft rechtmatig herstel beschikbaar? | **VOLDAAN** | De domeinomslag `omslag1.` in `Sleutelkluis` omhult dezelfde ruimtesleutel `DEK`, die rechtmatig herstelbaar is via de eenmalige herstelcode van 20 tekens of Pedersen-delen, en bij elke `DNS`-wijziging wordt een `BIND`-momentopname bewaard voor onmiddellijk herstel. |
| 4 | `beschermd_op_apparaat_lijn_opslag` | Is informatie beschermd op het apparaat, tijdens overdracht en in opslag? | **VOLDAAN** | Inkomend netwerkverkeer is beschermd met `TLS` (`HSTS`), uitgaande aanroepen naar `DNS`-aanbieders en `IMAPS`/`SMTPS` verlopen uitsluitend over `TLS` via `pinnedFetch`/`pinnedLookup`, en geheimen in opslag zijn verzegeld met `AES-256-GCM` (`dek1.`) en gekoppelde context `AAD`. |
| 5 | `geen_onnodige_metadata` | Worden er geen onnodige metagegevens prijsgegeven? | **VOLDAAN** | Beschikbaarheidscontroles via `RDAP`/`DNS` gaan rechtstreeks naar officiële registers uit `iana.org` zonder commerciële tussenpartijen en zonder gebruikersaanduiding; logboeken bevatten uitsluitend geschoonde `ASCII`-domeinnamen en gebeurteniscodes zonder sleutels of briefinhoud. |
| 6 | `toestemmingen_intrekbaar` | Kunnen verleende toestemmingen worden ingetrokken? | **VOLDAAN** | Een sleutel van een `DNS`-aanbieder wordt direct gewist met de intrekkingsknop; afmelden via de gedeelde `grantId` beëindigt gelijktijdig sessies op `*.tarasevych.com` en op alle eigen domeinen; een domeintoegangssleutel is afzonderlijk intrekbaar onder «Aanmeldmethoden». |
| 7 | `knooppunten_compatibel` | Blijft de onderlinge verenigbaarheid van knooppunten behouden? | **VOLDAAN** | Het model `doel_knooppunten`, standaard `BIND`-zones, het protocol «Stengels» van het toegangsknooppunt en de automatische generatieherkenning van het `Stalwart`-postknooppunt (`JMAP v0.16+/v1.0` en `REST <= v0.15`) waarborgen overdraagbaarheid tussen «Klimop»-knooppunten. |
| 8 | `isolatie_defect_onderdeel` | Blijft het mogelijk een defect onderdeel te isoleren? | **VOLDAAN** | Storing of weigering bij één van de 10 externe `DNS`-aanbieders of bij het certificaat van één eigen domein blijft begrensd tot die specifieke koppeling (`KlimopExterneVerbinderContract`), zonder gevolgen voor overige domeinen, e-mail of de platformkern. |
| 9 | `bescherming_mens_behouden` | Verslechtert de bescherming van de mens (verlies van apparaat, ziekte, dwang) niet? | **VOLDAAN** | De scheiding tussen `prive` en `technisch` blijft volledig in stand; bij verlies van een apparaat met een domeintoegangssleutel meldt de gebruiker zich direct aan via de terugvalroute op `id.tarasevych.com` (`PKCE`-uitwisseling) en trekt hij de verloren sleutel in zonder gegevensverlies. |
| 10 | `wijziging_verifieerbaar` | Blijft elke wijziging controleerbaar? | **VOLDAAN** | Elke `DNS`-aanpassing toont vooraf het verschil «was → wordt», wordt vastgelegd in zonemomentopnamen en het tweetalige logboek, doorloopt een onafhankelijke `DNS`-/`TLS`-nameting en gaat vergezeld van het bewijsdossier `TRACE-001`. |
| 11 | `veilig_terugdraaien_mogelijk` | Bestaat er een veilige manier om terug te draaien? | **VOLDAAN** | Het gehele gedrag hangt achter de functievlag `eigen-domeinen-v1` (`false, false` volgens `VLAG-001`), alle migraties `0343`–`0346` zijn strikt aanvullend (zonder `DROP` of afbrekende wijzigingen), `Caddyfile` maakt een reservekopie vóór `caddy validate`, en elke `DNS`-wijziging beschikt over een herstelmomentopname. |
| 12 | `geen_grotere_afhankelijkheid_auteur` | Neemt de afhankelijkheid van de oorspronkelijke auteur niet toe? | **VOLDAAN** | Integendeel — zij neemt af: de gebruiker laat zijn volledige werkruimte en e-mail draaien op een eigen onafhankelijk domein, met een eigen directe toegangssleutel (`rpId` van het eigen domein) en de mogelijkheid om op elk gewenst ogenblik een standaard `BIND`-zonebestand uit te voeren. |
| 13 | `geen_middelenverbruik_zonder_toestemming` | Worden er geen middelen van gebruikers verbruikt zonder hun instemming? | **VOLDAAN** | Er geldt een harde codegrens van **0 euro kosten** (`NUL_EURO_GRENS` / `BETAALDE_ACTIE_GEBLOKKEERD`), de browser stuurt geen verborgen achtergrondverzoeken naar externe netwerken en servercontroles blijven begrensd door spaarzame quota. |
| 14 | `rechten_gegevenseigenaar_intact` | Blijven de rechten van de gegevenseigenaar onaangetast? | **VOLDAAN** | Er geldt `ENABLE + FORCE ROW LEVEL SECURITY` op `(user_id, ruimte)`, verzegeling uitsluitend in `dek1.` en 100% automatische wissing van alle 7 nieuwe gebruikerstabellen bij het verwijderen van een account (`shared/account-wissen.ts`). |
| 15 | `geen_netwerkrisico_door_een_verbinder` | Ontstaat er geen nieuw gevaar voor het gehele netwerk door één enkele verbinder? | **VOLDAAN** | Elke `DNS`- en `IMAPS`/`SMTP`-adapter loopt afgedwongen langs `pinnedFetch` / `pinnedLookup` (`SSRF_ADRES_GEWEIGERD`), is begrensd op antwoordomvang `maxAntwoordBytes`, gebruikt een geïsoleerd geheim in `Sleutelkluis` en voldoet aan `valideerExterneVerbinder(...)`. |

### 7.2. Bevestiging van afwezigheid van alle 14 verboden vereenvoudigingen (`KLIMOP_VERBODEN_VEREENVOUDIGINGEN_IDS`, §10.5 / §43)

Geen enkele van de 14 verboden vereenvoudigingen komt voor (`aanwezigeVerbodenVereenvoudigingen: []`):
1. `onkwetsbaarheid_claimen` — nergens wordt «absolute onkwetsbaarheid» beweerd; restrisico's van externe domeinbeheerders en `SMTPUTF8` worden eerlijk beschreven.
2. `kopieen_op_een_server_als_onafhankelijk` — subdomeinen of containers op één enkele VM worden niet voorgesteld als onafhankelijke knooppunten; alleen een apart knooppunt `klm1_...` op afzonderlijke apparatuur telt als onafhankelijk knooppunt.
3. `shamir_verwarren_met_grote_bestanden` — geheimdeling wordt niet verward met de opslag van grote bestanden of zones.
4. `serverversleuteling_als_nulkennis` — serverversleuteling `v1.` is **verboden** voor `DNS`- en e-mailsleutels via `CHECK (geheim_envelop ~ '^dek1\.')`; enkel de persoonlijke ruimtesleutel `DEK` van de gebruiker wordt toegepast.
5. `drempelhandtekening_als_versleuteling` — ondertekeningen met `Ed25519` / `DKIM` dienen uitsluitend voor echtheid, terwijl `AES-256-GCM` dient voor versleuteling.
6. `vertrouwen_op_netwerknabijheid` — zelfs de lokale aansluiting `127.0.0.1` bij `tls-toestaan` wordt aanvullend gecontroleerd op afwezigheid van de tunnelkopregels `cf-connecting-ip` / `cf-ray`.
7. `kritieke_macht_aan_toevallige_meerderheid` — ingrijpende wijzigingen aan domein en `DNS` vereisen uitsluitend de persoonlijke toegangssleutel van de eigenaar van de betreffende ruimte.
8. `hardware_isolatie_als_absoluut` — de hardwaresleutel wordt aangevuld met servermatige controle van tellers, `rpId`, `Origin` en `RLS`.
9. `automatisch_herstel_of_vernietiging` — bij storingen vindt nooit automatische wissing van domeinen of records plaats (enkel een veilige tijdelijke routeopschorting met behoud van gegevens).
10. `verborgen_gebruik_gebruikersapparaten` — apparaten van gebruikers worden niet ingezet voor achtergrondcontroles van andermans domeinen.
11. `productie_uitschakelen_voor_vervanging` — de bestaande server, `PostgreSQL 18.6`, `age`-reservekopieën en alle 11 diensten op `*.tarasevych.com` blijven volledig actief en ongewijzigd.
12. `eigen_ongeteste_cryptografie` — er worden uitsluitend beproefde standaarden toegepast (`IDNA 2008`, `WebAuthn`, `HKDF-SHA-256`, `AES-256-GCM`, `PKCE S256`, `RSA-SHA512`, `DKIM Ed25519 RFC 8463` en `RSA-2048 RFC 8301`).
13. `tests_geslaagd_zonder_bewijs` — elke proef wordt vastgelegd met daadwerkelijke uitvoeringsbewijzen en helder onderscheid tussen lokale nabootstests, test-`PostgreSQL 18.6` en rechtstreekse nameting.
14. `kritieke_uitrol_zonder_goedkeuring` — een uitgave wordt nooit eigenmachtig geïnstalleerd; activering gebeurt uitsluitend na persoonlijke bevestiging door de eigenaar met diens toegangssleutel.

---

## 8. Gefaseerde uitvoeringsvolgorde (mijlpalen) en uitputtend testplan

### 8.1. Logische uitvoeringsmijlpalen (opeenvolgend uitgevoerd met tussentijdse bewaring op `GitHub` na goedkeuring van het plan door de eigenaar)

- **Mijlpaal 1 — Voorbereiding van de werktak, functievlag `VLAG-001` en migraties voor `PostgreSQL 18.6` (`0343`–`0346`)**:
  - Werktak `feature/domein-001-20261130-053646` vanaf `be1a04125032bce5480c0d4d789a5a5bb2df574f`, registratie `taak-start`, functiedossier `eigen-domeinen.json`, migraties `0343`–`0346`, `migrations/rechten.sql`, opname in `SLEUTELKLUIS_REGISTER` + `registreerHerversleutelaar` en dubbele migratieproef op een schone `PostgreSQL 18`-container in `Docker`.
- **Mijlpaal 2 — Gemeenschappelijke kern `IDNA 2008` / `Punycode`, routering in modi A/B/C en toegangspoort `server/start.ts` + `Caddy`**:
  - Uitwerking van het zuivere `shared/domein-idna.ts` (incl. `` `.укр` `` en homografenbescherming) en `shared/eigen-domeinen-model.ts`, het punt `/api/_intern/tls-toestaan`, levering van `https://mta-sts.<domein>/.well-known/mta-sts.txt` zonder `3xx`, dynamische routekaart `/__domein-kaart.js` in `canonical-service.js` en `onbekend-pad.ts`, alsmede bijwerking van `deploy/installeer-app.sh` en `deploy/mijn-ruimte-domein-controle.service` (`RestrictSUIDSGID=no`).
- **Mijlpaal 3 — Zelfstandige aanmelding op eigen domein (`PKCE`-uitwisseling + directe `WebAuthn` + `Sleutelkluis`-omslag)**:
  - Tweefasige kaartjesuitwisseling via `id.tarasevych.com` met cookie `__Host-tsv_domein_pkce`, gelijktijdige sessie-intrekking op `grantId`, toevoeging van `rp_id` in `toegangssleutels.ts` / `aanmelden-methoden.ts` en aanmaak van een extra `omslag1.`-omslag voor de domeintoegangssleutel.
- **Mijlpaal 4 — Eenduidige poort en alle 10 adapters voor `DNS`-aanbieders, handmatige `BIND`-modus, `RDAP` en officiële beeldmerken `src/merk/`**:
  - Opwekken en ophalen van officiële beeldmerken in `src/merk/officieel/` (met verwijdering van `"zoho"` en `"protonmail"` uit `merk-logos.ts`), bouw van de 10 adapters in `backend/dns-aanbieders/` met keurlijst `NUL_EURO_GRENS`, herstelmomentopnamen, in-/uitvoer van `BIND` en kosteloze controle via `RDAP` + `DNS` (incl. `rdap.hostmaster.ua` en `` `.укр` ``).
- **Mijlpaal 5 — E-mailketen voor eigen domein (`IMAPS`/`SMTP`, `SMTPUTF8`, 7 e-mailrecords, aliassen en `Stalwart`-profiel)**:
  - Koppeling van `imap-eigen-domein` onder `pinnedLookup`, verzender `smtpTransport` in `backend/mail-opstel.ts`, dynamische `Message-ID`, generator voor dubbele `DKIM` (`Ed25519` ruwe 32 bytes + `RSA-2048` gesplitst `<= 250` bytes), aliasadapters (`Cloudflare Email Routing`, `Migadu`, `Purelymail`, `Fastmail JMAP`, `Adm.tools`) en tweegeneratie-adapter voor het eigen postknooppunt `Stalwart` (`JMAP v0.16+/v1.0` en `REST <= v0.15`).
- **Mijlpaal 6 — Tweetalige gebruikersomgeving (`uk`/`nl`), beheerderspaneel `admin`, `MCP`-hulpmiddelen en alle bewakersregisters**:
  - Opbouw van `src/domeinen/*` op het kader «Maquette» met schakelaar «Eenvoudig / Uitgebreid», snelkoppeling op het werkblad `hub`, overgangen in `MailAccountsHub.tsx` en `VerbindingenCentrum.tsx`, paneel `BeheerDomeinenWeergave.tsx` (`lazyTech`), registratie van `MCP`-hulpmiddelen (`domeinen_diagnose`, `domein_dns_voorstel` met `eigenBevestiging: true`), invulling van `ACTIE_LABELS`, `MELDINGEN`, `PER_PAD` (`stap-op`), `HELP_DOMEIN`, `PLEKKEN` en gekoppelde documentatie `.uk.md` / `.nl.md`.
- **Mijlpaal 7 — Volledige testuitvoering, controle van alle 15 bouwbewakers, onafhankelijke toetsing en overdrachtsvoorbereiding**:
  - Uitvoeren van alle eenheids-, protocol-, database- en browserproeven, `npm run build`, `orch.mjs controleer`, auteurschapsregistratie `orch bijdrage` en opbouw van `TRACE-001`.

---

### 8.2. Uitputtend meerlagig testplan

Elke testlaag wordt geautomatiseerd uitgevoerd met vastlegging van exacte opdrachten en uitkomsten in `TESTRESULTATEN` (indeling `v2`):

1. **Protocolproeven op geanonimiseerde voorbeelden van echte antwoorden (`koppelingen-echte-vorm-testen`) — `tests/eenheid/domein-001-dns-10-aanbieders-echte-vorm.test.ts` en `domein-001-rdap-ua-ukr.test.ts`**:
   - Realistische lokale `HTTP`/`XML`/`JSON`-nabootsers op `127.0.0.1` voor **alle 10 `DNS`-aanbieders** op basis van echte antwoordvormen:
     - *`Cloudflare`*: controle van gestructureerd `data`-veld voor `SRV`/`CAA`, afgedwongen `proxied: false` op e-mailrecords en accountbewijzen op `GET /zones`;
     - *`TransIP`*: controle van `RSA-SHA512`-ondertekening, veld `expire` en vervanging van meerduidige `PATCH` door exacte `DELETE` (met 4 velden in het lichaam) + `POST`;
     - *`NIC.UA`*: herkenning van niet-geactiveerde `NS`-bestelling (`REFUSED`), opbouw van regels met afsluitende punt en partnermodus;
     - *`Adm.tools`*: controle van `HTTP 200` met `"result": false`, afzonderlijk pad `dns/srv_add/`, parameter `subdomain_id` bij wissen en stoppen vóór de drempel `X-RateLimit-Remaining`;
     - *`Namecheap`*: behoud van alle bestaande records en `EmailType` in `setHosts`, blokkade van schrijven bij falende `getHosts`, afgedwongen `IPv4` en eerlijke waarschuwing voor `SRV`;
     - *`Porkbun`*: omzetting van volledige naam naar relatief `""`/`"sub"`, `ttl >= 600` en afhandeling van `API_ACCESS_DISABLED`;
     - *`Hetzner DNS`*: beide varianten — nieuw `api.hetzner.cloud/v1/zones` (`409` → `actions/set_records`, splitsing van `TXT` tussen aanhalingstekens `<= 255` tekens) en `dns.hetzner.com/api/v1`;
     - *`deSEC`*: wortel `/rrsets/@/A/` in `URL` tegenover `"subname": ""` in `JSON`, ondergrens `ttl >= 3600`, interne aanhalingstekens bij `TXT` en `429 Retry-After`;
     - *`OVH`*: klokafstemming via `/auth/time`, ondertekening `$1$SHA1(...)` en verplichte afsluitende aanroep `POST /domain/zone/{z}/refresh`;
     - *`DigitalOcean`*: toevoeging van afsluitende punt `.` in `data` bij schrijven van `CNAME`/`MX`/`SRV` (`422` zonder punt) en normalisatie bij lezen;
     - *Grens van 0 euro kosten*: elke poging om een pad voor aankoop, verlenging of huurservers aan te roepen op elk van de 10 adapters werpt gegarandeerd `BETAALDE_ACTIE_GEBLOKKEERD` vóór het openen van een netwerkverbinding; een besloten `IP`-adres wordt geweigerd met `SSRF_ADRES_GEWEIGERD`.
   - *Controle van `RDAP` + `DNS`*: verwerking van `302`-doorverwijzing, herkenning van gespiegelde reservering `"Domain name reserved for registrant"` in een `404`-antwoord van `rdap.hostmaster.ua` voor `.kyiv.ua`/`.kiev.ua` (`gereserveerd`), status `501` voor `.dp.ua` en modus zonder `RDAP` voor `` `.укр` `` (`xn--j1amh`).

2. **Proeven voor `IDNA 2008`, drie routeringsmodi, zelfstandige aanmelding en e-mail — `domein-001-idna-en-routes.test.ts`, `domein-001-aanmelden-pkce-toegangssleutel.test.ts`, `domein-001-mail-mtasts-dkim-smtputf8.test.ts`**:
   - Omzetting van cyrillische domeinen en subdomeinen (`` `пошта.мійпростір.укр` `` ↔ `xn--80a1acn3a.xn--...xn--j1amh`), weigering van gemengde Latijns-cyrillische homografen (`DOMEIN_GEMENGD_SCHRIFT`), exacte werking van modi A, B en C in `canonical-service.js` en `404`-teruggave in `onbekend-pad.ts` met volledig behoud van `*.tarasevych.com`.
   - Bescherming van het interne punt `/api/_intern/tls-toestaan`: weigering met `403` voor onbevestigde domeinen en bij aanwezigheid van kopregel `cf-connecting-ip` (nabootsing van een tunnelaanval).
   - Tweefasige sessie-uitwisseling met `PKCE` (weigering bij vervalste `code_verifier`, hergebruik of verlopen kaartje > 60 s), gelijktijdige intrekking bij afmelden en registratie van een directe toegangssleutel met `rp_id` van het eigen domein en `omslag1.`-omslag van dezelfde `DEK`.
   - E-mail: gesplitste `UTF-8`-netwerkdelen in `IMAPS`/`SMTP` (`MAIL-IMAP-LEZEN-001`), controle van `250-SMTPUTF8` en `ENABLE UTF8=ACCEPT` voor `` `олена@мійдомен.укр` ``, levering van `https://mta-sts.<domein>/.well-known/mta-sts.txt` met status `200` zonder `3xx`, lengtecontrole van de `DKIM Ed25519`-sleutel (exact 44 `Base64`-tekens van de ruwe 32 bytes zonder `DER`!) en splitsing van `RSA-2048` in stukken `<= 250` bytes, plus beide generaties van `Stalwart` (`POST /jmap/` voor `v0.16+/v1.0` en `/api/principal` met `enabledPermissions` voor `<= v0.15`).

3. **Proeven voor `PostgreSQL 18.6`-migraties, `FORCE RLS`-isolatie, `Sleutelkluis` en `MCP` — `domein-001-rls-sleutelkluis-mcp.test.ts`**:
   - Opstarten van een schone `postgres:18`-container via `Docker` en tweemaal uitvoeren van alle migraties `0001..0346` + `rechten.sql` (herhaalbestendigheidstoets).
   - Controle onder rol `mijnruimte_app`: gebruiker A ziet noch wijzigt domeinen van gebruiker B; gebruiker A ziet in ruimte `prive` geen domeinen of sleutels van zijn eigen ruimte `technisch`; wegschrijven van een `v1.`-reeks in `app.eigen_domein_dns_koppeling.geheim_envelop` faalt in de database zelf (`CHECK`-beperking); bij een gesloten `Sleutelkluis` volgt `423 SLEUTELKLUIS_GESLOTEN`.
   - Slagen van `sleutelkluis-20261020.test.ts` en `account-wissen-20261026.test.ts` (volledige getrapte wissing van alle gebruikersgegevens).
   - Controle van `MCP`-hulpmiddelen: `domeinen_diagnose` geeft geen enkel geheim veld terug en `domein_dns_voorstel` plaatst enkel een wachtende rij in `app.ai_bevestiging` voor bevestiging met de toegangssleutel van de eigenaar.

4. **Browserproeven van de gebruikersomgeving en alle 15 bouwbewakers**:
   - Ketenproeven in echte `Google Chrome` / `Playwright` (`scripts/e2e-lokaal.mjs` met netwerkslot): breed scherm (`1440×900`) en smal telefoonscherm (`390×844` en `360×800`), licht en donker thema, beide talen (`uk` en `nl`), modi «Eenvoudig» en «Uitgebreid», afwezigheid van horizontale schuifbalk (`scrollWidth <= clientWidth`), knophoogte `>= 44px`, toetsenbordbediening en controle van het overzichtspaneel op `admin`.
   - Volledig slagen van:
     - `NODE_OPTIONS=--max-old-space-size=6144 npx tsc --noEmit` en `npm run typecheck:server`;
     - `node scripts/meldingen-register-controle.mjs` en `node scripts/meldingen-zoeken.mjs`;
     - `node scripts/stap-op-register-controle.mjs`, `node scripts/hulp-vraagtekens-controle.mjs`, `node scripts/zoek-ui-catalogus.mjs --controle`, `node scripts/kleur-contrast-controle.mjs`, `node scripts/klant-servergrens-controle.mjs`, `node scripts/tech-bundels-controle.mjs`;
     - de volledige bouwpijplijn `npm run build` (alle 15 stappen), `node scripts/orch.mjs controleer` en de programmatische toetsing `beoordeelKlimopWijziging(...)` (`KLIMOP-001`).
