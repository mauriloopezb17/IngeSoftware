// Validez estructural y semántica de docs/api/swagger.yaml contra OpenAPI 3.1.
import { readFileSync } from 'node:fs';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { PERMISOS } from '../../src/constantes/permisos.js';

const RUTA_SWAGGER = new URL('../../../docs/api/swagger.yaml', import.meta.url);
const RUTA_ESQUEMA_OAS = new URL('./esquemas/openapi-3.1.json', import.meta.url);

const METODOS_OPERACION = ['get', 'post', 'put', 'patch', 'delete', 'options', 'head'];
const PERMISOS_VALIDOS = new Set(Object.values(PERMISOS));

const swagger = parse(readFileSync(RUTA_SWAGGER, 'utf8'));

function resolverPuntero(raiz, ref) {
  if (typeof ref !== 'string' || !ref.startsWith('#/')) return undefined;
  const partes = ref
    .slice(2)
    .split('/')
    .map((p) => p.replaceAll('~1', '/').replaceAll('~0', '~'));
  let actual = raiz;
  for (const parte of partes) {
    if (
      actual === null ||
      actual === undefined ||
      typeof actual !== 'object' ||
      !(parte in actual)
    ) {
      return undefined;
    }
    actual = actual[parte];
  }
  return actual;
}

function recolectarRefs(nodo, ruta = '', lista = []) {
  if (Array.isArray(nodo)) {
    nodo.forEach((item, idx) => recolectarRefs(item, `${ruta}[${idx}]`, lista));
    return lista;
  }
  if (nodo && typeof nodo === 'object') {
    if (typeof nodo.$ref === 'string') {
      lista.push({ ruta, ref: nodo.$ref });
    }
    for (const [clave, valor] of Object.entries(nodo)) {
      recolectarRefs(valor, `${ruta}.${clave}`, lista);
    }
  }
  return lista;
}

function iterarOperaciones(doc) {
  const operaciones = [];
  for (const [ruta, pathItem] of Object.entries(doc.paths ?? {})) {
    if (!pathItem || typeof pathItem !== 'object') continue;
    for (const metodo of METODOS_OPERACION) {
      if (pathItem[metodo]) {
        operaciones.push({ ruta, metodo: metodo.toUpperCase(), op: pathItem[metodo], pathItem });
      }
    }
  }
  return operaciones;
}

