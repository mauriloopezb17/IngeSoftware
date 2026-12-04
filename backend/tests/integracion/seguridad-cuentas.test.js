// Casos de abuso de las cuentas: enlaces, códigos y cookies que no se pueden reutilizar ni cruzar.
// Solo cubre lo que no prueban tokens-cuenta, recuperacion-contrasena, invitacion-usuarios,
// verificacion-dos-pasos, dos-pasos-cuenta, cuenta y admin-documentacion.
import { randomUUID } from 'node:crypto';
import nodemailer from 'nodemailer';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import { cerrarPool, consultar } from '../../src/db/index.js';
import { cerrarRedis } from '../../src/db/redis.js';
import { correosEnviados, limpiarCorreos } from '../../src/services/correo.service.js';
import {
  PROPOSITOS_TOKEN,
  crearCodigo,
  crearEnlace,
  validarEnlace,
  verificarCodigo,
} from '../../src/services/tokensCuenta.service.js';
import { firmarToken } from '../../src/utils/sesion.js';
import { limpiarContadoresDeIntentos } from '../apoyo/limite.js';
import { crearPanel, sedePrincipal } from '../apoyo/panel.js';
import { crearUsuarioDePrueba } from '../apoyo/usuarios.js';

const app = createApp();
const panel = crearPanel(app);
const ROLES_SIN_ADMINISTRACION = ['PARROCO', 'SECRETARIA', 'MARKETING', 'COORDINADOR'];
const CLAVE_NUEVA = 'Clave-Nueva-Segura-2026!';

let sedeId;
const usuariosInvitados = [];

beforeAll(async () => {
  sedeId = (await sedePrincipal()).id;
  await panel.conSesion('admin', { rol: 'ADMINISTRADOR', sede: null });
  for (const rol of ROLES_SIN_ADMINISTRACION) {
    await panel.conSesion(rol, { rol });
  }
});

beforeEach(async () => {
  limpiarCorreos();
  await limpiarContadoresDeIntentos();
});

afterAll(async () => {
  limpiarCorreos();
  if (usuariosInvitados.length > 0) {
    await consultar(
      `DELETE FROM bitacora_cambio
        WHERE usuario_id = ANY($1) OR (entidad = 'usuario' AND entidad_id = ANY($1::text[]))`,
      [usuariosInvitados],
    );
    await consultar('DELETE FROM usuario WHERE id = ANY($1)', [usuariosInvitados]);
  }
  await limpiarContadoresDeIntentos();
  await panel.limpiar();
  await cerrarPool();
  await cerrarRedis();
});

function extraerCookie(res, nombre) {
  const lista = res.headers['set-cookie'] ?? [];
  return lista.find((c) => c.startsWith(`${nombre}=`))?.split(';')[0] ?? null;
}

function valorCookie(cookie) {
  return cookie.slice(cookie.indexOf('=') + 1);
}

