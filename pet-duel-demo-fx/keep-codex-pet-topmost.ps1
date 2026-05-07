param(
  [int]$IntervalMilliseconds = 750
)

$ErrorActionPreference = "SilentlyContinue"

Add-Type -TypeDefinition @"
using System;
using System.Text;
using System.Runtime.InteropServices;

public class CodexPetTopmost {
  public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);
  [DllImport("user32.dll")] public static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }
}
"@

$topmost = [IntPtr](-1)
$flags = 0x0001 -bor 0x0002 -bor 0x0010 -bor 0x0040

while ($true) {
  $codexIds = @(Get-Process Codex -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Id)
  if ($codexIds.Count -gt 0) {
    [CodexPetTopmost]::EnumWindows({
      param([IntPtr]$hWnd, [IntPtr]$lParam)

      [uint32]$pid = 0
      [void][CodexPetTopmost]::GetWindowThreadProcessId($hWnd, [ref]$pid)
      if (-not ($codexIds -contains [int]$pid)) { return $true }
      if (-not [CodexPetTopmost]::IsWindowVisible($hWnd)) { return $true }

      $title = New-Object System.Text.StringBuilder 128
      $className = New-Object System.Text.StringBuilder 128
      [void][CodexPetTopmost]::GetWindowText($hWnd, $title, $title.Capacity)
      [void][CodexPetTopmost]::GetClassName($hWnd, $className, $className.Capacity)

      $rect = New-Object CodexPetTopmost+RECT
      [void][CodexPetTopmost]::GetWindowRect($hWnd, [ref]$rect)
      $width = $rect.Right - $rect.Left
      $height = $rect.Bottom - $rect.Top

      $looksLikePetOverlay = (
        $title.ToString() -eq "Codex" -and
        $className.ToString() -eq "Chrome_WidgetWin_1" -and
        $width -ge 250 -and $width -le 460 -and
        $height -ge 220 -and $height -le 420
      )

      if ($looksLikePetOverlay) {
        [void][CodexPetTopmost]::SetWindowPos($hWnd, $topmost, 0, 0, 0, 0, $flags)
      }

      return $true
    }, [IntPtr]::Zero) | Out-Null
  }

  Start-Sleep -Milliseconds $IntervalMilliseconds
}
