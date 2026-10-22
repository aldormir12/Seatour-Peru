# Bloque 4.1: auditoría estática previa al despliegue

Fecha: 22/10/2026. Alcance: OpenAI/Groq, retención, Angular público/ADMIN,
contratos y migraciones de Experiencias. Solo lectura de código y revisión de
diferencias. No se ejecutaron builds, pruebas, SQL, Docker, migraciones ni HTTP.
No se consultaron variables con credenciales, archivos .env ni datos privados.

**Resultado: no equivale a autorización de despliegue ni a certificación en ejecución.**
Los dos defectos corregidos se detallan abajo. La base efectiva y sus objetos
pendientes no pueden certificarse mediante auditoría estática: no se conectó a
PostgreSQL. No se da por cierta una aplicación anterior de migraciones.

## Defectos verificables corregidos

### A. Reversión de resultados Groq por índice único de auditoría

`IncidenteExperienciaService.registrarEvaluacionIA` crea EN_REVISION con
evaluacion_ia_id. `registrarResultadoContextualIA` volvía a crear EN_REVISION con
el mismo ID cuando Groq devolvía REVISION/BLOQUEADO. El índice
`uk_experiencia_evento_revision_ia` de 3B permite solo una fila de ese tipo por
evaluación. El segundo insert falla; como completar Groq, retención y auditoría
comparten transacción, se revierte también el resultado contextual.

Corrección acotada: distinguir evento inicial del contextual. El evento inicial
conserva su FK e idempotencia; el contextual conserva origen IA, objetivo,
incidente, ciclo, evidencia, versión y ambos identificadores reales en detalle,
sin ocupar otra vez la clave de revisión inicial. La evaluación hija y su FK
siguen conservando el resultado completo. No se cambia índice, política,
transacción, clasificación ni acción. El control de token/estado de la tarea
contextual continúa impidiendo completar dos veces el mismo trabajo.

Limitación explícita: el DTO EventoDetalle no tiene contextualId estructurado;
la asociación contextual en ese evento queda en su detalle, como ya ocurría en
el texto previo. No se añadió columna ni se reescribieron eventos históricos.

Archivo: `src/main/java/com/seatour/seatour/service/experiencias/IncidenteExperienciaService.java`.

### B. Reinicio inmediato del polling privado tras fallo de consulta pública

En `experiencias-feed.html`, ocupado incluía confirmando.has(id). Una respuesta
de estado visible iniciaba el GET público, cambiaba ocupado, cancelaba el control
de estado y lo reiniciaba al terminar el GET. Si seguía privado o fallaba la
consulta pública y estadoInicial era PUBLICADO, volvía a consultar inmediatamente;
se podía eludir el límite temporal del ciclo por el reinicio del componente lógico.

Corrección: retirar únicamente confirmando de ese input. Permanecen pausa por
editor/detalle, guard de peticiones públicas duplicadas, timeout, cancelación,
verificación de versión/sesión y finalización normal del ciclo de estado al
confirmar visibilidad. Tras un error se conserva el comprobante y se permite
consulta manual; no se inserta la instantánea privada como pública.

Archivo: `seatour-frontend-angular/src/app/components/experiencias/experiencias-feed.html`.

## Revisión de integración

