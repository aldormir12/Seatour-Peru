# Infraestructura aislada para rendimiento de SeaTour

La preparación de datos está en [DATOS-SINTETICOS.md](DATOS-SINTETICOS.md):
perfiles reproducibles, comandos de siembra/restablecimiento y verificaciones
exclusivas de `seatour-perf`, sin ejecutar carga ni escenarios k6.

Este bloque prepara Spring Boot y PostgreSQL para una fase posterior con Grafana
k6. No instala ni ejecuta k6, no crea escenarios de carga y no importa datos reales.
El archivo `carga.js` que ya existía en esta carpeta se conserva sin cambios y
no forma parte de estos comandos.

## Recursos exclusivos

| Recurso | Valor |
| --- | --- |
| Proyecto Compose | `seatour-perf` |
| Backend | `seatour-perf-backend-1`, imagen `seatour-perf-backend:local` |
| API desde Windows | `http://127.0.0.1:18080` |
| PostgreSQL | `seatour-perf-postgres-1`, `postgres:17-alpine` |
| PostgreSQL desde Windows | `127.0.0.1:15432` |
| Entrada local | `seatour-perf-entrada-1`, `nginx:stable-alpine`, destinos fijos API y PostgreSQL |
| Base / usuario | `seatour_perf_db` / `seatour_perf_user` |
| Volumen PostgreSQL | `seatour_perf_postgres_data` |
| Volumen de archivos | `seatour_perf_uploads_data`, montado en `/app/uploads` |
| Red de aplicación | `seatour_perf_private`, bridge interna, sin IPv6 |
| Red de entrada | `seatour_perf_ingress`, solo Nginx, puertos publicados en loopback |
| Credenciales | `.local/aislado.env`, generadas aleatoriamente al primer inicio |

No se monta `uploads` de Windows ni se usan `seatour_postgres_data` o
`seatour_uploads_data`. Las credenciales no se toman del `.env` principal.
PostgreSQL parte de un volumen nuevo, independiente. `estructura.sql` contiene
únicamente el DDL del principal capturado el 26 de octubre: 35 tablas, 91 índices
y 146 restricciones, incluidas 47 de tipo CHECK. Se exportó mediante
`pg_dump --schema-only --no-owner --no-privileges --no-comments`: no incluye
registros, contraseñas ni propietarios reales. Así se conservan también las
estructuras de migraciones SQL que Hibernate no genera por sí solo.

El DDL se monta como archivo de inicialización **de solo lectura** y PostgreSQL
lo aplica únicamente si el volumen propio está vacío. Los scripts no resetean
una base existente. La aplicación conserva sus inicializaciones habituales.
No se crean cuentas de prueba ni se copian imágenes o registros del principal.

## Comandos PowerShell

Desde la raíz del repositorio, con Docker Desktop en modo Linux:

```powershell
# Generar secretos si no existen, validar, construir y arrancar; verificar después.
.\pruebas-rendimiento\iniciar.ps1

# Comprobar recursos efectivos, salud, PostgreSQL, API, archivos y bloqueo de salida.
.\pruebas-rendimiento\verificar.ps1

# Pruebas negativas de las guardas, solo sobre objetos en memoria.
.\pruebas-rendimiento\probar-guardas.ps1

# Detener exclusivamente este entorno; conserva contenedores, datos y archivos propios.
.\pruebas-rendimiento\detener.ps1
```

Si la política local de PowerShell impide ejecutar scripts, invocar cada comando
con `powershell -NoProfile -ExecutionPolicy Bypass -File <ruta-del-script>`.
Se puede ejecutar desde otro directorio usando rutas absolutas: los scripts
fijan proyecto, archivo Compose, directorio y archivo de variables.
No combinar este Compose con el principal ni pasar overrides. Se recomiendan
los scripts porque ejecutan las guardas antes de `up`.

Conservar `.local/aislado.env` al detener y volver a iniciar: cambiar su password
no cambia la contraseña del volumen PostgreSQL ya inicializado. No se imprimen
secretos. `.local/` queda excluido de Git y toda esta carpeta se excluye del
contexto de build del backend. Las variables `PERF_DB_PASSWORD` y
`PERF_JWT_SECRET` no deben existir en el entorno de la terminal: se rechazan para
evitar que sustituyan silenciosamente las credenciales generadas.

## Aislamiento y guardas

Las guardas validan el Compose resuelto antes de construir y antes de arrancar:
proyecto, servicios, imágenes, base, usuario, credenciales propias, puertos
exclusivos en loopback, los dos volúmenes propios y los dos archivos de
infraestructura de solo lectura (`estructura.sql` y `nginx-aislado.conf`),
redes permitidas y ausencia de opciones de acceso al host o configuración
externa. Rechazan recursos preexistentes con nombres de rendimiento si sus
etiquetas no corresponden a este proyecto. También comprueban los montajes y
redes de contenedores preexistentes y que no haya otros miembros en la red.
Si está presente el backend principal, comparan sus secretos efectivos en memoria
para impedir su reutilización. No leen ni reescriben su archivo `.env`.

