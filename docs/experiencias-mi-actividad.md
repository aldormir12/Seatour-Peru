# Mi actividad en Experiencias

Se añade una pestaña CLIENTE al lado de Feed y Mis publicaciones dentro del feed
existente. Conserva el encabezado, columnas laterales, editor y diseño actual.
El componente de contenido de la pestaña no tiene ruta, módulo o menú propios.
Los botones Ver publicación abren `ExperienciaDetalle`, el mismo visor del feed,
que vuelve a consultar el contenido y aplica sus permisos actuales.

## Lectura y filtros

`GET /api/experiencias/mi-actividad` reutiliza el controlador y servicio de consulta
de publicaciones. La regla CLIENTE se declara antes de `/{id}` público para evitar
que esa ruta se considere una consulta anónima. El servicio también comprueba el
rol y toma el usuario únicamente de la sesión autenticada; no acepta un ID de
cliente como filtro. Respuesta no-store, transacción de solo lectura.

La consulta del repositorio existente une registros de publicaciones, reservas,
likes y comentarios en una sola cronología. La paginación se aplica después de
unir y ordenar, mediante Slice, sin cargar todos los registros ni mezclar páginas
de orígenes separados. No calcula un total global. Usa la fecha de creación de
cada acción y desempata con tipo e ID.

Filtros: toda la actividad, publicaciones propias, likes dados, comentarios
realizados e interacciones recibidas. Orden: recientes o antiguas primero.
Cambiar filtro u orden vuelve a la primera página y cancela la petición anterior.
Hay actualización manual, errores, reintento, vacío y navegación anterior/siguiente.

Las interacciones recibidas incluyen likes de otras personas sobre publicaciones
propias, comentarios de otras personas sobre esas publicaciones y respuestas en
hilos propios o dirigidas a comentarios propios. Las condiciones se combinan con
OR para no duplicar una misma respuesta que coincida con varios destinos. Se
excluyen las interacciones recibidas del propio usuario.

## Moderación y privacidad

- Los likes y las interacciones recibidas solo se devuelven sobre contenido
  actualmente público. Se comprueban eliminación, ocultación y estado preventivo
  de la publicación, comentario, comentario principal y destinatario de respuesta.
- Las publicaciones y comentarios propios no eliminados pueden aparecer como
  actividad no disponible cuando están retenidos u ocultos. En ese caso no se
  devuelve extracto ni ID de publicación navegable; solo tipo, ID de la acción y
  fecha. No se habilita acceso público al contenido moderado.
- Los extractos visibles se limitan a 200 caracteres. No se devuelven datos de
  reserva, correos, IDs de otros usuarios, denunciantes, notas ADMIN ni análisis
  internos de moderación. Angular muestra texto interpolado, sin interpretar HTML.
- Al cambiar la identidad de sesión se cierra la pestaña y el visor. Al abandonar
  la pestaña se destruye su contenido y se cancela la consulta pendiente.

## Limitaciones y revisión

Es una vista de registros actuales, no un historial inmutable. Los likes retirados
y registros eliminados no aparecen. No reconstruye acciones borradas ni crea una
tabla de eventos. La fecha es la de creación, no la última edición o moderación.
Los filtros se mantienen mientras la pestaña está abierta; no se persisten entre
sesiones. La publicación se abre en su detalle completo, sin posicionar un
comentario histórico concreto.

La visibilidad puede cambiar después de consultar; el visor vuelve a comprobarla.
La paginación por desplazamiento puede moverse ante actividad concurrente;
Actualizar vuelve al comienzo. No se añade suscripción en tiempo real.

Consulta nativa dirigida a PostgreSQL y al esquema existente de Experiencias.
Sin nuevas tablas, migraciones, dependencias, notificaciones o modificaciones de
datos. Revisión estática de contratos, columnas, permisos, integración y diff.
No se ejecutaron builds, pruebas, consultas a la BD ni comprobaciones visuales
en ejecución; quedan pendientes la ejecución de la consulta y el renderizado.
