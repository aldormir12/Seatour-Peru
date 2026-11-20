Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$script:PerfRoot = $PSScriptRoot
$script:PerfRepo = Split-Path -Parent $PSScriptRoot
$script:PerfLocal = Join-Path $PSScriptRoot '.local'
$script:PerfEnv = Join-Path $script:PerfLocal 'aislado.env'
$script:PerfCompose = @('compose', '--project-directory', $PSScriptRoot, '--env-file', $script:PerfEnv,
    '--project-name', 'seatour-perf', '--file', (Join-Path $PSScriptRoot 'compose.aislado.yaml'))

function Assert-Perf([bool]$Condition, [string]$Message) {
    if (!$Condition) { throw "Aislamiento rechazado: $Message" }
}

function Invoke-PerfDocker {
    param([string[]]$DockerArguments)
    $previous = $ErrorActionPreference
    try {
        $ErrorActionPreference = 'Continue'
        $lines = @(& docker @DockerArguments 2>&1)
        $exitCode = $LASTEXITCODE
    } finally { $ErrorActionPreference = $previous }
    if ($exitCode -ne 0) {
        # No volcar config/env: pueden contener secretos. Errores operativos van a disco local.
        if ($DockerArguments -notcontains 'config') {
            $lines | ForEach-Object { $_.ToString() } | Set-Content (Join-Path $script:PerfLocal 'docker-error.log')
        }
        throw "Docker fallo (codigo $exitCode). Revisa .local/docker-error.log si existe; no contiene una copia de config."
    }
    $lines | ForEach-Object { $_.ToString() }
}

function Invoke-PerfCompose {
    param([string[]]$Options)
    Invoke-PerfDocker -DockerArguments ($script:PerfCompose + $Options)
}

function New-PerfSecret {
    $bytes = New-Object byte[] 48
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
    [Convert]::ToBase64String($bytes)
}

function Initialize-PerfSecrets {
    New-Item -ItemType Directory -Force -Path $script:PerfLocal | Out-Null
    if (!(Test-Path -LiteralPath $script:PerfEnv)) {
        # CreateNew impide reemplazar credenciales de un entorno existente.
        $text = "PERF_DB_PASSWORD=$(New-PerfSecret)`nPERF_JWT_SECRET=$(New-PerfSecret)`n"
        $stream = [IO.File]::Open($script:PerfEnv, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write)
        try {
            $bytes = [Text.Encoding]::UTF8.GetBytes($text)
            $stream.Write($bytes, 0, $bytes.Length)
        } finally { $stream.Dispose() }
    }
}

function Get-PerfObjectValue($Object, [string]$Name) {
    $property = $Object.PSObject.Properties[$Name]
    if ($null -ne $property) { return $property.Value }
    return $null
}

