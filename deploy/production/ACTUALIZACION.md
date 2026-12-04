# Actualizar una instalación existente

## Comprobación del paquete actual y galerías

El empaquetador utiliza `autorizados-music.json`, versión 2, con el inventario
completo de las fuentes actuales de backend y frontend, recursos públicos y cuatro
migraciones. Todas las entradas usan `workspace` y SHA256; `commitBase` es solo
trazabilidad y ya no selecciona código antiguo. Se conservan SeaTour Music y las
otras funcionalidades existentes sin introducir cambios ajenos a las galerías.
La lista anterior seleccionaba versiones Git anteriores al soporte de galerías:
ese riesgo de regresión se corrigió en la selección del paquete.

`contrato_galerias.py` comprueba las fuentes realmente seleccionadas antes de
crear el paquete y rechaza esa regresión. Para preparar una versión nueva hay
que revisar explícitamente los orígenes y hashes de sus fuentes y dependencias;
no quitar esta comprobación. El empaquetador también compara el inventario con
las fuentes de aplicación: rechaza archivos nuevos omitidos, fuentes alteradas,
enlaces y rutas privadas. El comando no actualiza hashes automáticamente.
Esto no acredita qué versión está activa en Oracle.

Los formularios administrativos comprueban que la respuesta conserve las fotos
enviadas y su orden antes de anunciar éxito. Una respuesta sin la colección no
se convierte en una orden de borrado. Si el registro se creó pero la galería no
se confirmó, conservan el ID y las selecciones para reintentar una edición sin
duplicar el registro ni volver a subir las fotos ya cargadas.

No reconstruir asociaciones a partir de la fecha o el nombre de archivos UUID:
para recuperar fotos existentes hay que contrastar las tablas de galerías,
archivos y respaldos del servidor. Las salidas vencidas no eliminan estas
colecciones en el código actual.

La galería conserva `embarcaciones.imagen_url` y añade una colección ordenada
en `embarcacion_imagenes_adicionales`. No modifica embarcaciones, tours, salidas,
reservas ni archivos existentes. Retirar una adicional elimina su referencia de
la galería al guardar; el original permanece en disco. No hay limpieza automática
de archivos huérfanos. Las cargas son individuales (5 MB), sin elevar los límites
de Spring o Nginx. Omitir la colección al editar conserva la actual; `[]` la vacía.

Desde Windows, en la raíz del proyecto:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\deploy-seatour.ps1 -ValidarSolo
```

Este comando valida y empaqueta localmente. No usa SSH. Para ejecutar una futura
actualización autorizada, el comando único es:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\deploy-seatour.ps1
```

Se reutilizan servidor, cuenta, clave externa y ruta de `deploy-frontend.ps1`.
Se pueden sustituir mediante `-Servidor`, `-UsuarioSsh`, `-ClaveSsh`,
`-PuertoSsh` y `-RutaProyectoRemota`. La clave no se incluye en el paquete.
El host debe estar previamente en `known_hosts`; no se deshabilita esa comprobación.
Se requiere Python 3 local, ssh/scp, y Python 3.9+, Docker Compose v2, tar y
sha256sum en Ubuntu. La cuenta necesita los permisos existentes de Docker y
lectura del entorno/uploads, directamente o mediante `sudo -n`. El script no
cambia permisos de producción, instala dependencias ni solicita contraseñas.

El paquete incluye todas las fuentes actuales de backend/frontend, también
cambios sin commit y recursos públicos. Excluye datos, uploads, caches, claves y
archivos dotenv. No reemplaza Compose, `.env.production`, Nginx del host, TLS,
DNS o variables de producción. No reutiliza el lanzador de base nueva.

## Secuencia automatizada

1. Comprobar proyecto `seatour-production`, origen/configuración de contenedores,
   salud, imágenes activas, PostgreSQL existente y montaje de uploads.
2. Validar SHA256 y extracción segura del paquete. Bloquear despliegues simultáneos
   con el mismo candado utilizado por el actualizador anterior de frontend.
3. Conservar fuentes e imágenes Docker anteriores. Construir con el Compose
   original únicamente los servicios cuyas fuentes cambiaron, antes de la pausa.
4. Detener frontend/backend. PostgreSQL sigue ejecutándose en su volumen original.
5. Respaldar PostgreSQL con `pg_dump -Fc`, verificar el índice con `pg_restore
   --list`, archivar uploads completos (incluidos originales y derivados), guardar
   hashes y referencias de fotografías principales y conteos de registros.
6. Aplicar, en orden, las migraciones aditivas e idempotentes:
   `20261125_embarcacion_imagenes_adicionales.sql`,
   `20261126_tour_imagenes_adicionales.sql`, `20261126_seatour_music.sql` y
   `20261126_music_publicaciones.sql`. Cada una usa transacción y límites de espera.
   Si existen datos incompatibles con una restricción, falla sin eliminarlos.
   No se ejecutan indiscriminadamente migraciones históricas.
7. Arrancar backend, reponer las restricciones versionadas existentes después de
   Hibernate y comprobar galerías, conteos, principales, hashes de archivos,
   catálogo musical y asociaciones musicales existentes.
8. Recrear frontend para que Nginx resuelva la IP actual del backend. Comprobar
   salud, `/healthz`, `/api/tours` y que entorno, Compose, identidad/arranque del
   contenedor PostgreSQL y sus montajes no hayan cambiado.

