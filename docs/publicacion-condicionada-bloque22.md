# BLOQUE 2.2: publicación condicionada

Implementado sin builds, pruebas, solicitudes externas ni ejecución de SQL.
No modifica políticas/umbrales, reservas, Angular ni interruptores de sanciones.
Este documento describe la extensión del bloque contextual anterior: sus
afirmaciones anteriores de ausencia de retención dejan de aplicar a contenido
nuevo moderado y nuevas versiones editadas con IA habilitada.

## Estado preventivo separado

`estadoPublicacionIA` en publicaciones y comentarios/respuestas:

| Estado | Efecto |
|---|---|
| PUBLICADO | Superó el control preventivo o no lo requería. No anula ocultación ni eliminación ADMIN. |
| PENDIENTE_OPENAI | Privado mientras falta una evaluación válida de la versión actual. |
| PENDIENTE_GROQ | Texto retenido mientras espera evaluación contextual, cuota o recuperación temporal. |
| REVISION_ADMIN | Retenido para revisión manual; incluye imagen no aprobada o fallo técnico agotado. |

La visibilidad pública exige PUBLICADO, no eliminado y no oculto, tanto en
contenido como en sus ancestros. No se usa oculta/oculto para simular retención.
REVISION/BLOQUEADO no generan una sanción automática. Para publicaciones con
fotografías se exige aprobación del texto y de todas las fotos actuales; no se
publica parcialmente una publicación con imágenes pendientes.

## Escritura y salida

- Nueva publicación/comentario/respuesta con SEATOUR_IA_HABILITADA=true: se
  guarda PENDIENTE_OPENAI y la outbox en la misma transacción, antes del commit.
- OpenAI APROBADO permite liberar la parte evaluada. En publicaciones se agrega
  texto + fotografías, con versiones, huellas y configuración actuales.
- OpenAI REVISION/BLOQUEADO para texto espera Groq; su respuesta válida APROBADO
  libera. REVISION/BLOQUEADO conserva retención administrativa. Las imágenes
  no se envían a Groq: cualquier resultado no aprobado requiere ADMIN.
- Cuota, ausencia de credencial, proveedor desactivado o error nunca aprueban.
  Las tareas/contexto y fechas de reintento durables continúan usando el bloque
  2. Los fallos agotados de OpenAI crean una revisión ADMIN para contenido retenido.
- Con IA desactivada, nuevas escrituras que no estaban retenidas mantienen el
  comportamiento previo. Apagar un proveedor no publica lo ya retenido.
- Los registros anteriores siguen PUBLICADO por defecto, sin revisión masiva.
  Editar realmente su texto o modificar fotos con IA habilitada crea una nueva
  versión retenida. Esto impide publicar contenido nuevo por medio de una edición.
  Una edición idéntica de contenido publicado no añade retención.
- Editar algo ya retenido con IA apagada conserva retención para ADMIN; no es
  un atajo de publicación. El autor puede eliminar contenido propio y se mantiene
  la unicidad de publicación por reserva no eliminada; retener no libera la reserva.

Salida independiente de proveedores, disponible ahora por API ADMIN existente:

```http
PATCH /api/admin/experiencias/{id}/moderacion
Content-Type: application/json

{"oculto":false,"version":<version actual>}
```

Para comentarios/respuestas:
`PATCH /api/admin/experiencias/{id}/comentarios/{comentarioId}/moderacion`, mismo
body con la versión del comentario. Puede liberar una retención aunque oculto
ya fuera false. Requiere ADMIN, lock raíz y versión vigente. No elimina ni cierra
automáticamente incidentes. Se audita específicamente como liberación preventiva
ADMIN reutilizando RESTAURADO, con detalle explícito y banderas de ocultación
reales sin falsificar una sanción previa. Esa auditoría preserva prioridad humana.

Resolver un incidente SIN_INFRACCION también libera la retención del objetivo.
Si continúa oculto, la ocultación independiente sigue impidiendo visibilidad.
Una liberación explícita de publicación aprueba el conjunto actual, incluidas
sus fotos; no libera automáticamente comentarios retenidos por separado.

ADMIN puede consultar todo lo retenido, aun sin incidente, con los GET existentes
`/api/admin/experiencias` y `/{id}/comentarios`. Sus DTO incluyen el nuevo estado
preventivo. Así existe salida manual aunque no se pueda preparar una evaluación
por falta de clave, imágenes inaccesibles o cola agotada. No hay publicación por
timeout ni plazo máximo de revisión humana: necesita actuación ADMIN en ese caso.

## Consultas, autor y notificaciones

- Feed general, detalle, fotos, comentarios/hilos, conteos de respuestas y
  comentarios, tours más compartidos y elegibilidad de avatar filtran en SQL.
- Responder, dar me gusta o denunciar exige contenido públicamente visible.
  Una respuesta retenida o cuyo padre/publicación están retenidos no es accesible
  a terceros; tampoco se expone el nombre de un destinatario retenido en la referencia.
- La vista autenticada soloMias conserva acceso del autor a sus publicaciones
  retenidas. El detalle público y las URLs públicas de fotos siguen dando 404;
  no se relajaron para previsualizar contenido privado. ADMIN usa sus fotos protegidas.
- POST/PUT y DTO de publicaciones/comentarios incorporan estadoPublicacionIA.
  Los contratos anteriores mantienen constructores compatibles en Java.
