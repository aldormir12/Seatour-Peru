# Bloqueo automático de infracciones graves

Actualización: [bloqueo conjunto de amenazas](moderacion-amenazas-conjunta.md)
añade una ruta OpenAI + Groq versionada, con revisión ADMIN posterior. Esa guía
sustituye las restricciones de Groq descritas aquí para las nuevas tareas de esa
política, sin reinterpretar los resultados históricos.

Revisión del código: 22 de octubre de 2026. No se inspeccionó ni modificó el
estado de PostgreSQL ni se ejecutaron builds, pruebas o solicitudes de IA.

OpenAI conserva la política `inicial-conservadora-v2`, sus umbrales por modalidad,
corroboraciones, cobertura y modelos admitidos. Solo una evaluación COMPLETADA,
vigente y clasificada BLOQUEADO por esa política permite ocultar automáticamente.
Se revalida la evidencia justo antes de actuar. No se bloquean cuentas ni se borra
contenido: se reutiliza la ocultación de publicación/comentario existente; una
imagen grave oculta su publicación.

Se completa esa ruta para textos y contenido bajo retención preventiva. Los textos
clasificados REVISION siguen pasando a Groq. Los nuevos textos graves BLOQUEADO
usan directamente la ruta OpenAI; dejan de encolarse para una segunda decisión
contextual que pudiera aprobarlos después de la ocultación. Esto sustituye esa
parte del flujo descrito en `groq-contextual-bloque2.md`. Las tareas y resultados
históricos no se modifican ni se reaplican.

Groq conserva su política contextual y su exigencia de revisión humana antes de
una medida real. Un BLOQUEADO sugerido por Groq sobre una señal REVISION de
OpenAI sigue pendiente de ADMIN; no equivale a cumplir los umbrales graves de la
política OpenAI. Ambigüedad, cobertura insuficiente, respuestas inválidas, cuotas,
timeouts y fallos no autorizan ocultaciones. Se mantiene la retención preventiva
existente y su salida administrativa; no se convierte en sanción automática.

Siguen siendo necesarias evaluación habilitada, acciones automáticas habilitadas
y política revisada (`SEATOUR_IA_HABILITADA`, `SEATOUR_IA_ACCIONES_AUTOMATICAS`,
`SEATOUR_IA_POLITICA_REVISADA`). No se cambió su configuración ni sus valores por
defecto. Con las compuertas apagadas se conserva la clasificación y la revisión
administrativa, sin ocultación automática.

El incidente, la evidencia, el evento de ocultación de origen IA y `aplicadaEn`
se conservan mediante los mecanismos actuales y dentro de la misma transacción.
Versiones, huellas, token/lease y prevalencia ADMIN siguen protegiendo de acciones
obsoletas o repetidas. ADMIN puede revisar y restaurar con el flujo existente.

Archivos de implementación modificados:

- `EvaluacionModeracionIAService.java`: deriva REVISION a Groq y permite aplicar
  el bloqueo grave también a textos y objetivos retenidos.
- `ModeracionExperienciaService.java`: permite la ocultación interna IA de una
  publicación retenida, manteniendo las validaciones de actividad y versión.

Verificación limitada a lectura del flujo y revisión del diff, sin ejecución.
