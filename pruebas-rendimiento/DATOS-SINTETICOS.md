# Datos sintéticos reproducibles de seatour-perf

El generador utiliza Python 3.10+ y su biblioteca estándar. No usa Faker,
servicios de imágenes, OpenAI, Groq, SMTP ni datos del entorno principal. No
incluye scripts ni escenarios k6 y no ejecuta carga. No modifica Java, las
entidades, las migraciones ni la configuración de rendimiento.

## Preparar, comprobar y restablecer

Desde la raíz del repositorio, con el entorno aislado ya preparado y sus
imágenes disponibles localmente:

```powershell
# Primera siembra. El instante UTC actual se registra en el manifiesto.
.\pruebas-rendimiento\preparar-datos.ps1 -Perfil pequeno -Semilla 20261026

# Comprobar conteos, relaciones, fotografías y huellas del snapshot.
.\pruebas-rendimiento\verificar-datos.ps1

# Reproducir exactamente la última semilla, configuración e instante registrados.
# Respalda y REEMPLAZA únicamente los datos y archivos de seatour-perf.
.\pruebas-rendimiento\restablecer-datos.ps1

# Cambiar deliberadamente de volumen de datos: también respalda el anterior.
.\pruebas-rendimiento\preparar-datos.ps1 -Perfil mediano -Semilla 20261026 -Reemplazar

# Configuración personalizada; no se ejecutó una siembra grande en este bloque.
.\pruebas-rendimiento\preparar-datos.ps1 -Perfil grande -Escala 2 `
  -Salidas 24000 -Comentarios 10 -Fotos 3 -Pixeles 256 -Semilla 42 -Reemplazar

# Referencia temporal explícita para reproducir un snapshot concreto.
.\pruebas-rendimiento\preparar-datos.ps1 -Perfil pequeno -Semilla 20261026 `
  -InstanteBase '2026-10-26T20:00:00Z' -Reemplazar

# Pruebas locales del generador y la protección de destino, sin base de datos.
python -B -m unittest discover -s pruebas-rendimiento/datos -p test_*.py -v

# Pruebas SQL negativas: datos inconsistentes rechazados y revertidos, solo en perf.
python -B .\pruebas-rendimiento\datos\comprobar_rechazos.py
```

`-Reemplazar` es necesario si ya existe un dataset. No hay parámetros para
elegir servidor, usuario de PostgreSQL, base, contenedor ni volumen. Para un
primer uso, `iniciar.ps1` prepara la infraestructura; los comandos de datos
posteriores no hacen builds ni pulls y no ejecutan la sonda externa del
verificador de infraestructura. Sus únicas peticiones HTTP son a localhost.

## Tamaños predeterminados

| Perfil | Clientes | Operadores / embarcaciones | ADMIN | Tours | Salidas | Reservas |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| pequeno | 120 | 8 | 2 | 12 | 120 | 720 |
| mediano | 1.200 | 24 | 3 | 48 | 1.200 | 7.200 |
| grande | 12.000 | 96 | 4 | 192 | 12.000 | 72.000 |

`-Escala` multiplica los conteos anteriores (1–20); `-Salidas` sustituye el número
de salidas (20–240.000). Se crean seis reservas por salida. También se pueden
variar comentarios por experiencia (0–30), fotografías (1–5) y resolución PNG
(32–1.024 píxeles). Cada experiencia tiene dos me gusta. Se crean cuatro
categorías y los tres adicionales base del sistema, con asociaciones a tours.

Las experiencias y reseñas se derivan de las reservas elegibles, no de un
conteo independiente que pudiera dejar relaciones inválidas. La mitad de las
salidas son históricas; dentro de esa mitad, 80 % completadas, 10 % canceladas y
10 % no realizadas. La otra mitad son programadas futuras. Se usan estas cuatro
clases estables; no se fuerza un EN_CURSO fuera del horario operativo.

## Reglas analizadas y conservadas

- **Identidad:** roles `ADMIN`, `OPERADOR`, `CLIENTE`; autores/responsables y
  clientes se vinculan a su rol correspondiente. Todos los nombres son
  explícitamente sintéticos. Los correos usan exclusivamente
  `@seatour-perf.example.invalid`, sin destinatarios reales.
- **Contraseñas:** `PasswordConfig` usa PBKDF2 de Spring Security v5_8: salt de
  16 bytes, 310.000 iteraciones, HMAC-SHA256, salida de 32 bytes y representación
  hexadecimal. Se reproduce ese formato y se comprueba el login de los tres
  roles. Se comparte una credencial pública de fixture; no es un secreto real.
- **Catálogo:** tours de 120 minutos, precios positivos con dos decimales,
  categorías y zonas válidas. Embarcaciones de 20 o 40 plazas, matrículas con
  formato `ST-00001-PF`, tipos y estado admitidos por los DTOs.
