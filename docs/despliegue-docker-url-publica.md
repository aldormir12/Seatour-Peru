# URL pública automática en Docker

El inicio habitual continúa siendo `iniciar-seatour.bat`. Invoca el mismo helper
que el entorno local, con `-Docker`. No usa DevTools, no edita `.env` y no compila
imágenes. Mantiene los servicios `postgres`, `backend` y `frontend`, el nombre de
proyecto Compose existente y los puertos. PostgreSQL usa el volumen externo
`seatour_postgres_data`; las imágenes usan la carpeta `uploads` compartida con
Windows mediante bind mount. El launcher no ejecuta `down`, borrados de volúmenes
ni migraciones explícitas.

## Flujo del lanzador

1. Adquiere un bloqueo en `.seatour-docker` para impedir lanzadores simultáneos.
   El entorno local utiliza otra carpeta y conserva su funcionamiento habitual.
2. Lee Compose en memoria para conocer el puerto HTTP publicado de Nginx
   (`SEATOUR_PORT`, 8088 por defecto). No imprime la configuración ni secretos.
3. Detiene únicamente el backend existente durante el cambio de dominio para
   evitar nuevas confirmaciones con la URL anterior. Hay una interrupción de API
   mientras se obtiene el dominio y se recrea el backend.
4. Inicia Quick Tunnel hacia ese puerto local, sin requerir que Nginx esté aún
   iniciado. Hasta que termine el arranque, el túnel puede devolver error de origen.
5. Captura la URL HTTPS real y publica atómicamente
   `.seatour-docker/public-url.env`, sin credenciales ni dominio fijo.
6. Lee y verifica ese archivo y asigna `SEATOUR_PUBLIC_URL` al entorno del propio
   helper, que ejecuta Compose como proceso hijo. Pasa además `.env` y el archivo
   generado como dos `--env-file`, en ese orden. No depende de que una variable
   de otro proceso llegue al contenedor. La asignación evita que una variable
   heredada y antigua prevalezca sobre el archivo generado.
7. Inicia PostgreSQL con `--no-recreate`, espera su healthcheck y recrea
   **únicamente backend** con `--no-deps --force-recreate`. Espera su healthcheck.
   El volumen de fotografías se vuelve a montar; PostgreSQL no se recrea.
8. Inicia/actualiza frontend con su imagen existente y sin tocar dependencias.
   Recarga Nginx con `nginx -s reload` para resolver la dirección del backend
   recreado: el `proxy_pass http://backend:8080` existente resuelve al cargar la
   configuración. No se necesita modificar Angular ni los archivos de Nginx.
9. Muestra la URL para el iPhone, la copia si puede al portapapeles y abre el
   navegador local. Solo anuncia el arranque completo si todos los pasos anteriores
   terminan correctamente. Si falla durante el arranque, deja el backend detenido;
   no modifica ni elimina la base ni los archivos subidos.

Al cerrar el túnel, sus archivos temporales se retiran; los contenedores que ya
arrancaron no se eliminan ni se recrean en el cierre. Su variable de entorno sigue
siendo la del último arranque: no generar nuevos QR hasta volver a iniciar el BAT
con un túnel vigente. Si la ventana se termina abruptamente, puede quedar un
archivo antiguo; el siguiente lanzamiento lo invalida bajo bloqueo antes de usar
una nueva URL. Los QR y correos antiguos se conservan con su dirección original.

## Despliegue posterior, desde PowerShell en la raíz del proyecto

Requiere Docker Desktop, Docker Compose v2 con múltiples `--env-file` y `--wait`,
cloudflared y el `.env` existente. Conservar los valores de acceso, secretos y el
proyecto/volúmenes actuales. El launcher no utiliza Angular ni Java locales.

Si las imágenes todavía no contienen el código que se va a desplegar:

```powershell
docker compose build backend frontend
```

Este comando construye únicamente las imágenes de aplicación, sin iniciar o
recrear PostgreSQL. Los Dockerfiles existentes no cambian. Después, o directamente
si las imágenes ya están preparadas:

```powershell
.\iniciar-seatour.bat
```

Mantener esa ventana abierta. No es necesario ejecutar antes un `compose up`
general. El helper ejecuta estas operaciones con `.env` y la URL vigente:

```powershell
docker compose stop backend
docker compose --env-file .env --env-file .seatour-docker/public-url.env up -d --no-build --no-recreate --wait --wait-timeout 90 postgres
docker compose --env-file .env --env-file .seatour-docker/public-url.env up -d --no-build --no-deps --force-recreate --wait --wait-timeout 180 backend
docker compose --env-file .env --env-file .seatour-docker/public-url.env up -d --no-build --no-deps --wait --wait-timeout 90 frontend
docker compose --env-file .env --env-file .seatour-docker/public-url.env exec -T frontend nginx -s reload
```

Son operaciones internas del launcher, no una segunda secuencia que deba ejecutarse
en paralelo. En ellas el helper ya ha cargado la URL validada en su entorno. No
usar `docker compose restart backend` para actualizar la variable: no sustituye
la configuración de creación del contenedor.

## Verificación posterior de solo lectura

En otra consola, mientras el BAT sigue abierto:

```powershell
docker compose ps
Get-Content .seatour-docker/public-url.env
docker compose exec -T backend printenv SEATOUR_PUBLIC_URL
docker compose logs --tail 100 backend | Select-String 'Origen público configurado|Started'
$seatourPublicUrl = (Get-Content .seatour-docker/public-url.env -Raw).Trim().Substring('SEATOUR_PUBLIC_URL='.Length)
curl.exe -I "$seatourPublicUrl/reserva/consulta"
curl.exe -i "$seatourPublicUrl/api/publico/reservas/consulta"
```

La variable del contenedor y el archivo deben coincidir. La página pública debe
responder sin autenticación, con `no-store`, `no-referrer` y `noindex, nofollow`.
La API sin código debe responder 404, no 401/403: no se está usando una reserva ni
consultando datos personales en esa comprobación. La lectura con un código real
continúa mostrando exclusivamente los campos públicos del DTO existente.

Después del arranque completo, un comprobante nuevo generado por el flujo habitual
debe usar el dominio mostrado seguido de `/reserva/consulta#ST-...` tanto en el QR
como en los enlaces del correo. No regenerar históricos para comprobarlo.

## Límites conservados

- Un Quick Tunnel nuevo tiene otro dominio; los QR antiguos no se reescriben.
- Recrear backend interrumpe brevemente la API y aplica la imagen ya construida.
- No se cambia la política JPA existente: el proyecto declara `ddl-auto=update`.
  Construir/desplegar una imagen con otros cambios de entidades conserva ese
  comportamiento de arranque; esta integración no añade ni ejecuta migraciones.
- Esta implementación se revisó por inspección. No se ejecutaron Compose, builds,
  migraciones, procesos cloudflared ni verificaciones funcionales.

Referencias: [opciones de Compose up](https://docs.docker.com/reference/cli/docker/compose/up/),
[variables y múltiples env-file](https://docs.docker.com/compose/how-tos/environment-variables/variable-interpolation/),
[limitaciones de restart](https://docs.docker.com/reference/cli/docker/compose/restart/).
