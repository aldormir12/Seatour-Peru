# Moderación IA de Experiencias: preparación del bloque 3A

## Alcance y estado de activación

Modelo solicitado: `omni-moderation-latest`. No hay SDK, cliente HTTP, credenciales,
llamadas externas, scheduler, listener ni endpoint nuevo. El único proveedor
disponible declara `disponible() == false`; nunca devuelve una aprobación ficticia.
No se consultaron servicios externos ni documentación remota por la restricción
de esta entrega. El adaptador real y su correspondencia con el contrato oficial
de OpenAI se verificarán al implementar el bloque 3B.

Valores predeterminados de ConfiguracionModeracionIA:

```properties
seatour.experiencias.moderacion-ia.proveedor=desconectado
seatour.experiencias.moderacion-ia.modelo=omni-moderation-latest
seatour.experiencias.moderacion-ia.politica=pendiente-calibracion-v1
seatour.experiencias.moderacion-ia.evaluacion-habilitada=false
seatour.experiencias.moderacion-ia.acciones-automaticas-habilitadas=false
seatour.experiencias.moderacion-ia.politica-calibrada=false
```

No se añadieron estas propiedades a la configuración existente: son defaults
del bean y todos sus mapas de umbrales/categorías empiezan vacíos.
Una futura implantación debe controlar también sus overrides de entorno.

PENDIENTE es el estado interno de evaluación; la visibilidad pública sigue
determinada por las reglas actuales de contenido activo y oculto. Esta entrega
no retiene, aprueba ni oculta publicaciones automáticamente.

## Flujos existentes y puntos de conexión futuros

| Flujo | Servicio actual | Punto para la futura captura |
|---|---|---|
| Crear/editar descripción | EscrituraPublicacionService | Después de autorización, filtro ofensivo y flush |
| Crear/editar comentario o respuesta | ComentarioExperienciaService | Después de validar autor/hilo, filtro ofensivo y flush |
| Agregar fotografía | FotografiaPublicacionService | Después de validar/guardar archivo, persistir fotografía e incrementar versión |
| Eliminar fotografía | FotografiaPublicacionService | Invalida por versión; programar revisión de la nueva composición |
| Eliminar publicación/comentario | Servicios actuales, borrado lógico | Invalidar trabajo; conservar su evidencia histórica |
| Ocultar/restaurar | ModeracionExperienciaService | Mantener autoría ADMIN y auditoría; invalida evaluaciones anteriores |
| Denunciar/resolver | IncidenteExperienciaService | Mantener ciclos, cierre y huella revisada; no convierte denunciantes en IA |

La publicación se crea primero y sus imágenes se agregan mediante solicitudes
posteriores. Una aprobación del texto no debe usarse como aprobación de imágenes
añadidas después. Los dos niveles de conversación y en_respuesta_a_id no cambian.

Estos puntos NO están conectados en el bloque 3A. Las escrituras públicas,
notificaciones, contadores, filtro ofensivo y permisos continúan igual.
No se usa un usuario ADMIN ficticio para representar a la IA.

## Arquitectura y persistencia

- EvaluacionModeracionIAService ofrece métodos internos solicitarTextoPublicacion,
  solicitarTextoComentario y solicitarImagen. Devuelven el identificador de una
  evaluación nueva o ya existente para el mismo objetivo, versiones, huellas,
  modelo y versión de política.
- EvaluacionModeracionIA conserva texto o referencia histórica de imagen, versiones
  del objetivo/publicación, huella de entrada y contexto, modelo solicitado/modelo
  devuelto, categorías, puntuaciones, modalidades aplicables, decisión y fechas.
- CategoriaModeracionIA conserva los resultados por categoría como colección JPA.
  Una puntuación de una categoría no aplicable a la entrada no permite aprobarla.
- EntradaModeracionIAService lee imágenes exclusivamente del almacén local validado,
  con límite de lectura de 10 MiB, y calcula SHA-256 de los bytes. No acepta URL,
  ruta externa ni descarga remota. La entrada enviada al proveedor contiene bytes,
  tipo MIME y/o texto; no expone la ruta del almacenamiento.
- ProveedorModeracionIA es el puerto para el futuro adaptador OpenAI. El resultado
  debe incluir categorías, puntuaciones finitas entre 0 y 1, indicadores de
  aplicación a texto/imagen y nombre del modelo realmente devuelto.
- EjecutorModeracionIAService separa las transacciones de captura/finalización
  de la llamada al proveedor y suspende cualquier transacción del llamador mediante
  NOT_SUPPORTED. No tiene disparador y no llama a aplicarBloqueo. El worker futuro
  debe recibir el trabajo después del commit de su captura durable.
- PoliticaModeracionIA clasifica en APROBADO, REVISION o BLOQUEADO.
  No hay umbrales calibrados ni nombres de categoría inventados en defaults.

Las fotografías se eliminan físicamente en el flujo actual. fotografia_id es
un identificador histórico SIN FK a experiencias_fotografias: la evaluación no
puede bloquear una eliminación legítima. Se conservan el hash y las versiones;
no se conservan indefinidamente copias binarias de imágenes eliminadas.

## Estados, fallos y concurrencia

