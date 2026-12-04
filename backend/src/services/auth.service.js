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
import {
  DURACION_VERIFICACION_SEG,
  firmarToken,
  firmarTokenVerificacion,
  verificarToken,
  verificarTokenVerificacion,
} from '../utils/sesion.js';
import { CONTEXTO_DEL_SISTEMA, registrarCambio } from './bitacora.service.js';
import { enviarCorreo } from './correo.service.js';
import {
  conLimiteDeIntentos,
  exigirYRegistrarCodigoPorCuenta,
  exigirYRegistrarReenvioActivacion,
  exigirYRegistrarReenvioLogin,
} from './limiteIntentos.service.js';
import {
  avisoDosPasos,
  codigoActivarDosPasos,
  codigoInicioSesion,
  contrasenaCambiada,
  recuperarContrasena,
} from './plantillasCorreo.js';
import {
  PROPOSITOS_TOKEN,
  consumirEnlace,
  crearCodigo,
  crearEnlace,
  tieneCodigoActivo,
  verificarCodigo,
} from './tokensCuenta.service.js';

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
    dosPasos: {
      activa: Boolean(fila.dos_pasos),
      exigida: Boolean(fila.dos_pasos_exigido),
    },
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

export function enmascararCorreo(correo) {
  const [local = '', dominio = ''] = String(correo).split('@');
  const visible = local.length <= 2 ? local.slice(0, 1) : local.slice(0, 2);
  return `${visible}•••@${dominio}`;
}

