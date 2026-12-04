#Requires -Version 5.1
<#
.SYNOPSIS
Actualiza backend/frontend existentes, con respaldo coordinado y rollback.
.EXAMPLE
.\deploy-seatour.ps1 -ValidarSolo
.EXAMPLE
.\deploy-seatour.ps1
#>
[CmdletBinding()]
param(
    [ValidatePattern('^[A-Za-z0-9][A-Za-z0-9.-]*$')][string]$Servidor = '144.22.189.6',
    [ValidatePattern('^[a-z_][a-z0-9_-]*$')][string]$UsuarioSsh = 'ubuntu',
    [string]$ClaveSsh = 'D:\Usuario\Descargas\ssh-key-2026-11-23.key',
    [ValidateRange(1,65535)][int]$PuertoSsh = 22,
    [ValidatePattern('^/[A-Za-z0-9_/-]+$')][string]$RutaProyectoRemota = '/home/ubuntu/seatour-release',
    [switch]$ValidarSolo
)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
function Invoke-Native {
    param([string]$Executable, [string[]]$Arguments)
    & $Executable @Arguments
    if ($LASTEXITCODE -ne 0) { throw "Falló $Executable (código $LASTEXITCODE)." }
}
function Quote-Posix {
    param([string]$Value)
    return "'" + $Value.Replace("'", "'" + '"' + "'" + '"' + "'") + "'"
}
$release = [Guid]::NewGuid().ToString('N')
$temporary = Join-Path ([IO.Path]::GetTempPath()) ('seatour-release-' + $release)
$archive = Join-Path $temporary 'fuentes.tar.gz'
$worker = Join-Path $PSScriptRoot 'deploy/production/actualizar.py'
$remoteWorker = '/tmp/seatour-update-' + $release + '.py'
$remoteArchive = '/tmp/seatour-update-' + $release + '.tar.gz'
try {
    New-Item -ItemType Directory -Path $temporary | Out-Null
    $python = @(Get-Command python -CommandType Application -ErrorAction Stop)[0].Source
    $result = @(Invoke-Native $python @((Join-Path $PSScriptRoot 'deploy/production/empaquetar.py'), '--root', $PSScriptRoot, '--output', $archive))
    $hash = [string]$result[-1]
    if ($hash -notmatch '^[a-f0-9]{64}$') { throw 'SHA256 de paquete inválido.' }
    Write-Host 'Paquete validado: fuentes actuales, galerias y SeaTour Music; inventario y hashes comprobados.'
    if ($ValidarSolo) {
        Write-Host 'Validación local correcta. No se utilizó SSH ni se modificó producción.'
        return
    }
    if ($RutaProyectoRemota -eq '/' -or $RutaProyectoRemota -match '//|/\.\.?(/|$)') { throw 'Ruta remota inválida.' }
    $key = (Resolve-Path -LiteralPath $ClaveSsh).Path
    $ssh = @(Get-Command ssh -CommandType Application -ErrorAction Stop)[0].Source
    $scp = @(Get-Command scp -CommandType Application -ErrorAction Stop)[0].Source
    $hostName = $UsuarioSsh + '@' + $Servidor
    $options = @('-i', $key, '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes', '-o', 'ConnectTimeout=15')
    $sshOptions = @('-T', '-p', [string]$PuertoSsh) + $options + @('-o', 'ServerAliveInterval=15', '-o', 'ServerAliveCountMax=3')
    $base = 'python3 ' + (Quote-Posix $remoteWorker) + ' --project ' + (Quote-Posix $RutaProyectoRemota)
    # Igual que deploy-frontend.ps1: clave externa, host conocido y sudo -n solo si ya está autorizado.
    Invoke-Native $scp (@('-P', [string]$PuertoSsh) + $options + @($worker, ($hostName + ':' + $remoteWorker)))
    Invoke-Native $ssh ($sshOptions + @($hostName, ($base + ' --check')))
    Invoke-Native $scp (@('-P', [string]$PuertoSsh) + $options + @($archive, ($hostName + ':' + $remoteArchive)))
    Write-Host 'Actualizando con respaldo y recuperación automática. El servicio se pausa durante el respaldo y arranque.'
    Invoke-Native $ssh ($sshOptions + @($hostName, ($base + ' --package ' + (Quote-Posix $remoteArchive) + ' --sha256 ' + $hash)))
} finally {
    $resolved = [IO.Path]::GetFullPath($temporary)
    $expected = [IO.Path]::GetFullPath((Join-Path ([IO.Path]::GetTempPath()) ('seatour-release-' + $release)))
    $tempRoot = [IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd('\', '/') + [IO.Path]::DirectorySeparatorChar
    if ($resolved -ne $expected -or -not $resolved.StartsWith($tempRoot, [StringComparison]::OrdinalIgnoreCase)) { throw 'Ruta temporal insegura.' }
    if (Test-Path -LiteralPath $temporary) { Remove-Item -LiteralPath $temporary -Recurse -Force }
}
