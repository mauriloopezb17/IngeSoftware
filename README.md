# Plataforma Web y Sistema de Gestión Parroquial - Pasionistas

## Visión General del Proyecto
El proyecto tiene como objetivo desarrollar una plataforma web e integral de gestión para la congregación pasionista en Bolivia, bajo el dominio institucional pasionistas.org.bo. Inicialmente, el sistema abarcará a la Parroquia Señor de la Exaltación, la Parroquia de la Resurrección y sus capillas dependientes, como la de San Pablo de la Cruz.

### Implementado en la versión 2.0
* **Portal Web Público:** contenido por sede con la jerarquía Parroquia → Capilla → Comunidad; horarios de misas y de atención; sacramentos y grupos pastorales con página propia, galería, contacto y noticias relacionadas; noticias con filtros y paginación; calendario con vista por día y detalle de cada evento; proclamas matrimoniales con historial público y observaciones anónimas (con celular o correo obligatorio); boletines en visor superpuesto con descarga; videos institucionales de YouTube incrustados; buscador global; menú flotante en móvil; mapa y enlaces a redes sociales y WhatsApp.
* **Gestor de Contenidos (CMS):** panel en `/admin` con roles (Administrador, Párroco, Secretaría, Marketing y Coordinador de grupo) y permisos por rol; publicaciones con editor de bloques y estados (Borrador, En revisión, Publicado, Archivado); eventos, horarios, servicios, grupos, videos, sedes, proclamas, boletines, páginas, multimedia y usuarios; bandeja de observaciones a proclamas para el párroco; exportación CSV por pantalla con permiso por rol; bitácora de cambios y registro de consultas sin datos sensibles.
* **Infraestructura:** SPA en React, API REST en Node.js y Express, PostgreSQL 16, caché en Redis 7, archivos en Oracle Cloud Object Storage con CDN, e integración continua en GitHub Actions. La arquitectura vigente está en el [modelo C4 v2](docs/arquitectura/Arquitectura%20C4.md).

### Pospuesto (fuera de la versión 2.0)
* **Asistente virtual:** bot de atención 24/7 por WhatsApp o web y registro de consultas fuera de horario.
* **Integración con Microsoft 365:** sincronización del calendario con el tenant de la parroquia.
* **Sistema de Sacramentos:** registros sacramentales con "Notas Marginales" auditadas en las partidas de bautismo (ej. matrimonios posteriores o nulidades).

El alojamiento definitivo (servidores de la Universidad Católica Boliviana o una infraestructura en la nube) está pendiente de decisión; hoy el sistema corre en un servidor de pruebas.

## Miembros del Equipo (Consultora CodeForge)
El desarrollo y gestión del proyecto está a cargo de la consultora CodeForge, conformada por los siguientes integrantes:
* **Ian Jamid Coaquira Uriarte** (`@3LRexD`): Director de Proyecto y Analista de Sistemas.
* **Mauricio Enrique López Botelo** (`@mauriloopezb17`): Arquitecto de Software y Desarrollador Backend.
* **Alejandro Samiel Trujillo Chuquimia** (`@SamielTrujillo`): Especialista en QA (Calidad) y Desarrollador Frontend.

### Stakeholders Consultados
* **Padre Gregorio y Padre Alberto:** Párrocos principales de la congregación.
* **Ing. Luis Rivera:** Desarrollador del sistema anterior y asesor en infraestructura / Tenant de Microsoft.
* **Daniela:** Encargada de Secretaría y usuaria principal del sistema administrativo.
* **Álvaro:** Encargado de Medios de Comunicación, línea gráfica y diseño.

## Cómo levantar el proyecto por primera vez

Resumen ejecutable para desarrollo local. La guía detallada (reinicio de datos, migraciones manuales y recuperación de acceso) está en [docs/operacion/instalacion-local.md](docs/operacion/instalacion-local.md).

### 1. Requisitos

- **Git**
- **Node.js 22 o superior** (`node --version`)
- **Docker Desktop** abierto y en ejecución (`docker --version`)

### 2. Clonar y levantar la infraestructura

```bash
git clone https://github.com/mauriloopezb17/IngeSoftware.git
cd IngeSoftware
docker compose up -d
```

Espera unos 20 segundos y comprueba que PostgreSQL, Redis y Mailpit están listos:

```bash
docker compose ps
docker logs parroquia-postgres 2>&1 | grep "lista"   # debe mostrar: >> Base db_portal_cms lista
```

> Los scripts de `database/` solo se ejecutan la primera vez, cuando el volumen de PostgreSQL está vacío. Si quieres cargar también los datos de demostración, crea `.env` en la raíz con `CARGAR_DEMO=true` antes de levantar Docker.

### 3. Configurar variables de entorno y arrancar

**Backend** (terminal 1):

```bash
cd backend
cp .env.example .env          # PowerShell: Copy-Item .env.example .env
```

Edita `backend/.env` y reemplaza `JWT_SECRET` por un secreto propio de al menos 32 caracteres:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Instala dependencias y arranca la API:

```bash
npm install
npm run dev
```

