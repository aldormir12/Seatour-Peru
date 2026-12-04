# SeaTour Music: preparacion del catalogo

Incluye catalogo, importacion administrativa y entrega de audio, ademas del selector
musical y los fragmentos opcionales de 30 segundos en publicaciones. El catalogo
puede permanecer vacio. No modifica reservas, pagos ni reglas de moderacion.

## Carpetas locales

```text
local-media/music/
  inbox/       MP3 pendientes; se recorren tambien sus subcarpetas
  covers/      portada opcional con el mismo nombre base del MP3 (.jpg/.jpeg/.png)
  processed/   informes JSON de cada ejecucion
scripts/music/
  importar-musica.ps1   entrada PowerShell
  importar.py          metadatos, portadas, paquete y transferencia SSH
  registrar.py         validacion e importacion en el servidor
  test_importacion.py  comprobaciones locales sin red
```

El contenido multimedia y los informes locales estan ignorados por Git. Los MP3 y
`local-media` estan excluidos del contexto Docker. No copiar canciones a `public/`,
`src/` ni al paquete de fuentes.

## Requisitos

- Windows PowerShell 5.1 o superior, Python 3.9+, OpenSSH (`ssh` y `scp`).
- FFmpeg y FFprobe gratuitos, instalados previamente y disponibles en PATH. El
  importador no instala herramientas ni descarga musica. Solo ejecuta binarios locales.
- La clave SSH y el host conocido deben ser los mismos que en el actualizador.
- Solo para importar al servidor: actualizar el backend y aplicar `sql/20261126_seatour_music.sql` mediante
  `deploy-seatour.ps1`. **Esta preparacion no despliega nada automaticamente.**
- Oracle debe tener Python 3.9+, Docker y el acceso administrativo `sudo -n` que
  utiliza la instalacion actual. No se solicita ni se guarda una contrasena de PostgreSQL.

Desde la raiz del proyecto, tras copiar canciones a inbox:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\music\importar-musica.ps1 -Servidor "144.22.189.6" -UsuarioSsh "ubuntu" -ClaveSsh "D:\Usuario\Descargas\ssh-key-2026-11-23.key" -PuertoSsh 22 -RutaProyectoRemota "/home/ubuntu/seatour-release" -ProyectoCompose "seatour-production"
```

Para revisar metadatos y portadas sin SSH, sin mover originales y sin importar:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\music\importar-musica.ps1 -PrepararSolo
```

## Comportamiento y recuperacion

### Asociaciones manuales de portadas

Las correcciones expresas del usuario se guardan en `revision-portadas.json`,
seccion `metadatosConfirmados`, con nombre exacto del MP3 y SHA-256. Esos campos
tienen prioridad sobre las inferencias, ID3 y respuestas online, sin escribir
etiquetas en el audio. Un SHA diferente exige revisar la correccion. Las elecciones
de portada no cambian por si mismas el album discografico de una cancion.

`local-media/music/asociaciones-portadas.csv` usa UTF-8 y las columnas exactas
`archivo_mp3,portada`: rutas relativas a `inbox/` y `covers/`, respectivamente.
Respeta nombres exactos (incluidos acentos, comas y subcarpetas); se rechazan rutas
fuera de covers, imagenes ausentes y varias portadas distintas para un mismo MP3.
Una imagen puede aparecer en muchas filas. El CSV tiene prioridad sobre portadas
por nombre, caché online e incrustadas. No modifica las etiquetas ni el SHA del MP3.

La revision local puede regenerarse con:

```powershell
python scripts/music/asociar_portadas.py
```

Cruza los informes existentes por SHA, normaliza nombres para proponer coincidencias,
conserva filas previas y utiliza las confirmaciones/dudas de `revision-portadas.json`.
El resultado se detalla en `processed/informe-asociaciones-portadas.json`, con
asociadas, pendientes, imagenes sin usar, ambiguedades y portadas compartidas.
Las dudas visuales de artista/version no se aceptan automaticamente. El CSV conserva
la imagen automatica de Ismael Serrano sin alterar `catalogo-online.json`.

`PrepararSolo` lee el CSV automaticamente. FFmpeg convierte las portadas manuales
(JPEG/PNG/WebP/AVIF) al JPEG por hash del contrato existente, solo dentro del paquete
temporal: no crea copias adicionales en covers. Varias canciones con la misma imagen
comparten un solo archivo por hash en el paquete y en el almacenamiento del servidor.
El enriquecedor respeta el CSV antes de consultar Internet y no sustituye la caché online.

