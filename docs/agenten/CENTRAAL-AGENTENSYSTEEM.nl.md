> 🌐 **Taal / Мова:** [Українська](ЦЕНТРАЛЬНА-СИСТЕМА-АГЕНТІВ.uk.md) · **Nederlands** | [Hoofdpagina](../../LEESMIJ.md) · [Documentatie-index](../INDEX.nl.md)

# Centraal beheersysteem voor AI-agenten van «Mijn Ruimte» (`AGENTEN-001`)

**Documentstatus:** geldende architectuur- en beheerdershandleiding (migraties `0348`–`0349`, functievlag `'agenten-systeem-v1'`, gedeelde vaardigheid `mijn-ruimte-agent-platform`).  
**Toegangsadressen:** `https://ai.tarasevych.com/agenten` en `https://mcp.tarasevych.com/agenten`.

---

## 1. Overzicht van het centrale systeem en architectuurtoets «Klimop» (`KLIMOP-001`)

Het centrale agentenbeheersysteem bouwt de pagina voor AI-koppelingen uit tot één samenhangende werkomgeving voor de gebruiker en de eigenaar van het platform. Alle 14 AI-klanten, hun rechten, diensten, kennisbronnen, modulaire vaardigheden, de geheugenstroom, samenwerkingssessies, gecontroleerde automatiseringsstromen, meldingen en het onveranderlijke logboek draaien op één gemeenschappelijke serverkern (`shared/agenten-systeem-model.ts`, `shared/connector-v2/mogelijkheden-register.ts`, `backend/agenten-systeem.ts`, `src/agenten/centraal/`).

Volgens uitrolregel `VLAG-001` (`B-027`) zijn de nieuwe clientweergave en de routes `/api/owner/agenten-systeem/*` afgeschermd achter functievlag `'agenten-systeem-v1'` (standaard `aan = false` in migratie `0348_agenten_systeem_vlag.sql`). Zolang de vlag uit staat, blijft de bestaande weergave ongewijzigd actief.

### Antwoorden op de 15 controlevragen van het architectuurmanifest «Klimop» (§42)

