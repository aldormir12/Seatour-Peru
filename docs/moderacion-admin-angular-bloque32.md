# Bloque 3.2: lectura de moderación IA en ADMIN

## Contratos verificados antes de editar

- `src/main/java/com/seatour/seatour/dto/experiencias/IncidentesDtos.java`:
  `EvaluacionIaDetalle`, `CategoriaIaDetalle`, `IncidenteDetalle`,
  `IncidenteResumen` y `ReferenciaContenido`.
- `controller/experiencias/ConsultaModeracionAdminController.java` y
  `service/experiencias/ConsultaModeracionIaService.java` bajo el mismo paquete Java.
- `service/experiencias/IncidenteExperienciaService.java`: las referencias del
  objetivo, publicación asociada y comentario raíz incluyen estadoPublicacionIA.
- `model/experiencias/EvaluacionContextualGroq.java`: existe persistencia contextual,
  pero no hay un controlador de lectura ADMIN que la exponga.

GET `/api/admin/experiencias/incidentes/{id}/evaluaciones` devuelve una página
de EvaluacionIaDetalle. GET `/api/admin/experiencias/{id}/evaluaciones` ofrece
el mismo DTO y admite comentarioId. La consulta mapea explícitamente
EvaluacionModeracionIA.getDecision(): es la decisión inicial OpenAI, no
EvaluacionContextualGroq.decisionFinal. El historial se ordena por solicitadaEn
descendente e id descendente, e incluye versiones anteriores. En publicaciones
puede mezclar texto e imágenes; el primer registro no representa una decisión
agregada de toda la publicación.

El detalle existente del incidente informa visibilidad efectiva, ocultación,
eliminación y estadoPublicacionIA en sus referencias. PUBLICADO no acredita que
Groq haya aprobado: también puede proceder de ADMIN o del flujo sin IA.

## Presentación implementada

- Decisión inicial OpenAI identificada por proveedor y modalidad. Pendiente,
  analizando, error con reintentos, error agotado y obsoleto se distinguen de una
  evaluación completada. No se colorea como aprobación un resultado no completado.
- BLOQUEADO se presenta como «Infracción señalada», con aclaración de que no
  acredita una sanción ni ocultación ADMIN. Se conserva el código real en diagnóstico.
- Categorías marcadas traducidas al español en resumen y pestaña IA; códigos
  desconocidos se conservan sin inventar traducciones. No se muestran puntuaciones
  fuera de Detalles técnicos, plegado por defecto. El valor original se conserva.
- Retención preventiva separada de visibilidad efectiva, ocultación y eliminación.
  Se muestra el estado de los ancestros disponibles para comentarios y respuestas.
- Groq, su explicación y la decisión final se indican como no disponibles por
  contrato. No se deducen de OpenAI, auditoría, retención ni ausencia de resultados.
- Permanecen pestañas, carga bajo demanda, caché por incidente/versiones,
  paginación, cancelación de consultas obsoletas y acciones ADMIN existentes.
  No se añaden solicitudes ni servicios nuevos.

## Contrato que falta (no implementado en este bloque)

Hace falta una lectura protegida ADMIN que asocie explícitamente cada evaluación
OpenAI con sus evaluaciones contextuales Groq y su resultado coordinado. Puede
extender la lectura existente o ser independiente; actualmente ninguna está
disponible. Debe exponer, como mínimo, datos reales equivalentes a:

- Identificador de evaluación inicial y contextual, modelo y política contextual.
- Estado contextual real: PENDIENTE, EN_PROCESO, COMPLETADA, OBSOLETA,
  ADMIN_PRIORITARIO o SUSPENDIDA; distinguir ausencia de tarea de consulta fallida.
- decisionContextual, categoria, explicacion y revisionHumana, con nulabilidad
  para tareas sin respuesta; decisionFinal y motivo que expliquen su aplicación
  o conservación, sin presentar una decisión conservada como respuesta de Groq.
- Fechas y próximo intento, códigos de error seguros, intentos/fallos y vigencia
  respecto de versión, huella y prioridad ADMIN. Un resultado histórico no debe
  mostrarse como decisión vigente del contenido.

Estos nombres describen la persistencia observada, no son nuevos campos consumidos
por Angular ni un contrato añadido. La forma final necesita implementarse en backend.

La lectura actual tampoco expone hashes de evaluación ni latencia registrada de
proveedor. No se inventan ni se calcula latencia restando fechas de cola (incluyen
otros tiempos). La huella actual del contenido permanece en los datos del detalle;
versiones, intentos, fechas y puntuaciones ya disponibles siguen en diagnóstico.

## Archivos modificados

Bajo `seatour-frontend-angular/src/app/`:

- `services/experiencias/experiencias-incidentes.models.ts`: incorpora únicamente
  estadoPublicacionIA que ya existe en ReferenciaContenido del backend.
- `components/admin-moderacion/admin-moderacion-detalle.ts` y `.html`.
- `components/admin-moderacion/admin-moderacion-inspeccion.ts` y `.html`.

Además, este documento. Sin cambios backend, políticas, permisos, fotografías,
acciones, otros módulos o datos. Revisión estática de contratos y cambios; no se
ejecutaron builds, pruebas ni solicitudes a proveedores. Validación visual y de
compilación pendiente por instrucción expresa.
