// Servicio de envío de correos (nodemailer SMTP, archivo local, memoria para pruebas o desactivado).
// Un fallo de envío nunca registra el destinatario ni el contenido en los logs.
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import nodemailer from 'nodemailer';
import { obtenerEntorno } from '../config/entorno.js';
import { obtenerLogger } from '../config/logger.js';
import { ErrorApp } from '../errores/ErrorApp.js';

const buzonMemoria = [];
let transportadorSmtp;
let claveConfigSmtp;

export function correosEnviados() {
  return [...buzonMemoria];
}

export function limpiarCorreos() {
  buzonMemoria.length = 0;
}

function obtenerTransportadorSmtp(correo) {
  const { host, puerto, seguro, usuario, contrasena } = correo.smtp;
  const clave = JSON.stringify([host, puerto, seguro, usuario]);

  if (!transportadorSmtp || claveConfigSmtp !== clave) {
    transportadorSmtp = nodemailer.createTransport({
      host,
      port: puerto,
      secure: seguro,
      ...(usuario ? { auth: { user: usuario, pass: contrasena } } : {}),
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
    });
    claveConfigSmtp = clave;
  }

  return transportadorSmtp;
}

async function escribirCorreoEnArchivo(carpeta, registro) {
  await mkdir(carpeta, { recursive: true });
  const marca = registro.fecha.replace(/[:.]/g, '-');
  const nombre = `${marca}-${randomUUID().slice(0, 8)}.json`;
  await writeFile(join(carpeta, nombre), JSON.stringify(registro, null, 2), 'utf8');
}

export async function enviarCorreo({ para, asunto, texto, html, plantilla = 'general' }) {
  const { correo } = obtenerEntorno();

  if (correo.transporte === 'desactivado') {
    throw ErrorApp.servicioNoDisponible('El envío de correos no está configurado.');
  }

  const fecha = new Date().toISOString();

  try {
    if (correo.transporte === 'memoria') {
      buzonMemoria.push({ para, asunto, texto, html, fecha });
      return;
    }

    if (correo.transporte === 'archivo') {
      await escribirCorreoEnArchivo(correo.carpeta, { para, asunto, texto, html, fecha });
      return;
    }

    const transportador = obtenerTransportadorSmtp(correo);
    await transportador.sendMail({
      from: correo.remitente,
      to: para,
      subject: asunto,
      text: texto,
      html,
    });
  } catch (error) {
    obtenerLogger().error(
      { plantilla, motivo: error.code ?? error.message },
      'No se pudo enviar el correo',
    );
    throw ErrorApp.servicioNoDisponible(
      'No se pudo enviar el correo en este momento. Inténtalo más tarde.',
    );
  }
}
