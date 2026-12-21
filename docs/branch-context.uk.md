> [Nederlands](branch-context.nl.md) · **Українська**

# Карта зв’язків гілок

Знімок історії Git станом на 2026-12-21 15:13 UTC.

Основна гілка — `voornaamst` (`7a37a768676373ef3c2b5a40bc20504bd7ec3d5b`). Повний перелік віддалених і локальних посилань містить [branch-inventory.tsv](branch-inventory.tsv).

Історію робіт і запитів на злиття дивіться також у [хронології гілок](hub/ХРОНОЛОГІЯ-ГІЛОК.uk.md) та [реєстрі гілок і PR](hub/ГІЛКИ-ТА-ЗАПИТИ-НА-ЗЛИТТЯ.uk.md).

## Як читати карту

- `ancestor_of_main` показує, чи входить коміт до історії основної гілки. Збіг вмісту після перенесення комітів може потребувати окремої перевірки.
- `same_tip` перелічує посилання на той самий коміт. `nearest_ancestor_refs` показує найближчі гілки, коміти яких є предками. `distance` — кількість переходів до батьківських комітів.
- Позначка `local` означає локальне посилання, якого немає під такою самою назвою і SHA на GitHub. Посилання на віддалені гілки можуть змінюватися з часом.
- Збіг шляхів нижче є підказкою для перегляду. Він не доводить однаковості реалізацій.

## Збережені напрацювання

Гілки зберігають окремі знімки. Два знімки робочих дерев містять відстежувані зміни, включно з видаленнями. Ігноровані локальні файли до них не входять.

На комп’ютері власника додаткова історія збережена в `refs/preserve/branch-context-001/*`. Ці посилання локальні. Перед їх публікацією потрібно окремо перевірити, чи не містить стара історія даних, раніше вилучених із публічного репозиторію.

### bouwer-001 · `c1451de992d9`

