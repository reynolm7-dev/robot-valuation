#!/usr/bin/env bash
# Two real connections at the same moment. A permission that is being taken back, and a start by that person: it waits, then is refused. And 13 hours
# sent twice at once for one day: one is kept. $1: the database.
set -euo pipefail
DB=$1; q() { psql -tAq -d "$DB" -v ON_ERROR_STOP=1 "$@"; }
OUT=$(mktemp -d); trap 'rm -rf "$OUT"' EXIT
SITE="(select id from public.monitor_sites where name = 'Race people')"; ME="select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);"; TODAY=$(TZ=Europe/Dublin date +%F)
waits() { for _ in $(seq 100); do [ "$(q -c "select count(*) from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'")" -ge "$1" ] && return; sleep 0.05; done; echo "people: nothing waited, so the two were not at the same moment"; exit 1; }
save() { echo "select public.monitor_save_record($SITE, '$1', '$2', '$3', ${4:-0});"; }
q >/dev/null <<'SQL'
insert into public.monitor_sites (name, token_sha256, settings) values ('Race people', repeat('a', 64), '{"jobs":[{"id":"a","name":"A"}]}');
insert into public.monitor_site_members (site_id, user_id) select id, '00000000-0000-0000-0000-0000000000a1' from public.monitor_sites where name = 'Race people';
SQL
q -c "$ME select public.monitor_release_plan($SITE, 1, 'k', '{\"orders\":[{\"job\":\"a\",\"name\":\"A\",\"steps\":[{\"station\":\"l\"},{\"station\":\"m\"}]}]}', '[]'); $(save person p '{"name":"P"}') $(save need run.l '{"station":"l","work":"run","permit":true}') $(save permit m '{"person":"p","work":"run","station":"l","from":"2026-01-01","state":"given"}')" >/dev/null
( q -c "$ME begin; $(save permit m '{"person":"p","work":"run","station":"l","from":"2026-01-01","state":"taken","why":"x"}' 1) select pg_sleep(1.5); commit;" >/dev/null ) & H=$!
sleep 0.4
q -c "$ME select public.monitor_report_step($SITE, '{\"id\":\"r\",\"job\":\"a\",\"step\":1,\"version\":1,\"n\":0,\"what\":\"start\",\"person\":\"p\"}');" > "$OUT/start" 2>&1 & A=$!
waits 1; wait $H; wait $A || true
grep -q 'P can not do this: their permission to run it was taken back' "$OUT/start" || { echo "people: a start slipped past"; cat "$OUT"/*; exit 1; }
q -c "$ME $(save permit m2 '{"person":"p","work":"run","station":"l","from":"2026-01-01","state":"given"}') select public.monitor_report_step($SITE, '{\"id\":\"r\",\"job\":\"a\",\"step\":1,\"version\":1,\"n\":0,\"what\":\"start\",\"person\":\"p\"}');" >/dev/null
for i in 1 2; do q -c "$ME begin; $(save time t$i "{\"person\":\"p\",\"job\":\"a\",\"step\":1,\"on\":\"$TODAY\",\"hours\":13,\"what\":\"work\",\"state\":\"sent\"}") select pg_sleep(0.7); commit;" > "$OUT/t$i" 2>&1 & done; waits 1; wait
[ "$(cat "$OUT"/t* | grep -c 'more than 24 hours')" = 1 ] && [ "$(q -c "select count(*) from public.monitor_records where site_id = $SITE and kind = 'time'")" = 1 ] || { echo "people: a day took more hours than it has"; cat "$OUT"/t*; exit 1; }
q -c "delete from public.monitor_sites where name = 'Race people'" >/dev/null
echo " people: a start at the same moment as a permission is taken back waits for it, and is refused; a day never takes more than 24 hours"
