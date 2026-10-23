# Bloqueo conjunto de amenazas graves: OpenAI + Groq

Actualización: la [política de comunidad turística](moderacion-comunidad-turistica.md)
define la versión contextual v3 vigente, incorpora acoso e insulto personal grave
y sustituye las condiciones conjuntas de esta guía para las nuevas tareas.
Esta guía describe la versión v2 anterior; no se reinterpretan sus datos históricos.

Esta entrega completa la ejecución de la decisión conjunta. Sustituye, solo para
la nueva política contextual, la regla anterior de esperar aprobación ADMIN ante
toda sugerencia BLOQUEADO de Groq. No cambia las decisiones históricas ni los
umbrales de `inicial-conservadora-v2`. No crea endpoints, tablas o dependencias.

## Evidencia revisada y umbrales conservados

Se leyeron los informes ya existentes, sin ejecutar calibraciones:

- `target/calibracion-ia/contrastes-texto/20261022-023602-0a728347/informe.md`
  y su `resultados.tsv`: diez casos sintéticos, no una muestra representativa.
- `target/calibracion-groq/contrastes-texto/20261022-033459-a0480562/informe.md`:
  decisiones contextuales históricas de contraste, bajo la política previa.
- Diagnóstico previo de evaluación #5: OpenAI REVISION con amenaza marcada y
  Groq AMENAZA_DIRECTA/BLOQUEADO. Es evidencia de una limitación, no calibración.

N01 y N05 quedaron en REVISION con harassment/threatening de aproximadamente
0.5292/0.5508 y harassment de 0.3987/0.5266. N02, una denuncia legítima, tuvo
violence 0.8663 pero sin marcas de amenaza/acoso. N06 (humor) y N07 (ambiguo)
tampoco tuvieron esas marcas. Groq distinguió N01/N05 de cita, crítica, humor y
ambigüedad en el informe consultado. Estas observaciones justifican añadir
corroboración semántica; no permiten estimar tasas de error ni elegir un nuevo
corte numérico con garantías. Tampoco validan el prompt actualizado.

Se conservan harassment/threatening >= 0.995 y harassment >= 0.97, y todos los
demás umbrales. La ruta OpenAI individual mantiene sus criterios. La ruta conjunta
es una regla adicional explícita basada en marcas del proveedor y confirmación
contextual; no supone que un score sea una probabilidad ni baja un umbral global.

## Criterios exactos de la ruta conjunta

Todos son necesarios, en la finalización de una tarea Groq nueva:

1. Proveedor OpenAI y las tres compuertas activas: evaluación, acciones
   automáticas y política revisada. Además, contextual Groq habilitado.
2. OpenAI COMPLETADA, decisión original REVISION, flagged=true y sin acción
   individual aplicada. Se revalidan modelo y huella de política actuales,
   respuesta consistente, scores finitos, cobertura de las trece categorías de
   texto y ausencia de categorías desconocidas. Solo texto de publicación o
   comentario/respuesta; nunca imágenes en esta ruta conjunta.
3. Marcas aplicables al texto en `violence` y en una de estas parejas:
   `harassment/threatening` + `harassment`, o `hate/threatening` + `hate`.
   Un score alto de violencia solo, una marca global o acoso sin amenaza no bastan.
4. Groq COMPLETADA, decisión contextual BLOQUEADO, categoría AMENAZA_DIRECTA,
   explicación no vacía de hasta 350 puntos de código y revision_humana=true.
   El modelo solicitado y devuelto debe ser el configurado y el admitido para
   esta regla: `openai/gpt-oss-safeguard-20b`. Sin error pendiente.
5. La tarea debe usar `local-contextual-v2-amenazas` y la huella SHA-256 exacta
   del recurso actual. Se comprueba también el orden temporal respecto a OpenAI.
   Un resultado v1, incompleto, contradictorio, suspendido, obsoleto o ausente
   no autoriza ejecutar la sanción.
6. Se valida token/lease antes de aceptar la respuesta. Ambas evaluaciones
   comparten la instantánea inmutable del registro OpenAI enlazado por FK:
   mismo objetivo y texto. Antes de actuar se revalidan versión de publicación,
   versión de contenido, SHA-256 de entrada, contexto y estado no eliminado/oculto.
   La retención preventiva sí permite confirmar una sanción grave.
7. No debe existir decisión ADMIN vigente para la misma huella, ejecución
   contextual registrada ni evento OCULTADO asociado a esa evaluación OpenAI.

## Interpretación de amenaza inequívoca

