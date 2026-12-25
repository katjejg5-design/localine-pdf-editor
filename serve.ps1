param(
  [int]$Port = 8765,
  [switch]$OpenBrowser
)

$Root = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot "public"))

$MimeTypes = @{
  ".html" = "text/html; charset=utf-8"
  ".css"  = "text/css; charset=utf-8"
  ".js"   = "text/javascript; charset=utf-8"
  ".mjs"  = "text/javascript; charset=utf-8"
  ".wasm" = "application/wasm"
  ".ttf"  = "font/ttf"
  ".otf"  = "font/otf"
  ".json" = "application/json; charset=utf-8"
  ".png"  = "image/png"
  ".jpg"  = "image/jpeg"
  ".svg"  = "image/svg+xml"
  ".pdf"  = "application/pdf"
}

$Listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, $Port)
$Listener.Start()

$Url = "http://localhost:$Port/"
Write-Host "VerbalPDF server running at $Url" -ForegroundColor Cyan
Write-Host "Press Ctrl+C to stop." -ForegroundColor DarkGray

if ($OpenBrowser) {
  Start-Process $Url
}

try {
  while ($true) {
    $Client = $Listener.AcceptTcpClient()
    $Client.ReceiveTimeout = 3000
    $Client.SendTimeout = 10000
    try {
      $Stream = $Client.GetStream()
      $Reader = New-Object System.IO.StreamReader($Stream, [System.Text.Encoding]::ASCII, $false, 1024, $true)
      $RequestLine = $Reader.ReadLine()
      while ($true) {
        $HeaderLine = $Reader.ReadLine()
        if ([string]::IsNullOrEmpty($HeaderLine)) { break }
      }

      if ([string]::IsNullOrWhiteSpace($RequestLine)) { continue }
      $Parts = $RequestLine.Split(" ")
      $RawPath = if ($Parts.Length -ge 2) { $Parts[1] } else { "/" }
      $CleanPath = ($RawPath -split "\?")[0].TrimStart("/")
      if ([string]::IsNullOrWhiteSpace($CleanPath)) { $CleanPath = "index.html" }

      $SafeRel = [System.Uri]::UnescapeDataString($CleanPath).Replace("/", [System.IO.Path]::DirectorySeparatorChar)
      $FullPath = [System.IO.Path]::GetFullPath((Join-Path $Root $SafeRel))

      if (-not $FullPath.StartsWith($Root, [System.StringComparison]::OrdinalIgnoreCase) -or -not (Test-Path $FullPath -PathType Leaf)) {
        $Body = [System.Text.Encoding]::UTF8.GetBytes("Not Found")
        $Header = "HTTP/1.1 404 Not Found`r`nContent-Type: text/plain; charset=utf-8`r`nContent-Length: $($Body.Length)`r`nConnection: close`r`n`r`n"
        $HeaderBytes = [System.Text.Encoding]::ASCII.GetBytes($Header)
        $Stream.Write($HeaderBytes, 0, $HeaderBytes.Length)
        $Stream.Write($Body, 0, $Body.Length)
        continue
      }

      $Ext = [System.IO.Path]::GetExtension($FullPath).ToLowerInvariant()
      $ContentType = if ($MimeTypes.ContainsKey($Ext)) { $MimeTypes[$Ext] } else { "application/octet-stream" }
      $FileBytes = [System.IO.File]::ReadAllBytes($FullPath)
      $Header = "HTTP/1.1 200 OK`r`nContent-Type: $ContentType`r`nContent-Length: $($FileBytes.Length)`r`nCache-Control: no-cache`r`nConnection: close`r`n`r`n"
      $HeaderBytes = [System.Text.Encoding]::ASCII.GetBytes($Header)
      $Stream.Write($HeaderBytes, 0, $HeaderBytes.Length)
      $Stream.Write($FileBytes, 0, $FileBytes.Length)
      $Stream.Flush()
    } finally {
      $Client.Close()
    }
  }
} finally {
  $Listener.Stop()
}
