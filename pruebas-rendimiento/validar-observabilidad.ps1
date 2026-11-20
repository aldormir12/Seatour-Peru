# No ejecuta k6 run, monitor real, Docker, PostgreSQL ni HTTP.
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
$errorsFound=$null
foreach($file in @('ejecutar-k6.ps1','reportar-k6.ps1','validar-observabilidad.ps1')) {
    [Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot $file),[ref]$null,[ref]$errorsFound) | Out-Null
    if($errorsFound.Count){throw "Error de sintaxis en $file"}
}
& python -m unittest discover -s (Join-Path $PSScriptRoot 'k6/observabilidad') -p test_*.py
if($LASTEXITCODE){throw 'Fallo en pruebas offline de observabilidad'}
& python (Join-Path $PSScriptRoot 'k6/observabilidad/validar_exportacion.py')
if($LASTEXITCODE){throw 'Fallo exportando ejemplos sinteticos'}
$demo=Get-Content -Encoding UTF8 -Raw (Join-Path $PSScriptRoot '.local/k6/observabilidad-validacion/ultima.txt')
& (Join-Path $PSScriptRoot 'reportar-k6.ps1') -Directorio (Join-Path $demo 'sintetica-a')
& (Join-Path $PSScriptRoot 'reportar-k6.ps1') -Comparar @((Join-Path $demo 'sintetica-a'),(Join-Path $demo 'sintetica-b'))
Write-Host 'Validacion offline completada. Las muestras son ficticias; cero trafico HTTP y cero carga.'
