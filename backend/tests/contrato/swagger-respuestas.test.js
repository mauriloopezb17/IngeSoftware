// Las respuestas reales de la API cumplen los esquemas de docs/api/swagger.yaml.
// Como Administrador, llama a cada GET que devuelve JSON y no lleva parámetros en la ruta,
// con los datos del seed, y valida la respuesta 200 contra su esquema. Las pocas rutas que el
// Administrador no puede ver (las observaciones confidenciales de proclamas) se llaman con el
// primer rol que tiene alguno de sus x-permisos.
import { readFileSync } from 'node:fs';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { createApp } from '../../src/app.js';
import { ROLES } from '../../src/constantes/catalogos.js';
import { tienePermiso } from '../../src/constantes/permisos.js';
import { cerrarPool } from '../../src/db/index.js';
import { cerrarRedis } from '../../src/db/redis.js';
import { limpiarContadoresDeIntentos } from '../apoyo/limite.js';
import { iniciarSesion } from '../apoyo/panel.js';
import { borrarUsuariosDePrueba, crearUsuarioDePrueba } from '../apoyo/usuarios.js';

const RUTA_SWAGGER = new URL('../../../docs/api/swagger.yaml', import.meta.url);
const swagger = parse(readFileSync(RUTA_SWAGGER, 'utf8'));

function resolver(nodo) {
  if (!nodo?.$ref) return nodo;
  return nodo.$ref
    .slice(2)
    .split('/')
    .reduce((actual, parte) => actual[parte], swagger);
}

// Rol con el que se llama a una operación: Administrador, salvo que no tenga ninguno de sus permisos.
function rolPara(operacion) {
  const permisos = operacion['x-permisos'] ?? [];
  const puede = (rol) => permisos.length === 0 || permisos.some((p) => tienePermiso(rol, p));
  return ['ADMINISTRADOR', ...ROLES.codigos].find(puede);
}

// GET sin parámetros de ruta cuya respuesta 200 es JSON: [ruta, rol, esquema].
const operaciones = Object.entries(swagger.paths)
  .filter(([ruta, item]) => item.get && !ruta.includes('{'))
  .map(([ruta, item]) => [ruta, item.get, resolver(item.get.responses?.['200'])?.content])
  .filter(([, , contenido]) => contenido?.['application/json']?.schema)
  .map(([ruta, op, contenido]) => [ruta, rolPara(op), contenido['application/json'].schema]);

const ajv = new Ajv2020({ strict: false, allErrors: true });
addFormats(ajv);
ajv.addSchema({ $id: 'swagger-root', components: swagger.components }, 'swagger-root');

function compilar(esquema) {
  return ajv.compile(
    JSON.parse(JSON.stringify(esquema).replaceAll('"#/components/', '"swagger-root#/components/')),
  );
}

const app = createApp();
const cookies = {};

beforeAll(async () => {
  await limpiarContadoresDeIntentos();
  for (const rol of new Set(operaciones.map(([, r]) => r))) {
    const usuario = await crearUsuarioDePrueba(
      rol === 'ADMINISTRADOR' ? { rol, sede: null } : { rol },
    );
    cookies[rol] = await iniciarSesion(app, usuario);
  }
});

afterAll(async () => {
  await limpiarContadoresDeIntentos();
  await borrarUsuariosDePrueba();
  await cerrarPool();
  await cerrarRedis();
});

describe('respuestas reales contra los esquemas de swagger.yaml', () => {
  it('hay operaciones que comprobar', () => {
    expect(operaciones.length).toBeGreaterThan(20);
  });

  it.each(operaciones)('GET /api%s (%s) cumple su esquema', async (ruta, rol, esquema) => {
    const res = await request(app).get(`/api${ruta}`).set('Cookie', cookies[rol]);

    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.headers['content-type']).toMatch(/^application\/json/);

    const validar = compilar(esquema);
    const valido = validar(res.body);
    expect(valido, JSON.stringify(validar.errors?.slice(0, 5), null, 2)).toBe(true);
  });
});
