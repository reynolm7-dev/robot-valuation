#!/usr/bin/env bash
# Two real connections at the same moment. A hold that is being put on, and someone who promises the stock, reports on the order or marks it
# sent: they wait, then are refused. $1: the database.
set -euo pipefail
DB=$1; q() { psql -tAq -d "$DB" -v ON_ERROR_STOP=1 "$@"; }
OUT=$(mktemp -d); trap 'rm -rf "$OUT"' EXIT
SITE="(select id from public.monitor_sites where name = 'Race holds')"; ME="select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);"
waits() { for _ in $(seq 100); do [ "$(q -c "select count(*) from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'")" -ge "$1" ] && return; sleep 0.05; done; echo "holds: nothing waited, so the two were not at the same moment"; exit 1; }
q >/dev/null <<'SQL'
insert into public.monitor_sites (name, token_sha256, settings) values ('Race holds', repeat('7', 64), '{"jobs":[{"id":"a","name":"A"}]}');
insert into public.monitor_site_members (site_id, user_id) select id, '00000000-0000-0000-0000-0000000000a1' from public.monitor_sites where name = 'Race holds';
insert into public.monitor_records (site_id, kind, id, body, who) select id, 'item', 'bar', '{"name":"Bar","unit":"kg"}', 'x' from public.monitor_sites where name = 'Race holds';
insert into public.monitor_records (site_id, kind, id, body, who) select id, 'stock-move', 'm', '{"item":"bar","qty":100,"why":"count","seq":1}', 'x' from public.monitor_sites where name = 'Race holds';
insert into public.monitor_records (site_id, kind, id, body, who) select id, 'inspection', 'c', '{"order":"a","batch":"","good":1}', 'x' from public.monitor_sites where name = 'Race holds';
SQL
q -c "$ME select public.monitor_release_plan($SITE, 1, 'k', '{\"orders\":[{\"job\":\"a\",\"name\":\"A\",\"steps\":[{\"station\":\"l\"}]}]}', '[]');" >/dev/null
( q -c "$ME begin; select public.monitor_save_record($SITE, 'hold', 'h1', '{\"about\":\"item:bar\",\"why\":\"Rust\",\"open\":true}'); select public.monitor_save_record($SITE, 'hold', 'h2', '{\"about\":\"batch:Lot 7\",\"why\":\"Cracks\",\"open\":true}');
  select public.monitor_save_record($SITE, 'inspection', 'c', '{\"order\":\"a\",\"batch\":\"Lot 7\",\"good\":1}', 1); select pg_sleep(2); commit;" > "$OUT/hold" ) & H=$!
sleep 0.4
q -c "$ME select public.monitor_reserve($SITE, '{\"id\":\"1\",\"job\":\"a\",\"item\":\"bar\",\"qty\":1,\"unit\":\"kg\"}');" > "$OUT/promise" 2>&1 & A=$!
q -c "$ME select public.monitor_report_step($SITE, '{\"id\":\"r\",\"job\":\"a\",\"step\":1,\"version\":1,\"n\":0,\"what\":\"start\"}');" > "$OUT/step" 2>&1 & B=$!
q -c "$ME select public.monitor_save_settings($SITE, '{\"jobs\":[{\"id\":\"a\",\"name\":\"A\",\"sent\":{\"at\":1}}]}');" > "$OUT/sent" 2>&1 & C=$!
waits 3; wait $H; wait $A || true; wait $B || true; wait $C || true
grep -q 'no Bar is free: 100 kg is on hold' "$OUT/promise" && grep -q 'A is on quality hold, batch Lot 7: Cracks. Only a stop' "$OUT/step" && grep -q 'It can not be marked as sent' "$OUT/sent" || { echo "holds: one slipped past"; cat "$OUT"/*; exit 1; }
[ "$(q -c "select (select count(*) from public.monitor_reservations where site_id = $SITE) + (select count(*) from public.monitor_step_reports where site_id = $SITE) + (select count(*) from public.monitor_sites where id = $SITE and settings::text like '%sent%')")" = 0 ] || { echo "holds: something was kept"; exit 1; }
q -c "delete from public.monitor_sites where name = 'Race holds'" >/dev/null
echo " holds: a promise, a report and a sending at the same moment as the hold all wait for it, and are refused"
