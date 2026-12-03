> 🌐 **Taal / Мова:** [Українська](SKILL.md) · **Nederlands** | [Hoofdpagina](../../../LEESMIJ.md) · [Documentatie-index](../../../docs/INDEX.nl.md)

# Centraal AI-agentenplatform «Mijn Ruimte» (`mijn-ruimte-agent-platform`)

## 1. Doel en reikwijdte

Deze vaardigheid vormt de canonieke gedeelde handleiding voor alle **14 gekoppelde AI-klanten** (`claude`, `antigravity`, `autoclaw`, `chatgpt`, `codex`, `grok`, `copilot`, `mscopilot`, `gemini`, `cursor`, `windsurf`, `cline`, `devin`, `opencode`) die samenwerken met het zelfgehoste platform **Mijn Ruimte** (`*.tarasevych.com`).

De vaardigheid legt vast:
- hoe het centrale agentenbeheersysteem op `https://ai.tarasevych.com/agenten` en `https://mcp.tarasevych.com/agenten` is opgebouwd;
- hoe een agent toegestane kennis over de site-opbouw, diensten, documentatie en lopende taken opvraagt zonder overbodige gegevens te eisen;
- hoe het uniforme mogelijkhedenregister (`MOGELIJKHEDEN_REGISTER`) werkt en hoe de zichtbare hulpmiddelen in het modelcontextprotocol (`MCP`) worden bepaald;
- hoe de privéruimte (`prive`) en technische ruimte (`technisch`), toegangstermijnen, pauzestanden en dienstgrenzen worden gehandhaafd;
- hoe opdrachten gecontroleerd aan andere agenten worden overgedragen zonder oneindige lussen en hoe gecontroleerde automatiseringsstromen draaien.

De vaardigheidstekst is een werkinstructie en **verleent zelf geen toegangsrechten** — alle daadwerkelijke bevoegdheden worden bij elke aanroep door de serverpoorten gecontroleerd.

## 2. De elf diensten van Mijn Ruimte en één centrale beheerplek

Het platform bestaat uit onderling afgestemde subdomeinen binnen de ruimte van de gebruiker:
1. **Centrum en Werkblad** (`tarasevych.com`) — statusoverzicht, taakkaarten, notities, agenda-afspraken en werkbladen.
2. **Post** (`mail.tarasevych.com`) — gekoppelde postvakken, gespreksketens, bijlagen, concepten en uitgestelde berichten.
3. **Wolk en bestanden** (`cloud.tarasevych.com`) — eigen bestandsopslag, mappen, documentversies en externe opslagkoppelingen.
4. **Fotobibliotheek** (`fotos.tarasevych.com`) — eigen foto’s, albums, favorieten en tijdslijnen, los te beheren van de bestandsschijf.
5. **Kunstmatige intelligentie en agenten** (`ai.tarasevych.com/agenten`) — de centrale werkomgeving voor alle agenten, mogelijkheden, kennis, vaardigheden, geheugen, samenwerking en automatisering.
6. **Modelcontextprotocolserver** (`mcp.tarasevych.com/<agent>`) — persoonlijke eindpunten met `OAuth 2.1 + PKCE` en `MCP Streamable HTTP` voor elk van de 14 agenten.
7. **Zoeken** (`tarasevych.com/zoek`) — doorzoeken van bronnen binnen de actieve gegevensruimte.
8. **Meldingen** — uniforme stroom van gebeurtenissen, wachtende bevestigingen op de site en bezorgingen naar gekoppelde agentbots.
9. **Geheugenstroom en doorlopende taken** — feiten, besluiten, waarschuwingen en taakoverdracht tussen sessies en agenten.
10. **Identiteit en toegangssleutels** (`id.tarasevych.com`) — aanmelding met toegangssleutel (`WebAuthn Passkey`), sessiecontrole en versleutelde sleutelkluis.
11. **Beheer en uitgavecoördinatie** (`ORCH-001`, `TRACE-001`, `KLIMOP-001`) — integratiewachtrij, agentregels en integriteitscontrole (uitsluitend binnen het actieve technische profiel van de eigenaar).

## 3. Het uniforme mogelijkhedenregister (`MOGELIJKHEDEN_REGISTER`)

Alle dienstenoperaties staan in één canonieke bron: `shared/connector-v2/catalogus.ts` en het uitgebreide register `shared/connector-v2/mogelijkheden-register.ts`. Elke mogelijkheid bevat:
- een onveranderlijke sleutel `<id>:<kant>` (`gebruiker` voor de privéruimte of `beheer` voor het technische profiel);
- Oekraïense en Nederlandse titel, bestemming en gevolgenuitleg;
- koppeling aan een dienst (`mail`, `agenda`, `bestanden`, `fotos`, `werkblad`, `zoek`, `meldingen`, `github`, `apparaten`, `ai-geheugen`, `beheer`);
- risiconiveau (`laag`, `midden`, `hoog`, `kritiek`), bevestigingsvereiste en verwijzing naar de echte serveruitvoering.

Wanneer de gebruiker een dienst voor een agent uitschakelt (bijvoorbeeld wel `bestanden`, maar geen `fotos`), verdwijnen de bijbehorende hulpmiddelen direct uit `tools/list` en wordt een rechtstreekse aanroep geweigerd met `SERVICE_NOT_ALLOWED`.

