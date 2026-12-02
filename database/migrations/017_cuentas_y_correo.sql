-- Migración 017: columnas de sesión y verificación en dos pasos en usuario, y tabla token_cuenta para enlaces y códigos de un solo uso.
BEGIN;

ALTER TABLE usuario
  ADD COLUMN IF NOT EXISTS sesiones_validas_desde timestamptz NULL,
  ADD COLUMN IF NOT EXISTS dos_pasos boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS dos_pasos_exigido boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS token_cuenta (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  usuario_id integer NOT NULL REFERENCES usuario(id) ON DELETE CASCADE,
  proposito varchar(30) NOT NULL CHECK (
    proposito IN (
      'RECUPERAR_CONTRASENA',
      'INVITACION',
      'CODIGO_INICIO_SESION',
      'ACTIVAR_DOS_PASOS'
    )
  ),
  huella char(64) NOT NULL,
  intentos smallint NOT NULL DEFAULT 0,
  expira_en timestamptz NOT NULL,
  usado_en timestamptz NULL,
  fecha_creacion timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS token_cuenta_huella_idx
  ON token_cuenta (huella);

CREATE INDEX IF NOT EXISTS token_cuenta_usuario_proposito_activos_idx
  ON token_cuenta (usuario_id, proposito)
  WHERE usado_en IS NULL;

COMMIT;
