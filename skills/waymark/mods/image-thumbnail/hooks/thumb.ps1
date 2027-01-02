# One process for each image, while it waits in the prompt: it says the image's colours (a line of JSON) and then keeps it drawn. The image is never written to disk; only the compiled
# painter is, once for each version of it, so the next image starts at once.
param([string]$Id, [string]$Cache = '', [string]$Path = '', [int]$Checks = 0)
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$code = [IO.File]::ReadAllText("$PSScriptRoot/painter.cs", [Text.Encoding]::UTF8)
$made = $false
if ($Cache) {
  $sum = [BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash([Text.Encoding]::UTF8.GetBytes($code))).Replace('-', '').Substring(0, 16)
  $dll = Join-Path $Cache "thumbnail-$sum.dll"
  try {
    if (-not (Test-Path $dll)) { [void](New-Item -ItemType Directory -Force $Cache); Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition $code -OutputAssembly "$dll.$PID"; Move-Item "$dll.$PID" $dll }
    [void][Reflection.Assembly]::LoadFrom($dll); $made = $true
  } catch {}
}
if (-not $made) { Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition $code }
$img = $null
if ($Path) { $img = [Drawing.Image]::FromFile($Path) }
for ($i = 0; $i -lt 5 -and -not $img; $i++) { try { $img = [Windows.Forms.Clipboard]::GetImage() } catch {}; if (-not $img) { Start-Sleep -Milliseconds 80 } }
if (-not $img) { '{"none":true}'; exit 0 }
[Console]::Out.WriteLine([Painter]::Grid($img)); [Console]::Out.Flush()
if (-not $env:WT_SESSION) { exit 0 } # another terminal: the blocks stay
[Painter]::Watch($img, "Imagen $Id ", $Checks)
