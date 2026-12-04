> 🌐 **Taal:** [Українська](ПРОЄКТ-ПІДКЛЮЧЕННЯ-ПК.uk.md) · **Nederlands**

# Ontwerp «Pc koppelen» (PCKOP-001) — concept

**Status:** ontwerp zonder code. De besluiten over de licentie van de code en de ondertekening zijn **uitgesteld** (zie onder). Doel is **alle mogelijke varianten** te ondersteunen; de opzet hangt daarom niet van die twee besluiten af.

## 1. Doel
Iemand klikt in de eigen omgeving op «Pc koppelen», voert één stap op de computer uit en het apparaat verschijnt in **de eigen** ruimte. Geen handleidingen, handmatige instellingen, Node, Taakplanner of PowerShell. De beheerder doet hetzelfde voor de eigen ruimte.

## 2. Uitgangspunten
1. **Eén protocol, meerdere verpakkingen.** De koppeling (eenmalige code → sleutelpaar van het apparaat → ondertekende opdrachten) is gelijk. De manier waarop het programma op de pc komt is een verwisselbare verpakking.
2. **Ruimtes kruisen elkaar niet.** Een apparaat hoort bij het account dat op de knop drukte; toegang is op databaseniveau afgeschermd met rijbeveiliging (RLS). De beheerder ziet apparaten van anderen alleen als metadata (status, versie, laatste signaal), nooit de inhoud.
3. **Alleen met toestemming.** Niets wordt zonder handeling van de persoon geïnstalleerd. Elke handeling op de pc wordt op de site bevestigd. «Ontkoppelen» trekt het apparaat direct in.
4. **Minimale bevoegdheden.** De agent draait als gewone gebruiker, niet als `SYSTEM`; elke mogelijkheid (opdrachten, bestanden, extern bureaublad, back-upontvanger) wordt apart ingeschakeld.
5. **Nieuwe kosten 0 euro** totdat de eigenaar uitdrukkelijk anders besluit.

## 3. Verspreidingsvarianten (alle ondersteund, keuze uitgesteld)
| Variant | Ondertekening | Kosten | Opmerking |
|---|---|---|---|
| Script `.ps1`/`.cmd` van de knop | geen | 0 | eenvoudigst; Windows-waarschuwing |
| `.msi` zonder ondertekening | geen | 0 | SmartScreen vraagt bevestiging |
| `.msi` met gratis ondertekening (SignPath) | ja | 0 | OSI-licentie en openbaar bouwen nodig; besluit eigenaar |
| `.msi` met betaald certificaat | ja | ja | aparte toestemming voor kosten nodig |
| MSIX via Microsoft Store | Store tekent | te controleren | registratievoorwaarden apart controleren |
| Draagbaar archief `.zip` | geen | 0 | voor gevorderden |
| `winget`-beschrijving | afhankelijk | 0 | later |
Opzet van het bouwen: één straat maakt alle artefacten en legt van elk de SHA-256 vast; de ondertekeningsstap is **optioneel** en wordt ingeschakeld zodra besloten is. De site toont de beste beschikbare variant met controlegetal.

