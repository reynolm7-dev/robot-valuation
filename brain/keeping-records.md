# Keeping records on real sites

Off on the live site (`HALBERD_KEEPS` in `tools/build-site.mjs`). The switch, backup and restore: `docs/platform/31-keeping-records.md`.

- `npm run check:real-db` runs the real pages against a real Postgres built from `supabase/`. A page check with a pretend backend answers whatever the page hopes for; this one found eight faults those had missed. Extend it when a page starts keeping something new.
- Run it by itself. Beside the full set the machine is too busy and pages time out. A run cut off leaves a `halberd_check_*` database behind, and then `supabase/tests/run.sh` fails with `role "anon" already exists`: drop it.
- Supabase cuts any answer that returns rows at 1,000, without a word. A function that returns one json value is not cut. Lists that can grow use json (`monitor_read_records`).
- Only the newest 10 plans are read. What must outlive them is kept with the order (`finished.good`).
- A limit on a log only works if the log keeps more than the limit: the activity log keeps 1,000 and takes 300 a minute.
- Before changing a switch in `pages.yml`, run the full set against a build with it on (`HALBERD_KEEPS=1 npm run build`). The deploy runs the same checks, and the pretend backend in `trial-backend.cjs` must know the functions the pages then call.
- To see which stage an order is at, read `.jb-stages [aria-current=step]`. Every stage's name is on the page, so looking for the word proves nothing.
