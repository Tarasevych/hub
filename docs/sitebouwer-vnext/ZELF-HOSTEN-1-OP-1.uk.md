> 🌐 **Мова / Taal:** **Українська** · [Nederlands](ZELF-HOSTEN-1-OP-1.nl.md)

# Автономне розгортання «На власному залізі» (`Self-Hosted 1:1`)

Цей посібник описує, як розгорнути повну копію **Mijn Ruimte** та **SiteBouwer vNext** на власному сервері або в локальній мережі зі 100 % функціональним паритетом щодо хмарного середовища — без прив’язки до постачальника, без комерційних обмежень і з нульовою собівартістю для локального ШІ.

---

## 1. Архітектура 1:1 та відсутність прив’язки до домену

- **Середовище виконання:** Node.js 24+ (`node dist-server/migrate.mjs`, `node dist-server/start.mjs`).
- **База даних:** PostgreSQL 18 з увімкненою ізоляцією рядків (`FORCE ROW LEVEL SECURITY` за `app.user_id` та `app.ruimte`).
- **Локальний ШІ (`0 €`):** опційний контейнер або локальна служба `Ollama` (`OLLAMA_URL=http://127.0.0.1:11434`).
- **Домен:** жодного захардкодженого домену — уся конфігурація задається через змінну `PUBLIC_DOMAIN` (усталено `voorbeeld.lokaal`).
- **Портативність даних:** обмін між хмарним і автономним вузлами працює в обидва боки через архів `.sitebouwer-bundel.zip`.

---

## 2. Підготовка змінних середовища

1. Скопіюйте шаблон `zelf-hosten/.env.example`:
   - для Docker Compose — у `zelf-hosten/.env`;
   - для `systemd` на Linux — у `/etc/mijn-ruimte/zelf-hosten.env` із правами `0600 root:root`.
2. Задайте власний `PUBLIC_DOMAIN` (наприклад, `voorbeeld.lokaal` або ваш домен), `OWNER_EMAIL` (пошта першого власника, усталено `eigenaar@voorbeeld.lokaal`) та заповніть рядки підключення `DATABASE_URL`, `DATABASE_URL_SYSTEM` і `DATABASE_URL_APP` (роль застосунку під `FORCE ROW LEVEL SECURITY`).
3. Згенеруйте унікальні секретні ключі локально (ніколи не використовуйте значення-заглушки в робочому середовищі):

```bash
openssl rand -hex 32    # для SESSION_SECRET, AUDIT_IP_PEPPER, RECOVERY_CODE_PEPPER
openssl rand -base64 32 # для TOTP_ENCRYPTION_KEY_V1, OWNER_VAULT_ENCRYPTION_KEY_V1
```

---

## 3. Варіант А — Запуск через Docker Compose (`PostgreSQL 18 + App + Ollama`)

Усі сервіси описано в [`zelf-hosten/docker-compose.zelf-hosten.yml`](../../zelf-hosten/docker-compose.zelf-hosten.yml).

### Базовий запуск (застосунок + PostgreSQL 18)

```bash
cp zelf-hosten/.env.example zelf-hosten/.env
# Відредагуйте паролі та ключі у zelf-hosten/.env
docker compose -f zelf-hosten/docker-compose.zelf-hosten.yml --env-file zelf-hosten/.env up -d
```

### Запуск із локальним ШІ (`Ollama`, профіль `ollama`)

```bash
docker compose -f zelf-hosten/docker-compose.zelf-hosten.yml --env-file zelf-hosten/.env --profile ollama up -d
```

### Перевірка стану

- Служба `uploads-init` одноразово налаштовує теки й права на томі `uploads_data` для UID/GID `1000` (щоб медіатека й кеш Image-Proxy записувалися на диск без root-прав у контейнері `app`).
- Якщо готові артефакти `dist/` і `dist-server/` відсутні, контейнер `app` автоматично виконує повне складання `npm ci && npm run build && npm prune --omit=dev`, після чого запускає міграції `node dist-server/migrate.mjs` і сервер `node dist-server/start.mjs` під не-root користувачем.
- Точка перевірки справності: `http://127.0.0.1:8080/__gezondheid` (повертає HTTP `200` і `{ "ok": true, "db": true }`).
- Медіафайли та дані PostgreSQL зберігаються в іменованих томах `uploads_data` і `pg_data`.

---

## 4. Варіант Б — Нативне встановлення з `systemd` (Linux)

1. Складіть застосунок локально:

```bash
npm ci
npm run build
```

2. Розмістіть артефакти в `/srv/mijn-ruimte/current`, створіть системного користувача `mijnruimte` і теку `/srv/data/uploads` із правами для `mijnruimte:mijnruimte`.
3. Виконайте міграції бази даних PostgreSQL 18:

```bash
set -a
. /etc/mijn-ruimte/zelf-hosten.env
set +a
node /srv/mijn-ruimte/current/dist-server/migrate.mjs
```

4. Встановіть і запустіть загартований юніт [`zelf-hosten/mijn-ruimte-zelf.service`](../../zelf-hosten/mijn-ruimte-zelf.service) (містить `ProtectSystem=strict`, `NoNewPrivileges=yes`, `RestrictSUIDSGID=no`, `EnvironmentFile=/etc/mijn-ruimte/zelf-hosten.env`, `Restart=on-failure`):

```bash
sudo cp zelf-hosten/mijn-ruimte-zelf.service /etc/systemd/system/mijn-ruimte-zelf.service
sudo systemctl daemon-reload
sudo systemctl enable --now mijn-ruimte-zelf.service
curl -fsS http://127.0.0.1:8080/__gezondheid
```

5. Під’єднайте зворотний проксі (наприклад, [`zelf-hosten/Caddyfile.zelf-hosten`](../../zelf-hosten/Caddyfile.zelf-hosten), Nginx або Cloudflare Tunnel) до `127.0.0.1:8080`.

---

## 5. Безвтратне перенесення сайтів: Хмара ↔ Власний сервер

### А. Повний портативний пакет `.sitebouwer-bundel.zip`

У редакторі SiteBouwer відкрийте панель **«Мови сайту та відкритий імпорт» → «Пакет і імпорт ZIP»**:

1. Натисніть **«Експортувати .sitebouwer-bundel.zip»** — архів містить:
   - `manifest.json` (`sitebouwer-bundel-v2`, розміри в байтах і контрольні суми `crc32` + `fnv1a32`);
   - `document.json` (схема v2, дизайн-система `merkSysteem`, усі сторінки, секції, елементи та 3 брейкпоінти `1280 / 768 / 390`);
   - `cms-collecties.json`, `cms-items.json`, `blog-berichten.json`, `formulieren.json`, `automatiseringen.json`, `redirects.json`, `seo-geo.json`, `media-manifest.json`;
   - бінарні медіафайли в теці `media/`.
2. На цільовому сервері (хмарному чи автономному) виберіть отриманий `.sitebouwer-bundel.zip` у блоці **«Імпорт із файлу»**, перегляньте зведення маніфесту й натисніть **«Застосувати весь пакет»**.

### Б. Чистий статичний експорт (`0 КБ` JS редактора)

Для розміщення на будь-якому статичному хостингу або CDN натисніть **«Статичний HTML/CSS ZIP (0 JS)»**. Буде сформовано архів `<slug>-statisch.zip` із чистим HTML/CSS, метаданими SEO/GEO (`sitemap_index.xml`, `robots.txt`, `llms.txt`, `.well-known/mcp.json`, `rss.xml`) і нульовим виконавчим кодом редактора.
