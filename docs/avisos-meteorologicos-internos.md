# Avisos meteorológicos internos por acción explícita

## Flujo y destinatarios

La consulta ordinaria `GET /api/salidas/{id}/evaluacion-meteorologica` y la
previsualización administrativa siguen siendo de lectura. Consultar o actualizar
mediante sus botones ordinarios no registra avisos.

En una salida guardada se puede abrir «Actualización con avisos internos (opcional)»,
consultar los destinatarios y pulsar explícitamente «Actualizar y generar avisos
internos». Esta acción usa:

```text
GET  /api/salidas/{id}/evaluacion-meteorologica/destinatarios
POST /api/salidas/{id}/evaluacion-meteorologica/actualizar-con-avisos
Body: { "administradorResponsableId": ID }
```

Ambas rutas requieren ADMIN u OPERADOR. OPERADOR únicamente puede actuar sobre sus
salidas asignadas, reutilizando `SalidaProgramadaService.buscarPropia`. Las cuentas
y roles se verifican en el filtro JWT vigente y de nuevo para publicar.

El modelo existente no registra un administrador creador o responsable de la salida.
Este bloque no inventa esa relación ni altera el esquema:

- Si actúa ADMIN, ese mismo administrador es responsable del aviso; no puede
  suplantar otro administrador mediante el cuerpo del POST.
- Si actúa OPERADOR, selecciona explícitamente un administrador activo. Si solo
  existe uno, se muestra preseleccionado; con varios debe elegir uno.
- El operador destinatario se obtiene siempre de la asignación de la salida en el
  servidor, nunca de un identificador enviado por el navegador. Si no hay operador
  asignado, solo recibe el administrador. Un destinatario asignado inactivo o con rol
  cambiado impide publicar y se informa del conflicto, sin publicar parcialmente.
- No se enumeran correos ni otros datos personales: el selector recibe ID, nombre y rol.
- Nunca se dirige un aviso a CLIENTE, ni se envían correos o mensajes externos.

La responsabilidad elegida corresponde a esta acción y sus avisos; no establece
una nueva asignación permanente sobre la salida.

## Relevancia y datos utilizados

Se reutilizan `EvaluacionMeteorologicaService`, sus perfiles y su contrato; no hay
otra integración meteorológica ni umbrales adicionales. Se publica únicamente si:

- La salida real está PROGRAMADA o EN_CURSO; se excluyen demostraciones, canceladas
  y finalizadas. Los estados solo se leen, nunca se modifican.
- El recorrido tiene cobertura COMPLETO, todas sus horas completas y consulta vigente.
- La clasificación es MENOS_FAVORABLE y el evaluador identifica alguna medición
  como FUERA_REFERENCIA_FAVORABLE.

Se conservan la duración completa, medianoche, zona y actividad que ya evalúa el
servicio. Datos incompletos, ausentes o vencidos no generan advertencias ni cierran
episodios anteriores como si demostraran una recuperación. No se confirma un riesgo
de seguridad marítima: el aviso indica condiciones orientativas menos favorables.

El mensaje contiene tour, fecha/hora local, zona, variables fuera de referencia,
valores y unidades, referencia aplicada, fecha de consulta y alcance informativo.
El destino de navegación se deriva del ID interno de salida, sin aceptar URLs externas.

## Deduplicación, cambios y concurrencia

Se reutilizan `NotificacionService.generar`, la clave única por destinatario y los
bloqueos de usuarios en orden ascendente de ID. No se crean tablas ni columnas.

Una huella SHA-256 identifica el contexto de salida (tour, horario, duración, zona,
actividad, perfil y referencias efectivas) y el conjunto ordenado de variables
fuera de referencia. La clave activa es `METEOROLOGIA_ADVERSA:salidaId:huella`.
No incluye el solicitante, la fecha de descarga ni los valores puntuales: consultar
otra vez o fluctuar dentro de la misma banda no produce avisos nuevos. La lectura
del aviso tampoco reinicia la deduplicación. Un nuevo operador o administrador
destinatario puede recibir su primer aviso del episodio sin duplicar el de otros.

