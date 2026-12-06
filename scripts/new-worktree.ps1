<#
.SYNOPSIS
  Create a local-disk git worktree for a unit of work, populated enough to run
  the MagicMirror dashboard from it.

.DESCRIPTION
  Policy (see docs/worktree-workflow.md): never edit the primary checkout on
  the mounted Pi filesystem directly. This script creates a worktree on local
  disk from the primary checkout's `main`, on branch `feat/<slug>`, then fills
  in the gitignored pieces a fresh worktree lacks:

  * config/config.env copied from the primary checkout (never printed)
  * every module under modules\ either
      - symlinked (read-only by convention) to the primary checkout's copy, or
      - given a REAL worktree of its own repo (same branch name) when listed
        in -EditModules, because that is the module this session will edit
  * node_modules installed (prod deps) in the worktree, with any incidental
    package-lock.json churn from the local npm reverted

  Read-only modules are symlinked to the UNC path behind the primary
  checkout's mapped drive (derived at runtime; no addresses are hardcoded in
  this repo). Windows junctions cannot target network shares - directory
  symlinks (mklink /D) can.

.EXAMPLE
  From the primary checkout (M:\ by default; pass -MainRoot if elsewhere):
    scripts\new-worktree.ps1 -Slug holiday-calendar
    scripts\new-worktree.ps1 -Slug funny-papers -EditModules MMM-DailyComics

.NOTES
  Symlinked modules are the primary checkout's working copies. Treat them as
  READ-ONLY in the worktree session; to edit a module, recreate the worktree
  with -EditModules <Name> so it gets its own worktree/branch.
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$Slug,
    [string]$MainRoot = "",
    [string]$WorktreeRoot = (Join-Path $HOME "worktrees"),
    [string]$Branch = "",
    [string[]]$EditModules = @(),
    [int]$Port = 0,
    [switch]$SkipInstall,
    [switch]$AllowDirtyMain
)

$ErrorActionPreference = "Stop"

function Resolve-MainRoot {
    param([string]$Requested)
    $root = $Requested
    if (-not $root) {
        $root = (git rev-parse --show-toplevel 2>$null)
        if (-not $root) { throw "Pass -MainRoot <primary checkout path>, or run this from inside the primary checkout." }
    }
    $root = $root.Replace("/", "\")
    return (Resolve-Path $root).Path
}

function Assert-Clean {
    param([string]$Path, [string]$Label)
    $lines = @(git -C $Path status --porcelain 2>$null)
    if ($lines.Count -gt 0) {
        $msg = "$Label is dirty:`n" + ($lines -join "`n")
        if (-not $AllowDirtyMain) { throw "$msg`nCommit or stash there first, or rerun with -AllowDirtyMain." }
        Write-Warning "$msg`nContinuing anyway (-AllowDirtyMain). The worktree is created from committed HEAD, so uncommitted changes there will NOT be in it."
    }
}

function Test-PortFree {
    param([int]$Candidate)
    $listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, $Candidate)
    try { $listener.Start(); $listener.Stop(); return $true } catch { return $false }
}

if ($Slug -notmatch '^[a-z0-9][a-z0-9-]*$') { throw "Slug must be lowercase letters/digits/hyphens, starting alphanumeric: $Slug" }
if (-not $Branch) { $Branch = "feat/$Slug" }

$MainRoot = Resolve-MainRoot $MainRoot
$wt = Join-Path $WorktreeRoot $Slug
if (Test-Path $wt) { throw "Worktree path already exists: $wt (remove it with scripts\remove-worktree.ps1 first)" }
if ((git -C $MainRoot branch --list $Branch)) { throw "Branch '$Branch' already exists in the primary repo. Pick another -Branch or delete it." }