| Área | Evidencia estática y conclusión |
| --- | --- |
| OpenAI HTTP | ProveedorModeracionOpenAI: POST `/v1/moderations`, omni-moderation-latest, imagen como data URL, clave solo entorno, sin categorías en payload. Valida marcas, scores finitos y modalidades. No se verificó compatibilidad contra servicio vivo. |
| Política | PoliticaModeracionIA/ConfiguracionModeracionIA: inicial-conservadora-v2 con hash de reglas; no se integran candidatos locales v3/v4. Cobertura/modelo no admitidos van a revisión; marca global sola no equivale a sanción. Sin cambios. |
| Groq HTTP | ServicioContextualGroq: POST chat/completions, solo texto, política del recurso, JSON tipado y validado, modelo/configuración y credencial del entorno, sin redirects y con timeout. Se pasa contextoExterno=null: no inventa contexto conversacional. |
| Persistencia | Escrituras guardan retención y outbox dentro de transacción. UNIQUE de evaluación inicial incluye objetivo, versiones, huellas, modelo y política; contextual incluye inicial/modelo/huella de política. Se conservan ambas decisiones. |
| Concurrencia | PropiedadPublicacionService: reserva → publicación; evaluación inicial y luego contextual bajo esa raíz. Claims con token y lease de cinco minutos. Respuestas HTTP se procesan fuera de locks/transacciones de trabajo; completar valida token, versión, huella y prioridad ADMIN. |
| Cola OpenAI | ColaModeracionIA usa outbox PostgreSQL, revisión acumulada, token y SKIP LOCKED. CuotaModeracionIA usa fila PostgreSQL bloqueada para presupuesto y pausa. Preparación y evaluación tienen reintentos limitados. |
| Cola Groq | CoordinacionContextualGroq conserva PENDIENTE/reintentarEn para cuota/429; pausa del proveedor durable. Fallos permanentes suspenden; lease vencida permite recuperación. CuotaContextualGroq es por JVM (3 RPM/2000 TPM por defecto), reservas conservadoras y ventana inicial tras reinicio. |
| Prioridad ADMIN | EvaluacionModeracionIAService compara huella de resolución cerrada y eventos ADMIN; coordinador contextual valida antes de aplicar. Liberación preventiva ADMIN se audita y es distinta de ocultación. Las lecturas no ejecutan esos validadores con efectos laterales. |
| Publicación condicionada | PublicacionCondicionadaService libera solo con resultados actuales aprobados; texto no aprobado espera Groq, imágenes no aprobadas van a ADMIN. Agrega texto y fotos actuales. Apagar IA no aprueba lo retenido. |
| Privacidad | Repositorios públicos filtran PUBLICADO/no oculto/no eliminado y ancestros para hilos/contadores. SoloMias exige autor en el servicio. EstadoPreventivoConsultaService autor/ADMIN; terceros reciben 404. ConsultaFotografiaService exige visibilidad para foto pública; lectura ADMIN protegida y no-store. |
| Avisos | Comentarios retenidos no generan aviso inmediato; AvisosPreventivosService comprueba contenido/ancestros y marca aviso emitido bajo raíz. No se acreditó entrega real. |
| DTOs HTTP | IncidentesDtos y ModeracionCoordinadaDtos coinciden con interfaces Angular actuales; se distingue inicial.decision, decisionContextual y decisionFinalRegistrada. Null se conserva; no hay aprobación por ausencia de tarea. |
| ADMIN | Nuevo endpoint coordinado: ADMIN en SecurityConfig y servicio, paginado por iniciales; categorías y contextuales por lote. IDs internos conservados en operaciones. El off-canvas mantiene pestañas/caché, anula respuestas tardías e invalida al cambiar versiones tras PATCH. 409 obliga a recargar y decidir de nuevo. |
| Angular público | Comprobantes filtrados por autor en memoria; GET público incorpora contenido y refresca contadores. Sondeo solo montado, 30 s, diez oportunidades, tres comprobantes automáticos por lista, omite pestaña oculta, cancelable. No hay polling global ni reintento automático de POST. |
| Angular ADMIN | Estados de cuota/error/obsoleto/ADMIN explícitos; categorías traducidas, explicación como interpolación de texto. Scores/versiones/intentos plegados. Fotografías vía HttpClient autenticado y Blob; sin descarga automática de contexto para comentarios. |

Rutas/contratos examinados: EstadoPreventivoController, Publicacion/Comentario/Fotografia/
ModeracionExperienciaController, IncidenteExperienciaController y
ConsultaModeracionAdminController; app.routes.ts y servicios Experiencias Angular.
La bandeja usa filtros/indicadores del backend, no cuenta solo una página.

## Migraciones: orden exacto por dependencias

No ordenar alfabéticamente todos los archivos: **ejecucion aparece antes que
preparacion por nombre, pero debe aplicarse después**. La base de Experiencias
(usuarios/reservas/publicaciones/comentarios/fotografías) debe existir previamente.
Estos scripts no inicializan una base vacía completa.

