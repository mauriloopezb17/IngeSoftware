// Controladores HTTP de usuarios en el panel CMS (/api/admin/usuarios).
import * as servicio from '../services/adminUsuarios.service.js';
import { contextoDe } from '../services/bitacora.service.js';

export async function listar(req, res) {
  const consulta =
    req.sedeFiltro !== undefined
      ? { ...req.validado.query, sede: req.sedeFiltro }
      : req.validado.query;
  const resultado = await servicio.listarUsuarios(consulta);
  res.json(resultado);
}

export async function detalle(req, res) {
  const datos = await servicio.obtenerUsuario(req.validado.params.id);
  res.json({ datos });
}

export async function configuracion(_req, res) {
  res.json({ datos: servicio.obtenerConfiguracion() });
}

export async function crear(req, res) {
  const datos = await servicio.crearUsuario(
    req.validado.body,
    contextoDe(req),
    req.usuario?.fila?.nombre_completo,
  );
  res.status(201).location(`/api/admin/usuarios/${datos.id}`).json({ datos });
}

export async function editar(req, res) {
  const datos = await servicio.actualizarUsuario(
    req.usuario,
    req.validado.params.id,
    req.validado.body,
    contextoDe(req),
  );
  res.json({ datos });
}

export async function restablecerContrasena(req, res) {
  await servicio.restablecerContrasena(
    req.validado.params.id,
    req.validado.body.contrasenaNueva,
    contextoDe(req),
  );
  res.status(204).end();
}

export async function reenviarInvitacion(req, res) {
  await servicio.reenviarInvitacion(req.validado.params.id, req.usuario?.fila?.nombre_completo);
  res.status(204).end();
}

export async function enviarEnlaceContrasena(req, res) {
  await servicio.enviarEnlaceContrasena(req.validado.params.id, req.log);
  res.status(204).end();
}
