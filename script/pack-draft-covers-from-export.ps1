# Pack draft cover images from an ebookgamez-books export ZIP (Cursor on Windows).
#
#   powershell -File script/pack-draft-covers-from-export.ps1
#   powershell -File script/pack-draft-covers-from-export.ps1 -ZipPath "tmp\exports\ebookgamez-books-2026-08-31.zip"

param(
  [string]$ZipPath = "tmp\exports\ebookgamez-books-2026-08-31.zip"
)

$root = Split-Path $PSScriptRoot -Parent
if (-not (Test-Path $ZipPath)) {
  $ZipPath = Join-Path $root $ZipPath
}
if (-not (Test-Path $ZipPath)) {
  Write-Error "ZIP not found: $ZipPath"
  exit 1
}

$extractDir = Join-Path $root "tmp\exports\ebookgamez-books-extracted"
$outZip = Join-Path $root "tmp\exports\ebookgamez-97-draft-covers.zip"
$stage = Join-Path $root "tmp\exports\ebookgamez-97-covers-stage"
$exclude = @(669, 670, 671, 672, 674, 675)

Write-Host "Extracting $ZipPath ..."
if (Test-Path $extractDir) { Remove-Item $extractDir -Recurse -Force }
Expand-Archive -Path $ZipPath -DestinationPath $extractDir -Force

$jsonFile = Get-ChildItem $extractDir -Filter "ebookgamez-books-*.json" |
  Sort-Object LastWriteTime -Descending |
  Select-Object -First 1
if (-not $jsonFile) {
  Write-Error "No ebookgamez-books-*.json inside ZIP"
  exit 1
}
Write-Host "Using JSON: $($jsonFile.FullName)"

$json = Get-Content $jsonFile.FullName -Raw | ConvertFrom-Json
$drafts = $json.drafts | Where-Object {
  $_.status -eq "draft" -and
  $exclude -notcontains [int]$_.id -and
  $_.coverIncluded -eq $true
}

if (Test-Path $stage) { Remove-Item $stage -Recurse -Force }
New-Item -ItemType Directory -Path "$stage\covers" -Force | Out-Null

$copied = 0
$missing = 0
foreach ($draft in $drafts) {
  $source = Join-Path $extractDir $draft.coverFile
  $destination = Join-Path $stage $draft.coverFile
  if (Test-Path $source) {
    $destDir = Split-Path $destination -Parent
    if (-not (Test-Path $destDir)) { New-Item -ItemType Directory -Path $destDir -Force | Out-Null }
    Copy-Item $source $destination -Force
    $copied++
  } else {
    Write-Host "Missing: $source"
    $missing++
  }
}

if (Test-Path $outZip) { Remove-Item $outZip -Force }
Compress-Archive -Path "$stage\covers" -DestinationPath $outZip -Force

Write-Host ""
Write-Host "Draft records selected: $($drafts.Count)"
Write-Host "Cover files copied: $copied"
Write-Host "Missing files: $missing"
Write-Host "ZIP created: $outZip"
Write-Host "ZIP size: $([math]::Round((Get-Item $outZip).Length / 1MB, 1)) MB"
