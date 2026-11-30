-- 0344 — Таблиці власних доменів, маршрутів (режими А, Б, В), квитків сеансу PKCE, політики квот і розширення rp_id ключів доступу (DOMEIN-001, 30.11.2026).
-- 0344 — Tabellen voor eigen domeinen, routes (modi A, B, C), PKCE-sessiekaartjes, quotabeleid en rp_id op toegangssleutels (DOMEIN-001, 30.11.2026).

-- Головна таблиця прив'язаних латинських та кириличних доменів користувачів у розрізі просторів.
CREATE TABLE IF NOT EXISTS app.eigen_domeinen (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  ruimte text NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  domein_ascii text NOT NULL UNIQUE CHECK (
    length(domein_ascii) BETWEEN 4 AND 253
    AND domein_ascii ~ '^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{1,58}[a-z0-9])$'
    AND domein_ascii !~ '(^|\.)tarasevych\.com$'
  ),
  domein_unicode text NOT NULL CHECK (length(domein_unicode) BETWEEN 4 AND 253),
  routering_modus text NOT NULL DEFAULT 'A' CHECK (routering_modus IN ('A', 'B', 'C')),
  taal_bundel text NOT NULL DEFAULT 'uk' CHECK (taal_bundel IN ('uk', 'nl', 'eigen')),
  verificatie_token text NOT NULL CHECK (verificatie_token ~ '^mr-domein-v1=[A-Za-z0-9_-]{43}$'),
  txt_bevestigd_op timestamptz,
  status text NOT NULL DEFAULT 'wacht_op_txt' CHECK (status IN ('wacht_op_txt', 'actief', 'opgeschort_gebruiker', 'opgeschort_beheer', 'fout')),
  tls_status text NOT NULL DEFAULT 'wacht' CHECK (tls_status IN ('wacht', 'gereed_voor_uitgifte', 'actief', 'fout')),
  tls_verloopt_op timestamptz,
  tls_laatste_fout text NOT NULL DEFAULT '' CHECK (length(tls_laatste_fout) <= 300),
  doel_knooppunten jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(doel_knooppunten) = 'array' AND pg_column_size(doel_knooppunten) <= 4096),
  dns_koppeling_id uuid,
  aangemaakt_op timestamptz NOT NULL DEFAULT now(),
  bijgewerkt_op timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT eigen_domeinen_id_eigenaar_ruimte_uniek UNIQUE (id, user_id, ruimte)
);

CREATE INDEX IF NOT EXISTS eigen_domeinen_gebruiker_ruimte_idx
  ON app.eigen_domeinen (user_id, ruimte, aangemaakt_op DESC);

CREATE INDEX IF NOT EXISTS eigen_domeinen_actief_status_idx
  ON app.eigen_domeinen (status)
  WHERE status = 'actief';

-- Таблиця піддоменів, мовних префіксів шляхів і цільових прив'язок для режимів А, Б і В.
CREATE TABLE IF NOT EXISTS app.eigen_domein_routes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  domein_id uuid NOT NULL,
  user_id text NOT NULL,
  ruimte text NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  subdomein_ascii text NOT NULL DEFAULT '' CHECK (
    length(subdomein_ascii) <= 120
    AND (
      subdomein_ascii = ''
      OR subdomein_ascii ~ '^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$'
    )
  ),
  subdomein_unicode text NOT NULL DEFAULT '' CHECK (length(subdomein_unicode) <= 120),
  pad_voorvoegsel text NOT NULL DEFAULT '' CHECK (
    length(pad_voorvoegsel) <= 80
    AND (
      pad_voorvoegsel = ''
      OR (
        pad_voorvoegsel ~ '^/[^[:space:]?#]+$'
        AND pad_voorvoegsel !~ '//'
        AND pad_voorvoegsel !~ '/$'
      )
    )
    AND pad_voorvoegsel !~* '^/(?:(?:api|assets|downloads|\.well-known)(?:/|$)|__)'
  ),
  doel_dienst text NOT NULL CHECK (doel_dienst IN ('hub', 'identity', 'ai', 'mail', 'cloud', 'github', 'crm', 'huis', 'api', 'admin', 'mcp', 'gedeeld_map', 'vitrine')),
  vaste_tab text NOT NULL DEFAULT '' CHECK (length(vaste_tab) <= 60),
  doel_pad_code text NOT NULL DEFAULT '' CHECK (length(doel_pad_code) <= 120),
  tab_aliassen jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(tab_aliassen) = 'object' AND pg_column_size(tab_aliassen) <= 8192),
  actief boolean NOT NULL DEFAULT true,
  CONSTRAINT eigen_domein_routes_domein_fk FOREIGN KEY (domein_id, user_id, ruimte) REFERENCES app.eigen_domeinen(id, user_id, ruimte) ON DELETE CASCADE,
  UNIQUE (domein_id, subdomein_ascii, pad_voorvoegsel)
);

