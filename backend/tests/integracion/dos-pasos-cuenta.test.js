import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import * as entornoConfig from '../../src/config/entorno.js';
import { cerrarPool, consultar } from '../../src/db/index.js';
import { cerrarRedis } from '../../src/db/redis.js';
import { correosEnviados, limpiarCorreos } from '../../src/services/correo.service.js';
import { limpiarContadoresDeIntentos } from '../apoyo/limite.js';
import { borrarUsuariosDePrueba, crearUsuarioDePrueba } from '../apoyo/usuarios.js';

const app = createApp();

beforeEach(async () => {
  limpiarCorreos();
  await limpiarContadoresDeIntentos();
});

afterAll(async () => {
  limpiarCorreos();
  await limpiarContadoresDeIntentos();
  await borrarUsuariosDePrueba();
  await cerrarPool();
  await cerrarRedis();
});

function extraerCodigo(texto) {
  return texto?.match(/\b(\d{6})\b/)?.[1] ?? null;
}

async function iniciarSesion(usuario) {
  const res = await request(app)
    .post('/api/auth/login')
    .send({ correo: usuario.correo, contrasena: usuario.contrasena });
  expect(res.status).toBe(200);
  return { cookie: res.headers['set-cookie'][0].split(';')[0], datos: res.body.datos };
}

describe('activar y desactivar verificación en dos pasos desde Mi cuenta', () => {
  it('incluye dosPasos en /auth/yo y login, permite activar con código, registra bitácora y envía aviso', async () => {
    const usuario = await crearUsuarioDePrueba({ rol: 'SECRETARIA' });
    const { cookie, datos } = await iniciarSesion(usuario);
    expect(datos.dosPasos).toEqual({ activa: false, exigida: false });

    const activar = await request(app).post('/api/auth/dos-pasos/activar').set('Cookie', cookie);
    expect(activar.status).toBe(202);
    expect(activar.body.datos).toMatchObject({
      correoParcial: expect.stringMatching(/•••@/),
      expiraEn: expect.any(String),
    });

    // Reenvío antes de 60s -> 429 con Retry-After.
    const rapido = await request(app).post('/api/auth/dos-pasos/activar').set('Cookie', cookie);
    expect(rapido.status).toBe(429);
    expect(Number(rapido.headers['retry-after'])).toBeGreaterThan(0);

    expect(correosEnviados()).toHaveLength(1);
    const codigo = extraerCodigo(correosEnviados()[0].texto);
    expect(codigo).toMatch(/^\d{6}$/);

    // Código incorrecto -> 400 VALIDACION en codigo.
    const malo = await request(app)
      .post('/api/auth/dos-pasos/confirmar')
      .set('Cookie', cookie)
      .send({ codigo: codigo === '000000' ? '000001' : '000000' });
    expect(malo.status).toBe(400);
    expect(malo.body.error.detalles[0].campo).toBe('codigo');

    const confirmar = await request(app)
      .post('/api/auth/dos-pasos/confirmar')
      .set('Cookie', cookie)
      .send({ codigo });
    expect(confirmar.status).toBe(204);

    // /auth/yo refleja dosPasos.activa = true.
    const yo = await request(app).get('/api/auth/yo').set('Cookie', cookie);
    expect(yo.body.datos.dosPasos).toEqual({ activa: true, exigida: false });

    // Correo de aviso enviado.
    await vi.waitFor(() => {
      expect(correosEnviados()).toHaveLength(2);
    });
    expect(correosEnviados()[1].asunto).toContain('Se activó la verificación en dos pasos');

    // Bitácora registrada.
    const { rows } = await consultar(
      `SELECT datos_anteriores, datos_nuevos
         FROM bitacora_cambio
        WHERE entidad = 'usuario' AND entidad_id = $1 AND accion = 'UPDATE'
        ORDER BY id DESC LIMIT 1`,
      [String(usuario.id)],
    );
    expect(rows[0]).toEqual({
      datos_anteriores: { dos_pasos: false },
      datos_nuevos: { dos_pasos: true },
    });
  });

  it('desactiva con contraseña correcta, cuenta fallos en el límite y rechaza 409 si el Administrador la exige', async () => {
    const usuario = await crearUsuarioDePrueba({ rol: 'SECRETARIA' });
    await consultar('UPDATE usuario SET dos_pasos = true WHERE id = $1', [usuario.id]);

    // Entra completando el segundo paso.
    const login1 = await request(app)
      .post('/api/auth/login')
      .send({ correo: usuario.correo, contrasena: usuario.contrasena });
    expect(login1.status).toBe(202);
    const cookieVerif = login1.headers['set-cookie'][0].split(';')[0];
    const codigo = extraerCodigo(correosEnviados()[0].texto);
    const verif = await request(app)
      .post('/api/auth/login/verificar')
      .set('Cookie', cookieVerif)
      .send({ codigo });
    const cookie = verif.headers['set-cookie']
      .find((c) => c.startsWith('parroquia_sesion='))
      .split(';')[0];

    // Contraseña incorrecta -> 400 y cuenta en el límite.
    for (let i = 0; i < 5; i += 1) {
      const mal = await request(app)
        .post('/api/auth/dos-pasos/desactivar')
        .set('Cookie', cookie)
        .send({ contrasena: 'incorrecta' });
      expect(mal.status).toBe(400);
      expect(mal.body.error.detalles[0].campo).toBe('contrasena');
    }
    const bloqueado = await request(app)
      .post('/api/auth/dos-pasos/desactivar')
      .set('Cookie', cookie)
      .send({ contrasena: usuario.contrasena });
    expect(bloqueado.status).toBe(429);

    await limpiarContadoresDeIntentos();
    limpiarCorreos();

    // Desactiva correctamente.
    const ok = await request(app)
      .post('/api/auth/dos-pasos/desactivar')
      .set('Cookie', cookie)
      .send({ contrasena: usuario.contrasena });
    expect(ok.status).toBe(204);

    await vi.waitFor(() => {
      expect(correosEnviados()).toHaveLength(1);
    });
    expect(correosEnviados()[0].asunto).toContain('Se desactivó la verificación en dos pasos');

    // Si el Administrador la exige, responde 409.
    await consultar('UPDATE usuario SET dos_pasos_exigido = true WHERE id = $1', [usuario.id]);
    const exigida = await request(app)
      .post('/api/auth/dos-pasos/desactivar')
      .set('Cookie', cookie)
      .send({ contrasena: usuario.contrasena });
    expect(exigida.status).toBe(409);
  });

  it('activar responde 503 cuando el correo está desactivado', async () => {
    const usuario = await crearUsuarioDePrueba({ rol: 'SECRETARIA' });
    const { cookie } = await iniciarSesion(usuario);

    const original = entornoConfig.obtenerEntorno();
    const espia = vi.spyOn(entornoConfig, 'obtenerEntorno').mockReturnValue({
      ...original,
      correo: { ...original.correo, transporte: 'desactivado' },
    });

    try {
      const res = await request(app).post('/api/auth/dos-pasos/activar').set('Cookie', cookie);
      expect(res.status).toBe(503);
    } finally {
      espia.mockRestore();
    }
  });
});