En ejecución se comparan variables y puertos efectivos con el Compose validado,
se verifica la identidad de PostgreSQL y se exige salud de los tres servicios.
Se comparan por huella tablas, columnas, índices y restricciones con la
referencia capturada. También se verifican los hashes de los archivos de
infraestructura para detectar modificaciones no revisadas.
Una petición a `/api/tours` comprueba la API; una escritura temporal por carpeta
comprueba permisos del volumen propio. Estas son verificaciones mínimas de
infraestructura, no pruebas de carga.

La defensa frente a consumo externo tiene dos capas:

1. OpenAI y Groq desactivados, acciones automáticas IA desactivadas y claves
   vacías. Correo y LiveKit desactivados o sin credenciales.
2. Spring Boot y PostgreSQL pertenecen únicamente a una red Docker `internal: true`,
   sin ruta de salida hacia servicios externos. La verificación intenta una
   conexión HTTPS sin credenciales a una IP pública; debe fallar por conexión
   imposible o timeout. No se llama a ninguna API de modelos.

Docker Desktop no permite acceder desde Windows a puertos publicados por un
servicio conectado únicamente a la red interna. Por eso Nginx tiene una segunda
red de entrada y publica los dos puertos en loopback. Solo reenvía a
`backend:8080` y `postgres:5432`, con destinos fijos: no es un proxy de navegación,
no acepta CONNECT ni elige el destino desde la petición, y no recibe credenciales
de proveedores. La red de entrada tiene conectividad del motor Docker; **no está
conectada a Spring Boot ni PostgreSQL**. El bloqueo efectivo de salida de la
aplicación se comprueba desde el contenedor del backend.

Las cabeceras de proxy HTTP, límite de subida y tiempos de conexión/lectura
mantienen los valores de la entrada principal. La entrada local no utiliza
Cloudflare ni sirve Angular.

El build puede descargar dependencias Maven y paquetes del sistema: el bloqueo
de salida corresponde a los servicios en ejecución, no al proceso de build.
Un administrador de Docker puede cambiar redes o montajes manualmente; se debe
volver a verificar después de cualquier cambio. Si falla la verificación al
arrancar, `iniciar.ps1` detiene exclusivamente los servicios de rendimiento.

## Fidelidad funcional y de rendimiento

Se usa el mismo código y `Dockerfile`, Java 21, Spring Boot, PostgreSQL 17,
healthchecks y opciones predeterminadas del sistema principal. No hay cambios
en controladores, servicios, consultas, seguridad funcional, pools, JVM,
logging SQL, límites CPU/RAM ni configuración de workers/schedulers. No se
añaden perfiles que cambien el comportamiento del negocio.

Las diferencias indispensables son nombres y credenciales, puertos, almacenamiento,
red, origen público/CORS y emisor JWT propios, y la desconexión de integraciones
externas. Nginx es exclusivamente una entrada de infraestructura, sin frontend.
La base está inicialmente vacía salvo
las inicializaciones normales del programa: un ensayo futuro necesitará datos
sintéticos representativos. No permite medir latencia de proveedores externos.
El entorno comparte el motor Docker y el hardware con SeaTour principal, por lo
que el aislamiento de datos no equivale a aislamiento de CPU o disco.

## Evidencia local

Los scripts dejan `.local/build.log`, `.local/up.log`,
`.local/verificacion.json` y `.local/guardas.json`. Si Docker falla, el detalle
operativo está en `.local/docker-error.log`; no se guarda el Compose resuelto
con secretos. No hay comandos de borrado de volúmenes ni importaciones de bases
con registros en los scripts. La referencia del esquema es un snapshot versionado:
al cambiar migraciones en el futuro, se debe actualizar deliberadamente su DDL y
huella y migrar solo la base de rendimiento; no se importa automáticamente desde
el principal en cada arranque.

## Verificación de esta preparación

Se construyó la imagen propia y se iniciaron los tres servicios saludables.
También se probó `detener.ps1` y un nuevo `iniciar.ps1`, conservando los dos
volúmenes propios. La API devolvió HTTP 200; las tres carpetas admitieron
escritura; la sonda de salida desde Spring Boot falló con curl 7, como se exige.
La huella de estructura coincidió con el esquema de referencia. Se comprobaron
configuraciones inseguras mediante las pruebas negativas en memoria.

Los IDs, fechas de arranque y montajes de los tres contenedores principales
permanecieron idénticos antes y después. Las únicas consultas al PostgreSQL
principal fueron lecturas de catálogos y exportación de DDL sin registros.
La aplicación principal y sus datos no se modificaron ni se reiniciaron.
El hash del `carga.js` preexistente quedó idéntico y no se ejecutó.

## Scripts k6 (solo ejecucion manual)

Ver [K6.md](K6.md) para validacion sin HTTP, cobertura real, aislamiento y comandos de ejecucion. Este bloque no ejecuta pruebas de rendimiento.

## Observabilidad ligera y reportes

Ver [OBSERVABILIDAD.md](OBSERVABILIDAD.md): monitoreo Windows/Docker/PostgreSQL, reportes HTML/JSON automaticos y comparaciones locales. Validacion sin carga: ejecutar validar-observabilidad.ps1.

## Validacion final y ejecucion por niveles

Consultar [GUIA-MANUAL.md](GUIA-MANUAL.md) y [VALIDACION-FINAL.md](VALIDACION-FINAL.md). Comprobar recursos antes de iniciar; validar-final.ps1 no ejecuta pruebas de carga ni HTTP.
