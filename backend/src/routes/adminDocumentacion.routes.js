// Rutas de documentación OpenAPI del panel (OLA-1 §2.1): solo Administrador.
import { Router } from 'express';
import { PERMISOS } from '../constantes/permisos.js';
import * as controlador from '../controllers/adminDocumentacion.controller.js';
import { requerirPermiso } from '../middlewares/autorizar.js';

const router = Router();
const soloAdministrador = requerirPermiso(
  PERMISOS.DOCUMENTACION_VER,
  'Solo un administrador puede ver la documentación de la API.',
);

router.get('/', soloAdministrador, controlador.obtenerDocumentacionJson);
router.get('/swagger.yaml', soloAdministrador, controlador.descargarSwaggerYaml);

export default router;
