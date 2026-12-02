// Compara cada ruta documentada en swagger.yaml contra sus esquemas Zod y permisos reales.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { z } from 'zod';
import { extraerRutasDeApp, instalarRastreadorRutas } from './apoyo/rutasExpress.js';

instalarRastreadorRutas();

const { createApp } = await import('../../src/app.js');

const RUTA_SWAGGER = new URL('../../../docs/api/swagger.yaml', import.meta.url);
const METODOS_OPERACION = ['get', 'post', 'put', 'patch', 'delete', 'options', 'head'];

// Excepciones explícitas cuando un esquema Zod no se puede comparar de forma directa con JSON Schema.
const EXCEPCIONES = {
  // Ejemplo: 'POST /admin/multimedia': { motivo: 'El cuerpo usa multipart/form-data (multer), no JSON.' },
};

function resolverPuntero(raiz, ref) {
  if (typeof ref !== 'string' || !ref.startsWith('#/')) return undefined;
  const partes = ref
    .slice(2)
    .split('/')
    .map((p) => p.replaceAll('~1', '/').replaceAll('~0', '~'));
  let actual = raiz;
  for (const parte of partes) {
    if (actual === null || actual === undefined || typeof actual !== 'object') return undefined;
    actual = actual[parte];
  }
  return actual;
}

function resolverRef(raiz, objeto) {
  let actual = objeto;
  while (actual?.$ref) {
    actual = resolverPuntero(raiz, actual.$ref);
  }
  return actual;
}

function aJsonSchemaEntrada(esquema) {
  return z.toJSONSchema(esquema, { io: 'input', unrepresentable: 'any' });
}

function extraerNombresDeRuta(ruta) {
  return [...ruta.matchAll(/\{([A-Za-z0-9_]+)\}/g)].map((m) => m[1]);
}

function ordenarUnicos(lista) {
  return [...new Set(lista)].sort();
}

describe('alineación entre swagger.yaml, Zod y permisos de Express', () => {
  const app = createApp();
  const rutasPorFirma = new Map(extraerRutasDeApp(app).map((r) => [`${r.metodo} ${r.ruta}`, r]));
  const swagger = parse(readFileSync(RUTA_SWAGGER, 'utf8'));

  it('cada operación documentada coincide con los permisos, parámetros y cuerpo de Express/Zod', () => {
    for (const [ruta, pathItem] of Object.entries(swagger.paths ?? {})) {
      if (!pathItem || typeof pathItem !== 'object') continue;
      for (const metodo of METODOS_OPERACION) {
        const op = pathItem[metodo];
        if (!op) continue;

        const firma = `${metodo.toUpperCase()} ${ruta}`;
        if (EXCEPCIONES[firma]) {
          expect(EXCEPCIONES[firma].motivo).toBeTruthy();
          continue;
        }

        const rutaExpress = rutasPorFirma.get(firma);
        expect(rutaExpress, `Ruta no encontrada en Express: ${firma}`).toBeDefined();

        // 1. Permisos
        const permisosMiddleware = ordenarUnicos(
          rutaExpress.middlewares.flatMap((mw) => mw.permisos ?? []),
        );
        const permisosSwagger = ordenarUnicos(op['x-permisos'] ?? []);
        expect(permisosSwagger, `${firma}: x-permisos no coincide con autorizar.js`).toEqual(
          permisosMiddleware,
        );

        // 2. Esquemas de validación (params, query, body)
        const esquemasValidacion =
          rutaExpress.middlewares.find((mw) => mw.esquemas)?.esquemas ?? {};
        const paramsSwagger = [...(pathItem.parameters ?? []), ...(op.parameters ?? [])].map((p) =>
          resolverRef(swagger, p),
        );

        // 2a. Parámetros de ruta
        const pathParamsSwagger = ordenarUnicos(
          paramsSwagger.filter((p) => p?.in === 'path').map((p) => p.name),
        );
        expect(pathParamsSwagger, `${firma}: parámetros de ruta faltantes`).toEqual(
          ordenarUnicos(extraerNombresDeRuta(ruta)),
        );
        if (esquemasValidacion.params) {
          const jsonParams = aJsonSchemaEntrada(esquemasValidacion.params);
          for (const nombre of Object.keys(jsonParams.properties ?? {})) {
            expect(
              pathParamsSwagger.includes(nombre),
              `${firma}: param Zod "${nombre}" falta en Swagger`,
            ).toBe(true);
          }
        }

        // 2b. Parámetros de consulta (query)
        const queryParamsSwagger = ordenarUnicos(
          paramsSwagger.filter((p) => p?.in === 'query').map((p) => p.name),
        );
        const queryParamsZod = esquemasValidacion.query
          ? ordenarUnicos(
              Object.keys(aJsonSchemaEntrada(esquemasValidacion.query).properties ?? {}),
            )
          : [];
        expect(queryParamsSwagger, `${firma}: parámetros query no coinciden con Zod`).toEqual(
          queryParamsZod,
        );

        // 2c. Cuerpo JSON
        if (esquemasValidacion.body) {
          const bodySwagger = resolverRef(swagger, op.requestBody);
          const schemaSwagger = resolverRef(
            swagger,
            bodySwagger?.content?.['application/json']?.schema,
          );
          expect(
            schemaSwagger,
            `${firma}: falta requestBody application/json en Swagger`,
          ).toBeDefined();

          const jsonBodyZod = aJsonSchemaEntrada(esquemasValidacion.body);
          expect(
            ordenarUnicos(Object.keys(schemaSwagger.properties ?? {})),
            `${firma}: propiedades del cuerpo no coinciden con Zod`,
          ).toEqual(ordenarUnicos(Object.keys(jsonBodyZod.properties ?? {})));

          expect(
            ordenarUnicos(schemaSwagger.required ?? []),
            `${firma}: propiedades obligatorias del cuerpo no coinciden con Zod`,
          ).toEqual(ordenarUnicos(jsonBodyZod.required ?? []));
        } else if (op.requestBody) {
          const bodySwagger = resolverRef(swagger, op.requestBody);
          expect(
            bodySwagger?.content?.['application/json'],
            `${firma}: Swagger declara requestBody JSON sin validar({ body }) en Express`,
          ).toBeUndefined();
        }
      }
    }
  });
});
