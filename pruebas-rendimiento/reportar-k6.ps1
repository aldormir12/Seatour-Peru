[CmdletBinding(DefaultParameterSetName='Generar')]
param(
    [Parameter(Mandatory=$true,ParameterSetName='Generar')][string]$Directorio,
    [Parameter(Mandatory=$true,ParameterSetName='Comparar')][ValidateCount(2,30)][string[]]$Comparar
)
# Solo procesa archivos existentes. No invoca k6, Docker, SQL ni HTTP.
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
$root=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '.local/k6'))+[IO.Path]::DirectorySeparatorChar
function Assert-ReportPath([string]$Value) {
    $full=[IO.Path]::GetFullPath($Value)
    if(!$full.StartsWith($root,[StringComparison]::OrdinalIgnoreCase)){throw 'Usa resultados dentro de pruebas-rendimiento/.local/k6'}
    return $full
}
$reporter=Join-Path $PSScriptRoot 'k6/observabilidad/reportes.py'
if($PSCmdlet.ParameterSetName -eq 'Generar') {
    $target=Assert-ReportPath $Directorio
    & python $reporter generar $target
    if($LASTEXITCODE){throw 'No se pudo regenerar el reporte'}
    Write-Host "HTML/JSON regenerados: $target"
} else {
    $paths=@($Comparar | ForEach-Object {Assert-ReportPath $_})
    $output=Join-Path $root ('comparaciones/'+[DateTime]::UtcNow.ToString('yyyyMMddTHHmmssZ')+'-'+[Guid]::NewGuid().ToString('N').Substring(0,8))
    & python $reporter comparar @paths --salida $output
    if($LASTEXITCODE){throw 'No se pudo crear la comparacion'}
    Write-Host "Comparacion HTML/JSON: $output"
}
