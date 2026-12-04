# SeaTour Perú

Aplicación de turismo marítimo con gestión de tours, embarcaciones, salidas,
reservas, pagos y publicaciones de experiencias. Incluye galerías de imágenes,
SeaTour Music e integraciones opcionales de correo, LiveKit y moderación con IA.

## Tecnologías y estructura

- Backend: Java 21, Spring Boot y Maven (`src/`, `pom.xml`).
- Frontend: Angular 21 y Node.js 24 (`seatour-frontend-angular/`).
- Base de datos: PostgreSQL 17 (`sql/` contiene los complementos del esquema).
- Contenedores: Docker Compose y Nginx.
- Operación: `deploy-seatour.ps1` y `deploy/production/`.

## Obtener el proyecto

```powershell
git clone https://github.com/aldormir12/Seatour-Peru.git
cd Seatour-Peru
```

Los comandos PowerShell siguientes se ejecutan desde la raíz, salvo que se
indique otra carpeta. Las credenciales y los archivos subidos no se distribuyen
con el repositorio. El video opcional de portada
`seatour-frontend-angular/public/videos/hero-seatour.mp4` tampoco se versiona;
si se necesita, debe proporcionarse antes de compilar el frontend.

## Ejecución local para desarrollo

### Requisitos

Instalar Git, JDK 21, Node.js 24 con npm y PostgreSQL 17 con `psql` disponible.
El repositorio incluye Maven Wrapper; no hace falta instalar Maven por separado.

### 1. Preparar PostgreSQL y las variables

Crear la base `seatour_db` y el usuario `seatour_user`, propietario de esa base,
con permiso para crear y modificar objetos en el esquema `public`. Definir una
contraseña propia. El puerto local habitual es 5432.

En la terminal que ejecutará el backend:

```powershell
$env:SPRING_DATASOURCE_URL = 'jdbc:postgresql://localhost:5432/seatour_db'
$env:SPRING_DATASOURCE_USERNAME = 'seatour_user'
$credencialSeatour = Get-Credential -UserName 'seatour_user' -Message 'Contraseña de PostgreSQL'
$env:SPRING_DATASOURCE_PASSWORD = $credencialSeatour.GetNetworkCredential().Password
Remove-Variable credencialSeatour

# Crear un secreto Base64 y conservarlo en el entorno privado para futuros arranques.
$bytesSeatour = New-Object byte[] 32
$rngSeatour = [System.Security.Cryptography.RandomNumberGenerator]::Create()
$rngSeatour.GetBytes($bytesSeatour)
$rngSeatour.Dispose()
$env:SEATOUR_JWT_SECRET = [Convert]::ToBase64String($bytesSeatour)
$env:SEATOUR_PUBLIC_URL = 'http://localhost:4200'
```

En una base nueva, definir también `SEATOUR_ADMIN_EMAIL` y
`SEATOUR_ADMIN_PASSWORD` en esa terminal antes del primer arranque. La contraseña
administrativa debe tener entre 12 y 1024 caracteres. Ambas variables son
necesarias para crear el administrador inicial; si ya existe un ADMIN, no
modifican su cuenta ni restablecen su contraseña.

### 2. Iniciar el backend y completar una base nueva

```powershell
.\mvnw.cmd spring-boot:run
```

El backend escucha en `http://localhost:8080`. Hibernate utiliza `ddl-auto=update`
para las tablas del modelo, pero no sustituye todos los índices, restricciones,
colas y catálogos definidos en SQL.

**Solo para una base nueva sin datos operativos:** esperar al primer arranque
correcto y a la creación del ADMIN; detener el backend con Ctrl+C y ejecutar:

```powershell
psql -X -h localhost -p 5432 -U seatour_user -d seatour_db -W -v ON_ERROR_STOP=1 -f deploy/production/inicializar-base-nueva.psql
```