| Nr. | Controlevraag | Verifieerbaar antwoord in `AGENTEN-001` |
|---|---|---|
| 1 | Ontstaat er een nieuw enkel uitvalpunt? | **Nee.** Alle tabellen maken deel uit van de reguliere PostgreSQL-opslag met versleutelde `age`-reservekopieën, en functievlag `'agenten-systeem-v1'` biedt directe terugval zonder onderbreking. |
| 2 | Worden verborgen bevoegdheden uitgebreid? | **Nee.** Geen enkele agent krijgt stilzwijgend extra rechten: elke aanroep doorloopt `v2Roep`, privé- en technische kennis staan standaard uit en schrijvende automatiseringsstappen wachten op bevestiging (`wacht_op_bevestiging`). |
| 3 | Blijft rechtmatig herstel beschikbaar? | **Ja.** Alle zes tabellen van migratie `0349` zijn geregistreerd in `SLEUTELKLUIS_REGISTER` en vallen onder het bestaande databankherstel en de `ORCH`-pijplijn. |
| 4 | Zijn gegevens beschermd op het apparaat, onderweg en in opslag? | **Ja.** Verkeer loopt uitsluitend over `HTTPS` met `OAuth 2.1 + PKCE`, rijbeveiliging `ENABLE + FORCE ROW LEVEL SECURITY` scheidt elke gebruiker in PostgreSQL en `bevatGevoeligGeheimInAgentSysteem` weigert geheime sleutels. |
| 5 | Worden onnodige metagegevens blootgesteld? | **Nee.** Elke agent ziet in `tools/list` en `mr://kennis/*` uitsluitend de diensten en kennisafdelingen waartoe hij in de actieve ruimte (`prive` of `technisch`) toegang kreeg. |
| 6 | Kunnen verleende rechten worden ingetrokken? | **Ja.** De gebruiker kan een agent direct pauzeren (`AGENT_PAUSED`), een vervaldatum instellen (`AGENT_ACCESS_EXPIRED`), afzonderlijke diensten uitschakelen (`SERVICE_NOT_ALLOWED`), automatiseringen intrekken of het `OAuth`-bewijs herroepen. |
| 7 | Blijft de onderlinge compatibiliteit behouden? | **Ja.** Alle 14 bestaande verbindingsadressen `mcp.tarasevych.com/<agent>`, `MCP 2025-06-18`, lokale apparaatbruggen en de browserextensie blijven volledig behouden. |
| 8 | Kan een defect onderdeel worden geïsoleerd? | **Ja.** Eén afzonderlijke agent, dienst of automatiseringsstroom kan met één klik worden gepauzeerd zonder andere onderdelen te verstoren. |
| 9 | Verslechtert de bescherming van de mens? | **Nee.** Geen enkele automatisering verstuurt berichten of wist gegevens zonder menselijke bevestiging; de noodstopknop (`AiStopKnop`) blijft direct bereikbaar. |
| 10 | Blijft de wijziging controleerbaar? | **Ja.** Alle 13 beheersacties worden vastgelegd in het onveranderlijke logboek `app.audit` (`owner.ai.agenten.*`), en kennisbronnen dragen `SHA-256`-controlesommen en versienummers. |
| 11 | Is veilige terugkeer naar de vorige toestand mogelijk? | **Ja.** Het uitschakelen van vlag `'agenten-systeem-v1'` herstelt onmiddellijk de eerdere weergave zonder gegevensverlies. |
| 12 | Neemt de afhankelijkheid van de oorspronkelijke auteur toe? | **Nee.** De volledige werking is tweetalig gedocumenteerd (`uk` en `nl`) en vastgelegd in de gedeelde vaardigheid `.agents/skills/mijn-ruimte-agent-platform/SKILL.md`. |
| 13 | Worden gebruikersmiddelen zonder toestemming verbruikt? | **Nee.** Automatisering draait uitsluitend op door de gebruiker ingestelde stromen met harde tijdslimiet (`tijdslimiet_sec`) en zonder verborgen achtergrondlussen. |
| 14 | Blijven de rechten op persoonlijke gegevens gewaarborgd? | **Ja.** Afgedwongen rijbeveiliging (`FORCE RLS`) op `app.current_user_id` en strikte scheiding tussen `prive` en `technisch` beletten lekken tussen gebruikers of ruimtes. |
| 15 | Vormt één verbinder een nieuw risico voor het hele netwerk? | **Nee.** Elke agentverbinding is begrensd door aanroeplimieten, eigen rechtensleutels, dienstgrenzen en geldigheidsduur. |

---

## 2. Koppeling van alle 14 AI-klanten en eerlijke klanteisen

Het systeem behoudt en ondersteunt alle koppelwijzen (`OAuth 2.1 + PKCE`, `MCP Streamable HTTP`, lokale `WebSocket`-apparaatbrug, browserextensie met twee sloten en externe `MCP`-servers) voor alle 14 klanten in `AGENT_KLANT_PROFIELEN`:

