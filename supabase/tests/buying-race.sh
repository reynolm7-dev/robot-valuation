#!/usr/bin/env bash
# Two real connections at the same moment: one delivery checked by two people goes into stock once, one written down twice counts once, and an
# order isn't placed with a supplier being stopped. $1: the database.
set -euo pipefail
DB=$1; q() { psql -tAq -d "$DB" -v ON_ERROR_STOP=1 "$@"; }
OUT=$(mktemp -d); trap 'rm -rf "$OUT"' EXIT
SITE="(select id from public.monitor_sites where name = 'Buy race')"; ME="select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);"
q >/dev/null <<SQL
insert into public.monitor_sites (name, token_sha256, settings) values ('Buy race', repeat('4', 64), '{}');
insert into public.monitor_site_members (site_id, user_id, role) select id, '00000000-0000-0000-0000-0000000000a1', 'owner' from public.monitor_sites where name = 'Buy race';
$ME
select public.monitor_save_record($SITE, 'item', 'bar', '{"name":"Bar","unit":"kg"}'), public.monitor_save_record($SITE, 'stock-move', 'm', '{"item":"bar","qty":0,"why":"count","seq":1}');
select public.monitor_save_record($SITE, 'supplier', 'a', '{"name":"A","state":"approved","why":"x","evidence":"x","until":"2999-01-01"}');
select public.monitor_save_record($SITE, 'purchase', i, '{"item":"bar","name":"Bar","unit":"kg","qty":1000,"cost":1,"supplier":"A","state":"draft"}') from unnest(array['p', 'w']) i;
select public.monitor_save_record($SITE, 'purchase', i, '{"item":"bar","name":"Bar","unit":"kg","qty":1000,"cost":1,"supplier":"A","state":"approved"}', 1) from unnest(array['p', 'w']) i;
select public.monitor_save_record($SITE, 'purchase', 'p', '{"item":"bar","name":"Bar","unit":"kg","qty":1000,"cost":1,"supplier":"A","state":"ordered"}', 2);
SQL
both() { P=(); for k in 1 2 3 4; do q -c "$ME $1" > "$OUT/$k" 2>&1 & P+=($!); done; for p in "${P[@]}"; do wait "$p" || true; done; }
for n in $(seq 5); do
  both "select public.monitor_goods($SITE, '{\"do\":\"arrive\",\"id\":\"r$n\",\"purchase\":\"p\",\"qty\":10,\"on\":\"2026-12-01\"}');"
  both "select public.monitor_goods($SITE, '{\"do\":\"check\",\"id\":\"r$n\",\"good\":9,\"saw\":\"x\",\"why\":\"y\",\"paid\":1}');"
  ! grep -qi error "$OUT"/* || { echo "a press sent twice was refused"; cat "$OUT"/*; exit 1; }
done
saw=$(q -c "select trim_scale(public.monitor_stock_on_hand($SITE, 'bar')) || ' ' || (select (body ->> 'received') || ' ' || (body ->> 'waiting') || ' ' || (body ->> 'aside') from public.monitor_records where site_id = $SITE and kind = 'purchase' and id = 'p')")
[ "$saw" = "45 45 0 5" ] || { echo "counted more than once, or not at all: $saw"; exit 1; }
# The supplier is stopped while someone marks the order placed: the second waits, and sees it.
( q -c "$ME begin; select public.monitor_save_record($SITE, 'supplier', 'a', '{\"name\":\"A\",\"state\":\"stopped\",\"why\":\"Shut\"}', 1); select pg_sleep(1.2); commit;" >/dev/null ) & A=$!
sleep 0.4
q -c "$ME select public.monitor_save_record($SITE, 'purchase', 'w', '{\"item\":\"bar\",\"name\":\"Bar\",\"unit\":\"kg\",\"qty\":1000,\"cost\":1,\"supplier\":\"A\",\"state\":\"ordered\"}', 2);" > "$OUT/w" 2>&1 && { echo "ordered from a supplier being stopped"; exit 1; }
wait $A; grep -q 'A is stopped: Shut' "$OUT/w" || { cat "$OUT/w"; exit 1; }
q -c "delete from public.monitor_sites where name = 'Buy race'" >/dev/null
echo " buying: pressed by four at once a delivery counts once, and no order goes to a supplier being stopped"