- GET autenticado `/api/experiencias/{id}/estado-publicacion` o
  `/api/experiencias/{id}/comentarios/{comentarioId}/estado-publicacion` permite
  consultar versión, estado, retención, ocultación y visibilidad efectiva sin
  devolver contenido ni datos de proveedores. Solo autor del objetivo o ADMIN;
  otro usuario recibe 404, anónimo no puede acceder. Cache-Control no-store.
- Las notificaciones de nuevos comentarios retenidos se difieren; aviso_pendiente
  funciona como marca transaccional. Al liberar contenido y ancestros se emiten
  los avisos existentes, sin duplicarlos. No se anuncian intervenciones privadas.
  Avisos históricos de actividad ya pública se conservan durante retenciones
  transitorias de edición; no incorporan texto/actividad nuevos retenidos.

## Vigencia y concurrencia

Se conservan locks reserva → publicación → evaluación y token/lease. Los cambios
de estado preventivo y marca de aviso están excluidos de incremento de @Version
con @OptimisticLock(excluded=true): no cambian contenido y no deben invalidar
evaluaciones hermanas o la respuesta Groq que acaba de aprobar. Todo escritor
de esos campos opera bajo lock raíz o antes del primer persist.
Ediciones, fotos, ocultación/eliminación mantienen sus versiones existentes.
La publicación agregada contrasta versión de publicación/contenido, configuración,
huella de contexto y entradas actuales (incluidos bytes de fotografías).
No se aplican respuestas tardías a contenido editado o resuelto por ADMIN.
Las comprobaciones de elegibilidad para evaluar permiten retención preventiva:
filtrar la cola como si fuera un endpoint público dejaría el contenido sin salida.

## Migraciones preparadas, no aplicadas

- `sql/20261022_experiencias_contextual_groq.sql` incorpora las columnas/índices
  preventivos para instalaciones nuevas, además de su tabla contextual.
- `sql/20261022_experiencias_publicacion_condicionada.sql` es el ajuste idempotente
  para bases con la migración contextual ya aplicada. Añade estado_publicacion_ia
  varchar(32) NOT NULL DEFAULT PUBLICADO a publicaciones y comentarios, y
  aviso_pendiente boolean NOT NULL DEFAULT false a comentarios; CHECK e índices.
- Mantener también el ajuste contextual anterior de decision_final/fallos.
  Si la base ya tiene el bloque 2, aplicar los ajustes que falten y esta incremental.
  Si es instalación nueva, base contextual + ajuste contextual + incremental
  preventiva es seguro por IF NOT EXISTS. No se verificó/aplicó nada en PostgreSQL.
- No cambia ddl-auto. Las columnas deben existir antes de arrancar estas entidades.
  Los defaults conservan datos y visibilidad histórica; no se encolan filas antiguas.

## Archivos de esta entrega

Todos los Java salvo SecurityConfig están bajo src/main/java/com/seatour/seatour:

- model/experiencias/EstadoPublicacionIA.java (nuevo)
- model/experiencias/PublicacionExperiencia.java
- model/experiencias/ComentarioExperiencia.java
- repository/experiencias/PublicacionExperienciaRepository.java
- repository/experiencias/ComentarioExperienciaRepository.java
- repository/experiencias/EvaluacionModeracionIARepository.java
- repository/experiencias/EvaluacionContextualGroqRepository.java
- service/experiencias/PublicacionCondicionadaService.java (nuevo)
- service/experiencias/AvisosPreventivosService.java (nuevo)
- service/experiencias/EstadoPreventivoConsultaService.java (nuevo)
- service/experiencias/EscrituraPublicacionService.java
- service/experiencias/ComentarioExperienciaService.java
- service/experiencias/FotografiaPublicacionService.java
- service/experiencias/PropiedadPublicacionService.java
- service/experiencias/PublicacionRespuestaService.java
- service/experiencias/EvaluacionModeracionIAService.java
- service/experiencias/ModeracionExperienciaService.java
- service/experiencias/AuditoriaModeracionExperienciaService.java
- service/experiencias/IncidenteExperienciaService.java
- service/experiencias/AgrupacionAvisoExperienciaService.java
- service/contextual/CoordinacionContextualGroq.java
- controller/experiencias/EstadoPreventivoController.java (nuevo)
- dto/experiencias/EstadoPreventivoRespuesta.java (nuevo)
- dto/experiencias/PublicacionRespuesta.java
- dto/experiencias/ComentarioRespuesta.java
- dto/experiencias/IncidentesDtos.java
- config/SecurityConfig.java (solo autenticación de las dos rutas de estado)
- sql/20261022_experiencias_contextual_groq.sql
- sql/20261022_experiencias_publicacion_condicionada.sql (nuevo)
- docs/publicacion-condicionada-bloque22.md (nuevo)

## Límites pendientes

Angular todavía no representa retención, espera o liberación ADMIN: usar contratos
y APIs descritos hasta ese bloque. No se añade vista privada de fotos para autor.
Las cuotas Groq siguen por JVM; no ejecutar varias instancias/consumidores sobre
la misma cuota sin coordinación adicional. Los estados históricos no se reevaluarán
automáticamente. La integración se revisó estáticamente, sin acreditar compilación,
ejecución del scheduler ni comportamiento en una base concreta.
