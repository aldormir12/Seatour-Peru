# Contrato Groq: revisión derivada en Spring

Groq devuelve exactamente tres campos: `decision_sugerida`, `categoria` y
`explicacion_breve`. Spring valida la respuesta y deriva `revisionHumana`:
APROBADO=false, REVISION=true y BLOQUEADO=true. No se normaliza ni se sustituye
la decisión del modelo. La revisión es ADMIN posterior; no autorización previa
para ejecutar un bloqueo conjunto que cumpla todas las condiciones.

La causa estructural del fallo anterior era pedir dos valores dependientes y
rechazar su contradicción. Se elimina el campo redundante del esquema, del prompt
y del parser externo. No se desactiva la validación de seguridad: siguen siendo
obligatorios los tres campos, tipos, enums, explicación no vacía de hasta 350
caracteres y equivalencia entre BLOQUEADO y categoría grave. No se permiten campos
adicionales, incluido el antiguo `revision_humana` en una respuesta nueva.
Una respuesta incompleta o inválida nunca se convierte en APROBADO.

El DTO interno y la columna existente mantienen `revisionHumana`. Los consumidores
ADMIN y la auditoría no cambian. Los registros históricos se leen con sus valores
originales; no se modifica ni recalcula ninguno. Solo los resultados nuevos
validados reciben el indicador derivado antes de persistirse.

Se conserva `local-contextual-v3-turismo`, el modelo y los criterios de sanción.
El cambio del texto del prompt cambia automáticamente su huella SHA-256: las
comprobaciones existentes de versión/huella impiden mezclar evidencia de contratos
distintos. No se reprocesan ni reencolan históricos desde esta implementación.
Una tarea anterior incompatible puede quedar OBSOLETA por el mecanismo vigente;
no se aplica su resultado con el nuevo contrato.

Retención, revisión ADMIN ante errores, evidencia OpenAI/Groq, categorías graves,
vigencia, compuertas, prevención de duplicados, prioridad ADMIN, notificación y
restauración permanecen intactos. La derivación ocurre después de validar, por lo
que no rellena información esencial ausente ni autoriza por sí sola una sanción.

Los logs técnicos existentes siguen distinguiendo HTTP, JSON, esquema, modelo y
errores internos. El cliente nuevo deja de generar `revision_humana.consistencia`;
se conservan los campos opcionales de diagnóstico anteriores para compatibilidad
de logs, sin inventar valores recibidos del proveedor.

Otras diferencias observadas: `tools/calibracion-groq` es un ejecutor aislado con
categorías/prompt anteriores y no representa v3; no se modifica ni ejecuta su
lógica en esta entrega. `decision_categoria.consistencia` y los demás errores
independientes siguen pudiendo rechazar una respuesta: eliminar la redundancia
del boolean no los resuelve ni justifica ignorarlos. Los fallos históricos sin
respuesta completa no pueden atribuirse retrospectivamente a una combinación.

Revisión estática únicamente, sin builds, pruebas, llamadas IA, reinicio, cambios
de configuración o datos. Los cambios requieren que el proceso cargue las clases
y el recurso actualizados; no se afirma aquí que la JVM activa los haya cargado.
