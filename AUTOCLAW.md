> 🌐 **Мова:** **Українська** · [Nederlands](AUTOCLAW.nl.md) | [Головна](README.md) · [Покажчик документації](docs/ПОКАЖЧИК-ДОКУМЕНТАЦІЇ.uk.md)

<!-- orch-adapter -->
# Перехідник для AutoClaw (Z.ai / GLM, з'єднувач MCP mcp.tarasevych.com/autoclaw) · Adapter voor AutoClaw (Z.ai / GLM, MCP-verbinder mcp.tarasevych.com/autoclaw)

Цей файл — лише вказівник. Усі правила — в **AGENTS.md** (канонічне джерело) і `orchestratie/beleid.json`. Тут нічого не додається й не скасовується.
Dit bestand is alleen een verwijzing. Alle regels staan in **AGENTS.md** (`AGENTENREGELS.nl.md`) en `orchestratie/beleid.json`.

1. Прочитай **AGENTS.md** повністю (без доступу до сховища — `orchestratie/CONTEXT-COMPACT.md`); власна адреса з'єднувача MCP: `https://mcp.tarasevych.com/autoclaw`.
2. Ідентифікатор агента для кодів завдань, пакунків випуску й поля `AGENT`: `autoclaw` (модель `GLM-5.3-flashX-Legal` / `GLM`).
3. Перший крок сеансу: `node scripts/orch.mjs begin --agent autoclaw` — правила, навички (зокрема `klimop-architectuur`), досьє функції та паралельні задачі (AGENTS.md §9). Перед початком: `controleer` і `versheid --taak <ID> --fase start`. Перед передаванням: запис авторства `orch bijdrage`, `versheid --fase overdracht` + `ORCH-OVERDRACHT.json`.
4. **Цільова архітектура «Плющ» (`KLIMOP-001`, AGENTS.md §3б, §10, `docs/hub/АРХІТЕКТУРНИЙ-МАНІФЕСТ-ПЛЮЩ.uk.md`):** маніфест є цільовою концепцією і НЕ дозволяє негайно змінювати робочу інфраструктуру чи вимикати чинні сервери й PostgreSQL; кожну зміну перевіряй за 15 питаннями архітектурної перевірки (§10.4) та без заборонених спрощень (§10.5).
5. Мови (Абсолютний мовний закон): спілкування та звіти — виключно чистою українською (`uk`); коментарі, інтерфейс і документація — українською (`uk`) та нідерландською (`nl`) без русизмів, суржику й техно-сленгу. Повний канонічний текст закону й таблиця питомих відповідників: спільна навичка [`.agents/skills/movnyi-zakon/SKILL.md`](.agents/skills/movnyi-zakon/SKILL.md) (`mr://skills/movnyi-zakon`).
6. Жодних змін у робочому середовищі, гілках `voornaamst`, `integratie`, `release/*`, чужих гілках чи резервних копіях без явного погодження власника.
7. Після складання й перевірки випускного архіву обов'язково оприлюдни його в GitHub Releases (`gh release create <версія> -R Tarasevych/hub --target <повний 40-значний BRON-COMMIT>` із `.tar.gz`, `.sha256` і `-overdracht.zip`); публікація не є розгортанням — встановлює лише власник на сторінці «Оновлення». Деталі: AGENTS.md §5, REGELS-RELEASES-001.
8. Перед складанням і перед публікацією прочитай живий `https://hub.tarasevych.com/api/version` і звіри з `UITROL-BASIS`; при розбіжності перенеси зміни й склади знову. `geinstalleerd.json` оновлює встановлювач/власник, не агент. Перед здачею пройди перелік передконтролю в AGENTS.md §5.
