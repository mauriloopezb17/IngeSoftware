// Datos iniciales y handlers MSW de gestión de usuarios (docs/api/admin.md §14).
import { http, HttpResponse } from 'msw';

import { api } from '../../../mocks/api.js';
import { usuariosSeed } from '../../mocks/usuarios.js';
import { CATALOGOS } from './datos.js';

const REGEX_CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const ULTIMO_ACCESO_SEED = {
  1: '2026-11-12T08:30:00-04:00',
  2: '2026-11-11T17:45:00-04:00',
  3: '2026-11-12T09:15:00-04:00',
  4: '2026-11-12T09:02:17-04:00',
};

export function crearUsuariosAdminIniciales() {
  return usuariosSeed.map((u) => ({
    id: u.id,
    nombreCompleto: u.nombreCompleto,
    correo: u.correo,
    telefono: u.telefono ?? null,
    cargo: u.cargo ?? null,
    rol: { ...u.rol },
    sede: u.sede ? { ...u.sede } : null,
    gruposAsignados: u.gruposAsignados ? u.gruposAsignados.map((g) => ({ ...g })) : [],
    activo: true,
    estadoAcceso: 'ACTIVA',
    dosPasos: { activa: false, exigida: false },
    fechaUltimoAcceso: ULTIMO_ACCESO_SEED[u.id] ?? null,
    fechaCreacion: '2026-10-26T10:12:37-04:00',
  }));
}

const MENSAJE_TELEFONO =
  'Escribe un número de 7 a 15 dígitos, por ejemplo 71234567 o +59171234567.';

export function validarYNormalizarTelefono(valor, detalles) {
  if (valor === undefined) return undefined;
  if (valor === null) return null;
  if (typeof valor !== 'string') {
    detalles.push({ campo: 'telefono', mensaje: 'Debe ser un número de teléfono.' });
    return null;
  }
  const recortado = valor.trim();
  if (recortado === '') return null;
  if (!/^[+]?[\d\s().-]+$/.test(recortado)) {
    detalles.push({ campo: 'telefono', mensaje: MENSAJE_TELEFONO });
    return null;
  }
  const digitos = recortado.replace(/\D/g, '');
  if (digitos.length < 7 || digitos.length > 15) {
    detalles.push({ campo: 'telefono', mensaje: MENSAJE_TELEFONO });
    return null;
  }
  return (recortado.startsWith('+') ? '+' : '') + digitos;
}

export function validarYNormalizarCargo(valor, detalles) {
  if (valor === undefined) return undefined;
  if (valor === null) return null;
  if (typeof valor !== 'string') {
    detalles.push({ campo: 'cargo', mensaje: 'Debe ser un texto.' });
    return null;
  }
  const recortado = valor.trim();
  if (recortado.length > 80) {
    detalles.push({ campo: 'cargo', mensaje: 'El cargo puede tener hasta 80 caracteres.' });
    return null;
  }
  return recortado === '' ? null : recortado;
}

