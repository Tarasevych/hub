> 🌐 **Taal:** [Українська](СТАН-DOMEIN-001.uk.md) · **Nederlands** | [Plan](PLAN-EIGEN-DOMEINEN-DOMEIN-001.nl.md) · [Documentatie-index](../INDEX.nl.md)

# Stand van `DOMEIN-001` — eigen Latijnse en cyrillische domeinen

Dit document is het enige vertrekpunt om verder te werken. Wie alleen GitHub-toegang heeft, leest eerst dit, daarna het plan, en gaat verder vanaf «Waar we gebleven zijn».

- Tak: `feature/domein-001-20261130-053646`
- Samenvoegverzoek: [nr. 215](https://github.com/Tarasevych/hub/pull/215) (concept, niet samenvoegen zonder akkoord van de eigenaar)
- Basis: geïnstalleerde uitgave `20261129-191312` op commit `be1a04125032`
- Vlag: `eigen-domeinen-v1`, standaard uit (`aan = false`). Alles nieuws werkt alleen met de vlag aan.

## 1. Gecontroleerd op GitHub (30.11.2026, 11:00 Brusselse tijd)

| Commit | Wie | Wat | Stand |
|---|---|---|---|
| `fca28fb4` | antigravity | Fase 0: plan in paar `.uk.md` / `.nl.md`, indexen, dossiers in `orchestratie/` | aanwezig |
| `1869e741` | antigravity | Bijkomende correctie in `tests/eenheid/beveiliging-schakelaars.test.ts` | aanwezig |
| `490129d9` | antigravity | Mijlpaal 1: migraties `0343`–`0346`, `rechten.sql`, vlag, `backend/eigen-domeinen-sleutelkluis.ts` | aanwezig |
| `40ab9160` | antigravity | Versteviging mijlpaal 1: samengestelde vreemde sleutels `(id, user_id, ruimte)`, `CHECK`-beperkingen | aanwezig |

## 2. Wat ontbreekt op GitHub

- **De matrix van end-to-endtests `TEST_INFRA.md` (volgens verslagen 218 scenario's, meer dan 350 kB) staat niet op GitHub.** Niet in de tak, niet in samenvoegverzoek nr. 215, in geen enkel bestand. Waarschijnlijk is ze achtergebleven op de machine van de vorige assistent, die niet meer bereikbaar is. De inhoud wordt hier **niet nagemaakt of verzonnen**. De end-to-endtests van mijlpaal 7 moeten opnieuw worden opgesteld volgens paragraaf 8.2 van het plan.
- Ook de verslagen van de onafhankelijke controleurs (`GATE_STATUS.md`, `progress.md`) ontbreken.
- De in de verslagen genoemde migratieruns op PostgreSQL 18.7 zijn niet met logboeken in de opslagplaats vastgelegd. Grok Bot heeft ze deels herhaald op PostgreSQL 17.12, zie paragraaf 4.5. Op PostgreSQL 18 is nog niet opnieuw gedraaid.

## 3. Wie deed wat

- **antigravity** (Google Antigravity): fase 0 en mijlpaal 1, commits hierboven. Het werk stopte door een uitgeput tegoed.
- **Grok Bot** (vanaf 30.11.2026): controle van de stand, dit document, mijlpaal 2 in kleine delen. Elk deel gaat meteen naar GitHub.

## 4. Mijlpaal 2 — voortgang

| Deel | Bestanden | Stand |
|---|---|---|
| 2.1 IDNA 2008-kern | `shared/domein-idna.ts`, `tests/eenheid/domein-001-idna.test.ts` | klaar, 81/81 controles geslaagd |
| 2.2 Model van modi A/B/C | `shared/eigen-domeinen-model.ts`, `tests/eenheid/domein-001-model.test.ts` | klaar, 38/38 controles geslaagd |
| 2.3 Toegangspoort | `server/platform/eigen-domein-poort.ts`, `server/start.ts`, `tests/eenheid/domein-001-poort.test.ts` | klaar achter de vlag, 38/38 controles geslaagd |
| 2.4 Routering in de client | `public/canonical-service.js`, `index.html`, `public/__domein-kaart.js`, `server/platform/onbekend-pad.ts`, `tests/eenheid/domein-001-canoniek.test.ts` | klaar, 33/33 controles geslaagd |
| 2.5 Domeinkaart met `LISTEN/NOTIFY` | `server/platform/eigen-domein-lader.ts`, `server/start.ts`, `tests/eenheid/domein-001-lader.test.ts` | klaar achter de vlag, 18/18 controles geslaagd (ook op een echte database) |
| 2.6 Uitrol | `backend/eigen-domein-controle.ts`, `cron.json`, `deploy/mijn-ruimte-domein-controle.timer`, `tests/eenheid/domein-001-controle.test.ts` — klaar, 21/21; `deploy/installeer-app.sh` (Caddy) — **nog niet begonnen** | gedeeltelijk |

### 4.1. Deel 2.1 — wat gedaan en gecontroleerd is

- Module `shared/domein-idna.ts`: normalisatie NFC, kleine letters, ideografische punten, eigen Punycode-omzetter in twee richtingen (RFC 3492), weigering `DOMEIN_GEMENGD_SCHRIFT` met posities van verdachte tekens, verbod op `tarasevych.com`, EAI-e-mailadres met SMTPUTF8-vlag.
- Gecontroleerd: `node scripts/eenheidstests.mjs domein-001-idna.test.ts` — 81/81. Referentie is de ingebouwde Node-functie `url.domainToASCII`.
- Gecontroleerd: `node scripts/klant-servergrens-controle.mjs` — in orde; aparte strikte typecontrole van de module — zonder fouten.
- Grens: de volledige UTS #46-tabellen zijn niet ingebouwd. Alleen letters, tekens, cijfers en koppelteken mogen, dus de module is strenger dan UTS #46.
- Onnauwkeurigheid in het plan: paragraaf 8.2 noemde voor «пошта» de waarde `xn--80a1acny`. Juist is `xn--80a1acn3a`, de test controleert precies die waarde. Het plan is aan het begin van mijlpaal 3 verbeterd.
- De module is nog nergens aangesloten. `shared/app-domein.ts` en `backend/mail-afzender-bronnen.ts` zijn nog niet gewijzigd.

### 4.2. Deel 2.2 — wat gedaan en gecontroleerd is

- Module `shared/eigen-domeinen-model.ts`: kant-en-klare taalsets `uk` en `nl` (subdomeinen van diensten en woorden voor tabbladen), opbouw van de kaart `bouwDomeinKaart` uit rijen van `app.eigen_domeinen` en `app.eigen_domein_routes`, herkenning van een adres `herkenAdres` voor de modi A, B en C, terugweg `adresVoor`, veilige body van `/__domein-kaart.js` (`domeinKaartScript`).
- Afspraak: `tab_aliassen` in de database heeft de vorm `{ tabblad-id: eigen woord }`, bijvoorbeeld `{ "inbox": "головні" }`. De migratie legt dat niet vast, dus de afspraak geldt vanuit deze module.
- De Nederlandse `TAB_SLUG`-segmenten blijven geldige synoniemen. De test haalt ze rechtstreeks uit `public/canonical-service.js`, zonder kopie.
- Gecontroleerd: `node scripts/eenheidstests.mjs domein-001-model.test.ts` — 38/38; aparte strikte typecontrole van de module — zonder fouten.
- De woorden in de sets zijn een voorstel. De eigenaar moet de definitieve woorden goedkeuren.
- De module is nog nergens aangesloten.

### 4.3. Deel 2.3 — wat gedaan en gecontroleerd is

- Module `server/platform/eigen-domein-poort.ts`: geheugenregister van actieve domeinen (`EigenDomeinRegister`), limiet op nieuwe hosts (`UitgifteLimiet`: 10 per uur per gebruiker, 60 per server), beslissing `tlsToestaanBeslissing`, beleidstekst `mtaStsBeleid` (RFC 8461, zonder doorverwijzing), antwoorden `eigenDomeinAntwoord` en `standaardKaartAntwoord`.
- `tls-toestaan` laat alleen een socket vanaf 127.0.0.1, ::1 of ::ffff:127.0.0.1 door (een leeg adres telt niet), zonder tunnelkoppen `cf-connecting-ip`, `cf-ray`, `x-forwarded-for`, `cf-ipcountry`, `cdn-loop`, met `Host` 127.0.0.1:8080 of localhost:8080, en alleen voor een host van een actief domein met bevestigde TXT.
- `server/start.ts`: drie kleine invoegingen. Het pad `tls-toestaan` wordt alleen met de vlag aan onderschept. Een eigen domein krijgt alleen `mta-sts.txt` en `/__domein-kaart.js`, al het andere krijgt zoals voorheen 421. Op `*.tarasevych.com` levert `/__domein-kaart.js` een leeg commentaar `/* standaard */`.
- De vlag in `server/start.ts` staat voorlopig altijd uit (`eigenDomeinenVlagAan = false`). Het register blijft leeg tot deel 2.5 de database leest. Op de productieserver verandert dus niets, behalve het nieuwe pad `/__domein-kaart.js` met een leeg commentaar.
- Gecontroleerd: `domein-001-poort.test.ts` — 38/38; `npm run typecheck:server` — zonder fouten; `node scripts/build-server.mjs` — bundel gebouwd; bewakers `kaart-controle`, `stap-op-register-controle`, `meldingen-register-controle`, `plaatsing-controle`, `hulp-vraagtekens-controle`, `l002-audit`, `klant-servergrens-controle` — zonder fouten.
- Bestaande eenheidstests die `server/start.ts` lezen en geen database nodig hebben, geven hetzelfde resultaat als op de vorige commit. Tests die een database nodig hebben (`DATABASE_URL`), zijn hier niet gedraaid.
- Nog niet gecontroleerd: een echt Caddy-verzoek naar `tls-toestaan` en een echt certificaat. Dat kan alleen op een server met Caddy.

### 4.4. Deel 2.5 — wat gedaan en gecontroleerd is

- Module `server/platform/eigen-domein-lader.ts`: leest elke minuut de algemene stand van de vlag `eigen-domeinen-v1`. Met de vlag aan leest het onder de systeemrol alleen actieve domeinen met bevestigde TXT, hun routes en MTA-STS-instellingen, zonder `dek1.`-enveloppen en zonder tokens. Een aparte verbinding luistert op het kanaal `eigen_domeinen_gewijzigd` (de triggers uit migraties 0344 en 0346 bestaan al) en herleest hoogstens eens per 250 ms. Bij een verbroken verbinding volgt na 5 s een nieuwe poging.
- Vlag uit of een leesfout: het register is leeg en de poort staat uit. Een verouderde kaart komt niet voor.
- In `server/start.ts` is `startEigenDomeinLader` toegevoegd naast `startMailUtf8TerugvalVlag`.
- Gecontroleerd: `domein-001-lader.test.ts` — 18/18. Daarvan 10 controles met nepbronnen en 8 op een echte database: vlag, alleen actieve domeinen, MTA-STS, modus B, `LISTEN`, verversen na een nieuwe route en na opschorting zonder handmatige aanroep. `npm run typecheck:server` — zonder fouten.

### 4.5. Controle van mijlpaal 1 op een echte database (Grok Bot, PostgreSQL 17.12)

- Tijdelijke database op de machine van Grok Bot, superuser, zonder aparte rollen. `node dist-server/migrate.mjs` draaide alle migraties `0001`–`0346` zonder fouten, een tweede run meldde «niets te doen». Het opnieuw uitvoeren van `0343`–`0346` en `rechten.sql` op het bestaande schema gaf geen fouten, dus ze zijn herhaalbaar.
- De vlag `eigen-domeinen-v1` staat na de migraties uit (`aan = false`).
- `sleutelkluis-20261020.test.ts` — 63/63, `account-wissen-20261026.test.ts` — 30/30.
- `beveiliging-schakelaars.test.ts` — 77/78. De enige mislukking: in de tijdelijke database ontbreekt de rol `mijnruimte_app`. Dat ligt aan de testomgeving, niet aan de code.
- Niet gecontroleerd: rij-isolatie onder de rol `mijnruimte_app` (een superuser omzeilt die) en PostgreSQL 18.

### 4.6. Deel 2.4 — wat gedaan en gecontroleerd is

- `index.html`: vóór `canonical-service.js` staat nu `<script src="./__domein-kaart.js"></script>`. Het bestand `public/__domein-kaart.js` bevat alleen `/* standaard */`, dus in de bundel en op `*.tarasevych.com` is de kaart leeg.
- `public/canonical-service.js`: als `window.__TSV_DOMEIN_KAART__` bestaat en de host in de kaart staat, bepaalt `resolve()` dienst en tabblad met de kaart (`resolveEigen`, dezelfde regels als `herkenAdres`), geeft `eigenDomein: true` en `production: false` terug, en volgt er geen doorverwijzing. Zonder kaart loopt de code langs de oude weg.
- `server/platform/onbekend-pad.ts`: de nieuwe functie `onbekendEigenDomeinPad` geeft een echte 404 voor onbekende adressen op een eigen domein, met dezelfde regels. Zolang eigen domeinen tot mijlpaal 3 een 421 krijgen, wordt ze nog nergens aangeroepen.
- Gecontroleerd: `domein-001-canoniek.test.ts` — 33/33. De test vergelijkt de browserbeslissing, `herkenAdres` en de server-404 voor de modi A en B en de set `nl`. Ook controleert hij dat het systeemdomein zonder kaart hetzelfde gedrag houdt.
- Gecontroleerd: 111 bestaande eenheidstests die `canonical-service.js`, `index.html` of `onbekend-pad.ts` lezen, zijn zonder database hier en op de vorige commit gedraaid. Er zijn geen nieuwe mislukkingen. Verschillen zitten alleen in willekeurige tijdelijke paden en in meer controles waar de map `dist` al bestaat. De mislukking in `ui-audit-g` (punt 8c) bestond al.
- Gecontroleerd: alle stappen van `npm run build` een voor een (bewakers, `vite build`, `huis-maquette`, `tech-bundels-controle`, `bouw-extensie`, `build:server`) — zonder fouten.
- Kosten voor de productiesite na installatie: één klein extra verzoek `/__domein-kaart.js` in de kop van de pagina, met een uur cache.

### 4.7. Deel 2.6 — wat gedaan is en wat niet

- Gedaan: `backend/eigen-domein-controle.ts`, achtergrondcontrole van het record `_mijnruimte-bevestiging.<domein>`. Een domein in `wacht_op_txt` met het juiste token wordt `actief` en krijgt `txt_bevestigd_op = now()` en `tls_status = 'gereed_voor_uitgifte'`. De databasemelding ververst de poort meteen. Verdwijnt het token bij een actief domein, dan wordt het domein niet uitgeschakeld, alleen `tls_laatste_fout = 'TXT_ONTBREEKT'` wordt gezet. Een DNS-storing verandert niets. Tokens komen niet in logboeken of antwoorden.
- Gedaan: taak `eigen-domein-controle` in `cron.json` elke tien minuten en `deploy/mijn-ruimte-domein-controle.timer`. De timer start het bestaande sjabloon `mijn-ruimte-cron@.service`, dat al `RestrictSUIDSGID=no` heeft (B-009). Een aparte `mijn-ruimte-domein-controle.service` zoals in het plan is niet gemaakt, omdat het sjabloon hetzelfde doet.
- De timer wordt bij een gewone installatie gekopieerd maar **niet ingeschakeld**, want hij staat niet in `TIMERS`. Inschakelen kan alleen met akkoord van de eigenaar: `systemctl enable --now mijn-ruimte-domein-controle.timer`. Zonder vlag doet de taak niets.
- Gecontroleerd: `domein-001-controle.test.ts` — 21/21, waarvan 2 controles op een echte database; DNS is in de test nep. `node dist-server/cron.mjs eigen-domein-controle` gaf op de tijdelijke database `VLAG_UIT`. `diagnostiek-account.test.ts` — 44/44, `site-001-backups.test.ts` — 6/6.
- **Niet gedaan:** de subopdracht `eigen-domeinen-inrichten` in `deploy/installeer-app.sh` voor Caddy (`on_demand_tls { ask … }`, routes `:80`/`:443`, kop `X-MijnRuimte-Direct-Ip`). Hier is geen Caddy, dus controle is onmogelijk. Bovendien wijzigt dit het productie-installatiescript, dus dat gebeurt beter als aparte stap met een controle op een testmachine met Caddy 2.11.

## 4A. Mijlpaal 3 — voortgang

| Deel | Bestanden | Stand |
|---|---|---|
| 3.1 Zuivere aanmeldkern: PKCE, ondertekende cookie `__Host-tsv_domein_pkce`, eenmalig kaartje, cookie `__Secure-tsv_eigen_sessie` | `backend/eigen-domein-aanmelden.ts`, `tests/eenheid/domein-001-aanmelden.test.ts` | klaar, 43/43 |
| 3.2 Kaartje op `id.tarasevych.com`, inwisselen op het eigen domein, sessie met dezelfde `grantId`, pad 404/421 in `server/start.ts` | `backend/eigen-domein-aanmelden.ts`, `backend/index.ts`, `backend/agent-namens.ts`, `shared/beheer-journaal.ts`, `server/platform/eigen-domein-poort.ts`, `server/start.ts`, `tests/eenheid/domein-001-aanmelden-wissel.test.ts` | klaar achter de vlag, 48/48 |
| 3.3 Directe passkey voor de `rp.id` van het eigen domein met envelop `omslag1.` in `Sleutelkluis` | `backend/eigen-domein-sleutel.ts`, `server/start.ts`, `tests/eenheid/domein-001-sleutel.test.ts` | serverdeel klaar achter de vlag, 32/32; clientdeel — 3.6; envelop voor een nieuwe directe passkey — open besluit (4A.6) |
| 3.4 Bevestiging van de aanmelding op `id.tarasevych.com/toegang?domein_overdracht=…` | `src/domeinen/eigen-domein-overdracht.ts`, `src/domeinen/EigenDomeinOverdracht.tsx`, `src/App.tsx`, `tests/eenheid/domein-001-overdracht.test.ts` | klaar, 24/24; niet in een echte browser gecontroleerd |
| 3.5 De app op een eigen domein in plaats van 421: brug `/api/*`, eigen-domeinsessie in `ownerRequireAnchor`, «afmelden» | `backend/eigen-domein-brug.ts`, `backend/index.ts`, `server/start.ts`, `backend/eigen-domein-aanmelden.ts`, `tests/eenheid/domein-001-brug.test.ts` | serverdeel klaar achter de vlag, 48/48 |
| 3.6 Client: de knop «Aanmelden» op het eigen domein, aanmelden en toevoegen van een directe passkey uit 3.3, filter op `rp_id` op de pagina's van `tarasevych.com` | `src/domeinen/eigen-domein-client.ts`, `src/domeinen/EigenDomeinAanmelden.tsx`, `src/App.tsx`, `backend/toegangssleutels.ts`, `backend/toegang-routes.ts`, `backend/extensie-ontgrendeling.ts`, `backend/sleutelkluis-routes.ts`, `backend/aanmelden-methoden.ts`, `backend/telegram-aanmelden/*.ts`, `tests/eenheid/domein-001-eigen-client.test.ts` | klaar achter de vlag, 23/23; niet in een echte browser gecontroleerd |

- Plan verbeterd: in paragraaf 3 en 8.2 van beide planbestanden staat het label «пошта» nu juist als `xn--80a1acn3a`.

### 4A.1. Deel 3.1 — wat gedaan en gecontroleerd is

- `backend/eigen-domein-aanmelden.ts`, alleen zuivere functies zonder database. PKCE volgens RFC 7636 (S256), `code_verifier` 32 bytes, `state` 16 bytes.
- Cookie `__Host-tsv_domein_pkce` (10 min, `HttpOnly; Secure; SameSite=Lax; Path=/`, zonder `Domain`) bevat het pakket `v1.<inhoud>.<handtekening>` met HMAC-SHA-256. De sleutel komt uit `EIGEN_DOMEIN_PKCE_SLEUTEL_V1` of wordt afgeleid van de bestaande `TOTP_ENCRYPTION_KEY_V1`; zonder sleutel geen aanmelding op een eigen domein. Er staan geen sleutels in de repository.
- Cookie `__Secure-tsv_eigen_sessie`: in modus A met `Domain=<basis in Punycode>`, in modus B en C zonder `Domain`. `Domain=tarasevych.com` is onmogelijk.
- Het terugkeerpad na aanmelding is alleen een relatief pad op dezelfde host (geen `//`, geen `/api/`).
- Controle van een ingewisseld kaartje: host, `state`, `SHA256(code_verifier) = code_challenge`, hash van `User-Agent`; alle vergelijkingen in constante tijd.
- Gecontroleerd: `domein-001-aanmelden.test.ts` — 43/43, waaronder de referentiewaarde uit RFC 7636, bijlage B. Bouwwachters, `tsc -p tsconfig.server.json` en `orch controleer` — in orde.

### 4A.2. Deel 3.2 — wat gedaan en gecontroleerd is

- `POST /api/owner/domeinen/aanmelden/kaartje` (alleen een sessie van de dienst `identity`, dus `id.tarasevych.com`, alleen een goedgekeurd account, alleen met de vlag aan): een kaartje gaat alleen naar de eigenaar van een actief domein met bevestigde TXT en alleen voor een host uit de kaart van dat domein. De database bewaart alleen de SHA-256 van het kaartje, geldig 60 s, hooguit 10 kaartjes per minuut per persoon. Antwoord: het adres `https://<eigen-domein>/api/owner/domeinen/aanmelden/wissel?kaartje=…&state=…`.
- Een AI-agent kan geen kaartje vragen: het pad `/api/owner/domeinen/aanmelden/` staat nu in `AGENT_VERBODEN` in `backend/agent-namens.ts`.
- Op het eigen domein (`server/start.ts`, alleen met de vlag aan en alleen voor een host uit de kaart): `GET …/start` — PKCE en doorsturing 303 naar `id.tarasevych.com/toegang`; `GET …/wissel` — atomisch inwisselen (`UPDATE … WHERE gebruikt_op IS NULL AND verloopt_op > now() RETURNING`), controle van PKCE, `state`, host, `User-Agent`, eigenaar van het domein, accountstatus en «overal afmelden»; `GET …/status`; `POST …/uit` alleen met de `Origin` van dezelfde host. Snelheidsbegrenzing — hetzelfde mechanisme als voor `/api/` op het systeemdomein.
- De sessie komt in `owner_service_sessions_v1` met `scope = 'eigen_domein'` en dezelfde `grantId`. Daardoor sluiten `grantsIntrekkenMetSessie` («afmelden» met browser vergeten) en een hogere `revocationEpoch` («overal afmelden») ook de sessie op het eigen domein. Een sessie van het eigen domein geldt niet op `*.tarasevych.com`, want `ownerRequireAnchor` aanvaardt alleen `scope = 'ecosystem'`.
- Pad 404/421: op het eigen domein geeft de rest van `/api/` 404 JSON `EIGEN_DOMEIN_PAD_ONBEKEND`; een onbekend app-pad geeft 404 via `onbekendEigenDomeinPad`; bekende app-paden geven voorlopig 421; vlag uit — alles als vroeger (421).
- Logboekcodes `owner.domein.aanmelden.kaartje`, `.gewisseld`, `.geweigerd`, `.afgemeld` met uk/nl-namen, categorie «Aanmeldmethoden en toegang» (`shared/beheer-journaal.ts`).
- Gecontroleerd: `domein-001-aanmelden-wissel.test.ts` — 48/48 op een tijdelijke PostgreSQL 17.12-database (36/36 zonder database). Onder meer: een ondergeschoven kaartje in een andere browser (login-CSRF), herhaald en gelijktijdig inwisselen (precies één slaagt), kaartje ouder dan 60 s, vreemde eigenaar, «overal afmelden», afmelden via dezelfde `grantId` op een echte database, een echte HTTP-server voor 303/404/421.
- Gecontroleerd: 57 bestaande tests die de gewijzigde bestanden lezen. Wat faalt, faalt evengoed op `019c3db1` (vóór mijlpaal 3); geen nieuwe fouten gevonden. Bouwwachters, `tsc`, `npm run build:server` en `orch controleer` — in orde.
- Niet gedaan in dit deel: de app wordt op het eigen domein nog niet geleverd (bekende paden — 421), dus na aanmelding toont de terugkeerpagina voorlopig 421. De bevestigingspagina op `id.tarasevych.com/toegang?domein_overdracht=…` is deel 3.4.

### 4A.3. Deel 3.3 — wat gedaan en gecontroleerd is

- `backend/eigen-domein-sleutel.ts`, alleen op het eigen domein, alleen `POST` met de `Origin` van dezelfde host:
  - `…/sleutel/opties` en `…/sleutel/registreren` — alleen met een geldige sessie op het eigen domein. `rp.id` is de basis van het domein in Punycode, `origin` is `https://<deze host>`. De sleutel komt in `app.passkeys` met `rp_id = <basis>`, hooguit 10 sleutels per domein. De browser kan meteen een envelop `omslag1.` meegeven (DEK van de ruimte `prive` onder de PRF van deze sleutel met `AANMELD_PRF_ZOUT`); de server bewaart die via de bestaande `passkeyAanmeldOmslagOpslaan` (`soort = 'passkey-aanmelden'`, `houder = passkey.id`). Een foute envelop maakt de registratie niet ongedaan, geeft alleen `omslagFout`.
  - `…/sleutel/aanmelden/opties` en `…/sleutel/aanmelden` — aanmelden zonder enige oproep naar `id.tarasevych.com`: alleen sleutels van de eigenaar van dit domein met `rp_id = <basis>`, controle van `userHandle`, handtekeningteller en accountstatus. Daarna een nieuwe sessie `__Secure-tsv_eigen_sessie` en, zoals op `tarasevych.com`, de envelop met een eenmalig token (`naPasskeyAanmelding`).
  - `…/sleutel/ontgrendelen` — de browser opende de envelop en stuurt de DEK (`aanmeldTokenGebruiken`), alleen met een geldige sessie op het eigen domein.
- Uitdagingen zijn eenmalig, in de bestaande tabel `app.aanmeld_uitdagingen` (`soort = 'passkey'`), gebonden aan de sessie (registratie) of aan domein en host (aanmelden). Geen nieuwe migraties.
- Afmelden van een sessie op het eigen domein haalt haar ook weg als houder van een open kluissleutel (`sleutelSluitenVoorHouder`).
- Logboekcodes `owner.domein.passkey.toegevoegd`, `.geweigerd`, `.aanmelden` met uk/nl-namen.
- Gecontroleerd: `domein-001-sleutel.test.ts` — 32/32 met echte WebAuthn-handtekeningen (ES256 en Ed25519 uit `tests/eenheid/hulp/nep-toegangssleutel.ts`), onder meer weigering voor `rpId tarasevych.com`, een vreemde `origin`, een vreemde sessie, een herhaalde uitdaging, een teruglopende teller, een vreemde `userHandle`; op een tijdelijke database — gelijktijdig innemen van een uitdaging, `rp_id`, grens van 10 sleutels. `domein-001-aanmelden-wissel.test.ts` nu 50/50 (lezen van de `POST`-body in `server/start.ts`).
- Niet gedaan: het clientdeel (knop «Directe passkey voor dit domein toevoegen», `navigator.credentials.create/get`, verzegelen van de DEK in `src/platform/sleutelkluis-client.ts`) — omdat de app nog niet op het eigen domein geleverd wordt. De envelop wordt alleen voor de ruimte `prive` gemaakt. Bestaande pagina's op `tarasevych.com` («Aanmeldmethoden», kluis openen) tonen sleutels van het eigen domein in de gewone lijst en tellen ze mee in de gewone grens van 10 sleutels; een filter op `rp_id` is daar nog niet toegevoegd.

### 4A.4. Deel 3.4 — wat gedaan en gecontroleerd is

- `src/domeinen/eigen-domein-overdracht.ts` (zuivere kern): leest `domein_overdracht`, `state`, `challenge` uit het adres, alleen op `id.tarasevych.com`; het domein gaat door dezelfde controle `canoniekDomein` als op de server (systeemdomeinen, IP-adressen en gemengd schrift worden geweigerd). De parameters blijven 10 min in `sessionStorage` van deze tab, zodat ze niet verloren gaan als men zich eerst op `id.tarasevych.com` moet aanmelden.
- `src/domeinen/EigenDomeinOverdracht.tsx`: modaal venster «Aanmelden op eigen domein» met de domeinnaam in Unicode (en Punycode ernaast als die verschilt), de waarschuwing «Bevestig alleen als u zelf net op «Aanmelden» op dit domein hebt geklikt» en de knoppen «Aanmelden» / «Annuleren». Pas na «Aanmelden» gaat `POST /api/owner/domeinen/aanmelden/kaartje`; de overgang is alleen toegestaan naar `https://<dezelfde host>/api/owner/domeinen/aanmelden/wissel` zonder poort. Fouten 401/410, 403, 404 (vlag uit), 429 hebben begrijpelijke teksten in uk/nl.
- `src/App.tsx`: het venster staat naast `CodewoordPoort` en `TweedeFactorPoort`; zonder de parameter `domein_overdracht` toont het niets.
- Gecontroleerd: `domein-001-overdracht.test.ts` — 24/24 (adres van `idOverdrachtUrl` en `wisselUrl` van de server heen en terug, weigering bij vervangen host, `http:`, ander pad, poort, `javascript:`, vervalste opslag). Volledige `npm run build` (alle wachters, `vite build`, `tech-bundels-controle`, serverbundel) — in orde. 20 bestaande tests die `src/App.tsx` lezen: wie faalt, faalt net zo op `019c3db1`.
- Niet gecontroleerd: een echte browser (venster na aanmelding op `id.tarasevych.com`, overgang naar het eigen domein).

### 4A.5. Deel 3.5 — de app op een eigen domein (serverdeel)

- `server/start.ts`: op een host uit de kaart (alleen met de vlag aan) geven bekende paden dezelfde app (`index.html` uit de build) met dezelfde CSP `APP_CSP` (alles alleen `'self'`, `frame-ancestors 'none'`); onbekende — 404 zoals voorheen. Vlag uit of host niet in de kaart — 421.
- `backend/eigen-domein-brug.ts` — brug voor de overige `/api/*` van een eigen domein naar de bestaande router:
  - een staatswijzigend verzoek alleen met `Origin` van deze host; anders 403;
  - zonder geldige `__Secure-tsv_eigen_sessie` — 401 `OWNER_SESSION_INVALID`, het verzoek bereikt de router niet;
  - aanmeld- en sessie-overdrachtspaden van het systeemdomein, AI-connectoren, serverbeheer, geheimen, terminal, impersonatie, interne paden en webhooks — 404;
  - toegestane diensten komen uit de kaart (modi A en C — het doel van de host; modus B op de basis — `hub` en de diensten van de paden), maar nooit `identity`, `admin`, `mcp`, `api`: aanmelden, sleutels, rechten en connectoren blijven op `*.tarasevych.com`;
  - «afmelden» in de app (`/api/owner/session/logout*`) sluit de eigen-domeinsessie en wist de cookie; «sessie vernieuwen» bevestigt alleen dat ze geldig is.
- De router krijgt twee interne koppen (`x-tsv-eigen-sessie`, `x-tsv-eigen-diensten`). `server/start.ts` wist ze bij elk binnenkomend verzoek, dus van buiten zijn ze niet te vervalsen.
- `backend/index.ts`:
  - `ownerService` aanvaardt op een eigen domein alleen een dienst uit de lijst van de brug;
  - `ownerRequireAnchor` leest in brugmodus `__Secure-tsv_eigen_sessie` en eist `scope = 'eigen_domein'` en hetzelfde sessie-id;
  - `ownerFindSession` onderscheidt sessies op het veld `eigenDomeinId`: een eigen-domeinsessie geldt nooit als sessie van `*.tarasevych.com`, ook niet als men haar waarde in de cookie van het systeemdomein zet;
  - een bij het testen gevonden fout hersteld: `POST /api/owner/session/bootstrap` herschreef `scope` naar `'ecosystem'`; nu behoudt een eigen-domeinsessie `scope = 'eigen_domein'`.
- `GET …/aanmelden/status` geeft nu ook `directeSleutels` (hoeveel directe passkeys dit domein heeft).
- Gecontroleerd: `domein-001-brug.test.ts` — 48/48. Deel A — nepbronnen; deel B — echte PostgreSQL 17.12-database en echte HTTP-server: `/` → 200 met CSP, `bootstrap` zonder sessie → 401, met eigen-domeinsessie → 200 en de juiste persoon, na `bootstrap` blijft de sessie `eigen_domein`, vervalste koppen op het systeemdomein gewist, hetzelfde token als cookie van `tarasevych.com` → geweigerd, «afmelden» → sessie in de database gesloten. `domein-001-aanmelden-wissel.test.ts` — 51/51 (bijgewerkt voor de brug).
- Niet gecontroleerd: een echte browser; de stroom `GET /api/owner/stroom` (open verbinding) is op een eigen domein niet aangesloten; het venster «toegang bevestigen» (passkey van `tarasevych.com`) werkt op een eigen domein niet, dus acties met sterke bevestiging zijn daar niet beschikbaar.

### 4A.6. Deel 3.6 — client op het eigen domein en filter op `rp_id`

- `src/domeinen/EigenDomeinAanmelden.tsx` (alleen op een eigen domein, waar `window.__TSV_DOMEIN_KAART__` bestaat):
  - zonder sessie — venster «Aanmelden · <domein>» met de knop «Aanmelden via id.tarasevych.com» → `GET /api/owner/domeinen/aanmelden/start?terug=<huidig pad>`; als het domein al directe passkeys heeft, ook «Aanmelden met een passkey van dit domein»;
  - na aanmelden via `id.tarasevych.com`, als er nog geen directe passkey is, eenmalig het aanbod «Directe passkey voor dit domein» («Passkey toevoegen» / «Niet nu»).
- `src/domeinen/eigen-domein-client.ts`: het adres van de knop «Aanmelden» (terugkeer alleen naar een relatief pad op deze host, geen `//`, geen `/api/`); een sleutel aanmaken met `rp.id` = basis van het domein en PRF-zout; aanmelden met een directe passkey zonder `id.tarasevych.com` en de kluis openen uit de envelop (`kekUitPrf` → `omslagOpenen` → `…/sleutel/ontgrendelen`).
- Filter op `rp_id`: alle algemene lees- en telvragen op `app.passkeys` voor de pagina's van `tarasevych.com` (aanmeldmethoden, sleutelkluis, browserextensie, aanmelden met passkey, Telegram-regels) hebben nu `rp_id = 'tarasevych.com'`. Directe passkeys van eigen domeinen verschijnen niet in de algemene lijst, tellen niet mee voor de algemene grens van 10 en doen niet mee bij aanmelden op `tarasevych.com`.
- Gecontroleerd: `domein-001-eigen-client.test.ts` — 23/23 (kaart, beveiliging van het terugkeeradres, omzetten van de aanmaakopties, envelop openen met echte WebCrypto, vorm van de verzoeken bij aanmelden met een directe passkey, controle van alle gewijzigde vragen op het `rp_id`-filter); `domein-001-brug.test.ts` controleert op de echte tabel dat de algemene telling alleen de sleutel van het systeemdomein ziet en dat `status` de directe sleutels van het domein toont. Volledige `npm run build` — in orde.
- Niet gedaan: de envelop `omslag1.` voor een nieuwe directe passkey. De AAD bevat het sleutel-id, dat pas na de registratie bekend is, en de `DEK` zelf wordt op `tarasevych.com` alleen na een sterke bevestiging (`sterk`) uitgegeven, die er op een eigen domein niet is. Er is een apart besluit nodig over een veilige bevestiging van de `DEK`-uitgifte op een eigen domein; tot dan werkt aanmelden met een directe passkey en opent de kluis op de gewone manier.

## 4B. Mijlpaal 4 — voortgang

| Deel | Bestanden | Stand |
|---|---|---|
| 4.1 Eén DNS-poort: recordmodel, verschil alleen voor eigen paren, grens van 0 euro, pijplijn «lezen → momentopname → toepassen → controle», handmatige modus `BIND` | `backend/dns-aanbieders/poort.ts`, `backend/dns-aanbieders/bind.ts`, `tests/eenheid/domein-001-dns-poort.test.ts` | klaar, 60/60; nog niet aan routes en database gekoppeld |
| 4.2 Kosteloze domeincontrole: DNS (`NS`/`SOA`), dan RDAP van het officiële register uit IANA; `rdap.hostmaster.ua`, `.dp.ua`, gespiegelde reservering `.kyiv.ua`/`.kiev.ua`, `.укр` alleen via DNS | `backend/domein-rdap.ts`, `tests/eenheid/domein-001-rdap-ua-ukr.test.ts` | klaar, 26/26; nog niet aan routes gekoppeld |
| 4.3a Grens voor zone-momentopnamen (migratie 0347), routes `dns/{plan,toepassen,herstel,bind,momentopnamen}` en `beschikbaarheid` met frequentiegrenzen en journaal | `migrations/0347_eigen_domein_dns_momentopnamen_grens.sql`, `backend/eigen-domein-dns.ts`, `backend/eigen-domein-dns-bronnen.ts`, `backend/index.ts`, `backend/eigen-domein-brug.ts`, `shared/beheer-journaal.ts`, `tests/eenheid/domein-001-dns-routes.test.ts` | klaar achter de vlag, 38/38 |
| 4.3b Adapters `desec` en `cloudflare`, sleutels alleen uit de envelop `dek1.` | `backend/dns-aanbieders/desec.ts`, `backend/dns-aanbieders/cloudflare.ts`, `backend/dns-aanbieders/http.ts`, `backend/eigen-domein-dns-bronnen.ts`, `backend/eigen-domein-dns.ts`, `tests/eenheid/domein-001-dns-desec-cloudflare.test.ts` | klaar achter de vlag, 46/46; geen echte verzoeken aan aanbieders |
| 4.3c Beeldmerken van DNS-aanbieders in `src/merk/` | `scripts/merk-officieel-maken.mjs`, `src/merk/officieel/{namecheap,porkbun}.svg`, `src/merk/officieel/HERKOMST.json`, `src/merk/merk-officieel.ts`, `src/merk/officieel-sleutels.ts`, `src/merk/merk-galerij.ts`, `shared/dns-aanbieders-merk.ts`, `tests/eenheid/domein-001-dns-merk.test.ts` | 6 van 10 met een echt beeldmerk, 30/30; 4 — open besluit |
| 4.4 Adapters `hetzner` en `digitalocean` | `backend/dns-aanbieders/hetzner.ts`, `backend/dns-aanbieders/digitalocean.ts`, `backend/dns-aanbieders/desec.ts`, `backend/eigen-domein-dns-bronnen.ts`, `tests/eenheid/domein-001-dns-hetzner-digitalocean.test.ts` | 45/45, geen echte verzoeken |
| 4.5 Adapters `porkbun` en `transip` | `backend/dns-aanbieders/porkbun.ts`, `backend/dns-aanbieders/transip.ts`, `backend/eigen-domein-dns-bronnen.ts`, `tests/eenheid/domein-001-dns-porkbun-transip.test.ts` | 42/42, geen echte verzoeken |
| 4.6 Adapters `ovh` en `namecheap` | `backend/dns-aanbieders/ovh.ts`, `backend/dns-aanbieders/namecheap.ts`, `backend/dns-aanbieders/http.ts`, `backend/eigen-domein-dns-bronnen.ts`, `tests/eenheid/domein-001-dns-ovh-namecheap.test.ts` | 42/42, geen echte verzoeken |
| 4.7 Adapter `admtools` en modus `nicua` | `backend/dns-aanbieders/admtools.ts`, `backend/dns-aanbieders/nicua.ts`, `backend/eigen-domein-dns-bronnen.ts`, `backend/eigen-domein-dns.ts`, `tests/eenheid/domein-001-dns-admtools-nicua.test.ts` | 38/38; alle 10 aanbieders hebben een adapter |
| 4.8 Routes voor de koppeling met een DNS-aanbieder | `backend/eigen-domein-dns-koppeling.ts`, `backend/eigen-domein-dns-bronnen.ts`, `backend/eigen-domein-dns.ts`, `backend/index.ts`, `shared/beheer-journaal.ts`, `tests/eenheid/domein-001-dns-koppeling.test.ts` | 50/50, deel B op de echte database |
| 4.8b Volledige build en brede vergelijking van de tests | `npm run build`, 216 eenheidstests | build in orde; 160 groen, 56 rood — dezelfde als op de basis `7182b649` |
| 4.9a Client van de interface, domeinlijst, gedeelde velden | `src/domeinen/eigen-domein-dns-client.ts`, `POST /api/owner/domeinen/lijst`, `shared/dns-koppeling-velden.ts` | `4bab2473`; 49/49 |
| 4.9b Pagina DNS en koppeling achter de vlag | `EigenDomeinenDns.tsx`, `DnsDomeinPaneel.tsx`, `eigen-domeinen.css`, tabblad `identity/domeinen` | `344e7fa1`; 19/19 |
| 4.9c Schermbeelden op maquettegegevens | `scripts/domein-beelden/`, 24 PNG in `docs/domeinen/beelden/` | `d007c9b0`; alle controles bij het maken in orde |
| 4.9d Volledige build en brede vergelijking | `npm run build`, 218 eenheidstests | build in orde; 162 groen, 56 rood |
| 4.10a Live standen, favicon, subdomeinen (server) | `backend/eigen-domein-stand.ts`, `/api/owner/domeinen/{status,favicon,subdomein}` | `852a3f2c`, `3c3605d8`; 64/64 |
| 4.10b Hulpkaart, subdomeinboom, standknoppen, kant-en-klare records | `InfoTip` (kaart), `DomeinHulp.tsx`, `DomeinBoom.tsx`, `eigen-domein-stand-client.ts` | `428ae9af`; 40/40 |
| 4.10c Beelden in alle paletten, gedrag van de hulp gecontroleerd | `scripts/domein-beelden/`, 64 PNG | `204ce394`; alle controles bij het maken in orde |
| 4.10d Volledige build en brede vergelijking | `NODE_ENV=production npm run build`, 231 eenheidstests | build in orde; 175 groen, 56 rood |
| 4.11a Prototype van de eigenaar en verschillenlijst | `docs/domeinen/ontwerp/` | `0942b4e3` |
| 4.11b Nieuwe paginaopbouw, recordtabel, standen in woorden | `EigenDomeinenDns.tsx`, `DnsRecords.tsx`, `DomeinBoom.tsx`, `eigen-domeinen.css` | `0b825d3c`; 38/38 |
| 4.11c Browsercontrole, beelden, vergelijking, build | 109 weergaven, 88 PNG, 232 eenheidstests | `81ea5829`; build in orde; 176 groen, 56 rood |

### 4B.1. Deel 4.1 — één DNS-poort en handmatige modus `BIND`

- `backend/dns-aanbieders/poort.ts`:
  - één recordvorm voor alle aanbieders (`A`, `AAAA`, `CNAME`, `MX`, `TXT`, `SRV`, `CAA`, `NS`): naam altijd volledig, in kleine letters, cyrillisch in punycode (`пошта.укр` → `xn--80a1acn3a.xn--j1amh`), zonder eindpunt; naam buiten de zone — geweigerd; TTL van 60 tot 86400;
  - TXT langer dan 255 octetten wordt in stukken verdeeld zonder een teken te breken (cyrillisch — twee octetten);
  - `berekenPlan` raakt alleen de paren (naam, type) die de app beheert: andermans `MX`, `SPF` en andere records blijven staan; `herstelPlan` zet de zone terug naar de momentopname;
  - grens van 0 euro: voor elk van de 10 aanbieders (`cloudflare`, `desec`, `hetzner`, `transip`, `porkbun`, `namecheap`, `ovh`, `digitalocean`, `admtools`, `nicua`) een toegestane lijst van host, methoden en paden alleen voor zonerecords; daarnaast is alles verboden wat lijkt op registreren, verlengen, verhuizen, bestellen, facturen, certificaten of servers. De weigering `BETAALDE_ACTIE_GEBLOKKEERD` komt vóór elk netwerkverzoek (`veiligDnsVerzoek`). Voor `nicua` is de lijst voorlopig leeg, tot de paden van de API gecontroleerd zijn;
  - `voerPlanUit` — één pijplijn: zone lezen → verschil → momentopname vóór de eerste schrijfactie (zonder momentopname — `DNS_MOMENTOPNAME_MISLUKT`, niets geschreven) → toepassen → opnieuw lezen en controleren; de modus «alleen bekijken» schrijft niets.
- `backend/dns-aanbieders/bind.ts` — handmatige modus voor elke registrar: zonebestand volgens RFC 1035 (`$ORIGIN`, `$TTL`, haakjes over meerdere regels, commentaar, aanhalingstekens, geërfde naam, relatieve doelen aangevuld met `$ORIGIN`; `SOA`, `$INCLUDE` en records buiten de zone worden overgeslagen), kopieerkaarten (naam relatief aan de zone, type, waarde, TTL, prioriteit) en `HandmatigeAanbieder` voor dezelfde pijplijn: na het toepassen wacht de controle tot de mens de records heeft ingevoerd.
- Gecontroleerd: `domein-001-dns-poort.test.ts` — 60/60 (namen en punycode, TXT, verschil zonder andermans paren, herstel, 23 controles van de grens van 0 euro waarbij een verboden verzoek het netwerk niet bereikt, volgorde van de pijplijn, stoppen zonder momentopname, modus «alleen bekijken», controle na toepassen, `BIND`-bestand «maken → lezen», handgeschreven bestand met haakjes en commentaar, kaarten).
- Niet gedaan: tabel voor momentopnamen in de database, routes, koppelingen met aanbieders en controle van hun API-paden op echte accounts; er is geen enkel verzoek naar een echte aanbieder gedaan.

### 4B.2. Deel 4.2 — beschikbaarheidscontrole (DNS + RDAP)

- `backend/domein-rdap.ts`, `controleerBeschikbaarheid`:
  1) DNS: `NS` of `SOA` aanwezig — «bezet», geen RDAP-verzoek;
  2) anders — de registerserver uit de IANA-tabel `https://data.iana.org/rdap/dns.json` (24 uur in geheugen, langste passende zone) en het verzoek `…/domain/<ASCII-naam>` zonder andere gegevens;
  3) hoogstens 3 doorverwijzingen, alleen naar HTTPS; netwerk alleen via `pinnedFetch` (geen privé-adressen).
