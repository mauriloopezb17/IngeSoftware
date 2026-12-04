// Cobertura entre las rutas reales de Express y docs/api/swagger.yaml.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { extraerRutasDeApp, instalarRastreadorRutas } from './apoyo/rutasExpress.js';

instalarRastreadorRutas();

const { createApp } = await import('../../src/app.js');

const RUTA_SWAGGER = new URL('../../../docs/api/swagger.yaml', import.meta.url);
const METODOS_OPERACION = ['get', 'post', 'put', 'patch', 'delete', 'options', 'head'];

describe('cobertura de rutas entre Express y swagger.yaml', () => {
  it('todas las rutas de Express están documentadas y el Swagger no documenta rutas inexistentes', async () => {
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

    const sinDocumentar = [...rutasExpress].filter((firma) => !rutasSwagger.has(firma));
    expect(sinDocumentar, 'Rutas de Express sin documentar en swagger.yaml').toEqual([]);

    const sobrantesEnSwagger = [...rutasSwagger].filter((firma) => !rutasExpress.has(firma));
    expect(sobrantesEnSwagger, 'Rutas en swagger.yaml que no existen en Express').toEqual([]);
  });
});