El inicializador exige los tres roles, un único ADMIN activo y ausencia de datos
operativos. Resuelve los scripts en su orden explícito. Si falla, revisar el error
antes de continuar; no utilizarlo para actualizar ni recuperar una base existente.
Después, volver a iniciar el backend con el mismo comando Maven.

Las carpetas de archivos se ubican por defecto en `uploads/`; deben ser
escribibles por el usuario que ejecuta Java. Para trabajar con una instalación
existente, restaurar sus datos y archivos de forma coordinada.

### 3. Iniciar el frontend

En otra terminal:

```powershell
cd seatour-frontend-angular
npm ci
npm start
```

Abrir `http://localhost:4200`. El proxy de desarrollo envía `/api` al backend
en el puerto 8080. Spring Boot ejecutado con Maven no carga `.env`
automáticamente: necesita las variables de su terminal.

Correo, LiveKit y los proveedores de IA necesitan configuración adicional para
sus funciones respectivas. Consultar los nombres de variables en
`src/main/resources/application.properties` y `.env.production.example`.
Las claves de proveedores se configuran únicamente en el backend.

## Ejecución local con Docker

Requiere Docker Desktop con contenedores Linux y Docker Compose v2 compatible
con `--wait`. Esta modalidad usa `compose.yaml` y el puerto `8088`.

1. Copiar `.env.example` a `.env` si todavía no existe y completar
   `SPRING_DATASOURCE_PASSWORD` y `SEATOUR_JWT_SECRET`.
2. Restaurar el volumen externo `seatour_postgres_data` y la carpeta `uploads/`
   de la instalación que se utilizará. El Compose local exige ambos recursos;
   no importa datos automáticamente ni crea el volumen externo.
3. Si se requiere un entorno vacío, preparar expresamente el volumen, el
   almacenamiento y el esquema siguiendo el procedimiento de base nueva antes
   de utilizar las funciones de negocio.

```powershell
docker compose up -d --build --wait
docker compose ps
```

Abrir `http://localhost:8088`. PostgreSQL queda accesible desde el equipo en
`127.0.0.1:5433`. Para ver logs y detener la aplicación conservando los datos:

```powershell
docker compose logs --tail 100 backend frontend
docker compose down
```

No utilizar `down -v` para una instalación cuyos datos se deban conservar.
Más detalles: [Docker local](docs/docker.md). El acceso temporal con Cloudflare
requiere `cloudflared`, imágenes ya construidas y `iniciar-seatour.bat`;
ver [URL pública temporal](docs/despliegue-docker-url-publica.md).

## Despliegue en producción

### Arquitectura y requisitos

La configuración `compose.production.yaml` corresponde a Ubuntu Linux ARM64
con Docker y Compose v2. Ejecuta PostgreSQL, Spring Boot y Angular/Nginx.
El Nginx del host recibe HTTPS y redirige hacia `127.0.0.1:8088`; el Nginx
del frontend reenvía `/api` al backend. PostgreSQL y backend no publican puertos.
El dominio configurado es `https://seatour.duckdns.org`.

### Primer despliegue

1. Obtener el repositorio en el servidor y configurar DNS hacia su IP pública.
2. Crear `/etc/seatour/.env.production` a partir de `.env.production.example`,
   completar las credenciales y revisar los interruptores de integraciones.
   Mantener el archivo fuera del checkout, con modo `600` y su directorio `700`.
   Para una base nueva, completar ambas variables del ADMIN inicial.
3. Construir las imágenes con el Compose de producción y preparar
   `/var/lib/seatour/uploads` con sus subcarpetas y permisos para el UID/GID
   efectivo del usuario `seatour` de la imagen. No asumir un UID fijo.
4. Arrancar únicamente PostgreSQL y backend con el override de preparación,
   detener el backend tras el bootstrap y completar el esquema con
   `inicializar-base-nueva.psql`. La secuencia completa está en
   [preparación de base y persistencia](deploy/production/BLOQUE-6-base-y-persistencia.txt).
5. Volver al Compose normal, verificar los servicios y habilitar el proxy público
   solo después de completar la preparación.
