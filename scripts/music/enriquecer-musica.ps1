#Requires -Version 5.1
[CmdletBinding()]
param(
    [string]$Informe,
    [string]$UserAgent = 'SeaTourMusic/1.1 (https://github.com/aldormir12/Seatour-Peru)'
)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$python = @(Get-Command python -CommandType Application -ErrorAction Stop)[0].Source
$arguments = @((Join-Path $PSScriptRoot 'enriquecer.py'), '--root',
    [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..')), '--user-agent', $UserAgent)
if ($Informe) { $arguments += @('--informe', $Informe) }
& $python @arguments
if ($LASTEXITCODE -ne 0) { throw 'No se pudo generar el informe de enriquecimiento.' }
