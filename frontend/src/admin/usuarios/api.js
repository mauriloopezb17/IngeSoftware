// Llamadas a la API de usuarios del panel (docs/api/admin.md §14).
import { clienteHttp } from '../../services/clienteHttp.js';

export const CLAVE_USUARIOS = ['admin', 'usuarios'];
export const CLAVE_CONFIG_USUARIOS = ['admin', 'usuarios', 'configuracion'];

export const ROLES_USUARIO = [
  { codigo: 'ADMINISTRADOR', nombre: 'Administrador' },
  { codigo: 'PARROCO', nombre: 'Párroco' },
  { codigo: 'SECRETARIA', nombre: 'Secretaría' },
  { codigo: 'MARKETING', nombre: 'Marketing' },
  { codigo: 'COORDINADOR', nombre: 'Coordinador de grupo' },
];

export const ESTADOS_ACCESO_USUARIO = [
  { codigo: 'ACTIVA', nombre: 'Activa' },
  { codigo: 'INVITACION_PENDIENTE', nombre: 'Invitación pendiente' },
  { codigo: 'INVITACION_VENCIDA', nombre: 'Invitación vencida' },
];

export async function listarUsuarios(parametros = {}) {
  return clienteHttp.get('/admin/usuarios', { parametros });
}

export async function obtenerConfiguracionUsuarios() {
  const { datos } = await clienteHttp.get('/admin/usuarios/configuracion');
  return datos;
}

export async function crearUsuario(cuerpo) {
  const { datos } = await clienteHttp.post('/admin/usuarios', cuerpo);
  return datos;
}

export async function actualizarUsuario(id, cuerpo) {
  const { datos } = await clienteHttp.patch(`/admin/usuarios/${id}`, cuerpo);
  return datos;
}

export function restablecerContrasena(id, contrasenaNueva) {
  return clienteHttp.post(`/admin/usuarios/${id}/restablecer-contrasena`, {
    contrasenaNueva,
  });
}

export function reenviarInvitacionUsuario(id) {
  return clienteHttp.post(`/admin/usuarios/${id}/reenviar-invitacion`);
}

export function enviarEnlaceContrasenaUsuario(id) {
  return clienteHttp.post(`/admin/usuarios/${id}/enviar-enlace-contrasena`);
}

export function formatearFechaUsuario(iso) {
  if (!iso) return 'Sin accesos';
  return new Date(iso).toLocaleString('es-BO', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

