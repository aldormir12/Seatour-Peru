[CmdletBinding()]
param()
. (Join-Path $PSScriptRoot 'aislamiento.ps1')
$base = Assert-PerfConfiguration
$cases = [ordered]@{
    volumen_postgres_principal = { param($c) $c.volumes.postgres_perf.name = 'seatour_postgres_data' }
    volumen_uploads_principal = { param($c) $c.volumes.uploads_perf.name = 'seatour_uploads_data' }
    carpeta_uploads_principal = { param($c) $c.services.backend.volumes[0].type = 'bind'; $c.services.backend.volumes[0].source = '../uploads' }
    volumen_bind_disfrazado = { param($c) $c.volumes.uploads_perf | Add-Member -NotePropertyName driver_opts -NotePropertyValue @{ type='none'; device='../uploads'; o='bind' } }
    imagen_principal = { param($c) $c.services.backend.image = 'seatour-backend:latest' }
    acceso_privilegiado = { param($c) $c.services.backend | Add-Member -NotePropertyName privileged -NotePropertyValue $true }
    red_con_salida = { param($c) $c.networks.privada.internal = $false }
    red_principal = { param($c) $c.networks.privada.name = 'seatour_default' }
    backend_con_salida = { param($c) $c.services.backend.networks | Add-Member -NotePropertyName entrada -NotePropertyValue $null }
    puerto_principal = { param($c) $c.services.entrada.ports[0].published = '8088' }
    puerto_publico = { param($c) $c.services.entrada.ports[0].host_ip = '0.0.0.0' }
    base_principal = { param($c) $c.services.backend.environment.SPRING_DATASOURCE_URL = 'jdbc:postgresql://postgres:5432/seatour_db' }
    clave_openai = { param($c) $c.services.backend.environment.OPENAI_API_KEY = 'fixture-no-real-key' }
    clave_groq = { param($c) $c.services.backend.environment.GROQ_API_KEY = 'fixture-no-real-key' }
    acciones_ia = { param($c) $c.services.backend.environment.SEATOUR_IA_ACCIONES_AUTOMATICAS = 'true' }
    envio_correo = { param($c) $c.services.backend.environment.SEATOUR_CORREO_HABILITADO = 'true' }
    config_externa = { param($c) $c.services.backend.environment | Add-Member -NotePropertyName SPRING_CONFIG_IMPORT -NotePropertyValue 'file:/app/real.properties' }
    proxy_salida = { param($c) $c.services.backend.environment | Add-Member -NotePropertyName HTTPS_PROXY -NotePropertyValue 'http://proxy:3128' }
}
$results = @()
foreach ($name in $cases.Keys) {
    $copy = $base | ConvertTo-Json -Depth 30 | ConvertFrom-Json
    & $cases[$name] $copy
    $rejected = $false
    try { $null = Assert-PerfConfiguration -Configuration $copy }
    catch {
        if ($_.Exception.Message -like 'Aislamiento rechazado:*') { $rejected = $true }
        else { throw }
    }
    Assert-Perf $rejected "La prueba $name no fue rechazada."
    $results += [pscustomobject]@{ caso=$name; rechazado=$true }
}
$results | ConvertTo-Json | Set-Content (Join-Path $script:PerfLocal 'guardas.json')
Write-Host "OK: $($results.Count) configuraciones inseguras rechazadas en memoria; no se iniciaron ni modificaron servicios."