Hay una pausa de servicio durante respaldo/migración/arranque. El script no
ejecuta `down`, eliminación de volúmenes, `prune`, inicialización de PostgreSQL
ni recreación de su contenedor. No valida credenciales de servicios externos
ni sustituye pruebas funcionales autenticadas de la aplicación.

Los respaldos privados quedan junto al checkout, por ejemplo:
`/home/ubuntu/.seatour-release-releases/<fecha-id>/`. Incluyen `postgres.dump`,
`uploads.tar.gz`, hashes, `images.tar`, fuentes anteriores y `manifest.json`.
No se eliminan automáticamente: dimensionar espacio para originales, imágenes
Docker y respaldos, y mantener una copia externa según la política del servidor.
La carpeta es 700 y sus archivos privados. El entorno se comprueba por hash;
sus secretos no se imprimen ni se empaquetan.

## Recuperación

Ante error de build, respaldo, SQL, salud o verificación, se restauran fuentes y
etiquetas anteriores. Si ya se había pausado la aplicación, se recrean únicamente
backend/frontend con las imágenes anteriores y se vuelve a verificar su salud.
**La recuperación automática no restaura un dump sobre la base activa:** conserva
los datos actuales y la tabla aditiva, que la versión anterior puede ignorar.
Tampoco borra fotografías.

Si se interrumpe el proceso/host y no termina esa recuperación, `RECUPERAR.txt`
del respaldo contiene el comando completo. Ejemplo desde Ubuntu y la misma cuenta:

```bash
python3 /home/ubuntu/.seatour-release-releases/FECHA-ID/actualizar.py \
  --project /home/ubuntu/seatour-release \
  --recover /home/ubuntu/.seatour-release-releases/FECHA-ID
```

Este modo carga las imágenes archivadas, recupera las fuentes y restablece
backend/frontend sin tocar PostgreSQL ni uploads. Se detiene si Compose,
entorno o PostgreSQL cambiaron desde el respaldo. Si PostgreSQL/host se perdieran,
el dump y el archivo de fotografías son el material para recuperación de desastre
en un entorno separado; esa restauración destructiva no se automatiza contra la
base productiva. No ejecutar el inicializador de base nueva como recuperación.

## Verificación local realizada

Se prueban H2/JPA, componentes Angular, música, empaquetado y actualización/rollback
con ejecutor Docker simulado. También se ejecutó PostgreSQL 17.11 aislado: las
cuatro migraciones dos veces y pruebas con fotografías PNG reales, creación y
edición de tours/embarcaciones, consultas posteriores y reconstrucción del contexto
Spring. Se conservaron los originales y las asociaciones. No es una reconstrucción
de contenedores ni una comprobación ARM64. No se ejecutó un despliegue público.

`probar_contenedores.py` prepara el ensayo de reconstrucción real con un proyecto
aleatorio `seatour-galerias-test-*`, volúmenes nuevos, red privada y puerto loopback.
Usa el paquete verificado y las API reales, aplica migraciones dos veces, crea y
edita galerías, reconstruye/recrea backend/frontend y compara archivos, asociaciones
e identidad/arranque/montajes de PostgreSQL. No ejecuta `down`, `rm` o `prune` y
conserva los datos del ensayo. Solo admite un daemon Docker local.

```powershell
python -B .\deploy\production\probar_contenedores.py
```

En esta sesión el motor Docker no fue accesible (pipe ausente y restricciones de
acceso a Docker Desktop/WSL), por lo que ese ciclo no pudo ejecutarse. El script
se detuvo en la comprobación inicial, sin construir ni crear contenedores.

## Diagnóstico de fotografías anteriores, sin cambios en el servidor

Antes del despliegue puede ejecutarse desde Windows:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\auditar-galerias.ps1
```

El script envía Python por stdin de SSH, sin SCP ni archivos temporales remotos.
Usa el sudo no interactivo existente, lee metadatos Docker, ejecuta SELECT dentro
de transacciones READ ONLY y examina archivos/índices de hasta veinte respaldos
del mismo proyecto. No imprime secretos ni consulta datos personales. La lectura
de archivos comprimidos grandes puede tardar; no se extraen ni modifican.

El JSON distingue referencias con archivo presente, referencias sin archivo,
archivos sin asociación en estas dos galerías y asociaciones/archivos encontrados
en respaldos. Si existen asociación y archivo, una versión compatible puede volver
a mostrarlos. Si solo hay archivos, no se adivina su propietario. Si hay asociaciones
en un manifiesto o dump y originales en disco/respaldo, es posible preparar una
recuperación posterior revisada. Este diagnóstico no restaura dumps ni modifica
asociaciones y no garantiza recuperar archivos que ya no existan en ninguna copia.

## Galería de tours

El mismo actualizador incluye también `sql/20261126_tour_imagenes_adicionales.sql`,
una migración aditiva para `tour_imagenes_adicionales`. Conserva `tours.imagen_url`,
las fotografías originales y las referencias de galerías existentes, que se
respaldan y verifican junto con las de embarcaciones. No cambia el comando de
actualización. Los tours admiten cuatro adicionales opcionales; solo el detalle
abierto desde la sección Tours del cliente muestra su galería. Los listados y
las demás secciones mantienen su imagen principal. Retirar una adicional no
borra su archivo del almacenamiento.