async function crearRespuestaSesion(usuario, fechaUltimoAcceso) {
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

// Abre una sesión (o inicia la verificación en dos pasos si la cuenta la tiene activa o exigida).
export async function iniciarSesion({ correo, contrasena }, log) {
  const usuario = await usuarios.buscarPorCorreo(correo);

  // Con un correo inexistente se verifica igual contra un hash ficticio: así la respuesta tarda lo
  // mismo y no revela qué correos existen. Un usuario inactivo también pasa por la verificación.
  const contrasenaCorrecta = usuario
    ? await verificarContrasena(contrasena, usuario.hash_contrasena)
    : await verificarContrasenaFicticia(contrasena);

  if (!usuario || !contrasenaCorrecta || !usuario.activo) {
    throw ErrorApp.noAutenticado(MENSAJE_CREDENCIALES);
  }

  const requiereDosPasos = Boolean(usuario.dos_pasos || usuario.dos_pasos_exigido);
  if (!requiereDosPasos) {
    const fechaUltimoAcceso = await usuarios.registrarAcceso(usuario.id);
    return crearRespuestaSesion(usuario, fechaUltimoAcceso);
  }

  if (obtenerEntorno().correo.transporte === 'desactivado') {
    throw ErrorApp.servicioNoDisponible(
      'No se puede enviar el código: el envío de correos no está configurado. Pide al administrador que desactive la verificación de tu cuenta.',
    );
  }

  await exigirYRegistrarCodigoPorCuenta(usuario.id, log);

  const codigo = await crearCodigo(
    usuario.id,
    PROPOSITOS_TOKEN.CODIGO_INICIO_SESION,
    DURACION_VERIFICACION_SEG,
  );
  try {
    await enviarCorreo({
      para: usuario.correo,
      ...codigoInicioSesion({ nombreCompleto: usuario.nombre_completo, codigo }),
    });
  } catch (error) {
    await tokensCuentaModel.anularActivos(usuario.id, PROPOSITOS_TOKEN.CODIGO_INICIO_SESION);
    throw error;
  }

  const { token: tokenVerificacion, expiraEn } = firmarTokenVerificacion({ id: usuario.id });
  return {
    requiereCodigo: true,
    tokenVerificacion,
    aviso: {
      requiereCodigo: true,
      correoParcial: enmascararCorreo(usuario.correo),
      expiraEn: formatearFechaHora(expiraEn),
    },
  };
}

const MENSAJE_CODIGO_VENCIDO = 'El código venció. Vuelve a iniciar sesión.';

async function exigirUsuarioDeVerificacion(tokenVerificacion) {
  const contenido = tokenVerificacion ? verificarTokenVerificacion(tokenVerificacion) : null;
  const id = contenido ? Number(contenido.sub) : NaN;
  const fila = Number.isInteger(id) ? await usuarios.buscarPorId(id) : undefined;

  if (!fila?.activo) {
    throw ErrorApp.noAutenticado(MENSAJE_CODIGO_VENCIDO);
  }

  if (fila.sesiones_validas_desde) {
    const limiteMs = new Date(fila.sesiones_validas_desde).getTime();
    if (!Number.isFinite(contenido.iat) || contenido.iat * 1000 < limiteMs) {
      throw ErrorApp.noAutenticado(MENSAJE_CODIGO_VENCIDO);
    }
  }

  return { fila, contenido };
}

const esFalloCodigo = (error) =>
  error.codigo === 'NO_AUTENTICADO' ||
  (error.codigo === 'VALIDACION' && error.detalles?.some((d) => d.campo === 'codigo'));

export async function verificarCodigoLogin({ tokenVerificacion, codigo, ip, log }) {
  const { fila } = await exigirUsuarioDeVerificacion(tokenVerificacion);

  await conLimiteDeIntentos(
    { ip, correo: fila.correo, log },
    async () => {
      // Sin transacción externa: si el código falla, el incremento de intentos debe persistir.
      const valido = await verificarCodigo(fila.id, PROPOSITOS_TOKEN.CODIGO_INICIO_SESION, codigo);
      if (valido) return;

      const sigueActivo = await tieneCodigoActivo(fila.id, PROPOSITOS_TOKEN.CODIGO_INICIO_SESION);
      if (sigueActivo) {
        throw ErrorApp.validacion(undefined, [
          { campo: 'codigo', mensaje: 'El código no es correcto.' },
        ]);
      }
      throw ErrorApp.noAutenticado(MENSAJE_CODIGO_VENCIDO);
    },
    esFalloCodigo,
  );

  const fechaUltimoAcceso = await usuarios.registrarAcceso(fila.id);
  return crearRespuestaSesion(fila, fechaUltimoAcceso);
}

export async function reenviarCodigoLogin({ tokenVerificacion, log }) {
  const { fila, contenido } = await exigirUsuarioDeVerificacion(tokenVerificacion);

  if (obtenerEntorno().correo.transporte === 'desactivado') {
    throw ErrorApp.servicioNoDisponible(
      'No se puede enviar el código: el envío de correos no está configurado. Pide al administrador que desactive la verificación de tu cuenta.',
    );
  }

  await exigirYRegistrarReenvioLogin(contenido.jti, DURACION_VERIFICACION_SEG, log);
  await exigirYRegistrarCodigoPorCuenta(fila.id, log);

  const codigo = await crearCodigo(
    fila.id,
    PROPOSITOS_TOKEN.CODIGO_INICIO_SESION,
    DURACION_VERIFICACION_SEG,
  );
  try {
    await enviarCorreo({
      para: fila.correo,
      ...codigoInicioSesion({ nombreCompleto: fila.nombre_completo, codigo }),
    });
  } catch (error) {
    await tokensCuentaModel.anularActivos(fila.id, PROPOSITOS_TOKEN.CODIGO_INICIO_SESION);
    throw error;
  }
}

export async function solicitarActivarDosPasos(usuario, log) {
  if (usuario.dos_pasos) {
    throw ErrorApp.conflicto('La verificación en dos pasos ya está activa en tu cuenta.');
  }

  if (obtenerEntorno().correo.transporte === 'desactivado') {
    throw ErrorApp.servicioNoDisponible('El envío de correos no está configurado.');
  }

  await exigirYRegistrarReenvioActivacion(usuario.id, log);

  const codigo = await crearCodigo(
    usuario.id,
    PROPOSITOS_TOKEN.ACTIVAR_DOS_PASOS,
    DURACION_VERIFICACION_SEG,
  );
  try {
    await enviarCorreo({
      para: usuario.correo,
      ...codigoActivarDosPasos({ nombreCompleto: usuario.nombre_completo, codigo }),
    });
  } catch (error) {
    await tokensCuentaModel.anularActivos(usuario.id, PROPOSITOS_TOKEN.ACTIVAR_DOS_PASOS);
    throw error;
  }

  const expiraEn = new Date(Date.now() + DURACION_VERIFICACION_SEG * 1000);
  return {
    correoParcial: enmascararCorreo(usuario.correo),
    expiraEn: formatearFechaHora(expiraEn),
  };
}

export async function confirmarActivarDosPasos(
  { usuarioId, codigo },
  contexto = CONTEXTO_DEL_SISTEMA,
) {
  const usuario = await usuarios.buscarPorId(usuarioId);
  if (!usuario?.activo) {
    throw ErrorApp.noAutenticado(MENSAJE_SESION_EXPIRADA);
  }
  if (usuario.dos_pasos) {
    throw ErrorApp.conflicto('La verificación en dos pasos ya está activa en tu cuenta.');
  }

  const valido = await verificarCodigo(usuarioId, PROPOSITOS_TOKEN.ACTIVAR_DOS_PASOS, codigo);
  if (!valido) {
    const sigueActivo = await tieneCodigoActivo(usuarioId, PROPOSITOS_TOKEN.ACTIVAR_DOS_PASOS);
    throw ErrorApp.validacion(undefined, [
      {
        campo: 'codigo',
        mensaje: sigueActivo
          ? 'El código no es correcto.'
          : 'El código no es válido o ya venció. Pide uno nuevo.',
      },
    ]);
  }

  await transaccion(async (db) => {
    await usuarios.actualizarDosPasos(usuarioId, true, db);
    await registrarCambio(db, contexto, {
      entidad: 'usuario',
      entidadId: usuarioId,
      accion: 'UPDATE',
      anterior: { dos_pasos: false },
      nuevo: { dos_pasos: true },
    });
  });

  if (obtenerEntorno().correo.transporte !== 'desactivado') {
    enviarCorreo({
      para: usuario.correo,
      ...avisoDosPasos({ nombreCompleto: usuario.nombre_completo, activa: true }),
    }).catch((err) => {
      obtenerLogger().warn(
        { motivo: err.code ?? err.message },
        'No se pudo enviar el aviso de activación en dos pasos',
      );
    });
  }
}

export async function desactivarDosPasos(
  { usuarioId, contrasena },
  contexto = CONTEXTO_DEL_SISTEMA,
) {
  const usuario = await usuarios.buscarPorId(usuarioId);
  if (!usuario?.activo) {
    throw ErrorApp.noAutenticado(MENSAJE_SESION_EXPIRADA);
  }
  if (usuario.dos_pasos_exigido) {
    throw ErrorApp.conflicto('El administrador exige la verificación en dos pasos en tu cuenta.');
  }
  if (!usuario.dos_pasos) {
    throw ErrorApp.conflicto('La verificación en dos pasos no está activa.');
  }

  const hashActual = await usuarios.obtenerHashContrasena(usuarioId);
  if (!hashActual || !(await verificarContrasena(contrasena, hashActual))) {
    throw ErrorApp.validacion(undefined, [
      { campo: 'contrasena', mensaje: 'La contraseña actual es incorrecta.' },
    ]);
  }

  await transaccion(async (db) => {
    await usuarios.actualizarDosPasos(usuarioId, false, db);
    await registrarCambio(db, contexto, {
      entidad: 'usuario',
      entidadId: usuarioId,
      accion: 'UPDATE',
      anterior: { dos_pasos: true },
      nuevo: { dos_pasos: false },
    });
  });

  if (obtenerEntorno().correo.transporte !== 'desactivado') {
    enviarCorreo({
      para: usuario.correo,
      ...avisoDosPasos({ nombreCompleto: usuario.nombre_completo, activa: false }),
    }).catch((err) => {
      obtenerLogger().warn(
        { motivo: err.code ?? err.message },
        'No se pudo enviar el aviso de desactivación en dos pasos',
      );
    });
  }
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
