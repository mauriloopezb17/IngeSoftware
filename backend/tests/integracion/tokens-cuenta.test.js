import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { cerrarPool, consultar } from '../../src/db/index.js';
import { cerrarRedis } from '../../src/db/redis.js';
import {
  PROPOSITOS_TOKEN,
  consumirEnlace,
  crearCodigo,
  crearEnlace,
  validarEnlace,
  verificarCodigo,
} from '../../src/services/tokensCuenta.service.js';
import { limpiarContadoresDeIntentos } from '../apoyo/limite.js';
import { crearPanel } from '../apoyo/panel.js';
import { borrarUsuariosDePrueba, crearUsuarioDePrueba } from '../apoyo/usuarios.js';

const app = createApp();
const panel = crearPanel(app);

beforeEach(limpiarContadoresDeIntentos);

afterAll(async () => {
  await limpiarContadoresDeIntentos();
  await panel.limpiar();
  await borrarUsuariosDePrueba();
  await cerrarPool();
  await cerrarRedis();
});

async function iniciarSesion(correo, contrasena) {
  const res = await request(app).post('/api/auth/login').send({ correo, contrasena });
  expect(res.status).toBe(200);
  return res.headers['set-cookie'][0].split(';')[0];
}

describe('enlaces y códigos de un solo uso (migración 017)', () => {
  it('consume un enlace una sola vez incluso con dos peticiones simultáneas', async () => {
    const usuario = await crearUsuarioDePrueba({ rol: 'SECRETARIA' });
    const enlace = await crearEnlace(usuario.id, PROPOSITOS_TOKEN.RECUPERAR_CONTRASENA, 1800);

    expect(await validarEnlace(enlace, PROPOSITOS_TOKEN.RECUPERAR_CONTRASENA)).toBe(true);

    const [a, b] = await Promise.all([
      consumirEnlace(enlace, PROPOSITOS_TOKEN.RECUPERAR_CONTRASENA),
      consumirEnlace(enlace, PROPOSITOS_TOKEN.RECUPERAR_CONTRASENA),
    ]);

    expect([a, b].filter((v) => v === usuario.id)).toHaveLength(1);
    expect([a, b].filter((v) => v === null)).toHaveLength(1);
    expect(await validarEnlace(enlace, PROPOSITOS_TOKEN.RECUPERAR_CONTRASENA)).toBe(false);
  });

  it('rechaza un enlace vencido', async () => {
    const usuario = await crearUsuarioDePrueba({ rol: 'SECRETARIA' });
    const enlace = await crearEnlace(usuario.id, PROPOSITOS_TOKEN.RECUPERAR_CONTRASENA, 1800);

    await consultar(
      `UPDATE token_cuenta SET expira_en = now() - interval '1 minute' WHERE usuario_id = $1`,
      [usuario.id],
    );

    expect(await validarEnlace(enlace, PROPOSITOS_TOKEN.RECUPERAR_CONTRASENA)).toBe(false);
    expect(await consumirEnlace(enlace, PROPOSITOS_TOKEN.RECUPERAR_CONTRASENA)).toBeNull();
  });

  it('anula el código de 6 dígitos tras 5 intentos fallidos', async () => {
    const usuario = await crearUsuarioDePrueba({ rol: 'SECRETARIA' });
    const codigo = await crearCodigo(usuario.id, PROPOSITOS_TOKEN.CODIGO_INICIO_SESION, 600);
    const equivocado = codigo === '000000' ? '000001' : '000000';

    for (let i = 0; i < 5; i += 1) {
      expect(
        await verificarCodigo(usuario.id, PROPOSITOS_TOKEN.CODIGO_INICIO_SESION, equivocado),
      ).toBe(false);
    }

    // Aunque luego se envíe el código correcto, ya fue anulado.
    expect(await verificarCodigo(usuario.id, PROPOSITOS_TOKEN.CODIGO_INICIO_SESION, codigo)).toBe(
      false,
    );
  });
});

describe('cierre de sesiones al cambiar o restablecer contraseña', () => {
  it('cambiar-contrasena cierra las demás sesiones y renueva la cookie actual', async () => {
    const usuario = await crearUsuarioDePrueba({ rol: 'SECRETARIA' });
    const cookieA = await iniciarSesion(usuario.correo, usuario.contrasena);
    const cookieB = await iniciarSesion(usuario.correo, usuario.contrasena);

    const nueva = 'NuevaContrasenaSegura123';
    const cambio = await request(app)
      .post('/api/auth/cambiar-contrasena')
      .set('Cookie', cookieA)
      .send({ contrasenaActual: usuario.contrasena, contrasenaNueva: nueva });

    expect(cambio.status).toBe(204);
    const cookieRenovada = cambio.headers['set-cookie'][0].split(';')[0];

    expect((await request(app).get('/api/auth/yo').set('Cookie', cookieRenovada)).status).toBe(200);
    expect((await request(app).get('/api/auth/yo').set('Cookie', cookieB)).status).toBe(401);
  });

  it('el restablecimiento desde /admin/usuarios/:id/restablecer-contrasena cierra las sesiones del usuario', async () => {
    await panel.conSesion('admin-cierre', { rol: 'ADMINISTRADOR', sede: null });
    const usuario = await crearUsuarioDePrueba({ rol: 'SECRETARIA' });
    const cookieUsuario = await iniciarSesion(usuario.correo, usuario.contrasena);

    const res = await panel
      .como('admin-cierre')
      .post(`/api/admin/usuarios/${usuario.id}/restablecer-contrasena`, {
        contrasenaNueva: 'ClaveNuevaAdmin2026!',
      });

    expect(res.status).toBe(204);
    expect((await request(app).get('/api/auth/yo').set('Cookie', cookieUsuario)).status).toBe(401);
  });
});
