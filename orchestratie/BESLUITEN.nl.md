> 🌐 **Taal / Мова:** [Українська](РІШЕННЯ.uk.md) · **Nederlands** | [Hoofdpagina](../LEESMIJ.md) · [Documentatie-index](../docs/INDEX.nl.md)

# Besluitenregister (`BESLUITEN.nl.md` · ORCH-001)

Alleen toevoegen (Append-only). Elke wijziging van de regels ([`AGENTS.md`](../AGENTS.md), [`orchestratie/beleid.json`](./beleid.json)) = een nieuw besluit in het canonieke [`orchestratie/BESLUITEN.md`](./BESLUITEN.md) + verhoging van `regelsVersie` + `node scripts/orch.mjs vergrendel`.

Vorm: `## B-NNN · JJJJ-MM-DD · regelsVersie · status` → Context / Besluit / Gevolgen / Wie.
Statussen: `voorstel` (voorgesteld door een agent), `bevestigd` (bevestigd door de eigenaar), `vervangen` (vervangen door B-…), `ingetrokken`.

---

## B-001 · 2026-10-31 · 1.0.0 · voorstel

**Context.** Aan Mijn Ruimte werken parallel Claude, Antigravity, ChatGPT, Codex, Grok, Copilot, Gemini en Cursor. De regels stonden verspreid over
`deploy/REGELS-UITROLPAKKET.nl.md`, `RUNBOOK-*.md`, de gedeelde kennismap en chats; elke agent had een eigen beeld van de codebasis.

**Besluit.** De enige bron van regels is [`AGENTS.md`](../AGENTS.md) (voor mens en agent) + [`orchestratie/beleid.json`](./beleid.json) (voor de machine) + dit register. `CLAUDE.md`, `GEMINI.md` en andere omgevingsbestanden
zijn uitsluitend adapters van ≤ 25 regels met de markering `<!-- orch-adapter -->`. De vingerafdruk van de regels ligt vast in [`orchestratie/regels.lock.json`](./regels.lock.json);
`node scripts/orch.mjs controleer` faalt zodra de regels zijn gewijzigd zonder verhoging van het versienummer.

**Gevolgen.** Oude documenten blijven bewaard als naslagwerk (runbooks, `REGELS-UITROLPAKKET`); waar zij in tegenspraak zijn met `AGENTS.md`, geldt `AGENTS.md`.

**Wie.** Voorgesteld door agent `claude` (`ORCH-001`, tak `feature/orch-001-20261031-112355`). Vereist bevestiging door de eigenaar.

## B-002 · 2026-10-31 · 1.0.0 · voorstel

**Context.** De laatst opgegeven geïnstalleerde versie op dat moment was `20261031-093842`, `BRON-COMMIT` `b279ccabe31a27139b337822162653ccc13b6a5a`
(tak `release/sec-001-20261031-084138`, auteur van de commit Antigravity). De tak `voornaamst` (standaard) bevatte op dat moment alleen de README en was een voorouder van deze commit.

**Besluit.** De basis voor alle nieuwe taken is `b279ccab…`, totdat de eigenaar een andere bevestigt. De status van de basis is `opgave_eigenaar`
(opgegeven door de eigenaar): de agent had geen netwerktoegang tot `hub.tarasevych.com/api/version`, waardoor de controle tegen productie nog niet was uitgevoerd.
`voornaamst` gold ten tijde van B-002 niet als de actuele codebasis (later gesynchroniseerd in B-009).

**Gevolgen.** Na onafhankelijke verificatie (door de eigenaar of een agent met toegang tot de site/installer): `basis.verificatie = geverifieerd_productie`,
een nieuw besluit `B-00x` en verhoging van `regelsVersie` naar `1.0.1`.

**Wie.** Agent `claude`. Vereist bevestiging door de eigenaar.

## B-003 · 2026-10-31 · 1.0.0 · voorstel

**Context.** Kritiek beleid (installatiemodi, beschermde takken, het verbod op het delen van privésleutels) mag nooit afhangen van wat een agent heeft opgeschreven.

**Besluit.** De sectie `kritiek` in `beleid.json` heeft een afzonderlijke `kritiekHash`. De eigenaar ondertekent de tekenreeks `mijn-ruimte-regels\nregelsVersie=…\nkritiekHash=…`
met zijn eigen ed25519 SSH-sleutel (namespace `mijn-ruimte-regels`, **niet** `mijn-ruimte-uitrol`, zodat een release-handtekening nooit als regelhandtekening kan dienen):
`node scripts/orch.mjs onderteken-bericht > bericht.txt` → op de pc van de eigenaar `ssh-keygen -Y sign -f <sleutel> -n mijn-ruimte-regels bericht.txt` →
`node scripts/orch.mjs bevestig bericht.txt.sig`. De publieke sleutels staan in [`orchestratie/eigenaar-ondertekenaars`](./eigenaar-ondertekenaars). De privésleutel wordt nooit aan agenten gegeven.
Tot het moment van ondertekening heeft het kritieke beleid de status «voorstel»; de automatische installatiemodus is in die staat verboden.

**Wie.** Agent `claude`. Vereist bevestiging door de eigenaar (de handtekening zelf vormt de bevestiging).

## B-004 · 2026-10-31 · 1.1.0 · voorstel

**Context.** Fase 1 van `ORCH-001`: resultaten van agenten komen binnen via acht kanalen (GitHub PR/tak, MCP, HTTP API, lokale map, ZIP, TAR.GZ, git patch,
web-upload); voorheen had elk kanaal een eigen route en kon het stilzwijgend andermans werk overschrijven.

**Besluit.** Alle kanalen lopen via één pijplijn `node scripts/orch.mjs inleveren`: uitpakken → `ORCH-OVERDRACHT.json` → regels en basis controleren →
toepassen op een nieuwe tak vanaf de basiscommit in een tijdelijke worktree → wijzigingen vaststellen → `git merge-tree` tegen `integratie` → tests uit
`beleid.json → inlevering.standaardTests` → registratie in `orchestratie/inleveringen/<id>.json` → wachtrij. Een afgewezen inlevering laat geen tak achter en raakt
`integratie` niet aan. De wachtrij is sequentieel (`wachtrij volgende|klaar|terugtrekken`, één taak `bezig`). De status `installed` wordt uitsluitend afgeleid uit
`orchestratie/geinstalleerd.json` (geschreven door de installer/eigenaar), `integrated` uit het feit van samenvoeging, en `released` uit het bestaan van het pakket.

**Gevolgen.** `regelsVersie` `1.0.0` → `1.1.0` (toegevoegd: `inlevering.standaardTests`, `werkruimte`, `geinstalleerd`); taken met `regelsVersie 1.0.0` moeten
de regels herlezen (`versheid` → `REGELS_VEROUDERD`).

**Wie.** Agent `claude`. Vereist bevestiging door de eigenaar.

## B-005 · 2026-10-31 · 1.2.0 · voorstel

**Context.** Fase 2 van `ORCH-001`: er moest één gezamenlijke release zijn voor alle agenten, terwijl de installer voorheen alleen naar de versiedatum keek — een pakket dat op een verouderde basis
of met andere regels was gebouwd, werd toch geïnstalleerd zodra de versiedatum nieuwer was.

**Besluit.**
1. In het pakket `mijn-ruimte-<versie>.tar.gz` verschijnt `UITROL-BASIS` (geïnstalleerde versie + commit + vingerafdruk van de regels). De root-installer vergelijkt dit met
   `$WERK_ROOT/laatste-versie` en `laatste-commit` (`BASIS_VEROUDERD`, `BASIS_COMMIT_VERSCHILT`, `BASIS_ONGELDIG`), verplicht vanaf `20261201-000000`
   (`GEEN_BASIS`). Als het pakket `orchestratie/regels.lock.json` bevat, moeten de vingerafdruk van de regels en `regelsVersie` overeenkomen (`REGELS_NIET_VERGRENDELD`),
   en moet de installatiemodus toegestaan zijn in `kritiek.installatieModi` (`MODUS_NIET_TOEGESTAAN`). GitOps (`gitops-ophalen.sh`, automatisch) werkt uitsluitend
   bij `automatisch_beperkt` **én** een door de eigenaar ondertekend lock.
2. Het uniforme overdrachtspakket `mijn-ruimte-<versie>-<agent>-overdracht.zip` wordt gebouwd door `node scripts/orch.mjs pakket` (via `maak-voorstelpakket.sh`, zonder
   duplicatie): archief, SHA-256, `ORCH-OVERDRACHT.json`, `UITROL-MANIFEST.json`, tests, `RAPPORT.md`, commits (`COMMITS.txt` + `commits.bundle`),
   agenten (`AGENTEN.json`), en handtekening `.sig` alleen als de eigenaar zelf heeft ondertekend. Controle via `pakket-controleer`, import zonder git via dezelfde `inleveren`.
