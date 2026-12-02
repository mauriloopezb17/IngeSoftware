# Contrato de la API REST

Contrato entre el backend (`backend/`), el portal público (`frontend/`) y el panel CMS (`frontend/src/admin/`) de la plataforma de la Parroquia Señor de la Exaltación.

- **[swagger.yaml](swagger.yaml)** (OpenAPI 3.1) es la **fuente única de verdad** de los endpoints (`/api/...`): rutas, parámetros, cuerpos, respuestas, ejemplos y permisos (`x-permisos`).
- Los documentos en Markdown (`.md`) siguen explicando las **reglas de negocio**, la máquina de estados, el formato del contenido enriquecido y las convenciones generales.
- Un cambio en la API empieza por actualizar el contrato (`swagger.yaml` y, si aplica, el `.md` correspondiente) en el mismo commit o PR.

## Cómo ver la documentación

- **En el panel CMS** (solo **Administrador**): entra a **Administración → Documentación de la API**, donde también puedes descargar el archivo `swagger.yaml` original (`GET /api/admin/documentacion/swagger.yaml`).
- **En herramientas externas**: copia el contenido de [swagger.yaml](swagger.yaml) y pégalo en `https://editor.swagger.io` (o impórtalo en Postman / Redoc).

## Cómo agregar o modificar una ruta

1. **Edita únicamente dentro de tu bloque** en [swagger.yaml](swagger.yaml) (tanto en `paths` como en `components.schemas`), respetando los comentarios `# >>> nombre (dueño) >>>` … `# <<< nombre <<<` y las convenciones del encabezado del archivo.
2. **Completa la operación**: `operationId` único en camelCase y español, `summary` (≤ 80 caracteres), un único `tag` incluido en `x-tagGroups`, `security` explícito (`[]` o `[{ cookieSesion: [] }]`), `x-permisos` cuando corresponda y ejemplos válidos con datos marcados "(de ejemplo)".
3. **Retira la ruta de pendientes** (si estaba en `backend/tests/contrato/pendientes/`): la prueba de cobertura falla si una ruta ya documentada sigue en pendientes o si una ruta de Express no está documentada.
4. **Verifica en el CI local** ejecutando `npm test` en `backend/`:
   - `swagger-validez.test.js` valida el documento contra el esquema oficial de OpenAPI 3.1, `$ref` internos y todos los `example`.
   - `swagger-cobertura.test.js` compara todas las rutas registradas en Express contra `swagger.yaml` y las listas de pendientes.
   - `swagger-zod.test.js` verifica que los permisos (`x-permisos`), parámetros (`params`, `query`) y cuerpos JSON coincidan con `autorizar.js` y Zod.

## Índice

| Documento                                        | Contenido                                                                                                                                                                                        |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [swagger.yaml](swagger.yaml)                     | Especificación OpenAPI 3.1 oficial de los endpoints de la API (`/api/...`).                                                                                                                      |
| [convenciones.md](convenciones.md)               | Prefijo, formato JSON, fechas, envoltorio `datos`, paginación, errores, sedes y objeto imagen.                                                                                                   |
| [publico.md](publico.md)                         | Endpoints públicos del portal: sede, horarios, servicios, grupos, eventos, publicaciones, proclamas, boletines, videos y páginas.                                                                |
| [autenticacion.md](autenticacion.md)             | Login, logout y usuario actual; cookie JWT, límite de intentos, roles, restricción por sede y matriz de permisos.                                                                                |
| [admin.md](admin.md)                             | Endpoints del panel CMS (`/api/admin`): catálogos, multimedia, publicaciones, eventos, horarios, servicios, grupos, videos, sedes, proclamas, boletines, páginas y bloques, bitácora y usuarios. |
| [estados-publicacion.md](estados-publicacion.md) | Máquina de estados (Borrador, En revisión, Publicado, Archivado), quién hace cada transición, programación y vigencia.                                                                           |
| [contenido.md](contenido.md)                     | Formato del contenido BlockNote de las publicaciones, del contenido de los servicios y de cada tipo de bloque de página.                                                                         |
