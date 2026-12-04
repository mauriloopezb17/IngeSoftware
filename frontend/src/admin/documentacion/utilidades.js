// Utilidades puras para interpretar, agrupar, filtrar y resolver referencias de OpenAPI 3.1.
import { PERMISOS_POR_ROL } from '../permisos/matriz.js';

export const ROLES_PANEL = [
  { codigo: 'ADMINISTRADOR', nombre: 'Administrador' },
  { codigo: 'PARROCO', nombre: 'Párroco' },
  { codigo: 'SECRETARIA', nombre: 'Secretaría' },
  { codigo: 'MARKETING', nombre: 'Marketing' },
  { codigo: 'COORDINADOR', nombre: 'Coordinador de grupo' },
];

const METODOS_HTTP = ['get', 'post', 'put', 'patch', 'delete'];

/**
 * Obtiene el nombre legible de un $ref interno (ej. "#/components/schemas/Error" -> "Error").
 */
export function nombreRef(ref) {
  if (typeof ref !== 'string') return '';
  const partes = ref.split('/');
  return partes[partes.length - 1] || ref;
}

/**
 * Resuelve un puntero JSON interno (#/components/...) dentro del documento OpenAPI.
 */
export function buscarPorRef(documento, ref) {
  if (!documento || typeof ref !== 'string' || !ref.startsWith('#/')) return null;
  const segmentos = ref
    .slice(2)
    .split('/')
    .map((s) => s.replace(/~1/g, '/').replace(/~0/g, '~'));

  let actual = documento;
  for (const seg of segmentos) {
    if (actual == null || typeof actual !== 'object' || !(seg in actual)) {
      return null;
    }
    actual = actual[seg];
  }
  return actual;
}

/**
 * Resuelve un nodo que puede contener `$ref`, protegiendo contra referencias circulares.
 */
export function resolverRef(documento, nodo, visitados = new Set()) {
  if (!nodo || typeof nodo !== 'object') return nodo;
  if (!nodo.$ref) return nodo;

  const ref = nodo.$ref;
  if (visitados.has(ref)) {
    return {
      ...nodo,
      $refCiclico: ref,
      $nombreRef: nombreRef(ref),
    };
  }

  const destino = buscarPorRef(documento, ref);
  if (!destino || typeof destino !== 'object') {
    return {
      ...nodo,
      $refNoResuelto: ref,
      $nombreRef: nombreRef(ref),
    };
  }

  const siguientes = new Set(visitados);
  siguientes.add(ref);

  const hermanos = { ...nodo };
  delete hermanos.$ref;
  const resuelto = resolverRef(documento, destino, siguientes);
  return {
    ...resuelto,
    ...hermanos,
    $nombreRef: resuelto.$nombreRef ?? nombreRef(ref),
  };
}

/**
 * Determina si una operación es pública o requiere sesión, y qué roles del panel pueden usarla.
 */
export function rolesParaOperacion(operacion) {
  const security = operacion?.security;
  const esPublica = Array.isArray(security) && security.length === 0;
  if (esPublica) {
    return { publica: true, roles: [] };
  }

  const permisosRequeridos = Array.isArray(operacion?.['x-permisos']) ? operacion['x-permisos'] : [];
  if (permisosRequeridos.length === 0) {
    return {
      publica: false,
      roles: ROLES_PANEL.map((r) => r.nombre),
    };
  }

  const roles = ROLES_PANEL.filter(({ codigo }) => {
    const permisosRol = PERMISOS_POR_ROL[codigo] ?? [];
    return permisosRequeridos.some((p) => permisosRol.includes(p));
  }).map((r) => r.nombre);

  return { publica: false, roles };
}

/**
 * Divide una ruta en segmentos normales y parámetros `{nombre}` para resaltarlos.
 */
export function partirRutaParametros(ruta) {
  if (typeof ruta !== 'string') return [];
  const partes = ruta.split(/(\{[^}]+\})/g).filter(Boolean);
  return partes.map((texto) => ({
    texto,
    esParametro: texto.startsWith('{') && texto.endsWith('}'),
  }));
}

/**
 * Formatea el tipo de un esquema OpenAPI 3.1 (incluidos arreglos de tipos y formatos).
 */
export function formatearTipoEsquema(esquema) {
  if (!esquema || typeof esquema !== 'object') return 'cualquiera';
  if (esquema.$refCiclico) return esquema.$nombreRef || nombreRef(esquema.$refCiclico);
  if (esquema.const !== undefined) return `const (${JSON.stringify(esquema.const)})`;

  const tipoBase = Array.isArray(esquema.type) ? esquema.type.join(' | ') : esquema.type;
  if (tipoBase === 'array') {
    const tipoItem = esquema.items ? formatearTipoEsquema(esquema.items) : 'cualquiera';
    return `array<${tipoItem}>`;
  }
  if (tipoBase && esquema.format) {
    return `${tipoBase} (${esquema.format})`;
  }
  if (tipoBase) return tipoBase;
  if (esquema.oneOf) return 'oneOf';
  if (esquema.anyOf) return 'anyOf';
  if (esquema.allOf) return 'allOf';
  if (esquema.$nombreRef) return esquema.$nombreRef;
  return 'objeto';
}

