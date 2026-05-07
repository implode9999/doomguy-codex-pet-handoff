param(
  [int]$Port = 4175,
  [switch]$NoBrowser,
  [switch]$Overlay,
  [string]$CodexHome = "$env:USERPROFILE\.codex"
)

$ErrorActionPreference = "Stop"

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$workspaceRoot = Resolve-Path (Join-Path $scriptDir "..")
$url = "http://127.0.0.1:$Port/pet-duel-demo-fx/index.html?v=fx-installed"
$overlayUrl = "http://127.0.0.1:$Port/pet-duel-demo-fx/index.html?v=fx-installed&mode=overlay"
$stdout = Join-Path $scriptDir "server.out.log"
$stderr = Join-Path $scriptDir "server.err.log"

$alreadyServing = $false
try {
  $response = Invoke-WebRequest -UseBasicParsing -Uri $url -TimeoutSec 2
  $alreadyServing = $response.StatusCode -eq 200
} catch {
  $alreadyServing = $false
}

if (-not $alreadyServing) {
  $env:PORT = "$Port"
  Start-Process -WindowStyle Hidden -FilePath "node" -ArgumentList @("pet-duel-demo-fx\server.mjs") -WorkingDirectory $workspaceRoot -RedirectStandardOutput $stdout -RedirectStandardError $stderr
  Start-Sleep -Milliseconds 900
}

$response = Invoke-WebRequest -UseBasicParsing -Uri $url -TimeoutSec 5
if ($response.StatusCode -ne 200) {
  throw "Duel FX server did not respond with 200. Status: $($response.StatusCode)"
}

Write-Host "Doom Pet Duel FX is running:"
Write-Host "  $url"
Write-Host "  Live Codex watcher: new user messages trigger the duel automatically"

if ($Overlay) {
  $electronMain = Join-Path $scriptDir "electron-overlay.cjs"
  $electronExe = Join-Path $workspaceRoot "node_modules\.bin\electron.cmd"
  if (-not (Test-Path -LiteralPath $electronExe)) {
    throw "Electron is not installed. Run npm install from $workspaceRoot."
  }

  $legacyEdgeOverlays = Get-CimInstance Win32_Process -Filter "name = 'msedge.exe'" |
    Where-Object { $_.CommandLine -like "*codex-doomguy-pet-overlay-profile*" }
  foreach ($legacy in $legacyEdgeOverlays) {
    Stop-Process -Id $legacy.ProcessId -Force -ErrorAction SilentlyContinue
  }

  $existingOverlayProcess = Get-CimInstance Win32_Process |
    Where-Object { $_.CommandLine -like "*electron-overlay.cjs*" } |
    Select-Object -First 1

  if ($existingOverlayProcess) {
    $overlayProcess = Get-Process -Id $existingOverlayProcess.ProcessId -ErrorAction SilentlyContinue
  } else {
    $env:PET_DUEL_PORT = "$Port"
    $env:CODEX_HOME = $CodexHome
    $overlayStdout = Join-Path $scriptDir "electron-overlay.out.log"
    $overlayStderr = Join-Path $scriptDir "electron-overlay.err.log"
    $overlayProcess = Start-Process -WindowStyle Hidden -FilePath $electronExe -ArgumentList @("`"$electronMain`"") -WorkingDirectory $workspaceRoot -RedirectStandardOutput $overlayStdout -RedirectStandardError $overlayStderr -PassThru
    Start-Sleep -Milliseconds 1800
  }

  Write-Host "Doomguy Pet Overlay transparent Electron window:"
  Write-Host "  $overlayUrl"
  Write-Host "  Electron process id: $($overlayProcess.Id)"
} elseif (-not $NoBrowser) {
  Start-Process $url
}
