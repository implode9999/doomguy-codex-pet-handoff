param(
  [string]$CodexHome = "$env:USERPROFILE\.codex",
  [string]$PetId = "doomguy",
  [switch]$VisibleNativeFallback
)

$ErrorActionPreference = "Stop"

function Write-Utf8NoBom {
  param(
    [Parameter(Mandatory = $true)][string]$Path,
    [Parameter(Mandatory = $true)][string]$Value
  )

  $encoding = New-Object System.Text.UTF8Encoding($false)
  [System.IO.File]::WriteAllText($Path, $Value, $encoding)
}

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$workspaceRoot = Resolve-Path (Join-Path $scriptDir "..")
$fallbackSheet = Join-Path $workspaceRoot "hatch-runs\doomguy\final\spritesheet.webp"
$sourceSheet = Resolve-Path $fallbackSheet
$petRoot = Join-Path $CodexHome "pets"
$avatarRoot = Join-Path $CodexHome "avatars"
$targetDir = Join-Path $petRoot $PetId
$avatarTargetDir = Join-Path $avatarRoot $PetId
$backupRoot = Join-Path $petRoot "_backups"
$stamp = Get-Date -Format "yyyyMMdd-HHmmss"
$backupDir = Join-Path $backupRoot "$PetId-$stamp"
$installedSheetName = if ($VisibleNativeFallback) { "spritesheet.webp" } else { "spritesheet.png" }

function New-TransparentSpritesheet {
  param(
    [Parameter(Mandatory = $true)][string]$Path
  )

  Add-Type -AssemblyName System.Drawing
  $bitmap = New-Object System.Drawing.Bitmap 1536, 1872, ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  try {
    $bitmap.Save($Path, [System.Drawing.Imaging.ImageFormat]::Png)
  } finally {
    $bitmap.Dispose()
  }
}

function Suppress-NativeAvatarOverlayBounds {
  param(
    [Parameter(Mandatory = $true)]$State
  )

  if ($VisibleNativeFallback) { return }

  $suppressedBounds = [pscustomobject]@{
    x = -32000
    y = -32000
    width = 1
    height = 1
    anchor = [pscustomobject]@{
      x = -32000
      y = -32000
      width = 1
      height = 1
    }
    mascot = [pscustomobject]@{
      left = 0
      top = 0
      width = 1
      height = 1
    }
    placement = "suppressed-by-doomguy-overlay"
    tray = [pscustomobject]@{
      left = 0
      top = 0
      width = 1
      height = 1
    }
  }

  if (-not $State.'electron-persisted-atom-state') {
    $State | Add-Member -NotePropertyName "electron-persisted-atom-state" -NotePropertyValue ([pscustomobject]@{})
  }
  $atomState = $State.'electron-persisted-atom-state'

  foreach ($target in @($State, $atomState)) {
    if (
      ($target.PSObject.Properties.Name -contains "electron-avatar-overlay-bounds") -and
      $target.'electron-avatar-overlay-bounds' -and
      $target.'electron-avatar-overlay-bounds'.placement -ne "suppressed-by-doomguy-overlay" -and
      -not ($State.PSObject.Properties.Name -contains "doomguy-native-overlay-original-bounds")
    ) {
      $State | Add-Member -NotePropertyName "doomguy-native-overlay-original-bounds" -NotePropertyValue $target.'electron-avatar-overlay-bounds'
    }

    if ($target.PSObject.Properties.Name -contains "electron-avatar-overlay-bounds") {
      $target.'electron-avatar-overlay-bounds' = $suppressedBounds
    } else {
      $target | Add-Member -NotePropertyName "electron-avatar-overlay-bounds" -NotePropertyValue $suppressedBounds
    }
  }
}

New-Item -ItemType Directory -Force -Path $petRoot | Out-Null
New-Item -ItemType Directory -Force -Path $avatarRoot | Out-Null
New-Item -ItemType Directory -Force -Path $backupRoot | Out-Null

if (Test-Path -LiteralPath $targetDir) {
  New-Item -ItemType Directory -Force -Path $backupDir | Out-Null
  Copy-Item -LiteralPath (Join-Path $targetDir "*") -Destination $backupDir -Recurse -Force
}