| Orden | Script bajo sql/ | Aplicar únicamente si falta |
| --- | --- | --- |
| 0 | 20261018_experiencias_respuestas.sql | principal_id, FK al comentario raíz o índice del hilo. Prerrequisito del índice preventivo de comentarios. |
| 1 | 20261021_experiencias_destinatario_respuesta.sql | en_respuesta_a_id nullable, FK o índice; registros anteriores conservan NULL. |
| 2 | 20261021_experiencias_denuncias_incidentes.sql | incidentes, denuncias, eventos y sus índices/constraints. Necesaria antes de 3A. |
| 3 | 20261021_experiencias_moderacion_ia_preparacion.sql | evaluaciones_ia, categorías, evento.evaluacion_ia_id y FK/índice IA. |
| 4 | 20261021_experiencias_moderacion_ia_ejecucion.sql | reintentos_agotados, outbox, cuota/fila id=1, índices ejecutables y auditoría 3B. |
| 5 | 20261022_experiencias_contextual_groq.sql | tabla contextual base; la versión actual también incorpora retención. |
| 6 | 20261022_experiencias_contextual_groq_ajuste.sql | fallos, CHECK final que admita APROBADO, CHECK fallos o idx_contextual_retry_after. Este último no está en la base: hace falta también en una instalación nueva. |
| 7, condicional | 20261022_experiencias_publicacion_condicionada.sql | estado_publicacion_ia en ambas tablas, aviso_pendiente, dos CHECK y tres índices preventivos si faltan tras contextual base. |

### Selección mínima

- Si 3A/3B y anteriores están completos pero no hay contextual: aplicar 5 y 6.
  La versión actual de 5 ya incluye todos los cambios de 7: no repetir 7.
- Si contextual se aplicó con su versión antigua: aplicar 6 solo si faltan sus
  cambios y 7 solo si falta retención. CREATE TABLE IF NOT EXISTS de 5 **no**
  actualiza una tabla antigua; para eso existen las incrementales.
- Si todos los objetos coinciden, no aplicar ningún SQL.
- Si falta preparación/ejecución, aplicar los pasos faltantes 0–6 en ese orden;
  7 solo si 5 se omite porque contextual ya estaba creado y falta retención.
- Si hay una tabla/columna/constraint con nombre correcto pero definición distinta,
  detenerse y preparar una reparación específica después de inspeccionar catálogo.
  No asumir que IF NOT EXISTS la reparará ni usar ddl-auto=update como parche.

**No se puede afirmar cuál de estas ramas corresponde a seatour_db sin inspección
del catálogo real.** Esta auditoría no la ha realizado ni ha aplicado scripts.

### Compatibilidad y duplicaciones

Tipos comprobados contra entidades: bigint/identity y @Version, UUID de claims,
timestamptz de Instant, varchar de enums (32), categoría contextual (40),
huellas (64), modelo/política (100), explicación (350), bool de retención/avisos,
double precision de puntuaciones. Cola/cuota OpenAI son JDBC, no entidades:
Hibernate validate no basta para detectar que les falten tablas/columnas.

3A y 3B definen el mismo índice de acción de visibilidad; 3B lo elimina/recrea
transaccionalmente y añade el índice único de revisión. No repetir 3B si ya está
correcto: el reemplazo toma locks innecesarios. Un índice antiguo único sobre
toda evaluacion_ia_id debe sustituirse por el parcial de acciones OCULTADO/RESTAURADO.
Antes de crear únicos, revisar duplicados existentes; si los hay, detenerse:
no borrarlos ni compactar auditoría automáticamente.

Los scripts del 22 y el de principal_id usan nombres sin esquema; los del 21
usan public. Ejecutar contra `public` con search_path controlado; un esquema distinto
de Spring puede reproducir los errores históricos de tablas ausentes. No se
cambian los SQL ni su historial en esta entrega. PostgreSQL 17 está declarado
en compose.yaml; la versión efectivamente instalada no fue consultada.

IF NOT EXISTS suele comprobar nombre, no estructura. validate tampoco certifica
CHECK, predicados de índices, índices parciales o la fila de cuota. Hay que comparar
definiciones, no solo contar tablas. Los scripts son transaccionales salvo el
prerrequisito antiguo del 18; usar ON_ERROR_STOP y revisar rollback ante error.

## Riesgos pendientes, documentados sin rediseñar

