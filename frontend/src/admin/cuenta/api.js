// Llamadas a la API para "Mi cuenta" (/api/auth/yo, /api/auth/cambiar-contrasena y /api/auth/activar-cuenta*).
import { clienteHttp } from '../../services/clienteHttp.js';

export async function actualizarMiCuenta(cuerpo) {
  const { datos } = await clienteHttp.patch('/auth/yo', cuerpo);
  return datos;
}

export function cambiarContrasena({ contrasenaActual, contrasenaNueva }) {
  return clienteHttp.post('/auth/cambiar-contrasena', {
    contrasenaActual,
    contrasenaNueva,
  });
}

export async function validarInvitacionApi({ token }) {
  const { datos } = await clienteHttp.post('/auth/activar-cuenta/validar', { token });
  return datos;
}

export async function activarCuentaApi({ token, contrasenaNueva }) {
  const { datos } = await clienteHttp.post('/auth/activar-cuenta', {
    token,
    contrasenaNueva,
  });
  return datos;
}
