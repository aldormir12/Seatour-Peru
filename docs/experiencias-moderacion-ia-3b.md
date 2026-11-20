# Experiencias: conexión de moderación IA (bloque 3B)

## Estado de entrega

El adaptador real existe, pero **la evaluación está apagada por defecto**. El bloqueo
automático y la política calibrada permanecen desactivados. No se han hecho
peticiones de moderación, aplicado migraciones, arrancado servicios, ejecutado
builds ni pruebas durante esta entrega. Angular no cambia.

Esta documentación sustituye los puntos de conexión pendientes descritos en
[el bloque 3A](experiencias-moderacion-ia-3a.md); ese documento describe el estado
histórico de aquella entrega.

## Configuración y activación

1. Aplicar manualmente las migraciones pendientes, en este orden:
   `sql/20261021_experiencias_moderacion_ia_preparacion.sql` y
   `sql/20261021_experiencias_moderacion_ia_ejecucion.sql`, después de sus
   dependencias de Experiencias/denuncias. Usar PostgreSQL y `psql -v ON_ERROR_STOP=1`.
   Ninguna fue aplicada como parte de 3B. La nueva columna JPA debe existir antes
   del arranque con `ddl-auto=validate`; las dos tablas JDBC también son obligatorias.
   No se cambia la configuración actual de Hibernate.
2. Inyectar `OPENAI_API_KEY` en **el entorno del proceso backend** desde el gestor de
   secretos o la configuración de ejecución. El adaptador solo usa
   `System.getenv("OPENAI_API_KEY")`: no acepta la clave en propiedades, argumentos
   de petición, DTO, Angular ni archivos de configuración. No guardar la clave en
   Git, comandos compartidos, argumentos de build ni ejemplos. Compose pasa la
   variable al backend, nunca al frontend. No imprimir `docker compose config`,
   el entorno ni trazas HTTP con la credencial durante diagnóstico.
3. Definir `SEATOUR_IA_HABILITADA=true` en ese mismo entorno y reiniciar el backend
   por el procedimiento habitual. El proveedor predeterminado es `openai`;
   `SEATOUR_IA_PROVEEDOR=desconectado` permite sustituirlo por el proveedor inactivo.
   Sin clave o con interruptor apagado no se envía contenido ni se consume cuota.
4. Mantener `acciones-automaticas-habilitadas=false` y `politica-calibrada=false`.
   Recoger resultados, revisar cobertura/modelo real y calibrar por modalidad
   antes de plantear su activación. Activar evaluación **no activa ocultación**.

| Variable | Predeterminado | Función |
| --- | --- | --- |
| `SEATOUR_IA_HABILITADA` | `false` | Permite consumo de la cola y HTTP si también hay clave |
| `SEATOUR_IA_PROVEEDOR` | `openai` | `openai` o `desconectado` |
| `SEATOUR_IA_MAX_INTENTOS` | `4` | Intentos máximos por preparación/evaluación; acotado entre 1 y 10 |
| `SEATOUR_IA_SOLICITUDES_MINUTO` | `10` | Presupuesto global de peticiones por minuto |
| `SEATOUR_IA_SOLICITUDES_DIA` | `500` | Presupuesto global por día UTC |
| `SEATOUR_IA_LOTE` | `10` | Máximo de preparaciones y evaluaciones por pasada; acotado entre 1 y 50 |
| `SEATOUR_IA_INTERVALO_MS` | `10000` | Intervalo del disparador; configurar un entero positivo |

Los presupuestos son límites locales de SeaTour, **no** los límites oficiales de
la cuenta OpenAI. Valores por minuto/día menores que uno se acotan a uno; para
apagar el envío usar el interruptor. Todas las instancias deben compartir la
misma configuración. No hay dependencias nuevas ni infraestructura adicional.

## Flujo durable

1. Crear/editar descripción, crear/editar comentario o respuesta y agregar/eliminar
   una fotografía registran un outbox en la **misma transacción** del contenido,
   después del filtro ofensivo y de las validaciones actuales. Solo contiene IDs
   y una revisión monotónica; no bytes, credenciales ni datos personales extra.
   `ON CONFLICT` acumula cambios en una fila por objetivo incluso con IA apagada.
   Un rollback de la escritura también revierte el outbox. No hay `afterCommit`
   en memoria como única garantía de entrega.
2. El disparador entrega el trabajo a un hilo propio y acotado para no ocupar el
   scheduler compartido durante HTTP. Cada instancia procesa como máximo un lote
   a la vez. PostgreSQL reclama el outbox mediante `FOR UPDATE SKIP LOCKED`, token
   y lease de cinco minutos. Ninguna transacción de claim espera al HTTP.
