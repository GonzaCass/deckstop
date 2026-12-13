param([switch]$List,[int]$RootPid,[string]$Monitor,[string]$GameExe)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class FocusWindow {
  private delegate bool Visit(IntPtr window, IntPtr state);
  [DllImport("user32.dll")] private static extern bool EnumWindows(Visit callback, IntPtr state);
  [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr window);
  [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr window, out uint processId);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr w, IntPtr z, int x, int y, int cx, int cy, uint flags);
  [DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr w);
  [DllImport("user32.dll")] public static extern bool ShowWindowAsync(IntPtr w, int mode);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr w, out Rect r);
  [StructLayout(LayoutKind.Sequential)] public struct Rect { public int left,top,right,bottom; }
  public static IntPtr Find(uint processId) {
    IntPtr best=IntPtr.Zero;
    long largest=0;
    EnumWindows(delegate(IntPtr window, IntPtr unused) {
      uint owner; GetWindowThreadProcessId(window, out owner);
      Rect rect;
      if (owner!=processId || !IsWindowVisible(window) || !GetWindowRect(window,out rect)) return true;
      int width=rect.right-rect.left, height=rect.bottom-rect.top;
      long size=(long)width*height;
      if(width>=160 && height>=100 && size>largest) {largest=size;best=window;}
      return true;
    },IntPtr.Zero);
    return best;
  }
}
'@
[FocusWindow]::SetProcessDPIAware() | Out-Null
$screens = [Windows.Forms.Screen]::AllScreens
if ($List) {
  $entries = @($screens | ForEach-Object {
    [ordered]@{id=$_.DeviceName; width=$_.Bounds.Width; height=$_.Bounds.Height; x=$_.Bounds.X; y=$_.Bounds.Y; primary=$_.Primary}
  })
  ConvertTo-Json -InputObject $entries -Compress
  return
}
$screen = $screens | Where-Object DeviceName -eq $Monitor | Select-Object -First 1
if ($Monitor -and !$screen) { throw 'La pantalla seleccionada ya no esta disponible.' }
$known = [Collections.Generic.HashSet[int]]::new()
$known.Add($RootPid) | Out-Null
$expiry = [DateTime]::UtcNow.AddMinutes(5)
$earliest = [DateTime]::Now.AddSeconds(-15)
while ([DateTime]::UtcNow -lt $expiry) {
  $processes = @(Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId,Name,ExecutablePath,CreationDate)
  foreach ($item in $processes) {
    if ($known.Contains([int]$item.ParentProcessId) -and $item.CreationDate -ge $earliest) { $known.Add([int]$item.ProcessId) | Out-Null }
  }
  foreach ($item in $processes) {
    if ($item.CreationDate -lt $earliest) { continue }
    if ($GameExe) { if ($item.ExecutablePath -ne $GameExe) { continue } }
    elseif (!$known.Contains([int]$item.ProcessId)) { continue }
    $game = Get-Process -Id $item.ProcessId -ErrorAction SilentlyContinue
    if (!$game) { continue }
    $window = [FocusWindow]::Find([uint32]$item.ProcessId)
    if ($window -eq [IntPtr]::Zero) { continue }
    if ($screen) {
      $rect = New-Object FocusWindow+Rect
      if (![FocusWindow]::GetWindowRect($window,[ref]$rect)) { continue }
      $maximized = [FocusWindow]::IsZoomed($window)
      $work = $screen.WorkingArea
      $oldScreen = [Windows.Forms.Screen]::FromHandle($window)
      $full = !$maximized -and ($rect.right-$rect.left -ge $oldScreen.Bounds.Width) -and ($rect.bottom-$rect.top -ge $oldScreen.Bounds.Height)
      if ($maximized) { [FocusWindow]::ShowWindowAsync($window,9) | Out-Null }
      if ($full) { $work = $screen.Bounds }
      $width = [Math]::Min($work.Width,$rect.right-$rect.left)
      $height = [Math]::Min($work.Height,$rect.bottom-$rect.top)
      $x = $work.X+[int](($work.Width-$width)/2)
      $y = $work.Y+[int](($work.Height-$height)/2)
      if (![FocusWindow]::SetWindowPos($window,[IntPtr]::Zero,$x,$y,$width,$height,20)) { throw 'Windows no pudo mover la ventana.' }
      if ($maximized) { [FocusWindow]::ShowWindowAsync($window,3) | Out-Null }
    }
    [Console]::WriteLine('WINDOW ' + $item.ProcessId)
    $game.WaitForExit()
    return
  }
  Start-Sleep -Milliseconds 550
}
throw 'No se encontro la ventana del juego dentro del tiempo de espera.'
