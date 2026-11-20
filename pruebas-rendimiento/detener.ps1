[CmdletBinding()]
param()
. (Join-Path $PSScriptRoot 'aislamiento.ps1')
$null = Assert-PerfConfiguration
Invoke-PerfCompose -Options @('stop') | Out-Null
Write-Host 'Entorno seatour-perf detenido. Contenedores y volumenes propios conservados.'
