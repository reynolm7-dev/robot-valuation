#!/usr/bin/env bash
# Two real connections at the same moment: two people take the same problem on, and two people change the same task. One of each pair waits, then is
# told who was first. $1: the database.
set -euo pipefail
DB=$1; q() { psql -tAq -d "$DB" -v ON_ERROR_STOP=1 "$@"; }
OUT=$(mktemp -d); trap 'rm -rf "$OUT"' EXIT
SITE="(select id from public.monitor_sites where name = 'Race work')"; as() { echo "select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000$1', false);"; }
q >/dev/null <<'SQL'
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000d7', 'race-one@example.test'), ('00000000-0000-0000-0000-0000000000d8', 'race-two@example.test');
insert into public.monitor_sites (name, token_sha256) values ('Race work', repeat('8', 64));
insert into public.monitor_site_members (site_id, user_id) select id, x::uuid from public.monitor_sites, unnest(array['00000000-0000-0000-0000-0000000000d7', '00000000-0000-0000-0000-0000000000d8']) x where name = 'Race work';
SQL
q -c "$(as d7) select public.monitor_do_work($SITE, '[{\"in\":\"work\",\"id\":\"t\",\"do\":\"add\",\"title\":\"T\",\"source\":\"person\"}]', 0);" >/dev/null
SEEN=$(q -c "select max(n) from public.monitor_work_log")
press() { q -c "$(as $1) begin; select public.monitor_do_work($SITE, '$2', $SEEN); select pg_sleep($3); commit;" > "$OUT/$4" 2>&1; }
ADD='{"in":"work","id":"ID","do":"add","title":"Grip","source":"person","issue":"R1:Grip time"}'; START='{"in":"work","id":"t","do":"start","rev":1}'
press d7 "[${ADD/ID/a},$START]" 1.5 first & A=$!
sleep 0.4
press d8 "[${ADD/ID/b}]" 0 same & B=$!
press d8 "[$START]" 0 task & C=$!
sleep 0.4; [ "$(q -c "select count(*) from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'")" = 2 ] || { echo "work: nothing waited, so the two were not at the same moment"; exit 1; }
wait $A; wait $B || true; wait $C || true
grep -q 'changed by race-one' "$OUT/same" && grep -q 'changed by race-one' "$OUT/task" || { echo "work: one slipped past"; cat "$OUT/same" "$OUT/task"; exit 1; }
[ "$(q -c "select count(*) from public.monitor_work where site_id = $SITE")" = 2 ] || { echo "work: two tasks for one problem"; exit 1; }
q -c "delete from public.monitor_sites where name = 'Race work'" -c "delete from auth.users where email like 'race-%@example.test'" >/dev/null
echo " work: of two people taking on one problem, or changing one task, at the same moment, the second is told who was first"
