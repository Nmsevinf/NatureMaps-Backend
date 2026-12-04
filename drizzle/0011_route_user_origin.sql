ALTER TABLE routes DROP CONSTRAINT IF EXISTS routes_origin_check;
ALTER TABLE routes ADD CONSTRAINT routes_origin_check
  CHECK (origen IN ('Predeterminado', 'Administración', 'Usuario'));
-- Usuario hardcodeado hasta que exista login:
--   Predeterminado → 1, Administración → 0, Usuario → 2
UPDATE routes SET user_id = CASE origen
  WHEN 'Administración' THEN 0 WHEN 'Usuario' THEN 2 ELSE 1 END;
