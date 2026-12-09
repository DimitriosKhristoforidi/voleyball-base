#!/usr/bin/env bash
# Runs SQL tests against a throwaway local Postgres:
#   supabase/tests/base_schema.sql → supabase/migrations/*.sql (each preceded by
#   supabase/tests/before/<same name>.sql if present) → supabase/tests/*.test.sql
set -euo pipefail
cd "$(dirname "$0")/.."
PGBIN="${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
[ -x "$PGBIN/initdb" ] || { echo "Postgres binaries not found (set PGBIN)"; exit 2; }
TMP="$(mktemp -d)"
RUN_AS=()
if [ "$(id -u)" = "0" ]; then
  id pgtest >/dev/null 2>&1 || useradd -M -s /bin/false pgtest
  chown pgtest "$TMP"
  RUN_AS=(runuser -u pgtest --)
fi
cleanup() { "${RUN_AS[@]}" "$PGBIN/pg_ctl" -D "$TMP/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$TMP"; }
trap cleanup EXIT
"${RUN_AS[@]}" "$PGBIN/initdb" -D "$TMP/data" -U postgres --auth=trust >/dev/null
"${RUN_AS[@]}" "$PGBIN/pg_ctl" -D "$TMP/data" -o "-k $TMP -p 54329 -c listen_addresses='' -c timezone=UTC" -w start >/dev/null
PSQL=(psql -X -q -v ON_ERROR_STOP=1 -h "$TMP" -p 54329 -U postgres -d postgres)
"${PSQL[@]}" -f supabase/tests/base_schema.sql >/dev/null
for f in supabase/migrations/*.sql; do
  # Optional fixture that must exist right before a migration (e.g. data it archives).
  pre="supabase/tests/before/$(basename "$f")"
  [ -f "$pre" ] && "${PSQL[@]}" -f "$pre" >/dev/null
  "${PSQL[@]}" -f "$f" >/dev/null
done
shopt -s nullglob
for t in supabase/tests/*.test.sql; do
  echo "→ $t"
  "${PSQL[@]}" -o /dev/null -f "$t"
done
echo "SQL TESTS PASS"
