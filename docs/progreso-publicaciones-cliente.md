# Progreso único de publicaciones del CLIENTE

Creación y edición (texto, altas y bajas de fotos) usan exclusivamente
`ExperienciasEnviosService`. El editor recopila cambios, espera la primera recepción
real del servidor y cierra el diálogo. Las eliminaciones de fotos se preparan en el
formulario y se aplican al guardar; cancelar ya no envía esas eliminaciones. No se
vuelven a guardar textos sin cambios para disparar artificialmente una evaluación.

El coordinador pertenece a la sesión, no al componente del editor. Conserva los
archivos mientras completa las peticiones pendientes aunque el editor o el visor se
destruyan. Tras editar desde el visor, este se cierra y el seguimiento aparece en la
zona de publicaciones. Se usa un registro por publicación y una clave distinta por
envío: no se permite otro envío del mismo objetivo mientras esté en curso. Cambiar
de cuenta cancela las consultas y elimina el estado local de la cuenta anterior.

`ProgresoPublicacion` es la única presentación de seguimiento de publicaciones:

1. **Cargando tu publicación:** creación/edición y envío secuencial de cambios y
   archivos. No se consulta aprobación hasta terminar todas las escrituras.
2. **Revisando tu contenido:** consultas de solo lectura al endpoint existente,
   cada cuatro segundos y sin un éxito artificial por tiempo transcurrido.
3. **¡Publicación lista!:** únicamente tras PUBLICADO, visiblePublicamente=true,
   ausencia de ocultación/retenciones y lectura satisfactoria del detalle público
   de la misma publicación y versión. La confirmación permanece brevemente visible
   (1.2 s) antes de sustituirse automáticamente por la tarjeta normal.

Hay indicadores de etapas completadas, pulso continuo y barra indeterminada de
mayor altura y contraste. El ancho del segmento animado no expresa un porcentaje.
Se respeta reducción de movimiento y se anuncia el estado de forma accesible.

REVISION_ADMIN y ocultación efectiva muestran su resultado sin completar las etapas
de éxito. Un fallo o cambio de versión no se convierte en aprobación: permite una
consulta de solo lectura o recuperar la versión propia actual para editar. No se
reenvían automáticamente peticiones de escritura fallidas, cuyo resultado podría
ser incierto. Si falla una subida tras la recepción inicial, se conservan los
cambios ya aceptados y se pide revisar las fotos antes de guardar otra vez.

Los comprobantes antiguos de publicaciones se incorporan al mismo coordinador.
Se elimina su presentación «Analizando» de la tarjeta y del visor. El feed filtra
por ID las tarjetas sustituidas y muestra exclusivamente datos de su autor en los
recuadros; no carga fotos retenidas. Las tarjetas normales se recuperan del detalle
público, no a partir de una instantánea local de envío. La lista conserva una
confirmación reciente frente a una página solicitada antes de terminar el envío;
una recarga explícita vuelve a consultar el listado sin esa combinación local.

El seguimiento de comentarios/respuestas no cambia. No se modifican backend,
políticas, compuertas, umbrales ni datos históricos. No se ejecutaron builds,
pruebas o inferencias. La verificación fue por inspección de llamadas, contratos,
cancelación, plantillas y diff; no se comprobó el renderizado en navegador.

Limitación: el estado de envío vive en memoria. Recargar completamente el navegador
interrumpe las transferencias aún no recibidas; el contenido recibido permanece en
backend y se vuelve a consultar desde las publicaciones del autor. No se persisten
archivos en navegador ni se inventa una recuperación de cargas sin confirmación.
