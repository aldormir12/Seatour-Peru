# Observabilidad y reportes locales de SeaTour Perú

La suite conserva sus recorridos, autenticación, controles de cupos, limpieza y guardas de aislamiento. En `integral.js` solo se añadieron P90 al resumen y el tag de nombre de check. No se añadieron servicios, contenedores, dependencias Python ni conexiones externas. Todo funciona con Python estándar, PowerShell, Docker CLI y k6 2.2.0 existentes.

## Uso manual

Los comandos de ejecución generan carga **solo cuando el equipo los invoque**. El monitor y los reportes están integrados en `ejecutar-k6.ps1`; no hace falta iniciar otro servicio:

```powershell
.\pruebas-rendimiento\ejecutar-k6.ps1 -Niveles 5 -Duracion 2m -Rampa 30s `
  -Pausa 2 -IntervaloMonitor 10 -Confirmacion EJECUTAR_SOLO_SEATOUR_PERF
```

`-IntervaloMonitor` admite 5–300 segundos; por defecto 10. Para reducir aún más la frecuencia, usar 20 o 30 y mantenerla igual al comparar pruebas. Para una comparación explícita del coste del monitor puede usarse `-SinMonitor`: queda registrado y el informe no presenta métricas de recursos inexistentes. No equivale a la configuración con monitor.

El wrapper mantiene todas las guardas previas, el bloqueo exclusivo de ejecución, el destino fijo y el rechazo de proxies/configuración externa. El recolector comprueba adicionalmente las identidades del entorno y fija los IDs de los tres contenedores `seatour-perf`; no se reasigna a otros si se recrean durante la captura. Si el monitor no llega a estar listo, no se inicia k6. Al terminar, se solicita su cierre; solo puede forzarse la terminación del proceso hijo del recolector, nunca un servicio Docker. También tiene plazo máximo derivado del plan y detecta la desaparición del proceso PowerShell padre para evitar un monitor huérfano.

## Archivos automáticos por ejecución

Carpeta: `.local/k6/resultados/<fechaUTC>-<id>/`, ignorada por Git.

| Archivo | Contenido |
|---|---|
| `ejecucion.json` | Fecha UTC inicial/final, niveles, duración de meseta/rampa, pausa, intervalo, monitor habilitado, destino, dataset, versión k6, commit, hashes de suite/configuración y IDs de imágenes; código real de salida y estado del monitor |
| `metricas.json` | JSON Lines nativo de k6, con muestras y etiquetas; se conserva el nombre de salida existente |
| `resumen-seatour-perf.json` | Resumen nativo k6 con media, mediana, P90, P95, P99, máximo y umbrales |
| `recursos.jsonl` | Muestras de Windows, Docker y PostgreSQL; errores de recopilación se registran sin volcar credenciales |
| `reporte.json` | Datos normalizados, cobertura, escenarios/recorridos, percentiles, recursos y contadores diferenciales |
| `reporte.html` | Informe autónomo, tablas y gráfico SVG de CPU/RAM; se abre como archivo, sin servidor, JavaScript, CDN ni Internet |
| `monitor-listo.json`, `monitor-*.log`, `monitor-stop` | Identidad del recolector, diagnóstico y señal de cierre |

`duracion_k6_s` mide la invocación k6 completa, incluyendo su inicialización, setup y resumen. `duracion_real_s` incluye también preparación/cierre del monitor. `observed_http_window_s` es la distancia entre primera y última muestra HTTP/check disponible. No son medidas intercambiables. Los archivos no incluyen contraseñas, tokens ni un volcado del entorno.

Se intenta generar el informe en `finally`, incluso con salida k6 fallida o ejecución interrumpida de forma normal. Se conserva el código de k6 y se señala el estado parcial; un fallo de umbral no se convierte en éxito. Cerrar forzadamente PowerShell o apagar el equipo puede impedir el informe final: los archivos disponibles permiten regenerarlo.

## Métricas y límites de interpretación

- HTTP: latencia media, P90/P95/P99, solicitudes/segundo, errores según `http_req_failed`, estados HTTP ≥400 y estado 0 por fallos de transporte. Los errores según expectativas de k6 y los códigos HTTP se muestran por separado.
- Checks: cantidad, proporción de aprobados y nombres de checks fallidos cuando la etiqueta existe. Archivos históricos sin nombre se presentan como `sin_nombre`.
- Dimensiones: global, escenario nativo `integral` y cada tag `recorrido`. Los doce recorridos existentes no se presentan como doce executors independientes. Se conservan los percentiles de `recorrido_ms` y umbrales en la sección de resumen nativo.
- Se priorizan los percentiles exactos del resumen nativo k6. Para dimensiones sin submétrica nativa o informes parciales se utiliza un histograma logarítmico con interpolación, límite superior de error relativo del 1% para valores ≥0.001 ms; el origen aparece en cada fila. No se promedian percentiles entre ejecuciones. Los contadores, sumas y medias del flujo no usan muestreo aleatorio.
- RPS por grupo: solicitudes del grupo divididas por la ventana HTTP total observada de la ejecución. Incluye rampas y pausas; no es RPS de pico ni RPS durante el tiempo exclusivo del recorrido. Ausencia de muestras se muestra como tal, no como cero latencia o cero errores.
- Niveles: se separan rampas, mesetas y bajada/gracia según el plan. La alineación parte de la primera muestra HTTP/check, no de una señal exacta del cambio de VUs; es aproximada y puede desfasarse por el primer login o buffering. El RPS de meseta divide por la duración configurada: con interrupción no representa la tasa de una meseta completa. Para comparaciones precisas por nivel conviene ejecutar cada nivel por separado con el mismo plan.

## Monitoreo de recursos

| Fuente | Métricas | Alcance |
|---|---|---|
| Windows | CPU global, RAM física usada/total y porcentaje | Toda la laptop, incluidos Docker Desktop, k6, otras aplicaciones y cualquier servicio ya existente. La primera muestra CPU no tiene delta y puede ser nula. Validado el acceso a los contadores Windows sin tráfico de red |
| Docker `stats --no-stream` | CPU, RAM utilizada/límite, porcentajes, PIDs, red y E/S de bloques reportadas por CLI; picos de CPU/RAM/PIDs | Solo backend, PostgreSQL e ingreso aislados, por ID fijado al inicio. CPU puede superar 100% por múltiples núcleos; no comparar directamente con CPU global Windows. RAM CLI en Linux descuenta caché según Docker |
| PostgreSQL 17 | Conexiones y límite, sesiones activas, esperas de bloqueo, locks no concedidos; commits, rollbacks, deadlocks, bloques leídos/cacheados, temporales, filas, tamaño de BD y tiempos de E/S disponibles | Solo `seatour_perf_db`, consultas de estadísticas dentro de `BEGIN READ ONLY`, timeout SQL de 2 s. No se leen filas de negocio ni texto de consultas de usuarios |

Se calculan deltas entre primera y última muestra PostgreSQL, commits/rollbacks por segundo y ratio de aciertos de buffer **del intervalo**, no desde el arranque. Un reinicio de estadísticas o descenso de contadores invalida esos deltas y se señala. Los datos incorporan actividad del scheduler y del propio monitor; la consulta activa se excluye del conteo `active`, pero la conexión y sus transacciones siguen afectando las estadísticas. Las ventanas de muestreo de recursos y HTTP son diferentes y no deben equipararse.

No se activa `pg_stat_statements`, `track_io_timing`, logging SQL, extensiones ni configuración nueva. Si `track_io_timing` está desactivado, los tiempos de E/S no permiten inferir la latencia real de disco. No se miden heap/GC JVM, consultas individuales, latencia de proveedores ni medios LiveKit. Se mantiene la cobertura funcional descrita en `K6.md`.

## Consumo para una laptop de 12 GB

Un proceso Python adicional durante la captura, sin agentes residentes ni bases de series temporales. Después de salir k6, otro proceso Python procesa `metricas.json` línea por línea y genera el informe; no carga el archivo completo en RAM. El histograma limita la cardinalidad y el gráfico retiene como máximo unas 600 muestras mediante decimación. Los JSONL originales conservan las muestras completas.

No se añadieron límites de CPU/RAM ni cambios a PostgreSQL/JVM/Compose, para conservar la configuración de rendimiento. El muestreo tiene coste y puede perder picos entre intervalos: comparar siempre con el mismo intervalo y anotar la carga de otras aplicaciones. El JSON nativo k6 puede ocupar cientos de MB o más según RPS/duración: comprobar espacio y archivar o eliminar únicamente resultados antiguos cuando ya se hayan analizado; no hay borrado automático de datos o resultados.

## Regeneración y comparación sin tráfico

Estos comandos solo leen archivos y escriben reportes locales; no lanzan k6, Docker, SQL ni HTTP:

```powershell
# Sustituir FECHA-ID por una carpeta existente.
.\pruebas-rendimiento\reportar-k6.ps1 `
  -Directorio '.\pruebas-rendimiento\.local\k6\resultados\FECHA-ID'

.\pruebas-rendimiento\reportar-k6.ps1 -Comparar @(
  '.\pruebas-rendimiento\.local\k6\resultados\FECHA-ID-A',
  '.\pruebas-rendimiento\.local\k6\resultados\FECHA-ID-B'
)
```

