param(
    [Parameter(Mandatory=$true)][string]$Manifest,
    [Parameter(Mandatory=$true)][string]$Project,
    [Parameter(Mandatory=$true)][string]$PublicHttpsUrl
)
$ErrorActionPreference = "Stop"
$resolvedManifest = (Resolve-Path -LiteralPath $Manifest).Path
Set-Location (Split-Path -Parent $PSScriptRoot)
node scripts/release.mjs deploy $resolvedManifest .runtime-logs/releases $Project $PublicHttpsUrl
exit $LASTEXITCODE
