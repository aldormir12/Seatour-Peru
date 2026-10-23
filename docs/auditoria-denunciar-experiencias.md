# Auditoría por inspección de Denunciar en Experiencias

## Flujo y controles verificados

| Área | Comportamiento del código |
| --- | --- |
| Permisos | Los POST de denuncia exigen autenticación. El servicio rechaza denunciar contenido propio; ADMIN/OPERADOR no se excluyen si están autenticados. ADMIN es obligatorio para consultar y gestionar expedientes. No se amplían roles. |
| Motivo | El formulario exige seleccionar uno de los siete motivos existentes; backend valida enum y @NotNull. Detalle opcional de hasta 1000 caracteres. OTRO sigue siendo válido para denunciar; no autoriza por sí solo un retiro definitivo ADMIN. |
| Publicación/comentario/respuesta | La publicación se bloquea desde su reserva. El comentario se busca por su ID y publicación, evitando mezclar objetivos. Las respuestas usan el mismo endpoint y componente recursivo de comentarios, con validación del hilo principal. |
| Visibilidad | Nuevas denuncias requieren publicación, objetivo y principal visibles, no eliminados ni retenidos. Confirmaciones idempotentes existentes no devuelven texto ni expediente al denunciante. |
| Duplicados | Un registro por denunciante, incidente y ciclo, respaldado por restricción única. Un incidente por publicación o comentario, con índices parciales. Los escritores comparten bloqueo reserva -> publicación. Distintos usuarios se agrupan sin multiplicar incidentes. |
| Cierre y ciclos | Un cierre sobre la misma huella responde YA_REVISADO sin crear denuncias o reabrir. Contenido modificado y visible puede reabrir un nuevo ciclo; una denuncia previa no se duplica dentro de su ciclo. |
| Bandeja ADMIN | Listado, detalle y denuncias paginadas conservan tipos publicación/comentario/respuesta, conteos del ciclo e históricos. El filtro por origen usa EXISTS en eventos del ciclo, evitando duplicación de filas y admitiendo origen mixto. |
| Auditoría | Se guardan denunciante, motivo, detalle, evidencia, huella, versión, fecha y ciclo; los eventos ABIERTO/REABIERTO/DENUNCIA_REGISTRADA comparten transacción con el registro. |
| Notificaciones | Denunciar no oculta contenido ni genera aviso de sanción al autor. La confirmación al denunciante es la respuesta HTTP y el toast. No existe push/notificación nueva a ADMIN por cada denuncia: se consulta la bandeja. Ocultación temporal y retiro efectivo utilizan los avisos transaccionales existentes al autor, con deduplicación por evento. |
| Resolución | Confirmar exige motivo de catálogo, retira lógicamente, cierra, audita y notifica una vez por retiro nuevo; las publicaciones liberan reserva. Descartar cierra sin sanción, respetando contexto y eliminaciones. Corrección excepcional conserva auditoría y evita restaurar duplicados de reserva. |
| Ocultación temporal | Solo incidente abierto/en revisión, denuncia del ciclo actual y visibilidad pública real. Se excluyen IA exclusivamente, retenidos, ocultos y eliminados. Angular y backend validan; el backend repite bajo bloqueo y verifica versiones. Solo oculta y pasa a EN_REVISION: no elimina, no cierra, no confirma infracción ni libera reserva. Se conserva prioridad ADMIN ante la IA. |
| Actualización ADMIN | El contenedor se suscribe a actualizado del offcanvas y recarga bandeja e indicadores. Abrir estadísticas consulta nuevamente. Denuncias hechas desde otra sesión no se reciben por push. |

## Defectos comprobados y correcciones

1. **Reintento después de ocultación temporal:** se comprobaba visibilidad antes
   de reconocer al denunciante ya registrado. Un primer envío aceptado, seguido de
   ocultación ADMIN y un reintento, devolvía 404 en vez de YA_DENUNCIADO. Ahora se
   reconoce la denuncia existente del mismo usuario y ciclo antes de exigir visibilidad.
   No crea filas/eventos, no permite nuevas denuncias sobre contenido no público y
   no afecta la reapertura de cierres sobre contenido modificado.
2. **Cambio de cuenta con formulario abierto:** la cancelación observaba el objetivo,
   pero no la identidad de sesión. Un cambio entre usuarios distintos del autor
   podía dejar visible el detalle escrito por la cuenta anterior. Ahora cancela y
   limpia motivo/detalle al cambiar de cuenta, y no muestra errores de solicitudes
   de otra sesión. Se conserva la comprobación de identidad antes de enviar y al
   recibir respuestas exitosas.
3. **Atribución incorrecta en el reporte:** el encabezado «Resoluciones administrativas»
   presentaba todos los incidentes cerrados, incluidos los cerrados por IA. Ahora se
   denomina «Resoluciones de incidentes» y aclara el alcance. Se hace visible el
   conteo de denuncias ya disponible en auditoría y se aclara que OCULTADO ADMIN
   incluye medidas temporales y CERRADO incluye confirmaciones/descartes y retiros.

## Estadísticas y límites de la verificación

Abiertos, en revisión y cerrados son estados actuales de incidentes. Evaluaciones
y eventos son históricos globales: una persona o contenido puede aportar varios.
Los ciclos anteriores permanecen en eventos, no se suman como resoluciones actuales.
Una ocultación temporal aporta OCULTADO ADMIN y EN_REVISION, pero no CERRADO ni una
resolución confirmada. El retiro definitivo aporta CERRADO con motivo y medidas;
no se inventa una nueva ocultación si el contenido ya estaba oculto. Restauraciones
incluyen liberación preventiva. Las cifras de denuncias del resumen se sustentan en
eventos; no reconstruyen hipotéticos históricos sin auditoría. Los totales no son
una instantánea contable entre consultas concurrentes ni siguen filtros de bandeja.

Inspección de Angular, controladores, validaciones, servicios, repositorios,
transacciones, índices y migraciones existentes. No se ejecutaron builds, pruebas,
inferencias ni operaciones sobre datos. No se certifica por esta revisión que una
JVM/navegador activo haya cargado los cambios o que el esquema desplegado coincida
con los índices del repositorio.