- **Tarifas:** no existe una entidad o tabla de tarifas. Se respeta
  `TarifasPasajerosService`: niño 30 % de descuento, adulto 0 %, adulto mayor
  20 %, con redondeo HALF_UP por precio unitario. Los adicionales reproducen
  `ReservaAdicional`: POR_PERSONA multiplica por pasajeros, POR_RESERVA por uno.
- **Agenda:** zona America/Lima (UTC−05), horarios 06:00/10:00/14:00/18:00,
  sin solapamientos de operador ni embarcación; se respeta el buffer de 60
  minutos de esta última. Cada embarcación tiene su operador independiente.
- **Reservas:** PENDIENTE, CONFIRMADA y CANCELADA, con pagos ficticios aprobados
  o rechazados, composición de pasajeros y suma de importes coherentes. Cupos
  disponibles = capacidad − pasajeros PENDIENTES/CONFIRMADOS. No hay reservas
  activas duplicadas para cliente/salida. Hay cancelaciones vencidas y manuales;
  nunca hay reservas activas sobre salidas canceladas/no realizadas.
- **Elegibilidad:** `ElegibilidadExperienciaService` y `ResenaService` requieren
  reserva CONFIRMADA y salida COMPLETADA. Se respeta una publicación activa
  por reserva y una reseña por reserva, puntuaciones 1–5 y fechas posteriores
  al fin real.
- **Comunidad:** publicaciones visibles, ocultadas por ADMIN, eliminadas y
  retenidas; comentarios y respuestas con principal raíz y destinatario del
  mismo hilo. Textos válidos y neutros. Fotografías únicas con posiciones 1–5.
- **Archivos:** PNG geométricos creados localmente, con UUID determinista y CRC
  PNG; fotos de tours, embarcaciones y experiencias dentro del volumen propio.
  Avatares de muestra se guardan como bytea en PostgreSQL. No se copian
  fotografías originales ni referencias del sistema principal.
- **Moderación simulada:** evaluaciones PENDIENTE, EN_PROCESO, COMPLETADA y
  OBSOLETA; decisiones APROBADO/REVISION/BLOQUEADO, categorías y puntuaciones
  válidas. Existen incidentes, denuncias y eventos administrativos de apertura,
  revisión, ocultación y cierre. También hay historial contextual simulado con
  tokens cero. Los modelos se llaman `fixture-ia-sin-proveedor` y
  `fixture-contextual-sin-proveedor`; no se atribuyen resultados a proveedores.
  `aplicada_en` siempre es nulo: los bloqueos históricos de visibilidad se
  atribuyen a ADMIN, no a una acción automática real.
- **Huellas:** SHA-256 de bytes de cada imagen y texto. La huella de contenido
  reproduce `HuellaContenidoExperienciaService`: longitud big-endian antes de
  cada texto, nombre de archivo y posición. Contexto de publicación calculado
  sobre esa huella y la versión del hilo. Se validan contra archivos y filas.
- **Notificaciones:** tipos y claves de deduplicación admitidos, estados leídos
  y no leídos y relaciones internas válidas.

La siembra construye snapshots relacionales mediante COPY, no reproduce todas
las llamadas ni todos los efectos secundarios del flujo HTTP. Por ejemplo, no
genera comprobantes/QR, tokens revocados ni historial de modificaciones de reserva.
No constituye una simulación de exactitud de moderación ni una prueba de pagos.

## Reproducibilidad y reloj real

Con el mismo código, perfil, semilla, opciones e instante base, los COPY,
identificadores, importes y archivos tienen hashes idénticos. Los IDs y
secuencias se reinician únicamente dentro de la base aislada. El manifiesto
registra todos los parámetros, columnas, conteos y hashes de filas serializadas
y archivos. Las rutas temporales y los respaldos pueden tener UUID distintos;
el contenido del dataset permanece idéntico.

**El reloj de Spring Boot no se congela ni se desactivan sus jobs funcionales.**
Las reservas individuales pendientes vencen a los 15 minutos. El generador
sitúa su creación dos minutos antes del instante base; quedan aproximadamente
13 minutos para el snapshot inicial. Tras ese plazo, o al reproducir una fecha
antigua, la aplicación puede cancelar reservas, liberar cupos y generar avisos,
como corresponde. `verificar-datos.ps1` es estricto y detecta esos cambios de
conteo frente al snapshot. Para otra sesión de pruebas viva, ejecutar
`preparar-datos.ps1 ... -Reemplazar` sin instante explícito; para reproducir
exactamente el estado inicial, usar `restablecer-datos.ps1` y consultar la
validación realizada antes de reactivar Spring Boot.

Las tablas operativas `intentos_login` y `tokens_revocados` se comprueban vacías
durante la siembra transaccional, pero sus conteos no se exigen iguales una vez
arrancada la aplicación: los logins y logout legítimos pueden poblarlas. El login
de comprobación de los tres roles crea tres filas operativas de intentos, sin
fallos. No se borran para maquillar el resultado. El informe diferencia
`registros` generados de `registros_actuales` y sus tablas operativas.

## Protecciones, transacción y recuperación