CREATE INDEX IF NOT EXISTS eigen_domein_routes_gebruiker_ruimte_idx
  ON app.eigen_domein_routes (user_id, ruimte, domein_id);

-- Одноразові короткочасні квитки обміну сеансом через id.tarasevych.com із перевіркою PKCE.
CREATE TABLE IF NOT EXISTS app.eigen_domein_sessie_kaartjes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  ruimte text NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  domein_id uuid NOT NULL,
  host_ascii text NOT NULL CHECK (
    length(host_ascii) BETWEEN 4 AND 253
    AND host_ascii ~ '^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{1,58}[a-z0-9])$'
  ),
  kaartje_hash text NOT NULL UNIQUE CHECK (kaartje_hash ~ '^[0-9a-f]{64}$'),
  pkce_challenge text NOT NULL CHECK (pkce_challenge ~ '^[A-Za-z0-9_-]{43}$'),
  state_waarde text NOT NULL CHECK (state_waarde ~ '^[A-Za-z0-9_-]{22,64}$'),
  grant_ref text NOT NULL CHECK (length(grant_ref) BETWEEN 8 AND 120),
  auth_methode text NOT NULL CHECK (length(auth_methode) BETWEEN 2 AND 40),
  ua_hash text NOT NULL CHECK (ua_hash ~ '^[0-9a-f]{64}$'),
  aangemaakt_op timestamptz NOT NULL DEFAULT now(),
  verloopt_op timestamptz NOT NULL,
  gebruikt_op timestamptz,
  CONSTRAINT eigen_domein_sessie_kaartjes_domein_fk FOREIGN KEY (domein_id, user_id, ruimte) REFERENCES app.eigen_domeinen(id, user_id, ruimte) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS eigen_domein_sessie_kaartjes_verloopt_idx
  ON app.eigen_domein_sessie_kaartjes (domein_id, verloopt_op);

