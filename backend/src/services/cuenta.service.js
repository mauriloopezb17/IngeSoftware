// Lógica de "Mi cuenta" (PATCH /api/auth/yo) y activación de cuenta por invitación.
import { createHash } from 'node:crypto';
import { ROLES } from '../constantes/catalogos.js';
import { transaccion } from '../db/index.js';
import { ErrorApp } from '../errores/ErrorApp.js';
import * as tokensCuentaModel from '../models/tokensCuenta.model.js';
import * as usuarios from '../models/usuarios.model.js';
import { hashearContrasena } from '../utils/contrasenas.js';
import { firmarToken } from '../utils/sesion.js';
import { obtenerUsuarioSesion } from './auth.service.js';
import { registrarCambio } from './bitacora.service.js';
import { PROPOSITOS_TOKEN, consumirEnlace } from './tokensCuenta.service.js';

const MENSAJE_INVITACION_INVALIDA =
  'El enlace de invitación no es válido o ya venció. Pide al administrador que te envíe uno nuevo.';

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

export async function validarInvitacion(token) {
  if (typeof token !== 'string' || !token) return false;
  const huella = createHash('sha256').update(token).digest('hex');
  const filaToken = await tokensCuentaModel.buscarActivoPorHuella(
    huella,
    PROPOSITOS_TOKEN.INVITACION,
  );
  if (!filaToken) return false;

  const usuario = await usuarios.buscarPorId(filaToken.usuario_id);
  return Boolean(usuario?.activo);
}

// Activa la cuenta invitada, guarda la contraseña elegida, anula otros enlaces y abre la sesión.
export async function activarCuenta({ token, contrasenaNueva }, contexto) {
  const hashNuevo = await hashearContrasena(contrasenaNueva);

  const usuarioId = await transaccion(async (db) => {
    const id = await consumirEnlace(token, PROPOSITOS_TOKEN.INVITACION, db);
    if (!id) {
      throw ErrorApp.validacion(undefined, [
        { campo: 'token', mensaje: MENSAJE_INVITACION_INVALIDA },
      ]);
    }

    const usuario = await usuarios.filaParaModificar(id, db);
    if (!usuario?.activo) {
      throw ErrorApp.validacion(undefined, [
        { campo: 'token', mensaje: MENSAJE_INVITACION_INVALIDA },
      ]);
    }

    const hashActual = usuario.hash_contrasena;
    await usuarios.actualizarContrasena(id, hashNuevo, db);
    for (const proposito of Object.values(PROPOSITOS_TOKEN)) {
      await tokensCuentaModel.anularActivos(id, proposito, db);
    }

    await registrarCambio(
      db,
      { ...contexto, usuarioId: contexto.usuarioId ?? id },
      {
        entidad: 'usuario',
        entidadId: id,
        accion: 'UPDATE',
        anterior: { hash_contrasena: hashActual },
        nuevo: { hash_contrasena: hashNuevo },
      },
    );
    return id;
  });

  const fechaUltimoAcceso = await usuarios.registrarAcceso(usuarioId);
  const fila = await usuarios.buscarPorId(usuarioId);
  const rolCodigo = ROLES.codigoDe(fila.rol_nombre);
  const {
    token: jwt,
    duracionSegundos,
    expiraEn,
  } = firmarToken({
    id: fila.id,
    rol: rolCodigo,
    sede: fila.sede_id,
  });

  const usuarioSesion = await obtenerUsuarioSesion(
    { ...fila, fecha_ultimo_acceso: fechaUltimoAcceso },
    expiraEn,
  );

  return { token: jwt, duracionSegundos, usuario: usuarioSesion };
}
