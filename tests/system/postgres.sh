#!/usr/bin/env bash
# Isolated PostgreSQL 16 on a private Unix socket. No system service or external inference.
set -euo pipefail
umask 077
bin="${PGBIN:-/usr/lib/postgresql/16/bin}"
work=$(mktemp -d /tmp/promaic-pg.XXXXXXXX)
cleanup() {
  if [[ -e "$work/data/postmaster.pid" ]]; then
    "$bin/pg_ctl" -D "$work/data" -m fast -w stop
  fi
  rm -rf -- "$work"
}
trap cleanup EXIT
"$bin/initdb" --no-locale --encoding=UTF8 --auth-local=peer --auth-host=reject --data-checksums -D "$work/data" >"$work/init.log"
"$bin/pg_ctl" -D "$work/data" -l "$work/postgres.log" -o "-k $work -c listen_addresses='' -p 5443" -w start
export PROMAIC_PG_TEST_FILE="$work/test.json"
printf '{"host":"%s","database":"postgres","user":"%s","port":5443}\n' "$work" "$(id -un)" > "$PROMAIC_PG_TEST_FILE"
npm run test:postgres
node scripts/benchmark-platform.js --quick
node --test tests/e2e/platform.test.js
export PROMAIC_MASTER_FILE="$work/secret"
export PROMAIC_PG_FILE="$PROMAIC_PG_TEST_FILE"
openssl rand -base64 32 > "$PROMAIC_MASTER_FILE"
node code/backend/platform/manage.js init-pg
node code/backend/platform/manage.js codes 1 > /dev/null
node code/backend/platform/manage.js verify
node code/backend/platform/manage.js backup "$work/campus.sqlite"
unset PROMAIC_PG_FILE
PROMAIC_DATA="$work" node code/backend/platform/manage.js verify
