param([int]$Port = 5173)

# Tiny static file server (no Node / Python needed). Run: powershell -ExecutionPolicy Bypass -File serve.ps1
$root = (Split-Path -Parent $MyInvocation.MyCommand.Path)
$mime = @{
  '.html' = 'text/html; charset=utf-8'
  '.js'   = 'text/javascript; charset=utf-8'
  '.mjs'  = 'text/javascript; charset=utf-8'
  '.css'  = 'text/css; charset=utf-8'
  '.json' = 'application/json; charset=utf-8'
  '.svg'  = 'image/svg+xml'
  '.png'  = 'image/png'
  '.jpg'  = 'image/jpeg'
  '.ico'  = 'image/x-icon'
  '.webp' = 'image/webp'
  '.wasm' = 'application/wasm'
  '.mp4'  = 'video/mp4'
  '.wav'  = 'audio/wav'
  '.mp3'  = 'audio/mpeg'
}

[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$allowHosts = @('pexels.com', 'pixabay.com', 'vimeo.com', 'akamaized.net', 'wikimedia.org', 'wikipedia.org')
$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add("http://localhost:$Port/")
$listener.Start()
Write-Host "Arshan ClipForge is running at http://localhost:$Port/  (press Ctrl+C to stop)"

while ($listener.IsListening) {
  $ctx = $listener.GetContext()
  $res = $ctx.Response
  try {
    $path = [Uri]::UnescapeDataString($ctx.Request.Url.AbsolutePath)
    if ($path -eq '/proxy') {
      # helper for stock footage: only https links to the stock sites below are allowed
      $target = [Uri]$ctx.Request.QueryString['url']
      $okHost = $false
      foreach ($a in $allowHosts) { if ($target.Host -eq $a -or $target.Host.EndsWith('.' + $a)) { $okHost = $true } }
      if ($target.Scheme -ne 'https' -or -not $okHost) { $res.StatusCode = 403; $m = [Text.Encoding]::UTF8.GetBytes('blocked'); $res.OutputStream.Write($m, 0, $m.Length); continue }
      $req = [Net.HttpWebRequest]::Create($target)
      $req.UserAgent = 'ClipForge'
      $req.Timeout = 120000
      $auth = $ctx.Request.Headers['X-Auth']
      if ($auth) { $req.Headers.Add('Authorization', $auth) }
      try {
        $up = $req.GetResponse()
      } catch [Net.WebException] {
        $up = $_.Exception.Response
        if (-not $up) { throw }
      }
      $res.StatusCode = [int]$up.StatusCode
      $res.ContentType = $up.ContentType
      $st = $up.GetResponseStream()
      $st.CopyTo($res.OutputStream)
      $st.Close(); $up.Close()
      continue
    }
    if ($path -eq '/') { $path = '/index.html' }
    $file = [IO.Path]::GetFullPath((Join-Path $root ($path.TrimStart('/') -replace '/', '\')))
    if ($file.StartsWith($root) -and (Test-Path -LiteralPath $file -PathType Leaf)) {
      $ext = [IO.Path]::GetExtension($file).ToLower()
      $type = $mime[$ext]
      if (-not $type) { $type = 'application/octet-stream' }
      $bytes = [IO.File]::ReadAllBytes($file)
      $res.ContentType = $type
      $res.Headers.Add('Cache-Control', 'no-store')
      $res.ContentLength64 = $bytes.Length
      $res.OutputStream.Write($bytes, 0, $bytes.Length)
    } else {
      $res.StatusCode = 404
      $msg = [Text.Encoding]::UTF8.GetBytes('Not found')
      $res.OutputStream.Write($msg, 0, $msg.Length)
    }
  } catch {
    try { $res.StatusCode = 500 } catch {}
  } finally {
    try { $res.OutputStream.Close() } catch {}
  }
}