**Frontend** (terminal 2, desde la raíz del repositorio):

```bash
cd frontend
cp .env.example .env          # PowerShell: Copy-Item .env.example .env
npm install
npm run dev
```

### 4. Direcciones útiles y cuentas de desarrollo

- **Portal público:** <http://localhost:5173>
- **Panel de gestión (CMS):** <http://localhost:5173/admin/login>
- **Salud de la API:** <http://localhost:3000/api/salud> (responde `"estado": "ok"`)
- **Buzón local de correos (Mailpit):** <http://localhost:8025>

Cuentas iniciales (contraseña común `Parroquia2026!`, solo desarrollo): `admin@parroquia.test` (Administrador), `parroco@parroquia.test` (Párroco), `secretaria@parroquia.test` (Secretaría) y `marketing@parroquia.test` (Marketing). Con datos de demostración se agrega `coordinador@parroquia.test` (Coordinador de grupo).

### 5. Pruebas

```bash
cd backend && npm run lint && npm run format:check && npm test
cd frontend && npm run lint && npm test
cd frontend && npx playwright install chromium && npm run test:e2e
```

### 6. Variables de entorno

#### Backend (`backend/.env`)

**Sin `DATABASE_URL`, `REDIS_URL` y `JWT_SECRET` (mínimo 32 caracteres) la API no arranca.** En producción también es obligatoria `URL_FRONTEND` con `https://` y `JWT_SECRET` no puede conservar el valor de ejemplo.

- **Sin OCI (`OCI_S3_*`, `CDN_PUBLIC_URL`):** la API funciona, pero subir y eliminar archivos en Multimedia responde `503`.
- **Sin correo (`CORREO_TRANSPORTE=desactivado`):** la API funciona, pero recuperar contraseña, invitaciones y verificación en dos pasos responden `503`.

| Variable | Obligatoria | Valor por defecto | Para qué sirve |
|---|---|---|---|
| `DATABASE_URL` | **Sí** | — | Conexión a PostgreSQL (`postgres://...`). Sin ella la API no arranca. |
| `REDIS_URL` | **Sí** | — | Conexión a Redis (`redis://...`). Sin ella la API no arranca. |
| `JWT_SECRET` | **Sí** | — | Secreto para firmar sesiones JWT (mínimo 32 caracteres). Sin él la API no arranca. |
| `URL_FRONTEND` | En producción | `http://localhost:5173` | URL base del portal/panel para enlaces de correo; en producción debe usar `https`. |
| `NODE_ENV` | No | `development` | Entorno de ejecución (`development`, `test` o `production`). |
| `PORT` | No | `3000` | Puerto HTTP en el que escucha Express. |
| `LOG_LEVEL` | No | `info` | Nivel de logs de pino (`fatal`, `error`, `warn`, `info`, `debug`, `trace`, `silent`). |
| `LOG_ARCHIVO` | No | — | Ruta opcional de archivo para guardar logs JSON. |
| `CORS_ORIGEN` | No | `http://localhost:5173` | Orígenes permitidos por CORS separados por comas. |
| `TRUST_PROXY` | No | `false` | Proxies de confianza (`false`, número de saltos o lista de IPs/CIDR; nunca `true`). |
| `CACHE_HABILITADA` | No | `true` | Activa (`true`) o apaga (`false`) la caché pública en Redis. |
| `JWT_EXPIRA_EN` | No | `8h` | Duración del token de sesión (`30m`, `8h`, `1d`). |
| `OCI_S3_ENDPOINT` | No (juntas) | — | Endpoint HTTPS S3-compatible de Oracle Cloud Object Storage. |
| `OCI_S3_REGION` | No (juntas) | — | Región de OCI (obligatoria si se define cualquier `OCI_S3_*`). |
| `OCI_S3_BUCKET_NAME` | No (juntas) | — | Nombre del bucket en OCI. |
| `OCI_S3_ACCESS_KEY_ID` | No (juntas) | — | Clave de acceso S3 de OCI. |
| `OCI_S3_SECRET_ACCESS_KEY` | No (juntas) | — | Secreto de acceso S3 de OCI. |
| `CDN_PUBLIC_URL` | No | — | URL pública base para servir archivos subidos a OCI. |
| `CORREO_TRANSPORTE` | No | `desactivado` (`memoria` en `test`) | Transporte de correo (`smtp`, `archivo`, `memoria` o `desactivado`). |
| `SMTP_HOST` | Si `smtp` | — | Servidor SMTP (obligatorio cuando `CORREO_TRANSPORTE=smtp`). |
| `SMTP_PUERTO` | No | `587` | Puerto del servidor SMTP (`1025` para Mailpit, `465` para Gmail SSL). |
| `SMTP_SEGURO` | No | `false` | Usa TLS directo (`true` en puerto `465`, `false` en Mailpit `1025`). |
| `SMTP_USUARIO` | No (juntas) | — | Usuario SMTP (va junto con `SMTP_CONTRASENA`; Mailpit no lo requiere). |
| `SMTP_CONTRASENA` | No (juntas) | — | Contraseña SMTP o contraseña de aplicación. |
| `CORREO_REMITENTE` | Si `smtp` | — | Remitente de los correos (`Nombre <correo@dominio>`). |
| `CORREO_CARPETA` | Si `archivo` | — | Carpeta donde se guardan los correos JSON en transporte `archivo`. |

