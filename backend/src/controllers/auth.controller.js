// Controladores HTTP de /api/auth: leen la petición, ponen o borran la cookie y responden.
import { obtenerEntorno } from '../config/entorno.js';
import { ErrorApp } from '../errores/ErrorApp.js';
import * as servicio from '../services/auth.service.js';
import { contextoDe } from '../services/bitacora.service.js';
import {
  conLimiteDeIntentos,
  exigirYRegistrarIntentoRestablecimiento,
  exigirYRegistrarPedidoRecuperacion,
} from '../services/limiteIntentos.service.js';
import { PROPOSITOS_TOKEN, validarEnlace } from '../services/tokensCuenta.service.js';
import {
  NOMBRE_COOKIE_VERIFICACION,
  borrarCookieSesion,
  borrarCookieVerificacion,
  establecerCookieSesion,
  establecerCookieVerificacion,
} from '../utils/sesion.js';

// Las respuestas traen datos de la sesión: no deben quedar en ninguna caché.
const SIN_CACHE = 'no-store';

// Intento fallido de inicio de sesión: credenciales incorrectas (correo, contraseña o usuario inactivo).
const esLoginFallido = (error) => error.codigo === 'NO_AUTENTICADO';

// Intento fallido de cambio de contraseña: la contraseña actual no es la correcta.
const esCambioFallido = (error) =>
  error.codigo === 'VALIDACION' &&
  error.detalles?.some((detalle) => detalle.campo === 'contrasenaActual');

export async function login(req, res) {
  const { correo, contrasena } = req.validado.body;

  const resultado = await conLimiteDeIntentos(
    { ip: req.ip, correo, log: req.log },
    () => servicio.iniciarSesion({ correo, contrasena }, req.log),
    esLoginFallido,
  );

  if (resultado.requiereCodigo) {
    establecerCookieVerificacion(res, resultado.tokenVerificacion);
    req.log.info('Inicio de sesión pendiente de código en dos pasos');
    res.set('Cache-Control', SIN_CACHE).status(202).json({ datos: resultado.aviso });
    return;
  }

  const { token, duracionSegundos, usuario } = resultado;
  establecerCookieSesion(res, token, duracionSegundos);
  req.log.info({ usuarioId: usuario.id }, 'Inicio de sesión');

  res.set('Cache-Control', SIN_CACHE).json({ datos: usuario });
}

export async function verificarCodigoLogin(req, res) {
  const tokenVerificacion = req.cookies?.[NOMBRE_COOKIE_VERIFICACION];
  try {
    const { token, duracionSegundos, usuario } = await servicio.verificarCodigoLogin({
      tokenVerificacion,
      codigo: req.validado.body.codigo,
      ip: req.ip,
      log: req.log,
    });

    borrarCookieVerificacion(res);
    establecerCookieSesion(res, token, duracionSegundos);
    req.log.info({ usuarioId: usuario.id }, 'Inicio de sesión verificado en dos pasos');
    res.set('Cache-Control', SIN_CACHE).json({ datos: usuario });
  } catch (error) {
    if (error.codigo === 'NO_AUTENTICADO') {
      borrarCookieVerificacion(res);
    }
    throw error;
  }
}

export async function reenviarCodigoLogin(req, res) {
  const tokenVerificacion = req.cookies?.[NOMBRE_COOKIE_VERIFICACION];
  try {
    await servicio.reenviarCodigoLogin({ tokenVerificacion, log: req.log });
    req.log.info('Código de verificación reenviado');
    res.set('Cache-Control', SIN_CACHE).status(204).end();
  } catch (error) {
    if (error.codigo === 'NO_AUTENTICADO') {
      borrarCookieVerificacion(res);
    }
    throw error;
  }
}

// Idempotente: borra la cookie aunque no haya sesión.
export function logout(_req, res) {
  borrarCookieSesion(res);
  res.set('Cache-Control', SIN_CACHE).status(204).end();
}

