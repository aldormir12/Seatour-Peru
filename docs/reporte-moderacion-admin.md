# Reporte de moderación ADMIN

Acceso: menú de vistas de la bandeja de moderación → Reporte de moderación.
Se amplía el diálogo de estadísticas existente, sin nuevas rutas Angular,
integraciones, tablas ni migraciones.

El endpoint actual de indicadores añade `reporte`. Conserva la autorización
ADMIN antes de consultar, la transacción de solo lectura y `Cache-Control:
no-store`. Se reutilizan los repositorios de evaluaciones, contextuales,
incidentes y eventos con consultas agregadas; no se descargan todas las entidades
ni las páginas del historial para calcular totales en Angular.

El reporte presenta:

- Estado actual de incidentes y pendientes de atención.
- Evaluaciones OpenAI y Groq agrupadas por estado y decisión persistidos.
- Categorías marcadas de OpenAI y categorías de Groq completadas, incluidas las
  legítimas; no se presentan como infracciones confirmadas por ADMIN.
- Resoluciones registradas en incidentes actualmente cerrados.
- Eventos por origen y acción; OCULTADO de origen IA cuenta bloqueos automáticos
  ejecutados y OCULTADO de ADMIN cuenta ocultaciones manuales. RESTAURADO también
  incluye liberaciones de retención preventiva; su etiqueta lo hace explícito.
- Denuncias registradas en auditoría: eventos USUARIO/DENUNCIA_REGISTRADA, sin
  sumar reintentos YA_DENUNCIADO o YA_REVISADO. Las ocultaciones ADMIN incluyen
  medidas temporales, sin implicar infracción confirmada. Los retiros lógicos
  definitivos se auditan en CERRADO y no duplican el conteo de OCULTADO.
- Los cierres ADMIN incluyen confirmaciones y descartes. La sección de resoluciones
  de incidentes incluye cierres IA y ADMIN; no atribuye todas las resoluciones a ADMIN.
- Fecha de consulta con hora de Lima.

El detalle existente conserva puntuaciones, explicación contextual, políticas,
errores, denuncias y auditoría paginada. La aplicación automática se destaca con
`aplicadaEn`; sin esa fecha no se infiere ejecución a partir de BLOQUEADO. La
auditoría identifica explícitamente decisiones manuales y su actor, frente a
ocultaciones automáticas. Los motivos de no aplicación se muestran junto a la
evaluación, además del detalle técnico existente. Todo texto del modelo sigue
renderizándose mediante interpolación Angular, sin interpretar HTML.

## Alcance y limitaciones

Los totales son globales, independientes de los filtros de la bandeja. Cuentan
evaluaciones y eventos históricos, no contenidos o personas únicos. Incluyen
versiones y políticas anteriores; no certifican vigencia actual. Las decisiones
Groq agrupadas son las contextuales, no el fallback inicial de tareas pendientes.
Las categorías OpenAI pueden superponerse en una misma evaluación. Las
resoluciones reflejan el cierre actual de cada incidente; cierres anteriores de
incidentes reabiertos permanecen en auditoría.

Las consultas agregadas pueden observar actividad concurrente entre lecturas;
el reporte no es una instantánea contable ni una nueva decisión de moderación.
La visibilidad actual y los cambios posteriores deben consultarse por incidente.
La ausencia de evidencia no significa aprobación. No se llama a proveedores ni
se reclasifica o modifica contenido al consultar.

Se revisaron los contratos, consultas y diff estáticamente. No se ejecutaron
builds, pruebas, llamadas IA ni operaciones sobre PostgreSQL o datos existentes.
No se verificó el renderizado ni la ejecución de las consultas en esta entrega.