En una futura importacion autorizada, `archivo_portada` se guarda en PostgreSQL.
Al repetir un SHA, solo se rellena una portada ausente o se aplica una portada manual
validada; se conservan titulo, artista, album, actividad, publicaciones y demas datos.
Se informa como `portada_actualizada`. Los archivos de portadas anteriores se conservan.
No requiere migraciones: el endpoint existente `/api/music/canciones/{id}/portada`
entrega el JPEG compartido y el DTO ya expone `portadaUrl` a Angular.
La asociacion del CSV es local; estos comandos no cambian PostgreSQL en PrepararSolo.

### Portadas online opcionales (sin importacion)

El proceso completo se ejecuta con estos dos comandos, desde la raiz:

```powershell
.\scripts\music\importar-musica.ps1 -PrepararSolo
.\scripts\music\enriquecer-musica.ps1
```

El primer comando prepara metadatos y portadas locales. El segundo identifica y
completa solo canciones pendientes y escribe el resultado consolidado en
`local-media/music/processed/informe-final.json`. No hace falta volver a preparar.
Este informe contiene el catalogo con `metadatos`, fuentes y MBIDs, contadores por
SHA-256, `duplicados` y `pendientes`. Los informes anteriores de preparacion se
conservan como evidencia. El informe final se actualiza atomicamente en cada
ejecucion; no se selecciona como entrada de preparacion por accidente.

Requiere Python 3.9+ (solo biblioteca estandar); el primer comando tambien necesita
FFprobe y FFmpeg en PATH. No instala dependencias, usa SSH, importa a Oracle ni
ejecuta migraciones. El segundo comando verifica cada original contra el SHA-256
de su informe; si cambio o falta, pide una preparacion nueva. Puede elegirse un
informe con `-Informe ruta\al\informe.json`.

MusicBrainz identifica mediante titulo, artista, colaboradores y duracion (tolerancia
maxima entre 3 segundos y 2%). Reconoce `feat.`, `ft.`, `&`, comas, alias explicitos
como `Jungkook (??)` y prueba el orden inverso cuando ambos campos proceden del
nombre. Solo usa un candidato unico y verifica sus MBIDs; no decide por score.
Si falta el artista puede buscar por titulo y duracion, pero rechaza respuestas de
varios artistas o grabaciones. Un nombre con coma como `Cancion, Artista` se trata
como hipotesis que debe confirmar MusicBrainz, sin cambiar los originales.
Conserva las versiones indicadas (remix, live, remaster). Los ID3 existentes siempre
conservan prioridad; los campos inferidos del nombre pueden corregirse al verificarse.

Solo acepta albumes oficiales sin tipos secundarios de recopilacion/remix/live,
del artista principal por MBID. Si hay varios grupos de albumes posibles, exige
el album conocido o revision manual. Para las colaboraciones el credito del album
puede ser solo del artista principal. Verifica que la edicion contenga la grabacion
y que Cover Art Archive asocie la portada frontal aprobada a esa misma edicion.
Prueba las ediciones del unico album validado. No puede deducir la edicion exacta
original de un MP3 sin etiquetas; las ediciones aceptadas pertenecen al mismo album.

Las portadas JPEG/PNG (hasta 5 MB) se guardan en `covers/<sha256-del-audio>.*`.
Las extraidas o normalizadas por FFmpeg tambien persisten por hash de imagen,
para que el informe nunca dependa del directorio temporal eliminado. Se publican
completas sin sobrescribir archivos existentes. `covers/catalogo-online.json`
conserva metadatos, grabacion, album, procedencia y hash de la imagen. Cada etapa
correcta se guarda antes de continuar: una caida al descargar no pierde la
identificacion. Los exitos con portada cuyo hash sigue siendo valido se reutilizan
sin nuevas consultas. Se mantienen la prioridad de las portadas externas por
nombre y la extraccion de portadas incrustadas.

La cache de respuestas exitosas e imagenes en `cache-online/` no caduca. Solo las
respuestas sin coincidencias y los 404 caducan a los siete dias. Los fallos HTTP
y de red no se almacenan como ausencia de datos. La asociacion por SHA-256 evita
repetir trabajo con copias del mismo audio. Un candado del sistema operativo
impide dos enriquecimientos simultaneos y se libera tambien si el proceso termina.

