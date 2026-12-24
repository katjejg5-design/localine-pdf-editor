$projectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$portOpen = $false
$client = [System.Net.Sockets.TcpClient]::new()
try {
    $client.Connect('127.0.0.1', 4173)
    $portOpen = $client.Connected
} catch {
    $portOpen = $false
} finally {
    $client.Dispose()
}

if (-not $portOpen) {
    $nodeCommand = Get-Command 'node.exe' -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if (-not $nodeCommand) {
        Add-Type -AssemblyName System.Windows.Forms
        [System.Windows.Forms.MessageBox]::Show('Node.js could not be found. Install Node.js or add node.exe to PATH, then try again.', 'Paperline PDF Editor') | Out-Null
        exit 1
    }
    Start-Process -FilePath $nodeCommand.Source -ArgumentList 'server.js' -WorkingDirectory $projectRoot -WindowStyle Hidden
    for ($attempt = 0; $attempt -lt 30; $attempt++) {
        Start-Sleep -Milliseconds 500
        $client = [System.Net.Sockets.TcpClient]::new()
        try {
            $client.Connect('127.0.0.1', 4173)
            $portOpen = $client.Connected
        } catch {
            $portOpen = $false
        } finally {
            $client.Dispose()
        }
        if ($portOpen) { break }
    }
}

if ($portOpen) {
    Start-Process 'http://127.0.0.1:4173'
} else {
    Add-Type -AssemblyName System.Windows.Forms
    [System.Windows.Forms.MessageBox]::Show('Paperline could not start. Check that Node.js is installed and port 4173 is available.', 'Paperline PDF Editor') | Out-Null
}
