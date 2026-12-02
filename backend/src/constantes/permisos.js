// Matriz de permisos por rol (docs/api/autenticacion.md, sección 7).
// Es la ÚNICA definición de quién puede qué: la lista "permisos" de /auth/login y /auth/yo sale de
// aquí, y los middlewares de la API usan esta misma tabla para autorizar. Si el contrato cambia,
// se cambia solo este archivo.
import { ROLES } from './catalogos.js';

const { ADMINISTRADOR, PARROCO, SECRETARIA, MARKETING, COORDINADOR } = Object.fromEntries(
  ROLES.codigos.map((codigo) => [codigo, codigo]),
);

// [permiso, roles que lo tienen], en el orden de la matriz del contrato.
const MATRIZ = [
  ['multimedia.subir', [ADMINISTRADOR, PARROCO, SECRETARIA, MARKETING, COORDINADOR]],
  ['multimedia.eliminar', [ADMINISTRADOR, PARROCO, SECRETARIA, MARKETING, COORDINADOR]],
  ['avisos.gestionar', [ADMINISTRADOR, PARROCO, SECRETARIA]],
  ['noticias.redactar', [ADMINISTRADOR, PARROCO, MARKETING, COORDINADOR]],
  ['noticias.publicar', [ADMINISTRADOR, PARROCO]],
  ['eventos.gestionar', [ADMINISTRADOR, PARROCO, SECRETARIA]],
  ['eventos.detalle', [ADMINISTRADOR, PARROCO, SECRETARIA, MARKETING]],
  ['horarios.gestionar', [ADMINISTRADOR, PARROCO, SECRETARIA]],
  ['servicios.gestionar', [ADMINISTRADOR, PARROCO, SECRETARIA]],
  ['servicios.detalle', [ADMINISTRADOR, PARROCO, SECRETARIA, MARKETING]],
  ['grupos.gestionar', [ADMINISTRADOR, PARROCO, SECRETARIA]],
  ['grupos.detalle', [ADMINISTRADOR, PARROCO, SECRETARIA, MARKETING, COORDINADOR]],
  ['videos.gestionar', [ADMINISTRADOR, PARROCO, SECRETARIA, MARKETING]],
  ['sede.editar', [ADMINISTRADOR, PARROCO, SECRETARIA]],
  ['sedes.gestionar', [ADMINISTRADOR]],
  ['proclamas.gestionar', [ADMINISTRADOR, PARROCO, SECRETARIA]],
  ['proclamas.detalle', [ADMINISTRADOR, PARROCO, SECRETARIA, MARKETING]],
  ['proclamas.observaciones', [PARROCO]],
  ['boletines.gestionar', [ADMINISTRADOR, PARROCO, SECRETARIA, MARKETING]],
  ['paginas.gestionar', [ADMINISTRADOR, PARROCO, SECRETARIA]],
  ['usuarios.gestionar', [ADMINISTRADOR]],
  ['bitacora.ver', [ADMINISTRADOR, PARROCO]],
  ['documentacion.ver', [ADMINISTRADOR]],
  ['publicaciones.exportar', [ADMINISTRADOR, PARROCO, SECRETARIA, MARKETING]],
  ['eventos.exportar', [ADMINISTRADOR, PARROCO, SECRETARIA, MARKETING]],
  ['boletines.exportar', [ADMINISTRADOR, PARROCO, SECRETARIA, MARKETING]],
  ['multimedia.exportar', [ADMINISTRADOR, PARROCO, SECRETARIA, MARKETING]],
  ['videos.exportar', [ADMINISTRADOR, PARROCO, SECRETARIA, MARKETING]],
  ['proclamas.exportar', [ADMINISTRADOR, PARROCO, SECRETARIA]],
  ['horarios.exportar', [ADMINISTRADOR, PARROCO, SECRETARIA]],
  ['servicios.exportar', [ADMINISTRADOR, PARROCO, SECRETARIA]],
  ['grupos.exportar', [ADMINISTRADOR, PARROCO, SECRETARIA]],
  ['paginas.exportar', [ADMINISTRADOR, PARROCO, SECRETARIA]],
  ['observaciones.exportar', [PARROCO]],
  ['usuarios.exportar', [ADMINISTRADOR, PARROCO]],
  ['sedes.exportar', [ADMINISTRADOR, PARROCO]],
  ['bitacora.exportar', [ADMINISTRADOR, PARROCO]],
];

// Nombres de los permisos, para usarlos sin escribir el texto a mano (PERMISOS.MULTIMEDIA_SUBIR).
export const PERMISOS = Object.freeze(
  Object.fromEntries(MATRIZ.map(([permiso]) => [permiso.toUpperCase().replace('.', '_'), permiso])),
);

const PERMISOS_POR_ROL = Object.freeze(
  Object.fromEntries(
    ROLES.codigos.map((rol) => [
      rol,
      Object.freeze(MATRIZ.filter(([, roles]) => roles.includes(rol)).map(([permiso]) => permiso)),
    ]),
  ),
);

// Lista de permisos de un rol (código de la API, ej. "SECRETARIA"), en el orden de la matriz.
// Un rol desconocido no tiene ninguno.
export function permisosDe(rolCodigo) {
  return PERMISOS_POR_ROL[rolCodigo] ?? [];
}

export function tienePermiso(rolCodigo, permiso) {
  return permisosDe(rolCodigo).includes(permiso);
}
