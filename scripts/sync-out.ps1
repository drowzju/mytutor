# sync-out.ps1 - pack local commits into a git bundle for offline (air-gapped)
# transfer. Pairs with sync-in.ps1. The progress marker is the local tag
# 'pair/base': the last commit both machines are known to share. Use -Full the
# first time; afterwards the default packs only what is new.
#
# Usage:
#   powershell -File scripts\sync-out.ps1                  # incremental bundle
#   powershell -File scripts\sync-out.ps1 -Out D:\tmp\a2b.bundle
#   powershell -File scripts\sync-out.ps1 -Full            # first run / seed the peer
#   powershell -File scripts\sync-out.ps1 -Branch main     # defaults to current branch
param(
  [string]$Out = "",
  [switch]$Full,
  [string]$Branch = ""
)

$ErrorActionPreference = 'Stop'

function Die([string]$msg) {
  [Console]::Error.WriteLine("ERROR: $msg")
  exit 1
}

$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

if (-not $Branch) {
  $Branch = git rev-parse --abbrev-ref HEAD
  if ($LASTEXITCODE -ne 0 -or -not $Branch) { Die "Cannot read the current branch; pass -Branch." }
}
if ($Branch -eq 'HEAD') { Die "Detached HEAD; check out a branch first." }
git rev-parse -q --verify "refs/heads/$Branch" | Out-Null
if ($LASTEXITCODE -ne 0) { Die "No local branch '$Branch'." }

$dirty = @(git status --porcelain --untracked-files=no)
if ($dirty.Count -gt 0) {
  Write-Warning "Uncommitted tracked changes are not included in the bundle:"
  $dirty | ForEach-Object { Write-Warning "  $_" }
}

if (-not $Out) {
  $stamp = Get-Date -Format 'yyyyMMdd-HHmm'
  $Out = Join-Path (Split-Path -Parent $root) ("deeptutor-sync-{0}.bundle" -f $stamp)
}

if ($Full) {
  Write-Host "Packing a FULL bundle (all branches and tags)..."
  git bundle create $Out --branches --tags
} else {
  $mark = git rev-parse -q --verify refs/tags/pair/base
  if (-not $mark) {
    Die "Tag 'pair/base' is missing, so there is no base to diff against. For the first transfer run: powershell -File scripts\sync-out.ps1 -Full"
  }
  Write-Host ("Packing commits after pair/base ({0})..." -f (git rev-parse --short refs/tags/pair/base))
  $newCommits = git rev-list --count "refs/tags/pair/base..$Branch"
  if ($newCommits -eq 0) { Die "Nothing new: $Branch has no commits after pair/base." }
  git bundle create $Out --branches --tags "^refs/tags/pair/base"
}
if ($LASTEXITCODE -ne 0) { Die "git bundle create failed." }

git bundle verify $Out
if ($LASTEXITCODE -ne 0) { Die "The bundle was created but failed verification - do not send it." }

$mb = (Get-Item $Out).Length / 1MB
$tip = (git rev-parse $Branch).Trim()
Write-Host ("OK: {0} ({1:N1} MB). Copy it to the other machine and run there:" -f $Out, $mb)
Write-Host ("  powershell -File scripts\sync-in.ps1 -Bundle <path> -Branch {0}" -f $Branch)
Write-Host ""
Write-Host "Once the peer confirms receipt, record the baseline here (without it the next run cannot compute an incremental):"
Write-Host ("  git tag -f pair/base {0}" -f $tip.Substring(0, 12))
if ($Full) {
  Write-Host "(If the peer does not have this repo yet, it can also clone straight from this bundle.)"
}
