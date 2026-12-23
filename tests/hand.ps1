# A real mouse, and real pictures of the screen, for the test on Windows.
param([string]$do, [string]$a, [string]$b, [string]$c, [string]$d)
Add-Type -AssemblyName System.Drawing
Add-Type @'
using System; using System.Runtime.InteropServices;
public static class Hand {
    [DllImport("user32")] public static extern bool SetProcessDPIAware();
    [DllImport("user32")] public static extern bool SetCursorPos(int x, int y);
    [DllImport("user32")] public static extern void mouse_event(uint what, int x, int y, uint more, UIntPtr extra);
    [DllImport("user32")] public static extern bool MoveWindow(IntPtr window, int x, int y, int w, int h, bool draw);
    [DllImport("user32")] public static extern bool ShowWindow(IntPtr window, int how);
    [DllImport("user32")] public static extern bool SetForegroundWindow(IntPtr window);
    [DllImport("user32")] public static extern int GetSystemMetrics(int what);
    [DllImport("user32")] public static extern bool SystemParametersInfo(uint what, uint n, IntPtr on, uint how);
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] public struct Info { public IntPtr icon; public int index; public uint marks; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string name; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 80)] public string type; }
    [DllImport("shell32", CharSet = CharSet.Unicode)] public static extern IntPtr SHGetFileInfo(string path, uint marks, ref Info info, uint size, uint what);
}
'@
[void][Hand]::SetProcessDPIAware()
switch ($do) {
    # A server has its animations off, and then there is nothing to see.
    'lively' { [Hand]::SystemParametersInfo(0x1043, 0, [IntPtr]1, 3) }
    # Only the desktop and this window, at the left.
    'alone' { $w = (Get-Process -Id $a).MainWindowHandle; (New-Object -ComObject Shell.Application).MinimizeAll(); Start-Sleep -m 700; [void][Hand]::ShowWindow($w, 9); [void][Hand]::MoveWindow($w, 0, 0, 620, 600, $true); [void][Hand]::SetForegroundWindow($w); Start-Sleep -m 500; "$w on $([Hand]::GetSystemMetrics(0)) by $([Hand]::GetSystemMetrics(1))" }
    'drag' {
        [void][Hand]::SetCursorPos($a, $b); Start-Sleep -m 120; [Hand]::mouse_event(2, 0, 0, 0, [UIntPtr]::Zero); Start-Sleep -m 120
        for ($i = 1; $i -le 40; $i++) { $x = [int]$a + ([int]$c - [int]$a) * $i / 40; $y = [int]$b + ([int]$d - [int]$b) * $i / 40; [void][Hand]::SetCursorPos($x, $y); [Hand]::mouse_event(1, 0, 0, 0, [UIntPtr]::Zero); Start-Sleep -m 25 }
        Start-Sleep -m 400; [Hand]::mouse_event(4, 0, 0, 0, [UIntPtr]::Zero)
    }
    'picture' { $w = [Hand]::GetSystemMetrics(0); $h = [Hand]::GetSystemMetrics(1); $p = New-Object Drawing.Bitmap $w, $h; [Drawing.Graphics]::FromImage($p).CopyFromScreen(0, 0, 0, 0, $p.Size); $p.Save($a) }
    # The color in the middle of the icon that Windows itself shows for this.
    'icon' {
        $info = New-Object Hand+Info; [void][Hand]::SHGetFileInfo($a, 0, [ref]$info, [Runtime.InteropServices.Marshal]::SizeOf($info), 0x100)
        $p = [Drawing.Icon]::FromHandle($info.icon).ToBitmap(); if ($b) { $p.Save($b) }; $k = $p.GetPixel($p.Width * .28, $p.Height * .72); "$($k.R) $($k.G) $($k.B)"
    }
}
