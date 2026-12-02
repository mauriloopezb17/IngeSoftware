// Cobertura entre las rutas reales de Express y docs/api/swagger.yaml.
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { extraerRutasDeApp, instalarRastreadorRutas } from './apoyo/rutasExpress.js';

instalarRastreadorRutas();

const { createApp } = await import('../../src/app.js');

const RUTA_SWAGGER = new URL('../../../docs/api/swagger.yaml', import.meta.url);
const METODOS_OPERACION = ['get', 'post', 'put', 'patch', 'delete', 'options', 'head'];

const ARCHIVOS_PENDIENTES = [
  {
    nombre: 'panel-contenido.js',
    url: new URL('./pendientes/panel-contenido.js', import.meta.url),
  },
  {
    nombre: 'panel-administracion.js',
    url: new URL('./pendientes/panel-administracion.js', import.meta.url),
  },
  { nombre: 'panel-usuarios.js', url: new URL('./pendientes/panel-usuarios.js', import.meta.url) },
];

async function cargarPendientes() {
  const porArchivo = [];
  for (const archivo of ARCHIVOS_PENDIENTES) {
    if (!existsSync(archivo.url)) continue;
    const modulo = await import(archivo.url.href);
    porArchivo.push({ nombre: archivo.nombre, rutas: modulo.default ?? [] });
  }
  return porArchivo;
}

describe('cobertura de rutas entre Express y swagger.yaml', () => {
  it('todas las rutas de Express están documentadas (o en pendientes) y el Swagger no documenta rutas inexistentes', async () => {
    const app = createApp();
    const rutasExpress = new Set(extraerRutasDeApp(app).map((r) => `${r.metodo} ${r.ruta}`));

    const swagger = parse(readFileSync(RUTA_SWAGGER, 'utf8'));
    const rutasSwagger = new Set();
    for (const [ruta, pathItem] of Object.entries(swagger.paths ?? {})) {
      if (!pathItem || typeof pathItem !== 'object') continue;
      for (const metodo of METODOS_OPERACION) {
        if (pathItem[metodo]) {
          rutasSwagger.add(`${metodo.toUpperCase()} ${ruta}`);
        }
      }
    }

    const listasPendientes = await cargarPendientes();
    const rutasPendientes = new Set();

    for (const { nombre, rutas } of listasPendientes) {
      for (const firma of rutas) {
        expect(
          rutasExpress.has(firma),
          `Ruta pendiente inexistente en Express (${nombre}): ${firma}`,
        ).toBe(true);
        expect(
          rutasSwagger.has(firma),
          `Ruta pendiente ya documentada en swagger.yaml (${nombre}): ${firma}`,
        ).toBe(false);
        expect(rutasPendientes.has(firma), `Ruta pendiente duplicada en ${nombre}: ${firma}`).toBe(
          false,
        );
        rutasPendientes.add(firma);
      }
    }

    const sinDocumentar = [...rutasExpress].filter(
      (firma) => !rutasSwagger.has(firma) && !rutasPendientes.has(firma),
    );
    expect(sinDocumentar, 'Rutas de Express sin documentar en swagger.yaml').toEqual([]);

    const sobrantesEnSwagger = [...rutasSwagger].filter((firma) => !rutasExpress.has(firma));
    expect(sobrantesEnSwagger, 'Rutas en swagger.yaml que no existen en Express').toEqual([]);
  });
});
