> 🌐 **Taal / Мова:** [Українська](АДАПТЕР-АВТОКЛО.uk.md) · **Nederlands** | [Hoofdpagina](LEESMIJ.md) · [Documentatie-index](docs/INDEX.nl.md)

<!-- orch-adapter -->
# Adapter voor AutoClaw (Z.ai / GLM, MCP-verbinder mcp.tarasevych.com/autoclaw) · Перехідник для AutoClaw (Z.ai / GLM, з'єднувач MCP mcp.tarasevych.com/autoclaw)

Dit bestand is uitsluitend een verwijzing. Alle regels staan in **AGENTS.md** (Nederlandse weergave: `AGENTENREGELS.nl.md`) en `orchestratie/beleid.json`. Hier wordt niets toegevoegd of opgeheven.

1. Lees **AGENTS.md** / `AGENTENREGELS.nl.md` volledig (zonder opslagplaatstoegang: `orchestratie/CONTEXT-COMPACT.md`); eigen MCP-verbinderadres: `https://mcp.tarasevych.com/autoclaw`.
2. Agent-identificatie voor taak-ID's, uitgavepakketten en het veld `AGENT`: `autoclaw` (model `GLM-5.3-flashX-Legal` / `GLM`).
3. Eerste stap van elke sessie: `node scripts/orch.mjs begin --agent autoclaw` — regels, vaardigheden (waaronder `klimop-architectuur`), functiedossier en parallel werk (`AGENTENREGELS.nl.md` §9). Vóór aanvang: `controleer` en `versheid --taak <ID> --fase start`. Vóór overdracht: auteurschapsregistratie `orch bijdrage`, `versheid --fase overdracht` + `ORCH-OVERDRACHT.json`.
4. **Doelarchitectuur «Klimop» (`KLIMOP-001`, `AGENTENREGELS.nl.md` §3b, §10, `docs/hub/ARCHITECTUURMANIFEST-KLIMOP.nl.md`):** het manifest is een doelarchitectuur en GEEN toestemming voor onmiddellijke wijziging van de productie-infrastructuur of uitschakeling van bestaande servers en PostgreSQL; toets elke wijziging aan de 15 architectuurcontrolevragen (§10.4) zonder verboden vereenvoudigingen (§10.5).
5. Talen (Absolute Taalwet): communicatie en verslagen in zuiver Oekraïens (`uk`); codecommentaar, gebruikersinterface en documentatie uitsluitend in zuiver Oekraïens (`uk`) en zuiver Nederlands (`nl`). Volledige canonieke tekst en tabel met eigen termen: gedeelde vaardigheid [`.agents/skills/movnyi-zakon/VAARDIGHEID.nl.md`](.agents/skills/movnyi-zakon/VAARDIGHEID.nl.md) (bron `.agents/skills/movnyi-zakon/SKILL.md`, `mr://skills/movnyi-zakon`).
6. Geen wijzigingen in de productieomgeving, `voornaamst`, `integratie`, `release/*`, andermans takken of reservekopieën zonder uitdrukkelijke goedkeuring van de eigenaar.
7. Na het bouwen en controleren (`node scripts/orch.mjs pakket-controleer`) publiceer je de uitgave in GitHub Releases via tak `release/<ID>-<versie>` (`dist-uitgave/` + `UITGAVE.json`) en `.github/workflows/uitgave-publiceren.yml`; publicatie is geen installatie — alleen de eigenaar installeert via «Updates». Details: `AGENTENREGELS.nl.md` §5, `B-031`.
8. De enige gezaghebbende basis van de geïnstalleerde versie is [live siteversie (/api/version)](https://hub.tarasevych.com/api/version) en het overzicht [ACTUELE-STAND.md](https://github.com/Tarasevych/hub/blob/voornaamst/orchestratie/ACTUELE-STAND.md); `orchestratie/geinstalleerd.json` is slechts een offline reserve (`B-038`, 1A). Voorcontrole: `AGENTENREGELS.nl.md` §5.
