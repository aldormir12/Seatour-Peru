# Simulación meteorológica integrada al modo demo

El control se encuentra junto a «Modo Demo» en el menú ADMIN. En el menú contraído,
expandir el menú para mostrarlo. No existe otro interruptor en programación ni en los detalles.
El ADMIN debe activar primero el modo demo y confirmar «¿Simular condiciones adversas?».

El periodo contiene siete fechas de `America/Lima`: hoy y los seis días siguientes,
con extremo final exclusivo a las 00:00 del octavo día. La elegibilidad se determina
por la fecha de comienzo de salidas `esDemo=true` y `PROGRAMADA`. Se evalúa su recorrido
completo, también al cruzar medianoche. El panel muestra inicio, fin inclusivo y cantidad.
El periodo permanece fijo al repetir una activación; no se extiende con cada consulta.
Al terminar el periodo no se aplican más datos ficticios ni se muestran sus avisos: el estado
se presenta como desactivado al consultar el menú existente, sin tareas programadas. Una
nueva activación confirma un nuevo periodo y retira los restos anteriores. Desactivar el
modo demo también retira esos restos.

Los datos se producen en memoria con fuente `SIMULACION_DEMO`. No se escriben pronósticos
ni se reemplaza el caché de Open-Meteo. La clasificación utiliza las bandas ya existentes.
Una salida real, no programada o fuera del periodo conserva su evaluación normal.
Las previsualizaciones ADMIN son ficticias únicamente si las nuevas salidas se crearían
como demo y su fecha está dentro del periodo. No se requieren coordenadas para inventar
el escenario ficticio; el proveedor real continúa exigiendo una zona marítima.

Al activar se generan avisos para las salidas demo compatibles existentes. Al confirmar
una creación individual, lote o modificación, `SalidasDemoModificadas` se procesa tras
el commit. Los lotes revertidos no producen avisos. Si se inicia/cancela/elimina una salida
demo o se mueve fuera del periodo, se retira su aviso simulado. No se modifica su estado
ni su asignación desde el servicio meteorológico.

El único destinatario es el ADMIN que activó el escenario. No hay avisos para OPERADOR,
clientes, correo ni push. Se reutilizan `NotificacionService`, la restricción única por
usuario y clave, los bloqueos y la navegación existente. La clave incluye el escenario,
la salida, su horario y contexto meteorológico; excluye la fecha de consulta. Un reintento
conserva la notificación y su lectura. Un cambio relevante sustituye el aviso simulado de
esa salida. El tipo exclusivo es `METEOROLOGIA_SIMULACION`; los avisos reales no se borran.

Desactivar solo la simulación borra sus avisos y conserva las salidas demo. Desactivar el
modo demo coordina esa retirada con `LimpiezaDemoService` en la misma transacción existente;
el estado meteorológico se apaga solo tras confirmar la limpieza. Se respeta el orden de
bloqueo modo demo → escenario → salidas ordenadas → destinatarios ordenados. Publicación
y retirada no se ejecutan simultáneamente. El contexto nuevo solo se publica en memoria
tras confirmar la activación, evitando mostrar un escenario cuya activación falle.

Ambos interruptores comienzan desactivados tras reiniciar. Los restos persistidos quedan
ocultos mientras no exista escenario activo y se retiran al activar/desactivar el modo demo
o al desactivar el escenario. Las consultas GET no ejecutan limpiezas ni generan avisos.
El menú reutiliza la consulta de estado ya existente; no se agrega sondeo meteorológico.
Tras guardar salidas demo se refrescan el resumen y la bandeja del ADMIN en esa sesión.
En otras sesiones la bandeja conserva su actualización al abrirla o pulsar «Actualizar avisos».

No hay una segunda implementación de validación: su antigua clase se conserva como
marcador vacío de compatibilidad del empaquetado, sin beans de sustitución ni endpoints.
No se han modificado Dockerfiles ni Compose. La funcionalidad pertenece a `src/main`.

Validación pendiente: por instrucción no se ejecutaron pruebas, builds, migraciones ni
servicios. Si falla la publicación posterior al commit, se registra el fallo sin informar
erróneamente que la salida no se guardó. No se instala una cola, vigilancia ni reintento periódico.

## Archivos de esta integración

Backend, bajo `src/main/java/com/seatour/seatour/`:

- `service/EscenarioMeteorologicoDemo.java` (nuevo).
- `service/SimulacionMeteorologicaService.java` (nuevo).
- `service/SalidasDemoModificadas.java` (nuevo).
- `service/EvaluacionMeteorologicaService.java`.
- `service/SalidaProgramadaService.java`.
- `service/LimpiezaDemoService.java`.
- `service/NotificacionService.java`.
- `controller/ModoDemoController.java`.
- `config/SecurityConfig.java`.

Angular, bajo `seatour-frontend-angular/src/app/`:

- `layouts/admin-layout/admin-layout.ts`, `.html` y `.css`.
- `services/modo-demo.service.ts`, `simulacion-meteorologica.service.ts`, `salidas.service.ts`
  y `evaluacion-meteorologica.models.ts`.
- `components/evaluacion-meteorologica/simulacion-meteorologica.ts`.
- `components/evaluacion-meteorologica/evaluacion-meteorologica.ts` y `.html`.
- `components/evaluacion-meteorologica/consulta-salida-meteorologica.ts`.
- `components/admin-salidas/admin-salidas.ts` y `.html` (retirada del control duplicado).
- `components/avisos-internos/avisos-internos.ts` y `.html`.

Compatibilidad y documentación:

- `validacion/SimulacionMeteorologicaValidacion.java` (marcador vacío).
- `validacion/README.md`.
- `docs/simulacion-meteorologica-demo.md` (este documento).