Se reutilizan las guardas de infraestructura y se repiten en Python las
comprobaciones de etiquetas, proyecto, montajes efectivos, driver/opciones de
volumen, variables, red interna, identidad PostgreSQL y huella del esquema.
Una prueba específica rechaza `seatour_postgres_data` antes de ejecutar SQL.
Ningún comando acepta nombres de recursos del usuario. No se leen registros de
personas ni se ejecuta SQL contra PostgreSQL principal.

Se rechazan cuentas fuera del dominio sintético. Los archivos existentes deben
estar vacíos en la primera siembra o tener el marcador de fixture del volumen
aislado. Se detienen únicamente backend y entrada `seatour-perf`; PostgreSQL
aislado permanece disponible para el mantenimiento. Antes de cambiar datos se
crean `postgres.dump`, `uploads.tar.gz` y sus hashes en
`.local/datos/backups/<operacion>/`.

El restablecimiento de tablas usa una sola transacción, conserva todas las
restricciones/FK y ejecuta las aserciones antes de COMMIT. No se eliminan
volúmenes ni se usa `down -v`. Los archivos se reemplazan únicamente mediante
un contenedor auxiliar sin red, con raíz de solo lectura y el volumen
`seatour_perf_uploads_data` como único destino de datos. Los archivos nuevos
quedan legibles por el UID 999 del backend. Si falla la operación, se revierte
SQL y se restauran archivos; si ya se había confirmado la transacción, se
recupera además el dump previo. Los servicios quedan detenidos si falla la
preparación; no se continúa silenciosamente con un dataset incompleto.

Un candado y `.local/datos/operacion.json` registran la operación. El mecanismo
no es una transacción distribuida frente a una caída del equipo: ante una
interrupción forzada, revisar ese diario y los respaldos antes de retirar un
candado obsoleto. No ejecutar dos siembras o un arranque manual a la vez.
Un fallo de salud/login posterior al arranque se informa sin borrar el dataset.

## Evidencia y acceso de prueba

- `.local/datos/activo.json`: manifiesto actual completo.
- `.local/datos/resultado.json`: conteos del snapshot previo al arranque,
  aserciones, respaldo y resultados HTTP posteriores.
- `.local/datos/verificacion.json`: última verificación del estado actual,
  diferenciando las filas generadas de las operativas de autenticación.
- `.local/datos/generados/<operacion>/`: entradas COPY, SQL, PNG y manifiesto.
- `.local/datos/backups/<operacion>/`: respaldos previos, incluidos sus hashes.

Usuarios de muestra: `admin000001@seatour-perf.example.invalid`,
`operador000001@seatour-perf.example.invalid` y
`cliente000001@seatour-perf.example.invalid`.
Contraseña pública para todos: `Perf-Solo-Pruebas-2026!`.
Solo sirven dentro de la base aislada. Los JWT de las verificaciones no se
guardan ni se imprimen. `.local/` y `__pycache__/` están excluidos de Git y toda
esta carpeta permanece excluida del build principal.

## Dataset pequeño preparado y comprobado

| Entidad | Registros |
| --- | ---: |
| Usuarios (120 CLIENTE, 8 OPERADOR, 2 ADMIN) | 130 |
| Categorías / tours / adicionales / embarcaciones | 4 / 12 / 3 / 8 |
| Salidas / reservas / pagos ficticios | 120 / 720 / 720 |
| Experiencias / comentarios (incluidas 432 respuestas) | 144 / 864 |
| Fotografías de experiencias / avatares bytea | 288 / 14 |
| Reseñas / me gusta / notificaciones | 240 / 288 / 2.178 |
| Evaluaciones IA / puntuaciones por categoría | 576 / 5.200 |
| Historial contextual / incidentes / denuncias / eventos | 15 / 44 / 44 / 146 |

**Total inicial: 12.902 filas y 308 imágenes en el volumen de archivos**
(12 tours, 8 embarcaciones y 288 experiencias), más el marcador de propiedad.
El manifiesto incluye los conteos de las 35 tablas, incluidas las que quedan
vacías. Las referencias temporales se conservan en cada manifiesto, no en este
resumen estático.

Se verificaron las 20 aserciones, restricciones y FK, los SHA-256 de archivos y
huellas IA. Los tres roles autenticaron con HTTP 200 y se sirvieron por HTTP las
imágenes de tour, embarcación y evidencia administrativa protegida; esta última
también comprueba la decodificación y pixelado de ImageIO, sin revelar evidencia
ni escribir eventos adicionales. El restablecimiento real reprodujo exactamente
el manifiesto, todos los COPY y todos los archivos. Las cuatro pruebas locales
pasaron. Los contenedores y montajes principales permanecieron sin cambios.
También pasaron tres pruebas SQL negativas (importe, cupos y FK): todas se
rechazaron y revirtieron. La comprobación final registró 12.902 filas generadas
y 12.905 filas actuales, incluidas las tres creadas por los logins de prueba.
