param(
  [string]$CodexHome = "$env:USERPROFILE\.codex"
)

$ErrorActionPreference = "Stop"

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$installScript = Join-Path $scriptDir "install-as-codex-pet.ps1"
$launchScript = Join-Path $scriptDir "launch-pet-duel-fx.ps1"
$watchScript = Join-Path $scriptDir "watch-codex-pet-substitution.ps1"
$powerShellExe = Join-Path $PSHOME "pwsh.exe"
if (-not (Test-Path -LiteralPath $powerShellExe)) {
  $powerShellExe = (Get-Command pwsh.exe -ErrorAction SilentlyContinue).Source
}
if (-not $powerShellExe) {
  $powerShellExe = (Get-Command powershell.exe -ErrorAction SilentlyContinue).Source
}
if (-not $powerShellExe) {
  throw "Could not find a PowerShell executable for the pet watcher."
}

powershell -ExecutionPolicy Bypass -File $installScript -CodexHome $CodexHome -PetId "doomguy"

powershell -ExecutionPolicy Bypass -File $launchScript -Overlay -CodexHome $CodexHome

$watcherAlreadyRunning = @(Get-CimInstance Win32_Process | Where-Object {
  $_.CommandLine -like "*-File*$watchScript*"
}).Count -gt 0

if (-not $watcherAlreadyRunning) {
  $watcherProcess = Start-Process -WindowStyle Hidden -FilePath $powerShellExe -ArgumentList @(
    "-NoProfile",
    "-ExecutionPolicy", "Bypass",
    "-File", "`"$watchScript`"",
    "-CodexHome", $CodexHome
  ) -PassThru
}

Write-Host ""
Write-Host "Codex /pet is selected as custom:doomguy with an invisible native shim."
Write-Host "Doomguy Duel FX overlay is now the visible pet and listens for real Codex user messages."
Write-Host "A watcher is running so Settings > Appearance > Pet wake opens the Doomguy overlay and sleep stops it."
if ($watcherProcess) {
  Write-Host "Watcher process id: $($watcherProcess.Id)"
}
Write-Host "If the visible native pet was already open before activation, wake or reload the pet once so Codex refetches custom avatars."
