param([int]$Port = 8090)

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$Mime = @{
  ".html" = "text/html; charset=utf-8"
  ".css"  = "text/css; charset=utf-8"
  ".js"   = "application/javascript; charset=utf-8"
  ".mjs"  = "application/javascript; charset=utf-8"
  ".json" = "application/json; charset=utf-8"
  ".wasm" = "application/wasm"
  ".task" = "application/octet-stream"
  ".svg"  = "image/svg+xml"
  ".png"  = "image/png"
  ".jpg"  = "image/jpeg"
}

$listener = $null
for ($p = $Port; $p -lt ($Port + 20); $p++) {
  try {
    $l = New-Object System.Net.HttpListener
    $l.Prefixes.Add("http://localhost:$p/")
    $l.Start()
    $listener = $l
    $Port = $p
    break
  } catch {
    if ($l) { $l.Close() }
  }
}

if (-not $listener) {
  Write-Host "Khong mo duoc cong localhost!" -ForegroundColor Red
  exit 1
}

$url = "http://localhost:$Port/"
Write-Host "================================================================" -ForegroundColor Cyan
Write-Host "  CYAN RACE - XE DUA THONG THAI AI (ZERO-INSTALL SERVER)" -ForegroundColor Cyan
Write-Host "  Dia chi : $url" -ForegroundColor Green
Write-Host "  100% Offline - Nhan Ctrl + C hoac dong cua so nay de tat." -ForegroundColor Yellow
Write-Host "================================================================" -ForegroundColor Cyan

Start-Process $url

try {
  while ($listener.IsListening) {
    $ctx = $listener.GetContext()
    $reqPath = [Uri]::UnescapeDataString($ctx.Request.Url.AbsolutePath.TrimStart("/"))
    if ([string]::IsNullOrWhiteSpace($reqPath)) { $reqPath = "index.html" }
    $fullPath = Join-Path $Root ($reqPath -replace "/", "\")

    if ((Test-Path $fullPath) -and -not (Get-Item $fullPath).PSIsContainer) {
      $ext = [System.IO.Path]::GetExtension($fullPath).ToLower()
      $ctx.Response.ContentType = if ($Mime.ContainsKey($ext)) { $Mime[$ext] } else { "application/octet-stream" }
      $ctx.Response.Headers.Add("Cache-Control", "no-store, no-cache, must-revalidate")
      $bytes = [System.IO.File]::ReadAllBytes($fullPath)
      $ctx.Response.ContentLength64 = $bytes.Length
      $ctx.Response.OutputStream.Write($bytes, 0, $bytes.Length)
    } else {
      $ctx.Response.StatusCode = 404
      $msg = [System.Text.Encoding]::UTF8.GetBytes("Not Found")
      $ctx.Response.OutputStream.Write($msg, 0, $msg.Length)
    }
    $ctx.Response.OutputStream.Close()
  }
} finally {
  $listener.Stop()
}