El User-Agent predeterminado identifica SeaTourMusic/version y el repositorio de
contacto. Se puede sustituir con `-UserAgent 'MiAplicacion/1.0 (https://mi-contacto)'`.
MusicBrainz recibe como maximo una peticion cada 1,1 segundos, incluidos reintentos.
Los limites se conservan en disco entre ejecuciones. Ante HTTP 408/429/500/502/503/504
realiza hasta cuatro intentos con esperas de 2, 4 y 8 segundos, ampliadas por
`Retry-After` (segundos o fecha HTTP). Si pide esperar mas de 60 segundos, se
aplaza la consulta hasta otra ejecucion sin ignorar el plazo. Tras agotar los
reintentos, pausa esa fuente para el resto de la ejecucion y conserva el plazo
minimo de 60 segundos para el siguiente intento. Los errores temporales se
reportan como `pendiente_reintento`, separados de `revision_manual`; un 503 del
servidor puede persistir aun respetando el limite. Una red bloqueada no provoca
intentos repetidos para cada cancion. La cache disponible sigue utilizandose.

No hay scraping ni APIs de pago. Google Imagenes solo aporta enlaces de revision.
No se agrego TheAudioDB: sus condiciones gratuitas describen proyectos de desarrollo
y restricciones para publicacion; no se pudo confirmar acceso sin credenciales y
permiso suficiente para el uso previsto en SeaTour. Fuentes oficiales revisadas:
- https://musicbrainz.org/doc/MusicBrainz_API/Rate_Limiting
- https://musicbrainz.org/doc/Cover_Art_Archive/API
- https://www.theaudiodb.com/free_music_api
- https://www.theaudiodb.com/docs_terms_of_use.php

Validacion local, sin red ni importaciones:

```powershell
python -m unittest discover -s scripts/music -p 'test_*.py'
python -m compileall -q scripts/music
```

### Preparacion local

Lee titulo, artista, album, genero y duracion mediante FFprobe. Conserva las etiquetas
ID3 existentes. Si faltan titulo o artista, reconoce `Artista - Cancion` (tambien
guiones largos o con espacio en un solo lado) y `Artista 'Cancion'`. Retira sufijos
como `(mp3j.cc)`, `(Lyrics)`, `(Official Audio)`, `(Audio)`, `(Lyric Video)` y
`- copia`, conservando colaboraciones y versiones como `(R3hab Remix)`.
El formato con guion se interpreta en el orden artista/titulo; sin etiquetas que
confirmen otro orden no se puede detectar un nombre escrito al reves.
No consulta servicios externos ni adivina artistas de nombres sin separador,
con comas o con varios separadores. En esos casos conserva el nombre limpio como
referencia y `Artista desconocido` cuando falta artista, y solicita revision.
El genero
se conserva como clasificacion sencilla, sin crear un modulo adicional. Admite MP3
de hasta 100 MB y duracion positiva de hasta 24 horas.

La portada adicional tiene prioridad sobre la incrustada. FFmpeg la normaliza a
JPEG de hasta 1024 px; si falla, la cancion puede importarse sin portada y queda
una advertencia. Las canciones pueden incorporarse antes de disponer de portadas.

SHA-256 identifica el MP3 completo, incluidos sus ID3: cambiar etiquetas cambia
su identidad binaria. No se detectan duplicados acusticos entre codificaciones
diferentes. El indice unico evita repetir registros y no reactiva canciones.
Solo puede actualizarse su portada segun las reglas de prioridad descritas arriba.

El informe `local-media/music/processed/informe-*.json` contiene `resultados` con
el catalogo preparado, `correccionManual` solo con los archivos cuyos campos no
pudieron identificarse, y `duplicados` con el SHA-256 y todos sus archivos de origen.
Los duplicados no son errores; solo se empaqueta una cancion por hash. Las
advertencias de portada permanecen en `resultados`, sin pedir corregir metadatos.
Puedes repetir `-PrepararSolo` sin clave SSH disponible ni acceso a Oracle;
solo requiere Python, FFprobe y FFmpeg locales. Cada ejecucion genera un informe
nuevo y conserva los anteriores. No ejecuta migraciones.