| Agent (`slug`) | Aanbieder | Koppelmethoden | Eerlijke toelichting van klanteisen |
|---|---|---|---|
| `claude` | Anthropic | `OAuth 2.1 PKCE` (web/bureaublad), `MCP HTTP`, configuratie | Koppelt rechtstreeks in web en bureaubladtoepassing; in Claude Code in het tekstvenster via een configuratieopdracht. |
| `gpt` | OpenAI | `OAuth 2.1 PKCE` (web), `MCP HTTP` | Vereist eenmalig inschakelen van de ontwikkelaarsmodus in ChatGPT en handmatig plakken van het verbindingsadres. |
| `codex` | OpenAI | `OAuth 2.1 PKCE` (lokaal), `MCP HTTP`, `config.toml` | Vereist opname onder `mcp_servers` in het lokale bestand `config.toml` vóór de eerste browseraanmelding. |
| `grok` | xAI | `OAuth 2.1 PKCE`, `MCP HTTP`, toegangsbewijs | Het persoonlijke verbindingsadres wordt handmatig toegevoegd bij externe hulpmiddelen bij xAI. |
| `gemini` | Google | `OAuth 2.1 PKCE` (lokaal), `MCP HTTP`, configuratie | De gewone consumentenchat `gemini.google.com` ondersteunt geen eigen `MCP`-servers; koppelen loopt via `Gemini CLI` of een ontwikkelomgeving. |
| `copilot` | GitHub | `OAuth 2.1 PKCE`, `MCP HTTP`, `.vscode/mcp.json` | Het serveradres wordt opgenomen in `.vscode/mcp.json` of in de instellingen van de GitHub-opslagplaats. |
| `mscopilot` | Microsoft | `OAuth 2.1 PKCE`, `MCP HTTP` | Koppelt via `Microsoft Copilot Studio`; de standaard consumentenchat koppelt geen externe `MCP` zonder Studio. |
| `cursor` | Anysphere | `OAuth 2.1 PKCE`, `MCP HTTP`, configuratie | Ondersteunt bureaubladbewerker en cloudagenten; na rechtenuitbreiding is soms verversen in het zijpaneel nodig. |
| `antigravity` | Google DeepMind | `OAuth 2.1 PKCE`, `MCP HTTP`, pc-agent, browser | Volledige tweerichtingsintegratie; technische serveracties vereisen een actief technisch profiel van de eigenaar. |
| `autoclaw` | Zhipu | `OAuth 2.1 PKCE` (lokaal), `MCP HTTP`, configuratie | Het verbindingsadres wordt handmatig ingevoerd in de lokale AutoClaw-instellingen. |
| `windsurf` | Windsurf | `OAuth 2.1 PKCE` (lokaal), `MCP HTTP`, `mcp_config.json` | Opname in `mcp_config.json`; de klant hanteert een eigen bovengrens voor gelijktijdig actieve hulpmiddelen. |
| `cline` | Cline | `OAuth 2.1 PKCE` (lokaal), `MCP HTTP`, configuratie | Het adres wordt toegevoegd bij de `MCP`-serverinstellingen in de Cline-uitbreiding voor VS Code. |
| `devin` | Cognition | `OAuth 2.1 PKCE` (web), `MCP HTTP`, configuratie | Wordt ingericht in het onderdeel `MCP`-integraties van de werkruimte op `devin.ai`. |
| `opencode` | SST | `OAuth 2.1 PKCE` (lokaal), `MCP HTTP`, `opencode.json` | Vereist een `mcp`-sectie in `opencode.json` in de projectmap of persoonlijke map. |

---

## 3. Uniform mogelijkhedenregister (`237` dienstenoperaties)

De module `shared/connector-v2/mogelijkheden-register.ts` bouwt `MOGELIJKHEDEN_REGISTER` rechtstreeks op uit het canonieke `V2_OPTIES` (`shared/connector-v2/catalogus.ts`) en toetst elke operatie aan de werkelijke serveruitvoering (`backend/site-hulpmiddelen.ts`, `backend/connectors-hulpmiddelen.ts`, `backend/connector-v2-erfenis.ts`).

Elk registeritem bevat:
- de onveranderlijke sleutel `<id>:<kant>` en operatie-id;
- tweetalige naam, bestemming en gevolgenuitleg (`uk` en `nl`);
- categorie (`V2_GROEPEN`) en koppeling aan een van de 11 diensten in `MIJN_RUIMTE_DIENSTEN_CATALOGUS` (inclusief afzonderlijke scheiding tussen fotobibliotheek `fotos` en bestandsschijf `bestanden` via `isFotoMogelijkheidId`);
- serverroute, bronbestand van de implementatie, invoerschema’s (`parametersVoorIntern`) en resultaatvorm;
- vereiste rechten, risiconiveau (`laag`, `midden`, `hoog`, `kritiek`), bevestigingseis, geschikte agenten, status (`actief`, `beperkt`, `in-ontwikkeling`), versie en eerlijke reden van een eventuele beperking.

