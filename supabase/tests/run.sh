#!/usr/bin/env bash
# Tests schema.sql, monitor.sql, alerts.sql and their security rules on a throwaway local Postgres database.
#   PGHOST/PGPORT/PGUSER select the server (default: local socket, user postgres).
set -euo pipefail
cd "$(dirname "$0")"
DB="assay_rls_test_$$"
psql -q -v ON_ERROR_STOP=1 -c "create database $DB" >/dev/null
trap 'psql -q -c "drop database if exists $DB" >/dev/null; psql -q -c "drop role if exists anon; drop role if exists authenticated; drop role if exists service_role" >/dev/null 2>&1 || true' EXIT
psql -q -c "drop role if exists anon" -c "drop role if exists authenticated" -c "drop role if exists service_role" >/dev/null 2>&1 || true
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f stub-supabase.sql >/dev/null
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f ../schema.sql 2>/dev/null
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f ../schema.sql 2>/dev/null   # must be safe to re-run
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f rls.test.sql 2>&1 | tail -1
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f ../factory-workspaces.sql 2>/dev/null
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f ../factory-workspaces.sql 2>/dev/null  # must be safe to re-run
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f factory-workspaces.test.sql 2>&1 | tail -3
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f ../monitor.sql 2>/dev/null
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f ../monitor.sql 2>/dev/null  # must be safe to re-run
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f monitor.test.sql 2>&1 | tail -3
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f stub-net.sql >/dev/null 2>&1
grep -vE "create extension|cron" ../alerts.sql | psql -q -d "$DB" -v ON_ERROR_STOP=1 2>/dev/null   # pg_net, Vault and pg_cron are stubbed
grep -vE "create extension|cron" ../alerts.sql | psql -q -d "$DB" -v ON_ERROR_STOP=1 2>/dev/null   # must be safe to re-run
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f alerts.test.sql 2>&1 | tail -3
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f ../online.sql 2>/dev/null
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f ../online.sql 2>/dev/null   # must be safe to re-run
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f online.test.sql 2>&1 | tail -3
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f ../sites.sql 2>/dev/null
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f ../sites.sql 2>/dev/null   # must be safe to re-run
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f sites.test.sql 2>&1 | tail -3
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f ../api.sql 2>/dev/null
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f ../api.sql 2>/dev/null     # must be safe to re-run
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f api.test.sql 2>&1 | tail -3
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f ../jobs.sql 2>/dev/null
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f ../jobs.sql 2>/dev/null    # must be safe to re-run
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f jobs.test.sql 2>&1 | tail -3
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f ../activity.sql 2>/dev/null
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f ../activity.sql 2>/dev/null   # must be safe to re-run
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f activity.test.sql 2>&1 | tail -3
# team.sql before records.sql: stops with a plain message, having changed nothing.
out=$(psql -q -d "$DB" -f ../team.sql 2>&1 || true)
grep -q 'run supabase/records.sql first' <<<"$out" || { echo "team.sql without records.sql did not say so"; exit 1; }
[ "$(psql -tAq -d "$DB" -c "select count(*) from information_schema.columns where table_name = 'monitor_site_members' and column_name = 'role'")" = 0 ] || { echo "team.sql half ran"; exit 1; }
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f ../records.sql 2>/dev/null
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f ../records.sql 2>/dev/null   # must be safe to re-run
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f records.test.sql 2>&1 | tail -3
out=$(psql -q -d "$DB" -f ../team.sql 2>&1 || true)
grep -q 'run supabase/work.sql first' <<<"$out" || { echo "team.sql without work.sql did not say so"; exit 1; }
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f work-before.sql   # a site as it is today, with its lists in the settings
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f ../work.sql 2>/dev/null
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f ../work.sql 2>/dev/null   # must be safe to re-run
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f work.test.sql 2>&1 | tail -3
bash work-race.sh "$DB"
out=$(psql -q -d "$DB" -f ../team.sql 2>&1 || true)
grep -q 'run supabase/holds.sql first' <<<"$out" || { echo "team.sql without holds.sql did not say so"; exit 1; }
for f in plan quotes; do out=$(psql -q -d "$DB" -v ON_ERROR_STOP=1 -f ../$f.sql 2>&1 || true); grep -q 'run supabase/drawings.sql first' <<<"$out" || { echo "$f.sql without drawings.sql did not say so"; exit 1; }; done
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f ../drawings.sql 2>/dev/null
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f ../drawings.sql 2>/dev/null   # must be safe to re-run
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f drawings.test.sql 2>&1 | tail -3
node drawing-same.mjs sql | psql -tAq -d "$DB" -v ON_ERROR_STOP=1 | node drawing-same.mjs check
out=$(psql -q -d "$DB" -f ../team.sql 2>&1 || true)
grep -q 'run supabase/holds.sql first' <<<"$out" || { echo "team.sql without holds.sql did not say so"; exit 1; }
out=$(psql -q -d "$DB" -v ON_ERROR_STOP=1 -f ../stepwork.sql 2>&1 || true)
grep -q 'run supabase/holds.sql first' <<<"$out" || { echo "stepwork.sql without holds.sql did not say so"; exit 1; }
out=$(psql -q -d "$DB" -v ON_ERROR_STOP=1 -f ../running.sql 2>&1 || true)
grep -q 'run supabase/holds.sql first' <<<"$out" || { echo "running.sql without holds.sql did not say so"; exit 1; }
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f ../holds.sql 2>/dev/null
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f ../holds.sql 2>/dev/null   # must be safe to re-run
out=$(psql -q -d "$DB" -v ON_ERROR_STOP=1 -f ../stepwork.sql 2>&1 || true)
grep -q 'run supabase/running.sql first' <<<"$out" || { echo "stepwork.sql without running.sql did not say so"; exit 1; }
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f ../running.sql 2>/dev/null
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f ../running.sql 2>/dev/null   # must be safe to re-run
out=$(psql -q -d "$DB" -v ON_ERROR_STOP=1 -f ../plan.sql 2>&1 || true)
grep -q 'run supabase/stepwork.sql first' <<<"$out" || { echo "plan.sql without stepwork.sql did not say so"; exit 1; }
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f ../stepwork.sql 2>/dev/null
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f ../stepwork.sql 2>/dev/null   # must be safe to re-run
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f ../plan.sql 2>/dev/null
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f ../plan.sql 2>/dev/null   # must be safe to re-run
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f plan.test.sql 2>&1 | tail -3
node plan-same.mjs sql | psql -tAq -d "$DB" -v ON_ERROR_STOP=1 | node plan-same.mjs check
bash plan-race.sh "$DB"
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f stepwork.test.sql 2>&1 | tail -3
node stepwork-same.mjs sql | psql -tAq -d "$DB" -v ON_ERROR_STOP=1 | node stepwork-same.mjs check
bash stepwork-race.sh "$DB"
node running-same.mjs sql | psql -tAq -d "$DB" -v ON_ERROR_STOP=1 | node running-same.mjs check
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f holds.test.sql 2>&1 | tail -3
node holds-same.mjs sql | psql -tAq -d "$DB" -v ON_ERROR_STOP=1 | node holds-same.mjs check
bash holds-race.sh "$DB"
out=$(psql -q -d "$DB" -v ON_ERROR_STOP=1 -f ../team.sql 2>&1 || true)
grep -q 'run supabase/quotes.sql first' <<<"$out" || { echo "team.sql without quotes.sql did not say so"; exit 1; }
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f ../quotes.sql 2>/dev/null
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f ../quotes.sql 2>/dev/null   # must be safe to re-run
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f quotes.test.sql 2>&1 | tail -3
node quote-same.mjs sql | psql -tAq -d "$DB" -v ON_ERROR_STOP=1 | node quote-same.mjs check
bash quote-race.sh "$DB"
bash drawing-race.sh "$DB"
out=$(psql -q -d "$DB" -v ON_ERROR_STOP=1 -f ../people.sql 2>&1 || true)
grep -q 'run supabase/team.sql and supabase/money.sql first' <<<"$out" || { echo "people.sql without team.sql did not say so"; exit 1; }
out=$(psql -q -d "$DB" -v ON_ERROR_STOP=1 -f ../money.sql 2>&1 || true)
grep -q 'run supabase/team.sql and supabase/buying.sql first' <<<"$out" || { echo "money.sql without team.sql did not say so"; exit 1; }
out=$(psql -q -d "$DB" -f ../team.sql 2>&1 || true)
grep -q 'run supabase/register.sql first' <<<"$out" || { echo "team.sql without register.sql did not say so"; exit 1; }
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f ../register.sql 2>/dev/null
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f ../register.sql 2>/dev/null   # must be safe to re-run
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f register.test.sql 2>&1 | tail -3
# The demo's rules (monitor/register-change.mjs) and the database's give the same answers to the same changes.
node register-same.mjs sql | psql -tAq -d "$DB" -v ON_ERROR_STOP=1 | node register-same.mjs check
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f ../team.sql 2>/dev/null
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f ../team.sql 2>/dev/null   # must be safe to re-run
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f team.test.sql 2>&1 | tail -3
node work-same.mjs sql | psql -tAq -d "$DB" -v ON_ERROR_STOP=1 | node work-same.mjs check
grep -vE "create extension|cron" ../rules.sql | psql -q -d "$DB" -v ON_ERROR_STOP=1 2>/dev/null
grep -vE "create extension|cron" ../rules.sql | psql -q -d "$DB" -v ON_ERROR_STOP=1 2>/dev/null   # must be safe to re-run
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f rules.test.sql 2>&1 | tail -3
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f ../customers.sql 2>/dev/null
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f ../customers.sql 2>/dev/null   # must be safe to re-run
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f customers.test.sql 2>&1 | tail -3
node customers-same.mjs sql | psql -tAq -d "$DB" -v ON_ERROR_STOP=1 | node customers-same.mjs check
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f price.test.sql 2>&1 | grep -v NOTICE | tail -3
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f costs.test.sql 2>&1 | grep -v NOTICE | tail -3
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f ../buying.sql 2>/dev/null
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f ../buying.sql 2>/dev/null   # must be safe to re-run
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f buying.test.sql 2>&1 | grep -v NOTICE | tail -3
node buying-same.mjs sql | psql -tAq -d "$DB" -v ON_ERROR_STOP=1 | node buying-same.mjs check
bash buying-race.sh "$DB"
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f ../money.sql 2>/dev/null
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f ../money.sql 2>/dev/null   # must be safe to re-run
node money-same.mjs sql | psql -tAq -d "$DB" -v ON_ERROR_STOP=1 | node money-same.mjs check
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f money.test.sql 2>&1 | grep -v NOTICE | tail -3
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f ../people.sql 2>/dev/null
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f ../people.sql 2>/dev/null   # must be safe to re-run
node people-same.mjs sql | psql -tAq -d "$DB" -v ON_ERROR_STOP=1 | node people-same.mjs check
bash people-race.sh "$DB"
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f people.test.sql 2>&1 | grep -v NOTICE | tail -3
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f running.test.sql 2>&1 | grep -v NOTICE | tail -3
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f undo-buying.test.sql 2>&1 | grep -v NOTICE | tail -3
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f undo-customers.test.sql 2>&1 | grep -v NOTICE | tail -3
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f undo-work.test.sql 2>&1 | grep -v NOTICE | tail -3
