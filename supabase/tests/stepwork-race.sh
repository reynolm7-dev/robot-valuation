#!/usr/bin/env bash
# Eight people report on one step at the same moment, each having seen the same thing: one is kept, seven are told. And a plan that drops
# the step while it is being started: one of the two happens, never both. $1: the database.
set -euo pipefail
DB=$1; q() { psql -tAq -d "$DB" -v ON_ERROR_STOP=1 "$@"; }
OUT=$(mktemp -d); trap 'rm -rf "$OUT"' EXIT
q >/dev/null <<'SQL'
insert into public.monitor_sites (name, token_sha256, settings) values ('Race steps', repeat('f', 64), '{"jobs":[{"id":"a","name":"A"},{"id":"b","name":"B"}]}');
insert into public.monitor_site_members (site_id, user_id) select id, '00000000-0000-0000-0000-0000000000a1' from public.monitor_sites where name = 'Race steps';
SQL
SITE="(select id from public.monitor_sites where name = 'Race steps')"; ME="select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);"
rel() { echo "select public.monitor_release_plan($SITE, $1, 'k$1', '{\"orders\":[$2]}', '[]');"; }
say() { echo "select public.monitor_report_step($SITE, '{\"id\":\"$1\",\"job\":\"$2\",\"step\":1,\"version\":$3,\"n\":$4,\"what\":\"$5\",\"good\":${6:-0},\"scrap\":0}');"; }
A='{"job":"a","name":"A","steps":[{"station":"l"}]}' B='{"job":"b","name":"B","steps":[{"station":"l"}]}'
q -c "$ME $(rel 1 "$A") $(say s a 1 0 start)" >/dev/null
P=(); for k in $(seq 8); do q -c "$ME $(say "c$k" a 1 1 count "$k")" > "$OUT/$k" 2>&1 & P+=($!); done; for p in "${P[@]}"; do wait "$p" || true; done
[ "$(q -c "select count(*) from public.monitor_step_reports where site_id = $SITE and what = 'count'")" = 1 ] && [ "$(cat "$OUT"/* | grep -c 'there is a newer report on this step')" = 7 ] || { echo "steps: not exactly one kept"; cat "$OUT"/*; exit 1; }
v=1
for n in $(seq 6); do
  q -c "delete from public.monitor_step_reports where site_id = $SITE" >/dev/null; q -c "$ME $(rel $((v + 1)) "$A")" >/dev/null; v=$((v + 1))
  q -c "$ME $(say "r$n" a $v 0 start)" > "$OUT/r" 2>&1 & R=$!; q -c "$ME $(rel $((v + 1)) "$B")" > "$OUT/p" 2>&1 & L=$!
  wait $R && r=1 || r=0; wait $L && l=1 || l=0; v=$((v + l))
  [ $((r + l)) = 1 ] || { echo "steps: round $n, started $r, dropped $l"; cat "$OUT/r" "$OUT/p"; exit 1; }
done
q -c "delete from public.monitor_sites where name = 'Race steps'" >/dev/null
echo " steps: of eight reports at once one is kept, and a step can't be started and dropped at once"