#### Configuración de Gmail con contraseña de aplicación

1. Activa la verificación en dos pasos en la cuenta de Google que enviará los correos.
2. En **Cuenta de Google → Seguridad → Contraseñas de aplicaciones**, genera una contraseña nueva (16 caracteres).
3. Configura en `backend/.env` (usando la misma cuenta como usuario y remitente):

```env
CORREO_TRANSPORTE=smtp
SMTP_HOST=smtp.gmail.com
SMTP_PUERTO=465
SMTP_SEGURO=true
SMTP_USUARIO=tu-cuenta@gmail.com
SMTP_CONTRASENA=tu-contrasena-de-aplicacion
CORREO_REMITENTE="Parroquia Señor de la Exaltación <tu-cuenta@gmail.com>"
```

#### Frontend (`frontend/.env`)

| Variable | Obligatoria | Valor por defecto | Para qué sirve |
|---|---|---|---|
| `VITE_API_URL` | No | `/api` | Prefijo o URL base de la API. En desarrollo Vite redirige `/api` a `http://localhost:3000`. |
| `VITE_USAR_MOCKS` | No | `false` | `true` simula la API en el navegador con MSW sin levantar el backend. |

### 7. Problemas frecuentes

- **Docker Desktop cerrado:** `docker compose up -d` falla al conectar con el daemon; abre Docker Desktop y reintenta.
- **Puerto ocupado (`5432`, `6379`, `1025`, `8025`):** agrega `POSTGRES_PORT=5433` o `REDIS_PORT=6380` en el `.env` de la raíz y actualiza `backend/.env`.
- **La base solo se inicializa con el volumen vacío:** si agregaste `CARGAR_DEMO=true` después de crear el volumen, ejecuta `db_portal_cms_datos_demo.sql` manualmente o reinicia el volumen con `docker compose down -v`.
- **Vitest en Windows:** ejecuta siempre desde la ruta con la capitalización exacta de la carpeta (ej. `C:\Proyectos\...`, no `c:\proyectos\...`), o falla con `failed to find the runner`.
- **`VITE_API_URL` en Git Bash (Windows):** Git Bash convierte `/api` en una ruta de Windows si lo pasas como variable inline (`VITE_API_URL=/api ...`); usa `frontend/.env` o antepón `MSYS_NO_PATHCONV=1`.

## Cómo trabajamos

Todo cambio entra a `main` mediante un pull request (PR) revisado por otro integrante del equipo.

### Ramas
* Formato: `feature/`, `fix/`, `chore/`, `docs/` o `test/` seguido de un nombre en minúsculas con guiones (ej. `feature/lector-boletines`).
* Una rama por historia u observación, creada siempre desde `main` actualizado.

### Commits
* Formato en una sola línea: `[tipo] descripción` (tipos: `feat`, `fix`, `refactor`, `chore`, `docs`, `test`, `perf`, `style`), en español, en imperativo, sin punto final y con un máximo de 100 caracteres.
* Sin cuerpo, trailers ni firmas automáticas. Cada integrante commitea su propio trabajo con su propia identidad de Git.

### Pull requests
* Completa todas las secciones de la plantilla `.github/pull_request_template.md`, indicando la historia u observación y el revisor asignado.
* El CI de GitHub (`convencion`, `backend`, `frontend` y `e2e`) debe estar en verde antes de fusionar.

### Revisión cruzada
* Cada PR requiere **1 aprobación de un integrante distinto del autor**; el autor asigna al revisor al abrir el PR.
* **Rotación de revisores:**

| Autor | Revisor asignado |
|---|---|
| Mauricio López (`@mauriloopezb17`) | Ian Coaquira (`@3LRexD`) |
| Samiel Trujillo (`@SamielTrujillo`) | Ian Coaquira (`@3LRexD`) |
| Ian Coaquira (`@3LRexD`) | Mauricio López (`@mauriloopezb17`) |

* **Qué revisa el revisor:**
  * El PR cumple exactamente lo pedido en la historia u observación.
  * Las pruebas cubren el cambio y pasan.
  * Los contratos de `docs/api/` están actualizados si cambia la API.
  * No se subieron secretos, credenciales ni archivos temporales.
  * La UI fue revisada en móvil y escritorio cuando aplica.
* **Cómo pedir cambios:** si algo falta o debe corregirse, selecciona *Request changes* en la revisión del PR con comentarios concretos; el autor corrige en la misma rama, vuelve a subir y solicita nueva revisión.

### Fusión
* Una vez aprobado y con el CI en verde, fusionar usando **Merge pull request** (commit de merge, sin squash) y borrar la rama después.

### Protección de `main`
* La rama `main` exige: cambios solo por PR, al menos 1 aprobación de otro integrante, checks del CI en verde y prohibición de push directo (incluido para administradores).
