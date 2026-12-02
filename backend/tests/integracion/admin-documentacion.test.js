// Pruebas de integración de /api/admin/documentacion (solo Administrador).
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { createApp } from '../../src/app.js';
import { configurarFuenteDocumentacion } from '../../src/controllers/adminDocumentacion.controller.js';
import { cerrarPool } from '../../src/db/index.js';
import { cerrarRedis } from '../../src/db/redis.js';
import { limpiarContadoresDeIntentos } from '../apoyo/limite.js';
import { borrarUsuariosDePrueba, crearUsuarioDePrueba } from '../apoyo/usuarios.js';

const app = createApp();
const usuarios = {};
const sesiones = {};

async function iniciarSesion(usuario) {
  const respuesta = await request(app)
    .post('/api/auth/login')
    .send({ correo: usuario.correo, contrasena: usuario.contrasena });
  expect(respuesta.status).toBe(200);
  return respuesta.headers['set-cookie'][0].split(';')[0];
}

beforeAll(async () => {
  await limpiarContadoresDeIntentos();
  for (const [clave, rol] of [
    ['admin', 'ADMINISTRADOR'],
    ['parroco', 'PARROCO'],
    ['secretaria', 'SECRETARIA'],
    ['marketing', 'MARKETING'],
    ['coordinador', 'COORDINADOR'],
  ]) {
    usuarios[clave] = await crearUsuarioDePrueba({ rol });
    sesiones[clave] = await iniciarSesion(usuarios[clave]);
  }
});

afterAll(async () => {
  configurarFuenteDocumentacion();
  await borrarUsuariosDePrueba();
  await limpiarContadoresDeIntentos();
  await cerrarRedis();
  await cerrarPool();
});

describe('GET /api/admin/documentacion y /swagger.yaml', () => {
  it('sin sesión responde 401 NO_AUTENTICADO en ambos endpoints', async () => {
    for (const ruta of ['/api/admin/documentacion', '/api/admin/documentacion/swagger.yaml']) {
      const res = await request(app).get(ruta);
      expect(res.status).toBe(401);
      expect(res.body.error.codigo).toBe('NO_AUTENTICADO');
    }
  });

  it.each(['parroco', 'secretaria', 'marketing', 'coordinador'])(
    'el rol %s recibe 403 SIN_PERMISO en ambos endpoints',
    async (rol) => {
      for (const ruta of ['/api/admin/documentacion', '/api/admin/documentacion/swagger.yaml']) {
        const res = await request(app).get(ruta).set('Cookie', sesiones[rol]);
        expect(res.status).toBe(403);
        expect(res.body.error.codigo).toBe('SIN_PERMISO');
      }
    },
  );

  it('el Administrador obtiene el JSON con Cache-Control, ETag y 304 con If-None-Match', async () => {
    const res = await request(app).get('/api/admin/documentacion').set('Cookie', sesiones.admin);
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('private, no-cache');
    expect(res.headers.etag).toMatch(/^"[a-f0-9]{64}"$/);
    expect(res.body.datos.openapi).toBe('3.1.0');
    expect(res.body.datos.paths['/admin/documentacion']).toBeDefined();

    const res304 = await request(app)
      .get('/api/admin/documentacion')
      .set('Cookie', sesiones.admin)
      .set('If-None-Match', res.headers.etag);
    expect(res304.status).toBe(304);
    expect(res304.headers.etag).toBe(res.headers.etag);
  });

  it('el Administrador descarga swagger.yaml con las cabeceras esperadas y coincide con el JSON', async () => {
    const resJson = await request(app)
      .get('/api/admin/documentacion')
      .set('Cookie', sesiones.admin);
    const resYaml = await request(app)
      .get('/api/admin/documentacion/swagger.yaml')
      .set('Cookie', sesiones.admin);

    expect(resYaml.status).toBe(200);
    expect(resYaml.headers['content-type']).toContain('application/yaml');
    expect(resYaml.headers['content-disposition']).toBe('attachment; filename="swagger.yaml"');
    expect(resYaml.headers['cache-control']).toBe('private, no-cache');
    expect(parse(resYaml.text)).toEqual(resJson.body.datos);
  });

  it('responde 503 SERVICIO_NO_DISPONIBLE si el archivo no existe o no se puede leer', async () => {
    configurarFuenteDocumentacion({
      ruta: new URL('./no-existe-swagger.yaml', import.meta.url),
    });

    try {
      const resJson = await request(app)
        .get('/api/admin/documentacion')
        .set('Cookie', sesiones.admin);
      expect(resJson.status).toBe(503);
      expect(resJson.body.error.codigo).toBe('SERVICIO_NO_DISPONIBLE');

      const resYaml = await request(app)
        .get('/api/admin/documentacion/swagger.yaml')
        .set('Cookie', sesiones.admin);
      expect(resYaml.status).toBe(503);
      expect(resYaml.body.error.codigo).toBe('SERVICIO_NO_DISPONIBLE');
    } finally {
      configurarFuenteDocumentacion();
    }
  });
});