Binnen `AGENTEN-001` zijn 15 nieuwe mogelijkheden toegevoegd en op echte serverdiensten aangesloten:
- **Post:** `mail_thread_overzicht:gebruiker` (gespreksketens en veilige bijlagemetadata);
- **Agenda:** `calendar_check_beschikbaarheid:gebruiker` (beschikbaarheid, herinneringen en tijdsoverlappingen);
- **Eigen fotobibliotheek:** `foto_bibliotheek_zoeken:gebruiker`, `foto_album_beheren:gebruiker`, `foto_item_bijwerken:gebruiker`;
- **Interne bestandsschijf:** `cloud_eigen_lezen:gebruiker`, `cloud_eigen_map_beheren:gebruiker`, `cloud_eigen_bestand_beheren:gebruiker`;
- **Meldingen:** `meldingen_overzicht_lezen:gebruiker`;
- **Kennis, register, samenwerking en automatisering (beide kanten `gebruiker` + `beheer`):** `kennis_mijn_ruimte_zoeken`, `kennis_mijn_ruimte_opslaan`, `agenten_mogelijkheden_lezen`, `agenten_samenwerking_lezen`, `agenten_samenwerking_starten`, `agenten_automatisering_beheren`.

---

## 4. Gedeeld begrip van Mijn Ruimte (het kennismodel)

De tabel `app.ai_kennis_bronnen` en de functies `zoekKennisBronnen`, `bewaarKennisBron`, `verwijderKennisBron` en `herindexeerKennisBronnen` leveren gecontroleerde context aan agenten via de HTTP-routes, `MCP`-hulpmiddelen en de bronnen `mr://kennis/overzicht` en `mr://kennis/bron/<sleutel>`.

- **Ingebouwde canonieke bronnen** worden opgebouwd uit de actuele platformstaat (site-opbouw en pagina’s, documentatie-index, catalogus van 11 diensten, samenwerkingsregels en taalwet, samenvatting van lopende doorlopende taken).
- **Eigen kennisbronnen van de ruimte** krijgen versienummers, `SHA-256`-controlesommen, een verwijzing naar het bronpad (`bron_pad`) en een lijst van toegestane agenten (`toegestane_agenten`).
- **Strikte scheiding van privé en technisch:** in `STANDAARD_KENNIS_TOEGANG` staan `persoonlijk` en `technisch` standaard op `false`. Een agent krijgt nooit persoonlijke kennis zonder uitdrukkelijke vink voor die agent, en geen technische kennis zonder toestemming én actieve technische ruimte.

---

## 5. Vijftien beheersecties per afzonderlijke agent

Het onderdeel `src/agenten/centraal/AgentDetailCentraal.tsx` en de route `POST /api/owner/agenten-systeem/agent/dossier` bieden voor elk van de 14 agenten één volledig dossier met 15 secties:
1. **Basisgegevens** — naam, aanbieder, persoonlijk `MCP`-adres, agentpagina en bestemming.
2. **Verbinding** — actuele `OAuth 2.1`-stand, directe koppelwizard, herautorisatie en klanteisen.
3. **Status** — direct pauzeren (`pauzeer`) en hervatten (`hervat`) met reden, plus beheer van de geldigheidsduur (+1 u, +24 u, +7 dagen, +30 dagen of onbeperkt).
4. **Mogelijkheden** — het canonieke register gefilterd op deze agent.
5. **Hulpmiddelen** — de exacte live lijst `zichtbareTools` die de `MCP`-server op dit moment aan deze agent aanbiedt.
6. **Rechten** — de volledige fijnmazige rechtenkiezer `AgentPagina` zonder dubbele logica.
7. **Kennis** — schakelaars voor de 7 afdelingen van `kennisToegang` en voorbeeldweergave van zichtbare bronnen.
8. **Vaardigheden** — overzicht van systeem- en eigen modulaire vaardigheden voor deze agent.
9. **Geheugen** — actieve en vastgezette knopen uit de geheugenstroom van de actieve ruimte.
10. **Ruimtes** — actieve gegevenscontour (`prive` / `technisch`) en koppeling met geïsoleerde werkruimtes (`werkruimteIds`).
11. **Taken** — open doorlopende taken, samenwerkingssessies en gekoppelde automatiseringsstromen.
12. **Integraties** — afzonderlijke dienstschakelaars per agent (`toegestaneDiensten`).
13. **Meldingen** — meldingsregels bij wachtende goedkeuringen, fouten, overdrachten en automatisering.
14. **Logboek** — gepagineerd onveranderlijk logboek uit `app.audit` inclusief weigeringsredenen van deze agent.
15. **Instellingen** — eigen weergavenaam, icoon uit het canonieke register `src/merk/`, accentkleur, beschrijving en individuele systeeminstructie.