La comparación crea HTML/JSON en `.local/k6/comparaciones/<fecha>-<id>/`. La primera ejecución es la referencia. Muestra deltas P95/RPS, media/P90/P95/P99 por escenario/recorrido, checks, errores y picos de recursos. Advierte diferencias en dataset, plan, pausa/intervalo, hashes, imágenes, commit y versión k6; no declara una regresión estadísticamente significativa. Los resultados parciales o sintéticos quedan marcados. Mantener igual dataset, plan, estado inicial, versión e infraestructura para comparaciones reproducibles; repetir manualmente las pruebas y considerar dispersión, calentamiento y crecimiento de datos.

## Validación realizada sin carga

```powershell
.\pruebas-rendimiento\validar-observabilidad.ps1
.\pruebas-rendimiento\validar-k6.ps1
```

Diez pruebas offline de agregación, percentiles, dimensiones, datos incompletos, reset de estadísticas, comparación, escape HTML, unidades Docker, límites de ruta y consulta PostgreSQL de solo lectura con llamadas simuladas. Análisis sintáctico de scripts PowerShell. La exportación se ejercita con dos archivos de muestras **ficticias**, genera HTML/JSON por ejecución y una comparación, claramente rotulados como validación. Su última ubicación queda en `.local/k6/observabilidad-validacion/ultima.txt`.

La suite k6 sigue pasando seis planes con `k6 inspect` y `k6 archive` en 2.2.0 y el rechazo de destino principal. Se verificaron también los contadores de CPU/RAM de Windows con dos lecturas del sistema operativo. **No se ejecutó `k6 run`, no se inició el recolector contra Docker/PostgreSQL ni se envió tráfico HTTP.** El arranque real del monitor y la toma de estadísticas PostgreSQL quedan para la ejecución manual del equipo.

Referencias oficiales: [resumen personalizado k6](https://grafana.com/docs/k6/latest/results-output/end-of-test/custom-summary/), [Docker stats](https://docs.docker.com/reference/cli/docker/container/stats/), [estadísticas PostgreSQL 17](https://www.postgresql.org/docs/17/monitoring-stats.html).

En este equipo la politica de ejecucion predeterminada bloquea la invocacion directa de PS1. La validacion se ejecuto con permiso solo para ese proceso, sin cambiar politicas persistentes:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\pruebas-rendimiento\validar-observabilidad.ps1
```

Para usar los otros comandos desde una terminal con esa restriccion, iniciar una sesion `powershell -NoProfile -ExecutionPolicy Bypass` y ejecutar alli los ejemplos. No se modifica la politica del sistema.
