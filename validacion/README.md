# Validación temporal aislada

Archivos preparados; no se ha ejecutado este procedimiento. Ejecutar únicamente
desde `C:\dev\SEATOUR`, en `feature/salidas-multiples`, cuando se autorice el arranque.
Requiere Docker Compose y Python 3.11 o posterior, ya disponibles en este equipo.

## Aislamiento

- Proyecto `seatour-validacion`; contenedores `seatour-validacion-postgres`,
  `seatour-validacion-backend` y `seatour-validacion-frontend`.
- PostgreSQL 17: base `seatour_validacion_db`, usuario `seatour_validacion_user`,
  volumen nuevo `seatour-validacion-datos`, sin puerto publicado.
- Única red `seatour-validacion-red`. No se conectan contenedores a redes existentes.
  Es una red bridge con salida a Internet para las consultas de Open-Meteo/Marine;
  no es un cortafuegos de destinos. No se publican PostgreSQL ni el backend al host.
- Frontend únicamente en `127.0.0.1:18089`; backend interno en `18090`.
  El 5432 interno de PostgreSQL y el 80 interno de Nginx pertenecen a contenedores nuevos.
- Copia de imágenes en `validacion/.local/uploads`, nunca montaje del almacén activo.
- Secretos nuevos aleatorios en `validacion/.env`, ignorado por Git. No se lee ni copia
  `.env` original, ni se usa `env_file` para inyectarlo. Los comandos siempre especifican
  el archivo de variables temporal; no usar los lanzadores existentes.
- Los contextos de build usan listas de archivos permitidos: no envían backups,
  secretos, `.git`, uploads, `target` ni `node_modules`. No hay Watch ni DevTools activo.
- El lanzador Java solo entra en la imagen temporal, fuera del código fuente normal.
  Excluye el arranque principal, cualquier `@EnableScheduling` y los runners de inicio.
  Rechaza configuraciones distintas de la conexión temporal y `ddl-auto=validate`,
  o la presencia de un procesador de tareas/runners. No elimina anotaciones funcionales.
- Correo, IA y LiveKit deshabilitados y sin claves. Los endpoints de pagos (aunque el
  pago actual es simulado) y Live quedan bloqueados por una cadena de seguridad exclusiva.
  No se modifica la autenticación del resto de la aplicación ni las cuentas restauradas.

## Preparación y restauración posteriores — PowerShell

Estos comandos crean archivos locales, contenedores y modifican **solo la copia**.
No ejecutarlos hasta autorizar la validación. Antes, comprobar que los nombres temporales
no correspondan a un despliegue anterior y que el puerto 18089 esté libre. No reutilizar ni
eliminar automáticamente recursos preexistentes. No imprimir `docker compose config` sin
`--quiet`, pues mostraría las nuevas credenciales.

```powershell
Set-Location C:\dev\SEATOUR
python .\validacion\preparar.py
$sv = @('compose', '--env-file', 'validacion/.env', '-f', 'validacion/compose.yaml', '-p', 'seatour-validacion')
docker @sv config --quiet
docker @sv up -d --wait postgres
docker @sv exec -T postgres sh /validacion/restaurar.sh
```

**Detenerse ante cualquier error; no ejecutar el siguiente paso.** `preparar.py`
verifica SHA256 del dump, los dos SQL, el archivo de imágenes y su inventario; valida
los 54 archivos, rechaza enlaces/rutas inesperadas y no sobrescribe preparaciones existentes.
El script no llama a Docker ni a PostgreSQL. Si falla después de crear parte de la copia,
conservarla e inspeccionar la causa: no realizar limpieza automática.

`restaurar.sh` comprueba hostname, marcador de entorno, usuario, base y esquema vacío.
Utiliza el socket local del PostgreSQL temporal, sin parámetros de conexión externos.
Restaura con `--no-owner --no-privileges --exit-on-error --single-transaction`, conservando
IDs, relaciones y secuencias; sin `--clean`, `--create` ni eliminaciones. Después aplica,
con `ON_ERROR_STOP`, exclusivamente estos archivos verificados:

1. `20261116_actividades_maritimas_tours.sql`.
2. `20261117_zona_maritima_el_nuro.sql`.

El dump y cada SQL tienen su propia transacción. Si falla un SQL después de restaurar,
se conserva ese estado para diagnóstico; el script rechaza repetir sobre una base con tablas.
No se debe borrar la base ni forzar una restauración. Los respaldos y SQL se montan en lectura.
Ninguno se ejecuta automáticamente por arrancar el contenedor.

El respaldo verificado contiene 13 usuarios (4 operadores), 7 tours, 5 embarcaciones,
17 salidas y 30 reservas. Registrar los conteos mostrados y detenerse si difieren.
La imagen histórica de experiencias `ec860a44-8b2e-48c3-86a3-08edc83fcb5d.jpg`
ya faltaba en origen; no se fabrica un sustituto ni se altera esa referencia.

## Compilación y arranque posteriores

Solo después de finalizar la restauración sin errores y autorizar compilaciones:

```powershell
docker @sv --profile aplicacion build backend
docker @sv --profile aplicacion build frontend
docker @sv --profile aplicacion up -d --no-build backend frontend
```

Compilar uno a la vez para reducir el pico de RAM. Las imágenes temporales tienen nombres
propios y no sustituyen las imágenes originales. El build backend omite pruebas; el frontend
reutiliza la configuración Angular `docker`. No se ejecutan migraciones durante los builds.
Backend y frontend requieren el perfil `aplicacion`, evitando iniciarlos con el primer `up`.

Abrir `http://localhost:18089`. Acceder con los usuarios copiados; no se crean cuentas ni se
cambian contraseñas. Los JWT usan un secreto e issuer distintos. Se pueden validar salidas
múltiples, disponibilidad y meteorología; LiveKit y pagos no forman parte de este entorno.
Las consultas meteorológicas usan servicios externos de lectura, sin claves originales.

Límites de ejecución: PostgreSQL 256 MiB, backend 768 MiB (heap 448 MiB) y Nginx 64 MiB;
aproximadamente 1.1 GiB de límites agregados, más Docker. Los builds no comparten esos límites
y pueden consumir más memoria: cerrar aplicaciones ajenas si fuera necesario, sin detener
servicios existentes automáticamente.

Para detener únicamente esta copia, conservando todos sus datos:

```powershell
docker @sv --profile aplicacion stop
```

No ejecutar `down -v`, `prune`, lanzadores originales ni reutilizar secretos de otros entornos.
La copia contiene datos personales reales: mantenerla local, no abrir túneles ni versionar
`.local`, `.env`, volcados o registros con datos sensibles. Conservar los respaldos existentes.

## Simulación meteorológica integrada al modo demo

La implementación se ha trasladado al código principal de la rama. Utiliza exclusivamente
el control de «Simulación meteorológica» junto a «Modo Demo» en el menú ADMIN.
No hay un control independiente ni una simulación global de las salidas restauradas.
Solo se incluyen salidas demo PROGRAMADAS de los siete días del escenario.

Consulta [el comportamiento y aislamiento](../docs/simulacion-meteorologica-demo.md).
El antiguo archivo Java de validación es un marcador vacío para conservar el empaquetado
existente sin modificar Docker. Este cambio no ejecuta el entorno ni realiza verificaciones
funcionales; la reconstrucción y validación quedan pendientes de autorización.
