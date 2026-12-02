import { describe, expect, it } from 'vitest';

import { DOCUMENTO_OPENAPI_EJEMPLO } from './ejemplo.js';
import {
  agruparOperaciones,
  filtrarOperaciones,
  formatearTipoEsquema,
  partirRutaParametros,
  resolverRef,
  rolesParaOperacion,
} from './utilidades.js';

describe('utilidades de documentación OpenAPI', () => {
  it('resuelve $ref internos anidados sin alterar el documento', () => {
    const doc = {
      components: {
        schemas: {
          Base: { type: 'object', properties: { id: { type: 'integer' } } },
          Alias: { $ref: '#/components/schemas/Base', description: 'Alias de base' },
        },
      },
    };

    const resuelto = resolverRef(doc, { $ref: '#/components/schemas/Alias' });
    expect(resuelto.type).toBe('object');
    expect(resuelto.description).toBe('Alias de base');
    expect(resuelto.properties.id.type).toBe('integer');
  });

  it('protege contra referencias circulares en $ref', () => {
    const doc = {
      components: {
        schemas: {
          Nodo: {
            type: 'object',
            properties: {
              nombre: { type: 'string' },
              hijo: { $ref: '#/components/schemas/Nodo' },
            },
          },
        },
      },
    };

    const primero = resolverRef(doc, { $ref: '#/components/schemas/Nodo' });
    const visitados = new Set(['#/components/schemas/Nodo']);
    const segundo = resolverRef(doc, primero.properties.hijo, visitados);

    expect(segundo.$refCiclico).toBe('#/components/schemas/Nodo');
    expect(segundo.$nombreRef).toBe('Nodo');
  });

  it('agrupa operaciones siguiendo el orden de x-tagGroups y tags', () => {
    const { grupos, todasLasOperaciones } = agruparOperaciones(DOCUMENTO_OPENAPI_EJEMPLO);

    expect(grupos.map((g) => g.nombre)).toEqual([
      'Portal público',
      'Sesión y cuenta',
      'Panel de gestión',
      'Documentación',
    ]);
    expect(todasLasOperaciones.length).toBeGreaterThanOrEqual(8);
    expect(grupos[0].secciones[0].operaciones[0].id).toBe('listarPublicacionesPublicas');
  });

  it('calcula los roles del panel a partir de security y x-permisos', () => {
    expect(rolesParaOperacion({ security: [] })).toEqual({ publica: true, roles: [] });

    expect(rolesParaOperacion({ security: [{ cookieSesion: [] }] })).toEqual({
      publica: false,
      roles: ['Administrador', 'Párroco', 'Secretaría', 'Marketing', 'Coordinador de grupo'],
    });

    expect(rolesParaOperacion({ security: [{ cookieSesion: [] }], 'x-permisos': ['documentacion.ver'] })).toEqual({
      publica: false,
      roles: ['Administrador'],
    });

    expect(
      rolesParaOperacion({
        security: [{ cookieSesion: [] }],
        'x-permisos': ['noticias.redactar', 'avisos.gestionar'],
      }),
    ).toEqual({
      publica: false,
      roles: ['Administrador', 'Párroco', 'Secretaría', 'Marketing', 'Coordinador de grupo'],
    });
  });

  it('filtra operaciones por ruta, resumen, operationId y método HTTP', () => {
    const { todasLasOperaciones } = agruparOperaciones(DOCUMENTO_OPENAPI_EJEMPLO);

    expect(filtrarOperaciones(todasLasOperaciones, { busqueda: 'multimedia', metodo: 'DELETE' })).toHaveLength(1);
    expect(filtrarOperaciones(todasLasOperaciones, { busqueda: 'exportarUsuariosCsv' })).toHaveLength(1);
    expect(filtrarOperaciones(todasLasOperaciones, { busqueda: 'parcialmente' })).toHaveLength(1);
    expect(filtrarOperaciones(todasLasOperaciones, { metodo: 'GET' }).every((op) => op.metodo === 'GET')).toBe(true);
  });

  it('formatea tipos anulables, arreglos y formatos, y divide parámetros de ruta', () => {
    expect(formatearTipoEsquema({ type: ['string', 'null'] })).toBe('string | null');
    expect(formatearTipoEsquema({ type: 'string', format: 'email' })).toBe('string (email)');
    expect(formatearTipoEsquema({ type: 'array', items: { type: 'integer' } })).toBe('array<integer>');

    expect(partirRutaParametros('/sedes/{sede}/publicaciones/{id}')).toEqual([
      { texto: '/sedes/', esParametro: false },
      { texto: '{sede}', esParametro: true },
      { texto: '/publicaciones/', esParametro: false },
      { texto: '{id}', esParametro: true },
    ]);
  });
});
