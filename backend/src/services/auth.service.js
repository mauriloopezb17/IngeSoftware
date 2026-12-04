// Lógica de sesión del panel (docs/api/autenticacion.md).
import { obtenerEntorno } from '../config/entorno.js';
import { obtenerLogger } from '../config/logger.js';
import { ROLES } from '../constantes/catalogos.js';
import { permisosDe } from '../constantes/permisos.js';
import { transaccion } from '../db/index.js';
import { ErrorApp } from '../errores/ErrorApp.js';
import * as tokensCuentaModel from '../models/tokensCuenta.model.js';
import * as usuarios from '../models/usuarios.model.js';
import {
  hashearContrasena,
  verificarContrasena,
  verificarContrasenaFicticia,
} from '../utils/contrasenas.js';
import { formatearFechaHora } from '../utils/formato.js';
import { firmarToken, verificarToken } from '../utils/sesion.js';
import { CONTEXTO_DEL_SISTEMA, registrarCambio } from './bitacora.service.js';
import { enviarCorreo } from './correo.service.js';
import { contrasenaCambiada, recuperarContrasena } from './plantillasCorreo.js';
import { PROPOSITOS_TOKEN, consumirEnlace, crearEnlace } from './tokensCuenta.service.js';

// El mismo mensaje para correo inexistente, contraseña incorrecta o usuario inactivo:
// no debe revelar qué correos están registrados.
const MENSAJE_CREDENCIALES = 'Correo o contraseña incorrectos.';

// Sin cookie, token inválido o vencido, o usuario desactivado o borrado.
const MENSAJE_SESION_EXPIRADA = 'Tu sesión expiró. Vuelve a iniciar sesión.';

// Objeto de usuario que devuelven el login y /auth/yo. "sede" es null si el usuario no tiene
// (solo el Administrador puede no tener sede).
export function aUsuarioSesion(fila, sesionExpiraEn, gruposAsignados = []) {
  const rol = ROLES.aEnumeracion(fila.rol_nombre);

  return {
    id: fila.id,
    nombreCompleto: fila.nombre_completo,
    correo: fila.correo,
    telefono: fila.telefono ?? null,
    cargo: fila.cargo ?? null,
    rol,
    sede:
      fila.sede_id === null
        ? null
        : { id: fila.sede_id, nombre: fila.sede_nombre, slug: fila.sede_slug },
    permisos: [...permisosDe(rol.codigo)],
    ...(rol.codigo === 'COORDINADOR' ? { gruposAsignados } : {}),
    fechaUltimoAcceso: formatearFechaHora(fila.fecha_ultimo_acceso),
    sesionExpiraEn: formatearFechaHora(sesionExpiraEn),
  };
}

export async function obtenerUsuarioSesion(fila, sesionExpiraEn) {
  const rolCodigo = ROLES.codigoDe(fila.rol_nombre);
  const gruposAsignados =
    rolCodigo === 'COORDINADOR' ? await usuarios.gruposAsignadosDe(fila.id) : [];
  return aUsuarioSesion(fila, sesionExpiraEn, gruposAsignados);
}

// Valida el token de una petición y vuelve a leer al usuario de la base: así desactivarlo o
// cambiarle el rol o la sede tiene efecto inmediato, sin esperar a que venza el token.
// Devuelve { fila, rol, sedeId, sesionExpiraEn } o lanza 401 NO_AUTENTICADO. (La caché corta
// en Redis que menciona el contrato llega en la Ola 5; por ahora se lee siempre de PostgreSQL.)
export async function autenticarToken(token) {
  const contenido = token ? verificarToken(token) : null;
  const id = contenido ? Number(contenido.sub) : NaN;
  const fila = Number.isInteger(id) ? await usuarios.buscarPorId(id) : undefined;

  if (!fila?.activo) throw ErrorApp.noAutenticado(MENSAJE_SESION_EXPIRADA);

  if (fila.sesiones_validas_desde) {
    const limiteMs = new Date(fila.sesiones_validas_desde).getTime();
    if (!Number.isFinite(contenido.iat) || contenido.iat * 1000 < limiteMs) {
      throw ErrorApp.noAutenticado(MENSAJE_SESION_EXPIRADA);
    }
  }

  return {
    fila,
    rol: ROLES.codigoDe(fila.rol_nombre),
    sedeId: fila.sede_id,
    sesionExpiraEn: new Date(contenido.exp * 1000),
  };
}

// Cambia la contraseña del usuario de la sesión. La sesión actual sigue abierta.
// Lanza 400 VALIDACION con detalle en contrasenaActual si la actual es incorrecta.
// contexto: quién y desde dónde (bitacora.service.contextoDe(req)), para la bitácora.
export async function cambiarContrasena(
  { usuarioId, contrasenaActual, contrasenaNueva },
  contexto = CONTEXTO_DEL_SISTEMA,
) {
  const hashActual = await usuarios.obtenerHashContrasena(usuarioId);

  if (!hashActual || !(await verificarContrasena(contrasenaActual, hashActual))) {
    throw ErrorApp.validacion(undefined, [
      { campo: 'contrasenaActual', mensaje: 'La contraseña actual es incorrecta.' },
    ]);
  }

  const hashNuevo = await hashearContrasena(contrasenaNueva);

  // El cambio queda en la bitácora en la misma transacción; el hash se guarda como "[oculto]".
  // Se cierran las demás sesiones y se devuelve un token nuevo para renovar la cookie actual.
  const sesionesValidasDesde = await transaccion(async (db) => {
    await usuarios.actualizarContrasena(usuarioId, hashNuevo, db);
    const desde = await usuarios.cerrarSesiones(usuarioId, db);
    await tokensCuentaModel.anularTodosActivos(usuarioId, db);
    await registrarCambio(db, contexto, {
      entidad: 'usuario',
      entidadId: usuarioId,
      accion: 'UPDATE',
      anterior: { hash_contrasena: hashActual },
      nuevo: { hash_contrasena: hashNuevo },
    });
    return desde;
  });

  const fila = await usuarios.buscarPorId(usuarioId);
  return firmarToken({
    id: fila.id,
    rol: ROLES.codigoDe(fila.rol_nombre),
    sede: fila.sede_id,
    iat: Math.ceil(new Date(sesionesValidasDesde).getTime() / 1000),
  });
}

