param(
    [ValidateRange(1, 65535)][int]$Port = 4200,
    [string]$RuntimeDirectory,
    [switch]$Docker
)

$ErrorActionPreference = 'Stop'
$projectRoot = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
if (-not $RuntimeDirectory) {
    $RuntimeDirectory = Join-Path $projectRoot $(if ($Docker) { '.seatour-docker' } else { '.seatour-local' })
}
$runtimePath = [System.IO.Path]::GetFullPath($RuntimeDirectory)
$configPath = Join-Path $runtimePath 'config'
$propertiesFile = Join-Path $configPath 'tunnel.properties'
$envFile = Join-Path $runtimePath 'public-url.env'
$stdoutFile = Join-Path $runtimePath 'cloudflared-out.log'
$stderrFile = Join-Path $runtimePath 'cloudflared-err.log'
$tunnelProcess = $null
$lock = $null
$publishedUrl = $null
$dockerStartupPending = $false
$composeArguments = @('compose', '--project-directory', $projectRoot, '-f', (Join-Path $projectRoot 'compose.yaml'),
    '--env-file', (Join-Path $projectRoot '.env'))

function Invoke-SeatourCompose([string[]]$Options) {
    & docker @composeArguments @Options
    if ($LASTEXITCODE -ne 0) { throw "Docker Compose fallo: $($Options -join ' '). Revisa el mensaje anterior." }
}

function Write-AtomicText([string]$Path, [string]$Text) {
    # Temporales fuera de config: DevTools solo observa el archivo publicado.
    $temporaryFile = Join-Path $runtimePath ([System.Guid]::NewGuid().ToString('N') + '.tmp')
    try {
        [System.IO.File]::WriteAllText($temporaryFile, $Text, [System.Text.UTF8Encoding]::new($false))
        if ([System.IO.File]::Exists($Path)) {
            [System.IO.File]::Replace($temporaryFile, $Path, $null)
        } else {
            [System.IO.File]::Move($temporaryFile, $Path)
        }
    } finally {
        if ([System.IO.File]::Exists($temporaryFile)) { [System.IO.File]::Delete($temporaryFile) }
    }
}

function Read-TunnelLog([string]$Path) {
    if (Test-Path -LiteralPath $Path) {
        return Get-Content -LiteralPath $Path -Raw -ErrorAction SilentlyContinue
    }
    return ''
}

