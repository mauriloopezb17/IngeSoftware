// Validación de la propia cuenta del usuario autenticado (PATCH /api/auth/yo).
import { z } from 'zod';
import '../config/zod.js';
import { nombreCompletoUsuario, telefonoUsuario } from './adminUsuarios.js';

export const cuerpoEditarCuenta = z.strictObject({
  nombreCompleto: nombreCompletoUsuario.optional(),
  telefono: telefonoUsuario.optional(),
});