1. **Bloqueo de despliegue: esquema efectivo desconocido.** application.properties
   usa localhost:5432 y ddl-auto=update; Docker usa postgres:5432 y publica 5433
   en el host. No son URLs intercambiables. Se exige URL explícita y validate.
   compose.yaml tiene env_file=.env: puede entregar Groq y otros overrides; no se
   inspeccionó ese archivo ni se asumió que el entorno del host pase automáticamente.
2. **Proveedor ausente o preparación agotada.** TrabajadorModeracionIA no prepara
   trabajos si proveedor.disponible=false. Si falla crear una evaluación (por
   ejemplo falta de archivo) hasta agotar la outbox, puede quedar retención sin
   evaluación/incidente IA. Existe salida por endpoints ADMIN de contenido, pero
   la bandeja de incidentes sola no cubre esos registros. No aprobar por timeout.
   Antes de proponer un cambio se necesita revisar operación y monitoreo de esa
   salida manual; no se añade rescate automático en esta auditoría.
3. **Cuota Groq por JVM/cuenta externa.** No desplegar varios consumidores ni
   ejecutar calibración simultánea usando la misma cuenta mientras se dependa
   del limitador local. La pausa 429 es durable, pero no es un presupuesto
   distribuido de tokens. No se confirmó plan, acceso ni cuota vigente por red.
4. **Cambios en ancestros.** Versionar la publicación o raíz invalida evaluaciones
   de respuestas; la renovación de trabajos depende de la elegibilidad posterior.
   Auditar retenidos sin trabajo ejecutable tras restauraciones/ediciones antes
   de escalar. No se ha demostrado el comportamiento completo sin ejecución.
5. **Publicación y fotos no atómicas.** POST de texto y POST de cada foto son
   separados. El servidor podría aprobar texto antes de recibir la siguiente foto.
   No se promete retención atómica de un conjunto todavía no enviado.
6. **Historial y prioridad humana.** COMPLETADA y coincideVersionActual no prueban
   vigencia de política/huellas ni ausencia de ADMIN posterior. El panel muestra
   decisiones registradas junto a resolución y visibilidad actuales, sin escoger
   un resultado histórico como aprobación vigente. Lecturas paginadas en READ_COMMITTED
   pueden cruzar commits concurrentes; no constituyen snapshot serializable.
7. **Errores y borradores Angular.** No hay idempotency key para POST: ante pérdida
   de respuesta no se puede asegurar exactamente una creación. Se bloquean dobles
   clics y no se reintenta escritura automáticamente. Comentarios privados no
   pueden reconstruirse tras recarga completa porque no hay listado privado.
8. **Caché ADMIN sin polling.** Resultados externos pueden cambiar mientras está
   abierto el panel; Actualizar consulta de nuevo. Las acciones propias invalidan
   mediante versiones. No modificar filtros por una página parcial ni considerar
   ausencia de registro como aprobación.
9. **Disponibilidad de fotos y privacidad externa.** Los archivos deben conservarse
   en el volumen correcto para el worker; respuestas HTTP no llevan claves ni
   datos de autor, pero los textos/fotos enviados pueden contener datos personales
   escritos por usuarios. La adecuación operativa del envío externo queda fuera
   de una comprobación de tipos; no se anonimizó ni modificó contenido aquí.
10. **Validación pendiente.** No se acredita compilación, arranque, planes de
    ejecución, latencia, conectividad ni resultados nuevos de calibración. Los
    umbrales/candidatos experimentales no cambian y acciones automáticas permanecen
    desactivadas por defecto; la configuración efectiva necesita revisión local.

## Procedimiento seguro de despliegue (instrucciones, no ejecutadas)

1. Identificar destino y detener escritores/workers antes de migrar; conservar
   respaldo PostgreSQL verificable y copia coherente del volumen uploads.
   No eliminar tablas/volúmenes ni confiar en que desactivar IA publique retenidos.
