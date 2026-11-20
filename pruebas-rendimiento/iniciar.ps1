[CmdletBinding()]
param()
. (Join-Path $PSScriptRoot 'aislamiento.ps1')
Initialize-PerfSecrets
$null = Assert-PerfConfiguration
Write-Host 'Configuracion y recursos aislados comprobados. Construyendo el mismo backend...'
Invoke-PerfCompose -Options @('build','backend') | Set-Content (Join-Path $script:PerfLocal 'build.log')
# Volver a verificar justo antes de crear o recrear contenedores.
$null = Assert-PerfConfiguration
try {
    Invoke-PerfCompose -Options @('up','-d','--no-build','--wait','--wait-timeout','180') |
        Set-Content (Join-Path $script:PerfLocal 'up.log')
    & (Join-Path $PSScriptRoot 'verificar.ps1')
} catch {
    Invoke-PerfCompose -Options @('stop') | Out-Null
    throw
}
