# Identificación de incidentes mediante contexto real (bloque 6)

## Contratos y consultas

El DTO ADMIN `IncidenteResumen` tenía únicamente IDs para identificar el contenido. `IncidenteDetalle` ya incluía texto actual y nombre del autor, pero no contexto de la publicación ni del hilo.

Los endpoints ADMIN existentes de listado, detalle y respuesta administrativa incorporan ahora, dentro del resumen, `contenido`, `publicacionAsociada` y `comentarioPadre` (nullable). Cada referencia contiene `id`, `autorNombre`, `extracto`, `eliminado` y `oculto`. No se añaden endpoints públicos, datos de contacto, entidades serializadas ni permisos nuevos.

Los extractos proceden del texto actual almacenado, con espacios normalizados y un máximo de 180 puntos de código Unicode, más elipsis si corresponde. No son títulos generados ni reconstrucciones de la versión denunciada. Los nombres proceden del autor del comentario o del cliente de la reserva de la publicación.

El EntityGraph del listado y la lectura por ID incluye publicación → reserva → cliente, comentario → autor y comentario → principal → autor. Todas son relaciones a uno: no se incluyen colecciones que alteren la paginación. Se conserva el conteo agrupado de denuncias, evitando consultas adicionales por cada fila para obtener contexto.

## Presentación y limitaciones

La bandeja y el encabezado del detalle identifican por tipo, autor y extracto. Los comentarios y respuestas muestran su publicación asociada; las respuestas incorporan el comentario raíz padre. Los IDs siguen en rutas y operaciones y se consultan en un desplegable técnico secundario del detalle.

`comentarioPadre` representa la relación `principal` (raíz del hilo de dos niveles), no necesariamente la intervención concreta `enRespuestaA`. No se descarga el hilo completo ni se infiere un destinatario para respuestas antiguas. Las referencias ausentes no se inventan. Un texto ausente se indica explícitamente.

El contexto puede incluir contenido oculto o conservado tras eliminación lógica, exclusivamente para ADMIN, indicando sus estados. Los endpoints públicos no cambian. El contexto corresponde al contenido actual: no sustituye la evidencia histórica de denuncias y auditoría ni altera las versiones usadas al resolver.

No requiere migración. Se deben actualizar backend y Angular conjuntamente. Revisión estática únicamente: no se ejecutaron builds ni pruebas; queda pendiente verificar visualmente longitud de extractos, tarjetas responsive y navegación en el off-canvas.