New-Item -ItemType Directory -Force -Path $targetDir | Out-Null
New-Item -ItemType Directory -Force -Path $avatarTargetDir | Out-Null
if ($VisibleNativeFallback) {
  Copy-Item -LiteralPath $sourceSheet -Destination (Join-Path $targetDir $installedSheetName) -Force
  Copy-Item -LiteralPath $sourceSheet -Destination (Join-Path $avatarTargetDir $installedSheetName) -Force
} else {
  New-TransparentSpritesheet -Path (Join-Path $targetDir $installedSheetName)
  New-TransparentSpritesheet -Path (Join-Path $avatarTargetDir $installedSheetName)
  Remove-Item -LiteralPath (Join-Path $targetDir "spritesheet.webp") -Force -ErrorAction SilentlyContinue
  Remove-Item -LiteralPath (Join-Path $avatarTargetDir "spritesheet.webp") -Force -ErrorAction SilentlyContinue
}

$manifest = [ordered]@{
  id = $PetId
  displayName = "Doomguy"
  description = if ($VisibleNativeFallback) {
    "Plain native Codex Doomguy fallback. The two-pet duel is handled by the separate stateful FX overlay."
  } else {
    "Invisible native shim for /pet. The visible Doomguy duel is handled by the stateful FX overlay."
  }
  spritesheetPath = $installedSheetName
}

Write-Utf8NoBom -Path (Join-Path $targetDir "pet.json") -Value ($manifest | ConvertTo-Json -Depth 4)
Write-Utf8NoBom -Path (Join-Path $avatarTargetDir "avatar.json") -Value ($manifest | ConvertTo-Json -Depth 4)

$globalStatePath = Join-Path $CodexHome ".codex-global-state.json"
if (Test-Path -LiteralPath $globalStatePath) {
  $globalState = Get-Content -LiteralPath $globalStatePath -Raw | ConvertFrom-Json
  if (-not $globalState.'electron-persisted-atom-state') {
    $globalState | Add-Member -NotePropertyName "electron-persisted-atom-state" -NotePropertyValue ([pscustomobject]@{})
  }
  $atomState = $globalState.'electron-persisted-atom-state'
  if ($atomState.PSObject.Properties.Name -contains "selected-avatar-id") {
    $atomState.'selected-avatar-id' = "custom:$PetId"
  } else {
    $atomState | Add-Member -NotePropertyName "selected-avatar-id" -NotePropertyValue "custom:$PetId"
  }
  if ($atomState.PSObject.Properties.Name -contains "electron-avatar-overlay-open") {
    $atomState.'electron-avatar-overlay-open' = $true
  } else {
    $atomState | Add-Member -NotePropertyName "electron-avatar-overlay-open" -NotePropertyValue $true
  }
  if ($globalState.PSObject.Properties.Name -contains "electron-avatar-overlay-open") {
    $globalState.'electron-avatar-overlay-open' = $true
  } else {
    $globalState | Add-Member -NotePropertyName "electron-avatar-overlay-open" -NotePropertyValue $true
  }
  Suppress-NativeAvatarOverlayBounds -State $globalState
  Write-Utf8NoBom -Path $globalStatePath -Value ($globalState | ConvertTo-Json -Depth 100)
}

Write-Host "Installed Codex custom pet package:"
Write-Host "  $targetDir"
Write-Host "Installed Codex custom avatar mirror:"
Write-Host "  $avatarTargetDir"
Write-Host "Source spritesheet:"
if ($VisibleNativeFallback) {
  Write-Host "  $sourceSheet"
} else {
  Write-Host "  transparent native shim generated at install time"
}
if (Test-Path -LiteralPath $backupDir) {
  Write-Host "Backup:"
  Write-Host "  $backupDir"
}
Write-Host ""
Write-Host "Native Codex will load this as custom:$PetId while the visible Doomguy overlay handles /pet. Restart/refresh Codex if the app does not pick it up immediately."
if ($VisibleNativeFallback) {
  Write-Host "The native /pet renderer cannot run custom JavaScript, so this visible fallback intentionally does not bake in the two-Doomguy duel."
} else {
  Write-Host "The native /pet renderer is hidden by a transparent shim so the stateful overlay becomes the visible awake pet."
}
Write-Host "For full duel FX, run:"
Write-Host "  powershell -ExecutionPolicy Bypass -File `"$scriptDir\launch-pet-duel-fx.ps1`""
