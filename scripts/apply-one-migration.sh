#!/usr/bin/env bash
# Apply ONE migration to the linked Supabase project, leaving every other
# pending migration pending.
#
#   ./scripts/apply-one-migration.sh 20261129000001            # dry run
#   ./scripts/apply-one-migration.sh 20261129000001 --apply    # really push
#
# Needs `npx supabase login` first. The database password is prompted for unless
# SUPABASE_DB_PASSWORD is set.
#
# ---------------------------------------------------------------------------
# Why this asks the database which migrations are pending
#
# The first version of this script held back only migrations NEWER than the
# target, reasoning that anything older must already be applied. That reasoning
# is wrong, and it was wrong in this very repo: on 2026-12-04 the pending set
# was 20261122000001, 20261129000001, 20261201000001, 20261202000001 -- the
# OLDEST of them unapplied. Only 20261129000001 had been approved, and the
# script would have applied 20261122000001 alongside it without saying so. That
# migration backfills end_time on ~102 existing appointment rows and swaps three
# RLS policies, so it was precisely the sort of thing the approval existed for.
#
# Migration order is not the same thing as migration state. So the pending set
# comes from `supabase migration list --remote` and nothing is inferred.
#
# Already-applied migrations are deliberately LEFT in place: removing them would
# leave the remote history holding versions with no local file, which the CLI
# reports as a mismatch.
# ---------------------------------------------------------------------------
set -euo pipefail

TARGET="${1:-}"
MODE="${2:-}"

if [ -z "$TARGET" ]; then
  cat >&2 <<USAGE
usage: $0 <migration-version> [--apply]

  Without --apply this is a DRY RUN and writes nothing.

  e.g. $0 20261129000001            # show what would happen
       $0 20261129000001 --apply    # do it
USAGE
  exit 2
fi

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MIGRATIONS="$ROOT/supabase/migrations"
HELD="$ROOT/.migrations-held"

if [ -e "$HELD" ]; then
  echo "ERROR: $HELD already exists. A previous run may have been killed in a way" >&2
  echo "that skipped its cleanup. Move those files back into supabase/migrations" >&2
  echo "and remove the directory before running again." >&2
  exit 1
fi

if ! ls "$MIGRATIONS/$TARGET"*.sql >/dev/null 2>&1; then
  echo "ERROR: no migration matching '$TARGET' in $MIGRATIONS" >&2
  exit 1
fi

# ── Ask the database what is actually pending ──────────────────────────────
echo "Asking $(basename "$ROOT") which migrations are pending..."
LIST="$(cd "$ROOT" && npx supabase migration list --remote 2>/dev/null || true)"

PENDING="$(printf '%s' "$LIST" | node -e '
let raw = ""
process.stdin.on("data", d => raw += d)
process.stdin.on("end", () => {
  const i = raw.indexOf("{\"migrations\"")
  if (i < 0) { process.exit(3) }
  let parsed
  try { parsed = JSON.parse(raw.slice(i)) } catch { process.exit(3) }
  const pending = (parsed.migrations || []).filter(m => !m.remote).map(m => m.local)
  // No pending migrations at all is a legitimate answer, not a failure.
  process.stdout.write(pending.join("\n"))
})
' || true)"

if [ -z "$LIST" ] || ! printf '%s' "$LIST" | grep -q '"migrations"'; then
  echo "ERROR: could not read the remote migration list. Are you logged in?" >&2
  echo "  npx supabase login" >&2
  exit 1
fi

echo ""
echo "Pending on the remote:"
if [ -z "$PENDING" ]; then
  echo "  (none — nothing to do)"
  exit 0
fi
printf '  %s\n' $PENDING

if ! printf '%s\n' $PENDING | grep -qx "$TARGET"; then
  echo "" >&2
  echo "ERROR: $TARGET is not pending. It is either already applied, or not a" >&2
  echo "version the remote knows about. Nothing was changed." >&2
  exit 1
fi

# ── Hold back every pending migration that is not the target ───────────────
restore() {
  if [ -d "$HELD" ] && [ -n "$(ls -A "$HELD" 2>/dev/null)" ]; then
    echo ""
    echo "Restoring held-back migrations:"
    for f in "$HELD"/*.sql; do
      [ -e "$f" ] || continue
      echo "  <- $(basename "$f")"
      mv "$f" "$MIGRATIONS"/
    done
  fi
  rmdir "$HELD" 2>/dev/null || true
}
# Fires on success, on failure, and on Ctrl-C alike.
trap restore EXIT

mkdir -p "$HELD"

echo ""
echo "Holding back (pending, but not the target):"
holding=0
for v in $PENDING; do
  [ "$v" = "$TARGET" ] && continue
  for f in "$MIGRATIONS/$v"*.sql; do
    [ -e "$f" ] || continue
    echo "  -> $(basename "$f")"
    mv "$f" "$HELD"/
    holding=$((holding + 1))
  done
done
[ "$holding" -eq 0 ] && echo "  (none — $TARGET is the only pending migration)"

echo ""
cd "$ROOT"
# --remote is REQUIRED: this CLI defaults `db push` to the local Docker stack,
# so without it the command targets the wrong database (or none at all).
if [ "$MODE" = "--apply" ]; then
  echo "=== APPLYING to the linked project ==="
  # --yes because the CLI refuses to mutate a hosted project from a
  # non-interactive run without it. Passing it means the person running this
  # script has already consented; that is what --apply is for.
  npx supabase db push --remote --yes
  echo ""
  echo "Verify with:  npx supabase migration list --remote"
else
  echo "=== DRY RUN: nothing will be written. Re-run with --apply to do it. ==="
  npx supabase db push --remote --dry-run
fi
