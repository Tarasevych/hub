> 🌐 **Мова / Taal:** **Українська** · [Nederlands](WIJZIGINGEN-20261207-RELEASE-001.nl.md) | [Головна](../README.md) · [Покажчик документації](../docs/ПОКАЖЧИК-ДОКУМЕНТАЦІЇ.md)

# Випуск `RELEASE-001` (`20261207-222132`) — 7 хвиль екосистеми та оптимізація швидкодії

- **Тег і версія:** `20261207-222132` (`487876e543bb926eb4a2797733c54c1f027c1e4e`)
- **Гілка розробки:** `feature/release-001-20261207-021000` → злито з `--no-ff` в `integratie` та `voornaamst`
- **Походження та докази:** [TRACE-001 досьє](../orchestratie/ontwikkelarchieven/RELEASE-001.json) · [Публічний огляд доказів](../docs/bewijs/release-001/OVERZICHT-RELEASE-001.uk.md)
- **Статус на сервері:** Встановлено на `https://hub.tarasevych.com` (перевірено через `/api/version`)

## Що увійшло у випуск

1. **Хвиля 0 (`HYGIENE-001`):** узгодження бази коду й дзеркала `bron/`, увімкнення захисту гілок `integratie` / `voornaamst`, перенесення покращень супутніх компонентів (`extension/bewaker.js`, `shared/ai-toegang.ts`, `shared/mail-acties.ts`).
2. **Хвиля 1 (`KERN-GRAF-001`, міграція `0362`):** прапорець `ecosysteem-koppelingen-v1`, таблиця `app.ecosysteem_koppelingen` з `ENABLE + FORCE RLS`, розширення `DEELBARE_DIENSTEN` до 13 служб, обгортка `inLade()`, парсер `mr://` та панель `GekoppeldeMiddelenBalk`.
3. **Хвиля 2 (`TAKEN-FED-001`, міграція `0363`):** федерація 8 сховищ завдань (`bord`, `geheugen`, `notities`, `crm`, `afstemming`, `github`, `agenda`, `nahaduvannya`), сторінка `/taken` і синхронізація `NAHADUVANNYA.md` без секретів.
4. **Хвиля 3 (`VERRIJK-001`, міграція `0364`):** 4 нові прапорці (типово вимкнені), конвеєри Пошта → Хмара → CRM → Календар/Завдання, 360°-досьє CRM, адаптери WebDAV/S3 і міст MQTT/Zigbee2MQTT із блокуванням критичних дій.
5. **Хвиля 4 (`ZOEK-KENNIS-001`, міграція `0365`):** повносервісний і гібридний RRF-пошук (`app.zoek_vectoren` із `FORCE RLS`) + нуль-знаннєвий оперативний індекс DEK у сесії (`backend/zoek-sleutelkluis-index.ts`).
6. **Хвилі 5–6 (`TOEGANG-BUS-001`, `KLIMOP-ECO-001`, міграції `0366`–`0367`):** MCP v2, OAuth 2.1 + PKCE `S256`, `/api/v1` із забороненими областями, транзакційна шина подій, `WerkstromenBouwer` із `noodstop` і пасивна звірка «Плюща».
7. **Аудит швидкодії, консолідація UI та розумне керування прапорцями (`R1–R5` / `VLAG-002`):**
   - гідратація прапорців із bootstrap та локальне оцінювання OFREP без повторних мережевих запитів;
   - винесення фонових задач у `server/achtergrond-werker.ts`;
   - консолідація 4 палітр, дедуплікація `CanoniekAccountMenu` / `werkblad` SWR / SSE-слухача та усунення монтування старого шару до `klaar`;
   - зменшення HTTP-запитів у 16 порівняльних сценаріях із 6 020 до 3 175 (-47,3%), OFREP-запитів 47 → 0 і помилок 38 → 0;
   - виправлення чистої серверної збірки без `rapporten/` у `scripts/kleur-contrast-controle.mjs`, `scripts/thema-css.mjs` і `scripts/merk-officieel-maken.mjs`.
