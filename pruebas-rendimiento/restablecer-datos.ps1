[CmdletBinding()]
param()
. (Join-Path $PSScriptRoot 'aislamiento.ps1')
$null=Assert-PerfConfiguration
& python (Join-Path $PSScriptRoot 'datos/administrar.py') restablecer
if ($LASTEXITCODE) { throw 'Restablecimiento rechazado o fallido; revisar .local/datos.' }