// Abre una sesión. Devuelve { token, duracionSegundos, usuario } o lanza 401 NO_AUTENTICADO.
export async function iniciarSesion({ correo, contrasena }) {
  const usuario = await usuarios.buscarPorCorreo(correo);

  // Con un correo inexistente se verifica igual contra un hash ficticio: así la respuesta tarda lo
  // mismo y no revela qué correos existen. Un usuario inactivo también pasa por la verificación.
  const contrasenaCorrecta = usuario
    ? await verificarContrasena(contrasena, usuario.hash_contrasena)
    : await verificarContrasenaFicticia(contrasena);

  if (!usuario || !contrasenaCorrecta || !usuario.activo) {
    throw ErrorApp.noAutenticado(MENSAJE_CREDENCIALES);
  }

  const fechaUltimoAcceso = await usuarios.registrarAcceso(usuario.id);
  const rolCodigo = ROLES.codigoDe(usuario.rol_nombre);
  const gruposAsignados =
    rolCodigo === 'COORDINADOR' ? await usuarios.gruposAsignadosDe(usuario.id) : [];
  const ahoraSeg = Math.floor(Date.now() / 1000);
  const iat = usuario.sesiones_validas_desde
    ? Math.max(ahoraSeg, Math.ceil(new Date(usuario.sesiones_validas_desde).getTime() / 1000))
    : undefined;

  const { token, duracionSegundos, expiraEn } = firmarToken({
    id: usuario.id,
    rol: rolCodigo,
    sede: usuario.sede_id,
    iat,
  });

  return {
    token,
    duracionSegundos,
    usuario: aUsuarioSesion(
      { ...usuario, fecha_ultimo_acceso: fechaUltimoAcceso },
      expiraEn,
      gruposAsignados,
    ),
  };
}

const DURACION_ENLACE_RECUPERACION_SEG = 30 * 60;

// Genera un enlace de recuperación de 30 minutos y lo envía por correo si la cuenta existe y está activa.
// Se ejecuta después de responder 202 para no revelar por tiempo si el correo existe.
export async function enviarEnlaceRecuperacion(correo) {
  const usuario = await usuarios.buscarPorCorreo(correo);
  if (!usuario || !usuario.activo) return;

  const valor = await crearEnlace(
    usuario.id,
    PROPOSITOS_TOKEN.RECUPERAR_CONTRASENA,
    DURACION_ENLACE_RECUPERACION_SEG,
  );
  const { urlFrontend } = obtenerEntorno();
  const enlace = `${urlFrontend}/admin/restablecer-contrasena#token=${valor}`;
  const plantilla = recuperarContrasena({
    nombreCompleto: usuario.nombre_completo,
    enlace,
  });

  await enviarCorreo({ para: usuario.correo, ...plantilla });
}

// Restablece la contraseña usando un enlace de un solo uso, cierra todas las sesiones abiertas,
// anula cualquier otro enlace de recuperación y envía el correo de confirmación.
export async function restablecerContrasenaPorEnlace(
  { token, contrasenaNueva },
  contexto = CONTEXTO_DEL_SISTEMA,
) {
  const hashNuevo = await hashearContrasena(contrasenaNueva);

  const usuarioId = await transaccion(async (db) => {
    const id = await consumirEnlace(token, PROPOSITOS_TOKEN.RECUPERAR_CONTRASENA, db);
    const usuario = id ? await usuarios.buscarPorId(id, db) : null;
    if (!id || !usuario?.activo) {
      throw ErrorApp.validacion(undefined, [
        { campo: 'token', mensaje: 'El enlace no es válido o ya venció. Pide uno nuevo.' },
      ]);
    }

    const hashActual = await usuarios.obtenerHashContrasena(id, db);
    await usuarios.actualizarContrasena(id, hashNuevo, db);
    await usuarios.cerrarSesiones(id, db);
    await tokensCuentaModel.anularTodosActivos(id, db);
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

  const usuario = await usuarios.buscarPorId(usuarioId);
  if (usuario && obtenerEntorno().correo.transporte !== 'desactivado') {
    const plantilla = contrasenaCambiada({ nombreCompleto: usuario.nombre_completo });
    enviarCorreo({ para: usuario.correo, ...plantilla }).catch((err) => {
      obtenerLogger().warn(
        { motivo: err.code ?? err.message },
        'No se pudo enviar la confirmación de cambio de contraseña',
      );
    });
  }

  return usuarioId;
}