PENDIENTE -> EN_PROCESO -> COMPLETADA, o PENDIENTE al fallar.
Un objetivo/configuración que cambió pasa a OBSOLETA, conservando el resultado
si ya se recibió. Una evaluación fallida o sin proveedor tiene decisión NULL,
código de fallo y fecha; no se interpreta como APROBADO. La lectura local que
falla antes de procesar pospone la evaluación, sin aprobar.

Una respuesta incompleta, categoría inválida, puntuación no finita/fuera de rango
o indicador global contradictorio se considera fallo. No se persisten mensajes
crudos del proveedor que puedan contener secretos, texto o imágenes.

El bloqueo sigue reserva -> publicación -> evaluación. La unicidad SQL evita
duplicar registros. Se reclama el trabajo con token UUID y reserva de cinco
minutos; el token protege de respuestas tardías de intentos reemplazados.
El fallo permite reintento a partir de 60 segundos; no hay bucle de reintentos.
La reserva vencida se puede recuperar. En 3B, el timeout HTTP deberá ser menor
que la reserva y los reintentos deberán tener límites y observabilidad.

Se comprueban de nuevo las versiones, composición de publicación, versión del
principal de una respuesta y hash de texto/bytes al reclamar, completar y actuar.
Una evaluación terminada sobre una versión anterior no puede cambiar la
visibilidad de una edición posterior.

## Política preparada y acción IA

Sin calibración, todo resultado válido queda en REVISION. El modelo realmente
devuelto debe estar incluido en modelosRespuestaCalibrados, inicialmente vacío;
un cambio detrás del alias latest no hereda automáticamente la calibración.
Para APROBADO se exige
cobertura exacta de las categorías esperadas de esa modalidad, ausencia de
indicadores de infracción y puntuaciones por debajo de todos los umbrales de
revisión explícitamente configurados. Categorías faltantes/nuevas o umbrales
ausentes conducen a REVISION. Las puntuaciones necesitan calibración por modalidad;
no se presuponen probabilidades universales.

BLOQUEADO requiere indicador global y categoría marcada, aplicable a la entrada,
incluida expresamente en umbralesGraves y superando su umbral calibrado.
La política y el modelo deben coincidir con los de la evaluación al actuar.

aplicarBloqueo exige las tres compuertas de configuración, resultado completo,
decisión BLOQUEADO y contenido aún vigente. Revalida la evidencia con la política
vigente antes de pedir la ocultación. No cambia autorías ni restaura automáticamente.
Para una imagen grave, la acción preparada oculta su publicación completa,
reutilizando la misma primitiva de visibilidad del módulo.

ModeracionExperienciaService comparte cambiarVisibilidad entre ADMIN e IA.
La acción IA es interna y no tiene ruta pública. Su auditoría lleva origen IA,
actor NULL y FK a la evaluación que la fundamenta. Visibilidad, evento y aplicadaEn
se confirman juntos; aplicadaEn y un índice único de auditoría impiden repetir
la acción. Los eventos ADMIN anteriores conservan su autor y semántica.
El DTO administrativo de eventos añade evaluacionIaId como dato opcional.

Las denuncias y resoluciones existentes no se modifican ni se cierran desde IA.
Una resolución ADMIN cerrada sobre la misma huella impide la ocultación IA:
la evaluación conserva RESOLUCION_ADMIN_VIGENTE como motivo de no aplicación,
sin reabrir el incidente ni generar otra tarea.
Un incidente ya existente puede enlazarse al evento de ocultación. La creación
de expedientes a partir de REVISION/IA, prioridades y excepciones humanas se
definirán expresamente en 3B, conservando la regla de cierre por contenido revisado.

## Migración preparada, NO aplicada

`sql/20261021_experiencias_moderacion_ia_preparacion.sql`:

1. Crea experiencias_evaluaciones_ia y experiencias_evaluaciones_ia_categorias.
2. Añade evaluacion_ia_id nullable a experiencias_eventos_moderacion con FK.
3. Añade unicidad, índices y restricciones de entrada, estado, puntuación y aplicación.

Es transaccional e idempotente sobre el esquema que define. No borra ni actualiza
datos existentes, no cambia ddl-auto y requiere las migraciones anteriores.
Debe aplicarse antes de arrancar las nuevas entidades con ddl-auto=validate.
No corrige silenciosamente tablas preexistentes incompatibles.

## Pendientes del bloque 3B

- Consultar la documentación oficial vigente y adaptar exactamente la respuesta de
  omni-moderation-latest, categorías/modalidades aplicadas y entradas de imagen.
- Conectar proveedor, credenciales de servidor, timeout, tratamiento de errores,
  límites de tamaño y reintentos sin registrar secretos ni respuestas con PII.
- Crear el disparador durable y sus puntos de captura en los flujos autorizados;
  agrupar texto/imágenes por versión antes de decidir una aprobación completa.
- Calibrar cobertura, umbrales y política por modalidad; versionar la política
  cuando cambie la calibración o la implementación real detrás del alias latest.
- Definir retención preventiva de nuevas versiones y su comportamiento ante fallos;
  esta entrega conserva la visibilidad pública actual.
- Definir derivación a incidentes ADMIN, evidencia de imágenes, prioridad y
  prevalencia de decisiones humanas, sin duplicar ciclos ya revisados.
- Añadir observabilidad, administración de pendientes/obsoletas y validación
  funcional controlada antes de habilitar cualquiera de las compuertas.

No se modificó Angular ni se ejecutaron builds, pruebas, migraciones o servicios externos.
