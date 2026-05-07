param(
  [string]$CodexHome = "$env:USERPROFILE\.codex",
  [int]$Port = 4175,
  [int]$IntervalMilliseconds = 1200
)

$ErrorActionPreference = "SilentlyContinue"

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$launchScript = Join-Path $scriptDir "launch-pet-duel-fx.ps1"
$workspaceRoot = Resolve-Path (Join-Path $scriptDir "..")
$serverScript = Join-Path $workspaceRoot "pet-duel-demo-fx\server.mjs"
$electronMain = Join-Path $scriptDir "electron-overlay.cjs"
$electronExe = Join-Path $workspaceRoot "node_modules\.bin\electron.cmd"
$electronDirectExe = Join-Path $workspaceRoot "node_modules\electron\dist\electron.exe"
$statePath = Join-Path $CodexHome ".codex-global-state.json"
$logPath = Join-Path $scriptDir "watcher.out.log"

function Write-WatcherLog {
  param([string]$Message)
  Add-Content -LiteralPath $logPath -Value "$(Get-Date -Format o) $Message"
}

function Write-Utf8NoBom {
  param(
    [Parameter(Mandatory = $true)][string]$Path,
    [Parameter(Mandatory = $true)][string]$Value
  )

  $encoding = New-Object System.Text.UTF8Encoding($false)
  [System.IO.File]::WriteAllText($Path, $Value, $encoding)
}

function Test-OverlayRunning {
  try {
    $status = Invoke-WebRequest -UseBasicParsing -Uri "http://127.0.0.1:$Port/status" -TimeoutSec 1 | Select-Object -ExpandProperty Content | ConvertFrom-Json
    return @($status.clients | Where-Object { $_.clientType -eq "overlay" -and -not $_.debugOnly }).Count -gt 0
  } catch {
    return $false
  }
}

function Test-DoomguyServerRunning {
  try {
    $status = Invoke-WebRequest -UseBasicParsing -Uri "http://127.0.0.1:$Port/status" -TimeoutSec 1
    return $status.StatusCode -eq 200
  } catch {
    return $false
  }
}

function Stop-DoomguyOverlay {
  $matches = Get-CimInstance Win32_Process | Where-Object {
    $_.Name -in @('electron.exe', 'node.exe', 'cmd.exe') -and $_.CommandLine -like '*electron-overlay.cjs*'
  }
  foreach ($process in $matches) {
    Stop-Process -Id $process.ProcessId -Force -ErrorAction SilentlyContinue
  }
}

function Test-DoomguyOverlayProcessRunning {
  $matches = Get-CimInstance Win32_Process | Where-Object {
    $_.Name -in @('electron.exe', 'node.exe', 'cmd.exe') -and $_.CommandLine -like '*electron-overlay.cjs*'
  }
  return @($matches).Count -gt 0
}

function Test-CodexRunning {
  $codexMain = Get-CimInstance Win32_Process | Where-Object {
    $_.Name -eq 'Codex.exe' -and $_.CommandLine -notmatch '\s--type='
  } | Select-Object -First 1

  return $null -ne $codexMain
}

function Test-CodexDoomguySelected {
  if (-not (Test-Path -LiteralPath $statePath)) { return $false }

  try {
    $state = Get-Content -LiteralPath $statePath -Raw | ConvertFrom-Json
    $atom = $state.'electron-persisted-atom-state'
    return $atom.'selected-avatar-id' -eq "custom:doomguy"
  } catch {
    return $false
  }
}

function Test-CodexNativePetOpen {
  if (-not (Test-Path -LiteralPath $statePath)) { return $false }

  try {
    $state = Get-Content -LiteralPath $statePath -Raw | ConvertFrom-Json
    if ($state.PSObject.Properties.Name -contains "electron-avatar-overlay-open") {
      return $state.'electron-avatar-overlay-open' -eq $true
    }

    $atom = $state.'electron-persisted-atom-state'
    return $atom.'electron-avatar-overlay-open' -eq $true
  } catch {
    return $false
  }
}

function Suppress-NativeAvatarOverlayBounds {
  if (-not (Test-Path -LiteralPath $statePath)) { return }

  try {
    $state = Get-Content -LiteralPath $statePath -Raw | ConvertFrom-Json
    if (-not $state.'electron-persisted-atom-state') {
      $state | Add-Member -NotePropertyName "electron-persisted-atom-state" -NotePropertyValue ([pscustomobject]@{})
    }
    $atomState = $state.'electron-persisted-atom-state'
    $currentBounds = $state.'electron-avatar-overlay-bounds'
    $atomBounds = $atomState.'electron-avatar-overlay-bounds'
    if (
      $currentBounds -and
      $currentBounds.placement -eq "suppressed-by-doomguy-overlay" -and
      $atomBounds -and
      $atomBounds.placement -eq "suppressed-by-doomguy-overlay"
    ) { return }

    if ($currentBounds -and -not ($state.PSObject.Properties.Name -contains "doomguy-native-overlay-original-bounds")) {
      $state | Add-Member -NotePropertyName "doomguy-native-overlay-original-bounds" -NotePropertyValue $currentBounds
    } elseif ($atomBounds -and -not ($state.PSObject.Properties.Name -contains "doomguy-native-overlay-original-bounds")) {
      $state | Add-Member -NotePropertyName "doomguy-native-overlay-original-bounds" -NotePropertyValue $atomBounds
    }

    $suppressedBounds = [pscustomobject]@{
      x = -32000
      y = -32000
      width = 1
      height = 1
      anchor = [pscustomobject]@{ x = -32000; y = -32000; width = 1; height = 1 }
      mascot = [pscustomobject]@{ left = -32000; top = -32000; width = 1; height = 1 }
      placement = "suppressed-by-doomguy-overlay"
      tray = [pscustomobject]@{ left = -32000; top = -32000; width = 1; height = 1 }
    }

    foreach ($target in @($state, $atomState)) {
      if ($target.PSObject.Properties.Name -contains "electron-avatar-overlay-bounds") {
        $target.'electron-avatar-overlay-bounds' = $suppressedBounds
      } else {
        $target | Add-Member -NotePropertyName "electron-avatar-overlay-bounds" -NotePropertyValue $suppressedBounds
      }
    }

    Write-Utf8NoBom -Path $statePath -Value ($state | ConvertTo-Json -Depth 100)
    Write-WatcherLog "suppressed native Codex pet overlay bounds"
  } catch {
    Write-WatcherLog "native overlay suppress failed: $($_.Exception.Message)"
  }
}

