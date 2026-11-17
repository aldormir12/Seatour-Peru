[CmdletBinding()]
param()
. (Join-Path $PSScriptRoot 'aislamiento.ps1')
$null=Assert-PerfConfiguration
& python (Join-Path $PSScriptRoot 'datos/administrar.py') verificar
if ($LASTEXITCODE) { throw 'Datos distintos del snapshot esperado; revisar salida y ciclo de vida de reservas.' }
