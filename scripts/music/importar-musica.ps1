#Requires -Version 5.1
[CmdletBinding()]
param(
    [ValidatePattern('^[A-Za-z0-9][A-Za-z0-9.-]*$')][string]$Servidor = '144.22.189.6',
    [ValidatePattern('^[a-z_][a-z0-9_-]*$')][string]$UsuarioSsh = 'ubuntu',
    [string]$ClaveSsh = 'D:\Usuario\Descargas\ssh-key-2026-11-23.key',
    [ValidateRange(1,65535)][int]$PuertoSsh = 22,
    [ValidatePattern('^/[A-Za-z0-9_/-]+$')][string]$RutaProyectoRemota = '/home/ubuntu/seatour-release',
    [ValidatePattern('^[a-z0-9][a-z0-9_-]*$')][string]$ProyectoCompose = 'seatour-production',
    [switch]$ConciliarSolo,
    [switch]$PrepararSolo
)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$python = @(Get-Command python -CommandType Application -ErrorAction Stop)[0].Source
$arguments = @((Join-Path $PSScriptRoot 'importar.py'), '--root',
    [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..')), '--server', $Servidor,
    '--user', $UsuarioSsh, '--key', $ClaveSsh, '--port', [string]$PuertoSsh,
    '--remote-root', $RutaProyectoRemota, '--project', $ProyectoCompose)
if ($PrepararSolo -and $ConciliarSolo) { throw 'PrepararSolo y ConciliarSolo son modos independientes.' }
if ($ConciliarSolo) { $arguments += '--plan-only' }
if ($PrepararSolo) { $arguments += '--prepare-only' }
& $python @arguments
if ($LASTEXITCODE -ne 0) { throw 'Importacion incompleta. Revisa el informe; los archivos pendientes se conservan.' }
