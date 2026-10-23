# Diagnóstico seguro del cliente contextual Groq

Actualización: el contrato externo de tres campos y la derivación en Spring se
describen en [groq-contrato-revision-derivada.md](groq-contrato-revision-derivada.md).
Esa actualización sustituye la sección final sobre la validación del boolean
recibido. `revision_humana.consistencia` y sus dos valores son diagnósticos del
contrato anterior; el cliente nuevo no solicita ese campo ni genera ese error.

Los fallos nuevos emiten `CONTEXTUAL_GROQ_FALLO` en WARN con:

- `contextual_id`: ID interno de la evaluación contextual, para relacionarlo
  con la evaluación OpenAI y el incidente en la consulta administrativa existente.
- `fase`: `evaluacion` (cliente/proveedor) o `finalizacion` (coordinación,
  persistencia y aplicación del resultado).
- `codigo`: código operativo existente que sigue controlando reintentos y estado.
- `diagnostico`, `campo`, `http_status` y `causa_tecnica`: detalle técnico seguro.
  El status solo se informa cuando está disponible; null no demuestra ausencia
  de una respuesta HTTP. La causa contiene exclusivamente las clases de la
  excepción inicial y de su causa más profunda, con recorrido limitado.
- `decision_sugerida` y `revision_humana`: en fallos de
  `revision_humana.consistencia`, enum y boolean ya validados, tal como llegaron.
  En los demás fallos son null. Nunca se imprime una cadena de decisión desconocida.

| diagnostico | Interpretación |
| --- | --- |
| HTTP | Respuesta 429, 401/403 u otro HTTP no exitoso. Consultar status y código operativo. |
| TRANSPORTE | Acceso a red o timeout; consultar tipos de excepción. |
| JSON_MALFORMADO | No se pudo decodificar el JSON exterior (`body`) o el JSON de `choices.message.content`. |
| ESQUEMA_INCOMPATIBLE | MIME, objeto raíz, choices, campo ausente/adicional, tipo, enum, longitud o consistencia inválidos. `campo` identifica la comprobación. |
| MODELO_INCOMPATIBLE | `model` no coincide con el solicitado; no se registra el valor recibido. |
| TERMINACION_INCOMPLETA | `choices.finish_reason` distinto de `stop`, incluido ausente. No se registra el valor recibido. |
| RESPUESTA_DEMASIADO_GRANDE | Se supera el límite existente de 65536 bytes. |
| EXCEPCION_INTERNA | Error inesperado del cliente o del procesamiento posterior; no atribuirlo automáticamente al proveedor. |
| OPERATIVO | Otros códigos existentes: desactivación, credencial ausente, configuración, entrada o presupuesto. |

Ejemplo ilustrativo, no resultado de una prueba:

```text
CONTEXTUAL_GROQ_FALLO contextual_id=4 fase=evaluacion codigo=RESPUESTA_INVALIDA diagnostico=ESQUEMA_INCOMPATIBLE campo=categoria.enum http_status=200 causa_tecnica=java.lang.IllegalArgumentException:java.lang.IllegalArgumentException
```

Para el siguiente fallo natural, buscar `CONTEXTUAL_GROQ_FALLO`, filtrar por
`contextual_id` y revisar primero fase/diagnóstico, después campo/status/causa.
Un fallo de cola o al guardar el fallo conserva el marcador
`CONTEXTUAL_GROQ_COLA_NO_DISPONIBLE`, ahora con tipos técnicos seguros. Las
esperas normales `CUOTA_LOCAL` se registran en DEBUG para no inundar WARN.

No se imprimen claves, cabeceras, URL, cuerpos, mensajes de excepción, stack
traces, prompts, texto del autor, explicaciones del modelo, valores desconocidos
ni nombres de campos adicionales devueltos por el proveedor. Los campos del log
son constantes locales o nombres de campos requeridos; no se guarda la respuesta
completa ni se añade persistencia de diagnóstico.

Los códigos de `FalloContextualGroq.Codigo`, su clasificación temporal, límites,
cuotas, retención y reglas no cambian. `RESPUESTA_INVALIDA` sigue siendo no temporal,
incluso cuando el nuevo diagnóstico indica una excepción interna. No se altera
el manejo de HTTP, ni se agregan reintentos. El parseo y la validación conservan
sus condiciones de aceptación. No cambian umbrales ni `local-contextual-v3-turismo`.

No se reprocesaron registros ni se hicieron llamadas IA, builds o pruebas.
Revisión estática únicamente. Los diagnósticos solo estarán disponibles cuando
se cargue el código actualizado y ocurra un nuevo fallo; no recuperan detalles
de respuestas históricas descartadas. No se reinició la JVM.

## Semántica de revision_humana

Se revisó el contrato v3 y sus consumidores. `revision_humana=true` solicita
revisión ADMIN posterior; no exige autorización previa para el bloqueo conjunto.
`PoliticaModeracionConjuntaIA` requiere ese valor, pero ejecuta la ocultación
automática cuando se cumplen las demás condiciones de evidencia y vigencia.

Se conserva la relación contractual: APROBADO/false, REVISION/true,
BLOQUEADO/true. No es una equivalencia universal entre moderación y revisión,
sino una invariante de este flujo: una decisión contextual APROBADO libera la
retención en `PublicacionCondicionadaService`; ese servicio no consulta el flag.
Aceptar APROBADO/true ignoraría una petición explícita de revisión al publicar.
Aceptar REVISION o BLOQUEADO con false contradiría la revisión posterior exigida
por el contrato y, para el bloqueo, por la regla conjunta. No se cambia ese flujo
ni se normaliza el boolean recibido para hacer pasar la respuesta.

No se encontró una confusión de autorización previa en el contrato o parser que
justifique cambiar esa relación. Se añade únicamente el diagnóstico de los dos
valores tipados para distinguir las tres combinaciones rechazadas. El evento
anterior, sin esos valores, sigue sin permitir determinar cuál ocurrió.
