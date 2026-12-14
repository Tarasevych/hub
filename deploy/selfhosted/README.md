> 🌐 **Мова / Taal:** **Українська (`uk`)** · **Nederlands (`nl`)**

# Mijn Ruimte + SiteBouwer vNext — Посібник із власного розгортання (Self-Hosted 1:1) · Handleiding voor zelf-hosten

Цей каталог забезпечує повний **1:1 паритет** між стандартною ВМ-установкою та будь-яким власним сервером (Docker Compose або bare-metal systemd) без жодної прив'язки до хмарних SaaS-платформ чи фіксованого домену.

Deze map biedt volledige **1:1-pariteit** tussen een standaard VM-installatie en elke eigen server (Docker Compose of bare-metal systemd), zonder enige SaaS-lock-in of vastgelegd domein.

---

## 1. Розгортання через Docker Compose · Implementatie met Docker Compose

### Передумови · Vereisten
- Docker Engine `26+` + Docker Compose v2
- Попередньо зібрані артефакти у корені репозиторію (`npm ci && npm run build` формує `dist/` та `dist-server/`)
- Власний домен у змінній `SELFHOSTED_PUBLIC_DOMAIN` (наприклад, `example.com`)

### Кроки запуску · Stappenplan
1. Скопіюйте шаблон середовища і згенеруйте локальні ключі / Kopieer het omgevingsbestand en genereer lokale sleutels:
   ```bash
   cd deploy/selfhosted
   cp .env.example .env
   ```
   Замініть усі значення `REPLACE_WITH_OPENSSL_RAND_*` за допомогою `openssl rand -base64 32` / `openssl rand -base64 48` / `openssl rand -hex 24`.
2. Переконайтеся, що в корені проєкту виконано збірку / Zorg dat de build in de projectwortel klaarstaat:
   ```bash
   npm ci && npm run build
   ```
3. Запустіть стек PostgreSQL 18 + міграції + застосунок + Caddy 2 (автоматичний TLS) / Start PostgreSQL 18 + migraties + app + Caddy 2 (automatische TLS):
   ```bash
   docker compose up -d
   ```
4. Перевірте стан здоров'я сервісу (`/api/version` та `/__gezondheid`) / Controleer de status (`/api/version` en `/__gezondheid`):
   ```bash
   docker compose ps
   curl -fsS -H "Host: hub.${SELFHOSTED_PUBLIC_DOMAIN}" http://127.0.0.1:${PORT:-4179}/api/version
   ```

---

## 2. Розгортання через systemd на Ubuntu 24.04 / 26.04 LTS · Bare-metal systemd op Ubuntu 24.04 / 26.04 LTS

### Стек · Stack
- `Node.js 24/26 LTS` (`/usr/bin/node`)
- `PostgreSQL 16–18`
- `Caddy 2` (використовуйте `deploy/selfhosted/Caddyfile` з `APP_UPSTREAM=127.0.0.1:4179`)

### Налаштування · Configuratie
1. Створіть системного користувача `mijnruimte` та каталоги даних / Maak systeemgebruiker `mijnruimte` en datamappen aan:
   ```bash
   sudo useradd --system --no-create-home --shell /usr/sbin/nologin mijnruimte || true
   sudo install -d -o mijnruimte -g mijnruimte -m 0750 /srv/data/uploads /srv/data/sitebouwer-media /srv/data/sitebouwer-media-cache
   ```
2. Згенеруйте `/etc/mijn-ruimte/geheimen.env` (`0600 root:root`) на базі `deploy/selfhosted/.env.example` або через `sudo bash deploy/geheimen-aanmaken.sh`.
3. Виконайте міграції бази даних / Voer databasemigraties uit:
   ```bash
   NODE_ENV=production DATABASE_URL_MIGRATIE="..." node /srv/mijn-ruimte/current/dist-server/migrate.mjs
   ```
4. Встановіть unit-файл (містить `RestrictSUIDSGID=no` для сумісності `tar 1.35` `openat2` на Ubuntu 24/26) / Installeer de systemd-unit (bevat `RestrictSUIDSGID=no` voor `tar 1.35` `openat2`-compatibiliteit):
   ```bash
   sudo install -m 0644 deploy/selfhosted/systemd/mijn-ruimte.service /etc/systemd/system/mijn-ruimte.service
   sudo systemctl daemon-reload
   sudo systemctl enable --now mijn-ruimte
   ```

---

## 3. Безкоштовний локальний ШІ через Ollama · Kosteloze lokale AI met Ollama

ШІ-асистент SiteBouwer (`Aria`-класу) працює **без платних API-ключів** за трирівневою схемою:
1. Локальна модель **Ollama** (`OLLAMA_URL=http://ollama:11434`),
2. Власний ключ користувача (**BYOK** у `Sleutelkluis`),
3. Детермінований офлайн-синтезатор (завжди доступний без інтернету).

De SiteBouwer AI-assistent werkt **zonder betaalde API-abonnementen** via drie lagen: lokale **Ollama** (`OLLAMA_URL`), persoonlijke **BYOK**-sleutel uit de Sleutelkluis, en de deterministische offline-synthesizer.

Запуск разом з Ollama / Starten met Ollama:
```bash
docker compose --profile ollama up -d
docker exec -it mijn-ruimte-ollama ollama pull qwen2.5:7b-instruct
```

---

## 4. Міграція сайту 1:1 через `.sitebouwer-bundel.zip` · 1:1 Site-migratie via `.sitebouwer-bundel.zip`

Будь-який сайт SiteBouwer переноситься між інсталяціями **1:1 без втрат** через портативний пакет `.sitebouwer-bundel.zip`:
1. **Експорт (джерело / bron):** у SiteBouwer Studio оберіть **Експорт → Портативний пакет (`.sitebouwer-bundel.zip`)** (`POST /api/owner/sitebouwer/bundel/exporteren`). Пакет містить документ сайту (`schema 2`), глобальні токени `Бренд`, сторінки, колекції та записи CMS, статті й налаштування блогу, форми v4, ланцюжки автоматизацій DAG, 301/302-перенаправлення та налаштування SEO/GEO.
2. **Імпорт (ціль / doel):** на новому self-hosted сервері відкрийте SiteBouwer Studio → **Імпорт `.sitebouwer-bundel.zip`** (`POST /api/owner/sitebouwer/bundel/importeren`) — усі структури буде відновлено з новим `siteId` під ізоляцією `(user_id, ruimte)` (`FORCE RLS`).
3. **Статичний ZIP без бекенду / Statische ZIP zonder backend:** за потреби можна також експортувати чистий статичний HTML/CSS/JS-архів (`POST /api/owner/sitebouwer/statisch/exporteren`) для розміщення на будь-якому вебсервері (Caddy, Nginx, Apache).