function Assert-PerfOwnedResources {
    # Rechazar recursos preexistentes ajenos antes de permitir que Compose los adopte.
    foreach ($kind in @('volume', 'network')) {
        $names = @('seatour_perf_postgres_data', 'seatour_perf_uploads_data')
        if ($kind -eq 'network') { $names = @('seatour_perf_private','seatour_perf_ingress') }
        $existing = @(Invoke-PerfDocker -DockerArguments @($kind, 'ls', '--format', '{{.Name}}'))
        foreach ($name in $names) {
            if ($existing -contains $name) {
                $resource = @((Invoke-PerfDocker -DockerArguments @($kind, 'inspect', $name) | Out-String | ConvertFrom-Json))[0]
                Assert-Perf ($resource.Labels.'com.seatour.environment' -eq 'performance-isolated') "$kind $name no pertenece a rendimiento."
                Assert-Perf ($resource.Labels.'com.docker.compose.project' -eq 'seatour-perf') "$kind $name pertenece a otro proyecto."
                if ($kind -eq 'volume') {
                    Assert-Perf ($resource.Driver -eq 'local') 'Driver de volumen preexistente no autorizado.'
                    Assert-Perf ($null -eq $resource.Options -or @($resource.Options.PSObject.Properties).Count -eq 0) 'Volumen preexistente con opciones bind/NFS no permitido.'
                }
                if ($kind -eq 'network') {
                    Assert-Perf ($resource.Driver -eq 'bridge' -and !$resource.EnableIPv6) 'Driver o IPv6 de red existente incorrecto.'
                    Assert-Perf ([bool]$resource.Internal -eq ($name -eq 'seatour_perf_private')) 'Aislamiento de red existente incorrecto.'
                    foreach ($member in $resource.Containers.PSObject.Properties) {
                        $allowedMembers = @('seatour-perf-entrada-1')
                        if ($name -eq 'seatour_perf_private') { $allowedMembers += @('seatour-perf-backend-1','seatour-perf-postgres-1') }
                        Assert-Perf ($member.Value.Name -in $allowedMembers) 'Hay otro contenedor conectado a la red de rendimiento.'
                    }
                }
            }
        }
    }
    $containers = @(Invoke-PerfDocker -DockerArguments @('ps', '-a', '--format', '{{.Names}}'))
    foreach ($name in @('seatour-perf-backend-1', 'seatour-perf-postgres-1','seatour-perf-entrada-1')) {
        if ($containers -contains $name) {
            $container = @((Invoke-PerfDocker -DockerArguments @('inspect', $name) | Out-String | ConvertFrom-Json))[0]
            Assert-Perf ($container.Config.Labels.'com.docker.compose.project' -eq 'seatour-perf') "$name pertenece a otro proyecto."
            Assert-Perf ($container.Config.Labels.'com.seatour.environment' -eq 'performance-isolated') "$name no tiene la etiqueta aislada."
            $expectedMounts = 1
            if ($name -eq 'seatour-perf-postgres-1') { $expectedMounts = 2 }
            Assert-Perf (@($container.Mounts).Count -eq $expectedMounts) "$name tiene montajes adicionales."
            foreach ($mount in $container.Mounts) {
                if ($mount.Type -eq 'bind') {
                    $file = 'estructura.sql'; $target = '/docker-entrypoint-initdb.d/00-seatour-schema.sql'
                    if ($name -eq 'seatour-perf-entrada-1') { $file = 'nginx-aislado.conf'; $target = '/etc/nginx/nginx.conf' }
                    Assert-Perf ($name -ne 'seatour-perf-backend-1' -and !$mount.RW -and $mount.Destination -eq $target -and
                        [IO.Path]::GetFullPath($mount.Source) -eq [IO.Path]::GetFullPath((Join-Path $script:PerfRoot $file))) "$name tiene un bind mount no autorizado."
                    continue
                }
                $expected = 'seatour_perf_uploads_data'
                if ($name -eq 'seatour-perf-postgres-1') { $expected = 'seatour_perf_postgres_data' }
                Assert-Perf ($name -ne 'seatour-perf-entrada-1' -and $mount.Type -eq 'volume' -and $mount.Name -eq $expected) "$name comparte un almacen no autorizado."
            }
            $networks = 'seatour_perf_private'
            if ($name -eq 'seatour-perf-entrada-1') { $networks = 'seatour_perf_ingress,seatour_perf_private' }
            Assert-Perf (($container.NetworkSettings.Networks.PSObject.Properties.Name | Sort-Object) -join ',' -eq $networks) "$name tiene otra red conectada."
        }
    }
}

