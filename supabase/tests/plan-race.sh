#!/usr/bin/env bash
# Two real connections at the same moment. ICD-7: of two orders asking for the same 100 kg, one gets it. ICD-8: a plan released while the
# stock list does not answer leaves nothing behind. $1: the database.
set -euo pipefail
DB=$1; q() { psql -tAq -d "$DB" -v ON_ERROR_STOP=1 "$@"; }
OUT=$(mktemp -d); trap 'rm -rf "$OUT"' EXIT
q >/dev/null <<'SQL'
insert into public.monitor_sites (name, token_sha256, settings) values ('Race', repeat('c', 64), '{"jobs":[{"id":"a","name":"A"},{"id":"b","name":"B"}]}');
insert into public.monitor_site_members (site_id, user_id) select id, '00000000-0000-0000-0000-0000000000a1' from public.monitor_sites where name = 'Race';
insert into public.monitor_records (site_id, kind, id, body, who) select id, 'item', 'bar', '{"name":"Bar","unit":"kg"}', 'x' from public.monitor_sites where name = 'Race';
insert into public.monitor_records (site_id, kind, id, body, who) select id, 'stock-move', 'm', '{"item":"bar","qty":100,"why":"count","seq":1}', 'x' from public.monitor_sites where name = 'Race';
SQL
SITE="(select id from public.monitor_sites where name = 'Race')"; ME="select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);"
waits() { for _ in $(seq 100); do [ "$(q -c "select count(*) from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'")" -ge 1 ] && return; sleep 0.05; done; echo "nothing waited: the two were not at the same moment"; exit 1; }

# The first keeps its transaction open until the second is seen waiting for it.
( q -c "$ME begin; select public.monitor_reserve($SITE, '{\"id\":\"1\",\"job\":\"a\",\"item\":\"bar\",\"qty\":100,\"unit\":\"kg\"}'); select pg_sleep(1.5); commit;" > "$OUT/a" ) & A=$!
sleep 0.4
( q -c "$ME select public.monitor_reserve($SITE, '{\"id\":\"2\",\"job\":\"b\",\"item\":\"bar\",\"qty\":100,\"unit\":\"kg\"}');" > "$OUT/b" ) & B=$!
waits; wait $A; wait $B
grep -q '"held"' "$OUT/a" && grep -q 'no Bar is free' "$OUT/b" || { echo "ICD-7: both or neither got it"; cat "$OUT"/*; exit 1; }
[ "$(q -c "select count(*) || ' ' || trim_scale(sum(qty)) from public.monitor_reservations where site_id = $SITE and state = 'held'")" = "1 100" ] || { echo "ICD-7: more promised than there is"; exit 1; }
# And with nobody holding a door open: 12 at once, one gets it, 10 times over.
for n in $(seq 10); do
  q -c "delete from public.monitor_reservations where site_id = $SITE" >/dev/null
  P=(); for k in $(seq 12); do q -c "$ME select public.monitor_reserve($SITE, '{\"id\":\"$n-$k\",\"job\":\"$([ $((k % 2)) = 0 ] && echo a || echo b)\",\"item\":\"bar\",\"qty\":100,\"unit\":\"kg\"}');" > "$OUT/r$k" & P+=($!); done
  for p in "${P[@]}"; do wait "$p"; done
  [ "$(cat "$OUT"/r* | grep -c '"held"')" = 1 ] || { echo "ICD-7: round $n, not exactly one"; cat "$OUT"/r*; exit 1; }
done

# ICD-8: someone else holds the item and does not let go. The release gives up after 5 seconds and keeps nothing: no plan, no
# promise, and the promise that was there before is still there.
had=$(q -c "select id from public.monitor_reservations where site_id = $SITE and state = 'held'"); job=$(q -c "select job from public.monitor_reservations where site_id = $SITE and state = 'held'")
( q -c "begin; select 1 from public.monitor_records where site_id = $SITE and kind = 'item' for update; select pg_sleep(7); commit;" >/dev/null ) & H=$!
sleep 0.4
q -c "$ME select public.monitor_release_plan($SITE, 1, 'k', '{\"orders\":[{\"job\":\"$job\",\"name\":\"X\"}]}', '[{\"id\":\"p\",\"job\":\"$job\",\"item\":\"bar\",\"qty\":50,\"unit\":\"kg\"}]');" > "$OUT/r" 2>&1 && { echo "ICD-8: released without an answer"; exit 1; }
grep -q 'the stock list did not answer, so nothing was released' "$OUT/r" || { cat "$OUT/r"; exit 1; }
[ "$(q -c "select (select count(*) from public.monitor_plans where site_id = $SITE) || ' ' || (select string_agg(id, ',') from public.monitor_reservations where site_id = $SITE and state = 'held')")" = "0 $had" ] || { echo "ICD-8: half released"; exit 1; }
wait $H
# Once it answers, the same request goes through, and sent again it is kept once.
for _ in 1 2; do q -c "$ME select public.monitor_release_plan($SITE, 1, 'k', '{\"orders\":[{\"job\":\"$job\",\"name\":\"X\"}]}', '[{\"id\":\"p\",\"job\":\"$job\",\"item\":\"bar\",\"qty\":50,\"unit\":\"kg\"}]');" >/dev/null; done
[ "$(q -c "select (select count(*) from public.monitor_plans where site_id = $SITE) || ' ' || (select string_agg(id || trim_scale(qty), ',') from public.monitor_reservations where site_id = $SITE and state = 'held')")" = "1 p50" ] || { echo "ICD-8: not kept once"; exit 1; }
q -c "delete from public.monitor_sites where name = 'Race'" >/dev/null
echo " plan: of two at the same moment one gets the stock, and a release with no answer keeps nothing"
