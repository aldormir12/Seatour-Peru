# Inspecciones de Docker + SELECT. No inicia servicios, no escribe datos SQL, no envia HTTP.
[CmdletBinding()]
param()
. (Join-Path $PSScriptRoot 'aislamiento.ps1')
$null=Assert-PerfConfiguration
& (Join-Path $PSScriptRoot 'probar-guardas.ps1')
& python (Join-Path $PSScriptRoot 'k6/validacion_final.py') auditar
if($LASTEXITCODE){throw 'Auditoria de integridad/capacidad rechazada; ver .local/k6/validacion-final/auditar.json'}
Write-Host 'Auditoria sin HTTP completada. Deriva del snapshot se informa sin modificar datos.'
