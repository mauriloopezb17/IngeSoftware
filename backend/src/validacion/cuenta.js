// Validación de la propia cuenta y activación por invitación (/api/auth/yo, /api/auth/activar-cuenta*).
import { z } from 'zod';
import '../config/zod.js';
import { contrasenaNueva } from '../utils/contrasenas.js';
import { nombreCompletoUsuario, telefonoUsuario } from './adminUsuarios.js';

export const cuerpoEditarCuenta = z.strictObject({
  nombreCompleto: nombreCompletoUsuario.optional(),
  telefono: telefonoUsuario.optional(),
});

const tokenInvitacion = z
  .string({ error: 'Es obligatorio.' })
  .trim()
  .min(1, 'Es obligatorio.')
  .max(200, 'Debe tener como máximo 200 caracteres.');

export const cuerpoValidarTokenInvitacion = z.strictObject({
  token: tokenInvitacion,
});

export const cuerpoActivarCuenta = z.strictObject({
  token: tokenInvitacion,
  contrasenaNueva,
});