try {
    New-Item -ItemType Directory -Path $configPath -Force | Out-Null
    # Impide que dos lanzadores publiquen dominios distintos en el mismo archivo.
    try {
        $lock = [System.IO.File]::Open((Join-Path $runtimePath 'quick-tunnel.lock'),
            [System.IO.FileMode]::OpenOrCreate, [System.IO.FileAccess]::ReadWrite, [System.IO.FileShare]::None)
    } catch {
        throw 'Ya hay otro lanzador usando esta carpeta de configuracion. Conserva su ventana o cierrala primero.'
    }
    # No reutilizar la URL de una ejecucion que haya terminado de forma abrupta.
    foreach ($path in @($propertiesFile, $envFile, $stdoutFile, $stderrFile)) {
        if (Test-Path -LiteralPath $path) { Remove-Item -LiteralPath $path -Force }
    }
    $cloudflared = (Get-Command cloudflared -CommandType Application -ErrorAction Stop).Source
    if ($Docker) {
        Get-Command docker -CommandType Application -ErrorAction Stop | Out-Null
        # Capturar la configuracion en memoria: nunca imprimirla, contiene secretos.
        $configurationJson = & docker @composeArguments config --format json
        if ($LASTEXITCODE -ne 0) { throw 'No se pudo leer Compose. Comprueba Docker Compose v2 y el archivo .env.' }
        try { $configuration = ($configurationJson -join "`n") | ConvertFrom-Json }
        catch { throw 'Compose no devolvio una configuracion JSON valida; no se inicia el despliegue.' }
        $httpPorts = @($configuration.services.frontend.ports | Where-Object { $_.target -eq 80 -and $_.protocol -eq 'tcp' })
        if ($httpPorts.Count -ne 1 -or [string]($httpPorts[0].published) -notmatch '^\d+$') {
            throw 'No se encontro un unico puerto HTTP publicado para frontend en Compose.'
        }
        $Port = [int]$httpPorts[0].published
        if ($Port -lt 1 -or $Port -gt 65535) { throw 'Puerto HTTP de Compose fuera de rango.' }
        Write-Host '[1/4] Pausando solo el backend mientras se obtiene la nueva URL publica...' -ForegroundColor Cyan
        # Evita aceptar nuevas confirmaciones con la URL anterior durante el arranque.
        # No detiene ni recrea PostgreSQL; no elimina contenedores ni volumenes.
        Invoke-SeatourCompose -Options @('stop', 'backend')
        $dockerStartupPending = $true
    } elseif (-not (Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue)) {
        throw "Inicia Angular en el puerto $Port con npm.cmd run start:tunnel antes de abrir el tunel."
    }
    $originName = if ($Docker) { 'Nginx Docker' } else { 'Angular local' }
    Write-Host "Iniciando Quick Tunnel HTTPS hacia $originName en $Port..." -ForegroundColor Cyan
    $tunnelProcess = Start-Process -FilePath $cloudflared -ArgumentList @('tunnel', '--url', "http://localhost:$Port") `
        -WindowStyle Hidden -RedirectStandardOutput $stdoutFile -RedirectStandardError $stderrFile -PassThru
    $deadline = [DateTime]::UtcNow.AddSeconds(90)
    while (-not $publishedUrl) {
        $tunnelProcess.Refresh()
        if ($tunnelProcess.HasExited) { throw "Cloudflare termino antes de publicar la URL. Revisa los logs en $runtimePath." }
        $logs = (Read-TunnelLog $stdoutFile) + "`n" + (Read-TunnelLog $stderrFile)
        $match = [regex]::Match($logs, 'https://[a-zA-Z0-9-]+\.trycloudflare\.com(?![a-zA-Z0-9.-])')
        if ($match.Success) {
            $publishedUrl = $match.Value
            break
        }
        if ([DateTime]::UtcNow -ge $deadline) { throw 'Cloudflare no publico una URL en 90 segundos. Revisa los logs locales y vuelve a iniciar el BAT.' }
        Start-Sleep -Milliseconds 500
    }
    # Archivo env independiente, utilizado por el modo Docker y disponible en local.
    # No contiene credenciales y no modifica .env ni el entorno de VS Code.
    Write-AtomicText $envFile "SEATOUR_PUBLIC_URL=$publishedUrl`n"
    # La propiedad directa evita que un SEATOUR_PUBLIC_URL antiguo heredado de .env
    # prevalezca sobre la URL vigente al resolver la propiedad del comprobante.
    Write-AtomicText $propertiesFile ("SEATOUR_PUBLIC_URL=$publishedUrl`n" +
        "seatour.reservas.url-publica=$publishedUrl`n")
    if ($Docker) {
        # Transferencia real: leer el archivo y pasar su valor al proceso Compose.
        # El entorno de este helper tiene precedencia sobre un valor viejo heredado.
        $assignment = [System.IO.File]::ReadAllText($envFile).Trim()
        if ($assignment -cmatch '^SEATOUR_PUBLIC_URL=(https://[a-zA-Z0-9-]+\.trycloudflare\.com)$') {
            $transferredUrl = $Matches[1]
        } else {
            throw 'El archivo public-url.env no coincide con el tunel vigente. No se inicia el backend.'
        }
        if ($transferredUrl -cne $publishedUrl) { throw 'La URL transferida no coincide con el tunel vigente. No se inicia el backend.' }
        $env:SEATOUR_PUBLIC_URL = $transferredUrl
        $composeArguments += @('--env-file', $envFile)
        Write-Host '[2/4] Iniciando PostgreSQL sin recrear su contenedor ni sus volumenes...' -ForegroundColor Cyan
        Invoke-SeatourCompose -Options @('up', '-d', '--no-build', '--no-recreate', '--wait', '--wait-timeout', '90', 'postgres')
        $tunnelProcess.Refresh()
        if ($tunnelProcess.HasExited) { throw 'El tunel termino antes de iniciar el backend.' }
        Write-Host '[3/4] Recreando solo el backend con SEATOUR_PUBLIC_URL vigente...' -ForegroundColor Cyan
        Invoke-SeatourCompose -Options @('up', '-d', '--no-build', '--no-deps', '--force-recreate', '--wait', '--wait-timeout', '180', 'backend')
        Write-Host '[4/4] Iniciando frontend y recargando Nginx para resolver el backend recreado...' -ForegroundColor Cyan
        Invoke-SeatourCompose -Options @('up', '-d', '--no-build', '--no-deps', '--wait', '--wait-timeout', '90', 'frontend')
        Invoke-SeatourCompose -Options @('exec', '-T', 'frontend', 'nginx', '-s', 'reload')
        $tunnelProcess.Refresh()
        if ($tunnelProcess.HasExited) { throw 'Cloudflare termino durante el arranque. Vuelve a ejecutar el BAT.' }
        $dockerStartupPending = $false
    }
    Write-Host ''
    Write-Host 'URL PUBLICA PARA EL IPHONE' -ForegroundColor Cyan
    Write-Host $publishedUrl -ForegroundColor Green
    try { Set-Clipboard -Value $publishedUrl } catch { Write-Host 'Copia manualmente la URL anterior.' }
    if ($Docker) {
        Write-Host "SeaTour Docker listo en http://localhost:$Port y en la URL HTTPS anterior."
        Write-Host "Backend recreado con la URL de $envFile. No utiliza DevTools."
        Write-Host 'PostgreSQL conserva su volumen existente y los archivos subidos usan la carpeta uploads compartida.'
        try { Start-Process -FilePath "http://localhost:$Port" }
        catch { Write-Host "Abre manualmente http://localhost:$Port en el navegador." }
    } else {
        Write-Host "Configuracion publicada: $propertiesFile"
        Write-Host 'Inicia SeaTour local - DevTools desde VS Code. No tienes que editar .env.'
        Write-Host 'Si ya usas el lanzamiento actualizado, DevTools recargara el contexto al cambiar este archivo.'
        Write-Host 'Antes de generar QR, espera el arranque completo y comprueba el origen publico en el log de Spring.'
    }
    Write-Host 'Manten esta ventana abierta. Ctrl+C cierra el tunel y retira su configuracion temporal.'
    while (-not $tunnelProcess.HasExited) {
        Start-Sleep -Seconds 1
        $tunnelProcess.Refresh()
    }
    throw 'El tunel se ha cerrado. Inicia de nuevo el BAT para obtener otra URL.'
} catch {
    Write-Host $_.Exception.Message -ForegroundColor Red
    if ($Docker -and $dockerStartupPending) {
        Write-Host 'Arranque incompleto: se mantiene el backend detenido para no emitir QR con un tunel fallido.' -ForegroundColor Yellow
    }
    exit 1
} finally {
    if ($tunnelProcess) {
        $tunnelProcess.Refresh()
        if (-not $tunnelProcess.HasExited) { Stop-Process -Id $tunnelProcess.Id -Force -ErrorAction SilentlyContinue }
    }
    if ($Docker -and $dockerStartupPending) {
        try { Invoke-SeatourCompose -Options @('stop', 'backend') }
        catch { Write-Host 'No se pudo detener el backend. Revisa Docker antes de generar comprobantes.' -ForegroundColor Red }
    }
    if ($lock) {
        # Solo el propietario del bloqueo puede retirar los archivos temporales.
        foreach ($path in @($propertiesFile, $envFile)) {
            if (Test-Path -LiteralPath $path) { Remove-Item -LiteralPath $path -Force }
        }
        $lock.Dispose()
    }
}