function Assert-PerfConfiguration {
    param([object]$Configuration)
    $c = $Configuration
    if ($null -eq $c) {
        Assert-Perf (Test-Path -LiteralPath $script:PerfEnv) 'Falta .local/aislado.env; ejecuta iniciar.ps1.'
        foreach ($name in @('PERF_DB_PASSWORD', 'PERF_JWT_SECRET')) {
            Assert-Perf ([string]::IsNullOrEmpty([Environment]::GetEnvironmentVariable($name))) "Quita $name del entorno de PowerShell; las credenciales deben proceder del archivo aislado."
        }
        $c = Invoke-PerfCompose -Options @('config', '--format', 'json') | Out-String | ConvertFrom-Json
    }
    Assert-Perf ($c.name -eq 'seatour-perf') 'Proyecto incorrecto.'
    Assert-Perf ((@($c.services.PSObject.Properties.Name | Sort-Object) -join ',') -eq 'backend,entrada,postgres') 'Servicios inesperados.'
    Assert-Perf ((@($c.volumes.PSObject.Properties.Name | Sort-Object) -join ',') -eq 'postgres_perf,uploads_perf') 'Volumenes inesperados.'
    foreach ($key in @('postgres_perf', 'uploads_perf')) {
        $volume = $c.volumes.$key
        $expected = 'seatour_perf_postgres_data'
        if ($key -eq 'uploads_perf') { $expected = 'seatour_perf_uploads_data' }
        Assert-Perf ($volume.name -eq $expected) 'Referencia a un volumen no aislado.'
        Assert-Perf (!(Get-PerfObjectValue $volume 'external')) 'No se permiten volumenes externos.'
        Assert-Perf ($volume.labels.'com.seatour.environment' -eq 'performance-isolated') 'Etiqueta de volumen incorrecta.'
        Assert-Perf (@($volume.PSObject.Properties.Name | Where-Object { $_ -notin @('name','labels') }).Count -eq 0) 'Opciones de volumen no autorizadas (bind/driver).'
    }
    Assert-Perf (($c.networks.PSObject.Properties.Name | Sort-Object) -join ',' -eq 'entrada,privada') 'Redes adicionales.'
    Assert-Perf ($c.networks.privada.name -eq 'seatour_perf_private' -and $c.networks.privada.internal -eq $true) 'Red sin aislamiento de salida.'
    Assert-Perf ($c.networks.privada.driver -eq 'bridge') 'Driver de red incorrecto.'
    Assert-Perf (!(Get-PerfObjectValue $c.networks.privada 'external')) 'Red externa no permitida.'
    Assert-Perf (!(Get-PerfObjectValue $c.networks.privada 'enable_ipv6')) 'IPv6 debe estar desactivado.'
    Assert-Perf ($c.networks.entrada.name -eq 'seatour_perf_ingress' -and $c.networks.entrada.driver -eq 'bridge') 'Red de entrada no aislada.'
    Assert-Perf (!(Get-PerfObjectValue $c.networks.entrada 'internal') -and !(Get-PerfObjectValue $c.networks.entrada 'external')) 'Red de entrada incorrecta.'
    foreach ($network in @('privada','entrada')) {
        Assert-Perf (@($c.networks.$network.PSObject.Properties.Name | Where-Object { $_ -notin @('name','driver','internal','enable_ipv6','labels','ipam') }).Count -eq 0) 'Opciones de red adicionales no autorizadas.'
        $ipam = Get-PerfObjectValue $c.networks.$network 'ipam'
        Assert-Perf ($null -eq $ipam -or @($ipam.PSObject.Properties).Count -eq 0) 'IPAM personalizado no autorizado.'
    }
    $reference = Get-Content -Raw (Join-Path $script:PerfRoot 'estructura-referencia.json') | ConvertFrom-Json
    foreach ($file in @('estructura.sql','nginx-aislado.conf','estructura-firma.sql')) {
        $expected = $reference.sha256
        if ($file -eq 'nginx-aislado.conf') { $expected = $reference.nginx_sha256 }
        if ($file -eq 'estructura-firma.sql') { $expected = $reference.firma_sql_sha256 }
        Assert-Perf ((Get-FileHash -Algorithm SHA256 -LiteralPath (Join-Path $script:PerfRoot $file)).Hash -eq $expected) "Integridad de $file distinta de la referencia revisada."
    }
    $backend = $c.services.backend
    Assert-Perf ($backend.image -eq 'seatour-perf-backend:local') 'La imagen del backend no es propia.'
    Assert-Perf ([IO.Path]::GetFullPath($backend.build.context) -eq [IO.Path]::GetFullPath($script:PerfRepo)) 'Contexto de build incorrecto.'
    Assert-Perf ($backend.build.dockerfile -eq 'Dockerfile') 'Debe usarse el Dockerfile funcional principal.'
    Assert-Perf ($c.services.postgres.image -eq 'postgres:17-alpine') 'Version PostgreSQL distinta de la principal.'
    Assert-Perf ($c.services.entrada.image -eq 'nginx:stable-alpine') 'Imagen de entrada incorrecta.'
    foreach ($name in @('backend', 'postgres','entrada')) {
        $service = $c.services.$name
        $networks = 'privada'
        if ($name -eq 'entrada') { $networks = 'entrada,privada' }
        Assert-Perf (($service.networks.PSObject.Properties.Name | Sort-Object) -join ',' -eq $networks) "$name tiene otra red."
        foreach ($option in @('network_mode','pid','ipc','privileged','cap_add','devices','volumes_from','entrypoint','command','env_file','container_name','extra_hosts','configs','secrets','extends')) {
            $optionProperty = $service.PSObject.Properties[$option]
            Assert-Perf ($null -eq $optionProperty -or $null -eq $optionProperty.Value) "$name contiene una opcion no autorizada: $option."
        }
        $expectedMounts = 1
        if ($name -eq 'postgres') { $expectedMounts = 2 }
        Assert-Perf (@($service.volumes).Count -eq $expectedMounts) "$name tiene montajes adicionales."
        foreach ($mount in $service.volumes) {
            if ($mount.type -eq 'bind') {
                $file = 'estructura.sql'; $target = '/docker-entrypoint-initdb.d/00-seatour-schema.sql'
                if ($name -eq 'entrada') { $file = 'nginx-aislado.conf'; $target = '/etc/nginx/nginx.conf' }
                Assert-Perf ($name -ne 'backend' -and $mount.read_only -and $mount.target -eq $target -and
                    [IO.Path]::GetFullPath($mount.source) -eq [IO.Path]::GetFullPath((Join-Path $script:PerfRoot $file))) "$name monta un archivo no autorizado."
            } else {
                $source = 'uploads_perf'; $target = '/app/uploads'
                if ($name -eq 'postgres') { $source = 'postgres_perf'; $target = '/var/lib/postgresql/data' }
                Assert-Perf ($name -ne 'entrada' -and $mount.type -eq 'volume' -and $mount.source -eq $source -and $mount.target -eq $target) "$name usa un almacenamiento no autorizado."
            }
        }
        if ($name -ne 'entrada') {
            Assert-Perf (!(Get-PerfObjectValue $service 'ports')) "$name no debe publicar puertos desde la red privada."
        } else {
            Assert-Perf (@($service.ports).Count -eq 2) 'Puertos adicionales en entrada.'
            foreach ($binding in $service.ports) {
                Assert-Perf ($binding.host_ip -eq '127.0.0.1' -and
                    (($binding.published -eq '18080' -and $binding.target -eq 80) -or
                     ($binding.published -eq '15432' -and $binding.target -eq 5432))) 'Puerto de entrada no aislado.'
            }
            Assert-Perf (!(Get-PerfObjectValue $service 'environment')) 'No se permiten variables ni credenciales en la entrada.'
        }
    }
    $e = $backend.environment
    $expectedEnv = @{
        SPRING_DATASOURCE_URL='jdbc:postgresql://postgres:5432/seatour_perf_db'; SPRING_DATASOURCE_USERNAME='seatour_perf_user';
        SEATOUR_JWT_ISSUER='seatour-perf'; SERVER_PORT='8080'; SERVER_FORWARD_HEADERS_STRATEGY='framework';
        SEATOUR_PUBLIC_URL='http://localhost:18080'; SEATOUR_CORS_ALLOWED_ORIGIN_PATTERNS='http://localhost:18080,http://127.0.0.1:18080';
        SEATOUR_IMAGENES_DIRECTORIO='/app/uploads/tours'; SEATOUR_EMBARCACIONES_IMAGENES_DIRECTORIO='/app/uploads/embarcaciones';
        SEATOUR_EXPERIENCIAS_IMAGENES_DIRECTORIO='/app/uploads/experiencias'; OPENAI_API_KEY=''; GROQ_API_KEY='';
        SEATOUR_IA_HABILITADA='false'; SEATOUR_IA_ACCIONES_AUTOMATICAS='false'; SEATOUR_IA_POLITICA_REVISADA='false';
        SEATOUR_GROQ_CONTEXTUAL_HABILITADO='false'; SEATOUR_CORREO_HABILITADO='false'; SEATOUR_CORREO_REMITENTE='';
        SEATOUR_SMTP_HOST='localhost'; SEATOUR_SMTP_USUARIO=''; SEATOUR_SMTP_PASSWORD=''; LIVEKIT_URL=''; LIVEKIT_API_KEY=''; LIVEKIT_API_SECRET=''
    }
    foreach ($key in $expectedEnv.Keys) {
        Assert-Perf ($e.PSObject.Properties[$key] -and [string]$e.$key -ceq $expectedEnv[$key]) "Variable no aislada: $key."
    }
    $allowed = @($expectedEnv.Keys) + @('SPRING_DATASOURCE_PASSWORD','SEATOUR_JWT_SECRET')
    Assert-Perf (@($e.PSObject.Properties.Name | Where-Object { $_ -notin $allowed }).Count -eq 0) 'Variables adicionales en backend (incluye proxies y ajustes JVM).'
    foreach ($key in @('SPRING_DATASOURCE_PASSWORD','SEATOUR_JWT_SECRET')) {
        Assert-Perf ([string]$e.$key -match '^[A-Za-z0-9+/]{64}$') "Credencial aislada invalida: $key."
    }
    Assert-Perf ($e.SPRING_DATASOURCE_PASSWORD -cne $e.SEATOUR_JWT_SECRET) 'Las dos credenciales aisladas deben ser distintas.'
    $pg = $c.services.postgres.environment
    Assert-Perf (($pg.PSObject.Properties.Name | Sort-Object) -join ',' -eq 'POSTGRES_DB,POSTGRES_PASSWORD,POSTGRES_USER') 'Variables inesperadas de PostgreSQL.'
    Assert-Perf ($pg.POSTGRES_DB -eq 'seatour_perf_db' -and $pg.POSTGRES_USER -eq 'seatour_perf_user') 'Base o usuario no aislados.'
    Assert-Perf ($pg.POSTGRES_PASSWORD -ceq $e.SPRING_DATASOURCE_PASSWORD) 'Credenciales PostgreSQL inconsistentes.'
    # Comparar con secretos efectivos del principal solo en memoria, sin leer su .env.
    $allNames = @(Invoke-PerfDocker -DockerArguments @('ps','-a','--format','{{.Names}}'))
    if ($allNames -contains 'seatour-backend-1') {
        $main = @((Invoke-PerfDocker -DockerArguments @('inspect','seatour-backend-1') | Out-String | ConvertFrom-Json))[0]
        foreach ($entry in $main.Config.Env) {
            if ($entry -match '^(SPRING_DATASOURCE_PASSWORD|SEATOUR_JWT_SECRET)=(.+)$') {
                Assert-Perf ($e.SPRING_DATASOURCE_PASSWORD -cne $Matches[2] -and $e.SEATOUR_JWT_SECRET -cne $Matches[2]) 'Una credencial coincide con SeaTour principal.'
            }
        }
    }
    Assert-PerfOwnedResources
    return $c
}