Знімок — [audit/bouwer-001-context-20261221-160001](https://github.com/Tarasevych/hub/tree/audit/bouwer-001-context-20261221-160001). Джерело — `feature/bouwer-001-20261208-183802`, [коміт](https://github.com/Tarasevych/hub/commit/d2fd683abb5fc9cf9f1d570d66b73a7455fd7b48).

- [voornaamst](https://github.com/Tarasevych/hub/tree/voornaamst) — спільно змінених шляхів від бази — 17. Приклади — `backend/index.ts`, `migrations/rechten.sql`, `public/canonical-service.js`.
- [audit/sitebouwer-005-context-20261221-160002](https://github.com/Tarasevych/hub/tree/audit/sitebouwer-005-context-20261221-160002) — спільно змінених шляхів від бази — 15. Приклади — `backend/index.ts`, `migrations/rechten.sql`, `public/canonical-service.js`.
- [feature/sitebouwer-001-20261209-124500](https://github.com/Tarasevych/hub/tree/feature/sitebouwer-001-20261209-124500) — спільно змінених шляхів від бази — 15. Приклади — `backend/index.ts`, `migrations/rechten.sql`, `public/canonical-service.js`.
- [feature/sitebouwer-005-volledig-20261209-141500](https://github.com/Tarasevych/hub/tree/feature/sitebouwer-005-volledig-20261209-141500) — спільно змінених шляхів від бази — 15. Приклади — `backend/index.ts`, `migrations/rechten.sql`, `public/canonical-service.js`.
- [feature/sitebouwer-006-20261209-181935](https://github.com/Tarasevych/hub/tree/feature/sitebouwer-006-20261209-181935) — спільно змінених шляхів від бази — 15. Приклади — `backend/index.ts`, `migrations/rechten.sql`, `public/canonical-service.js`.
- [feature/sitebouwer-008-20261214-151000](https://github.com/Tarasevych/hub/tree/feature/sitebouwer-008-20261214-151000) — спільно змінених шляхів від бази — 17. Приклади — `backend/index.ts`, `migrations/rechten.sql`, `public/canonical-service.js`.
- [feature/sitebouwer-009-20261214-155200](https://github.com/Tarasevych/hub/tree/feature/sitebouwer-009-20261214-155200) — спільно змінених шляхів від бази — 17. Приклади — `backend/index.ts`, `migrations/rechten.sql`, `public/canonical-service.js`.
- [fix/sitebouwer-007-20261210-153000](https://github.com/Tarasevych/hub/tree/fix/sitebouwer-007-20261210-153000) — спільно змінених шляхів від бази — 15. Приклади — `backend/index.ts`, `migrations/rechten.sql`, `public/canonical-service.js`.
- [fix/sitebouwer-010-unified-20261214-211200](https://github.com/Tarasevych/hub/tree/fix/sitebouwer-010-unified-20261214-211200) — спільно змінених шляхів від бази — 17. Приклади — `backend/index.ts`, `migrations/rechten.sql`, `public/canonical-service.js`.
- [fix/sitebouwer-011-volledig-20261215-153651](https://github.com/Tarasevych/hub/tree/fix/sitebouwer-011-volledig-20261215-153651) — спільно змінених шляхів від бази — 17. Приклади — `backend/index.ts`, `migrations/rechten.sql`, `public/canonical-service.js`.
- [release/sitebouwer-006-20261209-193054](https://github.com/Tarasevych/hub/tree/release/sitebouwer-006-20261209-193054) — спільно змінених шляхів від бази — 15. Приклади — `backend/index.ts`, `migrations/rechten.sql`, `public/canonical-service.js`.
- [release/sitebouwer-006-20261209-205000](https://github.com/Tarasevych/hub/tree/release/sitebouwer-006-20261209-205000) — спільно змінених шляхів від бази — 15. Приклади — `backend/index.ts`, `migrations/rechten.sql`, `public/canonical-service.js`.
- [release/sitebouwer-007-20261210-155500](https://github.com/Tarasevych/hub/tree/release/sitebouwer-007-20261210-155500) — спільно змінених шляхів від бази — 15. Приклади — `backend/index.ts`, `migrations/rechten.sql`, `public/canonical-service.js`.
- [release/sitebouwer-008-20261214-184128](https://github.com/Tarasevych/hub/tree/release/sitebouwer-008-20261214-184128) — спільно змінених шляхів від бази — 17. Приклади — `backend/index.ts`, `migrations/rechten.sql`, `public/canonical-service.js`.
- [release/sitebouwer-009-20261214-191800](https://github.com/Tarasevych/hub/tree/release/sitebouwer-009-20261214-191800) — спільно змінених шляхів від бази — 17. Приклади — `backend/index.ts`, `migrations/rechten.sql`, `public/canonical-service.js`.
- [release/sitebouwer-010-20261214-213650](https://github.com/Tarasevych/hub/tree/release/sitebouwer-010-20261214-213650) — спільно змінених шляхів від бази — 17. Приклади — `backend/index.ts`, `migrations/rechten.sql`, `public/canonical-service.js`.
- [release/sitebouwer-011-20261215-192749](https://github.com/Tarasevych/hub/tree/release/sitebouwer-011-20261215-192749) — спільно змінених шляхів від бази — 17. Приклади — `backend/index.ts`, `migrations/rechten.sql`, `public/canonical-service.js`.

### sitebouwer-005 · `c197f439caeb`

Знімок — [audit/sitebouwer-005-context-20261221-160002](https://github.com/Tarasevych/hub/tree/audit/sitebouwer-005-context-20261221-160002). Джерело — `feature/sitebouwer-005-volledig-20261209-141500`, [коміт](https://github.com/Tarasevych/hub/commit/c0514d03cd64f08d85ec739e7d683c663d07048f).

- [voornaamst](https://github.com/Tarasevych/hub/tree/voornaamst) — спільно змінених шляхів від бази — 6. Приклади — `backend/sitebouwer-opslag.ts`, `backend/sitebouwer-vitrine.ts`, `server/start.ts`.
- [audit/bouwer-001-context-20261221-160001](https://github.com/Tarasevych/hub/tree/audit/bouwer-001-context-20261221-160001) — спільно змінених шляхів від бази — 15. Приклади — `backend/index.ts`, `migrations/rechten.sql`, `public/canonical-service.js`.
- [feature/sitebouwer-001-20261209-124500](https://github.com/Tarasevych/hub/tree/feature/sitebouwer-001-20261209-124500) — ця гілка є предком знімка.
- [feature/sitebouwer-005-volledig-20261209-141500](https://github.com/Tarasevych/hub/tree/feature/sitebouwer-005-volledig-20261209-141500) — ця гілка є предком знімка.
- [feature/sitebouwer-006-20261209-181935](https://github.com/Tarasevych/hub/tree/feature/sitebouwer-006-20261209-181935) — спільно змінених шляхів від бази — 3. Приклади — `backend/sitebouwer-opslag.ts`, `src/sitebouwer/BouwerSeoDomeinPaneel.tsx`, `src/sitebouwer/BouwerStudio.tsx`.
- [feature/sitebouwer-008-20261214-151000](https://github.com/Tarasevych/hub/tree/feature/sitebouwer-008-20261214-151000) — спільно змінених шляхів від бази — 6. Приклади — `backend/sitebouwer-opslag.ts`, `backend/sitebouwer-vitrine.ts`, `server/start.ts`.
- [feature/sitebouwer-009-20261214-155200](https://github.com/Tarasevych/hub/tree/feature/sitebouwer-009-20261214-155200) — спільно змінених шляхів від бази — 6. Приклади — `backend/sitebouwer-opslag.ts`, `backend/sitebouwer-vitrine.ts`, `server/start.ts`.
- [fix/sitebouwer-007-20261210-153000](https://github.com/Tarasevych/hub/tree/fix/sitebouwer-007-20261210-153000) — спільно змінених шляхів від бази — 6. Приклади — `backend/sitebouwer-opslag.ts`, `backend/sitebouwer-vitrine.ts`, `server/start.ts`.
- [fix/sitebouwer-010-unified-20261214-211200](https://github.com/Tarasevych/hub/tree/fix/sitebouwer-010-unified-20261214-211200) — спільно змінених шляхів від бази — 6. Приклади — `backend/sitebouwer-opslag.ts`, `backend/sitebouwer-vitrine.ts`, `server/start.ts`.
- [fix/sitebouwer-011-volledig-20261215-153651](https://github.com/Tarasevych/hub/tree/fix/sitebouwer-011-volledig-20261215-153651) — спільно змінених шляхів від бази — 6. Приклади — `backend/sitebouwer-opslag.ts`, `backend/sitebouwer-vitrine.ts`, `server/start.ts`.
- [release/sitebouwer-006-20261209-193054](https://github.com/Tarasevych/hub/tree/release/sitebouwer-006-20261209-193054) — спільно змінених шляхів від бази — 3. Приклади — `backend/sitebouwer-opslag.ts`, `src/sitebouwer/BouwerSeoDomeinPaneel.tsx`, `src/sitebouwer/BouwerStudio.tsx`.
- [release/sitebouwer-006-20261209-205000](https://github.com/Tarasevych/hub/tree/release/sitebouwer-006-20261209-205000) — спільно змінених шляхів від бази — 3. Приклади — `backend/sitebouwer-opslag.ts`, `src/sitebouwer/BouwerSeoDomeinPaneel.tsx`, `src/sitebouwer/BouwerStudio.tsx`.
- [release/sitebouwer-007-20261210-155500](https://github.com/Tarasevych/hub/tree/release/sitebouwer-007-20261210-155500) — спільно змінених шляхів від бази — 6. Приклади — `backend/sitebouwer-opslag.ts`, `backend/sitebouwer-vitrine.ts`, `server/start.ts`.
- [release/sitebouwer-008-20261214-184128](https://github.com/Tarasevych/hub/tree/release/sitebouwer-008-20261214-184128) — спільно змінених шляхів від бази — 6. Приклади — `backend/sitebouwer-opslag.ts`, `backend/sitebouwer-vitrine.ts`, `server/start.ts`.
- [release/sitebouwer-009-20261214-191800](https://github.com/Tarasevych/hub/tree/release/sitebouwer-009-20261214-191800) — спільно змінених шляхів від бази — 6. Приклади — `backend/sitebouwer-opslag.ts`, `backend/sitebouwer-vitrine.ts`, `server/start.ts`.
- [release/sitebouwer-010-20261214-213650](https://github.com/Tarasevych/hub/tree/release/sitebouwer-010-20261214-213650) — спільно змінених шляхів від бази — 6. Приклади — `backend/sitebouwer-opslag.ts`, `backend/sitebouwer-vitrine.ts`, `server/start.ts`.
- [release/sitebouwer-011-20261215-192749](https://github.com/Tarasevych/hub/tree/release/sitebouwer-011-20261215-192749) — спільно змінених шляхів від бази — 6. Приклади — `backend/sitebouwer-opslag.ts`, `backend/sitebouwer-vitrine.ts`, `server/start.ts`.

### release-001 · `7c2a30e6195a`

Знімок — [audit/release-001-context-20261221-160003](https://github.com/Tarasevych/hub/tree/audit/release-001-context-20261221-160003). Джерело — `7c2a30e6195a`, [коміт](https://github.com/Tarasevych/hub/commit/7c2a30e6195a9df5a1bb1c213f791a8098de098f).

- [audit/release-001-context-20261221-160004](https://github.com/Tarasevych/hub/tree/audit/release-001-context-20261221-160004) — спільно змінених шляхів від бази — 1. Приклади — `dist-uitgave/UITGAVE.json`.
- [audit/release-001-context-20261221-160005](https://github.com/Tarasevych/hub/tree/audit/release-001-context-20261221-160005) — спільно змінених шляхів від бази — 1. Приклади — `dist-uitgave/UITGAVE.json`.
- [audit/release-001-context-20261221-160006](https://github.com/Tarasevych/hub/tree/audit/release-001-context-20261221-160006) — спільно змінених шляхів від бази — 1. Приклади — `dist-uitgave/UITGAVE.json`.
- [release/release-001-20261207-222132](https://github.com/Tarasevych/hub/tree/release/release-001-20261207-222132) — спільно змінених шляхів від бази — 1. Приклади — `dist-uitgave/UITGAVE.json`.

### release-001 · `f4492379c4b2`

Знімок — [audit/release-001-context-20261221-160004](https://github.com/Tarasevych/hub/tree/audit/release-001-context-20261221-160004). Джерело — `f4492379c4b2`, [коміт](https://github.com/Tarasevych/hub/commit/f4492379c4b271678ddb7dd439c10002ddce1828).

- [audit/release-001-context-20261221-160003](https://github.com/Tarasevych/hub/tree/audit/release-001-context-20261221-160003) — спільно змінених шляхів від бази — 1. Приклади — `dist-uitgave/UITGAVE.json`.
- [audit/release-001-context-20261221-160005](https://github.com/Tarasevych/hub/tree/audit/release-001-context-20261221-160005) — спільно змінених шляхів від бази — 1. Приклади — `dist-uitgave/UITGAVE.json`.
- [audit/release-001-context-20261221-160006](https://github.com/Tarasevych/hub/tree/audit/release-001-context-20261221-160006) — спільно змінених шляхів від бази — 1. Приклади — `dist-uitgave/UITGAVE.json`.
- [release/release-001-20261207-222132](https://github.com/Tarasevych/hub/tree/release/release-001-20261207-222132) — спільно змінених шляхів від бази — 1. Приклади — `dist-uitgave/UITGAVE.json`.

### release-001 · `3c93de2d2791`

Знімок — [audit/release-001-context-20261221-160005](https://github.com/Tarasevych/hub/tree/audit/release-001-context-20261221-160005). Джерело — `3c93de2d2791`, [коміт](https://github.com/Tarasevych/hub/commit/3c93de2d27917e353554e3955ae3af56b5358581).

- [audit/release-001-context-20261221-160003](https://github.com/Tarasevych/hub/tree/audit/release-001-context-20261221-160003) — спільно змінених шляхів від бази — 1. Приклади — `dist-uitgave/UITGAVE.json`.
- [audit/release-001-context-20261221-160004](https://github.com/Tarasevych/hub/tree/audit/release-001-context-20261221-160004) — спільно змінених шляхів від бази — 1. Приклади — `dist-uitgave/UITGAVE.json`.
- [audit/release-001-context-20261221-160006](https://github.com/Tarasevych/hub/tree/audit/release-001-context-20261221-160006) — спільно змінених шляхів від бази — 1. Приклади — `dist-uitgave/UITGAVE.json`.
- [release/release-001-20261207-222132](https://github.com/Tarasevych/hub/tree/release/release-001-20261207-222132) — спільно змінених шляхів від бази — 1. Приклади — `dist-uitgave/UITGAVE.json`.

### release-001 · `dc5604dfcc60`

Знімок — [audit/release-001-context-20261221-160006](https://github.com/Tarasevych/hub/tree/audit/release-001-context-20261221-160006). Джерело — `dc5604dfcc60`, [коміт](https://github.com/Tarasevych/hub/commit/dc5604dfcc60d65890211cb901deafd3cf5b8c4e).

- [audit/release-001-context-20261221-160003](https://github.com/Tarasevych/hub/tree/audit/release-001-context-20261221-160003) — спільно змінених шляхів від бази — 1. Приклади — `dist-uitgave/UITGAVE.json`.
- [audit/release-001-context-20261221-160004](https://github.com/Tarasevych/hub/tree/audit/release-001-context-20261221-160004) — спільно змінених шляхів від бази — 1. Приклади — `dist-uitgave/UITGAVE.json`.
- [audit/release-001-context-20261221-160005](https://github.com/Tarasevych/hub/tree/audit/release-001-context-20261221-160005) — спільно змінених шляхів від бази — 1. Приклади — `dist-uitgave/UITGAVE.json`.
- [release/release-001-20261207-222132](https://github.com/Tarasevych/hub/tree/release/release-001-20261207-222132) — спільно змінених шляхів від бази — 1. Приклади — `dist-uitgave/UITGAVE.json`.

## Порядок роботи агентів

Перед перенесенням змін знайдіть задачу й пов’язані гілки в карті. Звірте актуальні SHA, історію та зміст змін. Якщо реалізації перекриваються, створіть окрему робочу гілку від погодженої основи, зафіксуйте джерела комітів і розв’яжіть конфлікти явно. Зберігайте початкові гілки та їхні коміти. Не зливайте зміни в основну гілку автоматично.

Для оновлення карти після отримання актуальних посилань виконайте `python scripts/branch-context.py --repo . --output .` у робочій гілці.
