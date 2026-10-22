# Activación local de moderación IA: estado y procedimiento

## Intervención del 21 de octubre de 2026

Destino comprobado: base `seatour_db`, usuario `seatour_user`, contenedor
`seatour-postgres-1`. La conexión de Spring Boot ejecutado en Windows debe usar
`jdbc:postgresql://localhost:5433/seatour_db`; dentro de Docker el servicio
PostgreSQL escucha en `postgres:5432`.

La inspección previa no encontró tablas, columnas ni índices de IA de 3A/3B.
Se creó un respaldo PostgreSQL en formato custom dentro del contenedor:
`/tmp/seatour_antes_ia_3a_3b_20261021.dump`.

Se aplicaron y confirmaron, en orden, con `psql -X -v ON_ERROR_STOP=1`:

1. `sql/20261021_experiencias_moderacion_ia_preparacion.sql`.
2. `sql/20261021_experiencias_moderacion_ia_ejecucion.sql`.

Ambas terminaron en COMMIT sin errores. Se comprobaron las claves foráneas,
restricciones validadas, nueva columna `reintentos_agotados boolean NOT NULL
DEFAULT false`, relación opcional `evaluacion_ia_id` y los índices de auditoría:

- `uk_experiencia_evento_evaluacion_ia`: único por evaluación solo para
  OCULTADO/RESTAURADO.
- `uk_experiencia_evento_revision_ia`: único por evaluación solo para EN_REVISION.

Los registros anteriores conservaron sus conteos: publicaciones 4, comentarios
16, fotografías 9, denuncias 0, incidentes 0, eventos 0. También existe
`experiencias_comentarios.en_respuesta_a_id`. Las evaluaciones y el outbox están
vacíos; la cuota inicial tiene solicitudes por minuto/día en cero. No se cargó
el histórico ni se generó contenido para comprobar funcionamiento.

## Configuración comprobada y restricciones

- `OPENAI_API_KEY` no está presente en la sesión de trabajo, en `.env` local ni
  en el entorno configurado del contenedor backend. Solo se comprobó presencia;
  no se imprimieron ni guardaron valores secretos.
- `SEATOUR_IA_HABILITADA` no está definida en esos entornos. Su valor
  predeterminado es `false`.
- `seatour.experiencias.moderacion-ia.acciones-automaticas-habilitadas=false` y
  `seatour.experiencias.moderacion-ia.politica-calibrada=false` en application.properties.
  El bean también comienza con ambas compuertas en false. No hay overrides de
  esas banderas en el contenedor ni en `.env` local revisados.
- El adaptador lee la clave exclusivamente mediante
  `System.getenv("OPENAI_API_KEY")`; definirla como propiedad Spring o argumento
  de programa no funciona. Compose la pasa únicamente al backend, nunca al
  frontend ni como argumento de build.
- Spring Boot iniciado desde el IDE no carga automáticamente el `.env` de Compose.
  Configurar el entorno del proceso Java en la configuración de ejecución local.
- El archivo application.properties conserva `ddl-auto=update` y puerto de BD
  predeterminado 5432. No se modificó. Para este arranque local con migraciones
  manuales se recomienda el override de sesión `SPRING_JPA_HIBERNATE_DDL_AUTO=validate`
  y la URL explícita del puerto 5433.
- El contenedor `seatour-backend-1` estaba detenido durante la revisión. No se
  arrancó ni se reconstruyó. No se ha confirmado el arranque del backend.
- El acceso gratuito de esta cuenta/proyecto no se puede confirmar sin consultar
  información externa o recibir una confirmación del titular. **No se activó IA.**
  Tener una clave no demuestra acceso gratuito. Confirmarlo antes de habilitarla.

## Arranque local, solo después de confirmar acceso gratuito

Usar Java 21 y la configuración de ejecución existente de `SeatourApplication`.
Inyectar la clave mediante el mecanismo privado de variables de entorno del IDE
o del gestor de secretos, exclusivamente en el proceso backend. No pegarla en
archivos versionados, comandos compartidos, argumentos JVM ni capturas.

Variables del proceso Java:

