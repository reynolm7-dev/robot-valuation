#!/usr/bin/env bash
# Eight connections accept the same quote at the same moment: it becomes one order. bash quote-race.sh <database>
set -euo pipefail
Q() { psql -tAq -d "$1" -v ON_ERROR_STOP=1 -c "$2"; }
A="select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);"
S="(select id from public.monitor_sites where name = 'Quote race')"
Q "$1" "insert into public.monitor_sites (name, token_sha256) values ('Quote race', repeat('e', 64)); insert into public.monitor_site_members (site_id, user_id) values ($S, '00000000-0000-0000-0000-0000000000a1');
$A select public.monitor_save_quote($S, 'q', 0, jsonb_build_object('customer', 'A', 'name', 'B', 'qty', 1, 'drawing', 'D', 'delivery', '2999-02-01', 'valid', '2999-01-01', 'each', 100,
  'lines', (select jsonb_agg(jsonb_build_object('kind', k, 'cents', 1, 'basis', 'estimated', 'source', 'x', 'date', '2026-12-31', 'drawing', 'D')) from unnest(array['material', 'machine', 'labour']) k)));
select public.monitor_move_quote($S, 'q', 1, s) from unnest(array['awaiting', 'approved', 'sent']) with ordinality x(s, n) order by n;" >/dev/null
for _ in 1 2 3 4 5 6 7 8; do Q "$1" "$A select public.monitor_accept_quote($S, 'q', 1, 'r', '2027-01-01T06:00Z') ->> 'job';" >/dev/null & done; wait
got=$(Q "$1" "select jsonb_array_length(settings -> 'jobs') || ' ' || (select count(*) from public.monitor_quote_events e where e.site_id = s.id and e.state = 'accepted') from public.monitor_sites s where name = 'Quote race'")
[ "$got" = "1 1" ] || { echo "accepted at once by eight: orders and acceptances $got"; exit 1; }
Q "$1" "delete from public.monitor_sites where name = 'Quote race'"
echo " quotes: accepted at the same moment by eight connections, it is one order"
