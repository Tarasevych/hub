> **Nederlands** · [Українська](branch-context.uk.md)

# Overzicht van takrelaties

Momentopname van de Git-geschiedenis op 2026-12-21 15:17 UTC.

De hoofdbranch is `voornaamst` (`7a37a768676373ef3c2b5a40bc20504bd7ec3d5b`). Alle externe en lokale verwijzingen staan in [branch-inventory.tsv](branch-inventory.tsv).

Zie voor de geschiedenis van werkzaamheden en samenvoegverzoeken ook [de chroniek van takken](hub/KRONIEK-TAKKEN.nl.md) en [het register van takken en PR’s](hub/TAKKEN-EN-SAMENVOEGVERZOEKEN.nl.md).

## Het overzicht lezen

- `ancestor_of_main` geeft aan of de commit in de geschiedenis van de hoofdbranch zit. Na het overzetten van commits kan een aparte inhoudelijke vergelijking nodig zijn.
- `same_tip` vermeldt verwijzingen naar dezelfde commit. `nearest_ancestor_refs` toont de dichtstbijzijnde takken waarvan de commits voorouders zijn. `distance` is het aantal stappen naar oudercommits.
- `local` is een lokale verwijzing die op GitHub niet met dezelfde naam en SHA bestaat. Verwijzingen naar externe takken kunnen later veranderen.
- Overlap van bestandspaden helpt bij de beoordeling. Deze bewijst geen gelijke implementatie.

## Bewaarde werkzaamheden

De takken bewaren afzonderlijke momentopnamen. Twee werkboommomentopnamen bevatten gevolgde wijzigingen, inclusief verwijderingen. Genegeerde lokale bestanden zijn niet opgenomen.

De taaknamen BOUWER-001 en SITEBOUWER-005 verwijzen naar paginabouwers. Bekijk beide implementaties en de grenzen van de componenten vóór samenvoeging.

Op de computer van de eigenaar staat aanvullende geschiedenis in `refs/preserve/branch-context-001/*`. Deze verwijzingen zijn lokaal. Controleer vóór publicatie afzonderlijk of de oude geschiedenis gegevens bevat die eerder uit het openbare repository zijn verwijderd.

### bouwer-001 · `c1451de992d9`