- Standen: `bezet`, `vrij`, `gereserveerd`, `onbekend`, `niet_ondersteund`. Een storing van netwerk, DNS of register geeft nooit «vrij».
- De vormen van de antwoorden zijn op 30.11.2026 gecontroleerd met alleen-lezen-verzoeken aan de openbare `data.iana.org` en `rdap.hostmaster.ua`, en ze wijken af van de aannames in het plan:
  - de gespiegelde reservering `.kyiv.ua`/`.kiev.ua` komt met HTTP 200 (niet 404) en `errorCode: 404` in het lichaam met de beschrijving «Domain name reserved for registrant …» — de duiding kijkt naar het lichaam, niet alleen naar de code;
  - `.dp.ua` — doorverwijzing 302 naar `rdap.dp.ua`, daarna een gewoon antwoord;
  - de IANA-tabel bevat `.ua`, `.nl`, `.com`, `.org`, maar niet `.укр` (`xn--j1amh`), `.be`, `.de`, `.eu`: daarvoor alleen DNS, en zonder `NS` is de uitslag «onbekend» (`GEEN_RDAP_VOOR_ZONE`). Een opvraging bij `whois.dotukr.com` (poort 43) is niet gedaan.
- Gecontroleerd: `domein-001-rdap-ua-ukr.test.ts` — 26/26 op geanonimiseerde vormen van echte antwoorden (IANA-tabel, langste overeenkomst, DNS eerst, vrij `.com.ua`, reservering `.kyiv.ua`, DNS-storing bij bekend register, `.dp.ua` via 302, weigering van doorverwijzing naar `http`, doorverwijzingslus, 501, onbereikbaar register, `.укр` in cyrillisch, `.be` met DNS-storing, geheugen van 24 uur, ongeldige invoer zonder netwerk). De live-modus `DOMEIN_001_LIVE=1` kan in deze omgeving niet slagen: de DNS van de zandbak geeft het adres `198.18.0.1`, en `pinnedFetch` weigert dat terecht als privé-adres.
- Niet gedaan: route, frequentiegrens, journaalregel `owner.domein.rdap.gecontroleerd`, venster in `src/domeinen/`.

