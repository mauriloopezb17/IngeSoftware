// Helper para leer correos guardados por el transporte "archivo" durante las pruebas E2E.
import { readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect } from '@playwright/test';

export function carpetaCorreosE2E() {
  const puertoApi = process.env.E2E_PUERTO_API || '3000';
  return join(tmpdir(), `parroquia-e2e-correos-${puertoApi}`);
}

export async function esperarCorreo({ para, asunto }) {
  const carpeta = carpetaCorreosE2E();
  let encontrado = null;

  await expect
    .poll(
      () => {
        const archivos = readdirSync(carpeta).filter((f) => f.endsWith('.json'));
        for (const archivo of archivos.sort().reverse()) {
          const correo = JSON.parse(readFileSync(join(carpeta, archivo), 'utf8'));
          const coincidePara = !para || correo.para.toLowerCase() === para.toLowerCase();
          const coincideAsunto = !asunto || correo.asunto.includes(asunto);
          if (coincidePara && coincideAsunto) {
            encontrado = correo;
            return true;
          }
        }
        return false;
      },
      { timeout: 10_000, intervals: [150] },
    )
    .toBe(true);

  return encontrado;
}

export function extraerEnlace(correo) {
  const coincidencia = correo?.texto?.match(/https?:\/\/\S+/);
  if (!coincidencia) {
    throw new Error('No se encontró ningún enlace en el correo.');
  }
  return coincidencia[0];
}

export function extraerCodigo(correo) {
  const coincidencia = correo?.texto?.match(/\b(\d{6})\b/);
  if (!coincidencia) {
    throw new Error('No se encontró ningún código de 6 dígitos en el correo.');
  }
  return coincidencia[1];
}
