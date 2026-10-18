# Backend de publicaciones de Experiencias

La tercera etapa añade interacciones, notificaciones y moderación. Véase el contrato
vigente en [EXPERIENCIAS_INTERACCIONES.md](EXPERIENCIAS_INTERACCIONES.md).

## Revisión del esquema

El SQL `sql/20261017_experiencias_etapa1.sql` se conserva sin cambios. Sus tablas,
columnas, identidades bigint, booleanos, versiones y timestamps con zona horaria son
compatibles con las entidades JPA y la estrategia de nombres actual de Spring Boot.
Se consultó únicamente el catálogo de PostgreSQL: reservas.id y usuarios.id son bigint,
standard_conforming_strings está activado y todavía no existen tablas experiencias_*.
El índice parcial permite republicar tras eliminar lógicamente; ocultar no libera la reserva.
Las posiciones únicas 1..5 garantizan el máximo de fotografías incluso ante concurrencia.

No se aplicó el SQL ni se arrancó la aplicación. Aplicar el script una sola vez, tras
revisarlo, antes de iniciar con `SPRING_JPA_HIBERNATE_DDL_AUTO=validate`. Hibernate validate
no sustituye la comprobación del índice parcial ni de los CHECK del script. La configuración
base sigue siendo update: no usar ese valor para crear estas tablas, pues no genera las
garantías PostgreSQL descritas. No se cambiaron tablas existentes ni la configuración global.

## Contrato HTTP

Todas las rutas parten de `/api/experiencias`.

| Método y ruta | Entrada | Resultado |
| --- | --- | --- |
| GET `?pagina=0&tamanio=20` | Página no negativa, tamaño 1..50 | publicaciones, pagina, tamanio, haySiguiente |
| GET `/{id}` | ID positivo | Detalle público |
| POST | JSON: reservaId, descripcion | 201, Location y publicación |
| PUT `/{id}` | JSON: descripcion, version | Publicación actualizada |
| DELETE `/{id}` | Sin cuerpo | 204; eliminación lógica propia idempotente |
| POST `/{id}/fotos` | Multipart: un único campo archivo | 201 y publicación con lista de fotos/version actualizadas |
| GET `/{id}/fotos/{fotoId}` | IDs positivos | Imagen pública si la publicación es visible |
| DELETE `/{id}/fotos/{fotoId}` | IDs positivos | Publicación con lista de fotos/version actualizadas |

GET y HEAD son públicos. Las escrituras requieren JWT de CLIENTE activo; el servidor
comprueba propiedad. Se responde 404 para contenido ajeno en operaciones de escritura.
Crear reutiliza ElegibilidadExperienciaService: reserva propia CONFIRMADA, salida COMPLETADA
y ninguna publicación no eliminada para esa reserva. Editar no cambia reserva ni autor.
La descripción recortada es obligatoria, de hasta 1000 caracteres. Una edición con versión
anterior produce 409. Una publicación oculta puede ser editada/eliminada por su autor,
pero editarla no la vuelve visible. Las publicaciones eliminadas no pueden editarse ni recibir fotos.

El feed se ordena por creada_en DESC, id DESC, sin cambiar de posición al editar. Usa Slice
sin contar todas las publicaciones. La paginación por número puede desplazar resultados si
hay publicaciones nuevas entre peticiones; el cliente debe reiniciar desde la página cero
para refrescar. Fotos y contadores se cargan por lotes para evitar una consulta por tarjeta.
Las respuestas públicas no contienen reserva, correo, pagos ni rutas del disco.

## Fotografías y transacciones

Primero crear la publicación con JSON; después subir de cero a cinco fotografías, una por
petición. Esto conserva los límites globales existentes (5 MB por archivo, 6 MB por petición)
sin modificar las cargas de otros módulos. Crear texto y añadir fotos son operaciones
independientes: un fallo de fotografía no elimina la publicación creada.

Experiencias acepta JPG/JPEG y PNG. Reutiliza el validador existente mediante un adaptador
con directorio exclusivo; valida extensión, cabecera, decodificación y máximo de 40 megapíxeles.
No admite WebP en esta etapa porque el validador existente solo inspecciona su cabecera.
Los archivos usan nombres UUID; no se aceptan URLs ni nombres elegidos por el cliente.
Directorio predeterminado: `./uploads/experiencias`, relativo al arranque del backend.
Se puede configurar `seatour.experiencias.imagenes.directorio` con una ruta absoluta estable.

Las mutaciones bloquean reserva y publicación en ese orden. Crear, eliminar y añadir fotos
quedan serializados; el índice parcial y las posiciones únicas refuerzan la integridad.
Al subir una foto se usa la primera posición libre; quitarla conserva las demás posiciones.
La respuesta de cada cambio de fotos incluye la nueva versión para la edición posterior.

Si la transacción de alta de foto revierte, se limpia el archivo nuevo. Al quitar una foto,
el archivo se elimina solo después del commit. Los errores de limpieza se registran para
reconciliación. Un cierre abrupto del proceso puede dejar archivos huérfanos; no existe aún
un trabajo de reconciliación. La eliminación lógica de la publicación conserva archivos y
metadatos, pero bloquea su lectura pública. Las imágenes, el feed y el detalle se sirven
sin caché para evitar continuar sirviendo contenido retirado. Las imágenes públicas de
Experiencias se leen por publicación y foto, nunca por nombre de archivo directo.

## Alcance y verificación

Servicios separados para elegibilidad, propiedad/bloqueos, escritura, consultas, montaje de
DTO, almacenamiento y gestión de fotos. Dos controladores pequeños y errores específicos
del módulo. Se añadieron únicamente reglas de seguridad para Experiencias.

En esta segunda etapa no se implementaron comentarios, me gusta, moderación ni notificaciones;
la implementación posterior se documenta en EXPERIENCIAS_INTERACCIONES.md. No hay frontend
de Experiencias ni datos demo nuevos.
Se revisaron estáticamente código, esquema y diferencias. No se ejecutaron migración,
pruebas, compilación, builds, commits ni pushes; el arranque y las peticiones no se han validado.
