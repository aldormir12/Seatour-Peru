SeaTour Peru - configuracion independiente de produccion (bloque 5)

Estado: archivos preparados por inspeccion. No se ejecutaron builds, pruebas,
Compose, SQL, Nginx ni conexiones al servidor. No es un despliegue ejecutado.

ARCHIVOS

- compose.production.yaml: proyecto seatour-production, linux/arm64, Dockerfiles
  originales. PostgreSQL y backend sin puertos publicados. Frontend exactamente
  en 127.0.0.1:8088. Arranque PostgreSQL saludable -> backend saludable -> frontend.
- .env.production.example: plantilla publica; nunca escribir secretos en ella.
- deploy/production/seatour.nginx.conf: propuesta para Nginx del host Ubuntu.

UNA FUENTE DE ENTORNO

La copia privada debe estar en /etc/seatour/.env.production, fuera del checkout.
Es la ruta literal de env_file del backend. Compose debe recibir EXACTAMENTE ese
archivo con --env-file para interpolar las variables compartidas. No usar .env
local, archivos public-url.env, launchers BAT ni combinar los dos Compose.

La invocacion de referencia, desde la raiz del checkout EN UBUNTU, es:

env -i PATH="$PATH" HOME="$HOME" docker compose --env-file /etc/seatour/.env.production -f compose.production.yaml ps

Es una referencia para un bloque posterior; no se ha ejecutado. Usar ese mismo
prefijo para las operaciones que se autoricen. env -i evita que variables locales
heredadas o COMPOSE_* prevalezcan sobre el archivo de produccion. PATH y HOME
solo permiten localizar Docker y su configuracion. No ejecutar mediante una
shell que cargue de nuevo perfiles ni insertar sudo entre env y docker; elegir
la cuenta operadora y sus permisos antes. No usar otro --env-file ni -p.

env_file inyecta tambien los parametros de politicas y claves leidas con
System.getenv; no se monta el archivo ni se copia a una imagen. Las cuatro
entradas repetidas en environment exigen presencia de DB/JWT/origen/CORS y se
resuelven desde la misma fuente. No se entrega ningun secreto al frontend.
Los valores vacios de la plantilla NO constituyen una configuracion ejecutable.

Mantener el directorio privado restringido y el archivo con modo 600 y propietario
operador. No copiarlo al repositorio ni a contextos Docker. Si excepcionalmente
se guarda una copia llamada .env.production dentro del checkout, ya esta ignorada
por Git y Docker; no usar nombres terminados en .example para secretos reales.
Gitignore no cifra datos ni impide un git add -f. Docker almacena variables en la
configuracion del contenedor: restringir acceso al daemon, al usuario root y a
respaldos. No publicar docker compose config, inspect, printenv ni sus salidas.
No cargar el archivo dotenv con source: Compose interpreta el formato.
Usar comillas simples para secretos que contengan $ o # y respetar la sintaxis
dotenv si un valor incluye comillas. No usar variables de Windows ni del shell.

CONFIGURACION CONSERVADA

Se conservan los Dockerfiles, dependencias, build Angular docker, rutas /api,
JWT, esquema JPA, modo demo y configuracion de negocio existentes. Los flags de
SMTP/OpenAI/acciones automaticas/politica revisada/Groq coinciden con el .env local
inspeccionado. Politica, modelo Groq y cuotas reproducen application.properties.
Los valores de credenciales no se copiaron. Conservar todos estos ajustes al
completar la copia privada; suministrar SMTP, LiveKit, OpenAI y Groq validos.
Los archivos de politicas y las reglas avanzadas del codigo no se sustituyen.
El proyecto no utiliza una variable de activacion demo: ADMIN lo controla y el
backend arranca con demo desactivado. Open-Meteo no requiere clave en el codigo.

ADMINISTRADOR INICIAL

Descomentar y completar AMBAS variables SEATOUR_ADMIN_EMAIL y
SEATOUR_ADMIN_PASSWORD en el archivo privado para el primer arranque sin ADMIN.
No dejarlas activas vacias. El inicializador existente crea los roles primero;
valida correo y password (12-1024 caracteres), codifica con PBKDF2 y crea un ADMIN
activo. Si ya existe cualquier ADMIN, incluso inactivo, no modifica la cuenta.
Si faltan ambas variables no crea ADMIN; si falta una o las validaciones fallan,
el arranque falla. No promueve cuentas existentes con el mismo correo.
Tras crear la cuenta pueden retirarse ambas variables y recrearse el backend
en una operacion posterior autorizada. No son un mecanismo de reset de password.
No se cambio AdminInicial.java ni se sustituyo por un script o carga SQL.

