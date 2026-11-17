[CmdletBinding()]
param(
    [switch]$Exigir,
    [ValidateSet('5','20','50','100','200','5,20,50,100,200')][string]$Niveles='5,20,50,100,200'
)
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
$argsPython=@((Join-Path $PSScriptRoot 'k6/validacion_final.py'),'recursos','--niveles',$Niveles)
if($Exigir){$argsPython+='--exigir'}
& python @argsPython
if($LASTEXITCODE){throw 'Recursos insuficientes segun minimos orientativos. No iniciar carga.'}