2. En el destino previsto, revisar conexión y catálogo con lectura solamente:

   ```sql
   SELECT current_database(), current_schema(), current_setting('search_path'),
          inet_server_addr(), inet_server_port(), version();
   SELECT table_schema, table_name, column_name, data_type, character_maximum_length,
          is_nullable, column_default
   FROM information_schema.columns
   WHERE table_name LIKE 'experiencias_%'
   ORDER BY table_schema, table_name, ordinal_position;
   SELECT n.nspname, t.relname, c.conname, pg_get_constraintdef(c.oid)
   FROM pg_constraint c JOIN pg_class t ON t.oid=c.conrelid
   JOIN pg_namespace n ON n.oid=t.relnamespace
   WHERE t.relname LIKE 'experiencias_%' ORDER BY 1,2,3;
   SELECT schemaname, tablename, indexname, indexdef FROM pg_indexes
   WHERE tablename LIKE 'experiencias_%' ORDER BY 1,2,3;
   ```

   Para Docker local, el destino esperado es seatour-postgres-1/seatour_db/public,
   accesible desde Windows por 127.0.0.1:5433; desde backend Docker por postgres:5432.
   Un inet_server_port=5432 dentro del contenedor es normal aunque el host use 5433.
   Consultar fila id=1 de experiencias_ia_cuota solo tras confirmar su existencia.
   Comparar el catálogo con los scripts, incluidos CHECK e índices únicos.
3. Seleccionar los pasos faltantes de la matriz; aplicar uno por uno con
   `psql -v ON_ERROR_STOP=1 -f <archivo>` en esa base, search_path=public, esquema
   verificado y sin claves en línea de comandos. No ejecutar un glob SQL.
   Registrar archivo/checksum, destino y resultado. Si hay error, detener el
   despliegue y conservar datos; no continuar sobre un esquema parcial.
4. Arrancar primero con proveedores y acciones desactivados. Para host PowerShell,
   configurar (sin imprimir secretos):

   ```powershell
   $env:SPRING_DATASOURCE_URL='jdbc:postgresql://localhost:5433/seatour_db?currentSchema=public'
   $env:SPRING_DATASOURCE_USERNAME='seatour_user'
   $env:SPRING_JPA_HIBERNATE_DDL_AUTO='validate'
   $env:SEATOUR_IA_HABILITADA='false'
   $env:SEATOUR_GROQ_CONTEXTUAL_HABILITADO='false'
   $env:SEATOUR_IA_ACCIONES_AUTOMATICAS='false'
   $env:SEATOUR_IA_POLITICA_REVISADA='false'
   ```

   Contraseña, JWT y claves solo mediante entorno seguro. En Docker la URL se
   mantiene postgres:5432 y los overrides deben llegar al contenedor mediante
   su entorno/env_file; no basta definir una variable arbitraria en el host.
   No imprimir `docker compose config`, dumps del entorno ni cabeceras de auth.
5. En una ventana posterior autorizada, validar arranque con validate y comprobar
   los flujos de autor/tercero/ADMIN, publicaciones/comentarios/respuestas/fotos,
   pendientes, fallos, cuota, ediciones concurrentes y 409. Antes de llamar
   proveedores, revisar credenciales y acceso/cuotas por el propietario.
6. Activar evaluación de forma controlada con OPENAI_API_KEY,
   SEATOUR_IA_HABILITADA=true y, si se desea la segunda etapa, GROQ_API_KEY y
   SEATOUR_GROQ_CONTEXTUAL_HABILITADO=true. Mantener SEATOUR_GROQ_RPM=3,
   SEATOUR_GROQ_TPM=2000 salvo cuota realmente confirmada; mantener ambas compuertas
   de acciones automáticas false. Empezar con una instancia y contenido controlado.
   Reconciliar antes trabajos suspendidos por el defecto de auditoría: no resetear
   filas automáticamente ni prometer que desplegar código las reanude.
7. Monitorizar outbox agotada, evaluaciones sin decisión, reintentarEn, errores
   seguros, ADMIN prioritario y retenidos sin evaluación; nunca medir éxito por
   un total de APROBADO calculado desde una página ADMIN. Si falla el despliegue,
   volver a una versión de aplicación compatible conservando las columnas nuevas;
   no hacer rollback destructivo de historial o de estado preventivo.

## Archivos de esta entrega

- IncidenteExperienciaService.java: corrección A.
- experiencias-feed.html: corrección B.
- Este informe. No se modificaron SQL, políticas, configuración ni diseños.
