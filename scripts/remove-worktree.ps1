<#
.SYNOPSIS
  Tear down a worktree created by scripts\new-worktree.ps1.

.DESCRIPTION
  Run this FROM the primary checkout (never from inside the worktree being
  removed - move your agent session back to the primary checkout first), and
  normally AFTER the branch has been merged.

  Safety order matters:
    1. Stop the worktree's dev server (PID file / node processes for the path)
    2. Refuse if the worktree has uncommitted changes (unless -Force); warn
       and keep the branch if it is not merged into main (unless -Force)
    3. Unlink module SYMLINKS with rmdir (removes the link only - never a
       recursive delete through a link into the primary checkout!)
    4. Unregister real module worktrees via their own repos
    5. Remove the parent worktree, prune, delete merged branches

.NOTES
  Deleting a branch here is local only. A pushed branch is left on the remote
  unless you delete it yourself (git push fork --delete <branch>).
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$Slug,
    [string]$MainRoot = "",
    [string]$WorktreeRoot = (Join-Path $HOME "worktrees"),
    [switch]$KeepBranch,
    [switch]$Force
)

$ErrorActionPreference = "Stop"

function Resolve-MainRoot {
    param([string]$Requested)
    $root = $Requested
    if (-not $root) {
        $root = (git rev-parse --show-toplevel 2>$null)
        if (-not $root) { throw "Pass -MainRoot <primary checkout path>, or run this from inside the primary checkout." }
    }
    return (Resolve-Path $root.Replace("/", "\")).Path
}

$wt = Join-Path $WorktreeRoot $Slug
$MainRoot = Resolve-MainRoot $MainRoot

$here = (Get-Location).Path.Replace("/", "\")
if ($here.TrimEnd('\').StartsWith($wt.TrimEnd('\'), [System.StringComparison]::OrdinalIgnoreCase)) {
    throw "Your current directory is inside the worktree being removed ($wt). Move your session back to $MainRoot first, then rerun."
}

function Normalize-Path([string]$p) { return $p.Replace("/", "\").TrimEnd('\').ToLowerInvariant() }

$registered = @()
foreach ($line in (git -C $MainRoot worktree list --porcelain)) {
    if ($line -like 'worktree *') { $registered += Normalize-Path ($line.Substring(9)) }
}
if ($registered -notcontains (Normalize-Path $wt)) {
    throw "Not a registered worktree of $MainRoot : $wt`nRegistered:`n$((git -C $MainRoot worktree list) -join "`n")"
}

$branch = (git -C $wt branch --show-current 2>$null)
$status = @(git -C $wt status --porcelain 2>$null)
if ($status.Count -gt 0 -and -not $Force) {
    throw "Worktree has uncommitted changes:`n$($status -join "`n")`nCommit them (on $branch), discard them deliberately, or rerun with -Force."
}

# 1. Stop dev server(s) for this worktree.
$tempRoot = [System.IO.Path]::GetTempPath()
$pidFile = Join-Path $tempRoot "mm-worktree-$Slug.pid"
if (Test-Path $pidFile) {
    $oldPid = Get-Content $pidFile -ErrorAction SilentlyContinue
    if ($oldPid) { Stop-Process -Id ([int]$oldPid) -Force -ErrorAction SilentlyContinue }
}
Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -and $_.CommandLine.Contains($wt) -and $_.CommandLine -match 'serveronly' } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }

# 2/3/4. Modules: unlink symlinks FIRST, unregister real module worktrees.
$wtModules = Join-Path $wt "modules"
$moduleBranchesKept = @()
if (Test-Path $wtModules) {
    foreach ($entry in (Get-ChildItem $wtModules -Directory)) {
        $item = Get-Item $entry.FullName
        $isLink = ($item.LinkType -eq 'SymbolicLink') -or ($item.LinkType -eq 'Junction')
        if ($isLink) {
            cmd /c rmdir "$($entry.FullName)" | Out-Null
            $mainJson = Join-Path $MainRoot "modules\$($entry.Name)\$($entry.Name).js"
            if ((Test-Path $mainJson) -eq $false) { Write-Warning "After unlinking $($entry.Name), the primary copy no longer resolves ($mainJson) - investigate before proceeding." }
            Write-Host "module $($entry.Name) : symlink unlinked (primary copy untouched)"
        }
        elseif (Test-Path (Join-Path $entry.FullName ".git")) {
            $modBranch = (git -C $entry.FullName branch --show-current 2>$null)
            $modMain = Join-Path $MainRoot "modules\$($entry.Name)"
            git -C $modMain worktree remove --force $entry.FullName
            if ($LASTEXITCODE -ne 0) { throw "Failed to unregister module worktree $($entry.Name) from $modMain." }
            Write-Host "module $($entry.Name) : worktree unregistered"
            if ($modBranch -and -not $KeepBranch) {
                $modBase = (git -C $modMain branch --show-current 2>$null)
                $merged = @((git -C $modMain branch --merged $modBase 2>$null) | ForEach-Object { $_.TrimStart('*', ' ') })
                if (($merged -contains $modBranch) -or $Force) {
                    $flag = if ($merged -contains $modBranch) { '-d' } else { '-D' }
                    git -C $modMain branch $flag $modBranch 2>$null | Out-Null
                    Write-Host "module $($entry.Name) : branch $modBranch deleted"
                } else {
                    $moduleBranchesKept += "$($entry.Name):$modBranch"
                    Write-Warning "Module $($entry.Name) branch $modBranch is NOT merged into $modBase - kept. Merge or delete it in that repo when ready."
                }
            }
        }
    }
}

# Refuse a recursive delete while any reparse point remains inside the worktree.
$leftovers = @(Get-ChildItem $wt -Recurse -Attributes ReparsePoint -ErrorAction SilentlyContinue)
if ($leftovers.Count -gt 0) {
    throw "Reparse points remain inside the worktree (unlink them manually with rmdir first):`n$(($leftovers | Select-Object -First 5 -ExpandProperty FullName) -join "`n")"
}

# 5. Remove the parent worktree (cleanliness already checked above, hence --force
#    only to disregard ignored files such as node_modules), prune, branch cleanup.
git -C $MainRoot worktree remove --force $wt
if (Test-Path $wt) {
    throw "Worktree directory still exists after removal: $wt`nA process may have it open (dev server? agent session cwd?). Stop it / move the session out, then remove the directory manually."
}
git -C $MainRoot worktree prune

if ($branch -and -not $KeepBranch) {
    $mergedMain = @((git -C $MainRoot branch --merged main 2>$null) | ForEach-Object { $_.TrimStart('*', ' ') })
    if (($mergedMain -contains $branch) -or $Force) {
        $flag = if ($mergedMain -contains $branch) { '-d' } else { '-D' }
        git -C $MainRoot branch $flag $branch 2>$null | Out-Null
        Write-Host "branch $branch deleted (local only; delete the remote branch separately if pushed)"
    } else {
        Write-Warning "Branch $branch is NOT merged into main - kept. Merge it (from the primary checkout) or delete it deliberately."
    }
}

Write-Host ""
Write-Host "Teardown complete:"
Write-Host "  Removed : $wt"
if ($moduleBranchesKept.Count) { Write-Host "  Kept    : unmerged module branches: $($moduleBranchesKept -join ', ')" }
Write-Host "  Primary : $MainRoot (git status there should be clean)"