El worker comprueba proyecto, rutas (incluida la ruta historica de PostgreSQL),
salud, volumen persistente y que el backend resuelva al PostgreSQL seleccionado.
Usa el mismo candado del actualizador para no importar durante un respaldo o
despliegue. No inicia, detiene, recrea ni elimina contenedores o volumenes.

Los archivos se publican atomicamente con nombres derivados del hash, se verifica
su integridad y despues se inserta el registro. No se sobrescriben archivos
existentes con otro contenido. Los archivos son legibles por el usuario real del
backend. El catalogo vive en PostgreSQL y los archivos en:

```text
/var/lib/seatour/uploads/music/audio/<sha256>.mp3
/var/lib/seatour/uploads/music/covers/<sha256>.jpg
```

Se reutiliza el bind mount `/app/uploads`; no hay nuevos volumenes. El backend usa
por defecto `./uploads/music`, que dentro de su WORKDIR `/app` resuelve al mismo
almacen incluso si el Compose existente aun no declara la variable nueva.
Los respaldos completos de PostgreSQL y uploads del actualizador ya incluyen musica.

Los originales permanecen intactos en inbox, tambien tras confirmar una importacion.
No se renombran ni se reescriben etiquetas. Cada ejecucion escribe un informe JSON con metadatos, hashes,
estados y errores. Si se interrumpe entre copiar e insertar, puede quedar un archivo
sin registro: repetir el comando lo reutiliza de forma segura. Si la confirmacion
se pierde tras insertar, repetir detecta el duplicado. No se requiere vaciar tablas,
restaurar la base ni eliminar archivos para reintentar.

## API y Angular

- `GET /api/music/canciones?q=&clasificacion=&pagina=0&tamanio=20` (maximo 50).
- `GET /api/music/clasificaciones`.
- `GET /api/music/canciones/{id}`.
- `GET|HEAD /api/music/canciones/{id}/audio`: `audio/mpeg`, rangos HTTP, sin cargar
  el MP3 completo en memoria. Los rangos invalidos reciben 416.
- `GET|HEAD /api/music/canciones/{id}/portada`.

Lectura publica de canciones activas; no existe un endpoint HTTP de escritura.
Las rutas del disco y los hashes internos no se exponen en el DTO.
`MusicService` y `music.models.ts` preparan busqueda, clasificaciones, detalle y URL
de recursos. El futuro reproductor debe usar directamente audioUrl para conservar
Range, sin descargar el MP3 entero como Blob.

## Publicaciones y reproductor compartido

El editor permite buscar por titulo/artista, filtrar por genero, preescuchar la
cancion y elegir un segundo inicial en una linea de tiempo. La previsualizacion
reproduce 30 segundos; confirmar asocia esa seleccion al formulario. Permite
cambiar o retirar musica. Las canciones de menos de 30 segundos pueden escucharse,
pero no seleccionarse para una publicacion.

La migracion `sql/20261126_music_publicaciones.sql` agrega una referencia opcional
a la cancion y su segundo inicial, sin cambiar los datos existentes. Esta registrada
en el actualizador, despues de la migracion del catalogo. El backend valida la
cancion activa y que el fragmento completo quepa dentro de su duracion.

Los contratos POST/PUT existentes aceptan un objeto opcional:

```json
{"musica":{"cancionId":12,"inicioSegundo":45}}
```

Omitir `musica` (o enviarla null) conserva la asociacion al editar. Enviar
`{"musica":{"cancionId":null,"inicioSegundo":null}}` la retira. La respuesta
incluye titulo, artista, duracion, comienzo y audioUrl; no incluye portadas de album.
El coordinador detecta tambien ediciones que cambian unicamente la musica y mantiene
el control de version de la publicacion. La respuesta monta canciones por lotes.

Feed y detalle reutilizan el carrusel con un boton de sonido en la esquina y el
nombre/artista debajo de las fotos. Los nombres largos se desplazan horizontalmente,
respetando la preferencia de movimiento reducido. Las publicaciones sin fotografias
tienen un control discreto debajo del espacio de recuerdo, sin portadas de album.

