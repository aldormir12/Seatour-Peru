# Orquestacion de validacion final. Nunca invoca k6 run, scripts de inicio/siembra ni HTTP.
[CmdletBinding()]
param([switch]$SoloOffline)
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
$syntaxErrors=$null
foreach($file in Get-ChildItem -LiteralPath $PSScriptRoot -Filter '*.ps1' -File) {
    [Management.Automation.Language.Parser]::ParseFile($file.FullName,[ref]$null,[ref]$syntaxErrors) | Out-Null
    if($syntaxErrors.Count){throw "Sintaxis PowerShell invalida: $($file.Name)"}
}
& python (Join-Path $PSScriptRoot 'k6/validacion_final.py') contratos
if($LASTEXITCODE){throw 'Contratos o metricas de los 12 recorridos incompletos'}
& (Join-Path $PSScriptRoot 'comprobar-recursos.ps1') # Informa; no modifica ni inicia carga.
& python -m unittest discover -s (Join-Path $PSScriptRoot 'datos') -p test_*.py
if($LASTEXITCODE){throw 'Fallaron tests offline del generador/protecciones'}
& (Join-Path $PSScriptRoot 'validar-k6.ps1')
& (Join-Path $PSScriptRoot 'validar-observabilidad.ps1')
if(!$SoloOffline) { & (Join-Path $PSScriptRoot 'auditar-sin-trafico.ps1') }
Write-Host 'Validacion final terminada sin ejecutar recorridos, pruebas de carga ni solicitudes HTTP. Revisar recursos y deriva de datos antes de probar manualmente.'