function normalizarTexto(texto) {
  return String(texto ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function crearControladorUsuariosAdmin(ctx) {
  let usuarios = crearUsuariosAdminIniciales();
  let sigUsuarioId = usuarios.reduce((max, u) => Math.max(max, u.id), 0) + 1;

  function reiniciar() {
    usuarios = crearUsuariosAdminIniciales();
    sigUsuarioId = usuarios.reduce((max, u) => Math.max(max, u.id), 0) + 1;
  }

  function resumenSede(sede) {
    return sede ? { id: sede.id, nombre: sede.nombre, slug: sede.slug } : null;
  }

  const handlers = [
    http.get(api('/admin/usuarios'), ({ request }) => {
      const auth = ctx.autenticar();
      if (auth.respuesta) return auth.respuesta;
      const permisos = auth.usuario.permisos ?? [];
      if (!permisos.includes('usuarios.gestionar') && !permisos.includes('usuarios.exportar')) {
        return HttpResponse.json(
          {
            error: {
              codigo: 'SIN_PERMISO',
              mensaje: 'Tu rol no tiene permiso para consultar usuarios.',
              detalles: [],
            },
          },
          { status: 403 },
        );
      }

      const parametros = new URL(request.url).searchParams;
      const rol = parametros.get('rol') || '';
      const sedeSolicitada = parametros.get('sede') || '';
      const sede =
        auth.usuario.rol.codigo === 'ADMINISTRADOR'
          ? sedeSolicitada
          : (auth.usuario.sede?.slug ?? '');
      const activoParam = parametros.get('activo');
      const estadoAcceso = parametros.get('estadoAcceso') || '';
      const buscar = normalizarTexto(parametros.get('buscar'));
      const pagina = Math.max(1, Number(parametros.get('pagina') || 1));
      const porPagina = Math.min(100, Math.max(1, Number(parametros.get('porPagina') || 20)));

      if (rol && !CATALOGOS.roles.some((r) => r.codigo === rol)) {
        return ctx.errorValidacion([{ campo: 'rol', mensaje: 'El rol indicado no es válido.' }]);
      }
      if (activoParam !== null && activoParam !== '' && activoParam !== 'true' && activoParam !== 'false') {
        return ctx.errorValidacion([{ campo: 'activo', mensaje: 'El filtro activo debe ser true o false.' }]);
      }

      const filtrados = usuarios
        .filter((u) => {
          if (rol && u.rol.codigo !== rol) return false;
          if (sede && u.sede?.slug !== sede) return false;
          if (activoParam === 'true' && !u.activo) return false;
          if (activoParam === 'false' && u.activo) return false;
          if (estadoAcceso && u.estadoAcceso !== estadoAcceso) return false;
          if (buscar) {
            const enNombre = normalizarTexto(u.nombreCompleto).includes(buscar);
            const enCorreo = normalizarTexto(u.correo).includes(buscar);
            const enCargo = normalizarTexto(u.cargo).includes(buscar);
            if (!enNombre && !enCorreo && !enCargo) return false;
          }
          return true;
        })
        .sort((a, b) => a.nombreCompleto.localeCompare(b.nombreCompleto, 'es'));

      const total = filtrados.length;
      const totalPaginas = Math.ceil(total / porPagina); // 0 cuando no hay resultados (convenciones §4)
      const inicio = (pagina - 1) * porPagina;
      const datos = filtrados.slice(inicio, inicio + porPagina);

      return HttpResponse.json({
        datos,
        // La paginación va en la raíz, como en toda lista paginada (convenciones §3).
        paginacion: { pagina, porPagina, total, totalPaginas },
      });
    }),

    http.get(api('/admin/usuarios/configuracion'), () => {
      const auth = ctx.autenticar('usuarios.gestionar', 'Solo el Administrador puede gestionar usuarios.');
      if (auth.respuesta) return auth.respuesta;
      return HttpResponse.json({ datos: { correoHabilitado: true } });
    }),

    http.get(api('/admin/usuarios/:id'), ({ params }) => {
      const auth = ctx.autenticar('usuarios.gestionar', 'Solo el Administrador puede gestionar usuarios.');
      if (auth.respuesta) return auth.respuesta;

      const usuario = usuarios.find((u) => u.id === Number(params.id));
      if (!usuario) return ctx.error(404, 'NO_ENCONTRADO', 'El usuario no existe.');

      return HttpResponse.json({ datos: usuario });
    }),

    http.post(api('/admin/usuarios'), async ({ request }) => {
      const auth = ctx.autenticar('usuarios.gestionar', 'Solo el Administrador puede gestionar usuarios.');
      if (auth.respuesta) return auth.respuesta;

      const cuerpo = await request.json().catch(() => null);
      if (!cuerpo) return ctx.errorValidacion([{ campo: 'cuerpo', mensaje: 'El cuerpo JSON no es válido.' }]);

      const detalles = [];
      const nombreCompleto = typeof cuerpo.nombreCompleto === 'string' ? cuerpo.nombreCompleto.trim() : '';
      if (!nombreCompleto || nombreCompleto.length > 120) {
        detalles.push({
          campo: 'nombreCompleto',
          mensaje: 'El nombre completo es obligatorio y admite hasta 120 caracteres.',
        });
      }

      const correo = typeof cuerpo.correo === 'string' ? cuerpo.correo.trim() : '';
      if (!correo || correo.length > 120 || !REGEX_CORREO.test(correo)) {
        detalles.push({ campo: 'correo', mensaje: 'Ingresa un correo electrónico válido.' });
      }

      const telefono = validarYNormalizarTelefono(cuerpo.telefono, detalles) ?? null;
      const cargo = validarYNormalizarCargo(cuerpo.cargo, detalles) ?? null;

      const rolObj = CATALOGOS.roles.find((r) => r.codigo === cuerpo.rol);
      if (!rolObj) {
        detalles.push({ campo: 'rol', mensaje: 'El rol seleccionado no es válido.' });
      }

      let sede = null;
      const sedes = ctx.obtenerSedes();
      if (cuerpo.sedeId !== undefined && cuerpo.sedeId !== null && cuerpo.sedeId !== '') {
        const encontrada = sedes.find((s) => s.id === Number(cuerpo.sedeId));
        if (!encontrada) {
          detalles.push({ campo: 'sedeId', mensaje: 'La sede indicada no existe.' });
        } else {
          sede = resumenSede(encontrada);
        }
      } else if (rolObj && rolObj.codigo !== 'ADMINISTRADOR') {
        detalles.push({
          campo: 'sedeId',
          mensaje: 'La sede es obligatoria para todo rol distinto de Administrador.',
        });
      }

      const enviarInvitacion = Boolean(cuerpo.enviarInvitacion);
      const contrasena = typeof cuerpo.contrasena === 'string' ? cuerpo.contrasena : '';
      if (enviarInvitacion && contrasena) {
        detalles.push({
          campo: 'enviarInvitacion',
          mensaje: 'Elige enviar invitación o escribir una contraseña inicial, no ambas.',
        });
      } else if (!enviarInvitacion && contrasena.length < 10) {
        detalles.push({
          campo: 'contrasena',
          mensaje: 'La contraseña debe tener al menos 10 caracteres.',
        });
      }

      const grupoIds = Array.isArray(cuerpo.grupoIds) ? [...new Set(cuerpo.grupoIds.map(Number))] : undefined;
      if (rolObj?.codigo === 'COORDINADOR' && (!grupoIds || grupoIds.length === 0)) {
        detalles.push({
          campo: 'grupoIds',
          mensaje: 'El coordinador debe tener al menos un grupo asignado.',
        });
      } else if (rolObj && rolObj.codigo !== 'COORDINADOR' && grupoIds?.length) {
        detalles.push({
          campo: 'grupoIds',
          mensaje: 'Solo los usuarios con rol Coordinador de grupo pueden tener grupos asignados.',
        });
      }

      if (detalles.length) return ctx.errorValidacion(detalles);

      if (usuarios.some((u) => u.correo.toLowerCase() === correo.toLowerCase())) {
        return ctx.error(409, 'CONFLICTO', `Ya existe un usuario registrado con el correo «${correo}».`);
      }

      const gruposAsignados =
        rolObj.codigo === 'COORDINADOR'
          ? (grupoIds ?? []).map((gid) => ({ id: gid, nombre: `Grupo #${gid}`, slug: `grupo-${gid}` }))
          : [];

      const nuevo = {
        id: sigUsuarioId++,
        nombreCompleto,
        correo,
        telefono,
        cargo,
        rol: { codigo: rolObj.codigo, nombre: rolObj.nombre },
        sede,
        gruposAsignados,
        activo: cuerpo.activo !== undefined ? Boolean(cuerpo.activo) : true,
        estadoAcceso: enviarInvitacion ? 'INVITACION_PENDIENTE' : 'ACTIVA',
        dosPasos: { activa: false, exigida: false },
        fechaUltimoAcceso: null,
        fechaCreacion: new Date().toISOString(),
      };
      usuarios.push(nuevo);

      return HttpResponse.json(
        { datos: nuevo },
        { status: 201, headers: { Location: `/api/admin/usuarios/${nuevo.id}` } },
      );
    }),

    http.patch(api('/admin/usuarios/:id'), async ({ request, params }) => {
      const auth = ctx.autenticar('usuarios.gestionar', 'Solo el Administrador puede gestionar usuarios.');
      if (auth.respuesta) return auth.respuesta;

      const recurso = usuarios.find((u) => u.id === Number(params.id));
      if (!recurso) return ctx.error(404, 'NO_ENCONTRADO', 'El usuario no existe.');

      const cuerpo = await request.json().catch(() => null);
      if (!cuerpo) return ctx.errorValidacion([{ campo: 'cuerpo', mensaje: 'El cuerpo JSON no es válido.' }]);

      const detalles = [];
      const nombreCompleto =
        cuerpo.nombreCompleto !== undefined
          ? String(cuerpo.nombreCompleto ?? '').trim()
          : recurso.nombreCompleto;
      if (!nombreCompleto || nombreCompleto.length > 120) {
        detalles.push({
          campo: 'nombreCompleto',
          mensaje: 'El nombre completo es obligatorio y admite hasta 120 caracteres.',
        });
      }

      const correo = cuerpo.correo !== undefined ? String(cuerpo.correo ?? '').trim() : recurso.correo;
      if (!correo || correo.length > 120 || !REGEX_CORREO.test(correo)) {
        detalles.push({ campo: 'correo', mensaje: 'Ingresa un correo electrónico válido.' });
      }

      const telefono =
        cuerpo.telefono !== undefined
          ? validarYNormalizarTelefono(cuerpo.telefono, detalles)
          : recurso.telefono;
      const cargo =
        cuerpo.cargo !== undefined
          ? validarYNormalizarCargo(cuerpo.cargo, detalles)
          : recurso.cargo;

      const rolObj =
        cuerpo.rol !== undefined
          ? CATALOGOS.roles.find((r) => r.codigo === cuerpo.rol)
          : recurso.rol;
      if (!rolObj) {
        detalles.push({ campo: 'rol', mensaje: 'El rol seleccionado no es válido.' });
      }

      let sede = recurso.sede;
      const sedes = ctx.obtenerSedes();
      if (cuerpo.sedeId !== undefined) {
        if (cuerpo.sedeId === null || cuerpo.sedeId === '') {
          sede = null;
        } else {
          const encontrada = sedes.find((s) => s.id === Number(cuerpo.sedeId));
          if (!encontrada) {
            detalles.push({ campo: 'sedeId', mensaje: 'La sede indicada no existe.' });
          } else {
            sede = resumenSede(encontrada);
          }
        }
      }

      if (rolObj && rolObj.codigo !== 'ADMINISTRADOR' && !sede) {
        detalles.push({
          campo: 'sedeId',
          mensaje: 'La sede es obligatoria para todo rol distinto de Administrador.',
        });
      }

      const grupoIds = Array.isArray(cuerpo.grupoIds) ? [...new Set(cuerpo.grupoIds.map(Number))] : undefined;
      if (rolObj && rolObj.codigo !== 'COORDINADOR' && grupoIds?.length) {
        detalles.push({
          campo: 'grupoIds',
          mensaje: 'Solo los usuarios con rol Coordinador de grupo pueden tener grupos asignados.',
        });
      } else if (
        rolObj?.codigo === 'COORDINADOR' &&
        ((recurso.rol.codigo !== 'COORDINADOR' && (!grupoIds || grupoIds.length === 0)) ||
          (grupoIds !== undefined && grupoIds.length === 0))
      ) {
        detalles.push({
          campo: 'grupoIds',
          mensaje: 'El coordinador debe tener al menos un grupo asignado.',
        });
      }

      if (detalles.length) return ctx.errorValidacion(detalles);

      if (
        usuarios.some(
          (u) => u.id !== recurso.id && u.correo.toLowerCase() === correo.toLowerCase(),
        )
      ) {
        return ctx.error(409, 'CONFLICTO', `Ya existe otro usuario con el correo «${correo}».`);
      }

      const activoResultante = cuerpo.activo !== undefined ? Boolean(cuerpo.activo) : recurso.activo;

      if (recurso.id === auth.usuario.id) {
        if (!activoResultante) {
          return ctx.error(409, 'CONFLICTO', 'No puedes desactivar tu propia cuenta.');
        }
        if (rolObj.codigo !== 'ADMINISTRADOR') {
          return ctx.error(409, 'CONFLICTO', 'No puedes quitarte el rol de Administrador a ti mismo.');
        }
      }

      const dejaDeSerAdminActivo =
        recurso.rol.codigo === 'ADMINISTRADOR' &&
        recurso.activo &&
        (!activoResultante || rolObj.codigo !== 'ADMINISTRADOR');

      if (dejaDeSerAdminActivo) {
        const hayOtroAdminActivo = usuarios.some(
          (u) => u.id !== recurso.id && u.rol.codigo === 'ADMINISTRADOR' && u.activo,
        );
        if (!hayOtroAdminActivo) {
          return ctx.error(
            409,
            'CONFLICTO',
            'Debe quedar al menos un Administrador activo en el sistema.',
          );
        }
      }

      recurso.nombreCompleto = nombreCompleto;
      recurso.correo = correo;
      recurso.telefono = telefono ?? null;
      recurso.cargo = cargo ?? null;
      recurso.rol = { codigo: rolObj.codigo, nombre: rolObj.nombre };
      recurso.sede = sede;
      recurso.activo = activoResultante;
      if (cuerpo.dosPasosExigido !== undefined) {
        recurso.dosPasos = {
          ...(recurso.dosPasos ?? { activa: false, exigida: false }),
          exigida: Boolean(cuerpo.dosPasosExigido),
        };
      }
      if (rolObj.codigo !== 'COORDINADOR') {
        recurso.gruposAsignados = [];
      } else if (grupoIds !== undefined) {
        recurso.gruposAsignados = grupoIds.map((gid) => ({
          id: gid,
          nombre: `Grupo #${gid}`,
          slug: `grupo-${gid}`,
        }));
      }

      return HttpResponse.json({ datos: recurso });
    }),

    http.post(api('/admin/usuarios/:id/restablecer-contrasena'), async ({ request, params }) => {
      const auth = ctx.autenticar('usuarios.gestionar', 'Solo el Administrador puede gestionar usuarios.');
      if (auth.respuesta) return auth.respuesta;

      const recurso = usuarios.find((u) => u.id === Number(params.id));
      if (!recurso) return ctx.error(404, 'NO_ENCONTRADO', 'El usuario no existe.');

      const cuerpo = await request.json().catch(() => null);
      if (!cuerpo) return ctx.errorValidacion([{ campo: 'cuerpo', mensaje: 'El cuerpo JSON no es válido.' }]);

      const contrasenaNueva = typeof cuerpo.contrasenaNueva === 'string' ? cuerpo.contrasenaNueva : '';
      if (contrasenaNueva.length < 10) {
        return ctx.errorValidacion([
          { campo: 'contrasenaNueva', mensaje: 'La nueva contraseña debe tener al menos 10 caracteres.' },
        ]);
      }

      return new HttpResponse(null, { status: 204 });
    }),

    http.post(api('/admin/usuarios/:id/reenviar-invitacion'), ({ params }) => {
      const auth = ctx.autenticar('usuarios.gestionar', 'Solo el Administrador puede gestionar usuarios.');
      if (auth.respuesta) return auth.respuesta;

      const recurso = usuarios.find((u) => u.id === Number(params.id));
      if (!recurso) return ctx.error(404, 'NO_ENCONTRADO', 'El usuario no existe.');
      if (recurso.estadoAcceso === 'ACTIVA') {
        return ctx.error(409, 'CONFLICTO', 'Esta cuenta ya está activada.');
      }
      recurso.estadoAcceso = 'INVITACION_PENDIENTE';
      return new HttpResponse(null, { status: 204 });
    }),

    http.post(api('/admin/usuarios/:id/enviar-enlace-contrasena'), ({ params }) => {
      const auth = ctx.autenticar('usuarios.gestionar', 'Solo el Administrador puede gestionar usuarios.');
      if (auth.respuesta) return auth.respuesta;

      const recurso = usuarios.find((u) => u.id === Number(params.id));
      if (!recurso) return ctx.error(404, 'NO_ENCONTRADO', 'El usuario no existe.');
      if (!recurso.activo) {
        return ctx.error(409, 'CONFLICTO', 'No puedes enviar un enlace a una cuenta inactiva.');
      }
      return new HttpResponse(null, { status: 204 });
    }),
  ];

  return { handlers, reiniciar };
}

