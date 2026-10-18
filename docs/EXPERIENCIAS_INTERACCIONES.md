# Experiencias: interacciones, campanita y moderación

Actualización posterior: la campanita ya navega al detalle Angular `/experiencias/:id`.
La preparación de plantillas se documenta en [EXPERIENCIAS_ANGULAR.md](EXPERIENCIAS_ANGULAR.md).

## Alcance y permisos

Tercera etapa del backend: me gusta, comentarios y ocultación/restauración ADMIN.
No se añadieron pantallas de Experiencias, migraciones, dependencias ni datos demo.
Se reutilizan las cuatro tablas del SQL de etapa 1 y la tabla de notificaciones existente.
Ese esquema debe estar aplicado antes del arranque con ddl-auto=validate; no se ejecutó SQL.

Los JWT y el estado vigente de la cuenta se verifican mediante la seguridad existente.
CLIENTE, OPERADOR y ADMIN pueden interactuar autenticados. Crear publicaciones sigue
reservado a CLIENTE con reserva elegible. Solo el autor de un comentario puede editarlo
o eliminarlo. El autor de la publicación no puede editar comentarios ajenos; ADMIN puede
moderarlos, sin cambiar su texto ni hacerse pasar por su autor.

## Endpoints de interacción

Base: `/api/experiencias/{id}`. Todos los identificadores deben ser positivos.

| Método y ruta relativa | Permiso / entrada | Respuesta |
| --- | --- | --- |
| PUT `/me-gusta` | Autenticado, sin cuerpo | publicacionId, meGusta=true, total |
| DELETE `/me-gusta` | Autenticado, sin cuerpo | publicacionId, meGusta=false, total |
| GET `/comentarios?pagina=0&tamanio=20` | Público | comentarios, pagina, tamanio, haySiguiente |
| POST `/comentarios` | Autenticado; JSON texto | 201, comentario creado |
| PUT `/comentarios/{comentarioId}` | Autor; JSON texto y version | Comentario actualizado |
| DELETE `/comentarios/{comentarioId}` | Autor | 204; eliminación lógica idempotente |

Los comentarios requieren texto no vacío, recortado en los extremos, hasta 500 caracteres.
Los listados públicos excluyen comentarios ocultos/eliminados y se ordenan por creación e
ID ascendentes. Página no negativa, tamaño 1..50. El autor y los datos de sesión se obtienen
del principal autenticado, nunca del JSON. La versión desactualizada al editar devuelve 409;
un comentario ajeno o inexistente devuelve 404.

Me gusta usa la unicidad publicación-usuario ya presente en SQL. PUT repetido no añade
filas; DELETE repetido no falla. Se bloquea la reserva y luego la publicación, igual que en
creación/eliminación de publicaciones y fotos. Comentarios y moderación usan ese mismo
orden: no se intercalan con una ocultación o eliminación concurrente de la publicación.

No se permite dar ni quitar me gusta, crear, editar o eliminar comentarios en publicaciones
ocultas o eliminadas (404). Su listado público también devuelve 404. Un comentario oculto
no se puede editar para eludir moderación, pero su autor puede eliminarlo si la publicación
sigue visible. Los contadores de feed/detalle excluyen comentarios ocultos/eliminados.

## Notificaciones

Se genera un aviso al propietario de la publicación dentro de la misma transacción de la
interacción. No hay autoavisos, avisos al quitar me gusta, ni avisos por edición/eliminación
de comentarios. El mensaje no copia texto de comentarios, evitando que contenido moderado
quede reproducido en la campanita.

Se reutiliza NotificacionService.generar y su clave única por destinatario:

- `EXPERIENCIA_ME_GUSTA:{publicacionId}:{usuarioId}`: como máximo un aviso durante la vida
  de esa publicación para ese usuario, incluso si quita y vuelve a dar me gusta.
- `EXPERIENCIA_COMENTARIO:{publicacionId}:{comentarioId}`: como máximo un aviso por comentario.

Un rollback revierte tanto interacción como aviso. Cada POST de comentario crea un comentario
independiente: no existe todavía clave de idempotencia HTTP para reintentar POST tras una
respuesta perdida. La deduplicación es por evento persistido, no por igualdad del texto;
dos comentarios diferentes de una persona pueden producir dos avisos legítimos.

NotificacionRespuesta añade el campo opcional publicacionId, derivado de las claves sociales
internas. No se almacena una URL proporcionada por el navegador ni se modifica el esquema.
Los avisos anteriores mantienen sus campos y comportamiento, con publicacionId=null;
se conserva también el constructor Java anterior de siete argumentos.

