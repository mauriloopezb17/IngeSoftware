// Controlador HTTP de /api/admin/documentacion (solo Administrador).
// Lee docs/api/swagger.yaml una sola vez desde disco, lo convierte a JSON y calcula su ETag.
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { parse } from 'yaml';
import { ErrorApp } from '../errores/ErrorApp.js';

const RUTA_SWAGGER_POR_DEFECTO = new URL('../../../docs/api/swagger.yaml', import.meta.url);

let rutaSwagger = RUTA_SWAGGER_POR_DEFECTO;
let cacheDocumentacion = null;

export function configurarFuenteDocumentacion({ ruta } = {}) {
  rutaSwagger = ruta ?? RUTA_SWAGGER_POR_DEFECTO;
  cacheDocumentacion = null;
}

async function cargarDocumentacion(log) {
  if (cacheDocumentacion) return cacheDocumentacion;

  let yamlTexto;
  let documentoJson;
  try {
    yamlTexto = await readFile(rutaSwagger, 'utf8');
    documentoJson = parse(yamlTexto);
    if (!documentoJson || typeof documentoJson !== 'object' || Array.isArray(documentoJson)) {
      throw new Error('El archivo swagger.yaml no contiene un objeto OpenAPI válido.');
    }
  } catch (error) {
    log?.error({ err: error }, 'No se pudo cargar o interpretar docs/api/swagger.yaml');
    throw new ErrorApp(
      'SERVICIO_NO_DISPONIBLE',
      'La documentación de la API no está disponible en este momento.',
    );
  }

  const etag = `"${createHash('sha256').update(yamlTexto).digest('hex')}"`;
  cacheDocumentacion = { yamlTexto, documentoJson, etag };
  return cacheDocumentacion;
}

function coincideEtag(cabecera, etag) {
  if (!cabecera) return false;
  return cabecera
    .split(',')
    .map((parte) => parte.trim())
    .some((parte) => parte === '*' || parte === etag || parte === `W/${etag}`);
}

export async function obtenerDocumentacionJson(req, res) {
  const { documentoJson, etag } = await cargarDocumentacion(req.log);

  res.set('Cache-Control', 'private, no-cache');
  res.set('ETag', etag);

  if (coincideEtag(req.headers['if-none-match'], etag)) {
    res.status(304).end();
    return;
  }

  res.json({ datos: documentoJson });
}

export async function descargarSwaggerYaml(req, res) {
  const { yamlTexto, etag } = await cargarDocumentacion(req.log);

  res.set('Cache-Control', 'private, no-cache');
  res.set('ETag', etag);
  res.set('Content-Type', 'application/yaml; charset=utf-8');
  res.set('Content-Disposition', 'attachment; filename="swagger.yaml"');
  res.send(yamlTexto);
}