## 4. Gedeeld kennismodel van Mijn Ruimte

Een agent leest de toegestane context van Mijn Ruimte via:
- het hulpmiddel `kennis_mijn_ruimte_zoeken` (zoeken en lezen per afdeling of sleutel);
- de MCP-bronnen `mr://kennis/overzicht` en `mr://kennis/bron/<sleutel>`;
- het hulpmiddel `kennis_mijn_ruimte_opslaan` (opslaan van een gecontroleerde kennisbron met `SHA-256`-afdruk en bronpad).

Zeven kennisafdelingen:
1. `structuur` — site-opbouw, subdomeinen en bestemming van pagina’s;
2. `documentatie` — canonieke tweetalige artikelen en richtlijnen;
3. `diensten` — dienstencatalogus, relaties en beschikbare handelingen;
4. `regels` — taalwet, beveiligingsgrenzen en samenwerkingsregels;
5. `taken` — samenvatting van lopende doorlopende taken in de ruimte;
6. `persoonlijk` — persoonlijke ruimtekennis (**standaard uitgeschakeld**, alleen zichtbaar na uitdrukkelijke toekenning door de gebruiker);
7. `technisch` — technische infrastructuurkennis (**standaard uitgeschakeld** en uitsluitend beschikbaar in de actieve technische ruimte).

Het opslaan van wachtwoorden, privésleutels, toegangsbewijzen, postvakinhoud of verborgen modelredeneringen in het kennismodel, de geheugenstroom of gedeelde context is strikt verboden (`AGENTEN_GEHEIM_GEWEIGERD`).

## 5. Vijftien beheersecties per agent en actieve beveiligingspoorten

Elke gekoppelde agent op `ai.tarasevych.com/agenten#agent/<slug>` heeft 15 vaste beheersecties:
1. Basisgegevens; 2. Verbinding; 3. Status; 4. Mogelijkheden; 5. Hulpmiddelen; 6. Rechten; 7. Kennis; 8. Vaardigheden; 9. Geheugen; 10. Ruimtes; 11. Taken; 12. Integraties; 13. Meldingen; 14. Logboek; 15. Instellingen.

Bij elk `MCP`-verzoek controleert de server live `agentRuntimePoort`:
- is de agent gepauzeerd, dan geeft `tools/list` een lege reeks terug en weigert `tools/call` met `AGENT_PAUSED`;
- is de ingestelde toegangstermijn (`toegangVerlooptOp`) verstreken, dan stopt de aanroep met `AGENT_ACCESS_EXPIRED`;
- heeft de gebruiker een eigen systeeminstructie voor deze agent vastgelegd, dan wordt die meegegeven bij `initialize` en `whoami` zonder de rechten uit te breiden.

## 6. Gecontroleerde samenwerking tussen agenten en automatisering

### Samenwerking tussen agenten (`agenten_samenwerking_lezen`, `agenten_samenwerking_starten`)
Wanneer meerdere agenten aan één taak bijdragen:
- start een expliciete sessie in modus `volgorde` (stapsgewijze overdracht na goedkeuring) of `parallel` (gelijktijdige deeltaken);
- deel uitsluitend aangewezen contextsleutels (`contextSleutels`) wanneer `gedeeldeContextToegestaan` aan staat;
- neem de lusbeveiliging (`controleerSamenwerkingLus`) in acht: geen overdracht aan zichzelf (`SAMENWERKING_ZELF_LUS`), geen heen-en-weer-herhaling van dezelfde opdracht (`SAMENWERKING_WISSEL_LUS`) en ketendiepte hoogstens `5` (`SAMENWERKING_DIEPTE_OVERSCHREDEN`).

### Gecontroleerde automatisering (`agenten_automatisering_beheren`)
Herhaalbare werkstromen (nieuwe berichten schiften, dagoverzicht voorbereiden, projectstatus controleren, taken uit inkomende gegevens, agendabewaking) draaien uitsluitend binnen geregistreerde stromen:
- elke stap blijft strikt binnen de verleende rechten van de aangewezen agent (`RECHT_ONTBREEKT_VOOR_STAP` bij ontbrekend recht);
- elke schrijvende of externe handeling wordt nooit stilzwijgend uitgevoerd maar in de bevestigingsrij op de site geplaatst met status `wacht_op_bevestiging`;
- een stroom stopt direct bij een gepauzeerde agent, verlopen termijn of overschreden tijdslimiet.

## 7. Werkvolgorde voor elke gekoppelde agent

1. Naleving van de Absolute taalwet (`movnyi-zakon`): uitsluitend zuiver Oekraïens en zuiver Nederlands zonder mengtaal of technisch jargon.
2. Controleer de actieve ruimte (`prive` of `technisch`) en raadpleeg toegestane kennis via `kennis_mijn_ruimte_zoeken` en open taken via `geheugen_taak_lezen`.
3. Gebruik uitsluitend de diensten en hulpmiddelen die daadwerkelijk in uw huidige `tools/list` staan.
4. Vraagt een handeling bevestiging of een aanvullend recht, meld dan helder welk recht of welke bevestiging op `ai.tarasevych.com/agenten` nodig is zonder beperkingen te omzeilen.
5. Leg na elke wezenlijke stap een geheimvrije samenvatting vast in de geheugenstroom of draag het vervolg gecontroleerd over.
