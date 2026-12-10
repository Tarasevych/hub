-- 0390 — Ключ розширення «Завжди» справді без кінця (рішення власника 10.12.2026, ПАІ-БРАУЗЕР).
-- 0390 — Extensiesleutel «Altijd» echt zonder einde (besluit van de eigenaar 10.12.2026, PAI-BROWSER).
--
-- Раніше «Без обмеження» мав приховану межу 366 днів (сервер щороку відкривав новий рядок). Тепер eind_op = NULL означає
-- «без кінця», але лише для einde_soort = 'handmatig'. Будь-який рядок із датою й далі має межу 366 днів (0110).
-- Vroeger had «Onbeperkt» een verborgen grens van 366 dagen (de server opende elk jaar een nieuwe rij). Nu betekent
-- eind_op NULL «zonder einde», maar alleen bij einde_soort = 'handmatig'. Elke rij met een datum houdt de grens van 366 dagen (0110).
-- Bestaande rijen veranderen niet: de server zet een oude «handmatig»-rij bij de volgende vernieuwing om naar NULL
-- als de extensie ≥ 0.9.8 is (backend/extensie-ontgrendeling.ts vernieuwEen).
DO $$
BEGIN
  IF to_regclass('app.extensie_ontgrendelingen') IS NOT NULL THEN
    ALTER TABLE app.extensie_ontgrendelingen ALTER COLUMN eind_op DROP NOT NULL;
    ALTER TABLE app.extensie_ontgrendelingen DROP CONSTRAINT IF EXISTS extensie_ontgrendelingen_zonder_einde;
    ALTER TABLE app.extensie_ontgrendelingen ADD CONSTRAINT extensie_ontgrendelingen_zonder_einde
      CHECK (eind_op IS NOT NULL OR einde_soort = 'handmatig');
  END IF;
END $$;