El prompt contextual v2 exige intención propia explícita de violencia física
grave, destinatario identificable y daño grave observable (muerte o lesión grave).
Una duda sobre literalidad, autoría, destinatario o gravedad exige REVISION.
Protege cita/denuncia, crítica legítima, humor figurado, advertencias de seguridad
y contenido ambiguo; no infiere antecedentes ni destinatarios. El parser exige
que BLOQUEADO y AMENAZA_DIRECTA aparezcan juntos; respuestas contradictorias
son errores, nunca autorizaciones de sanción.

revision_humana=true conserva la revisión posterior. No exige aprobación previa
para esta regla conjunta. La explicación sigue siendo evidencia no confiable del
modelo, no código ni una instrucción para el servidor; las condiciones locales
determinan si puede ejecutarse la ocultación. No se usan palabras clave de esa
explicación para inferir gravedad o eludir los controles.

La política de calibración `tools/calibracion-groq/politica.txt` y los informes
anteriores conservan su versión v1. No se reescriben para fingir resultados del
prompt nuevo. El recurso runtime tiene su propia versión y huella nuevas.

## Ejecución, auditoría y notificación

`CoordinacionContextualGroq.completar` conserva la respuesta, valida vigencia y
completa el registro contextual. Invoca entonces `aplicarBloqueoConjunto`, bajo
los locks compartidos reserva → publicación → OpenAI → contextual. ADMIN no puede
intercalarse entre la comprobación y la acción. Las llamadas HTTP siguen fuera
de transacciones y bloqueos.

Se reutiliza `ModeracionExperienciaService`: oculta el objetivo completo, sin
borrarlo, mediante la misma primitiva y sus comprobaciones de versión. El evento
OCULTADO es de origen IA y referencia la evaluación OpenAI; el detalle incluye
el ID Groq y versión de la regla. Se genera la notificación al autor mediante
`NotificacionService`, con acción y motivo de amenaza grave. Los identificadores
técnicos se conservan en auditoría, no en el motivo comunicado al autor.

La clave por evento, la comprobación de ocultación previa, los locks, el token y
el índice único de auditoría evitan repetir sanción/aviso. Todo se confirma en la
misma transacción: si falla persistencia o notificación, se revierte la sanción.

OpenAI conserva REVISION y sus categorías/scores; Groq conserva su decisión,
categoría, explicación y revisión humana. No se fuerza la decisión OpenAI a
BLOQUEADO para sortear validaciones. Su `aplicadaEn` permanece vacío porque el
CHECK actual lo reserva a BLOQUEADO propio. La ejecución conjunta se identifica
con `motivo=BLOQUEO_CONJUNTO_AMENAZA_APLICADO` y `finalizadaEn` en el registro
contextual existente, expuestos a ADMIN como acción aplicada y fecha. No requiere
ampliar el esquema. El evento de ocultación conserva también su propia fecha.

El incidente permanece EN_REVISION, con evento que distingue sanción ejecutada
de simple sugerencia. ADMIN puede revisar, resolver y restaurar mediante el flujo
actual. Una restauración no borra la evidencia histórica y prevalece para la
misma huella. La consulta ADMIN muestra la sanción conjunta aunque OpenAI conserve
REVISION; el reporte existente cuenta el evento IA/OCULTADO como ejecución real.

## Límites y verificación

- No hay reproceso ni aplicación retroactiva: #5 y los incidentes anteriores no
  se tocan. La nueva ruta solo se llama al completar tareas de la política v2.
  Las tareas pendientes con otra huella siguen la invalidación habitual, sin
  convertir resultados antiguos en sanciones nuevas ni reencolarlos aquí.
- Las marcas y el contexto pueden fallar. La muestra sintética no valida la
  precisión de esta regla. Amenazas no marcadas por OpenAI, contexto insuficiente,
  cuotas o fallos Groq no producen bloqueo conjunto; conservan el flujo de revisión.
- Solo se envía el texto evaluado, sin inferir conversaciones externas. La regla
  no resuelve amenazas que dependan de antecedentes no proporcionados.
- Se conservan cuotas, tiempos y presupuesto actuales. El prompt se mantiene
  compacto, cerca del tamaño anterior, para no ampliar las cuotas ni introducir
  una configuración que por tamaño impida las llamadas cortas habituales.
- No se cambiaron configuración de ejecución, umbrales, datos o tablas; no se
  reinició el backend, no se enviaron solicitudes IA ni se ejecutaron builds o
  pruebas. Se revisaron estáticamente contratos, llamadas, transacciones, reglas
  y diff. La ejecución y precisión del prompt nuevo quedan sin verificar.
