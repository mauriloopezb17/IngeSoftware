-- Migración 018: teléfono y cargo opcionales de los usuarios del panel (OBS-3).
BEGIN;

ALTER TABLE usuario
    ADD COLUMN IF NOT EXISTS telefono varchar(20) NULL,
    ADD COLUMN IF NOT EXISTS cargo varchar(80) NULL;

COMMIT;