3. De twee basissen zijn bewust verschillend: `UITROL-BASIS`/`installatie` = de **geïnstalleerde** basis (voor de installer), `basisCommit` in `ORCH-OVERDRACHT.json` = de **basis van de taaktak**
   (waarvan `inleveren` de wijzigingen reconstrueert en de commits telt).
4. Het eigen `orchestratie/taken/<taakId>.json` is toegestaan in de inlevering (de agent registreert de taak in zijn eigen tak — een andere weg heeft hij niet); alle overige coördinatiestatus
   blijft beschermd. Bij het samenvoegen wint de versie van `integratie` (`.gitattributes` → `merge=orch-staat`, de merge-driver wordt ingesteld door `orch wachtrij volgende`).
5. De installatiemodi blijven ongewijzigd (`handmatig`, `na_bevestiging`; `automatisch_beperkt` alleen onder een apart ondertekend beleid); privésleutels
   van de eigenaar worden nooit aan agenten gegeven.

**Gevolgen.** `regelsVersie` `1.1.0` → `1.2.0` (`pakket`, `inlevering.eigenTaakBestandToegestaan`, status `ter_integratie` in het overzicht); taken met
`1.1.0` herlezen de regels. Nieuwe foutcodes in `shared/uitrol-codes.ts`.

**Wie.** Agent `claude`. Vereist bevestiging door de eigenaar (het kritieke beleid is ongewijzigd, de handtekening blijft «voorstel»).

## B-006 · 2026-10-31 · 1.3.0 · voorstel

**Context.** Fase 3 van `ORCH-001`: de coördinatie kon alleen vanaf de commandoregel (`scripts/orch.mjs`) worden bediend, en regels konden alleen via
git en een SSH-handtekening op de pc van de eigenaar worden gewijzigd. De eigenaar wil taken, de wachtrij en inleveringen op de site zien, pakketten van agenten zonder SSH aannemen en regels wijzigen met
dezelfde zekerheid als het goedkeuren van serverupdates (passkey, §13/§15 RUNBOOK).

**Besluit.**
1. De site (`mcp.tarasevych.com/agents` → «Координація»), HTTP (`/api/owner/orch/*`, alleen eigenaar) en MCP (`orch_overzicht`, `orch_context`,
   `orch_taak_start`, `orch_inleveren_begin|stuk|klaar`) **hebben geen eigen logica**: zij roepen exact dezelfde functies aan als de CLI — `inleveren`,
   `beoordeelVoorstel`, `vergrendel`, `compacteContext`. De werkkopie van de coördinatie op de server is `ORCH_WORTEL` (`/srv/mijn-ruimte/orch-repo`),
   uploads komen in `ORCH_INBOX` in stukken van 512 KiB met SHA-256-controle; de inleveringsregistraties en wachtrij gebruiken dezelfde bestanden `orchestratie/*`.
2. Regels wijzigen door de eigenaar: bewerken van `AGENTS.md` / `beleid.json` / `BESLUITEN.md` op de site → controle van het voorstel (`regelsVersie` hoger,
   item `## B-xxx · … · <versie> · …` in `BESLUITEN.md`, `beleid.json` geldig, geen andere regelbestanden gewijzigd) → passkey-besluit van de nieuwe soort
   **`orch-regels`** (hetzelfde kanaal als `terugdraaien`/`externe-hosts`; schakelaar `orch-regels-passkey` in `/etc/mijn-ruimte/mcp-rechten.json`,
   standaard open) → **root voert geen code uit**: hij schrijft de bevestiging (`regelsVersie`, `hash`, `kritiekHash`, `voorstel`, `passkey`,
   `besluit`) bij in zijn eigen journaal `/var/lib/mijn-ruimte/besluit/orch-regels-bevestigd.jsonl` (`0600`) en herschrijft de leesbare kopie
   `/var/lib/mijn-ruimte-uitrol-status/orch-regels-bevestigd.json` (`0640`, laatste 50) → de applicatie ziet de bevestiging, maakt een tak
   `regels/<versie>-<tijd>` met een nieuw `regels.lock.json` (`eigenaar.soort = "passkey"`, `besluit`, `passkey`) en `CONTEXT-COMPACT.md`, draait
   `controleer` (bij een fout wordt alles teruggedraaid) en pusht de tak naar `origin`. Samenvoegen in `integratie` blijft aan de eigenaar.
3. Een lock met `eigenaar.soort = "passkey"` is gelijkwaardig aan een SSH-handtekening voor `eigenaarStatus`/`controleer`. GitOps (`gitops-ophalen.sh`, root) vertrouwt
   zo'n lock **uitsluitend** als exact dezelfde registratie (`besluit`, `regelsVersie`, `hash`, `kritiekHash`, `voorstel`) in het root-journaal staat — de app kan
   regels dus nooit zelf «bevestigen». De SSH-handtekening blijft een volwaardig alternatief (`orch onderteken-bericht` / `bevestig`).
4. De installer maakt `orch-inbox` aan en meldt of de werkkopie van de coördinatie aanwezig is; het klonen zelf (`git clone` met deploy-key) doet de eigenaar
   (RUNBOOK §18). Zonder werkkopie toont de site eerlijk `ORCH_GEEN_REPO`, zonder iets te simuleren.

**Gevolgen.** `regelsVersie` `1.2.0` → `1.3.0` (sectie `site`; `kritiek.toelichting` noemt passkey als tweede bevestigingspad — daardoor
wijzigde `kritiekHash`, het kritieke beleid zelf bleef ongewijzigd); taken met `1.2.0` herlezen de regels. Nieuwe gebeurteniscode `BESLUIT_ORCH_REGELS_OK`,
codes `ORCH_CODES` in `shared/orch-model.ts`, hulpteksten `orch.inlevering` / `orch.regels`.

**Wie.** Agent `claude`. Vereist bevestiging door de eigenaar — dit kan voortaan met een passkey op de site of met een SSH-handtekening.

## B-007 · 2026-11-03 · 1.4.0 · voorstel

**Context.** De eigenaar eist voor elke volgende release een permanent, reproduceerbaar verwerkingsdossier van het verzoek én een verificatie dat de volledige broncode en het exacte installatiearchief daadwerkelijk op GitHub zijn gepubliceerd. Eerdere releases bevatten een commit, maar bewezen niet dat er een onveranderlijk beslissingsdocument en exact die `.tar.gz` in een GitHub Release stonden.

**Besluit.** Vanaf `20261103-211555` bevat elk pakket `ONTWIKKELARCHIEF.json` met `taakId`, `repo`, `tak`, de 40-teken `commit` (= `BRON-COMMIT`), `pad` naar het gecommitte dossier `orchestratie/ontwikkelarchieven/<TASK-ID>.json`, de SHA-256 daarvan, de canonieke URL naar de GitHub-blob, de URL van de GitHub Release op basis van `UITROL-VERSIE` en de naam van het `.tar.gz`-bestand. Het verplichte dossier bevat de vraag, de chronologische volgorde, beslissingen en afwegingen, wijzigingen, tests, links naar bronnen/bijlagen, bekende problemen, redenen en uitsluitingen. De standaardopdracht `orch pakket` controleert dat het dossier al in `HEAD` zit en lokaal niet is aangepast, en schrijft de verwijzing in de tar. De `voorcontrole` op de site en de root-installer bevragen onafhankelijk van elkaar uitsluitend de vaste GitHub API (`Tarasevych/hub`), controleren de inhoud en hash van het document, of de commit bij de tak hoort, de aanwezigheid van de GitHub Release en of de `asset.digest` SHA-256 exact overeenkomt met de geüploade `.tar.gz`. Elke afwijking, ontbrekend onderdeel of netwerkfout faalt gesloten (fail-closed). Zonder voltooide GitHub-publicatie kan een pakket niet worden geïnstalleerd.

**Gegevensbescherming.** Zet nooit geheimen, privébestanden, e-mailinhoud, onbegrensde logs, ruwe inloggegevens of verborgen chain-of-thought van AI in het dossier. Leg beschikbare stappen en **beknopte, verifieerbare onderbouwingen** van beslissingen vast, samen met links/hashes van artefacten en expliciete hiaten. Wanneer de interne geschiedenis van een model niet automatisch kan worden gereconstrueerd, moet dat eerlijk worden gemarkeerd en nooit verzonnen. De binaire tar wordt bewaard als GitHub Release-asset, de volledige code in de git-commit; vanwege de cyclische aard van hashes wordt de tar zelf niet toegevoegd aan zijn eigen broncommit.

**Gevolgen.** `regelsVersie` `1.3.0` → `1.4.0`, nieuwe weigeringscodes `ONTWIKKELARCHIEF_*`, uitgebreide regels voor `pakket`, `AGENTS.md` en het runbook. Root en site moeten als onderdeel van deze release worden geïnstalleerd en het beleid doorloopt `vergrendel`; tot onafhankelijke Passkey/SSH-goedkeuring is de status «voorstel». Geen enkele eerdere installatie wordt gewijzigd; de eigenaar bevestigt de regel en de installatie afzonderlijk.

