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

function extraerEnlace(texto) {
  return texto.match(/https?:\/\/\S+/)?.[0] ?? null;
}

describe('recuperación de contraseña por correo', () => {
  it('devuelve la misma respuesta 202 para correo existente, inexistente e inactivo', async () => {
    const activo = await crearUsuarioDePrueba({ rol: 'SECRETARIA', activo: true });
    const inactivo = await crearUsuarioDePrueba({ rol: 'SECRETARIA', activo: false });

    const rActivo = await request(app)
      .post('/api/auth/recuperar-contrasena')
      .send({ correo: activo.correo });
    const rInexistente = await request(app)
      .post('/api/auth/recuperar-contrasena')
      .send({ correo: 'no-existe-jamas@ejemplo.test' });
    const rInactivo = await request(app)
      .post('/api/auth/recuperar-contrasena')
      .send({ correo: inactivo.correo });

    expect(rActivo.status).toBe(202);
    expect(rInexistente.status).toBe(202);
    expect(rInactivo.status).toBe(202);
    expect(rInexistente.body).toEqual(rActivo.body);
    expect(rInactivo.body).toEqual(rActivo.body);

    // Solo el usuario activo recibe el correo.
    await vi.waitFor(() => {
      expect(correosEnviados()).toHaveLength(1);
    });
    expect(correosEnviados()[0].para).toBe(activo.correo);
  });

  it('envía un enlace de un solo uso, cierra sesiones abiertas, registra bitácora sin hash y avisa del cambio', async () => {
    const usuario = await crearUsuarioDePrueba({ rol: 'SECRETARIA' });
    const loginPrevio = await request(app)
      .post('/api/auth/login')
      .send({ correo: usuario.correo, contrasena: usuario.contrasena });
    expect(loginPrevio.status).toBe(200);
    const cookieVieja = loginPrevio.headers['set-cookie'][0].split(';')[0];

    const solicitud = await request(app)
      .post('/api/auth/recuperar-contrasena')
      .send({ correo: usuario.correo });
    expect(solicitud.status).toBe(202);

    await vi.waitFor(() => {
      expect(correosEnviados()).toHaveLength(1);
    });

    const enlace = extraerEnlace(correosEnviados()[0].texto);
    expect(enlace).toMatch(/\/admin\/restablecer-contrasena#token=/);
    const token = enlace.split('#token=')[1];

    const validacion = await request(app)
      .post('/api/auth/restablecer-contrasena/validar')
      .send({ token });
    expect(validacion.status).toBe(200);
    expect(validacion.body).toEqual({ datos: { valido: true } });

    const contrasenaNueva = 'Exaltacion-Nueva-2026!';
    const restablecer = await request(app)
      .post('/api/auth/restablecer-contrasena')
      .send({ token, contrasenaNueva });
    expect(restablecer.status).toBe(204);

    // La cookie vieja deja de servir.
    expect((await request(app).get('/api/auth/yo').set('Cookie', cookieVieja)).status).toBe(401);

    // El enlace ya no sirve una segunda vez.
    const revalidar = await request(app)
      .post('/api/auth/restablecer-contrasena/validar')
      .send({ token });
    expect(revalidar.body).toEqual({ datos: { valido: false } });

    const segundoIntento = await request(app)
      .post('/api/auth/restablecer-contrasena')
      .send({ token, contrasenaNueva: 'OtraContrasena2026!' });
    expect(segundoIntento.status).toBe(400);
    expect(segundoIntento.body.error).toMatchObject({
      codigo: 'VALIDACION',
      detalles: [
        {
          campo: 'token',
          mensaje: 'El enlace no es válido o ya venció. Pide uno nuevo.',
        },
      ],
    });

    // Inicia sesión con la nueva contraseña.
    const loginNuevo = await request(app)
      .post('/api/auth/login')
      .send({ correo: usuario.correo, contrasena: contrasenaNueva });
    expect(loginNuevo.status).toBe(200);

    // Llega el correo de confirmación.
    await vi.waitFor(() => {
      expect(correosEnviados()).toHaveLength(2);
    });
    expect(correosEnviados()[1].asunto).toContain('Tu contraseña se cambió');

    // Bitácora sin el hash real.
    const { rows } = await consultar(
      `SELECT datos_anteriores, datos_nuevos
         FROM bitacora_cambio
        WHERE entidad = 'usuario' AND entidad_id = $1 AND accion = 'UPDATE'
        ORDER BY id DESC
        LIMIT 1`,
      [String(usuario.id)],
    );
    expect(rows[0].datos_anteriores).toEqual({ hash_contrasena: '[oculto]' });
    expect(rows[0].datos_nuevos).toEqual({ hash_contrasena: '[oculto]' });
  });

  it('rechaza un enlace vencido', async () => {
    const usuario = await crearUsuarioDePrueba({ rol: 'SECRETARIA' });

    await request(app).post('/api/auth/recuperar-contrasena').send({ correo: usuario.correo });
    await vi.waitFor(() => {
      expect(correosEnviados()).toHaveLength(1);
    });
    const token = extraerEnlace(correosEnviados()[0].texto).split('#token=')[1];

    await consultar(
      `UPDATE token_cuenta SET expira_en = now() - interval '1 minute' WHERE usuario_id = $1`,
      [usuario.id],
    );

    const validacion = await request(app)
      .post('/api/auth/restablecer-contrasena/validar')
      .send({ token });
    expect(validacion.body).toEqual({ datos: { valido: false } });

    const restablecer = await request(app)
      .post('/api/auth/restablecer-contrasena')
      .send({ token, contrasenaNueva: 'NuevaContrasena2026!' });
    expect(restablecer.status).toBe(400);
    expect(restablecer.body.error.detalles[0].campo).toBe('token');
  });

  it('aplica límite de 3 pedidos por hora por correo y 10 por IP', async () => {
    const correo = 'limite-correo@ejemplo.test';
    for (let i = 0; i < 3; i += 1) {
      const r = await request(app).post('/api/auth/recuperar-contrasena').send({ correo });
      expect(r.status).toBe(202);
    }

    const bloqueadoCorreo = await request(app)
      .post('/api/auth/recuperar-contrasena')
      .send({ correo });
    expect(bloqueadoCorreo.status).toBe(429);
    expect(Number(bloqueadoCorreo.headers['retry-after'])).toBeGreaterThan(0);

    // Con otros correos hasta completar los 10 por IP (ya van 3).
    for (let i = 0; i < 7; i += 1) {
      const r = await request(app)
        .post('/api/auth/recuperar-contrasena')
        .send({ correo: `otro-${i}@ejemplo.test` });
      expect(r.status).toBe(202);
    }

    const bloqueadoIp = await request(app)
      .post('/api/auth/recuperar-contrasena')
      .send({ correo: 'otro-extra@ejemplo.test' });
    expect(bloqueadoIp.status).toBe(429);
    expect(Number(bloqueadoIp.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('aplica límite de 20 intentos cada 15 minutos por IP en restablecer-contrasena', async () => {
    for (let i = 0; i < 20; i += 1) {
      const r = await request(app)
        .post('/api/auth/restablecer-contrasena')
        .send({ token: 'token-invalido', contrasenaNueva: 'ContrasenaValida123' });
      expect(r.status).toBe(400);
    }

    const bloqueado = await request(app)
      .post('/api/auth/restablecer-contrasena')
      .send({ token: 'token-invalido', contrasenaNueva: 'ContrasenaValida123' });
    expect(bloqueado.status).toBe(429);
    expect(Number(bloqueado.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('responde 503 SERVICIO_NO_DISPONIBLE cuando el correo está desactivado', async () => {
    const original = entornoConfig.obtenerEntorno();
    const espia = vi.spyOn(entornoConfig, 'obtenerEntorno').mockReturnValue({
      ...original,
      correo: { ...original.correo, transporte: 'desactivado' },
    });

    try {
      const res = await request(app)
        .post('/api/auth/recuperar-contrasena')
        .send({ correo: 'alguien@ejemplo.test' });
      expect(res.status).toBe(503);
      expect(res.body.error.codigo).toBe('SERVICIO_NO_DISPONIBLE');
    } finally {
      espia.mockRestore();
    }
  });

  it('anula el enlace pendiente si el usuario cambia su contraseña desde su sesión', async () => {
    const usuario = await crearUsuarioDePrueba({ rol: 'SECRETARIA' });
    const login = await request(app)
      .post('/api/auth/login')
      .send({ correo: usuario.correo, contrasena: usuario.contrasena });
    const cookie = login.headers['set-cookie'][0].split(';')[0];

    await request(app).post('/api/auth/recuperar-contrasena').send({ correo: usuario.correo });
    await vi.waitFor(() => {
      expect(correosEnviados()).toHaveLength(1);
    });
    const token = extraerEnlace(correosEnviados()[0].texto).split('#token=')[1];

    const cambio = await request(app)
      .post('/api/auth/cambiar-contrasena')
      .set('Cookie', cookie)
      .send({ contrasenaActual: usuario.contrasena, contrasenaNueva: 'MiNuevaClave2026!' });
    expect(cambio.status).toBe(204);

    const validar = await request(app)
      .post('/api/auth/restablecer-contrasena/validar')
      .send({ token });
    expect(validar.body).toEqual({ datos: { valido: false } });

    const restablecer = await request(app)
      .post('/api/auth/restablecer-contrasena')
      .send({ token, contrasenaNueva: 'OtraClave2026!' });
    expect(restablecer.status).toBe(400);
    expect(restablecer.body.error.detalles[0].campo).toBe('token');
  });

  it('rechaza validar y restablecer si la cuenta fue desactivada después de pedir el enlace', async () => {
    const usuario = await crearUsuarioDePrueba({ rol: 'SECRETARIA' });

    await request(app).post('/api/auth/recuperar-contrasena').send({ correo: usuario.correo });
    await vi.waitFor(() => {
      expect(correosEnviados()).toHaveLength(1);
    });
    const token = extraerEnlace(correosEnviados()[0].texto).split('#token=')[1];

    await consultar('UPDATE usuario SET activo = false WHERE id = $1', [usuario.id]);

    const validar = await request(app)
      .post('/api/auth/restablecer-contrasena/validar')
      .send({ token });
    expect(validar.status).toBe(200);
    expect(validar.body).toEqual({ datos: { valido: false } });

    const restablecer = await request(app)
      .post('/api/auth/restablecer-contrasena')
      .send({ token, contrasenaNueva: 'OtraClave2026!' });
    expect(restablecer.status).toBe(400);
    expect(restablecer.body.error.detalles[0]).toEqual({
      campo: 'token',
      mensaje: 'El enlace no es válido o ya venció. Pide uno nuevo.',
    });
  });
});