---

## 6. Gecontroleerde samenwerking en gecontroleerde automatisering

### Gecontroleerde samenwerking tussen agenten (`app.ai_samenwerking_sessies`, `app.ai_samenwerking_stappen`)
- Ondersteunt twee uitvoermodi: `volgorde` (stap N+1 gaat pas naar `bezig` nadat stap N met `goedkeuren` is aanvaard) en `parallel` (gelijktijdige groepsstappen).
- Gedeelde context wordt uitsluitend doorgegeven bij `gedeelde_context_toegestaan = true` en alleen voor de opgegeven `context_sleutels`.
- De functie `controleerSamenwerkingLus` blokkeert zelfoverdracht (`SAMENWERKING_ZELF_LUS`), heen-en-weer-lussen (`SAMENWERKING_WISSEL_LUS`), ketendiepte boven 5 (`SAMENWERKING_DIEPTE_OVERSCHREDEN`) en te lange ketens (`SAMENWERKING_TE_VEEL_STAPPEN`).

### Gecontroleerde automatisering (`app.ai_automatisering_stromen`, `app.ai_automatisering_runs`)
- Bevat 5 beproefde sjablonen (`AUTOMATISERING_SJABLONEN`): nieuwe berichten schiften, dagoverzicht voorbereiden, projectstatus controleren, taken aanmaken uit inkomende gegevens, agenda en beschikbaarheid bewaken — aangevuld met een bouwer voor eigen stromen.
- Bij elke start controleert `voerAutomatiseringStroomUit` de stroomstatus, vervaldatum `geldig_tot`, de live agentpoort (`agentRuntimePoort`) en de daadwerkelijk verleende rechten (`RECHT_ONTBREEKT_VOOR_STAP`).
- Elke schrijvende stap of stap met externe gevolgen wordt nooit zelfstandig uitgevoerd, maar maakt een goedkeuringsverzoek aan via `cstore.createToolCall` en zet de uitvoering op `wacht_op_bevestiging`.

---

## 7. Probleemoplossing en beveiligingsrichtlijnen

- **`AGENTEN_SYSTEEM_UIT` (HTTP 404):** functievlag `'agenten-systeem-v1'` staat nog uit voor het huidige account (regel `VLAG-001`). De eigenaar schakelt deze in via het vlaggenbeheer.
- **`AGENT_PAUSED`:** de agent is tijdelijk gepauzeerd door de gebruiker. Kies «Hervatten» in sectie «Status» of op de overzichtskaart.
- **`AGENT_ACCESS_EXPIRED`:** de ingestelde toegangstermijn (`toegang_verloopt_op`) is verstreken. Verleng de termijn of hef de tijdslimiet op in sectie «Status».
- **`SERVICE_NOT_ALLOWED`:** de aangesproken dienst is voor deze agent uitgeschakeld in `toegestane_diensten` (sectie 12 «Integraties»).
- **`AGENTEN_GEHEIM_GEWEIGERD`:** in een instelling, kennisbron, samenwerkingsstap of automatiseringsstroom is een patroon van een privésleutel, wachtwoord of toegangsbewijs herkend. Verwijder gevoelige gegevens — geheimen horen uitsluitend in de versleutelde sleutelkluis op de server.
- **`OWNER_REQUIRED`:** het onderdeel «Beheer en ORCH» (`/api/owner/agenten-systeem/beheer/overzicht`) is uitsluitend toegankelijk voor de eigenaar van het platform.
