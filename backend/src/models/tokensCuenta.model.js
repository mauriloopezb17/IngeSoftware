// Consultas de enlaces y códigos de un solo uso (tabla token_cuenta).
import { consultar } from '../db/index.js';

export async function anularActivos(usuarioId, proposito, db = { consultar }) {
  await db.consultar(
    `UPDATE token_cuenta
        SET usado_en = now()
      WHERE usuario_id = $1 AND proposito = $2 AND usado_en IS NULL`,
    [usuarioId, proposito],
  );
}

export async function anularTodosActivos(usuarioId, db = { consultar }) {
  await db.consultar(
    `UPDATE token_cuenta
        SET usado_en = now()
      WHERE usuario_id = $1 AND usado_en IS NULL`,
    [usuarioId],
  );
}

export async function borrarVencidosAntiguos(db = { consultar }) {
  await db.consultar(
    `DELETE FROM token_cuenta
      WHERE expira_en < now() - interval '7 days'`,
  );
}

export async function insertar(
  { usuarioId, proposito, huella, duracionSegundos },
  db = { consultar },
) {
  const { rows } = await db.consultar(
    `INSERT INTO token_cuenta (usuario_id, proposito, huella, expira_en)
     VALUES ($1, $2, $3, now() + ($4 * interval '1 second'))
     RETURNING id, usuario_id, proposito, expira_en`,
    [usuarioId, proposito, huella, duracionSegundos],
  );
  return rows[0];
}

export async function buscarActivoPorHuella(huella, proposito, db = { consultar }) {
  const { rows } = await db.consultar(
    `SELECT tc.id, tc.usuario_id, tc.huella, tc.expira_en
       FROM token_cuenta tc
       JOIN usuario u ON u.id = tc.usuario_id
      WHERE tc.huella = $1
        AND tc.proposito = $2
        AND tc.usado_en IS NULL
        AND tc.expira_en > now()
        AND u.activo = true
      LIMIT 1`,
    [huella, proposito],
  );
  return rows[0];
}

// Consume el enlace en un solo UPDATE ... RETURNING para evitar doble uso en peticiones simultáneas.
export async function consumirPorHuella(huella, proposito, db = { consultar }) {
  const { rows } = await db.consultar(
    `UPDATE token_cuenta
        SET usado_en = now()
      WHERE huella = $1
        AND proposito = $2
        AND usado_en IS NULL
        AND expira_en > now()
      RETURNING usuario_id, huella`,
    [huella, proposito],
  );
  return rows[0];
}

// Bloquea la fila activa más reciente para verificar el código y contar intentos sin carreras.
export async function buscarCodigoActivoParaActualizar(usuarioId, proposito, db) {
  const { rows } = await db.consultar(
    `SELECT id, huella, intentos
       FROM token_cuenta
      WHERE usuario_id = $1
        AND proposito = $2
        AND usado_en IS NULL
        AND expira_en > now()
      ORDER BY fecha_creacion DESC, id DESC
      LIMIT 1
      FOR UPDATE`,
    [usuarioId, proposito],
  );
  return rows[0];
}

export async function marcarUsadoPorId(id, db = { consultar }) {
  await db.consultar('UPDATE token_cuenta SET usado_en = now() WHERE id = $1', [id]);
}

export async function registrarIntentoFallidoCodigo(id, maxIntentos, db = { consultar }) {
  await db.consultar(
    `UPDATE token_cuenta
        SET intentos = intentos + 1,
            usado_en = CASE WHEN intentos + 1 >= $2 THEN now() ELSE usado_en END
      WHERE id = $1`,
    [id, maxIntentos],
  );
}

export async function existeCodigoActivo(usuarioId, proposito, db = { consultar }) {
  const { rows } = await db.consultar(
    `SELECT 1
       FROM token_cuenta
      WHERE usuario_id = $1
        AND proposito = $2
        AND usado_en IS NULL
        AND expira_en > now()
      LIMIT 1`,
    [usuarioId, proposito],
  );
  return Boolean(rows[0]);
}
