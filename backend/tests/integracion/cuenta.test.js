// Pruebas de integración de "Mi cuenta" (PATCH /api/auth/yo y campos de sesión).
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { cerrarPool, consultar } from '../../src/db/index.js';
import { cerrarRedis } from '../../src/db/redis.js';
import { limpiarContadoresDeIntentos } from '../apoyo/limite.js';
import { SEDE_PRINCIPAL, borrarUsuariosDePrueba, crearUsuarioDePrueba } from '../apoyo/usuarios.js';

const app = createApp();

const sesiones = {};
const usuarios = {};
let sedeId;
let grupoId;

async function iniciarSesion(correo, contrasena) {
  const respuesta = await request(app).post('/api/auth/login').send({ correo, contrasena });
  expect(respuesta.status).toBe(200);
  return {
    cookie: respuesta.headers['set-cookie'][0].split(';')[0],
    datos: respuesta.body.datos,
  };
}

beforeAll(async () => {
  await limpiarContadoresDeIntentos();
  const { rows: sedes } = await consultar('SELECT id FROM sede WHERE slug = $1', [SEDE_PRINCIPAL]);
  sedeId = sedes[0].id;
  const { rows: grupos } = await consultar(
    'SELECT id FROM grupo_pastoral WHERE sede_id = $1 ORDER BY id LIMIT 1',
    [sedeId],
  );
  grupoId = grupos[0].id;

  for (const [clave, opts] of [
    ['admin', { rol: 'ADMINISTRADOR', sede: null }],
    ['parroco', { rol: 'PARROCO' }],
    ['secretaria', { rol: 'SECRETARIA' }],
    ['marketing', { rol: 'MARKETING' }],
    ['coordinador', { rol: 'COORDINADOR' }],
  ]) {
    const u = await crearUsuarioDePrueba(opts);
    if (clave === 'coordinador') {
      await consultar(
        'INSERT INTO usuario_grupo_pastoral (usuario_id, grupo_pastoral_id) VALUES ($1, $2)',
        [u.id, grupoId],
      );
    }
    await consultar('UPDATE usuario SET telefono = $2, cargo = $3 WHERE id = $1', [
      u.id,
      '+59170000001',
      `Cargo ${clave}`,
    ]);
    usuarios[clave] = u;
    const sesion = await iniciarSesion(u.correo, u.contrasena);
    sesiones[clave] = sesion;
  }
});

afterAll(async () => {
  const ids = Object.values(usuarios).map((u) => String(u.id));
  await consultar(
    "DELETE FROM bitacora_cambio WHERE entidad = 'usuario' AND entidad_id = ANY($1::text[])",
    [ids],
  );
  await limpiarContadoresDeIntentos();
  await borrarUsuariosDePrueba();
  await cerrarPool();
  await cerrarRedis();
});

describe('PATCH /api/auth/yo y campos de sesión', () => {
  it('sin sesión responde 401 NO_AUTENTICADO', async () => {
    const res = await request(app).patch('/api/auth/yo').send({ nombreCompleto: 'Otro Nombre' });
    expect(res.status).toBe(401);
    expect(res.body.error.codigo).toBe('NO_AUTENTICADO');
  });

  it('el login y GET /api/auth/yo devuelven telefono y cargo', async () => {
    expect(sesiones.secretaria.datos.telefono).toBe('+59170000001');
    expect(sesiones.secretaria.datos.cargo).toBe('Cargo secretaria');

    const yo = await request(app).get('/api/auth/yo').set('Cookie', sesiones.coordinador.cookie);
    expect(yo.status).toBe(200);
    expect(yo.body.datos.telefono).toBe('+59170000001');
    expect(yo.body.datos.cargo).toBe('Cargo coordinador');
    expect(yo.body.datos.gruposAsignados).toHaveLength(1);
  });

  it('los 5 roles (incluido Coordinador) editan su nombre y teléfono y la bitácora oculta el teléfono', async () => {
    const sufijo = randomUUID().slice(0, 6);

    for (const clave of ['admin', 'parroco', 'secretaria', 'marketing', 'coordinador']) {
      const nuevoNombre = `Nombre ${clave} ${sufijo}`;
      const res = await request(app)
        .patch('/api/auth/yo')
        .set('Cookie', sesiones[clave].cookie)
        .send({ nombreCompleto: nuevoNombre, telefono: ' +591 7654-3210 ' });

      expect(res.status).toBe(200);
      expect(res.headers['cache-control']).toBe('no-store');
      expect(res.body.datos.nombreCompleto).toBe(nuevoNombre);
      expect(res.body.datos.telefono).toBe('+59176543210');
      expect(res.body.datos.cargo).toBe(`Cargo ${clave}`);
    }

    // Borrar teléfono enviando null.
    const sinTel = await request(app)
      .patch('/api/auth/yo')
      .set('Cookie', sesiones.secretaria.cookie)
      .send({ telefono: null });
    expect(sinTel.status).toBe(200);
    expect(sinTel.body.datos.telefono).toBeNull();

    const { rows: bitacora } = await consultar(
      `SELECT datos_anteriores, datos_nuevos
         FROM bitacora_cambio
        WHERE entidad = 'usuario' AND entidad_id = $1
        ORDER BY id ASC`,
      [String(usuarios.secretaria.id)],
    );
    expect(bitacora).toHaveLength(2);
    expect(bitacora[0].datos_nuevos.telefono).toBe('[dato personal]');
    expect(bitacora[1].datos_anteriores.telefono).toBe('[dato personal]');
    expect(bitacora[1].datos_nuevos.telefono).toBeNull();
  });

  it('rechaza con 400 campos prohibidos (correo, cargo, rol, sedeId, grupoIds, activo) y teléfonos inválidos', async () => {
    for (const cuerpo of [
      { correo: 'otro@parroquia.test' },
      { cargo: 'Otro cargo' },
      { rol: 'ADMINISTRADOR' },
      { sedeId: 1 },
      { grupoIds: [grupoId] },
      { activo: false },
    ]) {
      const res = await request(app)
        .patch('/api/auth/yo')
        .set('Cookie', sesiones.secretaria.cookie)
        .send(cuerpo);
      expect(res.status).toBe(400);
      expect(res.body.error.codigo).toBe('VALIDACION');
    }

    const telMalo = await request(app)
      .patch('/api/auth/yo')
      .set('Cookie', sesiones.secretaria.cookie)
      .send({ telefono: '123' });
    expect(telMalo.status).toBe(400);
    expect(telMalo.body.error.detalles).toContainEqual({
      campo: 'telefono',
      mensaje: 'Escribe un número de 7 a 15 dígitos, por ejemplo 71234567 o +59171234567.',
    });
  });
});