La campanita CLIENTE existente muestra «Ver publicación», marca el aviso como leído al pulsar
y navega a `/experiencias/{id}` mediante RouterLink. El detalle Angular consume la API.
Si el contenido fue
ocultado/eliminado el detalle devuelve 404; no se borran los avisos históricos.
El contador consulta también cada 30 segundos mientras existe sesión CLIENTE y se desmonta
al cambiar de sesión o destruir la navegación. Abrir la campanita refresca el listado, como antes.
No se introdujeron WebSockets ni cambios en las campanitas de otros roles.

## Moderación ADMIN

Base: `/api/admin/experiencias`. Tanto SecurityConfig como el servicio exigen ADMIN.

| Método y ruta relativa | Entrada | Respuesta |
| --- | --- | --- |
| GET `?pagina=0&tamanio=20` | Paginación 1..50 | Lista de publicaciones no eliminadas, incluidas ocultas |
| GET `/{id}/comentarios?pagina=0&tamanio=20` | Paginación | Lista de comentarios no eliminados, incluidos ocultos |
| PATCH `/{id}/moderacion` | JSON oculto (boolean), version | publicacion y oculta |
| PATCH `/{id}/comentarios/{comentarioId}/moderacion` | JSON oculto, version | comentario y oculto |

Las listas ADMIN devuelven arrays de envoltorios con el DTO y su estado de ocultación;
las versiones están en los DTO anidados. Para pasar a la página siguiente incrementar
pagina; una página vacía indica final. No se admiten tamaños superiores a 50.

Ocultar no elimina, no libera la reserva y no altera el texto. Restaurar una publicación
mantiene ocultos los comentarios moderados individualmente. Restaurar un comentario no
hace visible su publicación si sigue oculta. No se restauran elementos eliminados por
su autor. La moderación usa control de versión (409 si cambió el contenido). Repetir el
mismo estado con la versión actual no cambia la fecha ni versión. No hay auditoría
persistente de decisiones ni reportes de usuarios en esta moderación básica.

## Archivos de esta etapa

Nuevos, bajo `src/main/java/com/seatour/seatour/`:

- `controller/experiencias/MeGustaExperienciaController.java`
- `controller/experiencias/ComentarioExperienciaController.java`
- `controller/experiencias/ModeracionExperienciaController.java`
- `service/experiencias/MeGustaExperienciaService.java`
- `service/experiencias/ComentarioExperienciaService.java`
- `service/experiencias/ModeracionExperienciaService.java`
- `service/experiencias/AvisoExperienciaService.java`
- `dto/experiencias/MeGustaRespuesta.java`
- `dto/experiencias/ComentariosPagina.java`
- `dto/experiencias/ModeracionSolicitud.java`
- `dto/experiencias/PublicacionModeracionRespuesta.java`
- `dto/experiencias/ComentarioModeracionRespuesta.java`

Modificados bajo esa misma raíz:

- `config/SecurityConfig.java`: permisos públicos, autenticados y ADMIN del módulo.
- `service/experiencias/PropiedadPublicacionService.java`: bloqueo compartido y visibilidad.
- `repository/experiencias/MeGustaExperienciaRepository.java`: consulta del me gusta propio.
- `repository/experiencias/ComentarioExperienciaRepository.java`: búsqueda propia y listado ADMIN.
- `repository/experiencias/PublicacionExperienciaRepository.java`: listado ADMIN.
- `dto/experiencias/ComentarioSolicitud.java` y `ComentarioEdicion.java`: mensajes de validación.
- `model/Notificacion.java` y `dto/NotificacionRespuesta.java`: referencia social derivada.
- `controller/experiencias/ExperienciasErrores.java`: mensaje de concurrencia común a contenido.

Integración de la campanita, conservando los demás módulos:

- `seatour-frontend-angular/src/app/services/notificaciones.service.ts`: campo opcional publicacionId.
- `seatour-frontend-angular/src/app/components/reservas/reservas-nav.ts`: enlace y refresco del contador.
- `docs/EXPERIENCIAS_PUBLICACIONES.md`: referencia a esta etapa.
- `docs/EXPERIENCIAS_INTERACCIONES.md`: este contrato.

Se conservaron cambios locales previos. Solo se realizó revisión estática; no se ejecutaron
SQL, pruebas, builds, commits ni pushes. Las peticiones y el arranque quedan sin verificar.