PERSISTENCIA Y PRECONDICIONES PARA OTRO BLOQUE

Docker creara el volumen seatour-production_postgres_data, separado del volumen
local seatour_postgres_data. No hay importacion ni migracion de datos locales.
No usar down -v ni eliminar volumenes durante actualizaciones.

El bind /var/lib/seatour/uploads debe existir ANTES del arranque, con subcarpetas
tours, embarcaciones y experiencias escribibles por el UID/GID efectivo del
usuario seatour de la imagen. No asumir un UID fijo ni abrir permisos a todos.
create_host_path:false impide crear silenciosamente carpetas con permisos malos.
Un bind mount oculta permisos del Dockerfile; prepararlos en el host es necesario.
Respaldar tanto PostgreSQL como uploads. No se crean carpetas del servidor aqui.

Una base limpia requiere el procedimiento SQL complementario identificado en
la inspeccion: Hibernate update no crea experiencias_ia_cola/experiencias_ia_cuota
ni todos los indices/restricciones y datos de catalogo. Este bloque no prepara ni
ejecuta SQL. No abrir el sitio a usuarios hasta completar ese paso posterior;
/api/tours saludable no acredita que todas las integraciones esten listas.
La configuracion conserva ddl-auto y show-sql actuales; no cambia esas politicas.

El video public/videos/hero-seatour.mp4 esta excluido de Git: entregarlo como
recurso de aplicacion antes del build posterior si el checkout no lo contiene.
Los tags de imagen se mantienen; verificar manifiestos ARM64 de los tags exactos
antes de construir. No se ejecutaron pulls ni se validaron esas imagenes aqui.

HTTPS Y NGINX EXTERNO

El dominio es https://seatour.duckdns.org. La propuesta supone terminacion TLS
directa en Nginx del host y acceso al contenedor exclusivamente por loopback.
No instalar un segundo bloque activo para el mismo dominio ni sobrescribir la
configuracion HTTPS operativa sin revisar primero su contenido en otro bloque.
Las rutas /etc/letsencrypt/live/seatour.duckdns.org/{fullchain,privkey}.pem son
convencionales, NO verificadas. Si las reales difieren, ajustar la copia de esta
configuracion que se instalara, conservando el certificado y su renovacion.
La excepcion ACME usa /var/www/letsencrypt solo como webroot propuesto; debe
coincidir con la renovacion existente. No cambiar el metodo de renovacion,
reemitir certificados ni reemplazar archivos TLS como parte de este bloque.
Conservar las opciones TLS adicionales necesarias del despliegue existente.
Antes de una activacion futura deben revisarse sintaxis, rutas y conflictos y
recargarse Nginx conservando el servicio actual. No se ejecuto nginx -t aqui.

El proxy conserva rutas /api y parametros, limita cuerpos a 6m como el Nginx
interno y establece host/protocolo/IP de manera controlada. Las cabeceras de
privacidad del endpoint de consulta de reservas atraviesan el proxy. LiveKit
conecta directamente mediante wss:// al proveedor; no se crea una ruta WebSocket
local ni se pretende transportar WebRTC mediante el proxy HTTP.

El proxy interno resuelve backend al cargar Nginx. Si se recrea solo backend y
cambia su IP, recargar Nginx del contenedor frontend como parte de la actualizacion
posterior. restart:unless-stopped no reinicia automaticamente un proceso solo por
estar unhealthy. Estos limites existentes no se cambian en este bloque.

PENDIENTE DE AUTORIZACION

Crear el entorno privado, preparar permisos/almacenamiento, revisar Nginx y sus
certificados reales, resolver el esquema limpio, construir y desplegar, comprobar
integraciones y persistencia, y revisar la renovacion DNS/HTTPS autonoma.
No se ha realizado ninguna de esas operaciones ni se ha modificado el entorno local.