### 4B.3. Deel 4.3a — zone-momentopnamen, DNS-routes en domeincontrole
- `migrations/0347_eigen_domein_dns_momentopnamen_grens.sql` (herhaalbaar): kolom `volgnr` voor een vaste volgorde en een trigger na invoegen die per domein hoogstens `max_momentopnamen_per_domein` (standaard 20) nieuwste momentopnamen bewaart. De functie is `SECURITY DEFINER` met een vaste `search_path`: de app-rol leest de quotatabel niet, maar de grens geldt evengoed. De migratie is uitgevoerd met de echte runner `dist-server/migrate.mjs`.
- `backend/eigen-domein-dns.ts` — routes `POST /api/owner/domeinen/dns/{plan,toepassen,herstel,bind,momentopnamen}` en `POST /api/owner/domeinen/beschikbaarheid`:
  - vlag uit — 404 nog vóór de sterke bevestiging;
  - alleen het systeemdomein: een sessie van een eigen domein — 404, en de brug `eigen-domein-brug.ts` laat deze paden op een eigen domein niet door; alleen de diensten `identity`, `hub`, `admin`;
  - «Toepassen» en «Terugzetten» — met sterke bevestiging (`sterkeStapOpVereist`) en alleen met de precieze samenvatting van het verschil dat de mens zag (`verwacht`), anders 409 `DNS_PLAN_VEROUDERD` met het actuele verschil;
  - een momentopname vóór elke schrijfactie (`voor_wijziging`, `herstel`); zonder momentopname — 500 en niets geschreven;
  - zonder koppeling — handmatige modus: de zone komt uit de laatste momentopname en het antwoord bevat kopieerkaarten; een koppeling zonder adapter — 501 `DNS_AANBIEDER_NIET_BESCHIKBAAR`;
  - `bind`: «uitvoer» geeft het zonebestand, «invoer» bewaart alleen een momentopname `bind_import` en toont het verschil, schrijft niets;
  - frequentiegrenzen per mens: bekijken 60 per 10 minuten, schrijven 10 per 10 minuten, domeincontrole 20 per 10 minuten;
  - journaal: `owner.domein.dns.toegepast`, `owner.domein.dns.hersteld`, `owner.domein.dns.bind_gelezen`, `owner.domein.rdap.gecontroleerd` (categorie «Technisch profiel») — alleen codes, tellers en de ASCII-domeinnaam, geen recordwaarden.
