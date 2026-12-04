// Manejadores MSW para GET /api/admin/documentacion y /api/admin/documentacion/swagger.yaml.
import { http, HttpResponse } from 'msw';

import { api } from '../../mocks/api.js';
import { DOCUMENTO_OPENAPI_EJEMPLO, ETAG_EJEMPLO, SWAGGER_YAML_EJEMPLO } from '../documentacion/ejemplo.js';
import { obtenerSesionMock } from './sesionMock.js';

function verificarPermisoDocumentacion() {
  const usuario = obtenerSesionMock();
  if (!usuario) {
    return {
      error: HttpResponse.json(
        { error: { codigo: 'NO_AUTENTICADO', mensaje: 'Tu sesión expiró. Vuelve a iniciar sesión.', detalles: [] } },
        { status: 401 },
      ),
    };
  }
  if (!usuario.permisos.includes('documentacion.ver')) {
    return {
      error: HttpResponse.json(
        {
          error: {
            codigo: 'SIN_PERMISO',
            mensaje: 'Solo un administrador puede ver la documentación de la API.',
            detalles: [],
          },
        },
        { status: 403 },
      ),
    };
  }
  return { usuario };
}

export const handlersDocumentacion = [
  http.get(api('/admin/documentacion'), ({ request }) => {
    const auth = verificarPermisoDocumentacion();
    if (auth.error) return auth.error;

    if (request.headers.get('if-none-match') === ETAG_EJEMPLO) {
      return new HttpResponse(null, {
        status: 304,
        headers: {
          'Cache-Control': 'private, no-cache',
          ETag: ETAG_EJEMPLO,
        },
      });
    }

    return HttpResponse.json(
      { datos: DOCUMENTO_OPENAPI_EJEMPLO },
      {
        status: 200,
        headers: {
          'Cache-Control': 'private, no-cache',
          ETag: ETAG_EJEMPLO,
        },
      },
    );
  }),

  http.get(api('/admin/documentacion/swagger.yaml'), () => {
    const auth = verificarPermisoDocumentacion();
    if (auth.error) return auth.error;

    return new HttpResponse(SWAGGER_YAML_EJEMPLO, {
      status: 200,
      headers: {
        'Content-Type': 'application/yaml; charset=utf-8',
        'Content-Disposition': 'attachment; filename="swagger.yaml"',
      },
    });
  }),
];
