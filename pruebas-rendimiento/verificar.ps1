[CmdletBinding()]
param()
. (Join-Path $PSScriptRoot 'aislamiento.ps1')
$c = Assert-PerfConfiguration
foreach ($service in @('backend','postgres','entrada')) {
    $name = "seatour-perf-$service-1"
    $container = @((Invoke-PerfDocker -DockerArguments @('inspect',$name) | Out-String | ConvertFrom-Json))[0]
    Assert-Perf ($container.State.Running -and $container.State.Health.Status -eq 'healthy') "$name no esta saludable."
    # Contrastar variables y puertos reales, no solo el YAML.
    $runtime = @{}
    foreach ($entry in $container.Config.Env) { $key,$value = $entry -split '=',2; $runtime[$key] = $value }
    $expectedEnvironment = Get-PerfObjectValue $c.services.$service 'environment'
    if ($null -ne $expectedEnvironment) {
        foreach ($property in $expectedEnvironment.PSObject.Properties) {
            Assert-Perf ($runtime.ContainsKey($property.Name) -and $runtime[$property.Name] -ceq [string]$property.Value) "Variable efectiva distinta: $($property.Name)."
        }
    }
    foreach ($key in @('HTTP_PROXY','HTTPS_PROXY','ALL_PROXY','http_proxy','https_proxy','all_proxy','JAVA_TOOL_OPTIONS','JDK_JAVA_OPTIONS','SPRING_APPLICATION_JSON','SPRING_CONFIG_IMPORT')) {
        Assert-Perf (!$runtime.ContainsKey($key) -or [string]::IsNullOrEmpty($runtime[$key])) "Variable adicional peligrosa en imagen: $key."
    }
    if ($service -ne 'entrada') {
        Assert-Perf (@($container.HostConfig.PortBindings.PSObject.Properties).Count -eq 0) 'Puerto publicado directamente desde servicio privado.'
    } else {
        Assert-Perf (($container.HostConfig.PortBindings.PSObject.Properties.Name | Sort-Object) -join ',' -eq '5432/tcp,80/tcp') 'Puertos efectivos adicionales.'
        foreach ($key in @('80/tcp','5432/tcp')) {
            $hostPort = '18080'; if ($key -eq '5432/tcp') { $hostPort = '15432' }
            foreach ($binding in $container.HostConfig.PortBindings.$key) {
                Assert-Perf ($binding.HostIp -eq '127.0.0.1' -and $binding.HostPort -eq $hostPort) 'Puerto efectivo no aislado.'
            }
        }
    }
}
$identity = Invoke-PerfDocker -DockerArguments @('exec','seatour-perf-postgres-1','psql','-U','seatour_perf_user','-d','seatour_perf_db','-At','-c','SELECT current_database(),current_user;')
Assert-Perf (($identity -join '') -eq 'seatour_perf_db|seatour_perf_user') 'Identidad PostgreSQL incorrecta.'
$reference = Get-Content -Raw (Join-Path $PSScriptRoot 'estructura-referencia.json') | ConvertFrom-Json
$schemaQuery = Get-Content -Raw (Join-Path $PSScriptRoot 'estructura-firma.sql')
$schemaHash = Invoke-PerfDocker -DockerArguments @('exec','seatour-perf-postgres-1','psql','-U','seatour_perf_user','-d','seatour_perf_db','-At','-c',$schemaQuery)
Assert-Perf (($schemaHash -join '') -eq $reference.firma_estructura) 'El esquema aislado difiere de la referencia: tablas, columnas, indices o restricciones.'
$response = Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:18080/api/tours' -TimeoutSec 10
Assert-Perf ($response.StatusCode -eq 200) 'La API no responde.'
$null = $response.Content | ConvertFrom-Json
# Tres escrituras minimas de infraestructura, sin altas de datos funcionales.
Invoke-PerfDocker -DockerArguments @('exec','seatour-perf-backend-1','sh','-c',
    'set -eu; for d in tours embarcaciones experiencias; do mkdir -p /app/uploads/$d; p=/app/uploads/$d/.perf-write-check-$$; (umask 077; : > "$p"); rm "$p"; done') | Out-Null
# No invocar APIs de modelos: solo una sonda HTTPS sin credenciales a una IP publica.
# curl 7 = sin conexion; 28 = timeout. Cualquier respuesta/TLS alcanzable es fallo.
$previous = $ErrorActionPreference
try {
    $ErrorActionPreference = 'Continue'
    $null = & docker exec seatour-perf-backend-1 curl --noproxy '*' --silent --insecure --head --connect-timeout 2 --max-time 3 https://1.1.1.1 2>&1
    $egressCode = $LASTEXITCODE
} finally { $ErrorActionPreference = $previous }
Assert-Perf ($egressCode -in @(7,28)) "La sonda externa no acredita bloqueo (codigo $egressCode)."
$result = [ordered]@{
    fecha = (Get-Date).ToString('o'); proyecto = 'seatour-perf'; api = 'http://127.0.0.1:18080';
    postgres = '127.0.0.1:15432/seatour_perf_db'; servicios_saludables = 3;
    volumenes = @('seatour_perf_postgres_data','seatour_perf_uploads_data'); red = 'seatour_perf_private';
    salida_externa_bloqueada = $true; codigo_sonda_curl = $egressCode; escritura_archivos = '3/3';
    ia_y_servicios_facturables = 'desactivados y sin credenciales'; carga_ejecutada = $false;
    entrada = 'Nginx de destinos fijos; solo backend y PostgreSQL estan en la red privada sin salida'
    firma_estructura = ($schemaHash -join ''); indices = $reference.indices; restricciones = $reference.restricciones
}
$result | ConvertTo-Json | Set-Content (Join-Path $script:PerfLocal 'verificacion.json')
Write-Host 'OK: API y PostgreSQL saludables, recursos propios, IA desactivada, salida externa bloqueada, escritura 3/3.'