export async function yo(req, res) {
  const { fila, sesionExpiraEn } = req.usuario;
  const datos = await servicio.obtenerUsuarioSesion(fila, sesionExpiraEn);

  res.set('Cache-Control', SIN_CACHE).json({ datos });
}

// Comparte el límite de intentos con el login: mismos contadores, por IP y correo del usuario.
export async function cambiarContrasena(req, res) {
  const { token, duracionSegundos } = await conLimiteDeIntentos(
    { ip: req.ip, correo: req.usuario.fila.correo, log: req.log },
    () =>
      servicio.cambiarContrasena(
        { usuarioId: req.usuario.id, ...req.validado.body },
        contextoDe(req),
      ),
    esCambioFallido,
  );

  establecerCookieSesion(res, token, duracionSegundos);
  req.log.info({ usuarioId: req.usuario.id }, 'Cambio de contraseña');
  res.set('Cache-Control', SIN_CACHE).status(204).end();
}

const MENSAJE_RECUPERACION =
  'Si el correo está registrado, te enviamos un enlace para elegir una contraseña nueva. Revisa también la carpeta de spam.';

export async function recuperarContrasena(req, res) {
  if (obtenerEntorno().correo.transporte === 'desactivado') {
    throw ErrorApp.servicioNoDisponible('El envío de correos no está configurado.');
  }

  const { correo } = req.validado.body;
  await exigirYRegistrarPedidoRecuperacion({ ip: req.ip, correo }, req.log);

  res
    .set('Cache-Control', SIN_CACHE)
    .status(202)
    .json({
      datos: { mensaje: MENSAJE_RECUPERACION },
    });

  // El envío se dispara después de responder para que el tiempo no revele si el correo existe.
  servicio.enviarEnlaceRecuperacion(correo).catch((error) => {
    req.log.error(
      { motivo: error.code ?? error.message },
      'Error al procesar la recuperación de contraseña',
    );
  });
}

export async function validarTokenRecuperacion(req, res) {
  const { token } = req.validado.body;
  const valido = await validarEnlace(token, PROPOSITOS_TOKEN.RECUPERAR_CONTRASENA);

  res.set('Cache-Control', SIN_CACHE).json({ datos: { valido } });
}

export async function restablecerContrasena(req, res) {
  await exigirYRegistrarIntentoRestablecimiento({ ip: req.ip }, req.log);

  const usuarioId = await servicio.restablecerContrasenaPorEnlace(
    req.validado.body,
    contextoDe(req),
  );

  req.log.info({ usuarioId }, 'Contraseña restablecida por enlace');
  res.set('Cache-Control', SIN_CACHE).status(204).end();
}

export async function activarDosPasos(req, res) {
  const datos = await servicio.solicitarActivarDosPasos(req.usuario.fila, req.log);
  req.log.info({ usuarioId: req.usuario.id }, 'Código de activación en dos pasos enviado');
  res.set('Cache-Control', SIN_CACHE).status(202).json({ datos });
}

export async function confirmarDosPasos(req, res) {
  await servicio.confirmarActivarDosPasos(
    { usuarioId: req.usuario.id, codigo: req.validado.body.codigo },
    contextoDe(req),
  );
  req.log.info({ usuarioId: req.usuario.id }, 'Verificación en dos pasos activada');
  res.set('Cache-Control', SIN_CACHE).status(204).end();
}

const esDesactivarFallido = (error) =>
  error.codigo === 'VALIDACION' &&
  error.detalles?.some((detalle) => detalle.campo === 'contrasena');

export async function desactivarDosPasos(req, res) {
  await conLimiteDeIntentos(
    { ip: req.ip, correo: req.usuario.fila.correo, log: req.log },
    () =>
      servicio.desactivarDosPasos(
        { usuarioId: req.usuario.id, contrasena: req.validado.body.contrasena },
        contextoDe(req),
      ),
    esDesactivarFallido,
  );
  req.log.info({ usuarioId: req.usuario.id }, 'Verificación en dos pasos desactivada');
  res.set('Cache-Control', SIN_CACHE).status(204).end();
}