function Restore-NativeAvatarOverlayBounds {
  if (-not (Test-Path -LiteralPath $statePath)) { return }

  try {
    $state = Get-Content -LiteralPath $statePath -Raw | ConvertFrom-Json
    if (-not ($state.PSObject.Properties.Name -contains "doomguy-native-overlay-original-bounds")) { return }

    $originalBounds = $state.'doomguy-native-overlay-original-bounds'
    if ($state.PSObject.Properties.Name -contains "electron-avatar-overlay-bounds") {
      $state.'electron-avatar-overlay-bounds' = $originalBounds
    } else {
      $state | Add-Member -NotePropertyName "electron-avatar-overlay-bounds" -NotePropertyValue $originalBounds
    }

    $atomState = $state.'electron-persisted-atom-state'
    if ($atomState) {
      if ($atomState.PSObject.Properties.Name -contains "electron-avatar-overlay-bounds") {
        $atomState.'electron-avatar-overlay-bounds' = $originalBounds
      } else {
        $atomState | Add-Member -NotePropertyName "electron-avatar-overlay-bounds" -NotePropertyValue $originalBounds
      }
    }

    $state.PSObject.Properties.Remove("doomguy-native-overlay-original-bounds")
    Write-Utf8NoBom -Path $statePath -Value ($state | ConvertTo-Json -Depth 100)
  } catch {
    Write-WatcherLog "native overlay restore failed: $($_.Exception.Message)"
  }
}

while ($true) {
  $codexRunning = Test-CodexRunning
  $doomguySelected = Test-CodexDoomguySelected
  $nativePetOpen = Test-CodexNativePetOpen
  $overlayRunning = Test-OverlayRunning
  $overlayProcessRunning = Test-DoomguyOverlayProcessRunning

  if ((-not $codexRunning) -or (-not $doomguySelected)) {
    if ($overlayRunning -or $overlayProcessRunning) {
      Write-WatcherLog "Codex not running or doomguy not selected; stopping overlay"
      Stop-DoomguyOverlay
    }
    if (-not $doomguySelected) {
      Restore-NativeAvatarOverlayBounds
    }
  } else {
    if (-not $nativePetOpen) {
      if ($overlayRunning -or $overlayProcessRunning) {
        Write-WatcherLog "Codex pet is asleep; stopping Doomguy overlay"
        Stop-DoomguyOverlay
      }
      Restore-NativeAvatarOverlayBounds
      Start-Sleep -Milliseconds $IntervalMilliseconds
      continue
    }

    Suppress-NativeAvatarOverlayBounds
    if ((-not $overlayRunning) -and (-not $overlayProcessRunning)) {
      Write-WatcherLog "Codex pet is awake with custom:doomguy selected; launching Doomguy overlay"
      try {
        if (-not (Test-DoomguyServerRunning)) {
          $nodeExe = (Get-Command node.exe -ErrorAction SilentlyContinue).Source
          if ($nodeExe) {
            $env:PORT = "$Port"
            Start-Process -WindowStyle Hidden -FilePath $nodeExe -ArgumentList @("`"$serverScript`"") -WorkingDirectory $workspaceRoot
            Start-Sleep -Milliseconds 900
          }
        }

        $env:PET_DUEL_PORT = "$Port"
        $env:CODEX_HOME = $CodexHome
        if (Test-Path -LiteralPath $electronDirectExe) {
          Start-Process -WindowStyle Hidden -FilePath $electronDirectExe -ArgumentList @("`"$electronMain`"") -WorkingDirectory $workspaceRoot
        } elseif (Test-Path -LiteralPath $electronExe) {
          Start-Process -WindowStyle Hidden -FilePath $electronExe -ArgumentList @("`"$electronMain`"") -WorkingDirectory $workspaceRoot
        } else {
          Write-WatcherLog "launch failed: Electron is not installed under $workspaceRoot"
        }
      } catch {
        Write-WatcherLog "launch failed: $($_.Exception.Message)"
      }
    }
  }

  Start-Sleep -Milliseconds $IntervalMilliseconds
}
