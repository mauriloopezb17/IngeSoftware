// Token de sesión (JWT) y su cookie (docs/api/autenticacion.md, sección 1).
// Nunca se registran en el log: el token equivale a la contraseña mientras dura la sesión.
import { randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { obtenerEntorno } from '../config/entorno.js';

export const NOMBRE_COOKIE_SESION = 'parroquia_sesion';
export const NOMBRE_COOKIE_VERIFICACION = 'parroquia_verificacion';
export const AUDIENCIA_VERIFICACION = 'verificacion-login';
export const DURACION_VERIFICACION_SEG = 10 * 60;

const ALGORITMO = 'HS256';
const SEGUNDOS_POR_UNIDAD = { s: 1, m: 60, h: 3_600, d: 86_400 };

// "8h" -> 28800. JWT_EXPIRA_EN ya fue validada por entorno.js (número y unidad s, m, h o d).
export function duracionEnSegundos(duracion) {
  return Number.parseInt(duracion, 10) * SEGUNDOS_POR_UNIDAD[duracion.slice(-1)];
}

// Firma el token de un usuario: { sub, rol, sede, iat, exp }. "rol" es el código de la API
// (SECRETARIA) y "sede" el id de la sede o null. Devuelve también cuándo vence y cuánto dura.
export function firmarToken({ id, rol, sede, iat }) {
  const { jwt: configuracion } = obtenerEntorno();
  const duracionSegundos = duracionEnSegundos(configuracion.expiraEn);
  const carga = iat !== undefined ? { rol, sede, iat } : { rol, sede };

  const token = jwt.sign(carga, configuracion.secreto, {
    algorithm: ALGORITMO,
    subject: String(id),
    expiresIn: duracionSegundos,
  });
  const { exp } = jwt.decode(token);

  return { token, duracionSegundos, expiraEn: new Date(exp * 1000) };
}

// Devuelve el contenido del token si la firma y el vencimiento son válidos; si no, null.
// Solo acepta HS256 y rechaza tokens con "aud" (como la cookie de verificación en dos pasos).
export function verificarToken(token) {
  try {
    const payload = jwt.verify(token, obtenerEntorno().jwt.secreto, { algorithms: [ALGORITMO] });
    if (payload && typeof payload === 'object' && 'aud' in payload) return null;
    return payload;
  } catch {
    return null;
  }
}

export function firmarTokenVerificacion({ id }) {
  const { jwt: configuracion } = obtenerEntorno();
  const token = jwt.sign({}, configuracion.secreto, {
    algorithm: ALGORITMO,
    subject: String(id),
    audience: AUDIENCIA_VERIFICACION,
    jwtid: randomUUID(),
    expiresIn: DURACION_VERIFICACION_SEG,
  });
  const { exp } = jwt.decode(token);

  return { token, expiraEn: new Date(exp * 1000) };
}

export function verificarTokenVerificacion(token) {
  try {
    return jwt.verify(token, obtenerEntorno().jwt.secreto, {
      algorithms: [ALGORITMO],
      audience: AUDIENCIA_VERIFICACION,
    });
  } catch {
    return null;
  }
}

// Atributos de la cookie: HttpOnly (el JavaScript del panel no la lee), SameSite=Lax,
// Path=/api y Secure solo en producción (en desarrollo se usa http://localhost).
function atributosCookie() {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: obtenerEntorno().esProduccion,
    path: '/api',
  };
}

export function establecerCookieSesion(res, token, duracionSegundos) {
  res.cookie(NOMBRE_COOKIE_SESION, token, {
    ...atributosCookie(),
    maxAge: duracionSegundos * 1000,
  });
}

// Max-Age=0: el navegador la borra. Los atributos deben ser los mismos con que se creó.
export function borrarCookieSesion(res) {
  res.cookie(NOMBRE_COOKIE_SESION, '', { ...atributosCookie(), maxAge: 0 });
}

function atributosCookieVerificacion() {
  return {
    httpOnly: true,
    sameSite: 'strict',
    secure: obtenerEntorno().esProduccion,
    path: '/api/auth',
  };
}

export function establecerCookieVerificacion(res, token) {
  res.cookie(NOMBRE_COOKIE_VERIFICACION, token, {
    ...atributosCookieVerificacion(),
    maxAge: DURACION_VERIFICACION_SEG * 1000,
  });
}

export function borrarCookieVerificacion(res) {
  res.cookie(NOMBRE_COOKIE_VERIFICACION, '', { ...atributosCookieVerificacion(), maxAge: 0 });
}
