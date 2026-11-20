[CmdletBinding()]
param(
    [ValidateSet('pequeno','mediano','grande')][string]$Perfil='pequeno',
    [int]$Semilla=20261026,
    [string]$InstanteBase,
    [ValidateRange(1,20)][int]$Escala=1,
    [ValidateRange(20,240000)][int]$Salidas,
    [ValidateRange(0,30)][int]$Comentarios=6,
    [ValidateRange(1,5)][int]$Fotos=2,
    [ValidateRange(32,1024)][int]$Pixeles=128,
    [switch]$Reemplazar
)
. (Join-Path $PSScriptRoot 'aislamiento.ps1')
$null=Assert-PerfConfiguration
$arguments=@((Join-Path $PSScriptRoot 'datos/administrar.py'),'preparar','--perfil',$Perfil,'--semilla',"$Semilla",'--escala',"$Escala",
    '--comentarios',"$Comentarios",'--fotos',"$Fotos",'--pixeles',"$Pixeles")
if ($InstanteBase) { $arguments+=@('--instante-base',$InstanteBase) }
if ($PSBoundParameters.ContainsKey('Salidas')) { $arguments+=@('--salidas',"$Salidas") }
if ($Reemplazar) { $arguments+='--reemplazar' }
& python @arguments
if ($LASTEXITCODE) { throw 'Preparacion rechazada o fallida; revisar .local/datos. No se ejecuta carga.' }