-- Системна таблиця глобальних квот і перемикача сертифікатів за запитом (доступ лише системній ролі).
CREATE TABLE IF NOT EXISTS app.eigen_domein_beleid (
  sleutel text PRIMARY KEY DEFAULT 'standaard' CHECK (sleutel = 'standaard'),
  max_domeinen_per_ruimte integer NOT NULL DEFAULT 10 CHECK (max_domeinen_per_ruimte BETWEEN 1 AND 200),
  max_routes_per_domein integer NOT NULL DEFAULT 25 CHECK (max_routes_per_domein BETWEEN 1 AND 200),
  max_momentopnamen_per_domein integer NOT NULL DEFAULT 20 CHECK (max_momentopnamen_per_domein BETWEEN 1 AND 200),
  on_demand_tls_aan boolean NOT NULL DEFAULT true,
  bijgewerkt_op timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE app.eigen_domein_beleid ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.eigen_domein_beleid FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS eigen_domein_beleid_geen_app ON app.eigen_domein_beleid;
CREATE POLICY eigen_domein_beleid_geen_app ON app.eigen_domein_beleid
  USING (current_user::text <> 'mijnruimte_app')
  WITH CHECK (current_user::text <> 'mijnruimte_app');

INSERT INTO app.eigen_domein_beleid (sleutel)
VALUES ('standaard')
ON CONFLICT (sleutel) DO NOTHING;

-- Доповнювальне розширення ключів доступу WebAuthn ідентифікатором довіреної сторони (rp_id) для автономного входу на власному домені.
ALTER TABLE app.passkeys ADD COLUMN IF NOT EXISTS rp_id text NOT NULL DEFAULT 'tarasevych.com';
ALTER TABLE app.passkeys DROP CONSTRAINT IF EXISTS passkeys_rp_id_check;
ALTER TABLE app.passkeys ADD CONSTRAINT passkeys_rp_id_check CHECK (
  length(rp_id) BETWEEN 4 AND 253
  AND rp_id = lower(rp_id)
  AND (
    rp_id = 'localhost'
    OR rp_id ~ '^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{1,58}[a-z0-9])$'
  )
);
CREATE INDEX IF NOT EXISTS passkeys_user_rpid_idx
  ON app.passkeys (user_id, rp_id);

-- Примусова ізоляція рядків за користувачем і простором (user_id, ruimte).
ALTER TABLE app.eigen_domeinen ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.eigen_domeinen FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS eigen_domeinen_isolatie ON app.eigen_domeinen;
CREATE POLICY eigen_domeinen_isolatie ON app.eigen_domeinen
  USING (
    current_user::text <> 'mijnruimte_app'
    OR (
      user_id = NULLIF(current_setting('app.user_id', true), '')
      AND ruimte = NULLIF(current_setting('app.ruimte', true), '')
    )
  )
  WITH CHECK (
    current_user::text <> 'mijnruimte_app'
    OR (
      user_id = NULLIF(current_setting('app.user_id', true), '')
      AND ruimte = NULLIF(current_setting('app.ruimte', true), '')
    )
  );

ALTER TABLE app.eigen_domein_routes ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.eigen_domein_routes FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS eigen_domein_routes_isolatie ON app.eigen_domein_routes;
CREATE POLICY eigen_domein_routes_isolatie ON app.eigen_domein_routes
  USING (
    current_user::text <> 'mijnruimte_app'
    OR (
      user_id = NULLIF(current_setting('app.user_id', true), '')
      AND ruimte = NULLIF(current_setting('app.ruimte', true), '')
    )
  )
  WITH CHECK (
    current_user::text <> 'mijnruimte_app'
    OR (
      user_id = NULLIF(current_setting('app.user_id', true), '')
      AND ruimte = NULLIF(current_setting('app.ruimte', true), '')
    )
  );

ALTER TABLE app.eigen_domein_sessie_kaartjes ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.eigen_domein_sessie_kaartjes FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS eigen_domein_sessie_kaartjes_isolatie ON app.eigen_domein_sessie_kaartjes;
CREATE POLICY eigen_domein_sessie_kaartjes_isolatie ON app.eigen_domein_sessie_kaartjes
  USING (
    current_user::text <> 'mijnruimte_app'
    OR (
      user_id = NULLIF(current_setting('app.user_id', true), '')
      AND ruimte = NULLIF(current_setting('app.ruimte', true), '')
    )
  )
  WITH CHECK (
    current_user::text <> 'mijnruimte_app'
    OR (
      user_id = NULLIF(current_setting('app.user_id', true), '')
      AND ruimte = NULLIF(current_setting('app.ruimte', true), '')
    )
  );

-- Чисті спускові обробники оновлення bijgewerkt_op та сповіщення проміжного сховища маршрутів у пам'яті.
CREATE OR REPLACE FUNCTION app.eigen_domeinen_zet_bijgewerkt_op()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, app
AS $f$
BEGIN
  NEW.bijgewerkt_op := now();
  RETURN NEW;
END
$f$;

CREATE OR REPLACE FUNCTION app.eigen_domeinen_meld_wijziging()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, app
AS $f$
DECLARE
  v_rij jsonb;
  v_domein_id text;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_rij := to_jsonb(OLD);
  ELSE
    v_rij := to_jsonb(NEW);
  END IF;
  v_domein_id := COALESCE(v_rij->>'domein_id', v_rij->>'id', v_rij->>'sleutel', '');
  PERFORM pg_catalog.pg_notify(
    'eigen_domeinen_gewijzigd',
    json_build_object(
      'tabel', TG_TABLE_NAME,
      'actie', TG_OP,
      'domeinId', v_domein_id
    )::text
  );
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END
$f$;

DROP TRIGGER IF EXISTS eigen_domeinen_bijgewerkt_op_trg ON app.eigen_domeinen;
CREATE TRIGGER eigen_domeinen_bijgewerkt_op_trg
  BEFORE UPDATE ON app.eigen_domeinen
  FOR EACH ROW EXECUTE FUNCTION app.eigen_domeinen_zet_bijgewerkt_op();

DROP TRIGGER IF EXISTS eigen_domeinen_wijziging_trg ON app.eigen_domeinen;
CREATE TRIGGER eigen_domeinen_wijziging_trg
  AFTER INSERT OR UPDATE OR DELETE ON app.eigen_domeinen
  FOR EACH ROW EXECUTE FUNCTION app.eigen_domeinen_meld_wijziging();

DROP TRIGGER IF EXISTS eigen_domein_routes_wijziging_trg ON app.eigen_domein_routes;
CREATE TRIGGER eigen_domein_routes_wijziging_trg
  AFTER INSERT OR UPDATE OR DELETE ON app.eigen_domein_routes
  FOR EACH ROW EXECUTE FUNCTION app.eigen_domeinen_meld_wijziging();

DROP TRIGGER IF EXISTS eigen_domein_beleid_bijgewerkt_op_trg ON app.eigen_domein_beleid;
CREATE TRIGGER eigen_domein_beleid_bijgewerkt_op_trg
  BEFORE UPDATE ON app.eigen_domein_beleid
  FOR EACH ROW EXECUTE FUNCTION app.eigen_domeinen_zet_bijgewerkt_op();

DROP TRIGGER IF EXISTS eigen_domein_beleid_wijziging_trg ON app.eigen_domein_beleid;
CREATE TRIGGER eigen_domein_beleid_wijziging_trg
  AFTER INSERT OR UPDATE OR DELETE ON app.eigen_domein_beleid
  FOR EACH ROW EXECUTE FUNCTION app.eigen_domeinen_meld_wijziging();

DO $rechten$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mijnruimte_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON
      app.eigen_domeinen,
      app.eigen_domein_routes,
      app.eigen_domein_sessie_kaartjes
    TO mijnruimte_app;
    REVOKE ALL ON app.eigen_domein_beleid FROM mijnruimte_app;
    GRANT EXECUTE ON FUNCTION app.eigen_domeinen_zet_bijgewerkt_op() TO mijnruimte_app;
    GRANT EXECUTE ON FUNCTION app.eigen_domeinen_meld_wijziging() TO mijnruimte_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mijnruimte_system') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON
      app.eigen_domeinen,
      app.eigen_domein_routes,
      app.eigen_domein_sessie_kaartjes,
      app.eigen_domein_beleid
    TO mijnruimte_system;
    GRANT EXECUTE ON FUNCTION app.eigen_domeinen_zet_bijgewerkt_op() TO mijnruimte_system;
    GRANT EXECUTE ON FUNCTION app.eigen_domeinen_meld_wijziging() TO mijnruimte_system;
  END IF;
END
$rechten$;
