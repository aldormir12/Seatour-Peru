# Diagnóstico del 409 y retirada de la cuenta oficial

El backend Docker registró dos inserciones fallidas el 24/10/2026 a las
18:56:08 y 18:58:21 UTC. Ambas intentaban insertar una publicación con
`autor_oficial_id = 12` y `reserva_id = NULL`.

PostgreSQL devolvió SQLState `23502`: `null value in column "reserva_id" of
relation "experiencias_publicaciones" violates not-null constraint`.
La consulta de `information_schema.columns` confirmó `reserva_id: is_nullable=NO`.
Hibernate había añadido `autor_oficial_id` y su FK al arrancar, pero no había
eliminado el NOT NULL de reserva_id. La migración manual preparada no se había
aplicado completamente al esquema actual.

`ApiErrores.conflictoDatos` convierte DataIntegrityViolationException en HTTP 409
con el mensaje «La operación no pudo completarse por un conflicto con los datos
existentes». Nginx registró los dos POST /api/experiencias con estado 409.
No se reprodujo el POST para evitar escrituras. No había publicaciones con
autor_oficial_id no nulo en la consulta realizada.

La solución para mantener la excepción requería migrar el esquema. Conforme a la
instrucción del usuario, se retiró exclusivamente la funcionalidad oficial del
código. No se modificó PostgreSQL, incluidos la columna y la FK añadidas por el
arranque anterior. No se borraron datos ni se cambió la cuenta 12 o su rol.

## Archivos modificados para la retirada

En `src/main/java/com/seatour/seatour/`:

- `dto/experiencias/ComentarioRespuesta.java`
- `dto/experiencias/PublicacionCreacion.java`
- `dto/experiencias/PublicacionRespuesta.java`
- `model/experiencias/PublicacionExperiencia.java`
- `repository/experiencias/PublicacionExperienciaRepository.java`
- `service/experiencias/AgrupacionAvisoExperienciaService.java`
- `service/experiencias/AuditoriaModeracionExperienciaService.java`
- `service/experiencias/AvisoExperienciaService.java`
- `service/experiencias/AvisosPreventivosService.java`
- `service/experiencias/ComentarioExperienciaService.java`
- `service/experiencias/EscrituraPublicacionService.java`
- `service/experiencias/EstadoPreventivoConsultaService.java`
- `service/experiencias/IncidenteExperienciaService.java`
- `service/experiencias/ModeracionExperienciaService.java`
- `service/experiencias/PropiedadPublicacionService.java`
- `service/experiencias/PublicacionRespuestaService.java`
- `service/experiencias/TextoNotificacionModeracion.java`

En `seatour-frontend-angular/src/app/`:

- `components/experiencias/comentarios-experiencia.html`
- `components/experiencias/comentarios-experiencia.ts`
- `components/experiencias/editor-experiencia.html`
- `components/experiencias/editor-experiencia.ts`
- `components/experiencias/experiencia-detalle.html`
- `components/experiencias/publicacion-experiencia.html`
- `components/experiencias/publicacion-experiencia.ts`
- `services/experiencias/experiencias-envios.service.ts`
- `services/experiencias/experiencias.models.ts`
- `services/experiencias/experiencias.service.ts`

Eliminados, creados exclusivamente para la funcionalidad oficial:

- `src/main/java/com/seatour/seatour/dto/experiencias/AutorOficialExperiencias.java`
- `seatour-frontend-angular/src/app/components/experiencias/insignia-autor-verificado.ts`
- `sql/20261024_experiencias_publicaciones_oficiales.sql`

Se conservaron los cambios de notificaciones de denuncias, moderación IA,
reservas, el diseño compacto de Mi actividad y Ver más/Ver menos del feed.
Se revisaron diferencias y referencias estáticamente. No se ejecutaron builds
ni pruebas, no se utilizó git reset y no se recrearon contenedores. La retirada
está en el código local; Docker sigue ejecutando su imagen anterior.
