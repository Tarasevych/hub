# Volledige audit van de 20 punten uit Telegram «💭Ideeën / wensen» (21 aug – 15 dec 2026)

- **Auditdatum:** `2026-12-16`
- **Live productiebasis:** `20261215-204949` (`ad044fae758fec0a4c88ee3d95e1d535b1fd1247`)
- **Taak en nieuwe ecosysteemdienst:** `TELEGRAM-010` (`https://ai.tarasevych.com/telegram`, vlag `telegram-centrum-v1`)
- **Gesynchroniseerde GitHub-ideetak:** [`ideeen`](https://github.com/Tarasevych/hub/tree/ideeen)

## Overzicht van alle 20 punten

| Nr | Onderwerp | Status | Toelichting |
|---|---|---|---|
| 1 | Wix-achtige blokkenbouwer op startpagina | Gedeeltelijk | `WerkbladV3.tsx` en `HostEditorShell.tsx` (`SITEBOUWER-008`) dekken het vrije canvas + 3 schermen + Wix-editor; alleen vaste tandwielknop per blok, diepe mailblokfilters en losse beheerpagina staan nog open. |
| 2 | GitHub als open kennisbank en drietalige leerdienst (`uk`/`nl`/`en`) | Gedeeltelijk | 140+ documenten, `TRACE-001` dossiers, `shared/geheim-patronen.ts` en 1-klik GitHub App werken; Engelse documentatie, NLP-anonimisering en openbaar leerportaal nog niet. |
| 3 | Commerciële licenties, eenmalige sleutels, donaties en 2-klik uitrol | Gedeeltelijk | `zelf-hosten/` Docker Compose + merkbescherming bestaan; `LICENSE`, licentiesleutels en donaties ontbreken in afwachting van juridisch besluit. |
| 4 | Modernisering meldingenpaneel | 5/6 Voltooid | Iconen/stijl, afleverkanalen, stille uren, archiveren met volledige tijdlijn en aanpasbare veegacties werken; periodieke herinnering voor ongelezen e-mail mist nog. |
| 5 | ADHD-vriendelijk CRM / dashboard | Gedeeltelijk | Rustig `Werkoverzicht.tsx` en `CognitiefContext.tsx` werken; aparte focustimer in CRM staat open. |
| 6 | Tweerichtingsagendasynchronisatie + incrementele OAuth | Voltooid | Google Calendar + CalDAV RFC 4791 tweerichtings, ICS eerlijk read-only, incrementele OAuth zonder vinkje bij registratie. |
| 7 | Eén cloudaggregator | Gedeeltelijk | Google Drive, Google Photos Picker/EXIF, WebDAV/NAS en ZIP-index zonder downloaden werken; live Telegram 2 GB-opslag ontbreekt. |
| 8 | Playwright MCP-daemon (`--extension`) | Veiliger herontworpen | Eigen ondertekende Chrome MV3-extensie (`extension/`) met Native Messaging MCP-brug (`mr-native-mcp.mjs`) en passkey-ontgrendeling vervangt een externe daemon. |
| 9 | Zwevende UI-zones + flexibel menu (4 zijden, macOS Dock) | Voltooid | `shared/plaatsing.ts` + `MenuIndelingInstellingen.tsx` ondersteunen alle 4 zijden, transparantie en vergroting. |
| 10 | Provider-onafhankelijke cache + hover-voorbeeld bijlagen | Voltooid | `MailBijlageVoorbeeld.tsx`, `BijlageWerkbalk.tsx` en `adaptief-laden.ts` zijn volledig hersteld. |
| 11 | Agent-ondertekening, chat-release en auto-terugdraai | Voltooid | Gescheiden v2-eindpunten, `AGENT_VERSCHILT`, `mr3f_`, passkey/SSH-gate en `VORIGE` terugdraai zijn operationeel. |
| 12 | Sleuteltransparantie, auteurschap, vaardigheden en sleutelrotatie | Gedeeltelijk | `Sleutelkluis`, Web UI-hersleuteling, `BIJDRAGE-001`, vaardigheden in PG en sessiegeheugen werken; externe Git-vaardighedensync staat open. |
| 13 | Helder vervolg bij Telegram-weigerreden (Passkey / 2FA) | Voltooid | `passkey-nodig`, `andereWeg` en `bevestig-toegang.tsx` begeleiden de gebruiker soepel. |
| 14 | Postkwantumcryptografie (`PQC`) | 3/4 Actief op server | Applicatieschild, OpenSSH 10.2 `mlkem768x25519-sha256` en `cloudflared --post-quantum` draaien; alleen offline `age1pq1…` back-upsleutel wacht op de eigenaar. |
| 15 | Samsung SSD read-only firmwarebug | Niet van toepassing | Fysieke schijf op werkstation is KingSpec `XG7000-2TB-FB 2280` (`Healthy`); server vangt bovendien `EROFS` netjes af. |
| 16 | Achtergrondanimatie vissen-/inktvisschool achter muis | Idee | Web Worker `LevendeAchtergrond.tsx` bestaat; interactieve boids-/inktviszwerm nog te bouwen. |
| 17 | Google Passkeys-principes op `id.tarasevych.com` | Gedeeltelijk | Basis passkey + 2FA-skip + PRF/hybrid werkt; Conditional UI en 7/30-daagse quarantaine volgen in aparte identiteitsrelease. |
| 18 | Plug-in/connector `/antigravity`, `#connectors`, `/zcode` | Voltooid | Routes, manifesten, 30-daagse `tvh_`-sleutels en nu ook `tg_centrum_*` MCP-tools aanwezig. |
| 19 | 25-punts pre-lanceringslijst | Voltooid | Alle 25 punten opgeleverd in `SITE-001` en afgedekt door 16 tests. |
| 20 | Referentietools (`Hister`, `Huis`, OAuth 2.1, `dots`) | Gedeeltelijk | Eigen zoek/pgvector, `.age`, `Huis vNext`, OAuth 2.1 en modelrouting zijn gebouwd; proactieve assistentie (`dots`) start nu via het Telegram-centrum. |
