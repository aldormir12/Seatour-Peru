# Bloque 3.3: lectura ADMIN de OpenAI y Groq

## Endpoint añadido, compatible con los contratos anteriores

`GET /api/admin/experiencias/incidentes/{id}/evaluaciones-coordinadas?pagina=0&tamanio=20`

Solo ADMIN: protegido por SecurityConfig para `/api/admin/experiencias/**` y
por la validación ADMIN del servicio de consulta inicial antes de leer resultados
contextuales. Reutiliza validación de IDs/paginación, 404 y Cache-Control: no-store.
Los endpoints de evaluaciones previos y todos sus DTO permanecen sin cambios.

Respuesta `LecturaCoordinada`:

- `visibilidad`: EstadoPreventivoRespuesta existente: publicacionId, comentarioId,
  version, estado preventivo, retenido, oculto, visiblePublicamente y contextoRetenido.
  Se consulta incluso cuando la página de evaluaciones está vacía.
- `administracion`: estado del incidente, resolucion, versionRevisada y medidasTomadas
  actuales, leídos del registro existente; no se infieren de resultados IA.
- `evaluaciones`: Pagina existente (`elementos`, `pagina`, `tamanio`, `haySiguiente`,
  `total`). Cada elemento contiene `inicial` (EvaluacionIaDetalle sin modificaciones)
  y `contextuales` (historial contextual de esa evaluación).

La paginación y el total cuentan evaluaciones iniciales, como en la consulta
anterior. Orden inicial: solicitadaEn DESC, id DESC. Las evaluaciones contextuales
de cada elemento se ordenan por creadaEn DESC, id DESC. Se conservan modelos,
políticas, versiones y resultados anteriores, sin escoger silenciosamente uno
como decisión global vigente. Contextuales se obtiene por lote de IDs de la página,
sin una consulta adicional por fila. No se descargan categorías ni contenido de
otras páginas por este nuevo enriquecimiento.

## ContextualDetalle

- id, evaluacionInicialId, modelo, modeloRespuesta, politica.
- estado: PENDIENTE, EN_PROCESO, COMPLETADA, OBSOLETA, ADMIN_PRIORITARIO o SUSPENDIDA,
  exactamente como está persistido.
- decisionContextual, categoria, explicacion, revisionHumana: nullable cuando no
  existe respuesta registrada. Se conserva evidencia incluso si quedó obsoleta.
- decisionFinalRegistrada y motivo: resultado coordinado almacenado por SeaTour,
  sin recalcularlo. No es una sanción ni una garantía de vigencia actual.
- pendientePorCuota: true únicamente si estado=PENDIENTE y ultimoError es
  CUOTA_LOCAL o LIMITE_PROVEEDOR. No se atribuyen a cuota otros motivos de espera.
- ultimoError: código seguro de una lista cerrada; códigos desconocidos se
  sustituyen por ERROR_NO_CLASIFICADO. El motivo también usa lista cerrada.
- creadaEn, evaluadaEn, reintentarEn, ultimaFallaEn, intentos y fallos, para
  diagnóstico/reintento. No se serializan entidades, tokens de trabajo, leases,
  credenciales, texto de entrada, rutas de archivos ni cuerpos HTTP.

Una lista contextual vacía significa que no existe una tarea registrada para esa
evaluación; no significa APROBADO ni un fallo de consulta. En imágenes no se espera
derivación a Groq. No se inventa una decisión final contextual cuando no hay tarea:
la decisión inicial sigue disponible en `inicial.decision`.

## Interpretación y prioridad ADMIN

decisionFinalRegistrada se inicializa en persistencia con la decisión OpenAI.
Mientras Groq está pendiente o falla, puede conservar ese valor sin haber emitido
ninguna respuesta. La interfaz debe mostrar estado, motivo y decisionContextual
separadamente; no presentar el valor conservado como aprobación de Groq.

COMPLETADA conserva el resultado coordinado de esa evaluación; OBSOLETA y
ADMIN_PRIORITARIO conservan evidencia histórica que no debe aplicarse. Una resolución
ADMIN o una edición posteriores pueden invalidar un resultado sin que su estado
histórico haya sido actualizado todavía por el trabajador. La lectura no ejecuta
ese trabajador ni modifica registros para marcarlos obsoletos.

`inicial.coincideVersionActual` solo compara versiones, como ya documenta el DTO;
no certifica huellas/configuración/política vigentes. La lectura no vuelve a evaluar
huellas ni ejecuta los validadores operativos que toman locks o escriben estados.
La visibilidad y situación administrativa actuales se devuelven por separado para
conservar prioridad humana; nunca se calcula visibilidad a partir de decisionFinal.
PUBLICADO no demuestra intervención de Groq. BLOQUEADO no demuestra ocultación o
sanción ADMIN. No se deriva latencia de fechas de cola ni se inventan métricas.

## Archivos

Bajo `src/main/java/com/seatour/seatour/`:

- `dto/experiencias/ModeracionCoordinadaDtos.java` (nuevo).
- `service/experiencias/ConsultaModeracionCoordinadaService.java` (nuevo).
- `controller/experiencias/ConsultaModeracionAdminController.java`.
- `repository/experiencias/EvaluacionContextualGroqRepository.java`.
- `model/experiencias/EvaluacionContextualGroq.java` (solo getters de campos existentes).

Además, este documento. No requiere SQL: no cambia el mapeo ni la persistencia.
No se aplicaron migraciones ni se modificaron políticas, colas, acciones, Angular
o datos. No se ejecutaron builds, pruebas ni llamadas a proveedores. La integración
Angular sigue pendiente: el bloque 3.2 aún usa el endpoint anterior.
