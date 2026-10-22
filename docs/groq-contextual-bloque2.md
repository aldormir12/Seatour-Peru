# BLOQUE 2: coordinación OpenAI → Groq

Implementado sin ejecutar builds, pruebas, SQL ni solicitudes a proveedores.
No cambia política v2, política contextual, umbrales, Angular ni configuración
de ocultación automática. No añade endpoints públicos o ADMIN.

## Flujo y decisiones

1. OpenAI completa normalmente. Se conservan decisión inicial y categorías
   originales en experiencias_evaluaciones_ia y su colección de categorías.
2. Solo TEXTO_PUBLICACION/TEXTO_COMENTARIO (incluye respuestas) COMPLETADA con
   REVISION/BLOQUEADO genera un registro hijo durable. IMAGEN y APROBADO no
   generan tareas Groq. No se envían imágenes ni etiquetas/decisiones OpenAI.
3. Se conserva inmediatamente la clasificación inicial y la gestión existente
   de incidentes/auditoría, sin esperar Groq. El nuevo camino de texto no ejecuta
   ocultación automática después de encolar. No altera visibilidad ni cierre.
4. Un trabajador dedicado comprueba pendientes cada 15 segundos. El scheduler
   y el hilo OpenAI no realizan llamadas Groq. Cada claim tiene token, lease de
   300 segundos y máximo tres fallos técnicos; la llamada HTTP queda fuera de la
   transacción. El límite de lote del trabajador es tres candidatos.
5. Groq usa texto de la instantánea inicial, contexto externo null. No consulta
   información personal ni inventa antecedentes del hilo. No se añadió contexto
   textual del padre: es una limitación deliberada de este bloque.
6. Se valida otra vez al recibir: token/lease, configuración/modelo/política,
   versión de publicación y contenido, huella de entrada/contexto, visibilidad,
   eliminación y decisiones ADMIN. Solo entonces se registra combinación vigente.

Regla de coordinación **DECISION_CONTEXTUAL_V2**, sin cambiar las políticas
individuales:

| Inicial OpenAI | Groq válido | Final registrada |
|---|---|---|
| REVISION/BLOQUEADO | APROBADO | APROBADO |
| REVISION/BLOQUEADO | REVISION | REVISION |
| REVISION/BLOQUEADO | BLOQUEADO | BLOQUEADO, infracción señalada pendiente de acción ADMIN |
| REVISION/BLOQUEADO | ausente, deshabilitado, cuota o error | decisión inicial |

La aprobación exige respuesta completa y vigente, nunca ausencia de respuesta.
La decisión final sigue a Groq sin sancionar ni eliminar contenido. No cierra
automáticamente incidentes preexistentes o denuncias: se conservan para ADMIN.
La decisión inicial OpenAI nunca se sobrescribe y sus umbrales no cambian.

## Persistencia y auditoría

Migración idempotente nueva, **NO APLICADA**:
`sql/20261022_experiencias_contextual_groq.sql`. Aplicarla antes de desplegar
estas entidades, después de IA 3A/3B, en la BD/esquema reales de Spring. No
cambiar ddl-auto para compensar una migración ausente. No backfill automático:
solo completaciones OpenAI posteriores generan tareas.

La restricción original ck_contextual_final no admitía APROBADO. Se actualizó
la migración base para instalaciones nuevas y se preparó el ajuste idempotente
`sql/20261022_experiencias_contextual_groq_ajuste.sql` para una tabla ya existente.
Aplicar base y después ajuste, o solo ajuste si la base ya fue aplicada. Ambos
siguen SIN APLICAR en esta entrega. El ajuste añade fallos (contador separado)
y amplía el CHECK, sin reescribir decisiones históricas. Las filas históricas
COMPLETADA de COMBINACION_CONSERVADORA_V1 no se reinterpretan; las SUSPENDIDA
anteriores requieren revisión explícita para reintentar, no reseteo masivo.

Una tabla hija basta: FK a la evaluación inicial, modelo/política/huella Groq,
estado durable, decisión contextual y final, categoría, explicación, revisión
humana, modelo devuelto, uso de tokens, fechas, token/lease, intentos, error y
motivo seguros, @Version. Versiones y huellas del contenido se reutilizan de la
evaluación padre inmutable en lugar de duplicarlas o guardar otros textos.
Unique por evaluación/modelo/huella evita tareas duplicadas. No hay cascadas de
borrado del historial. Mientras Groq está desactivado se conserva PENDIENTE y
la decisión final provisional es la inicial, nunca APROBADO.

