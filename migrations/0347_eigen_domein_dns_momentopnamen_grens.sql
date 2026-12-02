-- 0347 — Межа знімків зони DNS власного домену: щонайбільше max_momentopnamen_per_domein (типово 20) на домен, найстаріші видаляються (DOMEIN-001, Віха 4, частина 4.3, 30.11.2026).
-- 0347 — Grens voor DNS-zonemomentopnamen per eigen domein: hoogstens max_momentopnamen_per_domein (standaard 20), de oudste vervallen (DOMEIN-001, mijlpaal 4, deel 4.3).

-- Сталий порядок знімків навіть у межах однієї транзакції (now() однаковий). · Vaste volgorde, ook binnen één transactie.
ALTER TABLE app.eigen_domein_dns_momentopnamen
  ADD COLUMN IF NOT EXISTS volgnr bigint GENERATED ALWAYS AS IDENTITY;

CREATE INDEX IF NOT EXISTS eigen_domein_dns_momentopnamen_volgnr_idx
  ON app.eigen_domein_dns_momentopnamen (domein_id, volgnr DESC);

-- Функція виконується з правами власника: роль застосунку не читає системну таблицю квот, але межа діє для неї так само.
-- De functie draait met de rechten van de eigenaar: de app-rol leest de quotatabel niet, maar de grens geldt evengoed.
CREATE OR REPLACE FUNCTION app.eigen_domein_dns_momentopnamen_snoeien()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, app
AS $snoei$
DECLARE
  grens integer;
BEGIN
  SELECT b.max_momentopnamen_per_domein INTO grens FROM app.eigen_domein_beleid b WHERE b.sleutel = 'standaard';
  grens := COALESCE(grens, 20);
  DELETE FROM app.eigen_domein_dns_momentopnamen m
   WHERE m.domein_id = NEW.domein_id
     AND m.volgnr NOT IN (
       SELECT k.volgnr FROM app.eigen_domein_dns_momentopnamen k
        WHERE k.domein_id = NEW.domein_id
        ORDER BY k.volgnr DESC
        LIMIT grens
     );
  RETURN NULL;
END
$snoei$;

REVOKE ALL ON FUNCTION app.eigen_domein_dns_momentopnamen_snoeien() FROM PUBLIC;

DROP TRIGGER IF EXISTS eigen_domein_dns_momentopnamen_snoeien_trg ON app.eigen_domein_dns_momentopnamen;
CREATE TRIGGER eigen_domein_dns_momentopnamen_snoeien_trg
  AFTER INSERT ON app.eigen_domein_dns_momentopnamen
  FOR EACH ROW EXECUTE FUNCTION app.eigen_domein_dns_momentopnamen_snoeien();
