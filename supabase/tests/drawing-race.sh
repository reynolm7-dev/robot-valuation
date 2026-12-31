#!/usr/bin/env bash
# A quote is accepted at the moment its drawing's next revision is approved: whichever is first, the other waits for it. An order is
# never made on a revision already replaced. bash drawing-race.sh <database>
set -euo pipefail
Q() { psql -tAq -d "$1" -v ON_ERROR_STOP=1 -c "$2"; }
A="select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);"
S="(select id from public.monitor_sites where name = 'Drawing race')"
Q "$1" "insert into public.monitor_sites (name, token_sha256) values ('Drawing race', repeat('f', 64)); insert into public.monitor_site_members (site_id, user_id) values ($S, '00000000-0000-0000-0000-0000000000a1');
$A select public.monitor_save_drawing($S, 'd', 0, '{\"number\":\"D\",\"rev\":\"A\",\"name\":\"B\"}'); select public.monitor_move_drawing($S, 'd', 1, 1, 'review'); select public.monitor_move_drawing($S, 'd', 2, 1, 'approved');
select public.monitor_save_quote($S, 'q', 0, jsonb_build_object('customer', 'A', 'name', 'B', 'qty', 1, 'revision', '{\"drawing\":\"d\",\"n\":1}'::jsonb, 'delivery', '2999-02-01', 'valid', '2999-01-01', 'each', 100,
  'lines', (select jsonb_agg(jsonb_build_object('kind', k, 'cents', 1, 'basis', 'estimated', 'source', 'x', 'date', '2026-12-31', 'drawing', 'D, revision A')) from unnest(array['material', 'machine', 'labour']) k)));
select public.monitor_move_quote($S, 'q', 1, s) from unnest(array['awaiting', 'approved', 'sent']) with ordinality x(s, n) order by n;
select public.monitor_save_drawing($S, 'd', 3, '{\"number\":\"D\",\"rev\":\"B\",\"name\":\"B\"}'); select public.monitor_move_drawing($S, 'd', 4, 2, 'review');" >/dev/null
# Approved first, and kept open for a second: the acceptance waits, then is refused.
Q "$1" "$A begin; select public.monitor_move_drawing($S, 'd', 5, 2, 'approved'); select pg_sleep(1); commit;" >/dev/null & sleep 0.4
t=$(date +%s%N); out=$(Q "$1" "$A select public.monitor_accept_quote($S, 'q', 1, 'r', '2027-01-01T06:00Z');" 2>&1 || true); ms=$(( ($(date +%s%N) - t) / 1000000 )); wait
grep -q 'D, revision A was replaced by revision B: save a new version first' <<<"$out" || { echo "accepted while its drawing was being replaced: $out"; exit 1; }
[ "$ms" -gt 300 ] || { echo "the acceptance did not wait ($ms ms)"; exit 1; }
[ "$(Q "$1" "select coalesce(jsonb_array_length(settings -> 'jobs'), 0) from public.monitor_sites where name = 'Drawing race'")" = 0 ] || { echo "an order on a replaced drawing"; exit 1; }
Q "$1" "delete from public.monitor_sites where name = 'Drawing race'"
echo " drawings: a quote accepted while its drawing is being replaced waits, and is refused"
