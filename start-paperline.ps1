$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$serverPath = Join-Path $projectRoot 'server.js'
$port = 4173
$logDirectory = Join-Path $env:LOCALAPPDATA 'Paperline'
$logPath = Join-Path $logDirectory 'startup.log'

New-Item -ItemType Directory -Path $logDirectory -Force | Out-Null
Set-Content -LiteralPath $logPath -Value "[$(Get-Date -Format o)] Starting Paperline from $projectRoot" -Encoding UTF8

function Test-PaperlinePort {
    $client = [System.Net.Sockets.TcpClient]::new()
    try {
        $connect = $client.ConnectAsync('127.0.0.1', $port)
        if (-not $connect.Wait(700)) { return $false }
        return $client.Connected
    } catch {
        return $false
    } finally {
        $client.Dispose()
    }
}

$portOpen = Test-PaperlinePort
if (-not $portOpen) {
    $nodePath = $null
    $nodeCommand = Get-Command 'node.exe' -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($nodeCommand) { $nodePath = $nodeCommand.Source }

    foreach ($candidate in @(
        'C:\Program Files\WindowsApps\OpenAI.CodexPrimaryRuntime.v26-1221-1159-0_26.1221.1159.0_x64__3k8sg7r9htsxt\dependencies\node\bin\node.exe',
        (Join-Path $env:ProgramFiles 'nodejs\node.exe'),
        (Join-Path $env:LOCALAPPDATA 'Programs\nodejs\node.exe')
    )) {
        if (-not $nodePath -and (Test-Path -LiteralPath $candidate -PathType Leaf)) { $nodePath = $candidate }
    }

    if (-not $nodePath) {
        $bundledNode = Get-ChildItem -Path (Join-Path $env:ProgramFiles 'WindowsApps\OpenAI.CodexPrimaryRuntime*\dependencies\node\bin\node.exe') -File -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1
        if ($bundledNode) { $nodePath = $bundledNode.FullName }
    }

    if (-not $nodePath) {
        Add-Content -LiteralPath $logPath -Value 'Node.js was not found in PATH or standard install locations.'
        Add-Type -AssemblyName System.Windows.Forms
        [System.Windows.Forms.MessageBox]::Show("Node.js could not be found.`n`nSee $logPath for details.", 'Paperline PDF Editor') | Out-Null
        exit 1
    }

    try {
        $serverArgument = '"{0}"' -f $serverPath
        $serverProcess = Start-Process -FilePath $nodePath -ArgumentList $serverArgument -WorkingDirectory $projectRoot -WindowStyle Hidden -RedirectStandardOutput (Join-Path $logDirectory 'server-output.log') -RedirectStandardError (Join-Path $logDirectory 'server-error.log') -PassThru
        Add-Content -LiteralPath $logPath -Value "Launched node at $nodePath (PID $($serverProcess.Id))."
    } catch {
        Add-Content -LiteralPath $logPath -Value "Node launch failed: $($_.Exception.Message)"
        Add-Type -AssemblyName System.Windows.Forms
        [System.Windows.Forms.MessageBox]::Show("Paperline could not start Node.js.`n`nSee $logPath for details.", 'Paperline PDF Editor') | Out-Null
        exit 1
    }

    for ($attempt = 0; $attempt -lt 30; $attempt++) {
        Start-Sleep -Milliseconds 500
        if (Test-PaperlinePort) { $portOpen = $true; break }
        if ($serverProcess.HasExited) { break }
    }
}

if ($portOpen) {
    Add-Content -LiteralPath $logPath -Value "[$(Get-Date -Format o)] Opening http://127.0.0.1:$port/"
    Start-Process "http://127.0.0.1:$port/"
} else {
    $serverErrorPath = Join-Path $logDirectory 'server-error.log'
    $details = if (Test-Path -LiteralPath $serverErrorPath) { Get-Content -LiteralPath $serverErrorPath -Raw } else { 'No server error output was captured.' }
    Add-Content -LiteralPath $logPath -Value "[$(Get-Date -Format o)] Server did not listen on port $port. $details"
    Add-Type -AssemblyName System.Windows.Forms
    [System.Windows.Forms.MessageBox]::Show("Paperline could not start on port $port.`n`nSee $logPath and $serverErrorPath for details.", 'Paperline PDF Editor') | Out-Null
}
