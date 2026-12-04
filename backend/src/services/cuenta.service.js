// Lógica de "Mi cuenta" (PATCH /api/auth/yo).
import { transaccion } from '../db/index.js';
import { ErrorApp } from '../errores/ErrorApp.js';
import * as usuarios from '../models/usuarios.model.js';
import { obtenerUsuarioSesion } from './auth.service.js';
import { registrarCambio } from './bitacora.service.js';

export async function actualizarMiCuenta(usuarioActual, datos, contexto) {
  await transaccion(async (db) => {
    const anteriorConRol = await usuarios.filaParaModificar(usuarioActual.id, db);
    if (!anteriorConRol) throw ErrorApp.noEncontrado('El usuario no existe.');

    const { rol_nombre: _rolNombre, ...anterior } = anteriorConRol;
    const nuevo = await usuarios.actualizar(
      usuarioActual.id,
      {
        nombreCompleto: datos.nombreCompleto,
        telefono: datos.telefono,
      },
      db,
    );

    await registrarCambio(db, contexto, {
      entidad: 'usuario',
      entidadId: usuarioActual.id,
      accion: 'UPDATE',
      anterior,
      nuevo,
    });
  });

  const filaActualizada = await usuarios.buscarPorId(usuarioActual.id);
  return obtenerUsuarioSesion(filaActualizada, usuarioActual.sesionExpiraEn);
}