6. Revisar e instalar la configuración de Nginx del host, las rutas reales del
   certificado y su renovación. Comprobar `nginx -t` antes de recargarlo.

Desde la raíz del checkout en Ubuntu, el comando de construcción es:

```bash
env -i PATH="$PATH" HOME="$HOME" docker compose --env-file /etc/seatour/.env.production -f compose.production.yaml build backend frontend
```

Usar el mismo entorno privado y prefijo en todas las operaciones de producción.
No mezclar `compose.yaml`, el `.env` local o los launchers de túneles con esta
instalación. Ver [configuración de producción](deploy/production/README.txt) y
[proxy HTTPS](deploy/production/seatour.nginx.conf).

### Actualizar una instalación existente desde Windows

Requiere PowerShell 5.1+, Python 3, Git, SSH y SCP locales. El servidor necesita
Python 3.9+, Docker Compose v2 y los permisos de operación, directamente o
mediante `sudo -n`. La clave SSH permanece fuera del repositorio y el servidor
debe estar previamente registrado y verificado en `known_hosts`.

Primero validar el paquete sin conectarse al servidor:

```powershell
.\deploy-seatour.ps1 -ValidarSolo
```

El paquete se contrasta con `deploy/production/autorizados-music.json` mediante
inventario y SHA-256. Si cambian las fuentes, revisar y actualizar explícitamente
el manifiesto de la versión antes de desplegar; el script no lo regenera.

Después, ejecutar la actualización indicando una clave existente en tu equipo:

```powershell
.\deploy-seatour.ps1 -Servidor '144.22.189.6' -UsuarioSsh 'ubuntu' -ClaveSsh 'C:\ruta\privada\servidor.key' -RutaProyectoRemota '/home/ubuntu/seatour-release'
```

El script transfiere el paquete, comprueba la instalación, conserva fuentes e
imágenes anteriores y construye los servicios modificados. Pausa frontend y
backend para respaldar coordinadamente PostgreSQL y uploads, aplica las
migraciones incluidas y verifica el arranque y las respuestas HTTP.
Existe una interrupción del servicio durante el respaldo y la activación.

Si falla, intenta recuperar las fuentes e imágenes anteriores. **No restaura
automáticamente la base de datos**: conserva los datos y cambios aditivos del
esquema. Los respaldos incluyen `RECUPERAR.txt` para una recuperación interrumpida.
Consultar [actualización y recuperación](deploy/production/ACTUALIZACION.md).
Para cambios exclusivamente de Angular existe `deploy-frontend.ps1`.

### Verificación

En Ubuntu:

```bash
env -i PATH="$PATH" HOME="$HOME" docker compose --env-file /etc/seatour/.env.production -f compose.production.yaml ps
curl --fail https://seatour.duckdns.org/healthz
curl --fail https://seatour.duckdns.org/api/tours
```

Además de los healthchecks, comprobar inicio de sesión, galerías, reservas,
persistencia e integraciones habilitadas. Estas instrucciones no acreditan por
sí solas que un despliegue haya sido ejecutado o validado en el servidor.

## Archivos que se publican en GitHub

Versionar las fuentes del programa, recursos, SQL, configuración sin secretos e
instrucciones de ejecución y despliegue. Las pruebas fuente, los ensayos,
auditorías e informes internos de trabajo se conservan solo en el equipo local.
`.gitignore` excluye archivos de Codex y otros asistentes, sus instrucciones y
temporales, credenciales reales, uploads, bases y respaldos locales, cachés,
dependencias y compilaciones. Los ejemplos `.env.example` y
`.env.production.example` sí se incluyen con valores públicos o vacíos.

Antes de hacer commit, revisar `git status` y `git diff --cached`. Las reglas de
exclusión no retiran archivos ya versionados; tampoco deben saltarse mediante
`git add -f` para publicar material privado. Subir a GitHub y desplegar al servidor
son operaciones independientes.
