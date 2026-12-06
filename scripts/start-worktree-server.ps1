<#
.SYNOPSIS
  Start a worktree's MagicMirror dev server (server-only mode) on its own port.

.DESCRIPTION
  Runs `node serveronly/index.js` in the worktree with MM_PORT set, logs to
  files under %TEMP% (mm-worktree-<slug>.out.log / .err.log), records the PID
  in %TEMP%\mm-worktree-<slug>.pid (remove-worktree.ps1 uses it to stop the
  server), waits for HTTP 200, and prints the URL to open in a browser.

  Each worktree instance is independent: own port, own browser origin (so
  per-origin localStorage prefs don't collide). Data is NOT isolated - live
  calendars/feeds/AnyList are the real ones. Pi-only modules (e.g.
  MMM-ScreenSleep's wlr-randr) will log errors locally; that is expected.

.EXAMPLE
  scripts\start-worktree-server.ps1 -Slug holiday-calendar
  scripts\start-worktree-server.ps1 -Slug funny-papers -Port 8082
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$Slug,
    [string]$WorktreeRoot = (Join-Path $HOME "worktrees"),
    [int]$Port = 0
)

$ErrorActionPreference = "Stop"

function Test-PortFree {
    param([int]$Candidate)
    $listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, $Candidate)
    try { $listener.Start(); $listener.Stop(); return $true } catch { return $false }
}

$wt = Join-Path $WorktreeRoot $Slug
if (-not (Test-Path $wt)) { throw "No such worktree: $wt (create it with scripts\new-worktree.ps1 -Slug $Slug)" }
if (-not (Test-Path (Join-Path $wt "node_modules"))) { throw "No node_modules in $wt - run scripts\new-worktree.ps1 without -SkipInstall, or npm install there first." }

if ($Port -eq 0) {
    $Port = 8081
    while ($Port -le 8099 -and -not (Test-PortFree $Port)) { $Port++ }
    if ($Port -gt 8099) { throw "No free port in 8081-8099; pass -Port explicitly." }
}
elseif (-not (Test-PortFree $Port)) {
    throw "Port $Port is already in use. Pick another -Port (the Pi mirror on its own machine does not collide with this one)."
}

$tempRoot = [System.IO.Path]::GetTempPath()
$outLog = Join-Path $tempRoot "mm-worktree-$Slug.out.log"
$errLog = Join-Path $tempRoot "mm-worktree-$Slug.err.log"
$pidFile = Join-Path $tempRoot "mm-worktree-$Slug.pid"

$env:MM_PORT = "$Port"
$proc = Start-Process -FilePath "node" -ArgumentList "serveronly/index.js" `
    -WorkingDirectory $wt -RedirectStandardOutput $outLog -RedirectStandardError $errLog `
    -PassThru -NoNewWindow
$proc.Id | Out-File -LiteralPath $pidFile -Encoding ascii

$deadline = (Get-Date).AddSeconds(60)
$ok = $false
while ((Get-Date) -lt $deadline) {
    if ($proc.HasExited) { break }
    $code = (curl.exe -s -o NUL -w "%{http_code}" "http://localhost:$Port/" 2>$null)
    if ($code -eq "200") { $ok = $true; break }
    Start-Sleep -Seconds 2
}

if (-not $ok) {
    throw "Server did not come up on port $Port (PID $($proc.Id), exited=$($proc.HasExited)). Logs:`n  $outLog`n  $errLog"
}

Write-Host "MagicMirror (worktree '$Slug') is up:"
Write-Host "  URL : http://localhost:$Port"
Write-Host "  PID : $($proc.Id)  (pid file: $pidFile)"
Write-Host "  Logs: $outLog"
Write-Host "        $errLog"
Write-Host "Stop it with scripts\remove-worktree.ps1 -Slug $Slug, or: Stop-Process -Id $($proc.Id)"
Write-Host ""
Write-Host "CHECKPOINT (mandatory): the agent must now STOP, show the user this URL and a"
Write-Host "summary of the changes, and wait for explicit user approval (visual or on trust)"
Write-Host "before merging back or tearing down - see docs/worktree-workflow.md step 2."
