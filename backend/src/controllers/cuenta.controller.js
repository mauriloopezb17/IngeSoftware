// Controlador HTTP de "Mi cuenta" (/api/auth/yo).
import { contextoDe } from '../services/bitacora.service.js';
import * as servicio from '../services/cuenta.service.js';

const SIN_CACHE = 'no-store';

export async function editarYo(req, res) {
  const datos = await servicio.actualizarMiCuenta(req.usuario, req.validado.body, contextoDe(req));
  res.set('Cache-Control', SIN_CACHE).json({ datos });
}