# The primary checkout is the first entry in `git worktree list`.
$primaryLine = (git -C $MainRoot worktree list --porcelain | Select-Object -First 1)
$primaryPath = ($primaryLine -replace '^worktree ', '').Replace("/", "\")
if ($primaryPath.TrimEnd('\') -ne $MainRoot.TrimEnd('\')) {
    throw "MainRoot ($MainRoot) is not the primary checkout (found: $primaryPath). Pass -MainRoot pointing at the primary checkout where 'main' lives."
}
git -C $MainRoot rev-parse --verify main 2>$null | Out-Null
if ($LASTEXITCODE -ne 0) { throw "Branch 'main' not found in $MainRoot." }

Assert-Clean $MainRoot "Primary checkout ($MainRoot)"

foreach ($name in $EditModules) {
    $modMain = Join-Path $MainRoot "modules\$name"
    if (-not (Test-Path $modMain)) { throw "-EditModules '$name': no such module under $MainRoot\modules." }
    Assert-Clean $modMain "Module repo $name (primary checkout)"
    if ((git -C $modMain branch --list $Branch)) { throw "Branch '$Branch' already exists in module repo $name. Pick another -Branch or delete it." }
}

if ($Port -eq 0) {
    $Port = 8081
    while ($Port -le 8099 -and -not (Test-PortFree $Port)) { $Port++ }
    if ($Port -gt 8099) { throw "No free port in 8081-8099; pass -Port explicitly." }
}

$nodeVer = (node -v 2>$null)
if ($nodeVer) {
    $plain = $nodeVer.TrimStart('v')
    if ([version]$plain -lt [version]"22.22.2") {
        Write-Warning "Local Node $nodeVer is below MagicMirror 2.38's required >=22.22.2 (the Pi runs a compliant Node). Installs below use --engine-strict=false as a workaround for local visual checks only."
    }
}

New-Item -ItemType Directory -Force -Path $WorktreeRoot | Out-Null
git -C $MainRoot worktree add -b $Branch $wt main
if ($LASTEXITCODE -ne 0) { throw "git worktree add failed." }

# Gitignored secrets file: copy (never print). Adding NEW variables later must
# be done in every live worktree copy AND in the primary/Pi copy - see runbook.
$envSrc = Join-Path $MainRoot "config\config.env"
$envDst = Join-Path $wt "config\config.env"
if (Test-Path $envSrc) { Copy-Item -LiteralPath $envSrc -Destination $envDst -Force }
else { Write-Warning "No config.env in primary checkout; copied none. The worktree will not run until one is provided." }

# Modules: symlinks (read-only) or real worktrees (edited modules).
$mainModules = Join-Path $MainRoot "modules"
$driveName = ((Split-Path -Qualifier $MainRoot) -replace ':$', '')
$displayRoot = $null
$drive = Get-PSDrive $driveName -ErrorAction SilentlyContinue
if ($drive) { $displayRoot = $drive.DisplayRoot }
$uncModules = $null
if ($displayRoot) { $uncModules = Join-Path $displayRoot "modules" }

$moduleNames = @(Get-ChildItem $mainModules -Directory | Select-Object -ExpandProperty Name | Sort-Object)
foreach ($name in $moduleNames) {
    $link = Join-Path $wt "modules\$name"
    $modMain = Join-Path $mainModules $name
    if ($EditModules -contains $name) {
        git -C $modMain worktree add -b $Branch $link HEAD
        if ($LASTEXITCODE -ne 0) { throw "Failed to create module worktree for $name." }
        if (Test-Path (Join-Path $link ".gitmodules")) {
            git -C $link submodule update --init --recursive
            if ($LASTEXITCODE -ne 0) { Write-Warning "$name : submodule init failed; run 'git -C $link submodule update --init --recursive' manually (a stale submodule can blank CX3 views)." }
        }
        if (-not $SkipInstall -and (Test-Path (Join-Path $link "package.json"))) {
            Push-Location $link
            npm install --no-audit --no-fund --no-update-notifier --omit=dev --engine-strict=false
            $code = $LASTEXITCODE
            Pop-Location
            if ($code -ne 0) { throw "npm install failed in edited module $name (see output above)." }
            git -C $link checkout -- package-lock.json 2>$null
        }
        Write-Host "module $name : REAL WORKTREE (branch $Branch) - this session may edit it"
    }
    elseif ($uncModules) {
        cmd /c mklink /D "$link" "$uncModules\$name" | Out-Null
        if (-not (Test-Path $link)) { throw "Failed to symlink module $name -> $uncModules\$name" }
        Write-Host "module $name : symlink (read-only by convention)"
    }
    else {
        Write-Warning "No UNC mapping for $MainRoot; cloning $name as a local snapshot instead of symlinking."
        git clone --no-hardlinks $modMain $link
        if ($LASTEXITCODE -ne 0) { throw "Failed to clone module $name." }
        if (Test-Path (Join-Path $link ".gitmodules")) { git -C $link submodule update --init --recursive }
    }
}

if (-not $SkipInstall) {
    Push-Location $wt
    npm install --no-audit --no-fund --no-update-notifier --omit=dev --engine-strict=false
    $code = $LASTEXITCODE
    Pop-Location
    if ($code -ne 0) { throw "npm install failed in worktree (see output above)." }
    git -C $wt checkout -- package-lock.json 2>$null
}

Write-Host ""
Write-Host "Worktree ready:"
Write-Host "  Path    : $wt"
Write-Host "  Branch  : $Branch (from main)"
Write-Host "  Port    : $Port (suggested; start-worktree-server.ps1 re-checks)"
Write-Host "  Install : $(if ($SkipInstall) { 'SKIPPED (-SkipInstall)' } else { 'done (prod deps; lockfile churn reverted)' })"
Write-Host ""
Write-Host "Next steps:"
Write-Host "  1. Move your agent session into the worktree (e.g. OpenCode session_move to the path above)."
Write-Host "  2. npm run config:check"
Write-Host "  3. scripts\start-worktree-server.ps1 -Slug $Slug -Port $Port   (then open http://localhost:$Port)"
Write-Host "  4. When done: move the session back to $MainRoot, then scripts\remove-worktree.ps1 -Slug $Slug"
Write-Host "     (run the teardown from the primary checkout AFTER merging - see docs/worktree-workflow.md)"
