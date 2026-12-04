// Rutas de sesión del panel (contrato: docs/api/autenticacion.md).
//   POST  /api/auth/login
//   POST  /api/auth/login/verificar
//   POST  /api/auth/login/reenviar-codigo
//   POST  /api/auth/logout
//   GET   /api/auth/yo
//   PATCH /api/auth/yo
//   POST  /api/auth/cambiar-contrasena
//   POST  /api/auth/recuperar-contrasena
//   POST  /api/auth/restablecer-contrasena/validar
//   POST  /api/auth/restablecer-contrasena
import { Router } from 'express';
import * as auth from '../controllers/auth.controller.js';
import * as cuenta from '../controllers/cuenta.controller.js';
import { autenticar } from '../middlewares/autenticar.js';
import { validar } from '../middlewares/validar.js';
import {
  cuerpoCambiarContrasena,
  cuerpoLogin,
  cuerpoRecuperarContrasena,
  cuerpoRestablecerContrasena,
  cuerpoValidarTokenRecuperacion,
  cuerpoVerificarCodigoLogin,
} from '../validacion/auth.js';
import { cuerpoEditarCuenta } from '../validacion/cuenta.js';

const router = Router();

router.post('/login', validar({ body: cuerpoLogin }), auth.login);
router.post(
  '/login/verificar',
  validar({ body: cuerpoVerificarCodigoLogin }),
  auth.verificarCodigoLogin,
);
router.post('/login/reenviar-codigo', auth.reenviarCodigoLogin);
router.post('/logout', auth.logout);
router.get('/yo', autenticar, auth.yo);
router.patch('/yo', autenticar, validar({ body: cuerpoEditarCuenta }), cuenta.editarYo);
router.post(
  '/cambiar-contrasena',
  autenticar,
  validar({ body: cuerpoCambiarContrasena }),
  auth.cambiarContrasena,
);

// Bloque B (ola 1): recuperación de contraseña por correo
router.post(
  '/recuperar-contrasena',
  validar({ body: cuerpoRecuperarContrasena }),
  auth.recuperarContrasena,
);
router.post(
  '/restablecer-contrasena/validar',
  validar({ body: cuerpoValidarTokenRecuperacion }),
  auth.validarTokenRecuperacion,
);
router.post(
  '/restablecer-contrasena',
  validar({ body: cuerpoRestablecerContrasena }),
  auth.restablecerContrasena,
);

export default router;
