# Apply ONE migration to the linked Supabase project, leaving every other
# pending migration pending.
#
#   .\scripts\apply-one-migration.ps1 20261129000001           # dry run
#   .\scripts\apply-one-migration.ps1 20261129000001 -Apply    # really push
#
# Needs `npx supabase login` first. The database password is prompted for unless
# $env:SUPABASE_DB_PASSWORD is set.
#
# ---------------------------------------------------------------------------
# Why this asks the database which migrations are pending
#
# The first version held back only migrations NEWER than the target, reasoning
# that anything older must already be applied. That reasoning is wrong, and it
# was wrong in this very repo: on 2026-12-04 the pending set was 20261122000001,
# 20261129000001, 20261201000001, 20261202000001 -- the OLDEST of them
# unapplied. Only 20261129000001 had been approved, and the script would have
# applied 20261122000001 alongside it without saying so. That migration
# backfills end_time on ~102 existing appointment rows and swaps three RLS
# policies, so it was precisely the sort of thing the approval existed for.
#
# Migration order is not the same thing as migration state. So the pending set
# comes from `supabase migration list --remote` and nothing is inferred.
#
# Already-applied migrations are deliberately LEFT in place: removing them would
# leave the remote history holding versions with no local file, which the CLI
# reports as a mismatch.
# ---------------------------------------------------------------------------

param(
  [Parameter(Mandatory = $true)][string]$Target,
  [switch]$Apply
)

# Stop so a failed Move-Item aborts rather than half-moving the migrations.
$ErrorActionPreference = 'Stop'

# But NOT for the Supabase CLI. In Windows PowerShell 5.1, a native program's
# stderr becomes an ErrorRecord, and under 'Stop' that kills the script -- and
# this CLI writes its "Target: project ..." banner to stderr on every call. So
# native invocations go through here, with the preference relaxed just for them.
function Invoke-Native {
  param([Parameter(Mandatory = $true)][scriptblock]$Command)
  $previous = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try { & $Command } finally { $ErrorActionPreference = $previous }
}

$root = Split-Path -Parent $PSScriptRoot
$migrations = Join-Path $root 'supabase\migrations'
$held = Join-Path $root '.migrations-held'

if (Test-Path $held) {
  Write-Host "ERROR: $held already exists. A previous run may have been killed in a" -ForegroundColor Red
  Write-Host "way that skipped its cleanup. Move those files back into" -ForegroundColor Red
  Write-Host "supabase\migrations and delete the directory before running again." -ForegroundColor Red
  exit 1
}

if (-not (Get-ChildItem $migrations -Filter "$Target*.sql" -ErrorAction SilentlyContinue)) {
  Write-Host "ERROR: no migration matching '$Target' in $migrations" -ForegroundColor Red
  exit 1
}

# -- Ask the database what is actually pending ------------------------------
Write-Host "Asking which migrations are pending..."
Push-Location $root
try {
  $listRaw = (Invoke-Native { npx supabase migration list --remote 2>&1 }) -join "`n"
} finally { Pop-Location }

if (-not $listRaw -or $listRaw -notmatch '"migrations"') {
  Write-Host "ERROR: could not read the remote migration list. Are you logged in?" -ForegroundColor Red
  Write-Host "  npx supabase login" -ForegroundColor Red
  exit 1
}

$start = $listRaw.IndexOf('{"migrations"')
$parsed = $listRaw.Substring($start) | ConvertFrom-Json
$pending = @($parsed.migrations | Where-Object { -not $_.remote } | ForEach-Object { $_.local })

Write-Host ""
Write-Host "Pending on the remote:"
if ($pending.Count -eq 0) {
  Write-Host "  (none - nothing to do)"
  exit 0
}
foreach ($v in $pending) { Write-Host "  $v" }

if ($pending -notcontains $Target) {
  Write-Host ""
  Write-Host "ERROR: $Target is not pending. It is either already applied, or not a" -ForegroundColor Red
  Write-Host "version the remote knows about. Nothing was changed." -ForegroundColor Red
  exit 1
}

# -- Hold back every pending migration that is not the target ---------------
New-Item -ItemType Directory -Path $held | Out-Null

try {
  Write-Host ""
  Write-Host "Holding back (pending, but not the target):" -ForegroundColor Yellow
  $holding = 0
  foreach ($v in $pending) {
    if ($v -eq $Target) { continue }
    foreach ($f in Get-ChildItem $migrations -Filter "$v*.sql" -ErrorAction SilentlyContinue) {
      Write-Host "  -> $($f.Name)"
      Move-Item $f.FullName $held
      $holding++
    }
  }
  if ($holding -eq 0) { Write-Host "  (none - $Target is the only pending migration)" }

  Write-Host ""
  Push-Location $root
  try {
    # --remote is REQUIRED: this CLI defaults `db push` to the local Docker
    # stack, so without it the command targets the wrong database, or none.
    if ($Apply) {
      Write-Host "=== APPLYING to the linked project ===" -ForegroundColor Cyan
      # --yes because the CLI refuses to mutate a hosted project from a
      # non-interactive run without it. Passing it means whoever ran this has
      # already consented; that is what -Apply is for.
      Invoke-Native { npx supabase db push --remote --yes }
    } else {
      Write-Host "=== DRY RUN: nothing will be written. Re-run with -Apply to do it. ===" -ForegroundColor Cyan
      Invoke-Native { npx supabase db push --remote --dry-run }
    }
  } finally { Pop-Location }
}
finally {
  $back = Get-ChildItem $held -Filter '*.sql' -ErrorAction SilentlyContinue
  if ($back) {
    Write-Host ""
    Write-Host "Restoring held-back migrations:" -ForegroundColor Yellow
    foreach ($f in $back) {
      Write-Host "  <- $($f.Name)"
      Move-Item $f.FullName $migrations
    }
  }
  Remove-Item $held -Recurse -Force -ErrorAction SilentlyContinue
}

Write-Host ""
Write-Host "Verify with:  npx supabase migration list --remote" -ForegroundColor Green