REVISION/BLOQUEADO vigentes añaden un evento EN_REVISION de origen IA
reutilizando incidentes/auditoría existentes. Enlaza la evaluación OpenAI y
referencia el ID contextual en la nota, sin razonamiento interno ni secretos.
APROBADO queda registrado con ambas evidencias en la tabla hija sin generar
otra derivación EN_REVISION; tampoco altera el incidente previo.
No se oculta, restaura, elimina ni resuelve contenido por esta etapa.
Resultados obsoletos o prevalencia ADMIN quedan identificados en el registro
hijo y no producen acciones/eventos sobre un incidente ya resuelto.

Las decisiones finales son históricas a la fecha de comprobación: no usarlas
como decisión vigente sin volver a comprobar contenido y ADMIN. Estado
OBSOLETA/ADMIN_PRIORITARIO no autoriza aplicar decision_final; es solo fallback
histórico. La UI ADMIN existente sigue mostrando sus contratos anteriores;
la auditoría muestra el evento y la consulta contextual estructurada queda para
otro bloque. No se han inventado campos frontend.

## Configuración, cuotas y fallos

Se mantienen las variables del bloque anterior:
GROQ_API_KEY solo desde entorno, SEATOUR_GROQ_CONTEXTUAL_HABILITADO=false por
defecto y SEATOUR_GROQ_CONTEXTUAL_MODELO=openai/gpt-oss-safeguard-20b. Los timeouts
siguen configurados en ServicioContextualGroq. No habilitar acciones automáticas.
Solo activar el servicio cuando estén aplicadas las migraciones y configurada
la credencial; el trabajador entonces recoge pendientes vigentes.

Cuotas configurables por entorno: SEATOUR_GROQ_RPM=3 y SEATOUR_GROQ_TPM=2000
por defecto; aumentarlas solo cuando el plan de la cuenta lo permita. La
reserva y el presupuesto de salida usan el TPM configurado. Los límites se
validan al arrancar. No se cambió el modelo ni la política contextual.

Sin cuota no duerme el trabajador: persiste reintentar_en, conserva decisión
inicial y libera el hilo. CUOTA_LOCAL/no credencial/desactivado no consumen
intentos HTTP. Los 429 sí constan como intentos, pero no incrementan fallos
ni suspenden por agotar intentos: quedan PENDIENTE, con espera mínima de 61
segundos y Retry-After cuando exista. El contador fallos limita a tres los
fallos técnicos/leases perdidas; los fallos permanentes suspenden inmediatamente.
Configuración,
permisos o JSON inválidos suspenden; nunca aprueban. Una lease vencida permite
recuperación después de caída; tokens distintos invalidan respuestas tardías.
Una solicitud interrumpida podría haber consumido cuota del proveedor: no hay
garantía de exactamente una llamada externa aunque sí un resultado confirmado
por token/transacción. Los próximos intentos son durables: el trabajador los
retoma al reiniciar, sin reactivar nada manualmente si estaban PENDIENTE.
La pausa global 429 se consulta desde reintentar_en persistido antes de tomar
cualquier tarea, incluso tras reinicio; no se pierde con la cuota en memoria.
Si Retry-After no cabe en el rango SQL, se suspende para revisión en vez de
acortarlo. Las reservas RPM/TPM siguen por JVM, sin coordinar otros procesos;
mantener una sola instancia y no compartir consumo con calibraciones.

Si cambia el modelo/política Groq, las tareas de esa instantánea quedan
OBSOLETA; no se reevalúa masivamente el historial ni se reutiliza un resultado
de otra configuración. Para evaluar versiones nuevas se necesitará una acción
explícita futura. No se preparó reseteo masivo de errores.

## Concurrencia

Orden de locks compartido con escrituras/moderación: reserva → publicación →
evaluación inicial → contextual. La inserción de tarea comparte el commit
OpenAI; la finalización contextual y evento comparten otra transacción corta.
ADMIN tiene prioridad bajo el mismo lock raíz. Unique, @Version y token evitan
duplicar la finalización aun si dos instancias seleccionan el mismo ID.
El pool dedicado admite una tarea activa por JVM, sin cola creciente en memoria.

## Archivos

- model/experiencias/EvaluacionContextualGroq.java
- repository/experiencias/EvaluacionContextualGroqRepository.java
- service/contextual/RegistroContextualGroq.java
- service/contextual/CoordinacionContextualGroq.java
- service/contextual/TrabajadorContextualGroq.java
- service/contextual/ServicioContextualGroq.java: getters de metadatos seguros.
- service/experiencias/EvaluacionModeracionIAService.java: encolado y revalidación.
- service/experiencias/IncidenteExperienciaService.java: evento contextual reutilizado.
- sql/20261022_experiencias_contextual_groq.sql
- sql/20261022_experiencias_contextual_groq_ajuste.sql
- service/contextual/ConfiguracionContextualGroq.java y CuotaContextualGroq.java: cuotas configurables.
- src/main/resources/application.properties: SEATOUR_GROQ_RPM / SEATOUR_GROQ_TPM.
- docs/groq-contextual-bloque2.md
