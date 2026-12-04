// Enlaces y códigos de un solo uso para recuperación, invitaciones y verificación en dos pasos.
// Nunca se guarda el valor plano en la base: solo su huella (SHA-256 para enlaces, HMAC-SHA256 para códigos).
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { obtenerEntorno } from '../config/entorno.js';
import { transaccion } from '../db/index.js';
import * as modelo from '../models/tokensCuenta.model.js';

export const PROPOSITOS_TOKEN = Object.freeze({
  RECUPERAR_CONTRASENA: 'RECUPERAR_CONTRASENA',
  INVITACION: 'INVITACION',
  CODIGO_INICIO_SESION: 'CODIGO_INICIO_SESION',
  ACTIVAR_DOS_PASOS: 'ACTIVAR_DOS_PASOS',
});

export const MAXIMO_INTENTOS_CODIGO = 5;

function huellaSha256(valor) {
  return createHash('sha256').update(valor).digest('hex');
}

function huellaHmac(codigo) {
  return createHmac('sha256', obtenerEntorno().jwt.secreto).update(codigo).digest('hex');
}

function igualesEnTiempoConstante(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

async function guardarTokenUnico({ usuarioId, proposito, huella, duracionSegundos }, dbExterno) {
  const ejecutar = async (db) => {
    await modelo.anularActivos(usuarioId, proposito, db);
    await modelo.borrarVencidosAntiguos(db);
    await modelo.insertar({ usuarioId, proposito, huella, duracionSegundos }, db);
  };

  if (dbExterno) return ejecutar(dbExterno);
  return transaccion(ejecutar);
}

// Genera un enlace aleatorio (32 bytes base64url), guarda solo su huella y anula los anteriores.
export async function crearEnlace(usuarioId, proposito, duracionSegundos, db) {
  const valor = randomBytes(32).toString('base64url');
  const huella = huellaSha256(valor);
  await guardarTokenUnico({ usuarioId, proposito, huella, duracionSegundos }, db);
  return valor;
}

// Comprueba si un enlace existe, está vigente y no fue usado, sin consumirlo.
export async function validarEnlace(valor, proposito) {
  if (typeof valor !== 'string' || !valor) return false;
  const huella = huellaSha256(valor);
  const fila = await modelo.buscarActivoPorHuella(huella, proposito);
  return Boolean(fila && igualesEnTiempoConstante(huella, fila.huella));
}

// Consume el enlace en una sola operación atómica y devuelve usuarioId o null.
export async function consumirEnlace(valor, proposito, db) {
  if (typeof valor !== 'string' || !valor) return null;
  const huella = huellaSha256(valor);
  const fila = await modelo.consumirPorHuella(huella, proposito, db);
  if (!fila || !igualesEnTiempoConstante(huella, fila.huella)) return null;
  return fila.usuario_id;
}

// Genera un código de 6 dígitos, guarda su HMAC-SHA256 y anula los anteriores del mismo propósito.
export async function crearCodigo(usuarioId, proposito, duracionSegundos, db) {
  const codigo = String(randomInt(0, 1_000_000)).padStart(6, '0');
  const huella = huellaHmac(codigo);
  await guardarTokenUnico({ usuarioId, proposito, huella, duracionSegundos }, db);
  return codigo;
}

// Verifica un código de 6 dígitos en tiempo constante. Máximo 5 intentos antes de anularlo.
export async function verificarCodigo(usuarioId, proposito, codigo, dbExterno) {
  if (typeof codigo !== 'string' || !/^\d{6}$/.test(codigo)) return false;

  const ejecutar = async (db) => {
    const fila = await modelo.buscarCodigoActivoParaActualizar(usuarioId, proposito, db);
    if (!fila) return false;

    const huellaEsperada = huellaHmac(codigo);
    if (igualesEnTiempoConstante(huellaEsperada, fila.huella)) {
      await modelo.marcarUsadoPorId(fila.id, db);
      return true;
    }

    await modelo.registrarIntentoFallidoCodigo(fila.id, MAXIMO_INTENTOS_CODIGO, db);
    return false;
  };

  if (dbExterno) return ejecutar(dbExterno);
  return transaccion(ejecutar);
}

export function tieneCodigoActivo(usuarioId, proposito) {
  return modelo.existeCodigoActivo(usuarioId, proposito);
}
