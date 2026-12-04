import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const estado = vi.hoisted(() => ({
  entorno: null,
  sendMail: vi.fn(),
  erroresLog: [],
}));

vi.mock('../../src/config/entorno.js', async (importOriginal) => {
  const original = await importOriginal();
  return { ...original, obtenerEntorno: () => estado.entorno };
});

vi.mock('../../src/config/logger.js', () => ({
  obtenerLogger: () => ({
    error: (datos, mensaje) => estado.erroresLog.push({ datos, mensaje }),
  }),
}));

vi.mock('nodemailer', () => ({
  default: {
    createTransport: () => ({
      sendMail: estado.sendMail,
    }),
  },
}));

const { validarEntorno } = await import('../../src/config/entorno.js');
const { correosEnviados, enviarCorreo, limpiarCorreos } =
  await import('../../src/services/correo.service.js');

const BASE = {
  DATABASE_URL: 'postgres://usuario:clave@localhost:5432/db_portal_cms',
  REDIS_URL: 'redis://localhost:6379',
  JWT_SECRET: 'secreto-de-prueba-0123456789abcdef',
};

describe('servicio de correo', () => {
  beforeEach(() => {
    limpiarCorreos();
    estado.erroresLog.length = 0;
    estado.sendMail.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('guarda correos en memoria y permite limpiarlos', async () => {
    estado.entorno = validarEntorno({ ...BASE, NODE_ENV: 'test', CORREO_TRANSPORTE: 'memoria' });

    await enviarCorreo({
      para: 'persona@ejemplo.test',
      asunto: 'Asunto de prueba',
      texto: 'Hola',
      html: '<p>Hola</p>',
      plantilla: 'recuperarContrasena',
    });

    expect(correosEnviados()).toHaveLength(1);
    expect(correosEnviados()[0]).toMatchObject({
      para: 'persona@ejemplo.test',
      asunto: 'Asunto de prueba',
      texto: 'Hola',
      html: '<p>Hola</p>',
    });

    limpiarCorreos();
    expect(correosEnviados()).toEqual([]);
  });

  it('escribe un archivo JSON por correo con transporte archivo', async () => {
    const carpeta = mkdtempSync(join(tmpdir(), 'parroquia-correo-'));
    try {
      estado.entorno = validarEntorno({
        ...BASE,
        CORREO_TRANSPORTE: 'archivo',
        CORREO_CARPETA: carpeta,
      });

      await enviarCorreo({
        para: 'persona@ejemplo.test',
        asunto: 'Prueba archivo',
        texto: 'Contenido',
        html: '<p>Contenido</p>',
      });

      const archivos = readdirSync(carpeta);
      expect(archivos).toHaveLength(1);
      const contenido = JSON.parse(readFileSync(join(carpeta, archivos[0]), 'utf8'));
      expect(contenido).toMatchObject({
        para: 'persona@ejemplo.test',
        asunto: 'Prueba archivo',
        texto: 'Contenido',
        html: '<p>Contenido</p>',
      });
      expect(typeof contenido.fecha).toBe('string');
    } finally {
      rmSync(carpeta, { recursive: true, force: true });
    }
  });

  it('lanza 503 SERVICIO_NO_DISPONIBLE cuando está desactivado', async () => {
    estado.entorno = validarEntorno({ ...BASE, CORREO_TRANSPORTE: 'desactivado' });

    await expect(
      enviarCorreo({
        para: 'persona@ejemplo.test',
        asunto: 'Prueba',
        texto: 'Hola',
        html: '<p>Hola</p>',
      }),
    ).rejects.toMatchObject({
      codigo: 'SERVICIO_NO_DISPONIBLE',
      estado: 503,
      message: 'El envío de correos no está configurado.',
    });
  });

  it('envía por smtp y registra errores sin destinatario ni contenido', async () => {
    estado.entorno = validarEntorno({
      ...BASE,
      CORREO_TRANSPORTE: 'smtp',
      SMTP_HOST: 'localhost',
      SMTP_PUERTO: '1025',
      CORREO_REMITENTE: 'Parroquia <no-responder@parroquia.test>',
    });

    estado.sendMail.mockRejectedValueOnce(
      Object.assign(new Error('ECONNREFUSED'), { code: 'ECONNREFUSED' }),
    );

    await expect(
      enviarCorreo({
        para: 'secreto@ejemplo.test',
        asunto: 'Asunto confidencial',
        texto: 'Enlace secreto https://ejemplo.test/#token=123',
        html: '<p>Enlace secreto</p>',
        plantilla: 'recuperarContrasena',
      }),
    ).rejects.toMatchObject({
      codigo: 'SERVICIO_NO_DISPONIBLE',
      estado: 503,
    });

    expect(estado.erroresLog).toEqual([
      {
        datos: { plantilla: 'recuperarContrasena', motivo: 'ECONNREFUSED' },
        mensaje: 'No se pudo enviar el correo',
      },
    ]);
  });
});