3. La preparación toma el bloqueo habitual reserva → publicación y captura texto
   o cada imagen de la composición actual. La restricción única de 3A deduplica por
   objetivo, versiones, huellas, modelo y política. El outbox solo se confirma
   si su revisión y token siguen coincidiendo: una edición concurrente no se pierde.
4. Cada evaluación se reclama con bloqueo raíz → evaluación, token e intento. Se
   verifican versión del objetivo/publicación, contexto del hilo, composición y
   SHA-256. Las evaluaciones obsoletas no actúan y programan la versión actual
   si el objetivo aún está visible. Contenido eliminado u oculto no se envía.
5. Se reserva cuota global en una transacción breve independiente. El reloj de
   PostgreSQL determina la ventana de minuto y el día UTC. Una denegación de cuota
   aplaza sin consumir un intento de evaluación. El presupuesto cuenta peticiones
   reservadas, incluso si el proceso muere antes de enviarlas; es conservador.
6. Fuera de transacciones se hace **una petición por evaluación**, con conexión de
   cinco segundos y timeout de respuesta de treinta. Endpoint HTTPS fijo,
   redirecciones deshabilitadas, sin URLs externas suministradas por usuarios.
   La clave se envía únicamente en Authorization y nunca se persiste.
7. Al recibir respuesta se revalidan token, lease, versiones y huellas. Se guardan
   modelo realmente devuelto, categorías, puntuaciones, modalidades, decisión y
   fechas. Una respuesta tardía/reemplazada no sustituye el resultado vigente.
   Si el contenido cambió durante HTTP, el resultado queda OBSOLETO y se solicita
   el contenido actual. No se reutiliza una aprobación de texto para imágenes nuevas.

La entrega externa no puede garantizar exactamente una petición ante un timeout:
un servidor puede haber procesado una solicitud cuya respuesta se perdió. Los
reintentos pueden repetir ese análisis, pero registros y acciones locales están
deduplicados; no se presume soporte de idempotencia de la API.

## Contrato de OpenAI y modalidades

Se usa `POST https://api.openai.com/v1/moderations` con modelo
`omni-moderation-latest`. Texto: `input` string. Imagen: elemento `image_url` con
data URI base64 de bytes locales; no se envían nombres, correos, IDs de autores
ni rutas del almacenamiento. Se mantienen los límites de carga actuales y un
máximo de lectura/envío de 10 MiB; formatos JPEG, PNG o WebP.

La API no admite elegir categorías en la petición: no se envía un parámetro de
categorías. Se interpreta `categories`, `category_scores` y
`category_applied_input_types`. Se conservan las modalidades recibidas para
auditoría y la política solo usa categorías aplicables a la entrada concreta.
Un score cero de una categoría sin modalidad imagen **no** prueba que la imagen
sea segura. En el contrato consultado, harassment, hate, illicit, sus variantes
y sexual/minors solo admiten texto; los umbrales de imagen no deben incluirlas.
Categorías desconocidas o cobertura distinta de la calibrada conducen a revisión.
Una respuesta incompleta, contradictoria o con puntuaciones inválidas no aprueba.

