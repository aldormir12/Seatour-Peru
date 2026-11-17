# Validacion LOCAL: no run, no setup, no HTTP, no Docker, no SQL.
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
if ((& k6 version) -notmatch '^k6(?:\.exe)? v2\.2\.0\s') {throw 'Se requiere k6 2.2.0'}
& python (Join-Path $PSScriptRoot 'k6/catalogo.py')
if($LASTEXITCODE){throw 'Catalogo offline invalido'}
$root=Join-Path $PSScriptRoot '.local/k6/validacion'
New-Item -ItemType Directory -Force -Path $root | Out-Null
$config=Join-Path $root 'vacio.json';[IO.File]::WriteAllText($config,'{}')
foreach($level in @('5','20','50','100','200','5,20,50,100,200')) {
    $name=$level.Replace(',','-')
    $result=& k6 inspect --config $config --execution-requirements -e "NIVELES=$level" (Join-Path $PSScriptRoot 'k6/integral.js')
    if($LASTEXITCODE){throw "Inspeccion fallo nivel $level"}
    $result | Set-Content (Join-Path $root "plan-$name.json")
}
& k6 archive --config $config --archive-out (Join-Path $root 'seatour-perf.tar') (Join-Path $PSScriptRoot 'k6/integral.js')
if($LASTEXITCODE){throw 'Archivo k6 invalido'}
$ErrorActionPreference='Continue'
$bad=& k6 inspect --config $config -e BASE_URL=http://localhost:8088 (Join-Path $PSScriptRoot 'k6/integral.js') 2>&1
$badCode=$LASTEXITCODE
$ErrorActionPreference='Stop'
if(!$badCode -or ($bad -join ' ') -notmatch 'Destino rechazado'){throw 'No se comprobo rechazo del destino principal'}
& python -m unittest discover -s (Join-Path $PSScriptRoot 'k6') -p test_*.py
if($LASTEXITCODE){throw 'Integridad del catalogo fallida'}
$legacy=& k6 inspect --config $config (Join-Path $PSScriptRoot 'carga.js')
if($LASTEXITCODE){throw 'Entrada historica invalida'}
Write-Host 'k6 2.2.0: 6 planes, archivo y entrada historica validos; destino principal rechazado. Cero HTTP; no se ejecuto run.'
