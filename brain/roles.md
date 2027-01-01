# Roles

- The database decides (`supabase/work.sql`, `team.sql`). `site/app/limit.js` only keeps a page from offering what it would refuse. Pages ask `mayApprove()`, `mayWork()` and `nextStep()` there, never the role itself.
- A rule about an action has two homes that must agree: `monitor/acts.mjs` and `work.sql`. `supabase/tests/work-same.mjs` presses both. Change them together.
- A technician taking a repair on is not an approval: `keepAnswer` writes no record for them, and the database would refuse one.
- Any record with a state that means "yes" (a purchase, a quote, a plan) needs its own rule in `monitor_team_records()`. Purchases were missed at first, because their yes is a state and not an approval record.
- Every member can read all of a site's settings, whatever the pages show. Nothing only some may see goes in them: `monitor_no_price` in `quotes.sql` takes an agreed price off an order whoever saves it.
- Prices and costs: pages ask `seesCosts()` and say `COSTS_FOR`. The database strips a part's price and leaves out costs, agreements and cases in `monitor_list_records`, and `monitor_keep_costs` stops a part saved without its price from losing it. A new record with money in it goes in both.
- Which workspaces a role has is `spacesFor()` in `workspaces.js`. It only tidies the menu.
- In SQL tests Halberd staff count as owners, so use user numbers no other test has made staff.
- People keeps a machine as `m:<id>`; a part's steps and orders use the bare id. Compare them through `assetOf()` in `plan-page.js`, or every machine reads as having nobody.
- What can't be shown is said to be that ("An owner or a manager sees this"), never that there is none.
- A viewer's buttons are hidden in `app.css` by `body[data-role]`, so code that binds them by id still works. A new main button on a problem, task, approval or hold goes in that list and in `tools/checks/pages/roles.cjs`.
- Who is on a site is the Team page (`site/app/team-page.js`, `#/team`), and joining is `#/team/join`. People (`#/people`) is training and skills, not accounts. Team is reached from the account menu, beside Settings, as the approved menu says.
- `monitor/team-demo.mjs` is the pretend team behind the demo and the page checks. It refuses in the words of `team.sql`, and its test reads them there. Change both together.
- A change to your own role reloads the page: every page follows the role it was opened with.
- Your site's data (`site/app/site-data-page.js`, `#/site-data`) is where an owner takes a copy or deletes the site. Raw readings expire after 7 days and robots keep sending, so the count of files moves by itself: never treat a change in it as somebody's change, nor a lower one as a lost file (`monitor/sitecopy.mjs`).
- An invite code is kept only in the page until it is reloaded. Never write one to storage, the address or the log.
- Items in the inbox can have an urgency with no mark (`ok`, `idea`). `mkSvg` has none for them: it once stopped Overview from loading for a signed-in site. Demos did not show it.

See [[approvals]], [[next-step]] and [[inbox]].
