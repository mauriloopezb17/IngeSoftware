// Llamadas a la API para "Mi cuenta" (/api/auth/yo y /api/auth/cambiar-contrasena).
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
