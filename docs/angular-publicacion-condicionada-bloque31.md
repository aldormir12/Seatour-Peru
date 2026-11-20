# Angular: publicación condicionada, bloque 3.1

Implementación limitada a Experiencias. Sin cambios de backend, contratos, ADMIN,
base de datos ni configuración. Sin builds ni pruebas; revisión estática únicamente.
Referencia: `docs/publicacion-condicionada-bloque22.md`.

## Contrato y presentación

Se incorpora `estadoPublicacionIA` a los modelos existentes de publicación y
comentario/respuesta. Se representa como:

| Valor real | Texto mostrado |
| --- | --- |
| PENDIENTE_OPENAI | Analizando |
| PENDIENTE_GROQ | Comprobación adicional |
| REVISION_ADMIN | Pendiente de revisión |
| PUBLICADO | Publicado, sujeto a visibilidad efectiva |

POST/PUT confirma recepción, sin prometer publicación. El comprobante privado
conserva el texto devuelto, con edición y eliminación existentes. No se incorpora
la respuesta de escritura al hilo público ni se incrementan contadores por ella.
La incorporación se realiza mediante GET público; los contadores se refrescan
desde el detalle público. Una respuesta PUBLICADO no anula ocultación ni retención
del contexto. Los errores conservan los campos del formulario y usan los avisos
actuales, incluido el filtro ofensivo.

Se reutilizan exactamente:

- GET `/api/experiencias/{id}/estado-publicacion`.
- GET `/api/experiencias/{id}/comentarios/{comentarioId}/estado-publicacion`.
- GET de feed con `soloMias=true`, detalle público y comentarios paginados.
- POST/PUT/DELETE de publicaciones, fotografías y comentarios ya existentes.

El DTO de estado contiene publicacionId, comentarioId nullable, version, estado,
retenido, oculto, visiblePublicamente y contextoRetenido. No se deduce aprobación
de un fallo, un timeout, un 404 o la ausencia de evaluación.

## Consultas locales

Solo se consulta estado dentro de comprobantes montados del autor. Intervalo de
30 segundos, hasta diez oportunidades por ciclo; sin solicitudes solapadas,
timeout de diez segundos y omisión de consultas con la pestaña del navegador
oculta. Solo los tres primeros comprobantes de cada lista consultan automáticamente;
los demás permiten consulta manual. REVISION_ADMIN se consulta manualmente.
El botón manual permite iniciar otro ciclo acotado. Se pausa durante edición/envío
local y al abrir el detalle sobre la bandeja. No existe un trabajador global.

Salir del componente, cambiar de contenido, versión o usuario cancela sus consultas.
Los resultados comprueban identificadores y versión. La recuperación pública tiene
timeout de quince segundos y comprueba la sesión y versión antes de incorporar
contenido; nunca sustituye un fallo por la instantánea privada.

La memoria de comprobantes no realiza HTTP ni temporizadores, no usa almacenamiento
persistente y se vacía al cambiar de usuario. Las publicaciones retenidas también
pueden recuperarse mediante Mis publicaciones, con paginación existente.

## Archivos

Bajo `seatour-frontend-angular/src/app/`:

- `services/experiencias/experiencias.models.ts`.
- `services/experiencias/experiencias.service.ts`.
- `services/experiencias/experiencias-interacciones.service.ts`.
- `services/experiencias/experiencias-privadas.service.ts` (nuevo).
- `components/experiencias/estado-publicacion-experiencia.ts` (nuevo).
- `components/experiencias/editor-experiencia.ts` y `.html`.
- `components/experiencias/experiencias-feed.ts` y `.html`.
- `components/experiencias/publicacion-experiencia.ts` y `.html`.
- `components/experiencias/comentarios-experiencia.ts` y `.html`.
- `components/experiencias/experiencia-detalle.ts` y `.html`.

Además, este documento.

## Límites del backend existente

- No existe listado privado de comentarios/respuestas retenidos con su texto.
  Sus comprobantes sobreviven a navegación durante la sesión de Angular, pero no
  a una recarga completa del navegador. No se inventa un endpoint ni se persiste
  texto privado en el navegador.
- No hay vista privada de fotografías retenidas para el autor. Se muestra un
  marcador; no se solicitan sus URLs públicas. Las previsualizaciones locales del
  editor siguen disponibles mientras se adjuntan archivos.
- Crear texto y subir cada fotografía son operaciones separadas. El servidor
  podría aprobar texto antes de recibir la siguiente fotografía. Angular no puede
  hacer atómica esa secuencia: confirma la versión final y no simula una garantía
  transaccional inexistente. Tras un fallo parcial conserva ID, versión y archivos
  pendientes para no volver a crear la publicación.
- Sin claves de idempotencia del backend, un error de transporte tras un POST
  confirmado en servidor no permite garantizar entrega exactamente una vez.
  Se previenen dobles clics y no se reintentan escrituras automáticamente.
- Cambios de terceros sobre contenido público ya abierto siguen requiriendo su
  consulta habitual; no se incorpora polling público ni sincronización global.
- La validación visual y de ejecución queda pendiente por la instrucción de no
  ejecutar builds ni pruebas.
