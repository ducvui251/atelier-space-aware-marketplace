param([Parameter(Mandatory = $true)][string]$SourceDirectory, [string]$KtxBin, [string]$ModelPattern = '.')
$ErrorActionPreference = 'Stop'
if ($KtxBin) { $env:PATH = "$KtxBin;$env:PATH" }
$root = Split-Path $PSScriptRoot -Parent
$folder = Join-Path $root 'apps/web-gateway/public/pre-made-models'
$manifest = Get-Content (Join-Path $folder 'models.json') -Raw | ConvertFrom-Json
$files = @($manifest.models) + @($manifest.thirdPartyAttributions) + @($manifest.compression.additionalModels)
$files = $files | Where-Object { $_.file -match $ModelPattern }
$tempFolder = Join-Path ([System.IO.Path]::GetTempPath()) ('atelier-gallery-' + [guid]::NewGuid())
New-Item -ItemType Directory -Path $tempFolder | Out-Null
foreach ($file in $files) {
  $source = Join-Path $SourceDirectory $file.sourceFile
  $textureFile = Join-Path $tempFolder ([System.IO.Path]::GetFileName($file.file))
  $target = Join-Path $folder $file.file
  # The pinned KTX2 encoder accepts PNG/JPEG, so unpack WebP textures first.
  if ($file.file.StartsWith('decor/') -or $file.file -eq 'wood-skylight-gallery.glb') {
    $pngFile = Join-Path $tempFolder ('png-' + [System.IO.Path]::GetFileName($file.file))
    & node (Join-Path $PSScriptRoot 'unpack-model-webp.mjs') $source $pngFile
    if ($LASTEXITCODE -ne 0) { throw "WebP unpacking failed: $file" }
    $source = $pngFile
  }
  & pnpm dlx @gltf-transform/cli@4.4.0 etc1s $source $textureFile --quality 128 --jobs 2
  if ($LASTEXITCODE -ne 0) { throw "KTX2 conversion failed: $file" }
  # The CLI can exit successfully after a texture encoder fails; verify the actual output.
  $encodedBytes = [System.IO.File]::ReadAllBytes($textureFile)
  $jsonLength = [System.BitConverter]::ToUInt32($encodedBytes, 12)
  $encodedModel = [System.Text.Encoding]::UTF8.GetString($encodedBytes, 20, $jsonLength) | ConvertFrom-Json
  if (@($encodedModel.images | Where-Object { $_.mimeType -ne 'image/ktx2' }).Count) { throw "KTX2 conversion left uncompressed textures: $($file.file)" }
  & pnpm dlx @gltf-transform/cli@4.4.0 draco $textureFile $target --quantize-position 16 --quantize-normal 14 --quantize-texcoord 14
  if ($LASTEXITCODE -ne 0) { throw "Draco conversion failed: $file" }
}