describe('validez de docs/api/swagger.yaml (OpenAPI 3.1)', () => {
  it('cumple el esquema oficial de OpenAPI 3.1', () => {
    const ajv = new Ajv2020({ strict: false, allErrors: true });
    addFormats(ajv);
    ajv.addFormat('media-range', true);

    // Ajv 8.20 tiene una limitación con unevaluatedProperties + $dynamicRef: "#meta";
    // al resolverlo en memoria al $defs/schema equivalente se conserva toda la validación.
    const esquemaCrudo = readFileSync(RUTA_ESQUEMA_OAS, 'utf8').replaceAll(
      '"$dynamicRef": "#meta"',
      '"$ref": "#/$defs/schema"',
    );
    const esquemaOas = JSON.parse(esquemaCrudo);
    const validar = ajv.compile(esquemaOas);

    const valido = validar(swagger);
    expect(validar.errors ?? [], JSON.stringify(validar.errors?.slice(0, 5), null, 2)).toEqual([]);
    expect(valido).toBe(true);
  });

  it('todos los $ref internos resuelven correctamente', () => {
    const refs = recolectarRefs(swagger);
    expect(refs.length).toBeGreaterThan(0);

    for (const { ruta, ref } of refs) {
      expect(ref.startsWith('#/components/'), `${ruta}: $ref no interno: ${ref}`).toBe(true);
      const destino = resolverPuntero(swagger, ref);
      expect(destino, `${ruta}: $ref roto: ${ref}`).toBeDefined();
    }
  });

  it('todas las operaciones tienen operationId único, summary, tag en x-tagGroups, security y respuesta 2xx', () => {
    const operaciones = iterarOperaciones(swagger);
    expect(operaciones.length).toBeGreaterThan(0);

    const ids = new Set();
    const tagsDeclarados = new Set((swagger.tags ?? []).map((t) => t.name));
    const tagsEnGrupos = new Set((swagger['x-tagGroups'] ?? []).flatMap((g) => g.tags ?? []));

    for (const tag of tagsDeclarados) {
      expect(tagsEnGrupos.has(tag), `Tag "${tag}" no pertenece a ningún x-tagGroups`).toBe(true);
    }

    for (const { ruta, metodo, op } of operaciones) {
      const etiqueta = `${metodo} ${ruta}`;
      expect(typeof op.operationId, `${etiqueta}: falta operationId`).toBe('string');
      expect(
        ids.has(op.operationId),
        `${etiqueta}: operationId duplicado "${op.operationId}"`,
      ).toBe(false);
      ids.add(op.operationId);

      expect(typeof op.summary, `${etiqueta}: falta summary`).toBe('string');
      expect(op.summary.length, `${etiqueta}: summary > 80 caracteres`).toBeLessThanOrEqual(80);

      expect(Array.isArray(op.tags), `${etiqueta}: falta tags`).toBe(true);
      expect(op.tags, `${etiqueta}: debe tener exactamente 1 tag`).toHaveLength(1);
      expect(tagsDeclarados.has(op.tags[0]), `${etiqueta}: tag desconocido "${op.tags[0]}"`).toBe(
        true,
      );
      expect(tagsEnGrupos.has(op.tags[0]), `${etiqueta}: tag "${op.tags[0]}" sin x-tagGroups`).toBe(
        true,
      );

      expect(Array.isArray(op.security), `${etiqueta}: security debe ser explícito`).toBe(true);

      const codigos2xx = Object.keys(op.responses ?? {}).filter((c) => /^2\d\d$/.test(c));
      expect(
        codigos2xx.length,
        `${etiqueta}: debe tener al menos una respuesta 2xx`,
      ).toBeGreaterThan(0);

      if (op['x-permisos'] !== undefined) {
        expect(Array.isArray(op['x-permisos']), `${etiqueta}: x-permisos debe ser arreglo`).toBe(
          true,
        );
        for (const permiso of op['x-permisos']) {
          expect(
            PERMISOS_VALIDOS.has(permiso),
            `${etiqueta}: permiso desconocido "${permiso}" en x-permisos`,
          ).toBe(true);
        }
      }
    }
  });

  it('todos los example y examples de parámetros, cuerpos y respuestas cumplen su esquema', () => {
    const ajv = new Ajv2020({ strict: false, allErrors: true });
    addFormats(ajv);
    ajv.addSchema({ $id: 'swagger-root', components: swagger.components }, 'swagger-root');

    function compilar(esquema) {
      const conBase = { $ref: undefined, ...esquema };
      delete conBase.$ref;
      const esquemaReescrito = JSON.parse(
        JSON.stringify(esquema).replaceAll('"#/components/', '"swagger-root#/components/'),
      );
      return ajv.compile(esquemaReescrito);
    }

    function validarEjemplosDeMedia(etiqueta, media) {
      if (!media?.schema) return;
      const validar = compilar(media.schema);

      if ('example' in media) {
        const ok = validar(media.example);
        expect(
          validar.errors ?? [],
          `${etiqueta} example: ${JSON.stringify(validar.errors)}`,
        ).toEqual([]);
        expect(ok).toBe(true);
      }

      if (media.examples && typeof media.examples === 'object') {
        for (const [nombre, ej] of Object.entries(media.examples)) {
          const resuelto = ej.$ref ? resolverPuntero(swagger, ej.$ref) : ej;
          if (resuelto && 'value' in resuelto) {
            const ok = validar(resuelto.value);
            expect(
              validar.errors ?? [],
              `${etiqueta} examples.${nombre}: ${JSON.stringify(validar.errors)}`,
            ).toEqual([]);
            expect(ok).toBe(true);
          }
        }
      }
    }

    for (const [nombre, resp] of Object.entries(swagger.components?.responses ?? {})) {
      for (const [tipo, media] of Object.entries(resp.content ?? {})) {
        validarEjemplosDeMedia(`components.responses.${nombre} (${tipo})`, media);
      }
    }

    for (const { ruta, metodo, op, pathItem } of iterarOperaciones(swagger)) {
      const params = [...(pathItem.parameters ?? []), ...(op.parameters ?? [])];
      for (const paramCrudo of params) {
        const param = paramCrudo.$ref ? resolverPuntero(swagger, paramCrudo.$ref) : paramCrudo;
        if (param?.schema && 'example' in param) {
          const validar = compilar(param.schema);
          const ok = validar(param.example);
          expect(
            validar.errors ?? [],
            `${metodo} ${ruta} param ${param.name}: ${JSON.stringify(validar.errors)}`,
          ).toEqual([]);
          expect(ok).toBe(true);
        }
      }

      if (op.requestBody) {
        const body = op.requestBody.$ref
          ? resolverPuntero(swagger, op.requestBody.$ref)
          : op.requestBody;
        for (const [tipo, media] of Object.entries(body?.content ?? {})) {
          validarEjemplosDeMedia(`${metodo} ${ruta} requestBody (${tipo})`, media);
        }
      }

      for (const [codigo, respCruda] of Object.entries(op.responses ?? {})) {
        const resp = respCruda.$ref ? resolverPuntero(swagger, respCruda.$ref) : respCruda;
        for (const [tipo, media] of Object.entries(resp?.content ?? {})) {
          validarEjemplosDeMedia(`${metodo} ${ruta} response ${codigo} (${tipo})`, media);
        }
      }
    }
  });
});
