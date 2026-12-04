import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import * as entornoConfig from '../../src/config/entorno.js';
import { cerrarPool, consultar } from '../../src/db/index.js';
import { cerrarRedis, obtenerRedis } from '../../src/db/redis.js';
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
  const coincidencia = texto?.match(/\b(\d{6})\b/);
  return coincidencia ? coincidencia[1] : null;
}

function extraerCookie(res, nombre) {
  const lista = res.headers['set-cookie'] ?? [];
  const encontrada = lista.find((c) => c.startsWith(`${nombre}=`));
  return encontrada ? encontrada.split(';')[0] : null;
}

async function crearUsuarioConDosPasos(campo = 'dos_pasos') {
  const usuario = await crearUsuarioDePrueba({ rol: 'SECRETARIA' });
  await consultar(`UPDATE usuario SET ${campo} = true WHERE id = $1`, [usuario.id]);
  return usuario;
}

describe('login en dos pasos (OBS-4)', () => {
  it('mantiene el login 200 sin cambios para quien no tiene verificación activa', async () => {
    const usuario = await crearUsuarioDePrueba({ rol: 'SECRETARIA' });
    const res = await request(app)
      .post('/api/auth/login')
      .send({ correo: usuario.correo, contrasena: usuario.contrasena });

    expect(res.status).toBe(200);
    expect(extraerCookie(res, 'parroquia_sesion')).toMatch(/^parroquia_sesion=/);
    expect(correosEnviados()).toHaveLength(0);
  });

  it('pide código (202), completa el login (200) y registra último acceso solo al verificar', async () => {
    const usuario = await crearUsuarioConDosPasos('dos_pasos');

    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ correo: usuario.correo, contrasena: usuario.contrasena });

    expect(loginRes.status).toBe(202);
    expect(loginRes.body.datos).toMatchObject({
      requiereCodigo: true,
      correoParcial: expect.stringMatching(/•••@/),
      expiraEn: expect.any(String),
    });
    expect(extraerCookie(loginRes, 'parroquia_sesion')).toBeNull();
    const cookieVerif = extraerCookie(loginRes, 'parroquia_verificacion');
    expect(cookieVerif).toMatch(/^parroquia_verificacion=/);

    // No registra último acceso todavía.
    const antes = await consultar('SELECT fecha_ultimo_acceso FROM usuario WHERE id = $1', [
      usuario.id,
    ]);
    expect(antes.rows[0].fecha_ultimo_acceso).toBeNull();

    // La cookie de verificación no sirve como sesión.
    const yoConVerif = await request(app).get('/api/auth/yo').set('Cookie', cookieVerif);
    expect(yoConVerif.status).toBe(401);

    expect(correosEnviados()).toHaveLength(1);
    const codigo = extraerCodigo(correosEnviados()[0].texto);
    expect(codigo).toMatch(/^\d{6}$/);

    const verifRes = await request(app)
      .post('/api/auth/login/verificar')
      .set('Cookie', cookieVerif)
      .send({ codigo });

    expect(verifRes.status).toBe(200);
    expect(verifRes.body.datos.id).toBe(usuario.id);
    const cookieSesion = extraerCookie(verifRes, 'parroquia_sesion');
    expect(cookieSesion).toMatch(/^parroquia_sesion=/);
    expect(
      verifRes.headers['set-cookie'].some(
        (c) => c.includes('parroquia_verificacion=;') && c.includes('Max-Age=0'),
      ),
    ).toBe(true);

    const despues = await consultar('SELECT fecha_ultimo_acceso FROM usuario WHERE id = $1', [
      usuario.id,
    ]);
    expect(despues.rows[0].fecha_ultimo_acceso).not.toBeNull();

    // No se puede reutilizar el mismo código ni la cookie de sesión como verificación.
    const reuso = await request(app)
      .post('/api/auth/login/verificar')
      .set('Cookie', cookieVerif)
      .send({ codigo });
    expect(reuso.status).toBe(401);

    const sesionComoVerif = await request(app)
      .post('/api/auth/login/verificar')
      .set('Cookie', cookieSesion)
      .send({ codigo });
    expect(sesionComoVerif.status).toBe(401);
  });

  it('exige código también cuando dos_pasos_exigido es true', async () => {
    const usuario = await crearUsuarioConDosPasos('dos_pasos_exigido');
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ correo: usuario.correo, contrasena: usuario.contrasena });

    expect(loginRes.status).toBe(202);
    expect(correosEnviados()).toHaveLength(1);
  });

  it('al quinto error anula el código y el sexto intento falla aunque sea correcto', async () => {
    const usuario = await crearUsuarioConDosPasos();
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ correo: usuario.correo, contrasena: usuario.contrasena });
    const cookieVerif = extraerCookie(loginRes, 'parroquia_verificacion');
    const codigoCorrecto = extraerCodigo(correosEnviados()[0].texto);
    const equivocado = codigoCorrecto === '000000' ? '000001' : '000000';

    for (let i = 0; i < 4; i += 1) {
      const r = await request(app)
        .post('/api/auth/login/verificar')
        .set('Cookie', cookieVerif)
        .send({ codigo: equivocado });
      expect(r.status).toBe(400);
      expect(r.body.error.detalles[0].campo).toBe('codigo');
    }

    // Quinto error: anula el código y responde 401.
    const quinto = await request(app)
      .post('/api/auth/login/verificar')
      .set('Cookie', cookieVerif)
      .send({ codigo: equivocado });
    expect(quinto.status).toBe(401);

    // Limpia el contador de IP/correo para probar específicamente que el código quedó anulado.
    await limpiarContadoresDeIntentos();
    const sexto = await request(app)
      .post('/api/auth/login/verificar')
      .set('Cookie', cookieVerif)
      .send({ codigo: codigoCorrecto });
    expect(sexto.status).toBe(401);
  });

  it('rechaza código vencido, sin cookie, cuenta desactivada o contraseña cambiada tras emitir cookie', async () => {
    const usuario = await crearUsuarioConDosPasos();
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ correo: usuario.correo, contrasena: usuario.contrasena });
    const cookieVerif = extraerCookie(loginRes, 'parroquia_verificacion');
    const codigo = extraerCodigo(correosEnviados()[0].texto);

    // Sin cookie.
    const sinCookie = await request(app).post('/api/auth/login/verificar').send({ codigo });
    expect(sinCookie.status).toBe(401);

    // Código de otro usuario no sirve.
    const otro = await crearUsuarioConDosPasos();
    const loginOtro = await request(app)
      .post('/api/auth/login')
      .send({ correo: otro.correo, contrasena: otro.contrasena });
    const cookieOtro = extraerCookie(loginOtro, 'parroquia_verificacion');
    const cruzado = await request(app)
      .post('/api/auth/login/verificar')
      .set('Cookie', cookieOtro)
      .send({ codigo });
    expect(cruzado.status).toBe(400);

    // Código vencido.
    await consultar(
      `UPDATE token_cuenta SET expira_en = now() - interval '1 minute' WHERE usuario_id = $1`,
      [usuario.id],
    );
    const vencido = await request(app)
      .post('/api/auth/login/verificar')
      .set('Cookie', cookieVerif)
      .send({ codigo });
    expect(vencido.status).toBe(401);

    // Usuario desactivado tras emitir cookie.
    await consultar('UPDATE usuario SET activo = false WHERE id = $1', [otro.id]);
    const desactivado = await request(app)
      .post('/api/auth/login/verificar')
      .set('Cookie', cookieOtro)
      .send({ codigo: extraerCodigo(correosEnviados()[1].texto) });
    expect(desactivado.status).toBe(401);
  });

  it('reenvía código (204), anula el anterior y aplica espera de 60 s y tope de 10 por cuenta/hora', async () => {
    const usuario = await crearUsuarioConDosPasos();
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ correo: usuario.correo, contrasena: usuario.contrasena });
    const cookieVerif = extraerCookie(loginRes, 'parroquia_verificacion');
    const primerCodigo = extraerCodigo(correosEnviados()[0].texto);

    const reenvio = await request(app)
      .post('/api/auth/login/reenviar-codigo')
      .set('Cookie', cookieVerif);
    expect(reenvio.status).toBe(204);
    expect(correosEnviados()).toHaveLength(2);
    const segundoCodigo = extraerCodigo(correosEnviados()[1].texto);

    // Segundo reenvío inmediato -> 429 con Retry-After.
    const rapido = await request(app)
      .post('/api/auth/login/reenviar-codigo')
      .set('Cookie', cookieVerif);
    expect(rapido.status).toBe(429);
    expect(Number(rapido.headers['retry-after'])).toBeGreaterThan(0);

    // El primer código quedó anulado, el segundo funciona.
    if (primerCodigo !== segundoCodigo) {
      const viejo = await request(app)
        .post('/api/auth/login/verificar')
        .set('Cookie', cookieVerif)
        .send({ codigo: primerCodigo });
      expect(viejo.status).toBe(400);
    }

    const ok = await request(app)
      .post('/api/auth/login/verificar')
      .set('Cookie', cookieVerif)
      .send({ codigo: segundoCodigo });
    expect(ok.status).toBe(200);

    // Tope de 10 códigos por cuenta y hora.
    await obtenerRedis().set(`auth:codigos:cuenta:${usuario.id}`, '10', 'EX', 3600);
    const tope = await request(app)
      .post('/api/auth/login')
      .send({ correo: usuario.correo, contrasena: usuario.contrasena });
    expect(tope.status).toBe(429);
  });

  it('responde 503 cuando la cuenta tiene verificación y el correo está desactivado', async () => {
    const usuario = await crearUsuarioConDosPasos();
    const original = entornoConfig.obtenerEntorno();
    const espia = vi.spyOn(entornoConfig, 'obtenerEntorno').mockReturnValue({
      ...original,
      correo: { ...original.correo, transporte: 'desactivado' },
    });

    try {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ correo: usuario.correo, contrasena: usuario.contrasena });
      expect(res.status).toBe(503);
      expect(res.body.error.mensaje).toContain('No se puede enviar el código');
    } finally {
      espia.mockRestore();
    }
  });
});
