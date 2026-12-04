-- Migración 019: fecha de activación de cuenta para invitaciones por correo (OBS-3).
BEGIN;

ALTER TABLE usuario
    ADD COLUMN IF NOT EXISTS cuenta_activada_en timestamptz NULL DEFAULT now();

UPDATE usuario
   SET cuenta_activada_en = fecha_creacion
 WHERE cuenta_activada_en IS NOT NULL;

COMMIT;
