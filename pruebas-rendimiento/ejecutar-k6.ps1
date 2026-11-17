param(
    [ValidateSet('5','20','50','100','200','5,20,50,100,200')][string]$Niveles='5',
    [ValidatePattern('^[1-9][0-9]*(s|m)$')][string]$Duracion='2m',
    [ValidatePattern('^[1-9][0-9]*(s|m)$')][string]$Rampa='30s',
    [ValidateRange(0.1,120)][double]$Pausa=2,
    [ValidateRange(5,300)][int]$IntervaloMonitor=10,
    [switch]$SinMonitor,
    [Parameter(Mandatory=$true)][ValidateSet('EJECUTAR_SOLO_SEATOUR_PERF')][string]$Confirmacion
)
# SOLO MANUAL. Este es el unico archivo nuevo que ejecuta k6 run.
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot 'aislamiento.ps1')
if ((& k6 version) -notmatch '^k6(?:\.exe)? v2\.2\.0\s') {throw 'Se requiere k6 2.2.0'}
# Evitar proxies, cloud, config de usuario, overrides de host/ejecutor, salidas remotas.
$unsafe=@(Get-ChildItem Env: | Where-Object {$_.Name -match '^(K6_|HTTP_PROXY$|HTTPS_PROXY$|ALL_PROXY$|BASE_URL$|PERF_|NIVELES$|DURACION$|RAMPA$|PAUSA$)'})
if($unsafe.Count) {throw ('Quita variables heredadas antes de iniciar: '+(($unsafe.Name) -join ', '))}
Assert-PerfConfiguration | Out-Null
# Exclusividad del proceso: no compartir cuentas ni salidas entre dos ejecuciones.
New-Item -ItemType Directory -Force -Path (Join-Path $PSScriptRoot '.local/k6') | Out-Null
$lockPath=Join-Path $PSScriptRoot '.local/k6/ejecucion.lock'
try {$lock=[IO.File]::Open($lockPath,[IO.FileMode]::OpenOrCreate,[IO.FileAccess]::ReadWrite,[IO.FileShare]::None)}
catch {throw 'Ya hay una ejecucion manual usando estas cuentas'}
try {
    & (Join-Path $PSScriptRoot 'comprobar-recursos.ps1') -Exigir -Niveles $Niveles
    & python (Join-Path $PSScriptRoot 'k6/catalogo.py') --activo
    if($LASTEXITCODE){throw 'Catalogo/aislamiento rechazado'}
    $catalog=Get-Content -Encoding UTF8 -Raw (Join-Path $PSScriptRoot '.local/k6/catalogo.json') | ConvertFrom-Json
    $id=[DateTime]::UtcNow.ToString('yyyyMMddTHHmmssZ')+'-'+[Guid]::NewGuid().ToString('N').Substring(0,12)
    $directory=Join-Path $PSScriptRoot ('.local/k6/resultados/'+$id)
    New-Item -ItemType Directory -Path $directory | Out-Null
    $config=Join-Path $directory 'config-vacia.json'
    [IO.File]::WriteAllText($config,'{}')
    $hashes=[ordered]@{}
    foreach($relative in @('k6/integral.js','k6/catalogo.py','comprobar-recursos.ps1','ejecutar-k6.ps1','k6/validacion_final.py','k6/seguridad_memoria.py','k6/observabilidad/monitor.py','k6/observabilidad/reportes.py','compose.aislado.yaml','nginx-aislado.conf','aislamiento.ps1','estructura-referencia.json')) {
        $hashes[$relative]=(Get-FileHash -Algorithm SHA256 -LiteralPath (Join-Path $PSScriptRoot $relative)).Hash.ToLowerInvariant()
    }
    $images=[ordered]@{}
    foreach($name in @('seatour-perf-backend-1','seatour-perf-postgres-1','seatour-perf-entrada-1')) {
        $images[$name]=(Invoke-PerfDocker -DockerArguments @('container','inspect','--format','{{.Image}}',$name)) -join ''
    }
    $metadata=[ordered]@{
        schema_version=1;proyecto='seatour-perf';id=$id;inicio_utc=[DateTime]::UtcNow.ToString('o');fin_utc=$null
        configuracion=[ordered]@{niveles=@($Niveles.Split(',') | ForEach-Object {[int]$_});duracion=$Duracion;rampa=$Rampa;pausa_s=$Pausa;monitor_intervalo_s=$IntervaloMonitor;monitor_habilitado=(!$SinMonitor);guarda_memoria_habilitada=$true;ram_minima_gib=$(if($Niveles -eq '5'){1.5}else{3});destino='http://127.0.0.1:18080'}
        dataset=$catalog.dataset;hashes=$hashes;imagenes=$images;commit=((& git -C $PSScriptRoot rev-parse HEAD) -join '')
        k6_version=((& k6 version) -join '');k6_exit_code=$null;monitor_estado='no_iniciado';validacion_sintetica=$false
    }
    $manifestPath=Join-Path $directory 'ejecucion.json'
    $encoding=[Text.UTF8Encoding]::new($false)
    [IO.File]::WriteAllText($manifestPath,($metadata | ConvertTo-Json -Depth 12),$encoding)
    $monitor=$null;$reportCode=0;$started=[Diagnostics.Stopwatch]::StartNew()
    try {
        if(!$SinMonitor) {
            $durationSeconds=[int]$Duracion.Substring(0,$Duracion.Length-1)*(1+59*[int]$Duracion.EndsWith('m'))
            $rampSeconds=[int]$Rampa.Substring(0,$Rampa.Length-1)*(1+59*[int]$Rampa.EndsWith('m'))
            $monitorLimit=($durationSeconds+$rampSeconds)*$Niveles.Split(',').Count+$rampSeconds+240
            $monitorScript=Join-Path $PSScriptRoot 'k6/observabilidad/monitor.py'
            $monitor=Start-Process -FilePath (Get-Command python).Source -ArgumentList @('-u',('"'+$monitorScript+'"'),'--directorio',('"'+$directory+'"'),'--intervalo',$IntervaloMonitor,'--padre',$PID,'--max-segundos',$monitorLimit) -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $directory 'monitor-stdout.log') -RedirectStandardError (Join-Path $directory 'monitor-stderr.log')
            $readyDeadline=[DateTime]::UtcNow.AddSeconds(45)
            while(!(Test-Path -LiteralPath (Join-Path $directory 'monitor-listo.json'))) {
                if($monitor.HasExited -or [DateTime]::UtcNow -gt $readyDeadline){throw 'Monitor no disponible; no se inicia k6. Revisa monitor-stderr.log.'}
                Start-Sleep -Milliseconds 200
            }
            $metadata.monitor_estado='iniciado'
        } else {$metadata.monitor_estado='deshabilitado_expresamente'}
        Push-Location $directory
        try {
            $env:PERF_CONFIRMACION=$Confirmacion
            $env:PERF_DATASET=$catalog.dataset
            $env:NIVELES=$Niveles; $env:DURACION=$Duracion; $env:RAMPA=$Rampa
            $env:PAUSA=$Pausa.ToString([Globalization.CultureInfo]::InvariantCulture)
            $metadata['k6_invocado_utc']=[DateTime]::UtcNow.ToString('o')
            [IO.File]::WriteAllText($manifestPath,($metadata | ConvertTo-Json -Depth 12),$encoding)
            $k6Clock=[Diagnostics.Stopwatch]::StartNew()
            & python (Join-Path $PSScriptRoot 'k6/seguridad_memoria.py') --niveles $Niveles --evidencia (Join-Path $directory 'seguridad-memoria.jsonl') -- (Get-Command k6).Source run --config $config --no-color --out 'json=metricas.json' (Join-Path $PSScriptRoot 'k6/integral.js')
            $metadata.k6_exit_code=$LASTEXITCODE
            $k6Clock.Stop();$metadata['duracion_k6_s']=$k6Clock.Elapsed.TotalSeconds
            $metadata['k6_finalizado_utc']=[DateTime]::UtcNow.ToString('o')
        } finally {
            Pop-Location
            foreach($name in @('PERF_CONFIRMACION','PERF_DATASET','NIVELES','DURACION','RAMPA','PAUSA')) {Remove-Item -LiteralPath "Env:$name" -ErrorAction SilentlyContinue}
        }
    } finally {
        if($null -ne $monitor) {
            [IO.File]::WriteAllText((Join-Path $directory 'monitor-stop'),'stop')
            if(!$monitor.WaitForExit(30000)) {
                $monitor.Kill();$monitor.WaitForExit();$metadata.monitor_estado='forzado_tras_timeout'
            } elseif($monitor.ExitCode -eq 0) {$metadata.monitor_estado='finalizado'}
            else {$metadata.monitor_estado='fallido'}
            $monitor.Dispose()
        }
        $started.Stop();$metadata.fin_utc=[DateTime]::UtcNow.ToString('o');$metadata['duracion_real_s']=$started.Elapsed.TotalSeconds
        [IO.File]::WriteAllText($manifestPath,($metadata | ConvertTo-Json -Depth 12),$encoding)
        & python (Join-Path $PSScriptRoot 'k6/observabilidad/reportes.py') generar $directory
        $reportCode=$LASTEXITCODE
        if($reportCode){Write-Warning "No se pudo generar HTML; se conservan los archivos fuente en $directory"}
    }
    Write-Host "Resultados y reporte HTML: $directory"
    if($metadata.k6_exit_code -ne 0){throw "k6 termino con codigo $($metadata.k6_exit_code); el reporte conserva el estado real."}
    if($reportCode){throw 'La exportacion del reporte fallo; regenera desde los JSON conservados.'}
} finally {$lock.Dispose()}
