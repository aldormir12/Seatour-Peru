# Cierre tras bloqueo automático efectivo

Esta actualización sustituye el comportamiento anterior que conservaba
EN_REVISION después de una ocultación automática. No afecta incidentes históricos.

La auditoría común de ocultación, compartida por OpenAI y OpenAI + Groq, cierra
el incidente solo después de una transición efectiva de visible a oculto por IA.
Usa `IncidenteExperiencia.cerrar`, `CERRADO` e `INFRACCION_CONFIRMADA`, con
medidasTomadas=true, huella y versión revisadas y fecha de cierre. Si faltaba el
incidente, lo crea para vincular la sanción. No se añade ningún enum, tabla o
migración: la atribución está en el evento CERRADO de origen IA, sin actor ADMIN,
con el motivo grave concreto y la evaluación inicial asociada. En la ruta
conjunta el motivo incluye ambos IDs y política.

Ocultación, evento OCULTADO, cierre, evento CERRADO, marcador de aplicación y
notificación comparten la transacción existente y el bloqueo raíz. Un fallo
revierte el conjunto. La notificación sigue vinculada al evento OCULTADO y no
se emite una segunda por el cierre. Las guardas existentes de visibilidad,
aplicación y auditoría evitan repetir la sanción y el cierre. La finalización
contextual no registra EN_REVISION cuando la sanción se ejecutó.

Los cierres IA no se identifican como decisiones ADMIN por el mero estado
CERRADO. Se comprueba su origen en el ciclo actual, conservando el tratamiento
anterior para cierres históricos sin ese evento IA y la prioridad de cualquier
decisión ADMIN sobre la misma huella. La gestión y restauración ADMIN existentes
se mantienen. El detalle usa el rótulo neutral «Resolución del incidente».

REVISION, fallos, cuotas, retención, evidencia no concordante, compuertas
desactivadas y cualquier bloqueo no ejecutado siguen sin resolver automáticamente
el incidente. Las decisiones originales de ambos proveedores no se alteran.
La UI sigue diferenciando ocultación IA de gestión pendiente por el estado real:
los nuevos cierres dejan de aparecer como pendientes.

No se cambiaron modelos, umbrales, sanciones ni datos existentes. No se
reprocesaron históricos, no se ejecutaron builds, pruebas o inferencias.
Validación estática de rutas, transacción, contratos y restricciones de índices
documentadas en las migraciones existentes.

## Integración de auditoría, aviso y corrección ADMIN

La auditoría comprueba que la visibilidad efectiva coincida con la transición
registrada, que una sanción IA tenga evaluación y ningún actor ADMIN, y que esa
evaluación no tenga ya un evento OCULTADO. Una inconsistencia provoca rollback;
no se retorna éxito dejando una ocultación sin auditoría o sin cierre.
Las guardas previas de aplicación siguen evitando repetir el flujo.

Los eventos OCULTADO y CERRADO conservan fechas, huella, versión, evaluación
OpenAI y origen IA. El motivo OpenAI incluye ID, modelo y política; el conjunto
incluye IDs OpenAI/Groq y política. El cierre identifica explícitamente la
sanción de ocultación y el ID del evento OCULTADO. Ambos eventos tienen distinta
función y solo se generan una vez por sanción efectiva. Si se requiere nuevo
ciclo sobre contenido modificado, su reapertura se audita antes de la ocultación.

El autor recibe únicamente el aviso existente de OCULTADO, con motivo legible.
El evento CERRADO no genera un segundo aviso. La clave por evento, bloqueo del
usuario y restricción única existentes mantienen la deduplicación. Fallar el
aviso también revierte ocultación, cierre y eventos en la misma transacción.

El DTO expone `cierreAutomaticoIa` calculado desde auditoría, no desde una predicción.
La gestión simplificada permite corregir excepcionalmente cierres IA y ADMIN con
versiones vigentes y una indicación explícita. Registra REABIERTO y la nueva
resolución CERRADO en un ciclo nuevo, dentro de la misma transacción. No exige
comentario libre. Confirmar exige motivo de catálogo y retiro lógico; descartar
respeta las demás condiciones de visibilidad. Las decisiones administrativas
prevalecen sobre nuevos intentos IA. Véase el contrato vigente y las restricciones
de restauración en [resolucion-admin-simplificada.md](resolucion-admin-simplificada.md).

Las consultas históricas conservan eventos y ciclos anteriores; no hay backfill,
modificación de registros existentes ni cambios de esquema. El indicador nuevo
es opcional en Angular para compatibilidad con respuestas anteriores. Validación
estática solamente, sin builds, pruebas, inferencias ni operaciones sobre datos.