function combinarParametros(documento, rutaParams = [], opParams = []) {
  const mapa = new Map();
  for (const p of [...rutaParams, ...opParams]) {
    const resuelto = resolverRef(documento, p);
    if (!resuelto?.name) continue;
    const clave = `${resuelto.in ?? 'query'}:${resuelto.name}`;
    mapa.set(clave, resuelto);
  }
  return Array.from(mapa.values());
}

/**
 * Agrupa las operaciones de `paths` según `x-tagGroups` y `tags`.
 */
export function agruparOperaciones(documento) {
  if (!documento || typeof documento !== 'object') {
    return { grupos: [], todasLasOperaciones: [] };
  }

  const descripcionPorTag = new Map();
  for (const tag of documento.tags ?? []) {
    if (tag?.name) {
      descripcionPorTag.set(tag.name, tag.description ?? '');
    }
  }

  const operacionesPorTag = new Map();
  const todasLasOperaciones = [];

  for (const [ruta, itemRuta] of Object.entries(documento.paths ?? {})) {
    if (!itemRuta || typeof itemRuta !== 'object') continue;
    const paramsRuta = Array.isArray(itemRuta.parameters) ? itemRuta.parameters : [];

    for (const metodoLower of METODOS_HTTP) {
      const op = itemRuta[metodoLower];
      if (!op || typeof op !== 'object') continue;

      const metodo = metodoLower.toUpperCase();
      const id = op.operationId || `${metodoLower}_${ruta.replace(/[^a-zA-Z0-9]+/g, '_')}`;
      const tags = Array.isArray(op.tags) && op.tags.length > 0 ? op.tags : ['Sin sección'];

      const operacion = {
        id,
        ancla: `op-${id}`,
        metodo,
        ruta,
        resumen: op.summary ?? '',
        descripcion: op.description ?? '',
        tags,
        security: op.security,
        permisos: Array.isArray(op['x-permisos']) ? op['x-permisos'] : [],
        acceso: rolesParaOperacion(op),
        parametros: combinarParametros(documento, paramsRuta, op.parameters),
        requestBody: op.requestBody ? resolverRef(documento, op.requestBody) : null,
        responses: op.responses ?? {},
        deprecated: Boolean(op.deprecated),
      };

      todasLasOperaciones.push(operacion);
      const tagPrincipal = tags[0];
      if (!operacionesPorTag.has(tagPrincipal)) {
        operacionesPorTag.set(tagPrincipal, []);
      }
      operacionesPorTag.get(tagPrincipal).push(operacion);
    }
  }

  const tagsAsignados = new Set();
  const grupos = [];

  for (const grupo of documento['x-tagGroups'] ?? []) {
    const secciones = [];
    for (const nombreTag of grupo.tags ?? []) {
      tagsAsignados.add(nombreTag);
      const operaciones = operacionesPorTag.get(nombreTag) ?? [];
      if (operaciones.length > 0) {
        secciones.push({
          nombre: nombreTag,
          descripcion: descripcionPorTag.get(nombreTag) ?? '',
          operaciones,
        });
      }
    }
    if (secciones.length > 0) {
      grupos.push({ nombre: grupo.name, secciones });
    }
  }

  const seccionesRestantes = [];
  for (const [nombreTag, operaciones] of operacionesPorTag.entries()) {
    if (!tagsAsignados.has(nombreTag) && operaciones.length > 0) {
      seccionesRestantes.push({
        nombre: nombreTag,
        descripcion: descripcionPorTag.get(nombreTag) ?? '',
        operaciones,
      });
    }
  }
  if (seccionesRestantes.length > 0) {
    grupos.push({ nombre: 'Otros', secciones: seccionesRestantes });
  }

  return { grupos, todasLasOperaciones };
}

/**
 * Filtra una lista de operaciones por texto (ruta, resumen, operationId) y método HTTP.
 */
export function filtrarOperaciones(operaciones, { busqueda = '', metodo = '' } = {}) {
  const termino = busqueda.trim().toLowerCase();
  const metodoFiltro = metodo.trim().toUpperCase();

  return (operaciones ?? []).filter((op) => {
    if (metodoFiltro && op.metodo !== metodoFiltro) return false;
    if (!termino) return true;
    return (
      op.ruta.toLowerCase().includes(termino) ||
      op.resumen.toLowerCase().includes(termino) ||
      op.id.toLowerCase().includes(termino)
    );
  });
}
