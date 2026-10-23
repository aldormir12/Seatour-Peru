# Resolución ADMIN de incidentes

La gestión del incidente admite únicamente `INFRACCION_CONFIRMADA` y
`SIN_INFRACCION`. `CONTENIDO_ELIMINADO` se conserva como valor histórico de lectura;
no es una nueva decisión disponible. No hay comentario libre obligatorio ni una
selección independiente de ocultación al resolver definitivamente.

## Ocultación temporal por denuncia

Como medida previa, ADMIN dispone de «Ocultar temporalmente» solo para un incidente
ABIERTO o EN_REVISION con al menos una denuncia de usuario en el ciclo actual y
contenido actualmente público. Se reutilizan `denunciasCiclo`, `visiblePublicamente`,
ocultación, eliminación y estado preventivo del DTO existente. Casos exclusivamente
IA, objetivos retenidos/ocultos/eliminados o con publicación/hilo no visible no
ofrecen esta acción. Un origen mixto admite la medida si cumple las condiciones.

`PATCH /api/admin/experiencias/incidentes/{id}/ocultacion-temporal` recibe únicamente
`version` y `versionContenido`. El servidor exige ADMIN y repite la comprobación
de denuncias del ciclo y visibilidad real bajo el bloqueo reserva -> publicación.
Una vista antigua o un segundo envío no puede ocultar de nuevo el objetivo.

Se reutiliza la ocultación ADMIN existente, sin establecer `eliminadaEn`, aprobar
retenciones ni liberar la reserva. Se audita OCULTADO con actor y motivo fijo y
EN_REVISION explicando el carácter temporal. No se asigna resolución, no se confirma
infracción y no se genera CERRADO. El aviso existente al autor indica expresamente
que está pendiente de revisión y que no se ha confirmado una infracción. La medida
mantiene la prioridad ADMIN frente a acciones automáticas sobre la misma huella.

Después de ocultarlo desaparece la acción temporal. Permanecen las dos decisiones
definitivas: confirmar y retirar lógicamente, o descartar y permitir visibilidad
según el resto de condiciones. El endpoint de resolución definitiva no cambia.

## Confirmar infracción y retirar contenido

Se exige un motivo del catálogo existente: SPAM, ACOSO, ODIO, VIOLENCIA,
CONTENIDO_SEXUAL o FRAUDE. OTRO no permite sancionar sin un motivo concreto.
Se establece la ocultación y `eliminadaEn` del objetivo, sin borrar filas,
fotografías, evaluaciones, denuncias o evidencia. Funciona si ya estaba oculto.
Para publicaciones, el índice parcial y la consulta existentes dejan de consumir
esa reserva al establecer su eliminación lógica. Un comentario no libera la reserva.

Se cierra con infracción confirmada y medidas tomadas. El evento CERRADO de origen
ADMIN conserva actor, ciclo, motivo, evidencia, huella, versión y ocultación anterior
y nueva. Su detalle identifica expresamente el retiro lógico; no se presenta como
una ocultación nueva atribuida a IA. El autor recibe un aviso natural con el motivo
del catálogo, sin enlaces públicos al contenido retirado ni identificadores técnicos.

La notificación usa `MODERACION_RETIRADO:<evento de cierre>` y el tipo de aviso de
moderación existente. Solo se genera al aplicar un retiro lógico nuevo. No se
duplica el aviso de ocultación: el retiro se audita y notifica con el cierre. Una
ocultación anterior y este retiro son decisiones distintas. Contenido ya eliminado
no vuelve a generar aviso por repetir su confirmación.

## Descartar infracción

Cierra SIN_INFRACCION y sin medidas. Retira la ocultación propia y libera la
retención preventiva cuando el objetivo no está eliminado. La visibilidad pública
sigue dependiendo de la publicación, del hilo y de sus eliminaciones/ocultaciones.
No restaura borrados del autor ni otros borrados históricos por inferencia.

## Corrección excepcional y concurrencia

Los cierres ADMIN e IA permiten una corrección explícita con las mismas dos
decisiones. El backend exige `correccionExcepcional=true` únicamente para un cierre
existente. Registra REABIERTO en un nuevo ciclo y CERRADO con la decisión corregida
en una sola transacción; la resolución anterior permanece en auditoría.

Descartar puede revertir un retiro lógico ADMIN de este flujo solo cuando el último
cierre del ciclo lo acredita: origen ADMIN, actor, infracción confirmada, marca
interna de retiro en el detalle, misma versión y misma huella del objetivo. La
marca no es un valor aportado por el cliente. Sin esta evidencia no se deshace la
eliminación. La comprobación es conservadora para históricos y cambios posteriores.
Si la reserva ya tiene otra publicación no eliminada, la corrección devuelve 409 y
revierte la operación completa; nunca crea dos publicaciones activas.

Se conserva el orden de bloqueo reserva -> publicación y la comparación de versiones
del incidente y contenido. Un envío concurrente o repetido con versiones antiguas
devuelve conflicto. Retiro/restauración, resolución, auditoría y aviso comparten
transacción; cualquier fallo revierte todo.

## Contrato y alcance

`GestionSolicitud` recibe `version`, `versionContenido`, `resolucion`, `motivo` y
`correccionExcepcional`. Backend y Angular deben desplegarse juntos. Los valores
históricos de resolución y acciones de auditoría siguen siendo legibles; no se
requiere migración de tablas, columnas o restricciones para este cambio.

No cambia políticas, compuertas ni umbrales IA. No se ha ejecutado ninguna decisión
sobre datos existentes, restauración, migración, build o prueba. La verificación
realizada es por inspección de contratos, rutas, persistencia y flujo transaccional.
