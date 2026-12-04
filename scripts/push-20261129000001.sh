#!/usr/bin/env bash
# Apply ONLY 20261129000001 to the linked (production) project.
#
# Written for this one operation rather than reusing apply-one-migration.sh,
# because that script holds back only migrations NEWER than the target, on the
# assumption that anything older is already applied. That assumption is false
# here: 20261122000001 is OLDER and still pending, so the general script would
# have applied it too -- and it is not additive (it backfills end_time on ~102
# existing appointment rows, inserts an app_config row, and replaces two
# triggers and three RLS policies). Only 20261129000001 was approved.
#
# Already-applied migrations are deliberately LEFT in place: removing them would
# leave the remote history holding versions with no local file, which the CLI
# reports as a mismatch.
#
#   ./scripts/push-20261129000001.sh --dry-run
#   ./scripts/push-20261129000001.sh
set -euo pipefail

DRY="${1:-}"

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MIGRATIONS="$ROOT/supabase/migrations"
HELD="$ROOT/.migrations-held"

# The pending migrations that were NOT approved, by version prefix.
HOLD=(20261122000001 20261201000001 20261202000001)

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

echo "Holding back (not approved):"
for v in "${HOLD[@]}"; do
  for f in "$MIGRATIONS/$v"*.sql; do
    [ -e "$f" ] || continue
    echo "  -> $(basename "$f")"
    mv "$f" "$HELD"/
  done
done

echo ""
echo "Remaining pending locally: $(ls -1 "$MIGRATIONS"/2026112*.sql "$MIGRATIONS"/20261129*.sql 2>/dev/null | wc -l) file(s) in the 2026-11-2x range"
echo ""

cd "$ROOT"
if [ "$DRY" = "--dry-run" ]; then
  echo "=== DRY RUN: nothing will be written ==="
  # --remote is REQUIRED: this CLI defaults `db push` to the local Docker
  # stack, which here is not running -- so without it the command silently
  # targets nothing instead of the linked project.
  npx supabase db push --remote --dry-run
else
  echo "=== APPLYING to production ==="
  # --yes because this CLI refuses to mutate a hosted project from an agent run
  # without it (HostedMutationConsentRequiredError). The consent it is asking
  # for was given explicitly by the user for this one migration, by name, twice:
  # once choosing to apply 20261129000001, and again choosing to apply ONLY it
  # when 20261122000001 turned out to be pending as well.
  npx supabase db push --remote --yes
fi
