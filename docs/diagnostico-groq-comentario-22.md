# Diagnóstico contextual del comentario #22

Consulta de solo lectura realizada el 22/10/2026. No se enviaron solicitudes
de inferencia, ni se ejecutaron builds o pruebas, ni se cambiaron datos.

## Evidencia del incidente

- Incidente #5, comentario #22: `EN_REVISION`.
- OpenAI #6: `COMPLETADA`, `REVISION`, modelo de respuesta
  `omni-moderation-latest`, evaluada a las 15:11:56.744515 de Lima
  (20:11:56.744515 UTC).
- Contextual #4, asociada a OpenAI #6: modelo
  `openai/gpt-oss-safeguard-20b`, política `local-contextual-v3-turismo`.
- Un intento y un fallo: inicio 15:12:03.300152, fallo
  15:12:04.572081, estado `SUSPENDIDA`, error `RESPUESTA_INVALIDA`, motivo
  `CONSERVADA_DECISION_INICIAL`. Sin decisión, categoría ni uso de tokens guardados.
- Los logs PostgreSQL del intervalo 20:11–20:14 UTC no muestran errores de
  persistencia; solo un checkpoint. Las restricciones de la tabla contextual
  no limitan la categoría a las categorías anteriores a v3.

## Por qué se suspendió al primer intento

`CoordinacionContextualGroq.fallar` no clasifica `RESPUESTA_INVALIDA` como
temporal. `EvaluacionContextualGroq.fallar` suspende inmediatamente cuando
`temporal=false`; no espera tres fallos. No es una decisión contextual de Groq
que apruebe o bloquee el comentario. No se debe levantar la retención por ello.

## Comprobación del contrato

El servicio envía Bearer auth desde `GROQ_API_KEY`, JSON, el modelo indicado,
`response_format.type=json_schema` con `strict=false`, cuatro campos requeridos
y los enums Java vigentes. Esquema, prompt y parser incluyen `ACOSO_GRAVE` e
`INSULTO_PERSONAL_GRAVE`, además de `AMENAZA_DIRECTA`. El recurso copiado en
`target/classes` también identifica la política v3 y esas categorías.

Groq documenta que el modelo admite JSON Schema en modalidad best-effort
(`strict=false`), sin garantía de cumplimiento en todas las respuestas:
https://console.groq.com/docs/structured-outputs
https://console.groq.com/docs/model/openai/gpt-oss-safeguard-20b

No se encontró una incompatibilidad demostrada entre ese contrato y v3.
El servicio distingue 401/403 como `AUTENTICACION_O_PERMISO`, ausencia de clave
como `SIN_CREDENCIAL`, HTTP no exitoso como `HTTP_PROVEEDOR` y timeout como
`RED_O_TIMEOUT`. Ninguno es el error guardado. Esto no equivale a una
comprobación independiente de la credencial de la JVM o del status recibido.

## Límite del diagnóstico y corrección

No existe en los registros consultados una copia recuperable de la respuesta
del intento. El cliente descarta cuerpos HTTP de error y no conserva el cuerpo
de éxito. El error guardado no identifica el status, request ID, finish_reason,
la fase de parsing ni el campo que falló. Los logs locales y Java consultados
no aportaron ese detalle.

`RESPUESTA_INVALIDA` puede proceder de MIME, tamaño, JSON exterior/interior,
modelo devuelto, choices, terminación distinta de stop, campos, tipos, enums o
consistencia semántica. Además, el trabajador transforma cualquier
RuntimeException de evaluación o finalización en el mismo código. Por ello,
los tokens nulos tampoco demuestran que Groq no respondiera: no se persisten
cuando falla la finalización.

La causa inmediata de la suspensión está demostrada; la condición original que
produjo el error y su atribución al proveedor o a la implementación no se pueden
determinar con esta evidencia. No se aplica un parche especulativo al parser,
modelo, presupuesto, reintentos o política. No hay corrección funcional comprobada
que aplicar en esta revisión; únicamente se añade este informe.

Para aislar la causa haría falta la respuesta original del proveedor, si estuviera
disponible, o diagnóstico por fase y metadatos seguros en un futuro fallo natural,
sin guardar credenciales, contenido ni razonamiento interno. No se implementa
instrumentación adicional ni se reproduce el comentario histórico en esta entrega.

Se conservan las reglas de bloqueo, auditoría, notificaciones, prioridad ADMIN,
restauración y retención. El registro histórico permanece intacto.