## 3a. Keuze van de methode op de site (besluit eigenaar: alle varianten, de gebruiker kiest)
De pagina «Pc koppelen» toont **kaarten met methoden**; de gebruiker kiest wat het handigst is. De site herkent zelf het systeem (Windows, macOS, Linux) en zet «Aanbevolen», maar verbergt niets.
Elke kaart toont: wat het is, hoe lang het duurt, of er een ondertekening is (ja / nee / in afwachting), het SHA-256-controlegetal, een knop «Downloaden» en een veld «Toon opdracht» (voor wie wil zien wat er precies wordt uitgevoerd).
| Systeem | Methoden om uit te kiezen |
|---|---|
| Windows | script `.ps1`/`.cmd`; `.msi` (ondertekend zodra mogelijk, of zonder); MSIX/Store; draagbaar `.zip` zonder installatie; `winget`; opdracht om in PowerShell te plakken |
| macOS | pakket `.pkg`; script `.sh`; opdracht voor Terminal; draagbaar archief |
| Linux | `.deb`; script `.sh`; draagbaar archief; gebruikers-systemd-dienst; container (optioneel) |
| Elk | «Alleen deze sessie» — agent zonder installatie, verdwijnt na afsluiten; handmatige koppelcode voor beperkte omgevingen |
Gemeenschappelijke eisen voor **alle** methoden: dezelfde eenmalige code en hetzelfde protocol; geen beheerdersrechten op de pc zonder noodzaak; verwijderen in één stap («Ontkoppelen» op de site + verwijderprogramma op de pc); eerlijke ondertekeningsstatus zonder vereenvoudiging («ondertekend» alleen als het echt is ondertekend); elke methode heeft een eigen test op een echte of nagebootste omgeving en geldt niet als gereed zonder aanvaardingstest.
De gebruiker kan altijd van methode wisselen; het apparaat blijft hetzelfde (sleutels op de pc, opnieuw koppelen met een nieuwe code).

## 4. Koppelverloop
1. Omgeving → «Pc koppelen» → de site maakt een eenmalige code (5 min, in de database alleen een hash, gebonden aan account en ruimte).
2. De site levert een verpakking met ingebouwde code (code komt niet in logboek of URL).
3. De verpakking installeert de agent, maakt het sleutelpaar **op de pc** (privésleutel verlaat de pc niet) en ruilt de code in voor registratie.
4. De site toont de status live: «wacht → gekoppeld → laatste signaal N min geleden».
5. Opdrachten van de server zijn ondertekend (HMAC), alleen uit een toegestane lijst, en elk vraagt bevestiging van de persoon.

## 5. Rollen
- **Gebruiker:** koppelt en ontkoppelt **eigen** apparaten, kiest mogelijkheden.
- **Beheerder:** hetzelfde voor de eigen ruimte; ziet andermans apparaten alleen als metadata; kan op andermans apparaten niets uitvoeren.
- **Back-upontvanger:** aparte mogelijkheid met één recht: schrijven naar één map (vervangt handmatige OpenSSH voor back-ups).

## 6. Toets aan de 15 vragen van «Klimop» (beknopt)
Geen nieuw single point of failure (apparaten zijn onafhankelijk); geen verborgen bevoegdheden (elke mogelijkheid expliciet); minimale metadata; geen gedwongen resourceverbruik; intrekken en terugdraaien aanwezig; falen van één apparaat raakt anderen niet; de persoon is beschermd door bevestigingen. Volledige toets vóór code (Fase 1).

## 7. Fasen
- **A.** Datamodel en RLS (apparaten, mogelijkheden, codes) + tests op ruimtescheiding.
- **B.** Pagina «Pc koppelen» met methodekeuze (kaarten, systeemherkenning, «Toon opdracht»), statusweergave; eerste methoden `.ps1` en PowerShell-opdracht (0 euro).
- **B2.** Overige methoden stapsgewijs: `.msi`, draagbaar `.zip`, macOS (`.pkg`/`.sh`), Linux (`.deb`/`.sh`/dienst), «alleen deze sessie»; elk een aparte uitgave met eigen tests.
- **C.** Bouwstraat voor `.msi` op een Windows-runner (zonder ondertekening), controlegetallen op de site.
- **D.** Ondertekeningsstap (aan op besluit eigenaar), MSIX/winget indien nodig.
- **E.** Mogelijkheid «back-upontvanger» en vervanging van handmatige OpenSSH.
- Elke fase is een aparte uitgave met eigen tests; toetsing in de echte omgeving met toestemming van de eigenaar.

## 8. Uitgestelde besluiten
| Besluit | Wie besluit | Status |
|---|---|---|
| Licentie van de code (Apache 2.0, MIT, AGPL-3.0, geen) | eigenaar | uitgesteld |
| Ondertekening `.msi` (gratis / betaald / geen) | eigenaar | uitgesteld |
| Registratie bij SignPath | eigenaar (eigen account) | uitgesteld |
