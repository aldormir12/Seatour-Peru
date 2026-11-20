# Guía breve de ejecución manual · SeaTour Perú

**No comenzar con los recursos actuales:** la última lectura encontró aproximadamente 1.03 GiB de RAM libre y 1.67 GiB de disco libre. Liberar espacio y cerrar aplicaciones innecesarias; no borrar volúmenes ni datos SeaTour. La guía no se ejecutó durante la validación. Las únicas ejecuciones k6 autorizadas son las que el equipo decida lanzar manualmente.

## 1. Sesión, recursos e inicio

Abrir PowerShell en la raíz del repositorio. Si PS1 está bloqueado, abrir una sesión nueva con permiso solo para ese proceso:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass
```

En esa sesión:

```powershell
$ErrorActionPreference = 'Stop'
.\pruebas-rendimiento\comprobar-recursos.ps1 -Exigir -Niveles 5
.\pruebas-rendimiento\iniciar.ps1
```

El perfil inicial se comprueba con `-Niveles 5`: exige 1.5 GiB de RAM disponible. Para 20/50/100/200 VUs o la secuencia completa se conservan los 3 GiB; pasar el nivel correspondiente al comprobador. Sin `-Niveles`, el comprobador conserva el criterio de 3 GiB. Todos los perfiles exigen 10 GiB de disco libre y CPU base <75% en una muestra breve. Son mínimos orientativos, no garantía de que 200 VUs quepan en la laptop. No cambiar los límites PostgreSQL/JVM/Docker entre pruebas. El espacio del VHD Docker debe comprobarse además en Docker Desktop: la medida del disco de Windows no lo sustituye. El Docker observado dispone de unos 5.45 GiB de RAM y 16 CPU lógicas.

`iniciar.ps1` construye/inicia solo `seatour-perf` y realiza comprobaciones HTTP y de salida externa. Esas comprobaciones NO se ejecutaron en esta validación. `auditar-sin-trafico.ps1` inspecciona contenedores, configuración, credenciales sin mostrarlas, redes, SQL de solo lectura y hashes de archivos; no llama al backend ni a proveedores.

## 2. Preparar/restablecer datos antes de cada nivel

Definir una vez esta función en la misma sesión. No ejecuta nada hasta invocarla:

```powershell
function Preparar-Ronda {
    .\pruebas-rendimiento\comprobar-recursos.ps1 -Exigir -Niveles 5
    $base = [DateTime]::UtcNow.ToString('o')
    .\pruebas-rendimiento\preparar-datos.ps1 -Perfil pequeno -Semilla 20261026 -InstanteBase $base -Reemplazar
    .\pruebas-rendimiento\verificar-datos.ps1
    .\pruebas-rendimiento\auditar-sin-trafico.ps1
    .\pruebas-rendimiento\comprobar-recursos.ps1 -Exigir -Niveles 5
}
function Ultimo-Informe {
    (Get-ChildItem -LiteralPath '.\pruebas-rendimiento\.local\k6\resultados' -Directory |
        Where-Object { Test-Path -LiteralPath (Join-Path $_.FullName 'reporte.html') } |
        Sort-Object CreationTimeUtc -Descending | Select-Object -First 1).FullName
}
```

`Preparar-Ronda` respalda y reemplaza **solo los datos/archivos perf**, reinicia únicamente sus servicios y realiza los smoke checks funcionales de siembra. No reutiliza PostgreSQL/uploads principales. Mantiene semilla y forma del dataset, renovando su reloj; cada ejecución registra el instante y dataset efectivo.

Existe también `restablecer-datos.ps1` para reproducir exactamente el último lote, incluido su instante antiguo. **No usarlo como renovación temporal:** las reservas pendientes vencen en 15 minutos y una restauración antigua puede expirar inmediatamente. La función anterior es el restablecimiento recomendado entre niveles con reloj fresco. Si se necesita una restauración exacta y su referencia sigue siendo válida:

```powershell
.\pruebas-rendimiento\restablecer-datos.ps1
.\pruebas-rendimiento\verificar-datos.ps1
```

El verificador estricto puede rechazar cambios legítimos del scheduler respecto del snapshot; no ignorarlo para comparar pruebas. Renovar el lote con `Preparar-Ronda` y verificar inmediatamente. El perfil pequeño ya tiene cuentas y recursos para la configuración de 200 VUs: no hace falta empezar con mediano/grande.

## 3. Niveles: ejecutar UN bloque cada vez

**Los siguientes comandos generan carga. No pegarlos ni ejecutarlos en conjunto.** Si falla cualquier preparación, no continuar. Después de cada nivel abrir el informe, esperar recuperación y volver a comprobar recursos. No ejecutar otra prueba ni restablecer datos mientras esté activo k6.

```powershell
Preparar-Ronda
.\pruebas-rendimiento\ejecutar-k6.ps1 -Niveles 5 -Duracion 2m -Rampa 30s -Pausa 2 -IntervaloMonitor 10 -Confirmacion EJECUTAR_SOLO_SEATOUR_PERF
$r5 = Ultimo-Informe
```

Solo después de revisar 5 VUs:

```powershell
Preparar-Ronda
.\pruebas-rendimiento\ejecutar-k6.ps1 -Niveles 20 -Duracion 2m -Rampa 30s -Pausa 2 -IntervaloMonitor 10 -Confirmacion EJECUTAR_SOLO_SEATOUR_PERF
$r20 = Ultimo-Informe
```

Solo después de revisar 20 VUs:

```powershell
Preparar-Ronda
.\pruebas-rendimiento\ejecutar-k6.ps1 -Niveles 50 -Duracion 2m -Rampa 30s -Pausa 2 -IntervaloMonitor 10 -Confirmacion EJECUTAR_SOLO_SEATOUR_PERF
$r50 = Ultimo-Informe
```

100 y 200 son escalones opcionales, condicionados a los recursos y resultados anteriores:

```powershell
Preparar-Ronda
.\pruebas-rendimiento\ejecutar-k6.ps1 -Niveles 100 -Duracion 2m -Rampa 30s -Pausa 2 -IntervaloMonitor 10 -Confirmacion EJECUTAR_SOLO_SEATOUR_PERF
$r100 = Ultimo-Informe
```

```powershell
Preparar-Ronda
.\pruebas-rendimiento\ejecutar-k6.ps1 -Niveles 200 -Duracion 2m -Rampa 30s -Pausa 2 -IntervaloMonitor 10 -Confirmacion EJECUTAR_SOLO_SEATOUR_PERF
$r200 = Ultimo-Informe
```

Cada nivel dura nominalmente 3 minutos (subida, meseta y bajada), más inicialización y gracia. Esperar al menos 30 segundos y hasta que CPU/RAM vuelvan al nivel basal. No aumentar carga con presión de memoria, paginación intensa, poco disco, CPU/RAM próximas al 90%, errores >1%, timeouts, fallos de limpieza o reporte parcial. No es necesario alcanzar 200 VUs si los escalones previos ya agotan la laptop. Conservar la misma pausa, duración e intervalo al comparar; las escrituras y el scheduler generan crecimiento real en el dataset aislado.

## 4. Informes y comparación, sin tráfico

Después de cualquier nivel:

```powershell
$r = Ultimo-Informe
Invoke-Item -LiteralPath (Join-Path $r 'reporte.html')
Get-Content -Encoding UTF8 -Raw (Join-Path $r 'ejecucion.json') | ConvertFrom-Json
Get-Content -Encoding UTF8 -Raw (Join-Path $r 'reporte.json') | ConvertFrom-Json
.\pruebas-rendimiento\reportar-k6.ps1 -Directorio $r
```

Se conservan además `metricas.json`, `resumen-seatour-perf.json` y `recursos.jsonl`. Para comparar las dos primeras pruebas ya realizadas:

```powershell
.\pruebas-rendimiento\reportar-k6.ps1 -Comparar @($r5, $r20)
```

La consola devuelve la carpeta HTML/JSON en `.local/k6/comparaciones`. Los doce recorridos están etiquetados dentro del escenario nativo `integral`; comparar por `recorrido` y revisar muestras/omisiones. Los reportes advierten diferencias de dataset/reloj/configuración y señalan aproximaciones de percentiles y resultados parciales. Las muestras de `.local/k6/observabilidad-validacion` son **ficticias**, nunca resultados de rendimiento.

## 5. Detener y repetir validación sin carga

```powershell
.\pruebas-rendimiento\detener.ps1
```

Conserva contenedores y volúmenes propios. No usar `down -v`, no borrar volúmenes y no ejecutar comandos contra el Compose principal.

Para repetir solo validación técnica sin iniciar servicios ni enviar HTTP:

```powershell
.\pruebas-rendimiento\validar-final.ps1 -SoloOffline
# Con seatour-perf ya activo, añade inspección Docker/SQL de solo lectura:
.\pruebas-rendimiento\validar-final.ps1
```

El validador informa recursos insuficientes, pero no los confunde con fallos de integridad ni inicia carga. La puerta previa para la ejecución manual es `comprobar-recursos.ps1 -Exigir -Niveles 5`.


## Proteccion automatica de memoria

`ejecutar-k6.ps1` usa 5 VUs por defecto y exige automaticamente RAM, disco y
CPU antes de preparar la ejecucion. Inmediatamente antes de crear k6 se vuelve
a comprobar memoria. La infraestructura y el dataset deben estar ya preparados:
la RAM disponible de Windows descuenta lo que ya consumen Docker, backend,
PostgreSQL y otras aplicaciones; no se suma otra vez el heap ni toda la RAM de
Docker al presupuesto incremental.

Para 5 VUs se reserva un presupuesto inicial de 1.5 GiB: 512 MiB para el proceso
k6 y sus salidas JSON, 256 MiB para Python/observabilidad y 768 MiB de margen
para el host y crecimiento de servicios. Es una estimacion conservadora, no una
medicion por VU ni garantia de capacidad: no se ha ejecutado carga para calibrarla.
El dataset pequeno es suficiente para este perfil. No se cambian recorridos,
pausas, JVM ni limites de infraestructura. Niveles superiores conservan 3 GiB.

Se rechaza el inicio con uso fisico o compromiso de Windows >=90%, o menos de
512 MiB de compromiso disponible. Durante k6 una guarda independiente comprueba
cada 2 segundos: detiene exclusivamente su proceso hijo si quedan menos de
512 MiB de RAM, uso fisico o compromiso >=95%, menos de 256 MiB de compromiso
disponible, o si no puede leer memoria. Esta guarda sigue activa con `-SinMonitor`;
el monitor habitual de Windows/Docker/PostgreSQL se conserva por defecto.
El intervalo de 2 segundos no garantiza anticipar picos instantaneos.

La guarda escribe `seguridad-memoria.jsonl` y devuelve codigo 86 ante riesgo;
termina el hijo, espera hasta 10 segundos y fuerza su cierre si fuera necesario.
Los archivos parciales y el codigo de salida quedan disponibles para el reporte.
Una interrupcion por seguridad puede omitir teardown: revisar/restablecer el
lote aislado antes de repetir. No se detienen ni reconfiguran servicios Docker.