| Variable | Valor / origen |
| --- | --- |
| `OPENAI_API_KEY` | Credencial privada inyectada en el entorno |
| `SEATOUR_IA_HABILITADA` | `true`, únicamente con acceso gratuito confirmado |
| `SEATOUR_IA_PROVEEDOR` | `openai` |
| `SPRING_DATASOURCE_URL` | `jdbc:postgresql://localhost:5433/seatour_db` |
| `SPRING_DATASOURCE_USERNAME` | `seatour_user` |
| `SPRING_DATASOURCE_PASSWORD` | Credencial local existente, sin copiarla al repositorio |
| `SEATOUR_JWT_SECRET` | Secreto existente de la aplicación |
| `SPRING_JPA_HIBERNATE_DDL_AUTO` | `validate` para este arranque con esquema migrado |
| `SEATOUR_IA_MAX_INTENTOS` | `4` |
| `SEATOUR_IA_SOLICITUDES_MINUTO` | `10` |
| `SEATOUR_IA_SOLICITUDES_DIA` | `500` |

En **argumentos de programa** de la ejecución Spring Boot, fijar explícitamente
las compuertas de seguridad (no contienen credenciales):

```text
--seatour.experiencias.moderacion-ia.acciones-automaticas-habilitadas=false
--seatour.experiencias.moderacion-ia.politica-calibrada=false
```

Usar la raíz del repositorio como directorio de trabajo. Las imágenes de
Experiencias se leen de `./uploads/experiencias` por defecto; ese directorio
local existe, pero no se ha comprobado la disponibilidad de cada archivo.
Si los archivos están en otro almacenamiento, configurar
`seatour.experiencias.imagenes.directorio` con su ruta local real. No usar URLs
ni confundir los archivos del volumen Docker con los de la carpeta Windows.

Iniciar `SeatourApplication` desde esa configuración del IDE. Estos pasos son
instrucciones: no se ejecutó el arranque, Maven, compilaciones ni pruebas.
Para desactivar en el siguiente arranque, definir `SEATOUR_IA_HABILITADA=false`.
El outbox conserva trabajo pendiente aunque la IA esté apagada.

## Cómo comprobar las evaluaciones después de activar

La aplicación registra trabajo al crear/editar publicaciones, comentarios o
respuestas y al cambiar fotografías mediante sus flujos actuales. El contenido
histórico no se envía automáticamente por aplicar la migración. El worker se
dispara cada diez segundos y procesa como máximo diez preparaciones/evaluaciones
por pasada. No crear solicitudes directas a OpenAI para diagnosticar.

Consultar estas lecturas en `seatour_db` con un cliente PostgreSQL local o con
`docker exec seatour-postgres-1 psql -U seatour_user -d seatour_db`:

```sql
SELECT clave, revision, procesada, intentos, agotado, ultimo_error
FROM experiencias_ia_cola ORDER BY clave;

SELECT id, tipo, estado, decision, modelo_respuesta, intentos,
       reintentos_agotados, ultimo_error, reintentar_en, evaluada_en, aplicada_en
FROM experiencias_evaluaciones_ia ORDER BY id DESC LIMIT 20;

SELECT evaluacion_id, categoria, marcada, puntuacion, aplica_texto, aplica_imagen
FROM experiencias_evaluaciones_ia_categorias
ORDER BY evaluacion_id DESC, categoria LIMIT 100;

SELECT solicitudes_minuto, solicitudes_dia, bloqueada_hasta
FROM experiencias_ia_cuota WHERE id = 1;
```

- Cola vacía antes de nuevas escrituras es normal. Una fila procesada tiene
  `revision = procesada`.
- Sin calibración, los resultados válidos se registran COMPLETADA/REVISION y se
  agrupan en incidentes con origen IA, sin ocultar ni notificar persistentemente.
- `aplicada_en` debe seguir NULL con la ocultación automática desactivada.
- Si falla la API, la evaluación conserva PENDIENTE y decisión NULL; inspeccionar
  el código seguro y reintentos agotados. No imprimir cuerpos HTTP ni cabeceras.
- HTTP 429 respeta Retry-After y pausa la cuota global; errores de red/408/5xx
  tienen backoff y límite de intentos. 400/401/403 no se reintentan para esa
  evaluación. 401/403 también pausan la cuota global quince minutos.
- Imágenes ausentes pueden agotar la preparación del objetivo y dejar el outbox
  pendiente; corregir el almacenamiento antes de rearmar selectivamente.
- Resultados tardíos o de versiones modificadas no actúan; se descartan por token,
  vencimiento, versiones y huellas. Una evaluación obsoleta puede solicitar la
  versión actual si el contenido sigue visible.

La revisión fue estática, sin solicitudes externas ni comprobación funcional de
la API. No se detectaron incompatibilidades comprobadas que exigieran modificar
el código Java o los scripts SQL. El único archivo nuevo de esta intervención es
esta guía. La arquitectura y recuperación manual se detallan en
[la guía 3B](experiencias-moderacion-ia-3b.md).
