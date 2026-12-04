// Handlers del panel CMS (Sección C). Copian los ejemplos de docs/api/autenticacion.md y admin.md.
// Para la URL se usa el mismo patrón que el portal: import { api } from '../../mocks/api.js'.
import { http, HttpResponse } from 'msw';

import { api } from '../../mocks/api.js';
import { handlersBoletines, reiniciarBoletines } from './boletinesMock.js';
import { handlersEventos, reiniciarEventos } from './eventosMock.js';
import { USO_DE_ARCHIVOS } from './multimediaDatos.js';
import {
  buscarArchivo,
  cambiarTextoAlternativo,
  crearArchivo,
  eliminarArchivo,
  listarArchivos,
  reiniciarMultimedia,
  validarArchivo,
} from './multimediaMock.js';
import { handlersPublicaciones } from './publicacionesHandlers.js';
import { handlersProclamas, reiniciarProclamas } from './proclamasMock.js';
import { handlersDocumentacion } from './documentacionMock.js';
import { reiniciarPublicaciones } from './publicacionesMock.js';
import { borrarSesionMock, guardarSesionMock, obtenerSesionMock } from './sesionMock.js';
import { CONTRASENA_DESARROLLO, crearSesion, usuariosSeed } from './usuarios.js';
import { validarYNormalizarTelefono } from '../contenido/mocks/usuariosAdmin.js';

const MAX_FALLOS = 5; // contrato §4: 5 intentos fallidos...
const VENTANA_SEGUNDOS = 15 * 60; // ...cada 15 minutos

const REGEX_CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Intentos fallidos por correo (en el servidor real, por IP y correo, guardados en Redis).
const fallosPorCorreo = new Map();
const tokensRecuperacionUsados = new Set();
const dosPasosPorCorreo = new Map();
let verificacionPendiente = null;

export function reiniciarMocksAdmin() {
  fallosPorCorreo.clear();
  tokensRecuperacionUsados.clear();
  dosPasosPorCorreo.clear();
  verificacionPendiente = null;
  borrarSesionMock();
  reiniciarMultimedia();
  reiniciarPublicaciones();
  reiniciarEventos();
  reiniciarProclamas();
  reiniciarBoletines();
}

function error(estado, codigo, mensaje, detalles = [], cabeceras = {}) {
  return HttpResponse.json({ error: { codigo, mensaje, detalles } }, { status: estado, headers: cabeceras });
}

const sinSesion = () => error(401, 'NO_AUTENTICADO', 'Tu sesión expiró. Vuelve a iniciar sesión.');
const sinPermiso = (mensaje) => error(403, 'SIN_PERMISO', mensaje);
const otraSede = () => sinPermiso('Este recurso pertenece a otra sede.');
const esAdministrador = (usuario) => usuario.rol.codigo === 'ADMINISTRADOR';
const tienePermiso = (usuario, permiso) => usuario.permisos.includes(permiso);

// Lee un archivo por id comprobando que exista y que sea de la sede del usuario.
function leerArchivo(id, usuario) {
  const archivo = buscarArchivo(Number(id));
  if (!archivo) return { respuesta: error(404, 'NO_ENCONTRADO', 'El archivo no existe.') };
  if (!esAdministrador(usuario) && archivo.sede.id !== usuario.sede.id) return { respuesta: otraSede() };
  return { archivo };
}

const errorDeCampo = (campo, mensaje) =>
  error(400, 'VALIDACION', 'Los datos enviados no son válidos.', [{ campo, mensaje }]);

