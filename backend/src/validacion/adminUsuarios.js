// Validación de usuarios del panel CMS (docs/api/admin.md, sección 14).
import { z } from 'zod';
import '../config/zod.js';
import { ROLES } from '../constantes/catalogos.js';
import { contrasenaNueva } from '../utils/contrasenas.js';
import { correoUsuario } from './auth.js';
import { booleanoQuery, esquemaListado, id, listaCodigos, slug } from './comunes.js';

const ENTERO_MAXIMO_PG = 2_147_483_647;

const idEntero = z
  .number({ error: 'Debe ser un número entero.' })
  .int('Debe ser un número entero.')
  .positive('Debe ser un número positivo.')
  .max(ENTERO_MAXIMO_PG, 'El número es demasiado grande.');

export const nombreCompletoUsuario = z
  .string()
  .trim()
  .min(1, 'El nombre completo es obligatorio.')
  .max(120, 'El nombre completo puede tener hasta 120 caracteres.');

const MENSAJE_TELEFONO =
  'Escribe un número de 7 a 15 dígitos, por ejemplo 71234567 o +59171234567.';

export const telefonoUsuario = z
  .string({ error: 'Debe ser un número de teléfono.' })
  .trim()
  .transform((valor, ctx) => {
    if (valor === '') return null;
    if (!/^[+]?[\d\s().-]+$/.test(valor)) {
      ctx.addIssue({ code: 'custom', message: MENSAJE_TELEFONO });
      return z.NEVER;
    }
    const digitos = valor.replace(/\D/g, '');
    if (digitos.length < 7 || digitos.length > 15) {
      ctx.addIssue({ code: 'custom', message: MENSAJE_TELEFONO });
      return z.NEVER;
    }
    return (valor.startsWith('+') ? '+' : '') + digitos;
  })
  .nullable();

export const cargoUsuario = z
  .string({ error: 'Debe ser un texto.' })
  .trim()
  .max(80, 'El cargo puede tener hasta 80 caracteres.')
  .transform((valor) => (valor === '' ? null : valor))
  .nullable();

const rolCodigo = z.enum(ROLES.codigos, {
  error: `Debe ser uno de: ${ROLES.codigos.join(', ')}.`,
});

export const paramsUsuario = z.object({ id });

export const ESTADOS_ACCESO_USUARIO = ['ACTIVA', 'INVITACION_PENDIENTE', 'INVITACION_VENCIDA'];

export const consultaUsuarios = esquemaListado({
  conBuscar: true,
  filtros: {
    rol: listaCodigos(ROLES.codigos).optional(),
    sede: slug.optional(),
    activo: booleanoQuery.optional(),
    estadoAcceso: z
      .enum(ESTADOS_ACCESO_USUARIO, {
        error: `Debe ser uno de: ${ESTADOS_ACCESO_USUARIO.join(', ')}.`,
      })
      .optional(),
  },
  ordenes: ['nombreCompleto', '-nombreCompleto'],
  ordenPredeterminado: 'nombreCompleto',
});

const listaGrupoIds = z
  .array(idEntero, { error: 'Debe ser una lista de identificadores.' })
  .max(50, 'Se aceptan hasta 50 grupos.')
  .transform((lista) => [...new Set(lista)]);

export const cuerpoCrearUsuario = z
  .strictObject({
    nombreCompleto: nombreCompletoUsuario,
    correo: correoUsuario,
    telefono: telefonoUsuario.optional().default(null),
    cargo: cargoUsuario.optional().default(null),
    rol: rolCodigo,
    sedeId: idEntero.nullable().optional().default(null),
    contrasena: contrasenaNueva.optional(),
    enviarInvitacion: z.boolean().optional().default(false),
    activo: z.boolean().optional().default(true),
    grupoIds: listaGrupoIds.optional(),
  })
  .superRefine((datos, ctx) => {
    const tieneContrasena = datos.contrasena !== undefined;
    if (tieneContrasena && datos.enviarInvitacion) {
      ctx.addIssue({
        code: 'custom',
        path: ['enviarInvitacion'],
        message: 'Elige enviar invitación o escribir una contraseña inicial, no ambas.',
      });
    } else if (!tieneContrasena && !datos.enviarInvitacion) {
      ctx.addIssue({
        code: 'custom',
        path: ['contrasena'],
        message: 'Escribe una contraseña inicial o marca enviar invitación por correo.',
      });
    }
    if (datos.enviarInvitacion && datos.activo === false) {
      ctx.addIssue({
        code: 'custom',
        path: ['activo'],
        message: 'No puedes enviar una invitación a una cuenta inactiva.',
      });
    }
  });

export const cuerpoEditarUsuario = z.strictObject({
  nombreCompleto: nombreCompletoUsuario.optional(),
  correo: correoUsuario.optional(),
  telefono: telefonoUsuario.optional(),
  cargo: cargoUsuario.optional(),
  rol: rolCodigo.optional(),
  sedeId: idEntero.nullable().optional(),
  activo: z.boolean().optional(),
  dosPasosExigido: z.boolean().optional(),
  grupoIds: listaGrupoIds.optional(),
});

export const cuerpoRestablecerContrasena = z.strictObject({
  contrasenaNueva,
});
