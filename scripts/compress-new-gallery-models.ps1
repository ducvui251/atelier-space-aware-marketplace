param(
  [Parameter(Mandatory = $true)][string]$SourceDirectory,
  [Parameter(Mandatory = $true)][string]$DependencyDirectory,
  [Parameter(Mandatory = $true)][string]$BlenderPath,
  [string]$NodePath = 'node',
  [string]$KtxBin,
  [string]$WorkDirectory = '.runtime-logs/new-gallery-build'
)
# SourceDirectory must contain the original assets, including the Underground
# texture folder. Output stays in WorkDirectory for visual review before copying.
# DependencyDirectory is an installation of @gltf-transform/cli@4.4.0.
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$SourceDirectory = (Resolve-Path -LiteralPath $SourceDirectory).Path
$DependencyDirectory = (Resolve-Path -LiteralPath $DependencyDirectory).Path
$WorkDirectory = if ([IO.Path]::IsPathRooted($WorkDirectory)) { [IO.Path]::GetFullPath($WorkDirectory) } else { [IO.Path]::GetFullPath((Join-Path $root $WorkDirectory)) }
if ($SourceDirectory -eq $WorkDirectory) { throw 'Source and output directories must differ.' }
New-Item -ItemType Directory -Force $WorkDirectory | Out-Null
if ($KtxBin) { $env:PATH = "$KtxBin;$env:PATH" }
$env:PATH = "$(Split-Path $NodePath -Parent);$env:PATH"
$cli = Join-Path $DependencyDirectory 'node_modules/@gltf-transform/cli/bin/cli.js'
$panels = Join-Path $WorkDirectory 'canvas-panels.json'
& $BlenderPath --background --factory-startup --threads 1 --python (Join-Path $PSScriptRoot 'prepare-gallery-canvases.py') -- (Join-Path $PSScriptRoot 'new-gallery-canvases.json') (Join-Path $PSScriptRoot 'gallery-inspection-cameras') $SourceDirectory $panels
if ($LASTEXITCODE -ne 0) { throw 'Canvas projection failed.' }
$underground = Join-Path $WorkDirectory 'underground-source.glb'
& $BlenderPath --background --factory-startup --threads 1 --python (Join-Path $PSScriptRoot 'prepare-underground-gallery.py') -- (Join-Path $SourceDirectory 'Gallery_04-underground.fbx') (Join-Path $SourceDirectory 'vr-gallery-04-underground/textures') $underground
if ($LASTEXITCODE -ne 0) { throw 'Underground conversion failed.' }
foreach ($name in @('vr_gallery_round_baked', 'abandoned_vr_gallery', 'the_morning_room', 'the_smoking_room', 'the_hallwyl_museum_1st_floor_combined', 'underground')) {
  $source = if ($name -eq 'underground') { $underground } else { Join-Path $SourceDirectory "$name.glb" }
  $clean = Join-Path $WorkDirectory "$name-clean.glb"
  & $NodePath (Join-Path $PSScriptRoot 'prepare-gallery-canvases.mjs') $DependencyDirectory $source $clean $panels
  if ($LASTEXITCODE -ne 0) { throw "Canvas preparation failed: $name" }
  $textures = Join-Path $WorkDirectory "$name-textures.glb"
  & $NodePath $cli etc1s $clean $textures --quality 128 --jobs 1
  if ($LASTEXITCODE -ne 0) { throw "KTX2 conversion failed: $name" }
  $encodedBytes = [IO.File]::ReadAllBytes($textures)
  $encodedJson = [Text.Encoding]::UTF8.GetString($encodedBytes, 20, [BitConverter]::ToUInt32($encodedBytes,12)) | ConvertFrom-Json
  if (@($encodedJson.images | Where-Object mimeType -ne 'image/ktx2').Count) { throw "KTX2 conversion left an uncompressed image: $name" }
  $final = Join-Path $WorkDirectory "$name-final.glb"
  & $NodePath $cli draco $textures $final --quantize-position 16 --quantize-normal 14 --quantize-texcoord 14
  if ($LASTEXITCODE -ne 0) { throw "Draco conversion failed: $name" }
  $bytes = [IO.File]::ReadAllBytes($final)
  $json = [Text.Encoding]::UTF8.GetString($bytes,20,[BitConverter]::ToUInt32($bytes,12)) | ConvertFrom-Json
  if ('KHR_draco_mesh_compression' -notin $json.extensionsRequired -or 'KHR_texture_basisu' -notin $json.extensionsRequired) { throw "Missing required compression extensions: $name" }
  foreach ($mesh in $json.meshes) {
    foreach ($primitive in $mesh.primitives) {
      if (-not $primitive.extensions.KHR_draco_mesh_compression) { throw "Uncompressed primitive: $name" }
    }
  }
  [pscustomobject]@{ Model = $name; Bytes = $bytes.Length; Output = $final }
}