function extraerToken(texto) {
  return texto.match(/#token=([A-Za-z0-9_-]+)/)?.[1] ?? null;
}

function extraerCodigo(texto) {
  return texto?.match(/\b(\d{6})\b/)?.[1] ?? null;
}

// Invita a una cuenta nueva desde el panel y devuelve { id, correo, correoEnviado }.
async function invitar(nombreCompleto = 'Invitado de prueba') {
  const correo = `seguridad-${randomUUID().slice(0, 8)}@parroquia.test`;
  const res = await panel.como('admin').post('/api/admin/usuarios', {
    nombreCompleto,
    correo,
    rol: 'SECRETARIA',
    sedeId,
    enviarInvitacion: true,
  });
  expect(res.status).toBe(201);
  usuariosInvitados.push(res.body.datos.id);
  const correoEnviado = correosEnviados().find((c) => c.para === correo);
  expect(correoEnviado).toBeDefined();
  return { id: res.body.datos.id, correo, correoEnviado };
}

// Usuario con verificación en dos pasos que ya pasó la contraseña: { usuario, cookieVerif, codigo }.
async function loginConCodigo(rol = 'SECRETARIA') {
  const usuario = await crearUsuarioDePrueba({
    rol,
    sede: rol === 'ADMINISTRADOR' ? null : undefined,
  });
  await consultar('UPDATE usuario SET dos_pasos = true WHERE id = $1', [usuario.id]);
  const res = await request(app)
    .post('/api/auth/login')
    .send({ correo: usuario.correo, contrasena: usuario.contrasena });
  expect(res.status).toBe(202);
  const correo = correosEnviados().find((c) => c.para === usuario.correo);
  return {
    usuario,
    cookieVerif: extraerCookie(res, 'parroquia_verificacion'),
    codigo: extraerCodigo(correo.texto),
  };
}

const ordenar = (respuestas) => respuestas.map((r) => r.status).sort();

describe('el mismo enlace o código en dos peticiones simultáneas', () => {
  it('restablecer la contraseña: solo una petición gana', async () => {
    const usuario = await crearUsuarioDePrueba({ rol: 'SECRETARIA' });
    const token = await crearEnlace(usuario.id, PROPOSITOS_TOKEN.RECUPERAR_CONTRASENA, 1800);

    const respuestas = await Promise.all([
      request(app)
        .post('/api/auth/restablecer-contrasena')
        .send({ token, contrasenaNueva: CLAVE_NUEVA }),
      request(app)
        .post('/api/auth/restablecer-contrasena')
        .send({ token, contrasenaNueva: 'Otra-Clave-Segura-2026!' }),
    ]);

    expect(ordenar(respuestas)).toEqual([204, 400]);
  });

  it('activar la cuenta por invitación: solo una petición abre sesión', async () => {
    const { correoEnviado } = await invitar();
    const token = extraerToken(correoEnviado.texto);

    const respuestas = await Promise.all([
      request(app).post('/api/auth/activar-cuenta').send({ token, contrasenaNueva: CLAVE_NUEVA }),
      request(app)
        .post('/api/auth/activar-cuenta')
        .send({ token, contrasenaNueva: 'Otra-Clave-Segura-2026!' }),
    ]);

    expect(ordenar(respuestas)).toEqual([200, 400]);
    expect(respuestas.filter((r) => extraerCookie(r, 'parroquia_sesion'))).toHaveLength(1);
  });

  it('el código de inicio de sesión: solo una petición abre sesión', async () => {
    const { cookieVerif, codigo } = await loginConCodigo();

    const respuestas = await Promise.all([
      request(app).post('/api/auth/login/verificar').set('Cookie', cookieVerif).send({ codigo }),
      request(app).post('/api/auth/login/verificar').set('Cookie', cookieVerif).send({ codigo }),
    ]);

    expect(ordenar(respuestas)).toEqual([200, 401]);
    expect(respuestas.filter((r) => extraerCookie(r, 'parroquia_sesion'))).toHaveLength(1);
  });
});

describe('enlaces y códigos que no se cruzan', () => {
  it('un enlace de invitación no sirve para restablecer la contraseña, ni al revés', async () => {
    const { id, correoEnviado } = await invitar();
    const invitacion = extraerToken(correoEnviado.texto);
    const recuperacion = await crearEnlace(id, PROPOSITOS_TOKEN.RECUPERAR_CONTRASENA, 1800);

    const validarCruzado = await request(app)
      .post('/api/auth/restablecer-contrasena/validar')
      .send({ token: invitacion });
    expect(validarCruzado.body.datos.valido).toBe(false);
    const restablecerCruzado = await request(app)
      .post('/api/auth/restablecer-contrasena')
      .send({ token: invitacion, contrasenaNueva: CLAVE_NUEVA });
    expect(restablecerCruzado.status).toBe(400);

    const activarValidarCruzado = await request(app)
      .post('/api/auth/activar-cuenta/validar')
      .send({ token: recuperacion });
    expect(activarValidarCruzado.body.datos.valido).toBe(false);
    const activarCruzado = await request(app)
      .post('/api/auth/activar-cuenta')
      .send({ token: recuperacion, contrasenaNueva: CLAVE_NUEVA });
    expect(activarCruzado.status).toBe(400);
    expect(extraerCookie(activarCruzado, 'parroquia_sesion')).toBeNull();

    // Los intentos cruzados no consumieron ninguno de los dos enlaces.
    expect(await validarEnlace(invitacion, PROPOSITOS_TOKEN.INVITACION)).toBe(true);
    expect(await validarEnlace(recuperacion, PROPOSITOS_TOKEN.RECUPERAR_CONTRASENA)).toBe(true);
  });

  it('el código para activar los dos pasos de una cuenta no sirve en otra', async () => {
    const duena = await panel.conSesion(`duena-${randomUUID()}`, { rol: 'SECRETARIA' });
    const nombreOtra = `otra-${randomUUID()}`;
    await panel.conSesion(nombreOtra, { rol: 'SECRETARIA' });
    const otra = panel.usuarios[nombreOtra];

    const codigoDuena = await crearCodigo(duena.id, PROPOSITOS_TOKEN.ACTIVAR_DOS_PASOS, 600);
    let codigoOtra = await crearCodigo(otra.id, PROPOSITOS_TOKEN.ACTIVAR_DOS_PASOS, 600);
    while (codigoOtra === codigoDuena) {
      codigoOtra = await crearCodigo(otra.id, PROPOSITOS_TOKEN.ACTIVAR_DOS_PASOS, 600);
    }

    const cruzado = await panel
      .como(nombreOtra)
      .post('/api/auth/dos-pasos/confirmar', { codigo: codigoDuena });
    expect(cruzado.status).toBe(400);
    const { rows } = await consultar('SELECT dos_pasos FROM usuario WHERE id = $1', [otra.id]);
    expect(rows[0].dos_pasos).toBe(false);

    // El código sigue siendo de su dueña y no se gastó.
    expect(await verificarCodigo(duena.id, PROPOSITOS_TOKEN.ACTIVAR_DOS_PASOS, codigoDuena)).toBe(
      true,
    );
  });
});

describe('cookies de verificación y de sesión', () => {
  it('la cookie de verificación no abre rutas del panel', async () => {
    const { cookieVerif } = await loginConCodigo('ADMINISTRADOR');
    const comoSesion = `parroquia_sesion=${valorCookie(cookieVerif)}`;

    for (const ruta of ['/api/auth/yo', '/api/admin/usuarios', '/api/admin/documentacion']) {
      const res = await request(app).get(ruta).set('Cookie', comoSesion);
      expect(res.status).toBe(401);
      const conSuNombre = await request(app).get(ruta).set('Cookie', cookieVerif);
      expect(conSuNombre.status).toBe(401);
    }
  });

  it('la cookie de sesión no verifica códigos', async () => {
    const { usuario, cookieVerif, codigo } = await loginConCodigo();
    const { token: sesion } = firmarToken({ id: usuario.id, rol: 'SECRETARIA', sede: null });

    const comoVerificacion = await request(app)
      .post('/api/auth/login/verificar')
      .set('Cookie', `parroquia_verificacion=${sesion}`)
      .send({ codigo });
    expect(comoVerificacion.status).toBe(401);

    const soloSesion = await request(app)
      .post('/api/auth/login/verificar')
      .set('Cookie', `parroquia_sesion=${sesion}`)
      .send({ codigo });
    expect(soloSesion.status).toBe(401);

    // El código no se gastó: con la cookie correcta todavía abre sesión.
    const correcta = await request(app)
      .post('/api/auth/login/verificar')
      .set('Cookie', cookieVerif)
      .send({ codigo });
    expect(correcta.status).toBe(200);
  });

  it('la cookie de verificación emitida antes de cambiar la contraseña no sirve', async () => {
    const { usuario, cookieVerif } = await loginConCodigo();

    const cambio = await panel
      .como('admin')
      .post(`/api/admin/usuarios/${usuario.id}/restablecer-contrasena`, {
        contrasenaNueva: CLAVE_NUEVA,
      });
    expect(cambio.status).toBe(204);

    // Un código vigente (el anterior se anuló con el cambio) tampoco sirve con la cookie vieja.
    const codigo = await crearCodigo(usuario.id, PROPOSITOS_TOKEN.CODIGO_INICIO_SESION, 600);
    const res = await request(app)
      .post('/api/auth/login/verificar')
      .set('Cookie', cookieVerif)
      .send({ codigo });
    expect(res.status).toBe(401);
    expect(extraerCookie(res, 'parroquia_sesion')).toBeNull();

    const reenvio = await request(app)
      .post('/api/auth/login/reenviar-codigo')
      .set('Cookie', cookieVerif);
    expect(reenvio.status).toBe(401);
  });
});

describe('recuperar la contraseña no revela cuentas', () => {
  it('responde igual con un correo registrado, inexistente, inactivo y con invitación pendiente', async () => {
    const activo = await crearUsuarioDePrueba({ rol: 'SECRETARIA' });
    const inactivo = await crearUsuarioDePrueba({ rol: 'SECRETARIA', activo: false });
    const pendiente = await invitar();
    limpiarCorreos();

    const respuestas = [];
    for (const correo of [
      activo.correo,
      `nadie-${randomUUID()}@parroquia.test`,
      inactivo.correo,
      pendiente.correo,
    ]) {
      respuestas.push(await request(app).post('/api/auth/recuperar-contrasena').send({ correo }));
    }

    for (const res of respuestas) {
      expect(res.status).toBe(202);
      expect(res.body).toEqual(respuestas[0].body);
      expect(res.headers['cache-control']).toBe(respuestas[0].headers['cache-control']);
      expect(res.headers['set-cookie']).toBeUndefined();
    }
    // Los envíos salen después de responder: se esperan para que no lleguen a otra prueba.
    await vi.waitFor(() => {
      const destinos = correosEnviados().map((c) => c.para);
      expect(destinos).toEqual(expect.arrayContaining([activo.correo, pendiente.correo]));
    });
  });
});

describe('solo el Administrador gestiona el acceso de las cuentas', () => {
  it.each(ROLES_SIN_ADMINISTRACION)(
    '%s recibe 403 al invitar, reenviar, enviar enlace y exigir dos pasos',
    async (rol) => {
      const destino = await crearUsuarioDePrueba({ rol: 'SECRETARIA' });
      const correo = `no-invitado-${randomUUID().slice(0, 8)}@parroquia.test`;
      const como = panel.como(rol);

      const respuestas = [
        await como.post('/api/admin/usuarios', {
          nombreCompleto: 'No invitado',
          correo,
          rol: 'SECRETARIA',
          sedeId,
          enviarInvitacion: true,
        }),
        await como.post(`/api/admin/usuarios/${destino.id}/reenviar-invitacion`),
        await como.post(`/api/admin/usuarios/${destino.id}/enviar-enlace-contrasena`),
        await como.patch(`/api/admin/usuarios/${destino.id}`, { dosPasosExigido: true }),
      ];

      for (const res of respuestas) {
        expect(res.status).toBe(403);
        expect(res.body.error.codigo).toBe('SIN_PERMISO');
      }
      expect(correosEnviados().filter((c) => [correo, destino.correo].includes(c.para))).toEqual(
        [],
      );
      const creado = await consultar('SELECT 1 FROM usuario WHERE correo = $1', [correo]);
      expect(creado.rows).toHaveLength(0);
      const { rows } = await consultar('SELECT dos_pasos_exigido FROM usuario WHERE id = $1', [
        destino.id,
      ]);
      expect(rows[0].dos_pasos_exigido).toBe(false);
    },
  );
});

describe('PATCH /api/auth/yo no cambia datos de acceso', () => {
  it('rechaza dosPasosExigido y no aplica nada si llega junto con un campo permitido', async () => {
    const nombre = `yo-${randomUUID()}`;
    const usuario = await panel.conSesion(nombre, { rol: 'SECRETARIA' });
    const antes = await consultar(
      `SELECT rol_id, correo, cargo, nombre_completo, dos_pasos, dos_pasos_exigido
         FROM usuario WHERE id = $1`,
      [usuario.id],
    );

    for (const cuerpo of [
      { dosPasosExigido: false },
      { dosPasosExigido: true },
      { dosPasos: true },
      { nombreCompleto: 'Nombre cambiado', rol: 'ADMINISTRADOR' },
      { nombreCompleto: 'Nombre cambiado', correo: 'otro@parroquia.test' },
      { nombreCompleto: 'Nombre cambiado', cargo: 'Párroco' },
      { nombreCompleto: 'Nombre cambiado', dosPasosExigido: false },
    ]) {
      const res = await panel.como(nombre).patch('/api/auth/yo', cuerpo);
      expect(res.status).toBe(400);
      expect(res.body.error.codigo).toBe('VALIDACION');
    }

    const despues = await consultar(
      `SELECT rol_id, correo, cargo, nombre_completo, dos_pasos, dos_pasos_exigido
         FROM usuario WHERE id = $1`,
      [usuario.id],
    );
    expect(despues.rows[0]).toEqual(antes.rows[0]);
  });
});

describe('el nombre de la cuenta en los correos', () => {
  it('un nombre con <script> llega escapado al HTML del correo', async () => {
    const { correoEnviado } = await invitar('<script>alert("x")</script> Pérez');

    expect(correoEnviado.html).not.toContain('<script>');
    expect(correoEnviado.html).toContain('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; Pérez');
  });

  it('un nombre con saltos de línea no agrega cabeceras al correo', async () => {
    const { correo, correoEnviado } = await invitar(
      'Ana\r\nBcc: espia@ejemplo.test\r\nSubject: Falso\nX-Inyectada: si',
    );

    expect(correoEnviado.para).toBe(correo);
    expect(correoEnviado.asunto).not.toMatch(/[\r\n]/);

    // Arma el mensaje tal como lo enviaría el transporte SMTP y revisa sus cabeceras.
    const armador = nodemailer.createTransport({ streamTransport: true, buffer: true });
    const { message, envelope } = await armador.sendMail({
      from: 'Parroquia <no-responder@parroquia.test>',
      to: correoEnviado.para,
      subject: correoEnviado.asunto,
      text: correoEnviado.texto,
      html: correoEnviado.html,
    });
    const crudo = message.toString('utf8');
    const cabeceras = crudo.slice(0, crudo.indexOf('\r\n\r\n'));

    expect(envelope.to).toEqual([correo]);
    expect(cabeceras).not.toMatch(/^(bcc|x-inyectada):/im);
    expect(cabeceras.match(/^subject:/gim)).toHaveLength(1);
    expect(cabeceras).not.toContain('espia@ejemplo.test');
  });
});