- `backend/eigen-domein-dns-bronnen.ts`: echte bronnen onder `inDomeinRuimte` (FORCE RLS per mens en ruimte). De test vond en herstelde een fout: de ruimte van het domein kwam uit de lus in plaats van uit de rij, waardoor een momentopname voor een domein in de ruimte «technisch» niet werd opgeslagen.
- Gecontroleerd: `domein-001-dns-routes.test.ts` — 38/38. Deel A — nepbronnen: vlag uit, frequentiegrens, domein van een ander, handmatige modus, volgorde «momentopname → schrijven → controle», andermans `MX` blijft, journaal zonder waarden, mislukte momentopname, terugzetten, BIND, 501, sterke bevestiging, verbod op een eigen domein. Deel B — echte PostgreSQL 17: 25 momentopnamen → 20, de oudste vervallen, de grens volgt het beleid (5), functie `SECURITY DEFINER`, plan in handmatige modus op de echte tabel. Ook `migraties-pg16` 24/24, `migraties-terugdraaibaar` 56/56, `beheer-journaal` 48/48, brug 48/48.
- Niet gecontroleerd: rij-isolatie onder de rol `mijnruimte_app` (die rol ontbreekt in deze omgeving), venster in `src/domeinen/`.

### 4B.4. Deel 4.3b — adapters deSEC en Cloudflare
- `backend/dns-aanbieders/desec.ts`: lezen met `GET /api/v1/domains/<domein>/rrsets/` (pagina's via `Link: rel="next"`, alleen hetzelfde adres), schrijven met één `PATCH` met volledige sets alleen voor de geraakte paren (naam, type); een lege lijst verwijdert de set. `NS`-records van de top en andermans `MX` en `SPF` blijven onaangeroerd. Een TTL onder 3600 (het minimum bij deSEC) wordt opgehoogd tot 3600. Onbekende typen (`TLSA`, `DS`) worden overgeslagen.
- `backend/dns-aanbieders/cloudflare.ts`: zone-id via `GET /zones?name=` (precies dezelfde naam) of uit het openbare deel van de koppeling; lezen met `GET /zones/<id>/dns_records` per pagina volgens `total_pages`; schrijven met één `POST …/dns_records/batch` (verwijderen op `id`, dan toevoegen), zoals in de documentatie van Cloudflare. TTL 1 («automatisch») wordt gelezen als 300; nieuwe `A`, `AAAA`, `CNAME` komen zonder proxy, de vlag `proxied` van bestaande records veranderen we niet; `SRV` en `CAA` gaan via het veld `data`; lange TXT wordt verdeeld in stukken van 255 octetten.
- `backend/dns-aanbieders/http.ts`: alle verzoeken alleen via `veiligDnsVerzoek` (grens van 0 euro → `pinnedFetch`); statussen worden codes `DNS_AANBIEDER_SLEUTEL_GEWEIGERD`, `DNS_ZONE_NIET_GEVONDEN`, `DNS_AANBIEDER_TE_VEEL`, `DNS_AANBIEDER_FOUT`, `DNS_AANBIEDER_ONBEREIKBAAR`, `DNS_AANBIEDER_ANTWOORD_ONGELDIG`; noch het lichaam van het antwoord noch de sleutel komt in de melding.
- `backend/eigen-domein-dns-bronnen.ts`, `koppelingFabriek`: koppeling van het domein → adapter. De sleutel wordt alleen geopend met `ontzegelAlleenMetDek` en de AAD `domeinDnsKoppelingAad` en leeft alleen in geheugen voor één verzoek. Gesloten sleutelkluis → 423 `SLEUTELKLUIS_GESLOTEN`, uitgeschakeld → 409; ingetrokken koppeling → 409; aanbieder zonder adapter → 501, zonder het geheim te openen. Hersteld: in 4.3a werd de code van een gesloten kluis niet herkend en gaf die 500.
- Gecontroleerd: `domein-001-dns-desec-cloudflare.test.ts` — 46/46 op geanonimiseerde antwoordvormen uit de openbare documentatie (het netwerk is een nepfunctie): lezen van alle typen, DKIM uit stukken, SRV, CAA, pagina's, vreemde `next`, de hele pijplijn «momentopname → schrijven → controle» voor beide aanbieders, inhoud van `PATCH` en `batch`, minimum-TTL van deSEC, proxy van Cloudflare, foutcodes zonder sleutel in de melding, grens van 0 euro voor alle verzoeken, koppelingsfabriek en gesloten kluis. Ook `domein-001-dns-routes` 38/38, `domein-001-dns-poort` 60/60.
- Niet gecontroleerd: echte accounts bij deSEC en Cloudflare (bewust geen verzoeken); een koppeling aanmaken en de sleutel opslaan in `app.eigen_domein_dns_koppeling` (route nog niet gemaakt).

### 4B.5. Deel 4.3c — beeldmerken van DNS-aanbieders
- `shared/dns-aanbieders-merk.ts`: voor elk van de 10 aanbieders naam, sleutel van het beeldmerk en eigen site. Het beeldmerk komt alleen via `<Merk>` uit het register `src/merk/`, zonder nagetekende vormen.
- Echte beeldmerken uit open pakketten: Cloudflare, Hetzner, OVH, DigitalOcean (stonden al in `src/merk/officieel/`) en nieuw Namecheap en Porkbun (`simple-icons` 15.22.0, CC0-1.0) — via de generator `scripts/merk-officieel-maken.mjs`, met `sha256` in `HERKOMST.json`; de overige 83 beeldmerken zijn ongewijzigd.
- De galerij «Логотипи сервісів» kreeg de catalogus «постачальники DNS» (`src/merk/merk-galerij.ts`), en Namecheap en Porkbun kregen een menselijke naam.
- Open besluit: TransIP, deSEC, NIC.UA en adm.tools hebben geen beeldmerk in een open pakket. Op hun sites (alleen-lezen-verzoeken op 30.11.2026) staat alleen: een pictogram van TransIP van 32×32 PNG, een woordmerk van adm.tools van 960×216, `favicon.svg` van deSEC; bij NIC.UA geen SVG. De keuze van het echte bestand (`--ua`, `soort: 'officiele-site'`) laat ik aan de eigenaar: nu is `merk` voor hen leeg en toont de interface alleen de naam, zonder lettertegel.
- Twee stappen uit het plan bewust niet gedaan, omdat ze de geldende regels van het register breken:
  - synoniemen `hetznerdns`, `ovhcloud` enz. in `MERK_ALIAS` — `merk-register.test.ts` staat een synoniem alleen toe voor een merk uit `merk-tabel.ts`;
  - `zoho` en `protonmail` uit `merk-logos.ts` verwijderen — die sleutels worden gebruikt door de catalogi van e-mail, agenda en opslag (`mail-accounts-beheer`, `merk-galerij-volledig`), dus dat hoort bij het e-maildeel van het plan.
- Gecontroleerd: `domein-001-dns-merk.test.ts` — 30/30. Ook `merk-officieel` 45/45, `merk-een-register` 12/12, `merk-galerij-volledig` 9/9, `merk-register` 38/38, `merk-bron` 56/56, `merk-gebruiker` 13/13, `mail-accounts-beheer` 52/52. Volledige `npm run build` — in orde.

### 4B.6. Deel 4.4 — adapters Hetzner en DigitalOcean
- Hetzner (`backend/dns-aanbieders/hetzner.ts`): alleen de nieuwe Hetzner Cloud API `https://api.hetzner.cloud/v1` (de oude console `dns.hetzner.com` is eind 2025 naar Hetzner Console verhuisd en wordt niet gebruikt). Lezen — `GET /zones/<zone>/rrsets` met pagina's via `meta.pagination.next_page`; een RRset heeft dezelfde waardevorm als bij deSEC, dus de omzetting is gedeeld (`vanRrset`, `rrsetWijzigingen` met een eigen minimum-TTL van 60). Schrijven: nieuwe set — `POST /zones/<zone>/rrsets`; wijziging — `actions/set_records` en, bij een andere TTL, `actions/change_ttl`; lege set — `DELETE /zones/<zone>/rrsets/<naam>/<type>`. Zonetop is «@», TTL `null` wordt gelezen als 3600.
- DigitalOcean (`backend/dns-aanbieders/digitalocean.ts`): `GET /v2/domains/<domein>/records?per_page=200` met pagina's via `links.pages.next` (alleen hetzelfde adres), `POST …/records`, `DELETE …/records/<id>`. Namen relatief («@»), doelen van CNAME/MX/NS/SRV met eindpunt; SRV en CAA in losse velden (`priority`, `weight`, `port`, `flags`, `tag`). Eerst verwijderen, dan toevoegen; zonder `id` wordt niets verwijderd (`DNS_RECORD_ID_ONTBREEKT`, niets geschreven).
- Geen van beide heeft één atomaire schrijfactie: na het schrijven leest `voerPlanUit` de zone opnieuw en geeft terug wat ontbreekt; een momentopname vooraf blijft verplicht.
- `koppelingFabriek` en `ADAPTERS_KLAAR` kennen nu `hetzner` en `digitalocean`; de sleutel gaat alleen open uit `dek1.`, net als bij deSEC en Cloudflare. Een aanbieder zonder adapter geeft 501 zonder de sleutel te openen (test nu op `ovh`).
- Antwoordvormen komen uit de openbare documentatie en open clientbibliotheken (alleen gelezen), geanonimiseerd; er zijn geen verzoeken naar Hetzner of DigitalOcean gedaan.
- Gecontroleerd: `domein-001-dns-hetzner-digitalocean.test.ts` — 45/45; ook `dns-desec-cloudflare` 46/46, `dns-poort` 60/60, `dns-routes` 38/38, `dns-merk` 30/30; bewakers, `tsc` en ORCH — in orde.

### 4B.7. Deel 4.5 — adapters Porkbun en TransIP
- Porkbun (`backend/dns-aanbieders/porkbun.ts`): `https://api.porkbun.com/api/json/v3`, sleutels `apikey` en `secretapikey` alleen in het lichaam van POST (niet in het adres of in koppen). `dns/retrieve/<domein>` — alle records (volledige namen, TTL als tekst, `prio`); `dns/create/<domein>` — één record met relatieve naam; `dns/delete/<domein>/<id>`. Minimum-TTL 600. Antwoord `status: "ERROR"` — `DNS_AANBIEDER_FOUT` zonder lichaam en zonder sleutels. Zonder `id` wordt niets verwijderd.
- TransIP (`backend/dns-aanbieders/transip.ts`): inloggen met `POST /v6/auth` met lichaam {login, nonce, read_only, expiration_time, label, global_key} en kop `Signature` — handtekening over dat lichaam met RSA-SHA512 en de privésleutel (base64). Het «Bearer»-token blijft in het geheugen, één voor de hele pijplijn. De privésleutel komt uit `dek1.` en wordt nooit verstuurd (de test controleert alle verzoeken). Lezen `GET /v6/domains/<domein>/dns`; toevoegen — `POST` van één `dnsEntry`; verwijderen — `DELETE` met de exact gelezen vorm. TTL (`expire`) alleen uit de lijst van TransIP (60, 300, 3600, 14400, 28800, 57600, 86400). Doelen met relatieve namen en «@» worden goed gelezen.
- Geheim van de koppeling is JSON: Porkbun {apikey, secretapikey}, TransIP {login, privateKey}; de andere {token} of het token zelf. De RSA-sleutel in de test wordt ter plekke gemaakt; er staan geen echte sleutels in de repository.
- Gecontroleerd: `domein-001-dns-porkbun-transip.test.ts` — 42/42; ook `dns-desec-cloudflare` 46/46, `dns-hetzner-digitalocean` 45/45, `dns-poort` 60/60, `dns-routes` 38/38; bewakers, `tsc` en ORCH — in orde.

### 4B.8. Deel 4.6 — adapters OVHcloud en Namecheap
- OVHcloud (`backend/dns-aanbieders/ovh.ts`): API 1.0, eindpunt uit de openbare configuratie (`eu` standaard, `ca`, `us`). Elk verzoek is ondertekend: `X-Ovh-Signature = "$1$" + SHA1(AS+CK+METHODE+ADRES+LICHAAM+TIJD)`; de tijd komt van `GET /auth/time`, het verschil met de eigen klok wordt onthouden. Het applicatiegeheim wordt nooit verstuurd (de test controleert alle verzoeken). Lezen — lijst van id en één `GET` per record (hoogstens 500, anders `DNS_ZONE_TE_GROOT`); schrijven — `DELETE` per id, `POST /record`, tot slot `POST /refresh` (alleen bij wijzigingen). TTL 0 wordt gelezen als 3600; eigen typen van OVH (SPF, DKIM enz.) worden overgeslagen.
- Namecheap (`backend/dns-aanbieders/namecheap.ts`): XML API, alleen `namecheap.domains.dns.getHosts` en `setHosts`; parameters in het lichaam van POST, niet in het adres. `setHosts` vervangt de hele lijst, dus de adapter stuurt de gelezen lijst volledig terug, ook records van typen die wij niet kennen (URL301, ALIAS enz.), en wijzigt alleen de paren uit het plan. `EmailType=MX` bij MX-records. Het toegestane IP-adres (`clientIp`) staat in de openbare configuratie van de koppeling. SRV wordt via deze API niet ondersteund — `DNS_TYPE_NIET_ONDERSTEUND`. Minimale XML-lezer zonder externe bibliotheken, met ontsnapping van entiteiten.
- `backend/dns-aanbieders/http.ts`: gedeeld «ruw» verzoek (`maakRuwVerzoek`) voor antwoorden als tekst (XML, tijd van OVH); `maakVerzoek` is daarop gebouwd, met hetzelfde gedrag.
- Geheim van de koppeling: OVH {applicationKey, applicationSecret, consumerKey}; Namecheap {apiUser, apiKey, userName}.
- Gecontroleerd: `domein-001-dns-ovh-namecheap.test.ts` — 42/42 (onder meer: de opdracht `namecheap.domains.create` en een bestelpad van OVH worden vóór het netwerk geweigerd); ook `dns-desec-cloudflare` 46/46, `dns-hetzner-digitalocean` 45/45, `dns-porkbun-transip` 42/42, `dns-poort` 60/60, `dns-routes` 38/38; bewakers, `tsc` en ORCH — in orde.

### 4B.9. Deel 4.7 — adm.tools en NIC.UA
- adm.tools (`backend/dns-aanbieders/admtools.ts`): `https://adm.tools/action/…/`, «Bearer», lichaam form-urlencoded; succes alleen bij `result: true`. `dns/list` vindt `domain_id` op domeinnaam (of `domainId` uit de koppeling), `dns/records_list`, `dns/record_add` {domain_id, type, record, data, priority}, `dns/record_delete` {subdomain_id — id van het record zelf}. Deze API zet geen TTL: een wijziging van alleen de TTL verstuurt niets. Zakt `X-RateLimit-Remaining` tot 2, dan stopt de adapter met `DNS_AANBIEDER_TE_VEEL`, zodat de eigenaar geen waarschuwingen krijgt. SRV wordt gelezen, maar SRV schrijven geeft `DNS_TYPE_NIET_ONDERSTEUND` vóór elke schrijfactie: de velden van de aparte actie `dns/srv_add/` zijn niet openbaar beschreven en ik gok ze niet. `domain/register` en `billing/*` worden vóór het netwerk geweigerd.
- NIC.UA (`backend/dns-aanbieders/nicua.ts`): het portaal heeft geen open REST API en de partner-API `api.nic.ua` staat dicht in de witte lijst — er gaan geen HTTP-verzoeken naar NIC.UA. De zone wordt gelezen met DNS-vragen aan `ns10/ns11/ns12.uadns.com` op bekende namen (standaard `@`, `www`, `mail`, `_dmarc`, `_imaps._tcp` enz. plus `namen` uit de openbare configuratie). REFUSED betekent dat de bestelling «Naamservers (NS)» nog niet actief is: `DNS_NICUA_NS_NIET_ACTIEF` (409). «Toepassen» geeft alleen kopieerkaarten, zoals de handmatige modus: het plan komt terug met `handmatig: true` en `kaarten`, de controle toont wat nog ontbreekt. Voor NIC.UA wordt geen geheim geopend.
- `backend/eigen-domein-dns.ts`: «alleen kaarten» geldt nu ook voor een adapter met `alleenKaarten` (NIC.UA), niet alleen voor de handmatige modus.
- Alle 10 aanbieders hebben nu een adapter; 501 blijft alleen voor een onbekende aanbieder (test bijgewerkt).
- Niet gecontroleerd met een echt account: de precieze vorm van het veld `record` bij adm.tools («@» of leeg — beide worden gelezen) en of adm.tools een doel met eindpunt accepteert; de velden van `dns/srv_add/`; antwoorden van de echte servers van uadns.com.
- Gecontroleerd: `domein-001-dns-admtools-nicua.test.ts` — 38/38; ook alle andere DNS-tests groen; bewakers, `tsc` en ORCH — in orde.

### 4B.10. Deel 4.8 — koppeling aanmaken, intrekken en stand
- Paden: `POST /api/owner/domeinen/dns/koppeling` (aanmaken, sterke bevestiging), `…/koppeling/intrekken` (intrekken, sterke bevestiging), `…/koppeling/stand` (stand zonder geheim). Vlag uit — 404 vóór de sterke bevestiging; sessie op een eigen domein — 404, de brug laat deze paden niet door; toegestane diensten — identity, hub, admin; frequentiegrenzen als voor schrijven (10 per 600 s) en voor het plan (60 per 600 s).
- Sleutel: de velden van het geheim per aanbieder staan in een lijst (`GEHEIM_VELDEN`), de openbare instellingen in een aparte lijst (`OPEN_VELDEN`: `zoneId`, `eindpunt`, `clientIp`, `domainId`, `namen`); een onbekend veld — 400. De vorm van de sleutel wordt gecontroleerd via dezelfde weg als tijdens het werk (`koppelingFabriek`), maar met een netwerk dat altijd weigert: bij het aanmaken gaat er geen enkel verzoek naar de aanbieder. Daarna wordt de sleutel alleen verzegeld met de persoonlijke gegevenssleutel van de ruimte (`dek1.`, AAD met het id van de nieuwe koppeling): sleutelkluis uit — 409 `SLEUTELKLUIS_UIT`, dicht — 423 `SLEUTELKLUIS_GESLOTEN`, en dan wordt niets opgeslagen.
- Opslaan in één transactie: de vorige koppeling van het domein wordt ingetrokken, de nieuwe ingevoegd en aan het domein gekoppeld. Intrekken zet `ingetrokken_op` en maakt het domein los.
- Controle van de verbinding alleen op verzoek van de mens (`controleer: true`): één keer de zone lezen; uitslag alleen als code in `laatste_fout` of tijd in `laatst_goed_op`; de koppeling blijft.
- Antwoord en journaal bevatten nooit de sleutel of de envelop; in het journaal staan `owner.domein.dns.koppeling_gemaakt` en `owner.domein.dns.koppeling_ingetrokken` (categorie «tech», namen in twee talen).
- Gecontroleerd: `domein-001-dns-koppeling.test.ts` — 50/50. Deel B op de echte database: de echte sleutelkluis staat voor de proefgebruiker uit — 409 en geen rij; daarna met een envelop in `dek1.`-vorm: rij zonder klare sleutel, domein wijst naar de nieuwe koppeling, de tweede koppeling trekt de eerste in, een andere mens krijgt 404, intrekken maakt het domein los. Ook `dns-routes` 38/38, `beheer-journaal` 48/48, `brug` 48/48; bewakers, `tsc` en ORCH — in orde.
- Niet gecontroleerd: schrijven onder de rol `mijnruimte_app` met RLS-beleid (de test gebruikt de systeemrol) en echt verzegelen met een open sleutelkluis.

### 4B.11. Controle aan het eind van de ronde (4.5–4.8)
- Volledige `npm run build` op `86532d2b` — in orde (ongeveer 54 s, «Server-bundel klaar in dist-server/»).
- Brede vergelijking: dezelfde lijst van 205 eenheidstests als eerder, plus alle tests `domein-001-*` (samen 216). Groen — 160, rood — 56. De rode set is regel voor regel gelijk aan de basis `7182b649`: geen nieuwe fouten, geen eerder rode test is groen geworden. Alle 22 tests `domein-001-*` zijn groen.
- De oorzaken van de 56 rode tests op de basis (buiten DOMEIN-001) heb ik niet onderzocht: ze zijn gelijk voor en na de wijzigingen.

### 4B.12. Interface voor DNS en koppeling (deel 4.9)
- Nieuwe route `POST /api/owner/domeinen/lijst` (achter de vlag, frequentiegrens «plan»): eigen domeinen uit beide ruimtes met naam van de aanbieder en etiket van de geldige koppeling; geen enveloppen of geheimen in het antwoord. Het pad is verboden op een eigen domein (`EIGEN_API_VERBODEN`).
- `shared/dns-koppeling-velden.ts` — velden van het geheim en openbare instellingen per aanbieder; gedeeld door server en formulier.
- `src/domeinen/eigen-domein-dns-client.ts` — verzoeken, verschil «was → wordt» per paar «naam + type», gewenste records uit tekst (elke fout met regelnummer), meldingen uk en nl voor elke code die de DNS-server teruggeeft (de test vergelijkt met de servercode).
- `src/domeinen/EigenDomeinenDns.tsx` en `DnsDomeinPaneel.tsx` — rij: naam, korte stand, smalle schakelaar; details in het zijpaneel (`aanmeld-vnext/Laag`): «Wijzigingen» (plan, toepassen via `BevestigDialoog`, kopieerkaarten handmatig en voor NIC.UA), «Momentopnamen» (voorbeeld van herstel uit het 409-antwoord en herstel), «BIND» (export als bestand, import alleen als momentopname), «Koppeling» (10 aanbieders, `GeheimInvoer`, zonecontrole met één lezing). Eén «?» per blok; stijlen in `eigen-domeinen.css` alleen op themavariabelen, zonder `!important` en `position: fixed`.
- Het tabblad `identity/domeinen` verschijnt alleen met de vlag `eigen-domeinen-v1`; in de database staat die uit.
- Schermbeelden op maquettegegevens (`scripts/domein-beelden/`, Vite + Chromium, netwerk naar buiten geblokkeerd): 6 scènes × 390x844 en 1440x900 × licht en donker, taal uk — 24 PNG in `docs/domeinen/beelden/`. Tijdens het maken gecontroleerd: één «?» per blok, geen horizontaal scrollen, paneel op de telefoon schermbreed, tekstkleur past bij het thema, geen paginafouten.
- Tests: `domein-001-dns-ui-model` 49/49 (deel B op de echte database), `domein-001-dns-ui-weergave` 19/19, `domein-001-dns-routes` 38/38 (zeven routes). Volledige `npm run build` — in orde. Brede vergelijking: 218 tests, groen 162, rood 56; de rode set is gelijk aan de basis `7182b649`, geen nieuwe fouten.
- Niet gecontroleerd: echt aanmelden en bevestigen met een passkey in de browser, echte aanbieders, tonen van het tabblad in het menu (het staat nog niet in `shared/menu-model.ts` — het menu kan het in de eenvoudige modus verbergen), Unicode in plaats van Punycode in kaartwaarden voor .укр-domeinen.

### 4B.13. Opmerkingen van de eigenaar over de interface: hulp, subdomeinen, live standen, thema's, favicons (deel 4.10)
- Server (`backend/eigen-domein-stand.ts`, achter de vlag, sessie en dezelfde controles als de koppeling): `POST /api/owner/domeinen/status` (DNS, certificaat, bereikbaarheid, post — toon en concrete oorzaakcode), `/favicon` (pictogram als `data:`, cache 6 u, hoogstens 500 hosts), `/subdomein` (rij in `app.eigen_domein_routes` naar een van 13 diensten, journaal `owner.domein.dns.subdomein_toegevoegd`, kant-en-klaar CNAME-record). Frequentiegrenzen: 120 / 60 / 20 per 10 min.
- Bescherming tegen vervalste serververzoeken: alleen het eigen actieve domein of een subdomein (hoogstens 3 labels); eerst DNS, dan verbinding met precies het gecontroleerde openbare adres (privé, loopback, lokaal, CGNAT, multicast, documentatie, IPv6 ULA en gemapte adressen verboden); alleen https:443, geen kale IP's, 5 s, pictogram tot 64 kB en alleen afbeeldingstypes, hoogstens 2 doorverwijzingen, elk opnieuw gecontroleerd.
- De domeinlijst geeft subdomeinen, TLS-stand en servervariabelen (`EIGEN_DOMEINEN_DOEL_IPV4`, `…_IPV6`, `…_CNAME`, naam van de toepassing); zonder variabelen noemt de interface de variabele zelf.
- Interface: InfoTip kreeg een optionele modus «kaart» (dezelfde ronde «?», kaart met stappen, pictogrammen en verwijzingen, sluiten met ×/Esc/tikken ernaast, op de telefoon een onderblad); zonder «kaart» blijft alles. Verwijzingen openen het juiste tabblad, scrollen naar het veld, focussen en lichten het op. Subdomeinboom met verticale lijn en formulier «+ Subdomein» (daarna paneel «Wijzigingen» met de CNAME al ingevuld). Standknoppen met stip en «Nu: …», tikken controleert opnieuw en toont de oorzaak. Kant-en-klare records «Kopiëren» / «In de lijst». Unicode in namen, Punycode als kleine label. GeheimInvoer in donkere thema's op themavariabelen.
- Schermbeelden: 64 PNG in `docs/domeinen/beelden/` — 10 scènes in maquette licht en donker, boom / hulp / koppeling ook in klassiek wit en zwart, violet (donker) en kleur (licht); 390x844 en 1440x900. Bij het maken gecontroleerd: gedrag van de hulp (Esc, ×, tikken ernaast, focus, oplichten, naar het tabblad), plaats van blad en kaart, contrast van GeheimInvoer, Unicode/Punycode, «Зараз: …».
- Tests: `domein-001-domein-stand` 64/64 (deel B op de echte database, nepnetwerk), `domein-001-stand-ui` 40/40, `domein-001-dns-ui-model` 49/49, `domein-001-dns-ui-weergave` 19/19, `domein-001-dns-routes` 38/38, `domein-001-brug` 48/48. Volledige `NODE_ENV=production npm run build` — in orde. Brede vergelijking: 231 tests, groen 175, rood 56; de rode set is gelijk aan de basis, geen nieuwe fouten.
- Niet gecontroleerd: echte DNS-/TLS-/https-controles en echte favicons (alleen nepnetwerk), echt aanmelden en passkey in de browser, paletten «grifel» en «puur» op beelden (alleen via variabelen), menu-item `domeinen` in `shared/menu-model.ts`, Nederlandse versie op beelden.

### 4B.14. Herontwerp van de pagina «Eigen domeinen» naar het prototype van de eigenaar (deel 4.11)
- Bron: prototype van de eigenaar `docs/domeinen/ontwerp/vlasni-domeny-koncept.html` (origineel ongewijzigd, kopie `.hersteld.html` met één gesloten haakje voor de beelden), beelden van het prototype 390x844 en 1440x900, verschillenlijst `VERSCHILLEN.uk.md`.
- Pagina: kop met omschrijving, één «?» en «Domein toevoegen»; overzicht met echte cijfers en ring «Stand van de ruimte» (zonder controles — streepje); zoeken op Unicode, Punycode, subdomeinen en aanbieder; «Filters» (ruimte, DNS-beheer); pillen «Alle / In orde / Vragen aandacht / Niet actief» met tellers; elk domein een compacte kaart met favicon, stand in woorden en smalle schakelaar; subdomeinen genest met dunne lijnen; eerste probleem (eerst DNS) als notitie met advies en knoppen «Herstellen: kant-en-klare records» / «Opnieuw controleren»; beheer en «+ Subdomein toevoegen» onderaan de kaart.
- Tabblad «Records» (in plaats van «Wijzigingen»): tabel met de huidige records uit de BIND-export van de server — zoeken, filter per type, «Kolommen» (TTL, prioriteit), «Compact», «Kopiëren», «Wijzigen» (record naar de wijzigingslijst); op de telefoon compacte rijen. Kant-en-klare records, editor, momentopnamen, BIND, koppeling en aanmelden op het eigen domein ongewijzigd.
- Server, DNS-controles en mechanismen niet gewijzigd. «Domein toevoegen» opent de beschikbaarheidscontrole en een eerlijke notitie: een nieuw domein koppelen vanaf deze pagina staat nog niet aan (de server heeft die actie niet; mijlpaal 6).
- Stijl alleen op themavariabelen; in maquette licht de lichtviolette look van het prototype, andere paletten met dezelfde verhoudingen in hun eigen kleuren. Hersteld: `.edd button { font: inherit }` overschreef de lettergrootte van pillen en knoppen (nu `:where(button)`).
- Beelden: 88 PNG in `docs/domeinen/beelden/` — 13 scènes in maquette licht en donker, overzicht / records / hulp ook in klassiek wit en zwart, violet licht en donker, kleur licht en grifel donker; 390x844 en 1440x900. Vergelijking «prototype naast de uitvoering»: `docs/domeinen/ontwerp/vergelijking-1440x900.png`, `vergelijking-390x844.png`.
- Gecontroleerd in een echte browser (Chromium, maquettegegevens): 109 weergaven op 320/360/390/768/1440 zonder overlap, afgekapte tekst of horizontaal scrollen; tekstcontrast WCAG AA; zoeken, filters, lege stand en wissen; notitie → «Records» met opgelichte kant-en-klare records; Esc en focus terug; Enter op de naam, spatie op de schakelaar; opnieuw controleren via een pil; subdomein toevoegen → CNAME ingevuld; typefilter, zoeken, kolommen, «Compact», «Wijzigen» in de tabel; hulp (Esc, ×, tikken ernaast, verwijzingen).
- Tests: nieuw `domein-001-ontwerp` 38/38 (o.a. BIND-export lezen gelijk aan de serverlezer), `domein-001-stand-ui` 40/40, `domein-001-dns-ui-weergave` 19/19. Volledige `NODE_ENV=production npm run build` — in orde. Brede vergelijking: 232 tests, groen 176, rood 56; de rode set is gelijk aan de basis, geen nieuwe fouten.
- Niet gecontroleerd: echte DNS-/TLS-/https-controles en echte favicons, schermlezer live, Nederlandse versie en palet «puur» op beelden, de pagina in de echte site-omgeving (alleen maquette), domein toevoegen op de server (bestaat niet).

## 5. Waar we gebleven zijn / Volgende stap

- Gebleven: mijlpaal 3 is af (3.1–3.6); van mijlpaal 4 staan 4.1–4.10 en 4.11 op GitHub (herontwerp van «Eigen domeinen» naar het prototype van de eigenaar: overzicht, zoeken en filters, compacte kaarten, standen in woorden met advies, recordtabel). Alles achter de vlag `eigen-domeinen-v1` (uit). Open: beeldmerken van TransIP, deSEC, NIC.UA, adm.tools — voorlopig alleen de naam; domein toevoegen op de server — mijlpaal 6.
- Volgende stap: de eigenaar vergelijkt `docs/domeinen/ontwerp/vergelijking-*.png` en de nieuwe beelden `dns-*` en geeft opmerkingen; daarna mijlpaal 5 (mailcontour van het eigen domein). Menu-item `domeinen` in `shared/menu-model.ts` — in mijlpaal 6.
- Open besluit voor mijlpaal 3: hoe de uitgifte van de `DEK` voor de envelop van een directe passkey op een eigen domein veilig te bevestigen (zie 4A.6); controle van het hele aanmelden in een echte browser op een testmachine.
- Uitgesteld, vastgelegd als volgende stap na mijlpaal 3: subopdracht `eigen-domeinen-inrichten` in `deploy/installeer-app.sh` voor Caddy (`on_demand_tls { ask http://127.0.0.1:8080/api/_intern/tls-toestaan }`, routes `:80`/`:443` met `tls { on_demand }` → `reverse_proxy 127.0.0.1:8080`, reservekopie en `caddy validate`). Hier is geen Caddy; controleren op een testmachine.
- Apart: rij-isolatie onder de rol `mijnruimte_app` op PostgreSQL 18 controleren en de matrix van end-to-endtests opnieuw opstellen in plaats van de verloren `TEST_INFRA.md`.
