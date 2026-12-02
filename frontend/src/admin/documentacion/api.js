// Llamadas a la API de documentación OpenAPI (solo Administrador).
import { clienteHttp } from '../../services/clienteHttp.js';

export const BASE_API = (import.meta.env.VITE_API_URL || '/api').replace(/\/+$/, '');

export const CLAVE_DOCUMENTACION = ['admin', 'documentacion'];

export function obtenerDocumentacion() {
  return clienteHttp.get('/admin/documentacion');
}

export function urlDescargaSwagger() {
  return `${BASE_API}/admin/documentacion/swagger.yaml`;
}