**Wie.** Eis van de Eigenaar op 03.11.2026, geïmplementeerd door agent ChatGPT/Codex in taak `TRACE-001`. Wacht op passkey/SSH-bevestiging van de eigenaar voor de rechtsgeldigheid van de kritieke regels.

## B-008 · 2026-11-03 · 1.4.1 · technische correctie op B-007

**Context.** De eerste CI-run van `TRACE-001` genereerde een `CONTEXT-COMPACT.md` van 13.834 bytes terwijl maximaal 12.000 bytes is toegestaan (`CONTEXT_TE_GROOT`). Het eenvoudigweg inkorten van `AGENTS.md` bij het bestaande lock `1.4.0` werd terecht geweigerd met `VERSIE_NIET_VERHOOGD`.

**Besluit.** De gedetailleerde releasenormen en `TRACE-001` verplaatsen buiten de `compact`-markeringen in **hetzelfde canonieke `AGENTS.md`**, waarbij in het compacte blok een korte, eenduidige en verplichte regel met verwijzingen achterblijft. Geen enkele eis is verwijderd of afgezwakt; de installatiecontroles blijven ongewijzigd. Volgens de procedure voor regelwijzigingen wordt `regelsVersie` verhoogd van `1.4.0` naar **`1.4.1`**, gevolgd door de standaard `orch vergrendel`, `orch context`, `orch taak-herlees`, tests en overdracht. De registratie van B-007 blijft ongewijzigd.

**Wie.** Agent ChatGPT/Codex. Technische correctie voor een reproduceerbare compacte context; de formele bevestiging van de regelwijziging blijft aan de eigenaar.

## B-009 · 2026-11-04 · 1.4.2 · voorstel

**Context.**
1. Op 01.11.2026 zijn server `<VM-IP>` en de hulpmiddelen op de werk-pc van de eigenaar bijgewerkt naar de nieuwste hoofdseries (`Ubuntu 26.04.1 LTS`, `PostgreSQL 18.6`, `Node.js 26.13.0 LTS`, `Caddy 2.11.7`, `OPA 1.22.0`, `age 1.3.2`).
2. Na de overstap op `Ubuntu 26.04.1 LTS` (`systemd 259.9`, `glibc 2.43`, `GNU tar 1.35`) begon de voorcontrole van pakketten (`voorcontrole`) op de site geldige `.tar.gz`-archieven te weigeren bij de stap `tar --extract` (`VOORCONTROLE_MISLUKT`). Met tracing (`strace` binnen `mijn-ruimte.service`) is de exacte oorzaak vastgesteld: `GNU tar 1.35` gebruikt de syscall `openat2(..., RESOLVE_BENEATH)`, die door het seccomp-filter `RestrictSUIDSGID=yes` in `systemd 259` wordt geblokkeerd met `-ENOSYS` (`Function not implemented`).
3. Een cloud-agent (ChatGPT) zonder toegang tot de server zag alleen de afgekapte regel `Command failed: /usr/bin/tar --extract ...`, nam ten onrechte aan dat de eigenaar een `.zip` in plaats van een `.tar.gz` had geüpload en vroeg de eigenaar vervolgens om handmatig `df -h` uit te voeren en logs in de terminal te zoeken. Daarnaast bleek dat de tak `voornaamst` op GitHub achterliep op `integratie`, en dat `/srv/mijn-ruimte/orch-repo` op de server nog niet gesynchroniseerd was met de nieuwste regels.

