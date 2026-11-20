# Bloque 6.3: acciones en el pie del off-canvas

`AdminModeracionDetalle` expone una plantilla de acciones que el contenedor inserta como footer hermano del cuerpo desplazable. Los campos y operaciones siguen perteneciendo al mismo detalle: no hay otro componente de confirmación, nuevas suscripciones HTTP ni copias del estado del incidente.

Disponibilidad de acciones:

- ABIERTO: pasar a revisión y resolver; ocultar o restaurar según ocultación propia, salvo contenido eliminado.
- EN_REVISION: resolver; ocultar o restaurar según ocultación propia, salvo contenido eliminado.
- CERRADO: mensaje de cierre, sin acciones.
- Contenido eliminado: puede pasar a revisión si está abierto y resolverse con CONTENIDO_ELIMINADO; sin controles de ocultación/restauración.

Elegir una acción abre el formulario en el pie. La nota conserva su carácter opcional para revisión/visibilidad y obligatorio al cerrar. Resolución y ocultación al cerrar solo aparecen al elegir Resolver. Se conservan las mismas opciones, restricciones, DTO y validaciones. Continuar llama al envío existente, que primero usa el único modal global de ConfirmacionService.

Se mantienen version/versionContenido, bloqueo durante confirmación/envío y manejo del 409: advertencia, recarga, limpieza del formulario y una nueva decisión explícita sobre los datos actualizados. No se reenvía automáticamente. También se conserva el tratamiento de respuestas de red/servidor de resultado incierto. La bandeja y los indicadores se actualizan mediante el evento existente y las pestañas invalidan sus datos para consultar auditoría actualizada bajo demanda.

El pie usa flex dentro del panel, no una posición fija respecto a la ventana: reserva su propio espacio y no tapa el cuerpo. Tiene un máximo de 65dvh/32rem; los campos se desplazan internamente y Cancelar/Continuar permanecen fuera de ese scroll. Incluye safe-area inferior, controles de al menos 44 px, ajuste de línea y scroll del grupo de acciones para alturas muy reducidas.

El foco va a la nota al elegir, vuelve al botón correspondiente al cancelar y al área de acciones al completar. Escape cancela primero el formulario abierto; cuando no hay formulario, conserva el cierre del panel. Mientras esté abierto el modal global, el panel no intercepta Escape ni Tab.

Sin cambios backend, rutas, permisos, reglas, políticas IA o fotografías. No se ejecutaron builds ni pruebas. Pendiente validación visual y de foco en navegador, especialmente con teclado virtual y ventanas de poca altura. Los campos opcionales de nota se conservan para no perder esa capacidad administrativa.
