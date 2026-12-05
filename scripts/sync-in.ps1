# sync-in.ps1 - import a bundle produced by sync-out.ps1, merge it into the
# current branch, and re-point the 'pair/base' tag so the next sync-out stays
# incremental.
#
# pair/base marks the tip of the BUNDLE's branch (the peer's HEAD when packing),
# not this machine's merge commit: the peer really holds that commit, so we just
# fetch it. Tagging a local merge commit would leave the peer missing that
# parent, and every later incremental bundle would fail its verify on their
# side until someone sends -Full again.
#
# Usage:
#   powershell -File scripts\sync-in.ps1 -Bundle D:\tmp\deeptutor-sync-xxxx.bundle
#   powershell -File scripts\sync-in.ps1 -Bundle <path> -Branch main
#
# On a merge conflict: resolve it, commit, then re-run this script - it will see
# the merge is already done and only fix the bookkeeping.
param(
  [Parameter(Mandatory = $true)][string]$Bundle,
  [string]$Branch = ""
)

$ErrorActionPreference = 'Stop'

function Die([string]$msg) {
  [Console]::Error.WriteLine("ERROR: $msg")
  exit 1
}

$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

if (-not (Test-Path $Bundle)) { Die "Bundle not found: $Bundle" }

git bundle verify $Bundle
if ($LASTEXITCODE -ne 0) { Die "Bundle verification failed - refusing to import a bad file." }

$dirty = @(git status --porcelain --untracked-files=no)
if ($dirty.Count -gt 0) { Die "The worktree has uncommitted tracked changes. Commit or stash them, then re-run." }

$current = git rev-parse --abbrev-ref HEAD
if ($current -eq 'HEAD') { Die "Detached HEAD; check out a branch first." }
if (-not $Branch) { $Branch = $current }
if ($current -ne $Branch) { Die "Check out branch '$Branch' first (currently on '$current')." }

git fetch $Bundle 'refs/heads/*:refs/remotes/sync/*'
if ($LASTEXITCODE -ne 0) { Die "Failed to fetch from the bundle." }

$incoming = git rev-parse -q --verify "refs/remotes/sync/$Branch"
if (-not $incoming) { Die "The bundle has no branch '$Branch' - nothing to import." }

$base = git merge-base HEAD $incoming
if ($base -eq $incoming) {
  Write-Host "Already up to date - the bundle has no new commits."
} else {
  git merge $incoming -m "Merge offline sync bundle into $Branch"
  if ($LASTEXITCODE -ne 0) {
    Write-Warning "Merge conflict. Resolve and commit, then re-run this script to finish the bookkeeping."
    exit 2
  }
}

# Tag the bundle's branch tip, not HEAD: HEAD may be a merge commit only this
# machine holds, which would deadlock the next round trip.
git tag -f pair/base $incoming
if ($LASTEXITCODE -ne 0) { Die "Merge succeeded, but re-pointing pair/base failed." }

Write-Host ("OK: {0} is now at {1}; pair/base re-pointed to the bundle's branch tip." -f $Branch, (git rev-parse --short HEAD))
Write-Host "If Python or frontend dependencies changed, reinstall before restarting:"
Write-Host "  python -m pip install -r requirements/full.txt"
Write-Host "  python -m pip install -e . --no-deps"
Write-Host "  (frontend) cd web; npm ci --legacy-peer-deps"