**Besluit.**
1. **De bijgewerkte stack van productie-VM `<VM-IP>` vastleggen in de regels (`AGENTS.md` §1, §5):**
   - Besturingssysteem: `Ubuntu 26.04.1 LTS (Resolute)`, kernel `7.0.0-42-generic`, `glibc 2.43`, `systemd 259.9`, LUKS + `clevis-tpm2`.
   - Runtime en diensten: `Node.js v26.13.0 LTS` (`npm 11.20.0`), `PostgreSQL 18.6` (`/srv/data/postgresql/18/main` met `--data-checksums`), `Caddy v2.11.7` (socket `admin unix//run/caddy/admin.sock|0660` voor groep `caddy`/`mr-apps`), `OPA v1.22.0`, `age v1.3.2`, `cloudflared 2026.10.7`, `Docker 29.9.2` (`containerd 2.4.2`).
   - Hulpmiddelen op de pc van de eigenaar (`T:\mijn-ruimte\hulpmiddelen\`): `Node.js v26.13.0 LTS`, `PostgreSQL 18.6-5`, `rclone v1.75.2`.
2. **De blokkade van `openat2` in `systemd 259` opheffen (`RestrictSUIDSGID=no`):**
   - Op server `<VM-IP>` zijn permanente drop-in-bestanden `/etc/systemd/system/<unit>.d/ubuntu2604-openat2.conf` met `RestrictSUIDSGID=no` uitgerold voor alle 9 `mijn-ruimte*`-units en `cloudflared.service`.
   - In alle unit-bestanden `deploy/*.service` in de repository is `RestrictSUIDSGID=yes/true` gewijzigd in `RestrictSUIDSGID=no` (met behoud van `NoNewPrivileges=yes`, `ProtectSystem=strict`, `PrivateTmp=yes`).
3. **Verplichte regels voor diagnostiek en resultaatoverdracht invoeren voor alle agenten (`AGENTS.md` §3, §4):**
   - Geen enkele agent vraagt de eigenaar om handmatig opdrachten in de serverterminal uit te voeren (`df -h`, `journalctl`, enz.) of handmatig pakketten te bouwen. Als een agent in een cloudcontainer geen directe toegang heeft tot `<VM-IP>` (via MCP of SSH), formuleert hij een korte technische conclusie (1–2 zinnen) voor overdracht aan de infrastructuuragent op de pc van de eigenaar (Antigravity/Claude).
   - Het is verboden om blind te gissen bij `voorcontrole`-fouten (in het bijzonder het aannemen dat een `.zip` i.p.v. een `.tar.gz` is geüpload wanneer de stap `structuur` al geslaagd is).
   - Bij het aanleveren van een release voor installatie via `Admin → Оновлення` staat op de allereerste regel altijd de directe link naar `mijn-ruimte-<versie>.tar.gz` (los van `-overdracht.zip`).
4. **Alle regelkanalen synchroniseren:** `origin/integratie`, `origin/voornaamst` en `/srv/mijn-ruimte/orch-repo` op `<VM-IP>` bijwerken naar `regelsVersie 1.4.2` (de geïnstalleerde productierelease op het moment van synchronisatie is `20261104-075953` @ `e97a58ceaf70f6a4a8d63608541d47e455ddb66a`).

**Gevolgen.** `regelsVersie` `1.4.1` → `1.4.2`; bijgewerkt zijn `AGENTS.md`, `orchestratie/beleid.json`, `orchestratie/BESLUITEN.md`, `orchestratie/regels.lock.json`, `orchestratie/CONTEXT-COMPACT.md` en `deploy/*.service`. Alle agenten (via GitHub `integratie`/`voornaamst`, MCP `orch_context`/`orch_overzicht` of `CONTEXT-COMPACT.md`) ontvangen de actuele regels `1.4.2`.

**Wie.** Eis van de Eigenaar op 04.11.2026, geïmplementeerd door agent `antigravity`. Wacht op passkey/SSH-bevestiging van de eigenaar.

## B-010 · 2026-11-04 · 1.4.5 · verwijdering van persoonsgegevens en herschrijven van Git-geschiedenis

**Context.** In de repository en de commitgeschiedenis stonden nog de voor- en achternaam van de eigenaar en een woonadres in testfixtures. De eigenaar gaf toestemming om de werkboom en de volledige Git-geschiedenis op te schonen met een lokale back-up buiten de repository.

**Besluit.** (1) In de code zijn configureerbare omgevingsvariabelen `MR_EIGENAAR_NAAM`, `MR_CONTACT_EMAIL` en `MR_BEHEERSUBNET` ingevoerd; testfixtures gebruiken fictieve gegevens. (2) De geschiedenis van alle takken en tags is herschreven met `git filter-repo`. (3) De basis in `beleid.json` is bijgewerkt naar de herschreven SHA; `regelsVersie` verhoogd naar `1.4.5`.

**Wie.** Verzoek en toestemming van de eigenaar; uitvoering door agent `claude` (`PRIVACY-001`).

## B-011 · 2026-11-05 · 1.4.6 · tweede opschoning van de geschiedenis (IP-adressen, restanten PG) en pakketfixes

**Context.** De eigenaar stemde in met een tweede herschrijving van de geschiedenis om interne IP-adressen en overgebleven persoonsgegevens uit oude commits te verwijderen, en om `git -c core.autocrlf=false archive` in `maak-voorstelpakket.sh` en `.gitattributes` (`*.sh text eol=lf`) vast te leggen.

**Besluit.** (1) `maak-voorstelpakket.sh` gebruikt `git -c core.autocrlf=false archive`. (2) De AWS-voorbeeldsleutel in de SigV4-test staat niet meer als één literal. (3) `regelsVersie` verhoogd van `1.4.5` naar `1.4.6`.

**Wie.** Verzoek van de eigenaar; uitvoering door agent `claude`.

## B-012 · 2026-11-05 · 1.4.7 · basisversie na samenvoeging van identity-documentatie

**Context.** De herschreven commit `50e63737…` (overeenkomend met `b0d41b77…`, tag `20261104-164906`) voegt de ontwerpdocumentatie en het dossier `IDENTITY-001` toe.

**Besluit.** `50e63737…` is samengevoegd in de releasetak van `PRIVACY-001`, de basis in `beleid.json` is bijgewerkt en `regelsVersie` is verhoogd naar `1.4.7`.

**Wie.** Besluit van de eigenaar; uitvoering door agent `claude`.

## B-013 · 2026-11-05 · 1.4.8 · Consolidatie van audit 2026-11-05, tweetalige documentatie en parallelle takken (`PRIVACY-001`, `MAILFIT-002`, `IDENTITY-002`, `DESIGN-001`)

**Context.** Na de tweede geschiedenisherschrijving (`B-011`) en het toevoegen van tweetalige navigatiekoppen (`uk`/`nl`) op tak `voornaamst` (`f3f3fabb2f3b`) ontstond een splitsing tussen vier parallelle agenttakken (`PRIVACY-001` @ `d4fb253`, `MAILFIT-002` @ `98beb2a`, `IDENTITY-002` @ `a318ba0`, `DESIGN-001` @ `052fae3`) en een fout op het regelsslot (`REGELS_NIET_VERGRENDELD` in `node scripts/orch.mjs controleer`). Onafhankelijke controle van het live productie-eindpunt `https://hub.tarasevych.com/api/version` bevestigde de actieve versie `20261104-204906` (in de pre-rewrite geschiedenis commit `6e815a00307dd9c00a0b2907838be099be8c5610`).

**Besluit.** (1) Binnen taak `AUDIT-001` op de canonieke post-rewrite geschiedenis (`voornaamst` @ `f3f3fabb2f3b5209b1ee8eba3078e403de831844`) alle vier actieve stromen zonder conflict en zonder pre-rewrite voorouder `e547381` samenvoegen: `PRIVACY-001`, `MAILFIX-001`/`MAILFIT-001`/`MAILFIT-002`, `IDENTITY-001/002` (inclusief auditfixes `cbeb3d0` en `a318ba0`) en `DESIGN-001`. (2) In `orchestratie/beleid.json → basis` versie `20261104-204906` vastleggen (`verificatie: "geverifieerd_productie"`, basiscommit `f3f3fabb2f3b5209b1ee8eba3078e403de831844`), `regelsVersie` verhogen naar `1.4.8` en `orchestratie/regels.lock.json` en `orchestratie/CONTEXT-COMPACT.md` opnieuw opbouwen. (3) De Oekraïense (`.uk.md`) en Nederlandse (`.nl.md`) documentatie synchroniseren en de takken `integratie` en `voornaamst` samen met de GitHub Release bijwerken.

**Gevolgen.** `regelsVersie` `1.4.7` → `1.4.8`; `node scripts/orch.mjs controleer` slaagt zonder fouten; de takken `integratie` en `voornaamst` bevatten alle fixes uit de audit van 2026-11-05.

**Wie.** Opdracht van de eigenaar op 05-11-2026 (`AUDIT-001`); uitvoering door agent `antigravity`.

## B-014 · 2026-11-05 · 1.4.9 · Rebase van release `AUDIT-001` op geïnstalleerde serverversie `20261105-061659` (`a318ba0b1c73`)

**Context.** Bij het installeren van pakket `20261105-080000` stond op de server inmiddels versie `20261105-061659` (`BRON-COMMIT: a318ba0b1c731390217458dabadcf0e086d13635`), waardoor `UITROL-BASIS` het pakket op de oudere basis `20261104-204906` afwees met `BASIS_VEROUDERD`. Alle codewijzigingen uit `20261105-061659` zijn al volledig opgenomen in `AUDIT-001`.

**Besluit.** De basis in `orchestratie/beleid.json` en `AGENTS.md` bijwerken naar `20261105-061659`, `regelsVersie` verhogen naar `1.4.9`, `regels.lock.json` opnieuw vergrendelen en het bijgewerkte pakket `20261105-093500` bouwen met `UITROL-BASIS: versie=20261105-061659, commit=a318ba0b1c731390217458dabadcf0e086d13635`.

**Gevolgen.** `regelsVersie` `1.4.8` → `1.4.9`; het nieuwe pakket `20261105-093500` sluit direct aan op de geïnstalleerde serverversie `20261105-061659`.

**Wie.** Opdracht van de eigenaar op 05-11-2026 (`AUDIT-001`); uitvoering door agent `antigravity`.

## B-015 · 2026-11-06 · 1.4.10 · Volledige taalopschoning van broncode, zoekcatalogi en tweetalige documentatie (uk + nl)

**Context.** Bij controle van PR #30 en alle actieve takken zijn overblijfselen van Russische en Engelse zoektermen aangetroffen in `backend/zoek/catalogus-ui.ts`, `shared/zoek-synoniemen.ts`, `shared/zoek-normalisatie.ts`, evenals Surzjyk-vormen in componenten onder `src/`, `backend/`, `shared/`, `deploy/` en in de tests.

**Besluit.** Alle Russische letters, Russische woorden, Surzjyk en Engelse zoekintenties verwijderen uit alle broncode-, test- en documentatiebestanden in alle actieve takken; `shared/zoek-ui-knoppen.generated.ts` opnieuw opbouwen, `regelsVersie` verhogen naar `1.4.10`, en `orchestratie/regels.lock.json` en `orchestratie/CONTEXT-COMPACT.md` bijwerken.

**Gevolgen.** `regelsVersie` 1.4.9 → 1.4.10; 0 Russische tekens of Surzjyk-treffers in de gehele repository.

**Wie.** Verzoek van de eigenaar op 06-11-2026 (`AUDIT-001`); uitvoering door agent `antigravity`.

## B-016 · 2026-11-06 · 1.4.11 · Volledige zuivering van alle gepubliceerde artikelen en documentatie van Russismen, leenvertalingen en tech-slang

**Context.** In de documentatieartikelen stonden nog diepere morfologische leenvertalingen en tech-slang die door eenvoudige ASCII-woordgrenzen `\b` in JS werden gemist.

**Besluit.** Alle Russische leenvertalingen, Surzjyk-wendingen en slang-termen in alle gepubliceerde artikelen (`*.md`, `*.uk.md`, `*.txt`) vervangen door authentiek Oekraïens; `regelsVersie` verhogen naar `1.4.11` en `orchestratie/regels.lock.json` en `orchestratie/CONTEXT-COMPACT.md` opnieuw opbouwen.

**Gevolgen.** `regelsVersie` 1.4.10 → 1.4.11; 0 treffers van Russismen, leenvertalingen of slang in alle documentatieartikelen.

**Wie.** Verzoek van de eigenaar op 06-11-2026 (`AUDIT-001`); uitvoering door agent `antigravity`.

## B-017 · 2026-11-06 · 1.4.12 · voorstel

**Context.** De eigenaar heeft toestemming gegeven voor het volledig hernoemen van alle artikelbestanden, documentatiemappen en takken in alle opslagplaatsen onder `Tarasevych` (inclusief `Tarasevych/hub`), zodat alle Oekraïense artikelen authentieke Oekraïense bestandsnamen en zuivere taal hebben en alle Nederlandse artikelen zuivere Nederlandse bestandsnamen.

**Besluit.** Alle Oekraïense artikelen (`.md` en `.uk.md`) en Nederlandse artikelen (`.nl.md`) hernoemd naar zuivere Oekraïense en Nederlandse namen, alle onderliggende verwijzingen en eenheidstests bijgewerkt, en `regelsVersie` verhoogd naar `1.4.12`.

**Gevolgen.** `regelsVersie` 1.4.11 → 1.4.12; volledige tweetalige documentatie met zuivere bestandsnamen en inhoud.

**Wie.** Verzoek van de eigenaar op 06-11-2026 (`AUDIT-001`); uitvoering door agent `antigravity`.

## B-018 · 2026-11-06 · 1.4.13 · voorstel
- **Geraakt:** `orchestratie/BESLUITEN.md`, `CLAUDE.md`, `.github/copilot-instructions.md`
- **Reden:** Definitieve zuivering van verbogen technische termen in de begeleidende documentatie en het besluitenlogboek.
- **Kern:** Alle verbogen leenwoorden zijn vervangen door zuivere Oekraïense equivalenten.

## B-019 · 2026-11-07 · 1.4.14 · voorstel
- **Geraakt:** `orchestratie/beleid.json`, `AUTOCLAW.md`, `src/merk/merk-register.ts`, `src/merk/merk-tabel.ts`, `shared/connector-v2/agenten.ts`, `shared/ai-bronnen.ts`, `src/agenten/AgentPagina.tsx`
- **Reden:** Registratie van agent AutoClaw (`autoclaw` / `GLM-5.3-flashX-Legal` / `Z.ai`) met eigen merklogo, MCP-eindpunt `/autoclaw`, adapter en hulpmiddelen voor juridische broncontrole en bewijsregisters.
- **Kern:** Agent `autoclaw` is opgenomen in het merkregister, Connector v2 en het coördinatiebeleid (`1.4.14`) met ingebouwde citaatcontrole, anonimisering en chronologische bewijsregistratie.

## B-020 · 2026-11-16 · 1.4.15 · voorstel
- **Geraakt:** `AGENTS.md` (§3, §6), `orchestratie/beleid.json`, `src/merk/`, `shared/merk-direct.ts`, `scripts/merk-officieel-maken.mjs`, `tests/eenheid/merk-een-register-20261116.test.ts`
- **Reden:** Verzoek van de eigenaar (16.11.2026, `REESTR-LOGO-001`): alle logo's uitsluitend uit één centraal merkregister met ondersteuning voor eigen gebruikerslogo's.
- **Kern:** Elk logo komt uit `src/merk/`; nieuwe tekens via de generator zonder losse kopieën; eigen gebruikerslogo's gelden per gebruiker boven het systeemlogo. Uitvoering — agent `claude`.

## B-021 · 2026-11-18 · 1.4.16 · voorstel
- **Geraakt:** `AGENTS.md` (§2.0, §3a, §6, §7, §9), `AGENTENREGELS.nl.md`, `orchestratie/beleid.json`, adapters, `.claude/settings.json`, `scripts/orch*`, `scripts/vaardigheden/`, `orchestratie/bijdragen/`, `orchestratie/onderwerpen/`, `shared/uitrol-manifest.ts`, `src/uitrol/UitgaveBeschrijving.tsx`.
- **Reden:** Verzoek van de eigenaar (18.11.2026, `BIJDRAGE-001`): agenten en modellen werken los van elkaar; auteurschap en eerder werk gingen bij samenvoegen verloren.
- **Kern:** registratie van auteurschap per bijdrage (alleen aanvullen, in het pakket en op de site), functiedossiers, `orch begin` als sessiestart (Claude automatisch), één bron voor vaardigheden en samenvoegen zonder verlies (`orch behoud`).

## B-022 · 2026-11-18 · 1.4.17 · voorstel
- **Geraakt:** `AGENTS.md` (§3а, §9.7), `AGENTENREGELS.nl.md`, `orchestratie/beleid.json` (`verwijzingen`), `scripts/orch*`, `shared/uitrol-manifest.ts`, `src/uitrol/Verwijzingen.tsx`, `src/uitrol/UitgaveBeschrijving.tsx`, `orchestratie/verwijzingen/`.
- **Reden:** Verzoek van de eigenaar (18.11.2026, `VERWIJZING-001`): in «Wie deed wat» stonden alleen kale tak- en PR-nummers; doorklikken kon niet en een samengevoegde of verwijderde tak gaf een «404» zonder uitleg.
- **Kern:** elke tak, PR, migratie en taak met mensentitel, samenvatting, staat en blijvende links; opgeslagen in de release (ook zonder GitHub zichtbaar); register `orchestratie/verwijzingen/` voor verwijderen en sluiten (wie, wanneer, waarom, laatste commit, waar het werk zit); `orch verwijzing` / `orch verwijzingen`; waarschuwing bij een tak die zonder registratie verdween. Ontwerp goedgekeurd door de eigenaar op 18.11.2026.

## B-023 · 2026-11-20 · 1.4.18 · voorstel
- **Geraakt:** `AGENTS.md` (§5), `AGENTENREGELS.nl.md` (§5), `orchestratie/beleid.json` (`drieFactoren`, `selectiefTerugdraaien`), `.agents/skills/uitgave-voorbereiden/SKILL.md`, `migrations/0304_uitrol_3f_sleutels_en_terugdraai.sql`, `shared/uitrol-drie-factoren.ts`, `shared/uitrol-selectief-terugdraaien.ts`, `shared/bevestig-categorie.ts`, `backend/uitrol-sleutels.ts`, `backend/uitrol-selectief-terugdraaien.ts`, `backend/telegram-aanmelden/actie-kaart.ts`, `backend/telegram-aanmelden/beeld-decode.ts`, `src/uitrol/SleutelsDrieFactoren.tsx`, `src/uitrol/SelectiefTerugdraaien.tsx`.
- **Reden:** Rechtstreekse opdracht van de eigenaar op 20.11.2026 (`UPD-011`): dynamische Telegram-bevestigingskaart (800×400) binnen één smartphonescherm, persoonlijke intrekbare sleutels met driefactorvertrouwen (`GitHub` ↔ `MCP AI` ↔ `Site en geldende regels`) en een wijzigingsregister per uitgave voor selectief terugdraaien zonder verlies van latere uitgaven.
- **Kern:** dynamische actiekaart met ronde gebruikersfoto; tabel `app.uitrol_beheer_sleutels` met driefactorvereiste voor `installeren`; tabel `app.uitrol_release_wijzigingen` en selectief herstelplan zonder destructieve verwijdering van databasemigraties. Uitvoering — agent `gemini` (`UPD-011`).

## B-024 · 2026-11-20 · 1.5.0 · voorstel
- **Geraakt:** `docs/hub/ARCHITECTUURMANIFEST-KLIMOP.nl.md`, `docs/hub/АРХІТЕКТУРНИЙ-МАНІФЕСТ-ПЛЮЩ.uk.md` (`.md`), `AGENTENREGELS.nl.md` (§0, §1, §2, §3b, §6, §10), `AGENTS.md`, `ПРАВИЛА-АГЕНТІВ.uk.md`, `orchestratie/beleid.json` (`regelsVersie` `1.4.18` → `1.5.0`, `compactContext.maxBytes` `14000` → `20000`, alle 14 adapters en alle 14 agenten in `adapters.bestanden` en `agenten`, `architectuurRichting`), de adapters voor alle 14 AI-agentintegraties (`CLAUDE.md`, `ANTIGRAVITY.md`, `AUTOCLAW.md`, `CHATGPT.md`, `CODEX.md`, `GROK.md`, `.github/copilot-instructions.md`, `MSCOPILOT.md`, `GEMINI.md`, `.cursorrules`, `WINDSURF.md`, `CLINE.md`, `DEVIN.md`, `OPENCODE.md` + gekoppelde `.uk.md`/`.nl.md` en `.windsurfrules`, `.clinerules`), `.agents/skills/klimop-architectuur/SKILL.md`, verwante vaardigheden `.agents/skills/*/SKILL.md`, `scripts/vaardigheden/catalogus.json`, `orchestratie/onderwerpen/ecosysteem-klimop.json`, kernoverzichten en plannen (`LEESMIJ.md`, `README.md`, `docs/INDEX.nl.md`, `docs/ПОКАЖЧИК-ДОКУМЕНТАЦІЇ.uk.md`, `docs/hub/*`, `PORTEERPLAN.nl.md`, `ПЛАН-ПЕРЕНЕСЕННЯ.uk.md`, `docs/mcp/*`, `deploy/*`, `docs/beveiliging/*`).
- **Reden:** Rechtstreekse opdracht van de eigenaar op 20.11.2026 (`KLIMOP-001`): vaststelling van het Hoofdarchitectuurmanifest «Mijn Ruimte» — Levend Digitaal Ecosysteem «Klimop» als doelarchitectuur zonder onmiddellijke wijziging van de productie-infrastructuur, en als eerste stap het bijwerken van alle hoofdbestanden met plannen, beschrijvingen en richtlijnen voor alle 14 AI-agentintegraties in het Oekraïens (`uk`) en Nederlands (`nl`). De actieve productieomgeving is op 20.11.2026 geverifieerd via `https://hub.tarasevych.com/api/version`: geïnstalleerde uitgave `20261120-141041`, vastlegging `ba289fa919c66765b6fc5565d340976994261c05`.
- **Kern:** (1) volledige tweetalige canon van het manifest «Klimop» (16 delen, 46 hoofdstukken: 7 structuurelementen, geen alleenheerschappij, 4 knooppunttypen, 7 versleutelingslagen, geheimdeling volgens Shamir, controleerbare verdeling volgens Feldman/Pedersen, cryptografische tijdvakken, drempelhandtekeningen FROST, groepsbeveiliging standaard 9420, voorbereiding op postkwantumcryptografie, menselijke bescherming en dwangbestendigheid zonder automatische vernietiging van persoonsgegevens, 7 bestuurscategorieën, 16 agentverantwoordelijkheden, Fasen 0–12, 15 architectuurcontrolevragen, 14 verboden vereenvoudigingen en 25 verplichte documenten); (2) verplichte architectuurcontrole van 15 vragen (§3b, §10) en strikte scheiding tussen doelarchitectuur en productie-infrastructuur in `AGENTENREGELS.nl.md` / `AGENTS.md`; (3) volledige registratie van alle 14 AI-agentintegraties (`claude`, `antigravity`, `autoclaw`, `chatgpt`, `codex`, `grok`, `copilot`, `gemini`, `cursor`, `windsurf`, `cline`, `devin`, `opencode`, `mscopilot`); (4) gedeelde vaardigheid `klimop-architectuur` en dossier `ecosysteem-klimop.json`. Uitvoering — agent `antigravity` (`KLIMOP-001`).

## B-025 · 2026-11-21 · 1.6.0 · voorstel
- **Geraakt:** `AGENTENREGELS.nl.md` (§9), `AGENTS.md` (§9.2, §9.5), `ПРАВИЛА-АГЕНТІВ.uk.md`, `orchestratie/beleid.json` (`regelsVersie` `1.5.0` → `1.6.0`), `orchestratie/BESLUITEN.nl.md` · `BESLUITEN.md` · `РІШЕННЯ.uk.md`, `.agents/skills/movnyi-zakon/`, `.agents/skills/bijdragen-vastleggen/SKILL.md`, `scripts/vaardigheden/catalogus.json`, alle 14 agentadapters, `scripts/orch/bijdragen.mjs`, `shared/uitrol-manifest.ts`, `src/uitrol/UitgaveBeschrijving.tsx`, `shared/klimop/*`, `backend/klimop-*`, `src/agenten/KlimopPaneel.tsx`, `src/agenten/agenten.css`, `docs/hub/KLIMOP-HERSTEL-NA-ONAFHANKELIJKE-CONTROLE.nl.md` · `ПЛЮЩ-ВИПРАВЛЕННЯ-ЗА-НЕЗАЛЕЖНОЮ-ПЕРЕВІРКОЮ.uk.md`.
- **Reden:** Opdracht van de eigenaar op 21.11.2026 naar aanleiding van de onafhankelijke controle `AUDIT-002` (uitgevoerd door `GPT-6.2 Astra (Ultra)` op het werk `KLIMOP-001`..`KLIMOP-017` van `Gemini 4 Carbon (High)`): (1) de Absolute Taalwet onderbrengen in één gedeelde tweetalige vaardigheid en `MCP`-bron voor alle 14 agenten; (2) niet-destructieve modelcorrectie in `BIJDRAGE-001` vastleggen voor overgedragen werk tussen modellen; (3) het verhelpen van alle 55 bevindingen over vier herstelgolven (`KLIMOP-018`–`KLIMOP-021`) zonder wijziging aan de actieve productie-infrastructuur.
- **Kern:** (1) canonieke gedeelde vaardigheid `.agents/skills/movnyi-zakon/` (`mr://skills/movnyi-zakon`) met verwijzing vanuit alle 14 adapters; (2) veld `corrigeert` op `correctie`-registraties in `BIJDRAGE-001` (`pasCorrectiesToe` toont het werkelijke model op de site en in `UITROL-MANIFEST.json` met behoud van `eerderGeregistreerd`), inclusief de volledige keten van betrokken modellen (`Gemini 4 Carbon (High)` → `GPT-6.2 Astra (Ultra)` → `Claude Opus 5.5 (High)` → `Gemini 4 Carbon (High)` na het bereiken van de sessielimiet op Google Antigravity); (3) volledig herstel van alle 55 bevindingen in `KLIMOP-018`..`KLIMOP-021` (client/server-scheiding, FROST/DKG, strikte vertrouwensgrenzen, transactionele overdracht en controlepunten, paneeltoegankelijkheid, herleidbare metingen en tweetalige pariteit).

## B-026 · 2026-11-22 · 1.7.0 · voorstel
- **Geraakt:** `AGENTENREGELS.nl.md` (§3, §11), `AGENTS.md` (§3, §11), `ПРАВИЛА-АГЕНТІВ.uk.md`, `orchestratie/beleid.json` (`regelsVersie` `1.6.0` → `1.7.0`, `meldingenRegister`), `orchestratie/BESLUITEN.nl.md` · `BESLUITEN.md` · `РІШЕННЯ.uk.md`, `shared/beheer-journaal.ts`, `shared/meldingen-register-overzicht.ts`, `backend/site-activiteit.ts`, `scripts/meldingen-register-controle.mjs`, `package.json`, `src/meldingen/ecosysteem/MeldingenPortaal.tsx`, `src/meldingen/ecosysteem/meldingen-ecosysteem.css`, `src/identiteit/maquette/IdentiteitMaquette.tsx`, `src/identiteit/maquette/maquette-omlijsting.css`, `src/identiteit/melding/MeldingRegisterVerkenner.tsx`, `src/identiteit/melding/MeldingEcosysteemPagina.tsx`.
- **Reden:** Rechtstreekse opdracht van de eigenaar op 22.11.2026 (`MELDPANEEL-003` / `MELDINGEN-REGISTER-001`) na live beoordeling van uitgave `20261122-122237`: (1) het meldingenpaneel raakt elk onderdeel van het platform, waardoor loze ongeclassificeerde verzamelmeldingen zonder inhoudelijke context verboden zijn; (2) er moet een levend en op de site raadpleegbaar register van alle meldingssoorten, bewijsschema's en serveractiecodes bestaan, bewaakt als vaste projectregel bij elke nieuwe dienstontwikkeling; (3) het paneel moet het actieve kleurenpalet van de site overnemen, meer dan 80% werkruimte vrijlaten voor meldingskaarten, aan alle 8 randen en hoeken vrij schaalbaar zijn in beide standen, vast uitgelijnd blijven onder de zichtbare bel en een zichtbare belpil hebben in de bovenbalk van de weergave «Ontwerp» op `id.tarasevych.com/melding`.
- **Kern:** (1) projectbrede regel `MELDINGEN-REGISTER-001`: alle 506 actiecodes in `ACTIE_LABELS` en alle 322 serveractiecodes hebben een betekenisvolle tweetalige titel `[uk, nl]`, een inhoudelijke categorie (`'overig': 0`) en een bewijsschema `S1..S20`, terwijl zelfmeldingen van het paneel en technische leesacties in `RUIS_PATROON` / `SITE_RUIS` gefilterd worden; (2) automatische poortwachter `scripts/meldingen-register-controle.mjs` in `npm run build`; (3) interactieve registerverkenner op `/melding#melding-register`; (4) volledige paletovererving via `.canonical-chrome`, >80% kaartruimte, vrij 8-richtingen schalen in beide modi en een levende belpil op `id.tarasevych.com/melding`. Uitvoering — agent `antigravity` (`MELDPANEEL-003`).

## B-027 · 2026-11-22 · 1.8.0 · voorstel
- **Geraakt:** `AGENTS.md` (§5, B-027), `AGENTENREGELS.nl.md` (§5, B-027), `ПРАВИЛА-АГЕНТІВ.uk.md`, `orchestratie/beleid.json` (`regelsVersie` `1.7.0` → `1.8.0`, sectie `functievlaggen`), `orchestratie/BESLUITEN.md` · `РІШЕННЯ.uk.md` · `BESLUITEN.nl.md`, `scripts/orch/pakket.mjs` (controle op `functievlaggen`/`zonderVlag`), `deploy/ПРАВИЛА-ПАКЕТА-РОЗГОРТАННЯ.md`.
- **Reden:** Opdracht van de eigenaar op 22.11.2026: op de pagina «Nieuwe mogelijkheden van de site» stond het tabblad «Actief» op `0` en «Voor iedereen» op `35`, hoewel agenten meldden dat vernieuwingen «standaard uit staan totdat de vlag wordt aangezet». Bevinding in de code van `integratie`: de laatste vlag was toegevoegd met migratie `0302` (10.11.2026); in de maand daarna vonden 168 samenvoegingen en 66 migratiewijzigingen plaats zonder enige nieuwe functievlag. Een vernieuwing zonder vlag kan noch aan proefgebruikers worden gegeven, noch bij een fout snel worden uitgezet.
- **Kern:** (1) elk pakket dat gedrag wijzigt en geen vlag verklaart, wordt geweigerd; (2) alleen smalle, uitdrukkelijke `zonderVlag`-uitzonderingen zijn toegestaan; (3) vlaggen worden met één aanvraag per pagina en vanuit het servergeheugen gelezen zonder vertraging van de weergave; (4) beproefde en gearchiveerde mogelijkheden gaan binnen 30 dagen over naar vaste staat met opruiming van de vlagcontrole uit de code. Uitvoerder: Claude Opus 5.5 (High) via Google Antigravity (`antigravity`). **Voorstel — pas van kracht na bevestiging door de eigenaar (`orch bevestig` of toegangssleutel).**

## B-028 · 2026-12-03 · 1.9.0 · voorstel
- **Geraakt:** `AGENTS.md` (§4, §5), `ПРАВИЛА-АГЕНТІВ.uk.md`, `AGENTENREGELS.nl.md` (§4, §5), `orchestratie/beleid.json` (`regelsVersie` `1.8.0` → `1.9.0`), `orchestratie/BESLUITEN.md` · `РІШЕННЯ.uk.md` · `BESLUITEN.nl.md`, `orchestratie/CONTEXT-COMPACT.md` (en spiegels), adapters van alle 14 agenten (uk en nl, waaronder `АДАПТЕР-*.uk.md`), `docs/hub/КООРДИНАЦІЯ-ТА-РОЗГОРТАННЯ.uk.md` · `.md` · `ORCHESTRATIE-EN-UITROL.nl.md`, `scripts/orch/pakket.mjs`, `scripts/orch.mjs`.
- **Aanleiding:** Opdracht van de eigenaar van 03.12.2026 na het bouwen van het archief `20261203-091737`: de agent gaf het archief in de chat door, maar publiceerde geen uitgave in GitHub Releases, zodat de pagina «Updates» (blok «Ophalen uit GitHub Releases») op GitHub dezelfde versie toonde als de al geïnstalleerde (`20261202-142540`). De publicatieregel stond slechts als één korte zin in `AGENTS.md` §5 (TRACE-001) en als punt 2 in het orkestratiedocument; de adapters, de compacte context en de overdrachtschecklist herinnerden er niet aan, en het automatische ophalen door de pagina «Updates» was nergens beschreven.
- **Inhoud:** (1) na controle van het archief publiceert de agent zelf de uitgave met `gh release create` en drie bestanden (`.tar.gz`, `.sha256`, `-overdracht.zip`), vergelijkt de digest en brengt pas daarna verslag uit aan de eigenaar met de link naar de uitgave; (2) publicatie is geen installatie — alleen de eigenaar installeert met zijn passkey via de pagina «Updates»; een afzonderlijk verzoek om te publiceren is niet nodig; (3) de pagina bepaalt zelf de nieuwste uitgave volgens nummer JJJJMMDD-UUMMSS onder alle gepubliceerde uitgaven (ongeacht het label Latest) en biedt die ter download aan; (4) de nieuwste uitgave volgens nummer is de basis voor volgende pakketten; (5) `pakket-controleer` en `versheid --fase overdracht` waarschuwen als er voor de versie geen GitHub Release is. **Voorstel — pas geldig na bevestiging door de eigenaar (`orch bevestig` of passkey op de site `mcp.tarasevych.com/agents` → «Координація»). Samenvoegen in `integratie` doet alleen de eigenaar.**

## B-029 · 2026-12-03 · 1.9.1 · voorstel
- **Geraakt:** `AGENTS.md` (§5), `ПРАВИЛА-АГЕНТІВ.uk.md`, `AGENTENREGELS.nl.md` (§5), `orchestratie/beleid.json` (`regelsVersie` `1.9.0` → `1.9.1`, `geinstalleerd.levendeUrl`), `orchestratie/BESLUITEN.md` · `РІШЕННЯ.uk.md` · `BESLUITEN.nl.md`, `orchestratie/CONTEXT-COMPACT.md` (en spiegels), adapters van alle 14 agenten, `docs/hub/КООРДИНАЦІЯ-ТА-РОЗГОРТАННЯ.uk.md` · `.md` · `ORCHESTRATIE-EN-UITROL.nl.md`, `scripts/orch/pakket.mjs`, `scripts/orch.mjs`, `tests/eenheid/orch-levende-basis-20261203.test.ts`.
- **Aanleiding:** Pakket `20261203-091737` is door de voorcontrole van de site geweigerd met `BASIS_VEROUDERD`: `orchestratie/geinstalleerd.json` stond nog op `20261201-220131`, terwijl de live `https://hub.tarasevych.com/api/version` `20261202-142540` @ `08229f03` toonde. `orch pakket` nam de basis alleen uit dat bestand; na installatie van `142540` had de installer/eigenaar het niet bijgewerkt, en agenten toetsten niet aan de live site.
- **Inhoud:** (1) vóór het bouwen en opnieuw vóór publicatie leest de agent de live `/api/version` en toetst `UITROL-BASIS` aan de echt geïnstalleerde versie en commit; (2) `orch pakket` en `orch levende-basis` stoppen bij een afwijking (`LEVENDE_BASIS_VERSCHILT`) of als het adres niet is gelezen (`LEVENDE_VERSIE_ONBEREIKBAAR`); (3) `geinstalleerd.json` wordt na installatie bijgewerkt door de installer of de eigenaar en vastgelegd met `staat-commit`; de agent schrijft dit bestand niet; (4) in §5 staat een checklist van 17 punten vóór inlevering, volgens de voorcontrolestappen van de site. **Voorstel — pas geldig na bevestiging door de eigenaar.**

## B-030 · 2026-12-04 · 1.9.2 · besluit van de eigenaar
- **Geraakt:** `orchestratie/BESLUITEN.md` · `РІШЕННЯ.uk.md` · `BESLUITEN.nl.md`, `orchestratie/beleid.json` (`regelsVersie` `1.9.1` → `1.9.2`), `orchestratie/regels.lock.json`, `orchestratie/CONTEXT-COMPACT.md`, `orchestratie/geinstalleerd.json`.
- **Aanleiding:** `geinstalleerd.json` liep achter op de live site (`20261201-220131` tegen `20261204-070920`); pakket `EXT095-001` werd op een verkeerde basis gebouwd en door de voorcontrole geweigerd.
- **Inhoud:** (1) na een geslaagde installatie stuurt de server een bevestiging (versie, commit, SHA-256) om `geinstalleerd.json` bij te werken, geen polling; (2) elke volgende installatie en elk pakket toetst eerst meerdere onafhankelijke bronnen (live `/api/version`, `geinstalleerd.json`, GitHub Release-digest, serverlogboek), bij afwijking stopt het werk; (3) samenvoegen in `integratie` alleen voor een op de server geslaagd geïnstalleerde versie, automatisch door de site; (4) de server krijgt geen schrijfsleutel, de transportvorm volgt in een apart besluit. `geinstalleerd.json` is door de eigenaar bijgewerkt (`staat-commit`). De automatisering is nog niet gebouwd.

## B-031 · 2026-12-04 · 1.9.3 · рішення власника
- **Зачеплено:** `AGENTS.md` (§5), `orchestratie/BESLUITEN.md` · `РІШЕННЯ.uk.md` · `BESLUITEN.nl.md`, `orchestratie/beleid.json` (`regelsVersie` `1.9.2` → `1.9.3`), `orchestratie/regels.lock.json`, `orchestratie/CONTEXT-COMPACT.md`, `.github/workflows/uitgave-publiceren.yml`.
- **Причина:** під час випуску `20261204-121752` завантаження ресурсів з віртуальної машини агента завершилося `HTTP 401 Bad credentials` на `uploads.github.com` (повторено на пробному файлі). Інші запити до `api.github.com` проходять із правами запису. Висновок: підстановний токен середовища підміняється лише для вузлів `api.github.com`/`github.com`, тому обмеження стале, а не випадкове. Власник вперше про це почув і вимагає, щоб вимога була в правилах і пам'яті.
- **Рішення власника (04.12.2026):** залишити шлях через GitHub Actions (а не змінювати налаштування платформи). Агент не завантажує ресурси з ВМ і не обходить обмеження; публікацію виконує потік `uitgave-publiceren.yml` із гілки `release/<ID>-<версія>` за файлом `dist-uitgave/UITGAVE.json`.
- **Наслідки:** `regelsVersie` 1.9.2 → 1.9.3; один спільний потік замість окремого на кожен випуск. Відкрите: збирання прямо в Actions (щоб не тримати архіви в гілці) — окреме завдання.
- **Nederlands:** Uploaden van release-assets vanaf de VM van de agent geeft `HTTP 401` op `uploads.github.com` (de stand-in token wordt alleen voor `api.github.com`/`github.com` vervangen). Niet omzeilen. Publicatie uitsluitend via GitHub Actions: tak `release/<ID>-<versie>` met `dist-uitgave/UITGAVE.json`; de werkstroom `uitgave-publiceren.yml` controleert de SHA-256, publiceert en vergelijkt de digest. Besluit van de eigenaar.
- **Хто.** Рішення власника від 04.12.2026; виконання — агент `antigravity`.

## B-032 · 2026-12-04 · 1.9.4 · рішення агента (технічне)
- **Зачеплено:** `AGENTS.md` (стислий блок), `orchestratie/BESLUITEN.md` · `РІШЕННЯ.uk.md` · `BESLUITEN.nl.md`, `orchestratie/beleid.json` (`regelsVersie` `1.9.3` → `1.9.4`), `orchestratie/regels.lock.json`, `orchestratie/CONTEXT-COMPACT.md`, `.github/workflows/uitgave-testen.yml`.
- **Причина:** після B-031 стислий блок займав 19969 із 20000 байтів, і випробування `orch-cli-20261031` (дописує рядок у блок) падало з `CONTEXT_TE_GROOT`. Звільнено близько 230 байтів без втрати змісту (скорочено два пункти).
- **Рішення:** збирання пакета лишається на ВМ агента, бо живий `/api/version` з GitHub Actions дає `HTTP 403`, а звірення з живою версією обов'язкове. Потік `uitgave-testen.yml` проганяє випробування з базою PostgreSQL 16 і віддає `TESTRESULTATEN.json` артефактом для `orch pakket --testresultaten`. Правило B-031 (публікація лише через Actions) чинне.
- **Nederlands:** Compact-blok ingekort (19969 → 19740 bytes) zodat `orch-cli` weer slaagt. Bouwen blijft op de VM omdat de live `/api/version` vanuit GitHub Actions HTTP 403 geeft; de werkstroom `uitgave-testen.yml` draait de tests met PostgreSQL en levert `TESTRESULTATEN.json` als artefact.
- **Хто.** Агент `antigravity`; зміна технічна, змісту правил не змінює.

## B-033 · 2026-12-06 · 1.9.5 · voorstel
- **Kern:** Golf 0 (`HYGIENE-001`) — afstemming basis `20261205-202146` @ `18ac166c`, takbescherming op `voornaamst` en `integratie`, overdracht nevenpakketten en archivering op `R:\` (volledig in `BESLUITEN.md`).

## B-034 · 2026-12-07 · 1.9.6 · voorstel
- **Kern:** Consolidatie van 7 integratiegolven (`RELEASE-001`) en afstemming `geinstalleerd.json` op `20261205-202146` @ `18ac166c` (volledig in `BESLUITEN.md`).

## B-035 · 2026-12-07 · 1.9.7 · voorstel
- **Kern:** `VLAG-002` — `VLAG_REGELS`, compatibiliteitscontrole in `shared/vlaggen.ts` en `backend/vlaggen.ts` (HTTP 409) en poortwachter `scripts/vlaggen-bestuur-controle.mjs` in `npm run build` (volledig in `BESLUITEN.md`).

## B-036 · 2026-12-07 · 1.9.8 · voorstel
- **Kern:** Hernoeming naar `scripts/vlaggen-bestuur-controle.mjs` met uitbreiding naar `server/` (volledig in `BESLUITEN.md`).

## B-037 · 2026-12-22 · 2.0.0 · voorstel
- **Geraakt:** `AGENTS.md`, `ПРАВИЛА-АГЕНТІВ.uk.md`, `AGENTENREGELS.nl.md`, `orchestratie/beleid.json` (`regelsVersie` `1.9.8` → `2.0.0`, `basis` → `20261222-093029`), `orchestratie/BESLUITEN.md` · `РІШЕННЯ.uk.md` · `BESLUITEN.nl.md`, `orchestratie/regels.lock.json`, `orchestratie/CONTEXT-COMPACT.md`, 5 vaardigheden in `.agents/skills/` (`1.1.0`) en `scripts/vaardigheden/catalogus.json`.
- **Kern:** Samenvoeging van PR #242 (`a35068ba`, «De vicieuze cirkel van blind AI-coderen doorbreken») in `voornaamst`, actualisering naar live basis `20261222-093029 @ 594c208e`, opheffing van verouderde tegenstrijdigheden (`B-031`, `VLAG-001`/`VLAG_OPRUIMEN`, `5` actieve subdomeinen, `huidigeFase: 0`, afbakening van de 15-puntencontrole «Klimop» tot architectuur- en beveiligingswijzigingen) en bijwerking van 5 vaardigheden. **Voorstel — pas geldig na bevestiging door de eigenaar.**

## B-038 · 2026-12-22 · 2.0.1 · voorstel
- **Geraakt:** `AGENTS.md`, `ПРАВИЛА-АГЕНТІВ.uk.md`, `AGENTENREGELS.nl.md`, `orchestratie/beleid.json` (`regelsVersie` `2.0.0` → `2.0.1`), `orchestratie/BESLUITEN.md` · `РІШЕННЯ.uk.md` · `BESLUITEN.nl.md`, `orchestratie/regels.lock.json`, `orchestratie/ACTUELE-STAND.md`, 14 adapters, `scripts/orch*` (`OPRUIM-002`).
- **Kern:** Optie 1A (`OPRUIM-002`): [live siteversie (/api/version)](https://hub.tarasevych.com/api/version) is nu de gezaghebbende bron voor `UITROL-BASIS` (`geinstalleerd.json` is offline reserve zonder blokkade), `node scripts/orch.mjs status --schrijf` genereert `orchestratie/ACTUELE-STAND.md`, regels/adapters verwijzen met volledige links zonder handmatige versieduplicatie, 11 dode bestanden verwijderd (`mail-formaat-qa` getest) en oude takken verliesvrij gearchiveerd onder `archief/gesloten/*` + `VERWIJZING-001` (volledig in `BESLUITEN.md`). **Voorstel — pas geldig na bevestiging door de eigenaar.**

## B-039 · 2026-12-30 · 2.0.4 · voorstel
- **Geraakt:** `AGENTS.md`, `ПРАВИЛА-АГЕНТІВ.uk.md`, `AGENTENREGELS.nl.md` (nieuw punt 1a/1а in §2), `orchestratie/beleid.json` (`regelsVersie` `2.0.1` → `2.0.4`), `orchestratie/BESLUITEN.md` · `РІШЕННЯ.uk.md` · `BESLUITEN.nl.md`, `orchestratie/regels.lock.json`, `orchestratie/CONTEXT-COMPACT.md`.
- **Reden:** De eigenaar gaf aan dat het project tegelijk via GitHub (`github.com/Tarasevych/hub`) én via lokale werkkopieën op de eigen pc (Windows, richtpunt `T:\mijn-ruimte\…`) wordt gevoerd, maar het exacte lokale pad niet vastligt en per agent/hulpmiddel verschilt («ik weet niet precies waar wat staat, ik weet dat het project hier en daar in verschillende verhoudingen aanwezig is, afhankelijk van de agent»). §2 «Vóór je begint» miste een expliciete regel voor hoe een agent zijn omgeving vaststelt vóór het werk — alleen punt 2 noemde de live siteversie en `voornaamst` als gezaghebbend, zonder stap om de lokale git-kopie te herkennen.
- **Kern (`WERKKOPIE-001`):** nieuw punt 1a (nl) / 1а (uk) toegevoegd tussen de bestaande punten 1 en 2 van §2: het project bestaat tegelijk op GitHub (`voornaamst`) en in lokale kopieën op de pc van de eigenaar onder `T:\mijn-ruimte\…`; de exacte submap en het aantal kopieën liggen niet vast in dit bestand en verschillen per agent. Vóór elke actie stelt de agent zelf zijn omgeving vast met `git rev-parse --is-inside-work-tree`, `git remote get-url origin`, `git branch --show-current`, `git rev-parse HEAD`; de lokale kopie is een werkplek, geen bron van waarheid, dus de `HEAD` ervan wordt vóór `taak-start` getoetst aan `voornaamst` en de live siteversie (punt 2), met overzetting op de nieuwe basis bij afwijking. Zonder git en netwerk: punt 1 (`CONTEXT-COMPACT.md`) met vermelding van de offline omgeving in het verslag.
- **Українською:** Новий п. 1а у §2 `AGENTS.md`/`ПРАВИЛА-АГЕНТІВ.uk.md`/`AGENTENREGELS.nl.md` (`WERKKOPIE-001`): проєкт існує одночасно на GitHub (`voornaamst`) і в локальних копіях на ПК під `T:\mijn-ruimte\…`, шлях не фіксований і різний за агентом. Агент сам виявляє середовище (`git rev-parse --is-inside-work-tree`, `git remote get-url origin`, `git branch --show-current`, `git rev-parse HEAD`) і звіряє локальний `HEAD` із `voornaamst` та живою версією сайту перед `taak-start`, замість припускати фіксований локальний шлях.
- **Хто / Wie.** Доручення власника від 29.12.2026 · opdracht van de eigenaar, 29-12-2026; виконання/uitvoering — агент `claude` (`WERKKOPIE-001`, гілка/tak `audit/werkkopie-001-20261229-193808`). **Пропозиція — чинна після підтвердження власника · Voorstel — pas geldig na bevestiging door de eigenaar.**

