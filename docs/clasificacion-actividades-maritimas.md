# Clasificación de actividades marítimas

La actividad es opcional e independiente de `categoriaId`. Se reutilizan el formulario,
los endpoints y las validaciones de tours. No se deduce del nombre ni de la descripción.

## Contrato

- `GET /api/admin/tours/actividades-maritimas`: catálogo administrativo, con código,
  nombre y estado activo. Utiliza los permisos ADMIN existentes de tours.
- Crear o actualizar un tour admite `actividadMaritimaCodigo`, con un código del catálogo
  o `null`. En una actualización, `null` (incluido el campo omitido) deja el tour sin clasificar,
  conforme al formulario completo enviado por el editor.
- Las respuestas existentes de tours añaden `actividadMaritima: { codigo, nombre, activo }`
  o `null`. Los demás campos y las categorías conservan su contrato.
- Una actividad inactiva puede conservarse en el tour que ya la tiene, pero no asignarse
  a otro. El código identifica la actividad; la etiqueta puede cambiar sin reclasificar tours.

## Esquema pendiente

`sql/20261116_actividades_maritimas_tours.sql` está preparado para revisión y ejecución
manual antes del despliegue. No se ha ejecutado ni se registra como inicializador.
Añade el catálogo, cuatro opciones iniciales, la relación opcional desde tours y su índice.
No actualiza ni clasifica los tours existentes; no modifica categorías, salidas o reservas.

El mapeo de esta versión requiere ese esquema. La configuración actual de Hibernate no
se modifica; su actualización de esquema no sustituye la carga de las cuatro opciones.

## Extensión y compatibilidad

Se pueden incorporar filas adicionales al catálogo con códigos únicos de hasta 64 caracteres
(`A-Z`, números y guiones bajos; comenzando por una letra). El selector las obtiene del servidor,
sin ampliar un enum ni modificar Angular. La gestión completa del catálogo queda fuera del alcance.

Los tours históricos permanecen con `actividadMaritima = null`, visibles y editables según las
reglas existentes. “Otra actividad” es una elección explícita distinta de “Sin clasificar”.
No se implementa evaluación meteorológica: el valor nulo permite que una evaluación futura
use criterios generales y comunique incertidumbre; nunca representa condiciones seguras.
