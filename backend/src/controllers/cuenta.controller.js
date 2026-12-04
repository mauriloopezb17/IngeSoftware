// Controladores HTTP de "Mi cuenta" (/api/auth/yo) y activación de cuenta (/api/auth/activar-cuenta*).
import { contextoDe } from '../services/bitacora.service.js';
import * as servicio from '../services/cuenta.service.js';
import { exigirYRegistrarIntentoRestablecimiento } from '../services/limiteIntentos.service.js';
import { establecerCookieSesion } from '../utils/sesion.js';

const SIN_CACHE = 'no-store';

export async function editarYo(req, res) {
  const datos = await servicio.actualizarMiCuenta(req.usuario, req.validado.body, contextoDe(req));
  res.set('Cache-Control', SIN_CACHE).json({ datos });
}

export async function validarInvitacion(req, res) {
  const valido = await servicio.validarInvitacion(req.validado.body.token);
  res.set('Cache-Control', SIN_CACHE).json({ datos: { valido } });
}

export async function activarCuenta(req, res) {
  await exigirYRegistrarIntentoRestablecimiento({ ip: req.ip }, req.log);

  const { token, duracionSegundos, usuario } = await servicio.activarCuenta(
    req.validado.body,
    contextoDe(req),
  );

  establecerCookieSesion(res, token, duracionSegundos);
  req.log.info({ usuarioId: usuario.id }, 'Cuenta activada por invitación');
  res.set('Cache-Control', SIN_CACHE).json({ datos: usuario });
}