Momentopname — [audit/bouwer-001-context-20261221-160001](https://github.com/Tarasevych/hub/tree/audit/bouwer-001-context-20261221-160001). Bron — `feature/bouwer-001-20261208-183802`, [commit](https://github.com/Tarasevych/hub/commit/d2fd683abb5fc9cf9f1d570d66b73a7455fd7b48).

Bestanden van het niet gecommitte werk in de momentopname

- `migrations/rechten.sql`
- `orchestratie/onderwerpen/paginabouwer.json`
- `orchestratie/ontwikkelarchieven/BOUWER-001.json`
- `orchestratie/taken/BOUWER-001.json`
- `shared/paginabouwer-uitvoer.ts`
- `src/paginabouwer/BouwerBovenbalk.tsx`
- `src/paginabouwer/BouwerDoek.tsx`
- `src/paginabouwer/BouwerLinkerBalk.tsx`
- `src/paginabouwer/PaginabouwerWerkruimte.tsx`
- `src/paginabouwer/paginabouwer.css`
- `tests/eenheid/paginabouwer-001.test.ts`
- `tests/eenheid/paginabouwer-uitdaging.test.ts`

Bij de verwante takken zijn geen directe voorouderrelaties of overlappende paden buiten de algemene bestanden gevonden.

Alleen algemene bestanden overlappen met deze takken. Controleer het verband handmatig. [voornaamst](https://github.com/Tarasevych/hub/tree/voornaamst), [audit/sitebouwer-005-context-20261221-160002](https://github.com/Tarasevych/hub/tree/audit/sitebouwer-005-context-20261221-160002), [feature/sitebouwer-001-20261209-124500](https://github.com/Tarasevych/hub/tree/feature/sitebouwer-001-20261209-124500), [feature/sitebouwer-005-volledig-20261209-141500](https://github.com/Tarasevych/hub/tree/feature/sitebouwer-005-volledig-20261209-141500), [feature/sitebouwer-006-20261209-181935](https://github.com/Tarasevych/hub/tree/feature/sitebouwer-006-20261209-181935), [feature/sitebouwer-008-20261214-151000](https://github.com/Tarasevych/hub/tree/feature/sitebouwer-008-20261214-151000), [feature/sitebouwer-009-20261214-155200](https://github.com/Tarasevych/hub/tree/feature/sitebouwer-009-20261214-155200), [fix/sitebouwer-007-20261210-153000](https://github.com/Tarasevych/hub/tree/fix/sitebouwer-007-20261210-153000), [fix/sitebouwer-010-unified-20261214-211200](https://github.com/Tarasevych/hub/tree/fix/sitebouwer-010-unified-20261214-211200), [fix/sitebouwer-011-volledig-20261215-153651](https://github.com/Tarasevych/hub/tree/fix/sitebouwer-011-volledig-20261215-153651), [release/sitebouwer-006-20261209-193054](https://github.com/Tarasevych/hub/tree/release/sitebouwer-006-20261209-193054), [release/sitebouwer-006-20261209-205000](https://github.com/Tarasevych/hub/tree/release/sitebouwer-006-20261209-205000), [release/sitebouwer-007-20261210-155500](https://github.com/Tarasevych/hub/tree/release/sitebouwer-007-20261210-155500), [release/sitebouwer-008-20261214-184128](https://github.com/Tarasevych/hub/tree/release/sitebouwer-008-20261214-184128), [release/sitebouwer-009-20261214-191800](https://github.com/Tarasevych/hub/tree/release/sitebouwer-009-20261214-191800), [release/sitebouwer-010-20261214-213650](https://github.com/Tarasevych/hub/tree/release/sitebouwer-010-20261214-213650), [release/sitebouwer-011-20261215-192749](https://github.com/Tarasevych/hub/tree/release/sitebouwer-011-20261215-192749).

### sitebouwer-005 · `c197f439caeb`

Momentopname — [audit/sitebouwer-005-context-20261221-160002](https://github.com/Tarasevych/hub/tree/audit/sitebouwer-005-context-20261221-160002). Bron — `feature/sitebouwer-005-volledig-20261209-141500`, [commit](https://github.com/Tarasevych/hub/commit/c0514d03cd64f08d85ec739e7d683c663d07048f).

Bestanden van het niet gecommitte werk in de momentopname

- `orchestratie/taken/SITEBOUWER-005.json`

- [voornaamst](https://github.com/Tarasevych/hub/tree/voornaamst) — aantal paden dat in beide sinds de basis is gewijzigd — 6. Voorbeelden — `backend/sitebouwer-opslag.ts`, `backend/sitebouwer-vitrine.ts`, `shared/sitebouwer-compiler.ts`.
- [feature/sitebouwer-001-20261209-124500](https://github.com/Tarasevych/hub/tree/feature/sitebouwer-001-20261209-124500) — deze tak is een voorouder van de momentopname.
- [feature/sitebouwer-005-volledig-20261209-141500](https://github.com/Tarasevych/hub/tree/feature/sitebouwer-005-volledig-20261209-141500) — deze tak is een voorouder van de momentopname.
- [feature/sitebouwer-006-20261209-181935](https://github.com/Tarasevych/hub/tree/feature/sitebouwer-006-20261209-181935) — aantal paden dat in beide sinds de basis is gewijzigd — 3. Voorbeelden — `backend/sitebouwer-opslag.ts`, `src/sitebouwer/BouwerSeoDomeinPaneel.tsx`, `src/sitebouwer/BouwerStudio.tsx`.
- [feature/sitebouwer-008-20261214-151000](https://github.com/Tarasevych/hub/tree/feature/sitebouwer-008-20261214-151000) — aantal paden dat in beide sinds de basis is gewijzigd — 6. Voorbeelden — `backend/sitebouwer-opslag.ts`, `backend/sitebouwer-vitrine.ts`, `shared/sitebouwer-compiler.ts`.
- [feature/sitebouwer-009-20261214-155200](https://github.com/Tarasevych/hub/tree/feature/sitebouwer-009-20261214-155200) — aantal paden dat in beide sinds de basis is gewijzigd — 6. Voorbeelden — `backend/sitebouwer-opslag.ts`, `backend/sitebouwer-vitrine.ts`, `shared/sitebouwer-compiler.ts`.
- [fix/sitebouwer-007-20261210-153000](https://github.com/Tarasevych/hub/tree/fix/sitebouwer-007-20261210-153000) — aantal paden dat in beide sinds de basis is gewijzigd — 6. Voorbeelden — `backend/sitebouwer-opslag.ts`, `backend/sitebouwer-vitrine.ts`, `shared/sitebouwer-compiler.ts`.
- [fix/sitebouwer-010-unified-20261214-211200](https://github.com/Tarasevych/hub/tree/fix/sitebouwer-010-unified-20261214-211200) — aantal paden dat in beide sinds de basis is gewijzigd — 6. Voorbeelden — `backend/sitebouwer-opslag.ts`, `backend/sitebouwer-vitrine.ts`, `shared/sitebouwer-compiler.ts`.
- [fix/sitebouwer-011-volledig-20261215-153651](https://github.com/Tarasevych/hub/tree/fix/sitebouwer-011-volledig-20261215-153651) — aantal paden dat in beide sinds de basis is gewijzigd — 6. Voorbeelden — `backend/sitebouwer-opslag.ts`, `backend/sitebouwer-vitrine.ts`, `shared/sitebouwer-compiler.ts`.
- [release/sitebouwer-006-20261209-193054](https://github.com/Tarasevych/hub/tree/release/sitebouwer-006-20261209-193054) — aantal paden dat in beide sinds de basis is gewijzigd — 3. Voorbeelden — `backend/sitebouwer-opslag.ts`, `src/sitebouwer/BouwerSeoDomeinPaneel.tsx`, `src/sitebouwer/BouwerStudio.tsx`.
- [release/sitebouwer-006-20261209-205000](https://github.com/Tarasevych/hub/tree/release/sitebouwer-006-20261209-205000) — aantal paden dat in beide sinds de basis is gewijzigd — 3. Voorbeelden — `backend/sitebouwer-opslag.ts`, `src/sitebouwer/BouwerSeoDomeinPaneel.tsx`, `src/sitebouwer/BouwerStudio.tsx`.
- [release/sitebouwer-007-20261210-155500](https://github.com/Tarasevych/hub/tree/release/sitebouwer-007-20261210-155500) — aantal paden dat in beide sinds de basis is gewijzigd — 6. Voorbeelden — `backend/sitebouwer-opslag.ts`, `backend/sitebouwer-vitrine.ts`, `shared/sitebouwer-compiler.ts`.
- [release/sitebouwer-008-20261214-184128](https://github.com/Tarasevych/hub/tree/release/sitebouwer-008-20261214-184128) — aantal paden dat in beide sinds de basis is gewijzigd — 6. Voorbeelden — `backend/sitebouwer-opslag.ts`, `backend/sitebouwer-vitrine.ts`, `shared/sitebouwer-compiler.ts`.
- [release/sitebouwer-009-20261214-191800](https://github.com/Tarasevych/hub/tree/release/sitebouwer-009-20261214-191800) — aantal paden dat in beide sinds de basis is gewijzigd — 6. Voorbeelden — `backend/sitebouwer-opslag.ts`, `backend/sitebouwer-vitrine.ts`, `shared/sitebouwer-compiler.ts`.
- [release/sitebouwer-010-20261214-213650](https://github.com/Tarasevych/hub/tree/release/sitebouwer-010-20261214-213650) — aantal paden dat in beide sinds de basis is gewijzigd — 6. Voorbeelden — `backend/sitebouwer-opslag.ts`, `backend/sitebouwer-vitrine.ts`, `shared/sitebouwer-compiler.ts`.
- [release/sitebouwer-011-20261215-192749](https://github.com/Tarasevych/hub/tree/release/sitebouwer-011-20261215-192749) — aantal paden dat in beide sinds de basis is gewijzigd — 6. Voorbeelden — `backend/sitebouwer-opslag.ts`, `backend/sitebouwer-vitrine.ts`, `shared/sitebouwer-compiler.ts`.

Alleen algemene bestanden overlappen met deze takken. Controleer het verband handmatig. [audit/bouwer-001-context-20261221-160001](https://github.com/Tarasevych/hub/tree/audit/bouwer-001-context-20261221-160001).

### release-001 · `7c2a30e6195a`

Momentopname — [audit/release-001-context-20261221-160003](https://github.com/Tarasevych/hub/tree/audit/release-001-context-20261221-160003). Bron — `7c2a30e6195a`, [commit](https://github.com/Tarasevych/hub/commit/7c2a30e6195a9df5a1bb1c213f791a8098de098f).

- [audit/release-001-context-20261221-160004](https://github.com/Tarasevych/hub/tree/audit/release-001-context-20261221-160004) — aantal paden dat in beide sinds de basis is gewijzigd — 1. Voorbeelden — `dist-uitgave/UITGAVE.json`.
- [audit/release-001-context-20261221-160005](https://github.com/Tarasevych/hub/tree/audit/release-001-context-20261221-160005) — aantal paden dat in beide sinds de basis is gewijzigd — 1. Voorbeelden — `dist-uitgave/UITGAVE.json`.
- [audit/release-001-context-20261221-160006](https://github.com/Tarasevych/hub/tree/audit/release-001-context-20261221-160006) — aantal paden dat in beide sinds de basis is gewijzigd — 1. Voorbeelden — `dist-uitgave/UITGAVE.json`.
- [release/release-001-20261207-222132](https://github.com/Tarasevych/hub/tree/release/release-001-20261207-222132) — aantal paden dat in beide sinds de basis is gewijzigd — 1. Voorbeelden — `dist-uitgave/UITGAVE.json`.

### release-001 · `f4492379c4b2`

Momentopname — [audit/release-001-context-20261221-160004](https://github.com/Tarasevych/hub/tree/audit/release-001-context-20261221-160004). Bron — `f4492379c4b2`, [commit](https://github.com/Tarasevych/hub/commit/f4492379c4b271678ddb7dd439c10002ddce1828).

- [audit/release-001-context-20261221-160003](https://github.com/Tarasevych/hub/tree/audit/release-001-context-20261221-160003) — aantal paden dat in beide sinds de basis is gewijzigd — 1. Voorbeelden — `dist-uitgave/UITGAVE.json`.
- [audit/release-001-context-20261221-160005](https://github.com/Tarasevych/hub/tree/audit/release-001-context-20261221-160005) — aantal paden dat in beide sinds de basis is gewijzigd — 1. Voorbeelden — `dist-uitgave/UITGAVE.json`.
- [audit/release-001-context-20261221-160006](https://github.com/Tarasevych/hub/tree/audit/release-001-context-20261221-160006) — aantal paden dat in beide sinds de basis is gewijzigd — 1. Voorbeelden — `dist-uitgave/UITGAVE.json`.
- [release/release-001-20261207-222132](https://github.com/Tarasevych/hub/tree/release/release-001-20261207-222132) — aantal paden dat in beide sinds de basis is gewijzigd — 1. Voorbeelden — `dist-uitgave/UITGAVE.json`.

### release-001 · `3c93de2d2791`

Momentopname — [audit/release-001-context-20261221-160005](https://github.com/Tarasevych/hub/tree/audit/release-001-context-20261221-160005). Bron — `3c93de2d2791`, [commit](https://github.com/Tarasevych/hub/commit/3c93de2d27917e353554e3955ae3af56b5358581).

- [audit/release-001-context-20261221-160003](https://github.com/Tarasevych/hub/tree/audit/release-001-context-20261221-160003) — aantal paden dat in beide sinds de basis is gewijzigd — 1. Voorbeelden — `dist-uitgave/UITGAVE.json`.
- [audit/release-001-context-20261221-160004](https://github.com/Tarasevych/hub/tree/audit/release-001-context-20261221-160004) — aantal paden dat in beide sinds de basis is gewijzigd — 1. Voorbeelden — `dist-uitgave/UITGAVE.json`.
- [audit/release-001-context-20261221-160006](https://github.com/Tarasevych/hub/tree/audit/release-001-context-20261221-160006) — aantal paden dat in beide sinds de basis is gewijzigd — 1. Voorbeelden — `dist-uitgave/UITGAVE.json`.
- [release/release-001-20261207-222132](https://github.com/Tarasevych/hub/tree/release/release-001-20261207-222132) — aantal paden dat in beide sinds de basis is gewijzigd — 1. Voorbeelden — `dist-uitgave/UITGAVE.json`.

### release-001 · `dc5604dfcc60`

Momentopname — [audit/release-001-context-20261221-160006](https://github.com/Tarasevych/hub/tree/audit/release-001-context-20261221-160006). Bron — `dc5604dfcc60`, [commit](https://github.com/Tarasevych/hub/commit/dc5604dfcc60d65890211cb901deafd3cf5b8c4e).

- [audit/release-001-context-20261221-160003](https://github.com/Tarasevych/hub/tree/audit/release-001-context-20261221-160003) — aantal paden dat in beide sinds de basis is gewijzigd — 1. Voorbeelden — `dist-uitgave/UITGAVE.json`.
- [audit/release-001-context-20261221-160004](https://github.com/Tarasevych/hub/tree/audit/release-001-context-20261221-160004) — aantal paden dat in beide sinds de basis is gewijzigd — 1. Voorbeelden — `dist-uitgave/UITGAVE.json`.
- [audit/release-001-context-20261221-160005](https://github.com/Tarasevych/hub/tree/audit/release-001-context-20261221-160005) — aantal paden dat in beide sinds de basis is gewijzigd — 1. Voorbeelden — `dist-uitgave/UITGAVE.json`.
- [release/release-001-20261207-222132](https://github.com/Tarasevych/hub/tree/release/release-001-20261207-222132) — aantal paden dat in beide sinds de basis is gewijzigd — 1. Voorbeelden — `dist-uitgave/UITGAVE.json`.

## Werkwijze voor agenten

Zoek vóór het overzetten de taak en verwante takken in het overzicht. Vergelijk de actuele SHA’s, geschiedenis en inhoud. Maak bij overlappende implementaties een aparte werktak vanaf de afgesproken basis, leg de broncommits vast en los conflicten expliciet op. Bewaar de oorspronkelijke takken en commits. Voeg wijzigingen niet automatisch samen met de hoofdbranch.

Voer na het ophalen van de actuele verwijzingen voor een nieuw overzicht `python scripts/branch-context.py --repo . --output .` uit in een werktak.
