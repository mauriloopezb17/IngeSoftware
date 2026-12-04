// Verifica que toda variable leída en src/config/entorno.js figure en README.md y backend/.env.example.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const RUTA_ENTORNO = new URL('../../src/config/entorno.js', import.meta.url);
const RUTA_ENV_EJEMPLO = new URL('../../.env.example', import.meta.url);
const RUTA_README = new URL('../../../README.md', import.meta.url);

function extraerVariablesEntorno() {
  const codigo = readFileSync(RUTA_ENTORNO, 'utf8');
  const bloque = codigo.match(
    /const esquemaEntorno = z\s*\.object\(\{([\s\S]*?)\r?\n {2}\}\)\r?\n {2}\.superRefine/,
  );
  expect(bloque, 'No se encontró esquemaEntorno en src/config/entorno.js').not.toBeNull();

  return [...bloque[1].matchAll(/^\s{4}([A-Z0-9_]+):/gm)].map((m) => m[1]).sort();
}

function extraerVariablesEnvEjemplo() {
  const contenido = readFileSync(RUTA_ENV_EJEMPLO, 'utf8');
  const nombres = new Set();

  for (const linea of contenido.split(/\r?\n/)) {
    const match = linea.match(/^(?:#\s*)?([A-Z][A-Z0-9_]+)=/);
    if (match) nombres.add(match[1]);
  }

  return [...nombres].sort();
}

function extraerVariablesReadmeBackend() {
  const readme = readFileSync(RUTA_README, 'utf8');
  const seccion = readme.match(/#### Backend \(`backend\/\.env`\)([\s\S]*?)#### Frontend/);
  expect(seccion, 'No se encontró la tabla de variables del backend en README.md').not.toBeNull();

  const nombres = new Set();
  for (const linea of seccion[1].split(/\r?\n/)) {
    const match = linea.match(/^\|\s*`([A-Z][A-Z0-9_]+)`\s*\|/);
    if (match) nombres.add(match[1]);
  }

  return [...nombres].sort();
}

describe('variables de entorno documentadas', () => {
  it('README.md y backend/.env.example listan exactamente las mismas variables que config/entorno.js', () => {
    const deEntorno = extraerVariablesEntorno();
    const deEjemplo = extraerVariablesEnvEjemplo();
    const deReadme = extraerVariablesReadmeBackend();

    expect(deEntorno.length).toBeGreaterThan(20);
    expect(deEjemplo).toEqual(deEntorno);
    expect(deReadme).toEqual(deEntorno);
  });
});