export const handlersAdmin = [
  http.post(api('/auth/login'), async ({ request }) => {
    const cuerpo = await request.json().catch(() => null);
    const correo = typeof cuerpo?.correo === 'string' ? cuerpo.correo.trim() : '';
    const contrasena = typeof cuerpo?.contrasena === 'string' ? cuerpo.contrasena : '';

    const detalles = [];
    if (!correo) detalles.push({ campo: 'correo', mensaje: 'El correo es obligatorio.' });
    else if (correo.length > 120 || !REGEX_CORREO.test(correo))
      detalles.push({ campo: 'correo', mensaje: 'El correo no tiene un formato válido.' });
    if (!contrasena) detalles.push({ campo: 'contrasena', mensaje: 'La contraseña es obligatoria.' });
    else if (contrasena.length > 200)
      detalles.push({ campo: 'contrasena', mensaje: 'La contraseña es demasiado larga.' });
    if (detalles.length) return error(400, 'VALIDACION', 'Los datos enviados no son válidos.', detalles);

    const clave = correo.toLowerCase(); // el correo se compara sin distinguir mayúsculas
    if ((fallosPorCorreo.get(clave) ?? 0) >= MAX_FALLOS) {
      return error(
        429,
        'DEMASIADAS_SOLICITUDES',
        'Demasiados intentos fallidos. Vuelve a intentarlo en 15 minutos.',
        [],
        { 'Retry-After': String(VENTANA_SEGUNDOS) },
      );
    }

    const usuario = usuariosSeed.find((u) => u.correo === clave);
    if (!usuario || contrasena !== CONTRASENA_DESARROLLO) {
      fallosPorCorreo.set(clave, (fallosPorCorreo.get(clave) ?? 0) + 1);
      return error(401, 'NO_AUTENTICADO', 'Correo o contraseña incorrectos.');
    }

    // Los intentos exitosos no cuentan: se reinicia el contador del correo.
    fallosPorCorreo.delete(clave);
    const dosPasos = dosPasosPorCorreo.get(clave) ?? { activa: false, exigida: false };
    if (dosPasos.activa || dosPasos.exigida) {
      verificacionPendiente = { usuario, dosPasos };
      const [local = '', dominio = ''] = usuario.correo.split('@');
      const correoParcial = `${local.slice(0, local.length <= 2 ? 1 : 2)}•••@${dominio}`;
      return HttpResponse.json(
        {
          datos: {
            requiereCodigo: true,
            correoParcial,
            expiraEn: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
          },
        },
        { status: 202 },
      );
    }

    const sesion = crearSesion({ ...usuario, dosPasos });
    guardarSesionMock(sesion);
    return HttpResponse.json({ datos: sesion });
  }),

  http.post(api('/auth/login/verificar'), async ({ request }) => {
    if (!verificacionPendiente) {
      return error(401, 'NO_AUTENTICADO', 'El código venció. Vuelve a iniciar sesión.');
    }
    const cuerpo = await request.json().catch(() => null);
    const codigo = typeof cuerpo?.codigo === 'string' ? cuerpo.codigo.trim() : '';
    if (!/^\d{6}$/.test(codigo)) {
      return errorDeCampo('codigo', 'Escribe el código de 6 dígitos que enviamos a tu correo.');
    }
    if (codigo !== '123456') {
      return errorDeCampo('codigo', 'El código no es correcto.');
    }
    const { usuario, dosPasos } = verificacionPendiente;
    verificacionPendiente = null;
    const sesion = crearSesion({ ...usuario, dosPasos });
    guardarSesionMock(sesion);
    return HttpResponse.json({ datos: sesion });
  }),

  http.post(api('/auth/login/reenviar-codigo'), () => {
    if (!verificacionPendiente) {
      return error(401, 'NO_AUTENTICADO', 'El código venció. Vuelve a iniciar sesión.');
    }
    return new HttpResponse(null, { status: 204 });
  }),

  http.post(api('/auth/dos-pasos/activar'), () => {
    const sesion = obtenerSesionMock();
    if (!sesion) return sinSesion();
    if (sesion.dosPasos?.activa) {
      return error(409, 'CONFLICTO', 'La verificación en dos pasos ya está activa en tu cuenta.');
    }
    const [local = '', dominio = ''] = sesion.correo.split('@');
    return HttpResponse.json(
      {
        datos: {
          correoParcial: `${local.slice(0, local.length <= 2 ? 1 : 2)}•••@${dominio}`,
          expiraEn: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
        },
      },
      { status: 202 },
    );
  }),

  http.post(api('/auth/dos-pasos/confirmar'), async ({ request }) => {
    const sesion = obtenerSesionMock();
    if (!sesion) return sinSesion();
    const cuerpo = await request.json().catch(() => null);
    const codigo = typeof cuerpo?.codigo === 'string' ? cuerpo.codigo.trim() : '';
    if (codigo !== '123456') {
      return errorDeCampo('codigo', 'El código no es correcto.');
    }
    const dosPasos = { ...(sesion.dosPasos ?? { exigida: false }), activa: true };
    dosPasosPorCorreo.set(sesion.correo.toLowerCase(), dosPasos);
    guardarSesionMock({ ...sesion, dosPasos });
    return new HttpResponse(null, { status: 204 });
  }),

  http.post(api('/auth/dos-pasos/desactivar'), async ({ request }) => {
    const sesion = obtenerSesionMock();
    if (!sesion) return sinSesion();
    if (sesion.dosPasos?.exigida) {
      return error(
        409,
        'CONFLICTO',
        'El administrador exige la verificación en dos pasos en tu cuenta.',
      );
    }
    const cuerpo = await request.json().catch(() => null);
    if (cuerpo?.contrasena !== CONTRASENA_DESARROLLO) {
      return errorDeCampo('contrasena', 'La contraseña actual es incorrecta.');
    }
    const dosPasos = { activa: false, exigida: false };
    dosPasosPorCorreo.set(sesion.correo.toLowerCase(), dosPasos);
    guardarSesionMock({ ...sesion, dosPasos });
    return new HttpResponse(null, { status: 204 });
  }),

  http.get(api('/auth/yo'), () => {
    const sesion = obtenerSesionMock();
    if (!sesion) return error(401, 'NO_AUTENTICADO', 'Tu sesión expiró. Vuelve a iniciar sesión.');
    return HttpResponse.json({ datos: sesion });
  }),

  http.patch(api('/auth/yo'), async ({ request }) => {
    const sesion = obtenerSesionMock();
    if (!sesion) return error(401, 'NO_AUTENTICADO', 'Tu sesión expiró. Vuelve a iniciar sesión.');

    const cuerpo = await request.json().catch(() => null);
    if (!cuerpo || typeof cuerpo !== 'object') {
      return error(400, 'VALIDACION', 'Los datos enviados no son válidos.');
    }

    const permitidos = new Set(['nombreCompleto', 'telefono']);
    const desconocidos = Object.keys(cuerpo).filter((k) => !permitidos.has(k));
    if (desconocidos.length > 0) {
      return error(
        400,
        'VALIDACION',
        'Los datos enviados no son válidos.',
        desconocidos.map((campo) => ({ campo, mensaje: 'Este campo no se puede modificar.' })),
      );
    }

    const detalles = [];
    let nombreCompleto = sesion.nombreCompleto;
    if (cuerpo.nombreCompleto !== undefined) {
      nombreCompleto = typeof cuerpo.nombreCompleto === 'string' ? cuerpo.nombreCompleto.trim() : '';
      if (!nombreCompleto || nombreCompleto.length > 120) {
        detalles.push({
          campo: 'nombreCompleto',
          mensaje: 'El nombre completo es obligatorio y puede tener hasta 120 caracteres.',
        });
      }
    }

    const telefono =
      cuerpo.telefono !== undefined
        ? validarYNormalizarTelefono(cuerpo.telefono, detalles)
        : (sesion.telefono ?? null);

    if (detalles.length > 0) {
      return error(400, 'VALIDACION', 'Los datos enviados no son válidos.', detalles);
    }

    const actualizada = { ...sesion, nombreCompleto, telefono: telefono ?? null };
    guardarSesionMock(actualizada);
    return HttpResponse.json({ datos: actualizada });
  }),

  http.post(api('/auth/cambiar-contrasena'), async ({ request }) => {
    const sesion = obtenerSesionMock();
    if (!sesion) return error(401, 'NO_AUTENTICADO', 'Tu sesión expiró. Vuelve a iniciar sesión.');

    const cuerpo = await request.json().catch(() => null);
    if (!cuerpo || typeof cuerpo !== 'object') {
      return error(400, 'VALIDACION', 'Los datos enviados no son válidos.');
    }

    const clave = sesion.correo.toLowerCase();
    if ((fallosPorCorreo.get(clave) ?? 0) >= MAX_FALLOS) {
      return error(
        429,
        'DEMASIADAS_SOLICITUDES',
        'Demasiados intentos fallidos. Vuelve a intentarlo en 15 minutos.',
        [],
        { 'Retry-After': String(VENTANA_SEGUNDOS) },
      );
    }

    const actual = typeof cuerpo.contrasenaActual === 'string' ? cuerpo.contrasenaActual : '';
    const nueva = typeof cuerpo.contrasenaNueva === 'string' ? cuerpo.contrasenaNueva : '';

    if (actual !== CONTRASENA_DESARROLLO) {
      fallosPorCorreo.set(clave, (fallosPorCorreo.get(clave) ?? 0) + 1);
      return error(400, 'VALIDACION', 'Los datos enviados no son válidos.', [
        { campo: 'contrasenaActual', mensaje: 'La contraseña actual es incorrecta.' },
      ]);
    }
    if (nueva.length < 10 || nueva === actual) {
      return error(400, 'VALIDACION', 'Los datos enviados no son válidos.', [
        {
          campo: 'contrasenaNueva',
          mensaje: 'La nueva contraseña debe tener al menos 10 caracteres y ser distinta de la actual.',
        },
      ]);
    }

    fallosPorCorreo.delete(clave);
    return new HttpResponse(null, { status: 204 });
  }),

  http.post(api('/auth/activar-cuenta/validar'), async ({ request }) => {
    const cuerpo = await request.json().catch(() => null);
    const token = typeof cuerpo?.token === 'string' ? cuerpo.token.trim() : '';
    return HttpResponse.json({
      datos: { valido: token === 'token-invitacion-valido' },
    });
  }),

  http.post(api('/auth/activar-cuenta'), async ({ request }) => {
    const cuerpo = await request.json().catch(() => null);
    const token = typeof cuerpo?.token === 'string' ? cuerpo.token.trim() : '';
    const nueva = typeof cuerpo?.contrasenaNueva === 'string' ? cuerpo.contrasenaNueva : '';
    if (token !== 'token-invitacion-valido') {
      return error(400, 'VALIDACION', 'Los datos enviados no son válidos.', [
        {
          campo: 'token',
          mensaje:
            'El enlace de invitación no es válido o ya venció. Pide al administrador que te envíe uno nuevo.',
        },
      ]);
    }
    if (nueva.length < 10) {
      return error(400, 'VALIDACION', 'Los datos enviados no son válidos.', [
        { campo: 'contrasenaNueva', mensaje: 'Debe tener al menos 10 caracteres.' },
      ]);
    }
    const sesion = crearSesion(usuariosSeed[2]);
    guardarSesionMock(sesion);
    return HttpResponse.json({ datos: sesion });
  }),

  // Idempotente: funciona aunque no haya sesión.
  http.post(api('/auth/logout'), () => {
    borrarSesionMock();
    return new HttpResponse(null, { status: 204 });
  }),

  http.post(api('/auth/recuperar-contrasena'), async ({ request }) => {
    const cuerpo = await request.json().catch(() => null);
    const correo = typeof cuerpo?.correo === 'string' ? cuerpo.correo.trim() : '';
    if (!correo || correo.length > 120 || !REGEX_CORREO.test(correo)) {
      return errorDeCampo('correo', 'Debe ser un correo válido.');
    }
    return HttpResponse.json(
      {
        datos: {
          mensaje:
            'Si el correo está registrado, te enviamos un enlace para elegir una contraseña nueva. Revisa también la carpeta de spam.',
        },
      },
      { status: 202 },
    );
  }),

  http.post(api('/auth/restablecer-contrasena/validar'), async ({ request }) => {
    const cuerpo = await request.json().catch(() => null);
    const token = typeof cuerpo?.token === 'string' ? cuerpo.token.trim() : '';
    const valido = Boolean(
      token && token !== 'token-vencido' && !tokensRecuperacionUsados.has(token),
    );
    return HttpResponse.json({ datos: { valido } });
  }),

  http.post(api('/auth/restablecer-contrasena'), async ({ request }) => {
    const cuerpo = await request.json().catch(() => null);
    const token = typeof cuerpo?.token === 'string' ? cuerpo.token.trim() : '';
    const contrasenaNueva =
      typeof cuerpo?.contrasenaNueva === 'string' ? cuerpo.contrasenaNueva : '';

    const detalles = [];
    if (!token) detalles.push({ campo: 'token', mensaje: 'Es obligatorio.' });
    if (contrasenaNueva.length < 10) {
      detalles.push({ campo: 'contrasenaNueva', mensaje: 'Debe tener al menos 10 caracteres.' });
    } else if (contrasenaNueva.length > 200) {
      detalles.push({
        campo: 'contrasenaNueva',
        mensaje: 'Debe tener como máximo 200 caracteres.',
      });
    }
    if (detalles.length) {
      return error(400, 'VALIDACION', 'Los datos enviados no son válidos.', detalles);
    }

    if (token === 'token-vencido' || tokensRecuperacionUsados.has(token)) {
      return errorDeCampo('token', 'El enlace no es válido o ya venció. Pide uno nuevo.');
    }

    tokensRecuperacionUsados.add(token);
    return new HttpResponse(null, { status: 204 });
  }),
  // ---- Multimedia (docs/api/admin.md §2) ----

  http.get(api('/admin/multimedia'), ({ request }) => {
    const usuario = obtenerSesionMock();
    if (!usuario) return sinSesion();

    const parametros = new URL(request.url).searchParams;
    const slug = parametros.get('sede');
    // Una sede inexistente no es error: el Administrador recibe la lista vacía (como la API).
    // Fuera del Administrador, la sede se fuerza a la propia; pedir otra es 403.
    if (!esAdministrador(usuario) && slug && slug !== usuario.sede.slug) return otraSede();
    const slugSede = esAdministrador(usuario) ? slug : usuario.sede.slug;

    const resultado = listarArchivos(parametros, { slugSede });
    if (resultado.detalles)
      return error(400, 'VALIDACION', 'Los parámetros de la consulta no son válidos.', resultado.detalles);
    return HttpResponse.json({ datos: resultado.datos, paginacion: resultado.paginacion });
  }),

  http.post(api('/admin/multimedia'), async ({ request }) => {
    const usuario = obtenerSesionMock();
    if (!usuario) return sinSesion();
    if (!tienePermiso(usuario, 'multimedia.subir')) return sinPermiso('Tu rol no tiene permiso para subir archivos.');

    if (!(request.headers.get('content-type') ?? '').includes('multipart/form-data'))
      return error(415, 'TIPO_NO_PERMITIDO', 'La petición debe enviarse como multipart/form-data.');

    let formulario;
    try {
      formulario = await request.formData();
    } catch {
      return error(400, 'VALIDACION', 'El formulario enviado no es válido.');
    }

    const archivos = formulario.getAll('archivo').filter((valor) => typeof valor !== 'string');
    if (archivos.length !== 1)
      return errorDeCampo('archivo', archivos.length === 0 ? 'Debes enviar un archivo.' : 'Envía un solo archivo.');

    const textoAlternativo = formulario.get('textoAlternativo');
    if (typeof textoAlternativo === 'string' && textoAlternativo.length > 255)
      return errorDeCampo('textoAlternativo', 'El texto alternativo puede tener hasta 255 caracteres.');

    const invalido = validarArchivo(archivos[0]);
    if (invalido) return error(invalido.estado, invalido.codigo, invalido.mensaje);

    const nuevo = crearArchivo({ archivo: archivos[0], textoAlternativo, usuario });
    return HttpResponse.json({ datos: nuevo }, { status: 201, headers: { Location: `/api/admin/multimedia/${nuevo.id}` } });
  }),

  http.patch(api('/admin/multimedia/:id'), async ({ request, params }) => {
    const usuario = obtenerSesionMock();
    if (!usuario) return sinSesion();
    if (!tienePermiso(usuario, 'multimedia.subir')) return sinPermiso('Tu rol no tiene permiso para editar archivos.');

    const { archivo, respuesta } = leerArchivo(params.id, usuario);
    if (respuesta) return respuesta;

    const cuerpo = await request.json().catch(() => null);
    if (!cuerpo || !('textoAlternativo' in cuerpo))
      return errorDeCampo('textoAlternativo', 'Indica el texto alternativo (o null para borrarlo).');
    const { textoAlternativo } = cuerpo;
    if (textoAlternativo !== null && typeof textoAlternativo !== 'string')
      return errorDeCampo('textoAlternativo', 'El texto alternativo debe ser un texto.');
    if (textoAlternativo?.length > 255)
      return errorDeCampo('textoAlternativo', 'El texto alternativo puede tener hasta 255 caracteres.');

    return HttpResponse.json({ datos: cambiarTextoAlternativo(archivo.id, textoAlternativo || null) });
  }),

  http.delete(api('/admin/multimedia/:id'), ({ params }) => {
    const usuario = obtenerSesionMock();
    if (!usuario) return sinSesion();
    if (!tienePermiso(usuario, 'multimedia.eliminar')) return sinPermiso('Tu rol no tiene permiso para eliminar archivos.');

    const { archivo, respuesta } = leerArchivo(params.id, usuario);
    if (respuesta) return respuesta;

    // Fuera del Administrador, cada usuario solo borra lo que subió.
    if (!esAdministrador(usuario) && archivo.subidoPor.id !== usuario.id)
      return sinPermiso('Solo puedes eliminar los archivos que subiste.');

    if (archivo.enUso)
      return error(409, 'CONFLICTO', 'El archivo está en uso y no se puede eliminar.', [
        { campo: 'id', mensaje: USO_DE_ARCHIVOS[archivo.id] ?? 'Está en uso en otro contenido.' },
      ]);

    eliminarArchivo(archivo.id);
    return new HttpResponse(null, { status: 204 });
  }),

  // ---- Publicaciones (docs/api/admin.md §3) ----
  ...handlersPublicaciones,

  // ---- Eventos (docs/api/admin.md §4) ----
  ...handlersEventos,

  // ---- Proclamas (docs/api/admin.md §10) ----
  ...handlersProclamas,

  // ---- Boletines (docs/api/admin.md §11) ----
  ...handlersBoletines,

  // ---- Documentación de la API (OLA-1 §2.1) ----
  ...handlersDocumentacion,
];
