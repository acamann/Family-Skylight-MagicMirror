# Worktree Workflow

Standing policy: **never edit the primary checkout directly.** The primary
checkout on the mounted Pi filesystem (`M:\` on the dev workstation) and every
module repo under its `modules\` stay clean on their mainline branches
(`main` for this repo, `master`/`main` per module). All work happens in a
local-disk worktree on a `feat/<slug>` branch, is verified against a local
dev instance, then merged back.

Why: parallel agent sessions share one working tree/index/HEAD by default —
one session's edits can be swept into another's commit, and a branch switch
yanks files under the other session. Worktrees give each session its own
tree, index, branch and dev-server port. The cost is a couple of minutes of
setup (installs, symlinks), which the scripts below absorb.

## Prerequisites (one-time, workstation-local — never commit these)

- The Pi filesystem mounted as a drive (this repo's primary checkout). The
  setup script derives the UNC path from the drive mapping at runtime; no
  addresses are hardcoded in this repo.
- Node on the workstation matching MagicMirror's `engines` (the Pi runs
  22.22.2; older local Node triggers an `--engine-strict=false` workaround in
  the setup script — prefer upgrading via nvm when convenient).
- Key-based SSH to the Pi under a local alias in `~/.ssh/config` (see
  `AGENT.md` → SSH). Record no endpoints/keys in this public repo.
- **Execution policy:** the scripts live on the network-mounted primary
  checkout, so PowerShell may refuse to run them ("not digitally signed").
  Invoke scripts *from the primary checkout* per-invocation with
  `powershell -ExecutionPolicy Bypass -File scripts\<name>.ps1 ...args`
  (examples below use that form). Scripts run from inside a local-disk
  worktree usually run directly, but the Bypass form is always safe.

## 1. Create the worktree

Run from the primary checkout:

```powershell
# Config/docs-only change (modules symlinked read-only):
powershell -ExecutionPolicy Bypass -File scripts\new-worktree.ps1 -Slug holiday-calendar

# Change that edits a module (that module gets a REAL worktree + same branch):
powershell -ExecutionPolicy Bypass -File scripts\new-worktree.ps1 -Slug funny-papers -EditModules MMM-DailyComics
```

This creates `%USERPROFILE%\worktrees\<slug>` on branch `feat/<slug>`, copies
`config/config.env` (gitignored; never printed), symlinks every module or
worktrees the edited ones, initializes submodules in edited modules, and
installs prod `node_modules` (reverting incidental lockfile churn). It
refuses to run against a dirty primary checkout unless `-AllowDirtyMain`.

**Move your agent session into the worktree** (e.g. OpenCode
`session_move`), and do all editing/committing there. Symlinked modules are
the primary checkout's working copies — **treat them as read-only**; to edit
one, recreate the worktree with `-EditModules <Name>`.

## 2. Verify locally

```powershell
npm run config:check
scripts\start-worktree-server.ps1 -Slug <slug>        # auto-picks a free port >= 8081
```

Open the printed `http://localhost:<port>` URL and eyeball the relevant
page(s). Notes:

- Each instance has its own port/origin (`MM_PORT`); browser prefs don't collide.
- Data is **live and shared** (AnyList taps are real; feeds/calendars read-only).
- Pi-only modules misbehave benignly locally (e.g. `MMM-ScreenSleep` logs
  `wlr-randr` errors). Final Pi behavior is verified after merge, step 4.
- A stale submodule can blank a CX3 view — the setup script initializes
  submodules in edited modules; for symlinked modules the primary copy's
  submodule is already in place.

### Mandatory checkpoint — stop and get user approval

**Before merging back or tearing down, the agent must pause and confirm with
the user.** Do not close the loop in the same turn that produced the fixed
code. Present, in chat:

- the local URL to open (`http://localhost:<port>` from step 2) and what to
  look at (which page/view, what should look different),
- a short summary of the changes on the branch (files/commits, any
  limitations of local verification vs. the Pi), and
- an explicit approval question (use the question tool where available):
  *Approve merge-back* / *Request changes* / *Approve without visual check*.

Then **end the turn and wait**. The user may approve after visually checking
the local instance, or may approve on trust without looking — both are valid;
what matters is the explicit pause. If they request changes, keep working in
the worktree (re-verify, then checkpoint again). Only after approval may the
agent proceed to step 3 (commit/merge), step 4 (deploy/restart), and step 5
(teardown). Record the approval in the issue/PR comment when closing out.

The one exception: changes with no visual surface at all (docs/scripts-only)
may note "no visual check applicable" in the same checkpoint message — but
still wait for the user's reply before merging back.

## 3. Commit, push, merge back

*Only after the step-2 checkpoint approval.*

In the worktree: stage explicit paths only (`git add <paths>` — never
`git add -A`), revert any `package-lock.json` churn from local installs
(`git checkout -- package-lock.json`), commit referencing the issue number.

From the primary checkout (`M:\`):

```powershell
git push fork feat/<slug>
git merge --ff-only feat/<slug>     # or open a PR and merge it, if you want review
git push fork main
```

Module repos merge the same way, in their own repo (module first, then the
parent config that references the new behavior).

**Gitignored deployment checklist** (git cannot carry these — check manually):
- [ ] New/changed `config/config.env` variables exist in the Pi's copy
      (edit the primary checkout's copy; worktree copies die with the worktree)
- [ ] Any active worktree copies were updated or are known-stale

## 4. Restart + verify on the Pi

```powershell
ssh mirrorpi "pm2 restart magicmirror"     # alias is workstation-local config
ssh mirrorpi "curl -s -o /dev/null -w '%{http_code}\n' http://localhost:8080/"
ssh mirrorpi "pm2 logs magicmirror --lines 50 --nostream"
```

Config/CSS-only changes also auto-restart via `serveronly/watcher.js`
(`watchTargets`); the explicit restart covers module/server code. Then
eyeball the actual mirror.

## 5. Tear down

1. Move your agent session back to the primary checkout (the remove script
   refuses to run from inside the worktree).
2. From the primary checkout:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\remove-worktree.ps1 -Slug <slug>
```

It stops the dev server, refuses unmerged/uncommitted work (unless `-Force`),
**unlinks module symlinks with `rmdir` before any recursive delete** (never
delete recursively through a link into the primary checkout), unregisters
module worktrees, removes the worktree, prunes, and deletes merged branches.
Delete pushed branches yourself (`git push fork --delete feat/<slug>`).

## Troubleshooting

| Symptom | Cause / fix |
| --- | --- |
| `reparse point buffer is invalid` | Junction to a network share — the scripts use `mklink /D` symlinks to the UNC path instead |
| `EBADENGINE` on install | Local Node older than MM's `engines`; scripts pass `--engine-strict=false` for local checks — upgrade Node via nvm to drop the workaround |
| CX3 view blank in worktree | Stale/missing submodule: `git -C modules\<CX3> submodule update --init --recursive` |
| `package-lock.json` modified after install | Local npm churn; scripts revert it at setup — recheck before committing |
| Port already in use | Another worktree instance; pass `-Port` or let the start script auto-pick |
| Worktree removal: permission denied | Session cwd or dev server inside the worktree — move out / stop server, then rerun |
| "not digitally signed" running a script from `M:\` | Execution policy on network paths — invoke via `powershell -ExecutionPolicy Bypass -File ...` (per-invocation; do not loosen system policy) |
| Holidays/new env var missing on mirror | Env var only added to a worktree copy — step 3 checklist |