`ReproductorMusicService` mantiene un unico elemento Audio para toda la aplicacion,
incluidas las preescuchas. Usa directamente las URL con Range, sin Blob y sin
reproduccion automatica. Cambiar de reproductor pausa el anterior. Salir de la
publicacion, desplazarla fuera de pantalla, abrir su detalle/editor, navegar o
ocultar la pestana detiene el audio correspondiente y libera su recurso. Cerrar
el selector tambien libera la preescucha. No se generan archivos recortados.

### Archivos del bloque de integracion

- Nuevos: `selector-musica.{ts,html,css}` y `musica-publicacion.{ts,html,css}` en
  `seatour-frontend-angular/src/app/components/experiencias/`.
- Nuevos: `reproductor-music.service.ts` y su `.spec.ts` en
  `seatour-frontend-angular/src/app/services/music/`.
- Modificados: editor, carrusel, tarjeta de publicacion y detalle de experiencias;
  `experiencias.models.ts`, `experiencias.service.ts`, `experiencias-envios.service.ts`,
  `music.models.ts` y el comentario de `music.service.ts`.
- Backend: `PublicacionExperiencia.java`, los tres DTO de publicacion,
  `EscrituraPublicacionService.java` y `PublicacionRespuestaService.java`.
- Nuevos: `dto/music/MusicaPublicacionCambio.java`, `dto/music/MusicaPublicacionRespuesta.java`,
  `service/music/MusicaPublicacionService.java` y su prueba puntual.
- Migracion nueva y registro en `actualizar.py` / `inicializar-base-nueva.psql`.

Comprobaciones de este bloque: compilacion Angular (incluidas plantillas) correcta;
tres pruebas del reproductor compartido correctas; compilacion Java aislada de los
cambios y dos pruebas puntuales de asociacion/limites correctas. Angular mantiene
advertencias de plantillas ajenas a Music. No se ejecutaron suites completas,
migraciones contra produccion ni despliegues. Quedan pendientes aplicar la migracion
al actualizar y revisar la interfaz/reproduccion con canciones reales en navegadores.

## Archivos de esta etapa

Nuevos:

- `local-media/music/{inbox,covers,processed}/.gitkeep`.
- `scripts/music/{importar-musica.ps1,importar.py,registrar.py,test_importacion.py,README.md}`.
- `sql/20261126_seatour_music.sql`.
- `src/main/java/com/seatour/seatour/model/music/Cancion.java`.
- `src/main/java/com/seatour/seatour/repository/music/CancionRepository.java`.
- `src/main/java/com/seatour/seatour/service/music/CatalogoMusicService.java`.
- `src/main/java/com/seatour/seatour/controller/music/CatalogoMusicController.java`.
- `src/main/java/com/seatour/seatour/dto/music/{CancionRespuesta,CancionesPagina}.java`.
- `src/test/java/com/seatour/seatour/controller/music/CatalogoMusicRangeTest.java`.
- `seatour-frontend-angular/src/app/services/music/{music.models.ts,music.service.ts}`.

Modificados:

- `.gitignore`, `.dockerignore`, `seatour-frontend-angular/.dockerignore`.
- `Dockerfile`, `compose.yaml`, `compose.production.yaml`.
- `src/main/resources/application.properties`.
- `src/main/java/com/seatour/seatour/config/SecurityConfig.java` (solo reglas de Music).
- `deploy/production/actualizar.py` (registro de migracion).
- `deploy/production/inicializar-base-nueva.psql` (inclusion de migracion en bases nuevas).

## Verificacion de esta preparacion

- TypeScript: comprobacion `tsc --noEmit` correcta.
- Java: compilacion aislada de las clases nuevas de Music correcta. Comprobacion
  del controlador con Spring 7.0.9: respuesta parcial 206, HEAD sin cuerpo y rango
  invalido 416 correctos.
- Importador: tres comprobaciones unitarias locales correctas; comprobacion con
  MP3 sintetico y portada incrustada correcta (ID3, duracion, extraccion y hash).
- Worker: escape de literales SQL y rechazo/limpieza de archivos alterados
  comprobados sin Docker ni acceso de red.
- El intento normal mediante Maven encontro errores locales de recursos del
  compilador (`Cannot close compiler resources` / fallo de testCompile). Por eso
  la comprobacion Java se aislo; no se certifica el empaquetado JAR completo.
- No se ejecuto la migracion SQL ni una importacion real contra PostgreSQL,
  no se conecto a Oracle y no se realizaron despliegues.