Un cambio relevante de contexto o conjunto de variables cierra las claves de los
episodios anteriores y abre el nuevo. Una actualización manual completa y vigente
con clasificación ORIENTATIVA_IDEAL u ORIENTATIVA_FAVORABLE también cierra el episodio,
sin enviar mensajes de recuperación. Si posteriormente reaparece la misma condición,
se puede generar un nuevo aviso.

El cierre añade `:HISTORICO:notificacionId` a la clave interna anterior. Solo actualiza
esa clave mediante un UPDATE condicional: preserva ID, contenido, fecha, destinatario
y estado de lectura, incluso ante lecturas concurrentes. No elimina avisos ni marca
avisos como leídos. Un fallo revierte tanto los cierres como las nuevas publicaciones.

La consulta a proveedores se realiza antes de los bloqueos de publicación. Después,
una transacción corta refresca y bloquea la fila de salida, revalida propiedad y
contexto y bloquea los destinatarios en orden de ID. No escribe campos de la salida.
Si el horario, tour, duración, zona o actividad cambió durante la consulta se devuelve
409 sin avisos. Una asignación nueva se toma del servidor; un operador que dejó de
tener la salida pierde acceso. La restricción única y el bloqueo de salida serializan
las acciones simultáneas y los reintentos. Todo el envío interno es atómico.

## Interfaz y navegación

- El componente meteorológico compartido contiene la acción explícita y el selector
  de administrador. Evita solicitudes duplicadas mientras está publicando, sin
  deshabilitar acciones operativas de la salida.
- La acción POST no se comparte ni reintenta automáticamente. Un resultado incierto
  permite reintentar manualmente y queda protegido por deduplicación.
- Las cabeceras de ADMIN y OPERADOR incorporan una bandeja compacta `AvisosInternos`
  sobre `NotificacionesService`: contador, listado paginado, lectura y enlace al detalle.
  El contador se consulta al montar la vista, al abrir/actualizar y tras una acción
  local que genere avisos. No hay intervalos, supervisión o sondeo nuevo; otros
  destinatarios ven los avisos al abrir o actualizar su bandeja.
- Antes de navegar se comprueba el acceso a la salida. Si el operador ya no la tiene
  asignada, el detalle no se abre; conserva la posibilidad de marcar el aviso leído.
- OPERADOR navega a su detalle existente `/app/operador/mis-salidas/:id`.
- ADMIN navega a `/app/admin/salidas?salidaMeteorologica=:id`, que abre un detalle
  meteorológico de solo lectura independiente del modal de programación. El listado
  añade el acceso «Clima y avisos». No se modifica ningún guardado o reprogramación.
- Abrir estos detalles no consulta automáticamente el pronóstico: se conserva la
  acción de consultar bajo demanda para las salidas guardadas. Las previsualizaciones
  anteriores no registran avisos ni adquieren efectos secundarios.

Los avisos nunca impiden guardar, iniciar, completar o cancelar salidas. No se
modifican reservas, cupos, programación, reprogramación, criterios de Intelligence,
Docker o infraestructura. No se agregan tareas programadas. Los SQL pendientes
anteriores siguen intactos y sin ejecutar.

## Archivos de este bloque

Backend (`src/main/java/com/seatour/seatour/`):

- Nuevos: `dto/AvisoMeteorologico.java`, `service/AvisoMeteorologicoService.java`,
  `controller/AvisoMeteorologicoController.java`.
- Modificados: `config/SecurityConfig.java`, `model/Notificacion.java`,
  `repository/NotificacionRepository.java`.

Angular (`seatour-frontend-angular/src/app/`):

- `services/salidas.service.ts`, `services/evaluacion-meteorologica.models.ts`.
- `components/evaluacion-meteorologica/evaluacion-meteorologica.ts` y `.html`.
- Nuevo `components/evaluacion-meteorologica/consulta-salida-meteorologica.ts`.
- Nuevos `components/avisos-internos/avisos-internos.ts` y `.html`.
- `components/admin-salidas/admin-salidas.ts` y `.html` (importación y acceso de lectura).
- `layouts/admin-layout/admin-layout.ts` y `.html`.
- `layouts/operator-layout/operator-layout.ts`.

También este documento. No se ejecutaron pruebas, builds, migraciones ni servicios.
