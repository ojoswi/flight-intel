# Flight Intel local web server - uses only Windows PowerShell (no Node.js, no Python).
# Serves the "dist" folder at http://localhost:8765/index.html. Close this window to stop it.
param([int]$Port = 8765)

$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot 'dist'))
if (-not (Test-Path (Join-Path $root 'index.html'))) {
  Write-Host "Could not find dist\index.html next to this script ($root)." -ForegroundColor Red
  Read-Host 'Press Enter to close'; exit 1
}

$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add("http://localhost:$Port/")
try { $listener.Start() }
catch {
  Write-Host "Port $Port is already in use by another program." -ForegroundColor Red
  Write-Host "That other program is what Tableau was showing. Find it with:"
  Write-Host "   Get-NetTCPConnection -LocalPort $Port | Select-Object OwningProcess"
  Write-Host "then stop it with:  Stop-Process -Id <number>"
  Read-Host 'Press Enter to close'; exit 1
}

$mime = @{
  '.html' = 'text/html; charset=utf-8'; '.js' = 'text/javascript; charset=utf-8'
  '.css' = 'text/css; charset=utf-8'; '.json' = 'application/json'; '.png' = 'image/png'
  '.svg' = 'image/svg+xml'; '.txt' = 'text/plain; charset=utf-8'; '.map' = 'application/json'
}

Write-Host ''
Write-Host "  Flight Intel is running at http://localhost:$Port/index.html" -ForegroundColor Green
Write-Host "  Preview with sample data:  http://localhost:$Port/index.html?demo"
Write-Host '  Keep this window open while you use Tableau. Close it to stop.'
Write-Host ''

try {
  while ($listener.IsListening) {
    $ctx = $listener.GetContext()
    $res = $ctx.Response
    try {
      $path = [Uri]::UnescapeDataString($ctx.Request.Url.AbsolutePath)
      if ($path -eq '/' -or $path -eq '') { $path = '/index.html' }
      $file = [IO.Path]::GetFullPath((Join-Path $root ($path.TrimStart('/') -replace '/', '\')))
      $res.Headers.Add('Access-Control-Allow-Origin', '*')
      $res.Headers.Add('Cache-Control', 'no-cache')
      if ($file.StartsWith($root, [StringComparison]::OrdinalIgnoreCase) -and (Test-Path $file -PathType Leaf)) {
        $bytes = [IO.File]::ReadAllBytes($file)
        $ext = [IO.Path]::GetExtension($file).ToLower()
        if ($mime.ContainsKey($ext)) { $res.ContentType = $mime[$ext] } else { $res.ContentType = 'application/octet-stream' }
        $res.ContentLength64 = $bytes.Length
        $res.OutputStream.Write($bytes, 0, $bytes.Length)
      } else {
        $res.StatusCode = 404
      }
      Write-Host ("{0}  {1}  {2}" -f (Get-Date -Format 'HH:mm:ss'), $res.StatusCode, $path)
    } catch {
      $res.StatusCode = 500
    } finally {
      $res.OutputStream.Close()
    }
  }
} finally {
  $listener.Stop()
}
