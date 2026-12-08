-- Lange termijnen (tot 1 jaar) voor technische profielen en activeringen / Довгі строки (до 1 року) для технічних профілів і активацій.
ALTER TABLE app.tech_profielen DROP CONSTRAINT IF EXISTS tech_profielen_max_minuten_check;
ALTER TABLE app.tech_profielen ADD CONSTRAINT tech_profielen_max_minuten_check CHECK (max_minuten BETWEEN 15 AND 525600);
ALTER TABLE app.tech_activaties DROP CONSTRAINT IF EXISTS tech_activaties_duur;
ALTER TABLE app.tech_activaties ADD CONSTRAINT tech_activaties_duur CHECK (
  eind_op > begin_op AND eind_op <= begin_op + CASE WHEN modus = 'tijd' THEN interval '366 days' ELSE interval '366 days' END);
UPDATE app.tech_profielen SET max_minuten = 525600 WHERE rollen = ARRAY['eigenaar']::text[] AND max_minuten < 525600;
