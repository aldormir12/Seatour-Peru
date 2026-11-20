# Revisión integral del cierre IA

Inspección estática de transiciones, servicios transaccionales, entidades,
repositorios, migraciones existentes, DTO y componentes Angular. No se consultó
ni modificó PostgreSQL; no se ejecutaron builds, pruebas, inferencias o reprocesos.

## Flujo comprobado por inspección

- OpenAI directo y OpenAI + Groq pasan por ocultación validada y la auditoría
  común. Solo una transición efectiva a oculto cierra con CERRADO,
  INFRACCION_CONFIRMADA, medidasTomadas=true, huella, versión y fecha.
- La auditoría escribe OCULTADO y CERRADO como acciones distintas de origen IA,
  sin actor ADMIN, con evaluación inicial y motivo. El motivo conjunto conserva
  ambos IDs. CERRADO enlaza el evento de sanción. La evaluación OpenAI no se
  falsea cuando la decisión conjunta difiere de la inicial.
- Ocultación, cierre, eventos, marca de aplicación y aviso participan de la misma
  transacción. La notificación exige propagación MANDATORY. El cierre contextual
  no vuelve a registrar EN_REVISION después de una sanción aplicada.
- Reserva/publicación se bloquean antes de evaluaciones/contextual; ADMIN utiliza
  la misma raíz. Versiones, huellas, leases y decisiones administrativas se
  revalidan antes de sancionar. La prioridad ADMIN también considera eventos
  sobre la misma huella fuera del cierre de incidentes.
- Se mantienen guardas de aplicación y auditoría por evaluación y visibilidad;
  el índice existente impide duplicar OCULTADO/RESTAURADO para una evaluación.
  El aviso se deduplica por autor y evento OCULTADO. CERRADO no genera otro aviso.
- Ambigüedad, errores o sanción no ejecutada no cierran. La retención mantiene
  revisión ADMIN o espera de IA según el estado real. Un cierre vigente sobre la
  misma huella no se reabre por una evaluación secundaria.
- Los DTO resumen exponen ocultadoAutomaticamenteIa y cierreAutomaticoIa desde
  visibilidad y auditoría, no desde una predicción. Listado/detalle distinguen
  cierre IA, pendientes, restauraciones e históricos. Sin campos nuevos en una
  respuesta antigua, Angular no inventa origen.
- La corrección excepcional usa el endpoint existente: solo ADMIN, indicación
  explícita y versiones vigentes, tanto para cierres IA como ADMIN. La gestión
  simplificada registra un nuevo ciclo, REABIERTO y la resolución corregida en
  una transacción. Los eventos anteriores permanecen consultables. El contrato
  vigente y los controles del retiro/restauración están en
  [resolucion-admin-simplificada.md](resolucion-admin-simplificada.md).

## Defectos corregidos en esta revisión

1. Restaurar contenido oculto y retenido emitía RESTAURADO por liberación
   preventiva y otro RESTAURADO por visibilidad efectiva. Ahora, si está oculto,
   se libera la retención sin evento auxiliar: la transición de visibilidad
   registra la restauración una sola vez. Liberar solo retención sigue auditado.
2. Cerrar SIN_INFRACCION con oculto=null podía conservar oculto=true. El backend
   valida el resultado efectivo y exige restaurar la ocultación propia. Angular
   propone RESTAURAR y valida el mismo resultado, sin restauraciones implícitas
   del backend ni liberar contenidos asociados. Se evita una corrección ADMIN
   contradictoria después de reabrir un cierre IA.
3. La pestaña de evaluación llamaba «ADMIN» y «medidas administrativas» a
   cualquier resolución y mostraba retención pendiente en casos cerrados ocultos.
   Ahora usa términos neutrales y muestra «Ocultación vigente · Incidente
   resuelto» cuando corresponde, con atribución consultable en auditoría.

## Compatibilidad y riesgos pendientes

No se añaden enums persistidos, columnas, índices o tablas. Los CHECK existentes
admiten los estados y resolución usados, origen IA y actor nulo. Los índices
parciales de evaluación permiten el evento adicional CERRADO; este no reutiliza
la clave reservada para OCULTADO/RESTAURADO o EN_REVISION inicial. No se ejecutaron
migraciones y no se certificó el esquema de una instancia distinta de lo escrito
en las migraciones disponibles.

La revisión de código no sustituye una verificación funcional autorizada:
quedan sin ejecutar escenarios de rollback, concurrencia real, recuperación de
lease, cierre directo/conjunto y reapertura/restauración. No se afirma que la
JVM o el frontend desplegado hayan cargado los cambios de esta revisión.

Las consultas de procedencia agregan lecturas por incidente; no se hizo medición
de rendimiento. Varias lecturas ADMIN separadas pueden reflejar instantes
distintos hasta actualizar, aunque los escritores serialicen la transición.
Las fechas y resoluciones de históricos permanecen como se guardaron: no se
cierran retrospectivamente incidentes ocultos por IA que aún estén EN_REVISION.
«Notificación registrada» no acredita lectura por el autor ni entrega inmediata
al navegador. Una restauración propia tampoco garantiza visibilidad pública si
la publicación o el hilo permanecen ocultos, eliminados o retenidos.
