import { describe, expect, it } from 'vitest';

import { usuariosSeed } from '../mocks/usuarios.js';
import { PERMISOS_POR_ROL, puede, puedeEliminarArchivo, puedeVerSeccion } from './matriz.js';

const usuarioDe = (codigo) => usuariosSeed.find((u) => u.rol.codigo === codigo);

describe('matriz de permisos', () => {
  it('coincide con los permisos que devuelven los mocks de la API para cada rol', () => {
    // Si el contrato o los mocks cambian y la matriz no (o al revés), esta prueba falla.
    for (const usuario of usuariosSeed) {
      expect([...PERMISOS_POR_ROL[usuario.rol.codigo]].sort()).toEqual([...usuario.permisos].sort());
    }
  });

  it('cubre los cinco roles del contrato', () => {
    expect(Object.keys(PERMISOS_POR_ROL).sort()).toEqual([
      'ADMINISTRADOR',
      'COORDINADOR',
      'MARKETING',
      'PARROCO',
      'SECRETARIA',
    ]);
  });

  it('Marketing redacta noticias pero no publica ni gestiona avisos', () => {
    const marketing = usuarioDe('MARKETING');

    expect(puede(marketing, 'noticias.redactar')).toBe(true);
    expect(puede(marketing, 'multimedia.subir')).toBe(true);
    expect(puede(marketing, 'noticias.publicar')).toBe(false);
    expect(puede(marketing, 'avisos.gestionar')).toBe(false);
    expect(puede(marketing, 'eventos.gestionar')).toBe(false);
  });

  it('solo el Párroco y el Administrador publican noticias; Secretaría no las redacta', () => {
    expect(puede(usuarioDe('PARROCO'), 'noticias.publicar')).toBe(true);
    expect(puede(usuarioDe('ADMINISTRADOR'), 'noticias.publicar')).toBe(true);
    expect(puede(usuarioDe('SECRETARIA'), 'noticias.publicar')).toBe(false);
    expect(puede(usuarioDe('SECRETARIA'), 'noticias.redactar')).toBe(false);
  });

  it('solo el Administrador gestiona sedes y usuarios', () => {
    for (const permiso of ['sedes.gestionar', 'usuarios.gestionar']) {
      expect(usuariosSeed.filter((u) => puede(u, permiso)).map((u) => u.rol.codigo)).toEqual(['ADMINISTRADOR']);
    }
  });

  it('sin usuario, con rol desconocido o con permiso inexistente no se permite nada', () => {
    expect(puede(null, 'multimedia.subir')).toBe(false);
    expect(puede({ rol: { codigo: 'INVITADO' } }, 'multimedia.subir')).toBe(false);
    expect(puede(usuarioDe('ADMINISTRADOR'), 'permiso.inventado')).toBe(false);
  });

  describe('secciones visibles', () => {
    const SECCIONES_GENERALES = [
      'inicio',
      'publicaciones',
      'eventos',
      'horarios',
      'servicios',
      'grupos',
      'videos',
      'multimedia',
      'sedes',
      'proclamas',
      'boletines',
      'paginas',
    ];

    it('todos los roles generales ven las secciones generales y el coordinador solo inicio, publicaciones, grupos y multimedia', () => {
      for (const usuario of usuariosSeed) {
        if (usuario.rol.codigo === 'COORDINADOR') {
          expect(puedeVerSeccion(usuario, 'inicio')).toBe(true);
          expect(puedeVerSeccion(usuario, 'publicaciones')).toBe(true);
          expect(puedeVerSeccion(usuario, 'grupos')).toBe(true);
          expect(puedeVerSeccion(usuario, 'multimedia')).toBe(true);
          expect(puedeVerSeccion(usuario, 'eventos')).toBe(false);
          continue;
        }
        for (const clave of SECCIONES_GENERALES) expect(puedeVerSeccion(usuario, clave)).toBe(true);
      }
    });

    it('usuarios la ven el Administrador y el Párroco', () => {
      expect(usuariosSeed.filter((u) => puedeVerSeccion(u, 'usuarios')).map((u) => u.rol.codigo)).toEqual([
        'ADMINISTRADOR',
        'PARROCO',
      ]);
    });

    it('bitácora la ven el Administrador y el Párroco', () => {
      expect(usuariosSeed.filter((u) => puedeVerSeccion(u, 'bitacora')).map((u) => u.rol.codigo)).toEqual([
        'ADMINISTRADOR',
        'PARROCO',
      ]);
    });

    it('documentación de la API solo la ve el Administrador', () => {
      expect(usuariosSeed.filter((u) => puedeVerSeccion(u, 'documentacion')).map((u) => u.rol.codigo)).toEqual([
        'ADMINISTRADOR',
      ]);
      expect(puede(usuarioDe('ADMINISTRADOR'), 'documentacion.ver')).toBe(true);
      expect(puede(usuarioDe('PARROCO'), 'documentacion.ver')).toBe(false);
    });

    it('sin sesión no se ve ninguna', () => {
      expect(puedeVerSeccion(null, 'inicio')).toBe(false);
    });
  });

  describe('eliminar archivos', () => {
    const subidoPor = (id) => ({ subidoPor: { id } });

    it('el Administrador elimina cualquier archivo', () => {
      expect(puedeEliminarArchivo(usuarioDe('ADMINISTRADOR'), subidoPor(4))).toBe(true);
    });

    it('los demás roles solo eliminan lo que subieron', () => {
      for (const codigo of ['PARROCO', 'SECRETARIA', 'MARKETING']) {
        const usuario = usuarioDe(codigo);
        expect(puedeEliminarArchivo(usuario, subidoPor(usuario.id))).toBe(true);
        expect(puedeEliminarArchivo(usuario, subidoPor(usuario.id + 100))).toBe(false);
      }
    });

    it('sin usuario o sin el permiso no se puede', () => {
      expect(puedeEliminarArchivo(null, subidoPor(1))).toBe(false);
      expect(puedeEliminarArchivo({ id: 1, rol: { codigo: 'INVITADO' } }, subidoPor(1))).toBe(false);
    });
  });
});
