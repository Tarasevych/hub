> 🌐 **Taal / Мова:** [Українська](ZELF-HOSTEN-1-OP-1.uk.md) · **Nederlands**

# Zelf-hosten 1:1-handleiding (`Self-Hosted 1:1`)

Deze handleiding legt uit hoe u een volledige 1:1-kopie van **Mijn Ruimte** en **SiteBouwer vNext** op uw eigen server of in uw eigen netwerk draait — zonder leveranciersvergrendeling, zonder kunstmatige quota en met 0 € kosten voor lokale AI.

---

## 1. Architectuur 1:1 en domeinonafhankelijkheid

- **Runtime:** Node.js 24+ (`node dist-server/migrate.mjs`, `node dist-server/start.mjs`).
- **Database:** PostgreSQL 18 met rij-isolatie (`FORCE ROW LEVEL SECURITY` op `app.user_id` en `app.ruimte`).
- **Lokale AI (`0 €`):** optionele `Ollama`-container of lokale dienst (`OLLAMA_URL=http://127.0.0.1:11434`).
- **Domein:** volledig configureerbaar via `PUBLIC_DOMAIN` (standaard `voorbeeld.lokaal`), geen hardgecodeerd productiedomein.
- **Overdraagbaarheid:** tweerichtingsmigratie tussen wolk en eigen server via `.sitebouwer-bundel.zip`.

---

## 2. Omgevingsvariabelen voorbereiden

1. Kopieer het voorbeeldbestand `zelf-hosten/.env.example`:
   - voor Docker Compose naar `zelf-hosten/.env`;
   - voor `systemd` op Linux naar `/etc/mijn-ruimte/zelf-hosten.env` met rechten `0600 root:root`.
2. Vul uw eigen `PUBLIC_DOMAIN` in (bijvoorbeeld `voorbeeld.lokaal` of uw eigen domeinnaam), `OWNER_EMAIL` (e-mailadres van de hoofdeigenaar, standaard `eigenaar@voorbeeld.lokaal`) en stel `DATABASE_URL`, `DATABASE_URL_SYSTEM` en `DATABASE_URL_APP` (app-rol met `FORCE ROW LEVEL SECURITY`) in.
3. Genereer unieke cryptografische geheimen (gebruik nooit de voorbeeldwaarden in productie):

```bash
openssl rand -hex 32    # voor SESSION_SECRET, AUDIT_IP_PEPPER, RECOVERY_CODE_PEPPER
openssl rand -base64 32 # voor TOTP_ENCRYPTION_KEY_V1, OWNER_VAULT_ENCRYPTION_KEY_V1
```

---

## 3. Optie A — Starten met Docker Compose (`PostgreSQL 18 + App + Ollama`)

Alle diensten staan gedefinieerd in [`zelf-hosten/docker-compose.zelf-hosten.yml`](../../zelf-hosten/docker-compose.zelf-hosten.yml).

### Standaardstapel (app + PostgreSQL 18)

```bash
cp zelf-hosten/.env.example zelf-hosten/.env
# Pas wachtwoorden en sleutels aan in zelf-hosten/.env
docker compose -f zelf-hosten/docker-compose.zelf-hosten.yml --env-file zelf-hosten/.env up -d
```

### Met lokale AI (`Ollama`-profiel)

```bash
docker compose -f zelf-hosten/docker-compose.zelf-hosten.yml --env-file zelf-hosten/.env --profile ollama up -d
```

### Controle

- De eenmalige dienst `uploads-init` maakt de submappen aan en zet de rechten op het volume `uploads_data` goed voor UID/GID `1000`, zodat media-uploads en de Image-Proxy-cache schrijfbaar zijn zonder rootrechten op `app`.
- Als `dist/` of `dist-server/` nog niet aanwezig zijn, bouwt `app` eerst via `npm ci && npm run build && npm prune --omit=dev` en voert daarna `node dist-server/migrate.mjs` en `node dist-server/start.mjs` uit als niet-rootgebruiker.
- Gezondheidscontrole: `http://127.0.0.1:8080/__gezondheid` geeft HTTP `200` en `{ "ok": true, "db": true }` terug.
- Mediabestanden en databasegegevens worden bewaard in benoemde volumes (`uploads_data` en `pg_data`).

---

## 4. Optie B — Rechtstreekse Linux-installatie met `systemd`

1. Bouw de applicatie:

```bash
npm ci
npm run build
```

2. Plaats de gebouwde bestanden in `/srv/mijn-ruimte/current`, maak een systeemgebruiker `mijnruimte` aan en geef die schrijfrechten op `/srv/data/uploads`.
3. Voer de databasemigraties uit op PostgreSQL 18:

```bash
set -a
. /etc/mijn-ruimte/zelf-hosten.env
set +a
node /srv/mijn-ruimte/current/dist-server/migrate.mjs
```

4. Installeer en activeer de verharde eenheid [`zelf-hosten/mijn-ruimte-zelf.service`](../../zelf-hosten/mijn-ruimte-zelf.service) (met o.a. `ProtectSystem=strict`, `NoNewPrivileges=yes`, `RestrictSUIDSGID=no`, `EnvironmentFile=/etc/mijn-ruimte/zelf-hosten.env`, `Restart=on-failure`):

```bash
sudo cp zelf-hosten/mijn-ruimte-zelf.service /etc/systemd/system/mijn-ruimte-zelf.service
sudo systemctl daemon-reload
sudo systemctl enable --now mijn-ruimte-zelf.service
curl -fsS http://127.0.0.1:8080/__gezondheid
```

5. Plaats uw omgekeerde proxy (bijv. [`zelf-hosten/Caddyfile.zelf-hosten`](../../zelf-hosten/Caddyfile.zelf-hosten), Nginx of Cloudflare Tunnel) voor `127.0.0.1:8080`.

---

## 5. Verliesvrije migratie: Wolk ↔ Zelf-Hosted

### A. Volledige draagbare bundel `.sitebouwer-bundel.zip`

Open in SiteBouwer het paneel **«Talen van de site & open import» → «Bundel & import ZIP»**:

1. Klik op **«Exporteer .sitebouwer-bundel.zip»** — het archief bevat:
   - `manifest.json` (`sitebouwer-bundel-v2`, bestandsgroottes en controlesommen `crc32` + `fnv1a32`);
   - `document.json` (schema v2, `merkSysteem`, alle pagina’s, secties, elementen en 3 breekpunten `1280 / 768 / 390`);
   - `cms-collecties.json`, `cms-items.json`, `blog-berichten.json`, `formulieren.json`, `automatiseringen.json`, `redirects.json`, `seo-geo.json`, `media-manifest.json`;
   - binaire mediabestanden onder `media/`.
2. Selecteer het bestand op de doelomgeving bij **«Importeren uit bestand»**, controleer de tellingen in het manifest en klik op **«Volledige bundel toepassen»**.

### B. Zuiver statische export (`0 KB` editor-JS)

Voor plaatsing op elke statische webserver of CDN kiest u **«Statische HTML/CSS ZIP (0 JS)»**. Dit levert `<slug>-statisch.zip` op met HTML/CSS, SEO/GEO-bestanden (`sitemap_index.xml`, `robots.txt`, `llms.txt`, `.well-known/mcp.json`, `rss.xml`) en nul editor-JavaScript.
