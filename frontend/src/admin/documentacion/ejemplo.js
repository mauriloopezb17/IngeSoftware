// Documento OpenAPI 3.1 de ejemplo para los mocks del visor (OLA-1 §2.2).
// Cubre los 4 grupos, rutas públicas y del panel, multipart, CSV, $ref, allOf/oneOf,
// tipos anulables, enums, x-permisos simples y múltiples y errores comunes.

export const ETAG_EJEMPLO = '"swagger-ejemplo-v1"';

export const DOCUMENTO_OPENAPI_EJEMPLO = {
  openapi: '3.1.0',
  info: {
    title: 'API Parroquia Señor de la Exaltación',
    version: '1.0.0',
    description: [
      'Contrato oficial de la API REST del **portal público** y del **panel de gestión (CMS)**.',
      '',
      '- Todas las respuestas exitosas usan UTF-8 y el envoltorio `{ "datos": ... }` (salvo `/salud` y descargas).',
      '- Las fechas usan la zona horaria de Bolivia (`America/La_Paz`, `-04:00`).',
      '- Consulta [las convenciones generales](https://parroquia.example.org/docs/convenciones) para más detalles.',
      '',
      '| Código | Significado |',
      '| --- | --- |',
      '| `400` | Datos de entrada inválidos |',
      '| `401` | Sesión no iniciada o expirada |',
      '| `403` | Sin permisos para la operación |',
    ].join('\n'),
  },
  servers: [{ url: '/api', description: 'Servidor de la API parroquial' }],
  'x-tagGroups': [
    { name: 'Portal público', tags: ['Publicaciones del portal'] },
    { name: 'Sesión y cuenta', tags: ['Sesión'] },
    { name: 'Panel de gestión', tags: ['Multimedia', 'Publicaciones', 'Usuarios'] },
    { name: 'Documentación', tags: ['Documentación'] },
  ],
  tags: [
    { name: 'Publicaciones del portal', description: 'Lecturas públicas de noticias y avisos por sede.' },
    { name: 'Sesión', description: 'Inicio y cierre de sesión del panel CMS.' },
    { name: 'Multimedia', description: 'Biblioteca de imágenes y documentos de la sede.' },
    { name: 'Publicaciones', description: 'Gestión de noticias y avisos en el panel.' },
    { name: 'Usuarios', description: 'Administración y exportación de cuentas del panel.' },
    { name: 'Documentación', description: 'Contrato OpenAPI 3.1 disponible solo para el Administrador.' },
  ],
  paths: {
    '/sedes/{sede}/publicaciones': {
      get: {
        operationId: 'listarPublicacionesPublicas',
        summary: 'Listar publicaciones publicadas de una sede',
        description: 'Devuelve noticias y avisos vigentes ordenados del más reciente al más antiguo.\n\n- Acepta filtros por `tipo` y búsqueda de texto.\n- Respuesta cacheada en Redis.',
        tags: ['Publicaciones del portal'],
        security: [],
        parameters: [
          { $ref: '#/components/parameters/Sede' },
          { $ref: '#/components/parameters/Pagina' },
          { $ref: '#/components/parameters/PorPagina' },
          { $ref: '#/components/parameters/Buscar' },
          {
            name: 'tipo',
            in: 'query',
            required: false,
            description: 'Filtra por tipo de publicación.',
            schema: { type: 'string', enum: ['NOTICIA', 'AVISO', 'NOTA_DE_PRENSA'] },
          },
        ],
        responses: {
          200: {
            description: 'Listado paginado de publicaciones.',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['datos', 'paginacion'],
                  properties: {
                    datos: { type: 'array', items: { $ref: '#/components/schemas/PublicacionResumen' } },
                    paginacion: { $ref: '#/components/schemas/Paginacion' },
                  },
                },
                example: {
                  datos: [
                    {
                      id: 12,
                      titulo: 'Celebración de Semana Santa (de ejemplo)',
                      tipo: 'AVISO',
                      resumen: 'Horarios especiales para el Triduo Pascual en Obrajes.',
                      imagenPortada: null,
                    },
                  ],
                  paginacion: { pagina: 1, porPagina: 10, total: 1, totalPaginas: 1 },
                },
              },
            },
          },
          400: { $ref: '#/components/responses/ErrorValidacion' },
          404: { $ref: '#/components/responses/NoEncontrado' },
        },
      },
    },
    '/auth/login': {
      post: {
        operationId: 'iniciarSesion',
        summary: 'Iniciar sesión en el panel CMS',
        description: 'Valida correo y contraseña y emite la cookie `parroquia_sesion`. Tras 5 intentos fallidos en 15 minutos responde `429`.',
        tags: ['Sesión'],
        security: [],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['correo', 'contrasena'],
                additionalProperties: false,
                properties: {
                  correo: { type: 'string', format: 'email', maxLength: 120, description: 'Correo registrado en el panel.' },
                  contrasena: { type: 'string', minLength: 8, maxLength: 200, writeOnly: true, description: 'Contraseña de acceso.' },
                },
              },
              example: { correo: 'admin@parroquia.test', contrasena: '********' },
            },
          },
        },
        responses: {
          200: {
            description: 'Sesión iniciada correctamente.',
            headers: {
              'Set-Cookie': {
                description: 'Cookie httpOnly `parroquia_sesion` con el JWT.',
                schema: { type: 'string' },
              },
            },
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['datos'],
                  properties: { datos: { $ref: '#/components/schemas/UsuarioSesion' } },
                },
                example: {
                  datos: {
                    id: 1,
                    nombreCompleto: 'Administrador (de ejemplo)',
                    correo: 'admin@parroquia.test',
                    rol: { codigo: 'ADMINISTRADOR', nombre: 'Administrador' },
                  },
                },
              },
            },
          },
          400: { $ref: '#/components/responses/ErrorValidacion' },
          401: { $ref: '#/components/responses/NoAutenticado' },
          429: { $ref: '#/components/responses/DemasiadasSolicitudes' },
        },
      },
    },
    '/admin/multimedia': {
      post: {
        operationId: 'subirArchivoMultimedia',
        summary: 'Subir un archivo a la biblioteca multimedia',
        description: 'Recibe una imagen o documento PDF en `multipart/form-data` y lo asocia a la sede del usuario.',
        tags: ['Multimedia'],
        security: [{ cookieSesion: [] }],
        'x-permisos': ['multimedia.subir'],
        requestBody: {
          required: true,
          content: {
            'multipart/form-data': {
              schema: {
                type: 'object',
                required: ['archivo'],
                properties: {
                  archivo: { type: 'string', format: 'binary', description: 'Imagen (WebP, JPEG, PNG) o PDF.' },
                  textoAlternativo: { type: ['string', 'null'], maxLength: 255, description: 'Descripción accesible de la imagen.' },
                },
              },
              example: { textoAlternativo: 'Templo parroquial (de ejemplo)' },
            },
          },
        },
        responses: {
          201: {
            description: 'Archivo subido y registrado.',
            headers: {
              Location: { description: 'Ruta del recurso creado.', schema: { type: 'string' } },
            },
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['datos'],
                  properties: { datos: { $ref: '#/components/schemas/ArchivoMultimedia' } },
                },
                example: {
                  datos: {
                    id: 31,
                    url: '/media/seed/templo-ejemplo.webp',
                    textoAlternativo: 'Templo parroquial (de ejemplo)',
                    tipoMime: 'image/webp',
                  },
                },
              },
            },
          },
          400: { $ref: '#/components/responses/ErrorValidacion' },
          401: { $ref: '#/components/responses/NoAutenticado' },
          403: { $ref: '#/components/responses/SinPermiso' },
          503: { $ref: '#/components/responses/ServicioNoDisponible' },
        },
      },
    },
    '/admin/multimedia/{id}': {
      delete: {
        operationId: 'eliminarArchivoMultimedia',
        summary: 'Eliminar un archivo de la biblioteca',
        description: 'Elimina el archivo si no está en uso en publicaciones, eventos o boletines.',
        tags: ['Multimedia'],
        security: [{ cookieSesion: [] }],
        'x-permisos': ['multimedia.eliminar'],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            description: 'Identificador numérico del archivo.',
            schema: { type: 'integer', minimum: 1 },
          },
        ],
        responses: {
          204: { description: 'Archivo eliminado sin cuerpo de respuesta.' },
          401: { $ref: '#/components/responses/NoAutenticado' },
          403: { $ref: '#/components/responses/SinPermiso' },
          404: { $ref: '#/components/responses/NoEncontrado' },
          409: { $ref: '#/components/responses/Conflicto' },
        },
      },
    },
    '/admin/publicaciones/{id}': {
      patch: {
        operationId: 'actualizarPublicacion',
        summary: 'Actualizar parcialmente una publicación',
        description: 'Permite editar título, resumen o bloques de contenido de una noticia o aviso.',
        tags: ['Publicaciones'],
        security: [{ cookieSesion: [] }],
        'x-permisos': ['noticias.redactar', 'avisos.gestionar'],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            description: 'Identificador de la publicación.',
            schema: { type: 'integer', minimum: 1 },
          },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                additionalProperties: false,
                properties: {
                  titulo: { type: 'string', minLength: 3, maxLength: 180 },
                  resumen: { type: ['string', 'null'], maxLength: 400 },
                  etiquetaLegada: { type: ['string', 'null'], deprecated: true, description: 'Campo obsoleto, usar categorías.' },
                  bloques: { type: 'array', minItems: 0, maxItems: 50, items: { $ref: '#/components/schemas/BloqueContenido' } },
                },
              },
              example: {
                titulo: 'Encuentro juvenil parroquial (de ejemplo)',
                resumen: 'Invitación abierta para este sábado.',
                bloques: [{ tipo: 'parrafo', texto: 'Nos reunimos a las 16:00 en el salón parroquial.' }],
              },
            },
          },
        },
        responses: {
          200: {
            description: 'Publicación actualizada.',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['datos'],
                  properties: { datos: { $ref: '#/components/schemas/PublicacionCompleta' } },
                },
                example: {
                  datos: {
                    id: 12,
                    titulo: 'Encuentro juvenil parroquial (de ejemplo)',
                    tipo: 'NOTICIA',
                    resumen: 'Invitación abierta para este sábado.',
                    imagenPortada: null,
                    estado: 'BORRADOR',
                    creadoEn: '2026-11-14T11:00:00-04:00',
                  },
                },
              },
            },
          },
          400: { $ref: '#/components/responses/ErrorValidacion' },
          401: { $ref: '#/components/responses/NoAutenticado' },
          403: { $ref: '#/components/responses/SinPermiso' },
          404: { $ref: '#/components/responses/NoEncontrado' },
        },
      },
    },
    '/admin/usuarios/exportar': {
      get: {
        operationId: 'exportarUsuariosCsv',
        summary: 'Exportar listado de usuarios en CSV',
        description: 'Genera un archivo CSV UTF-8 con BOM aplicando los filtros activos.',
        tags: ['Usuarios'],
        security: [{ cookieSesion: [] }],
        'x-permisos': ['usuarios.exportar'],
        parameters: [
          { $ref: '#/components/parameters/Buscar' },
          {
            name: 'rol',
            in: 'query',
            required: false,
            description: 'Filtrar por código de rol.',
            schema: { type: 'string', enum: ['ADMINISTRADOR', 'PARROCO', 'SECRETARIA', 'MARKETING', 'COORDINADOR'] },
          },
        ],
        responses: {
          200: {
            description: 'Archivo CSV con las cuentas filtradas.',
            headers: {
              'Content-Disposition': {
                description: 'Nombre sugerido para la descarga.',
                schema: { type: 'string', default: 'attachment; filename="usuarios.csv"' },
              },
            },
            content: {
              'text/csv': {
                schema: { type: 'string' },
                example: 'id,nombreCompleto,correo,rol\n1,"Administrador (de ejemplo)",admin@parroquia.test,ADMINISTRADOR',
              },
            },
          },
          401: { $ref: '#/components/responses/NoAutenticado' },
          403: { $ref: '#/components/responses/SinPermiso' },
        },
      },
    },
    '/admin/documentacion': {
      get: {
        operationId: 'obtenerDocumentacionApi',
        summary: 'Obtener el contrato OpenAPI 3.1 en JSON',
        description: 'Devuelve el documento `swagger.yaml` convertido a JSON. Solo accesible para el Administrador.',
        tags: ['Documentación'],
        security: [{ cookieSesion: [] }],
        'x-permisos': ['documentacion.ver'],
        responses: {
          200: {
            description: 'Documento OpenAPI completo.',
            headers: {
              ETag: { description: 'Huella SHA-256 del documento.', schema: { type: 'string' } },
              'Cache-Control': { description: 'Política de caché privada.', schema: { type: 'string', default: 'private, no-cache' } },
            },
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['datos'],
                  properties: { datos: { type: 'object', additionalProperties: true } },
                },
                example: { datos: { openapi: '3.1.0', info: { title: 'API Parroquia', version: '1.0.0' } } },
              },
            },
          },
          401: { $ref: '#/components/responses/NoAutenticado' },
          403: { $ref: '#/components/responses/SinPermiso' },
          503: { $ref: '#/components/responses/ServicioNoDisponible' },
        },
      },
    },
    '/admin/documentacion/swagger.yaml': {
      get: {
        operationId: 'descargarSwaggerYaml',
        summary: 'Descargar el archivo swagger.yaml original',
        description: 'Descarga el contrato OpenAPI en formato YAML tal como está en el repositorio.',
        tags: ['Documentación'],
        security: [{ cookieSesion: [] }],
        'x-permisos': ['documentacion.ver'],
        responses: {
          200: {
            description: 'Archivo YAML listo para descargar.',
            headers: {
              'Content-Disposition': {
                description: 'Descarga como adjunto.',
                schema: { type: 'string', default: 'attachment; filename="swagger.yaml"' },
              },
            },
            content: {
              'application/yaml': {
                schema: { type: 'string' },
                example: 'openapi: 3.1.0\ninfo:\n  title: API Parroquia Señor de la Exaltación\n  version: 1.0.0',
              },
            },
          },
          401: { $ref: '#/components/responses/NoAutenticado' },
          403: { $ref: '#/components/responses/SinPermiso' },
          503: { $ref: '#/components/responses/ServicioNoDisponible' },
        },
      },
    },
  },
  components: {
    securitySchemes: {
      cookieSesion: {
        type: 'apiKey',
        in: 'cookie',
        name: 'parroquia_sesion',
        description: 'Cookie httpOnly emitida al iniciar sesión en `/api/auth/login`.',
      },
    },
    parameters: {
      Sede: {
        name: 'sede',
        in: 'path',
        required: true,
        description: 'Slug de la sede parroquial.',
        schema: { type: 'string', pattern: '^[a-z0-9-]+$', default: 'senor-de-la-exaltacion' },
      },
      Pagina: {
        name: 'pagina',
        in: 'query',
        required: false,
        description: 'Número de página (desde 1).',
        schema: { type: 'integer', minimum: 1, default: 1 },
      },
      PorPagina: {
        name: 'porPagina',
        in: 'query',
        required: false,
        description: 'Cantidad de resultados por página.',
        schema: { type: 'integer', minimum: 1, maximum: 50, default: 10 },
      },
      Buscar: {
        name: 'buscar',
        in: 'query',
        required: false,
        description: 'Texto de búsqueda.',
        schema: { type: 'string', maxLength: 100 },
      },
    },
    responses: {
      ErrorValidacion: {
        description: 'Los datos enviados no cumplen la validación.',
        content: {
          'application/json': {
            schema: { $ref: '#/components/schemas/Error' },
            example: {
              error: {
                codigo: 'VALIDACION',
                mensaje: 'Los datos enviados no son válidos.',
                detalles: [{ campo: 'titulo', mensaje: 'El título es obligatorio.' }],
              },
            },
          },
        },
      },
      NoAutenticado: {
        description: 'Sin sesión activa o credenciales inválidas.',
        content: {
          'application/json': {
            schema: { $ref: '#/components/schemas/Error' },
            example: { error: { codigo: 'NO_AUTENTICADO', mensaje: 'Tu sesión expiró. Vuelve a iniciar sesión.', detalles: [] } },
          },
        },
      },
      SinPermiso: {
        description: 'El rol actual no tiene permiso para esta operación.',
        content: {
          'application/json': {
            schema: { $ref: '#/components/schemas/Error' },
            example: { error: { codigo: 'SIN_PERMISO', mensaje: 'Solo un administrador puede ver la documentación de la API.', detalles: [] } },
          },
        },
      },
      NoEncontrado: {
        description: 'El recurso solicitado no existe.',
        content: {
          'application/json': {
            schema: { $ref: '#/components/schemas/Error' },
            example: { error: { codigo: 'NO_ENCONTRADO', mensaje: 'El recurso solicitado no existe.', detalles: [] } },
          },
        },
      },
      Conflicto: {
        description: 'El recurso está en uso o entra en conflicto con otro registro.',
        content: {
          'application/json': {
            schema: { $ref: '#/components/schemas/Error' },
            example: { error: { codigo: 'CONFLICTO', mensaje: 'El archivo está en uso y no se puede eliminar.', detalles: [] } },
          },
        },
      },
      DemasiadasSolicitudes: {
        description: 'Se superó el límite de peticiones permitido.',
        headers: {
          'Retry-After': { description: 'Segundos hasta poder reintentar.', schema: { type: 'integer', minimum: 1 } },
        },
        content: {
          'application/json': {
            schema: { $ref: '#/components/schemas/Error' },
            example: { error: { codigo: 'DEMASIADAS_SOLICITUDES', mensaje: 'Demasiados intentos fallidos. Vuelve a intentarlo en 15 minutos.', detalles: [] } },
          },
        },
      },
      ServicioNoDisponible: {
        description: 'El servicio externo o archivo requerido no está disponible.',
        content: {
          'application/json': {
            schema: { $ref: '#/components/schemas/Error' },
            example: { error: { codigo: 'SERVICIO_NO_DISPONIBLE', mensaje: 'La documentación no está disponible en este momento.', detalles: [] } },
          },
        },
      },
    },
    schemas: {
      Error: {
        type: 'object',
        required: ['error'],
        properties: {
          error: {
            type: 'object',
            required: ['codigo', 'mensaje', 'detalles'],
            properties: {
              codigo: { type: 'string', description: 'Código de error estable.' },
              mensaje: { type: 'string', description: 'Mensaje legible en español.' },
              detalles: { type: 'array', items: { $ref: '#/components/schemas/DetalleError' } },
            },
          },
        },
      },
      DetalleError: {
        type: 'object',
        required: ['campo', 'mensaje'],
        properties: {
          campo: { type: 'string' },
          mensaje: { type: 'string' },
        },
      },
      Paginacion: {
        type: 'object',
        required: ['pagina', 'porPagina', 'total', 'totalPaginas'],
        properties: {
          pagina: { type: 'integer', minimum: 1 },
          porPagina: { type: 'integer', minimum: 1 },
          total: { type: 'integer', minimum: 0 },
          totalPaginas: { type: 'integer', minimum: 0 },
        },
      },
      ArchivoMultimedia: {
        type: 'object',
        required: ['id', 'url', 'textoAlternativo', 'tipoMime'],
        properties: {
          id: { type: 'integer', readOnly: true },
          url: { type: 'string', format: 'uri-reference' },
          textoAlternativo: { type: ['string', 'null'] },
          tipoMime: { type: 'string' },
        },
      },
      UsuarioSesion: {
        type: 'object',
        required: ['id', 'nombreCompleto', 'correo', 'rol'],
        properties: {
          id: { type: 'integer', readOnly: true },
          nombreCompleto: { type: 'string' },
          correo: { type: 'string', format: 'email' },
          rol: {
            type: 'object',
            required: ['codigo', 'nombre'],
            properties: {
              codigo: { type: 'string', enum: ['ADMINISTRADOR', 'PARROCO', 'SECRETARIA', 'MARKETING', 'COORDINADOR'] },
              nombre: { type: 'string' },
            },
          },
        },
      },
      PublicacionResumen: {
        type: 'object',
        required: ['id', 'titulo', 'tipo'],
        properties: {
          id: { type: 'integer', readOnly: true },
          titulo: { type: 'string' },
          tipo: { type: 'string', enum: ['NOTICIA', 'AVISO', 'NOTA_DE_PRENSA'] },
          resumen: { type: ['string', 'null'] },
          imagenPortada: { oneOf: [{ $ref: '#/components/schemas/ArchivoMultimedia' }, { type: 'null' }] },
        },
      },
      PublicacionCompleta: {
        allOf: [
          { $ref: '#/components/schemas/PublicacionResumen' },
          {
            type: 'object',
            required: ['estado', 'creadoEn'],
            properties: {
              estado: { type: 'string', enum: ['BORRADOR', 'EN_REVISION', 'PUBLICADO', 'ARCHIVADO'] },
              creadoEn: { type: 'string', format: 'date-time', readOnly: true },
            },
          },
        ],
      },
      BloqueContenido: {
        oneOf: [
          {
            type: 'object',
            required: ['tipo', 'texto'],
            properties: {
              tipo: { type: 'string', const: 'parrafo' },
              texto: { type: 'string' },
            },
          },
          {
            type: 'object',
            required: ['tipo', 'archivoId'],
            properties: {
              tipo: { type: 'string', const: 'imagen' },
              archivoId: { type: 'integer', minimum: 1 },
            },
          },
        ],
      },
    },
  },
};

export const SWAGGER_YAML_EJEMPLO = `openapi: 3.1.0
info:
  title: ${DOCUMENTO_OPENAPI_EJEMPLO.info.title}
  version: ${DOCUMENTO_OPENAPI_EJEMPLO.info.version}
servers:
  - url: /api
    description: Servidor de la API parroquial
`;