Fuentes oficiales consultadas:
[guía de moderación](https://developers.openai.com/api/docs/guides/moderation) y
[referencia del endpoint](https://developers.openai.com/api/reference/resources/moderations/methods/create).

## Fallos y política pública explícita

- Error de red/timeout, HTTP 408, 429 o 5xx: PENDIENTE, decisión NULL, código seguro,
  fecha y backoff exponencial (60, 120, 240 segundos en los reintentos del default;
  máximo base de una hora). Se respeta `Retry-After`, numérico o fecha HTTP, hasta
  24 horas. HTTP 429 pausa también la cuota global al menos sesenta segundos.
- Otros códigos HTTP, por ejemplo 400, 401 y 403: no se reintentan automáticamente
  para esa evaluación. 401/403 pausan globalmente quince minutos para no repetir
  inmediatamente el error con los demás trabajos.
- Datos/respuestas inválidas se reintentan hasta el límite. Al agotarlo, se conserva
  PENDIENTE con `reintentos_agotados=true`, decisión NULL y último código/fecha.
  La preparación de archivos ausentes también es limitada y conserva su outbox.
- Un proceso que muere libera sus trabajos al vencer el lease; las recuperaciones
  también consumen intentos y se detienen en el límite.
- Sin clave o con IA apagada se conserva el outbox durable. No hay aprobación
  ficticia ni llamadas de comprobación de credenciales al iniciar el servidor.

**Política de calibración:** la publicación y sus interacciones continúan usando
la visibilidad y el filtro ofensivo actuales aunque la evaluación esté pendiente
o falle. PENDIENTE no equivale a APROBADO. No se retiene contenido públicamente ni
se modifica el contrato público para representar una aprobación inexistente.
Una indisponibilidad de OpenAI no falla la petición de escritura: el trabajo ya
está registrado en PostgreSQL. Un error de la propia base de datos al registrar
el outbox sí revierte la escritura, evitando contenido sin trabajo durable.

## Incidentes, prevalencia humana y futura ocultación

Sin calibración, todo resultado válido queda REVISION. REVISION y BLOQUEADO
crean/agrupan un incidente por publicación o comentario (incluidas respuestas),
estado EN_REVISION, con evento de origen IA, actor NULL y FK a la evaluación.
No se crean denuncias ficticias ni notificaciones persistentes. Un cierre humano
sobre la misma huella prevalece: no se reabre ni genera nueva tarea; una huella
distinta inicia un nuevo ciclo conservando el historial.

`aplicarBloqueo` reutiliza la ocultación y auditoría de 3A, con sus tres compuertas,
revalidación completa e idempotencia. Se invoca dentro de la misma transacción de
finalización para que resultado, incidente, visibilidad y auditoría sean atómicos.
Una imagen grave ocultaría la publicación;
no se borra contenido ni se restaura automáticamente. Se permite un evento de
revisión y otro de visibilidad por evaluación, ambos únicos. Las acciones y
permisos ADMIN se conservan. No se habilita el bloqueo en esta entrega.

Antes de habilitarlo: calibrar umbrales/categorías por modalidad con resultados
reales, declarar modelos devueltos admitidos y versionar `politica`. Cambiar el
alias/modelo o umbrales no debe heredar una calibración sin revisión. No existe
una aprobación agregada de toda la publicación basada solo en un componente.

## Operación y recuperación manual

Consultar conteos por estado, `reintentos_agotados`, `ultimo_error`, antigüedad y
`reintentar_en` en experiencias_evaluaciones_ia; trabajos con `agotado=true` en
experiencias_ia_cola; consumo y `bloqueada_hasta` en experiencias_ia_cuota. Los
logs propios solo emiten códigos constantes e identificadores de trabajo, sin
causas externas ni cuerpos. No habilitar trazas HTTP/JDK, cabeceras o parámetros
SQL sensibles. El texto de evidencia conserva el tratamiento interno de 3A.

Después de corregir credenciales, archivos o configuración, un operador puede
rearmar **IDs seleccionados y revisados**, nunca todo el histórico indiscriminadamente:

```sql
-- Ejemplo parametrizado: sustituir :id por un ID concreto revisado.
UPDATE experiencias_evaluaciones_ia
SET reintentos_agotados = false, intentos = 0, reintentar_en = CURRENT_TIMESTAMP,
    ultimo_error = NULL, version = version + 1
WHERE id = :id AND estado = 'PENDIENTE' AND reintentos_agotados;
-- Outbox agotado, después de corregir la causa local:
UPDATE experiencias_ia_cola
SET agotado = false, intentos = 0, disponible_en = CURRENT_TIMESTAMP, ultimo_error = NULL
WHERE clave = :clave AND agotado AND token IS NULL;
```

Las consultas son instrucciones operativas, no se ejecutaron. El worker vuelve a
validar vigencia antes de enviar. Reiniciar contadores cambia deliberadamente el
presupuesto de intentos; requiere decisión del operador. La cuota diaria no se
reinicia por un reinicio del backend. No se incluye carga masiva del histórico,
retención/borrado de evidencias, un centro ADMIN nuevo ni una pantalla IA.

## Archivos de 3B

Nuevos en `src/main/java/com/seatour/seatour/service/experiencias/ia/`:
`ProveedorModeracionOpenAI.java`, `FalloModeracionIA.java`, `ColaModeracionIA.java`,
`CuotaModeracionIA.java`, `TrabajadorModeracionIA.java`.

Modificados bajo `src/main/java/com/seatour/seatour/`:

- `service/experiencias/ia/ProveedorModeracionIADesconectado.java`
- `service/experiencias/ia/ConfiguracionModeracionIA.java`
- `service/experiencias/ia/EjecutorModeracionIAService.java`
- `model/experiencias/EvaluacionModeracionIA.java`
- `service/experiencias/EvaluacionModeracionIAService.java`
- `service/experiencias/IncidenteExperienciaService.java`
- `service/experiencias/EscrituraPublicacionService.java`
- `service/experiencias/FotografiaPublicacionService.java`
- `service/experiencias/ComentarioExperienciaService.java`

Configuración/documentación/SQL: `compose.yaml`,
`src/main/resources/application.properties`, este documento,
`sql/20261021_experiencias_moderacion_ia_ejecucion.sql` (nuevo) y
`sql/20261021_experiencias_moderacion_ia_preparacion.sql` (índice de auditoría
ajustado para admitir revisión y acción sin duplicarlas).
