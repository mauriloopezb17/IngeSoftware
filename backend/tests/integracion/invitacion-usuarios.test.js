// Pruebas de integración de invitación por correo, activación de cuenta y gestión de acceso.
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import * as entornoConfig from '../../src/config/entorno.js';
import { cerrarPool, consultar } from '../../src/db/index.js';
import { cerrarRedis } from '../../src/db/redis.js';
import { correosEnviados, limpiarCorreos } from '../../src/services/correo.service.js';
import { limpiarContadoresDeIntentos } from '../apoyo/limite.js';
import { SEDE_PRINCIPAL, borrarUsuariosDePrueba, crearUsuarioDePrueba } from '../apoyo/usuarios.js';

const app = createApp();

let cookieAdmin;
let cookieSecretaria;
let sedeId;
const usuariosCreados = [];

function extraerToken(texto) {
  const match = texto.match(/#token=([A-Za-z0-9_-]+)/);
  return match?.[1] ?? null;
}

beforeAll(async () => {
  await limpiarContadoresDeIntentos();
  limpiarCorreos();
  const { rows } = await consultar('SELECT id FROM sede WHERE slug = $1', [SEDE_PRINCIPAL]);
  sedeId = rows[0].id;

  const admin = await crearUsuarioDePrueba({ rol: 'ADMINISTRADOR', sede: null });
  const sec = await crearUsuarioDePrueba({ rol: 'SECRETARIA' });

  const rAdmin = await request(app)
    .post('/api/auth/login')
    .send({ correo: admin.correo, contrasena: admin.contrasena });
  cookieAdmin = rAdmin.headers['set-cookie'][0].split(';')[0];

  const rSec = await request(app)
    .post('/api/auth/login')
    .send({ correo: sec.correo, contrasena: sec.contrasena });
  cookieSecretaria = rSec.headers['set-cookie'][0].split(';')[0];
});

afterEach(() => {
  vi.restoreAllMocks();
  limpiarCorreos();
});

afterAll(async () => {
  if (usuariosCreados.length > 0) {
    await consultar(
      "DELETE FROM bitacora_cambio WHERE entidad = 'usuario' AND entidad_id = ANY($1::text[])",
      [usuariosCreados.map(String)],
    );
    await consultar('DELETE FROM bitacora_cambio WHERE usuario_id = ANY($1)', [usuariosCreados]);
    await consultar('DELETE FROM usuario WHERE id = ANY($1)', [usuariosCreados]);
  }
  await limpiarContadoresDeIntentos();
  await borrarUsuariosDePrueba();
  await cerrarPool();
  await cerrarRedis();
});

describe('Invitación por correo y activación de cuenta', () => {
  it('valida que se envíe contraseña o enviarInvitacion (no ambos ni ninguno, ni inactivo)', async () => {
    const sufijo = randomUUID().slice(0, 8);
    const sinModo = await request(app)
      .post('/api/admin/usuarios')
      .set('Cookie', cookieAdmin)
      .send({
        nombreCompleto: 'Sin Modo',
        correo: `sin-modo-${sufijo}@parroquia.test`,
        rol: 'SECRETARIA',
        sedeId,
      });
    expect(sinModo.status).toBe(400);

    const ambos = await request(app)
      .post('/api/admin/usuarios')
      .set('Cookie', cookieAdmin)
      .send({
        nombreCompleto: 'Ambos Modos',
        correo: `ambos-${sufijo}@parroquia.test`,
        rol: 'SECRETARIA',
        sedeId,
        contrasena: 'Clave-Segura-2026!',
        enviarInvitacion: true,
      });
    expect(ambos.status).toBe(400);

    const inactivo = await request(app)
      .post('/api/admin/usuarios')
      .set('Cookie', cookieAdmin)
      .send({
        nombreCompleto: 'Inactivo',
        correo: `inactivo-${sufijo}@parroquia.test`,
        rol: 'SECRETARIA',
        sedeId,
        enviarInvitacion: true,
        activo: false,
      });
    expect(inactivo.status).toBe(400);
  });

  it('invita por correo, valida el enlace, activa la cuenta abriendo sesión y no permite reusarlo', async () => {
    const sufijo = randomUUID().slice(0, 8);
    const correo = `invitado-${sufijo}@parroquia.test`;

    const creado = await request(app)
      .post('/api/admin/usuarios')
      .set('Cookie', cookieAdmin)
      .send({
        nombreCompleto: `Invitado ${sufijo}`,
        correo,
        cargo: 'Catequista',
        rol: 'MARKETING',
        sedeId,
        enviarInvitacion: true,
      });

    expect(creado.status).toBe(201);
    const id = creado.body.datos.id;
    usuariosCreados.push(id);
    expect(creado.body.datos.estadoAcceso).toBe('INVITACION_PENDIENTE');
    expect(creado.body.datos.dosPasos).toEqual({ activa: false, exigida: false });

    const enviados = correosEnviados();
    expect(enviados).toHaveLength(1);
    expect(enviados[0].para).toBe(correo);
    expect(enviados[0].html).toContain('Elegir mi contraseña');
    const token = extraerToken(enviados[0].texto);
    expect(token).toBeTruthy();

    // Validar enlace sin consumirlo.
    const valOk = await request(app).post('/api/auth/activar-cuenta/validar').send({ token });
    expect(valOk.status).toBe(200);
    expect(valOk.body.datos.valido).toBe(true);

    // Activar cuenta -> 200 con cookie de sesión y objeto de sesión.
    const activar = await request(app).post('/api/auth/activar-cuenta').send({
      token,
      contrasenaNueva: 'Clave-Elegida-2026!',
    });
    expect(activar.status).toBe(200);
    expect(activar.headers['set-cookie']?.[0]).toContain('parroquia_sesion=');
    expect(activar.body.datos.correo).toBe(correo);

    // El enlace ya no se puede reutilizar.
    const reuso = await request(app).post('/api/auth/activar-cuenta').send({
      token,
      contrasenaNueva: 'Otra-Clave-2026!',
    });
    expect(reuso.status).toBe(400);
    expect(reuso.body.error.detalles[0].campo).toBe('token');

    // Estado en el listado ahora es ACTIVA.
    const detalle = await request(app).get(`/api/admin/usuarios/${id}`).set('Cookie', cookieAdmin);
    expect(detalle.status).toBe(200);
    expect(detalle.body.datos.estadoAcceso).toBe('ACTIVA');

    // Reenviar invitación sobre cuenta ya activada -> 409.
    const reenviarActiva = await request(app)
      .post(`/api/admin/usuarios/${id}/reenviar-invitacion`)
      .set('Cookie', cookieAdmin);
    expect(reenviarActiva.status).toBe(409);
  });

  it('detecta invitación vencida, filtra por estadoAcceso y reenvía anulando el enlace anterior', async () => {
    const sufijo = randomUUID().slice(0, 8);
    const correo = `vencida-${sufijo}@parroquia.test`;

    const creado = await request(app)
      .post('/api/admin/usuarios')
      .set('Cookie', cookieAdmin)
      .send({
        nombreCompleto: `Vencida ${sufijo}`,
        correo,
        rol: 'SECRETARIA',
        sedeId,
        enviarInvitacion: true,
      });
    expect(creado.status).toBe(201);
    const id = creado.body.datos.id;
    usuariosCreados.push(id);

    const token1 = extraerToken(correosEnviados()[0].texto);

    // Vencer el enlace manualmente.
    await consultar(
      "UPDATE token_cuenta SET expira_en = now() - interval '1 hour' WHERE usuario_id = $1",
      [id],
    );

    const porEstado = await request(app)
      .get(`/api/admin/usuarios?estadoAcceso=INVITACION_VENCIDA&buscar=${sufijo}`)
      .set('Cookie', cookieAdmin);
    expect(porEstado.status).toBe(200);
    expect(porEstado.body.datos.map((u) => u.id)).toEqual([id]);
    expect(porEstado.body.datos[0].estadoAcceso).toBe('INVITACION_VENCIDA');

    const valVencido = await request(app)
      .post('/api/auth/activar-cuenta/validar')
      .send({ token: token1 });
    expect(valVencido.body.datos.valido).toBe(false);

    // Reenviar invitación -> anula el anterior y vuelve a INVITACION_PENDIENTE.
    limpiarCorreos();
    const reenviar = await request(app)
      .post(`/api/admin/usuarios/${id}/reenviar-invitacion`)
      .set('Cookie', cookieAdmin);
    expect(reenviar.status).toBe(204);
    const token2 = extraerToken(correosEnviados()[0].texto);
    expect(token2).toBeTruthy();
    expect(token2).not.toBe(token1);

    const detalle = await request(app).get(`/api/admin/usuarios/${id}`).set('Cookie', cookieAdmin);
    expect(detalle.body.datos.estadoAcceso).toBe('INVITACION_PENDIENTE');
  });

  it('sin correo configurado responde 503 sin crear cuenta y bloquea exigir dos pasos (409)', async () => {
    const sufijo = randomUUID().slice(0, 8);
    const correoNoCreado = `nocreado-${sufijo}@parroquia.test`;

    // Crear un usuario normal primero para probar dosPasosExigido.
    const normal = await request(app)
      .post('/api/admin/usuarios')
      .set('Cookie', cookieAdmin)
      .send({
        nombreCompleto: `Normal ${sufijo}`,
        correo: `normal-${sufijo}@parroquia.test`,
        rol: 'SECRETARIA',
        sedeId,
        contrasena: 'Clave-Segura-2026!',
      });
    expect(normal.status).toBe(201);
    const normalId = normal.body.datos.id;
    usuariosCreados.push(normalId);

    // Con correo habilitado sí deja exigir dos pasos.
    const exigirOk = await request(app)
      .patch(`/api/admin/usuarios/${normalId}`)
      .set('Cookie', cookieAdmin)
      .send({ dosPasosExigido: true });
    expect(exigirOk.status).toBe(200);
    expect(exigirOk.body.datos.dosPasos.exigida).toBe(true);

    // Desactivar correo.
    const original = entornoConfig.obtenerEntorno();
    const espia = vi.spyOn(entornoConfig, 'obtenerEntorno').mockReturnValue({
      ...original,
      correo: { ...original.correo, transporte: 'desactivado' },
    });

    try {
      const config = await request(app)
        .get('/api/admin/usuarios/configuracion')
        .set('Cookie', cookieAdmin);
      expect(config.status).toBe(200);
      expect(config.body.datos.correoHabilitado).toBe(false);

      const intentoInvitar = await request(app)
        .post('/api/admin/usuarios')
        .set('Cookie', cookieAdmin)
        .send({
          nombreCompleto: 'No Creado',
          correo: correoNoCreado,
          rol: 'SECRETARIA',
          sedeId,
          enviarInvitacion: true,
        });
      expect(intentoInvitar.status).toBe(503);

      const { rows } = await consultar('SELECT id FROM usuario WHERE correo = $1', [
        correoNoCreado,
      ]);
      expect(rows).toHaveLength(0);

      // Exigir dos pasos sin correo -> 409, pero quitar exigencia -> 200.
      const exigirSinCorreo = await request(app)
        .patch(`/api/admin/usuarios/${normalId}`)
        .set('Cookie', cookieAdmin)
        .send({ dosPasosExigido: true });
      expect(exigirSinCorreo.status).toBe(409);

      const quitarSinCorreo = await request(app)
        .patch(`/api/admin/usuarios/${normalId}`)
        .set('Cookie', cookieAdmin)
        .send({ dosPasosExigido: false });
      expect(quitarSinCorreo.status).toBe(200);
      expect(quitarSinCorreo.body.datos.dosPasos.exigida).toBe(false);
    } finally {
      espia.mockRestore();
    }
  });

  it('enviar-enlace-contrasena respeta permisos (solo Admin) y límite de 3 por hora', async () => {
    const sufijo = randomUUID().slice(0, 8);
    const creado = await request(app)
      .post('/api/admin/usuarios')
      .set('Cookie', cookieAdmin)
      .send({
        nombreCompleto: `Enlace ${sufijo}`,
        correo: `enlace-${sufijo}@parroquia.test`,
        rol: 'SECRETARIA',
        sedeId,
        contrasena: 'Clave-Segura-2026!',
      });
    const id = creado.body.datos.id;
    usuariosCreados.push(id);

    const sec = await request(app)
      .post(`/api/admin/usuarios/${id}/enviar-enlace-contrasena`)
      .set('Cookie', cookieSecretaria);
    expect(sec.status).toBe(403);

    for (let i = 0; i < 3; i++) {
      const ok = await request(app)
        .post(`/api/admin/usuarios/${id}/enviar-enlace-contrasena`)
        .set('Cookie', cookieAdmin);
      expect(ok.status).toBe(204);
    }
    expect(correosEnviados()).toHaveLength(3);

    const cuarto = await request(app)
      .post(`/api/admin/usuarios/${id}/enviar-enlace-contrasena`)
      .set('Cookie', cookieAdmin);
    expect(cuarto.status).toBe(429);
    expect(cuarto.headers['retry-after']).toBeDefined();
  });
});
