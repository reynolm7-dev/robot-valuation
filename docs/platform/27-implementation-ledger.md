# Implementation ledger

What each requirement has in the code, and the evidence for it. The specifications are kept privately; this file names only their
numbers and dates, in our own words. A screen that exists is not evidence. Update the row in the same commit as the code.

**Verified**: a test that runs on every push covers it. **Unverified**: built, but the deciding test has not been run.
**Partial**: some of it. **Missing**, **blocked** (waits for a decision or a real site), **deferred** (not current scope).
"Not live" means on a branch, or behind a build flag that is off.

## Slice 1: check the data at the door (31 December 2026, live)

| Requirement | Source | Component | Test | Status |
|---|---|---|---|---|
| ICD-6, a message in a format we don't know is refused and kept | WP00-03, 31 Dec 2026 | `supabase/monitor.sql`, `monitor/readers.mjs` | `supabase/tests/monitor.test.sql`, `monitor/readers.test.mjs`, `tools/checks/pages/readers.cjs` | Verified on a test database. Not tried live by a signed-in customer |

## Slice 2: the register of machines (31 December 2026, live)

| Requirement | Source | Component | Test | Status |
|---|---|---|---|---|
| CDD-2, a new controller keeps one machine and one history | WP00-02, 31 Dec 2026 | `monitor/register.mjs`, `monitor/register-change.mjs`, `supabase/register.sql`, `site/app/register-page.js` | `monitor/register.test.mjs`, `supabase/tests/register.test.sql`, `tools/checks/pages/register.cjs` | Verified |
| CDD-3, a move keeps the ID and the old place | WP00-02 | the same | the same | Verified |
| CDD-6, a state not on the list cannot be saved | WP00-02 | `supabase/register.sql`, `supabase/records.sql` | `register.test.sql`, `records.test.sql` | Verified for machines and records. Other states: not mapped yet |
| ICD-5, readings from an unknown machine wait for a person | WP00-03, 31 Dec 2026 | `placeReadings`, `waiting` in `monitor/register.mjs`; the inbox item in `site/app/needs-readers.js` | the three above | Verified. See the 7 days below |
| MSI-001, Halberd's own ID is added on arrival, never by the reader | WP00-03 | the ID is found when readings are read, not written into them | `register.test.mjs`, `register-same.mjs` | Partial: a different way to the same answer. See the decisions |
| MSR-001, one identity for a machine everywhere | charter, 31 Dec 2026 | app pages, customer job links (`jobs.sql`), rules (`rules.sql`) | `register.test.sql`, `rules.test.sql` | Partial. See the gaps |
| ICD-3, one site cannot see or change another's | WP00-03 | row-level security and the member check in every function | `register.test.sql`, `team.test.sql` | Verified |

**Decisions**
- A person starts the register. Until then the site works as it did, so nothing goes aside by surprise.
- The link from a name to a machine is looked up when readings are read, not stamped into them. A late or corrected link then works on
  readings already stored, and what the reader sent is never altered.
- Pages, settings and web addresses go on using the first serial number a robot had. The Halberd ID is shown on the register.
- A new controller keeps the machine. A new machine in its place gets a new ID and names the one it replaced.
- Links are ended or marked wrong, never removed. Machines are retired, never deleted. Deleting a site takes its register.
- The hour of a change counts on both sides, because readings are summed by the hour.
- If the register cannot be read, the site does not open. Showing readings under the wrong machine would be worse.

**Failure modes covered by tests**: two people changing one machine, one name claimed twice, half a batch, a stranger, a signed-out
caller, a viewer once roles are on, a delete with the server's own key, and the demo's rules against the database's (32 changes).

**Live**: the database functions match these files, and were tried there as a member, a stranger and signed out, then undone. No site
has started its register yet.

**To go back**, build with `HALBERD_REGISTER=0`: every page shows what it showed before. The tables stay. Nothing existing is altered or removed.

**Gaps**
- The place on the register and the place on the map are two separate things. The imported equipment list is not joined to it.
- Gateway readings are deleted after 7 days, linked or not. Hourly summaries are not.
- A retired robot stays on Fleet until its readings are older than the six weeks loaded.
- Who may change the register follows the roles, live since 1 January 2027.
- Tried on simulated data and a test database only. No real factory's readings yet.

## The rest, as found on 31 December 2026

A first reading of the code against the requirements that have wording. Rows marked partial need their own look before work starts.

| Requirement | What exists | Status |
|---|---|---|
| MSR-002, several organisations and sites | Sites kept apart by the database, several to a person; no organisation above a site | Partial |
| MSR-003, owner, legal entity and operator told apart | | Missing |
| MSR-004, sharing under control | Share links and customer job links; roles live (slice 14) | Partial |
| MSR-005, where and when each reading came from | Times, reader version, units on gateway readings, provenance marks in the app | Partial |
| MSR-006 and ICD-9, never writes to a machine | `monitor/readonly.test.mjs`, `connector.test.mjs` | Verified on simulators |
| MSR-007, a quote followed to production | An accepted quote is one order, which names the quote and its version; its cost so far is shown beside the quoted cost (slice 5) | Partial: no customer record |
| MSR-008, versioned quotes with approval | `supabase/quotes.sql`, `monitor/quote.mjs` (slice 5) | Partial: works in the demos and on a test database |
| MSR-009, planned, forecast, actual and estimate apart | `monitor/metrics.mjs`, marks in the app | Partial |
| MSR-010, scheduling limits | `monitor/capacity.mjs`: set-up, shifts, the queue at each station, closed days, people trained and here, material to come, holds (slice 23). Tools and fixtures are not counted | Partial |
| MSR-011, work done is recorded | Records built, not live for real sites; reports at each step (slice 7) | Partial |
| MSR-012, design revisions | `supabase/drawings.sql`, `monitor/drawing.mjs` (slice 6) | Partial: works in the demos and on a test database; the file itself is not kept |
| MSR-013, templates never overwrite | | Missing |
| MSR-014, George answers from evidence and only what you may see | Answers name their source; what the database keeps from a person is not in the page for George to read | Partial |
| MSR-015, consequential actions approved | `monitor/approvals.mjs`; enforced by the database since roles went live on 1 January 2027 (slice 14) | Verified on test data |
| MSR-016 to MSR-020 | | Deferred |
| CDD-1, every table and kind of record has one owner | Listed in `monitor/owners.test.mjs`, which fails on a new one nobody owns. The private data dictionary has `monitor_plans` and `monitor_reservations`; the three quote tables are to be added | Verified |
| CDD-4, an empty value never shows as 0 | `tools/checks/trial-site.cjs`: every page of a site with no robot, and every page of a busy site with gaps (one weekday lost for both robots, one robot silent for its last four days). `monitor/{scorecard,anomaly,business,signals,explain,orderplan}.test.mjs` for the arithmetic | Verified on the reference site for days. Planned hours with no reading are left out of longer periods too: see slice 8 |
| CDD-5, a hundred lines add up in any order | `monitor/quote.test.mjs`: a hundred lines in 200 orders, whole cents only | Verified |
| ICD-1, ICD-2 | Data check slice | Verified |
| ICD-4, a day cut off loses and repeats nothing | `monitor/offline-day.test.mjs`: 24 simulated hours, with a restart and three lost answers. Still to run for a real day with a real reader | Verified on a simulated clock |
| VT-MS and FT tests | Titles only: no steps to run yet | Blocked |
| The numbers reserved for subsystems 02 to 11 | About 1,577 numbers with no wording. Nothing is claimed against them | Blocked |

## Slice 3: one name in alerts, reports and the API (31 December 2026, live)

| Requirement | Source | Component | Test | Status |
|---|---|---|---|---|
| MSR-001, one identity for a machine everywhere | charter, 31 Dec 2026 | `monitor_robot_known` in `supabase/alerts.sql`, used by alerts, `rules.sql` and `api.sql`; `monitor/pull.mjs`, `weekly.mjs`, `publish.mjs`; `robot.name` in `monitor/register.mjs` | `rules.test.sql`, `register.test.sql`, `monitor/pull.test.mjs`, `monitor/weekly.test.mjs`, `monitor/alert-preview.test.mjs` | Verified on a test database |

- The name given in the app comes first, then the register's, then model and serial number. A name never costs an alert: if it cannot be
  worked out, the alert goes out with the serial number, as before.
- An alert's text keeps the model and the serial number the controller sent beside the name. Once a day means once a robot, so a
  new name or a new controller sends nothing twice.
- A site with several robots now gets one weekly report each. Before, their hours were added together in one.
- Found on the way: Halberd's reporting key could not read any table on the live database, so the weekly report could not be made
  there. The key now reads uploads, names and the register, and saves reports, and nothing else.

**Live**: the database functions match these files, and were tried there on a made-up site, then undone. No report has been made from
a real site yet.

**To go back**: run the earlier `alerts.sql`, `rules.sql` and `api.sql`. No stored data changes.

## Slice 4: stock promised to orders, and released plans (31 December 2026, live in the demos)

| Requirement | Source | Component | Test | Status |
|---|---|---|---|---|
| ICD-7, two orders ask for the same stock at the same moment and one gets it | WP00-03, 31 Dec 2026 | `monitor_reserve`, `monitor_hold` in `supabase/plan.sql` | `supabase/tests/plan-race.sh`: two real connections, one waiting for the other, then 12 at once ten times over. It fails with the lock taken out | Verified on a test database |
| ICD-8, a release with no answer about stock leaves nothing half released | WP00-03 | `monitor_release_plan` in `plan.sql` | `plan-race.sh`: the stock row is held by someone else, the release gives up after 5 seconds, no version and no promise is kept, the earlier promise stands | Verified on a test database |
| MSI-006, a promise of stock: given, or refused with what is free; a repeat is kept once; an order that closes frees it | WP00-03, plan 04 | `plan.sql`, `monitor/reserve.mjs`, `site/app/plans.js`, `stock-page.js` | `plan.test.sql`, `plan-same.mjs`, `monitor/reserve.test.mjs`, `tools/checks/pages/plan.cjs` | Verified |
| MSI-007, a released plan: versions never change, only the next one is taken, a step that has begun stays | WP00-03, plan 04 | the same, and `site/app/plan-page.js` | the same | Partial: see the gaps |
| MSI-004, stock free to use | WP00-03 | `monitor_stock_free`, `stockFree` | the same | Partial: stock on hold came in slice 13; what is coming, and when, is not sent with it |

**Decisions**
- Two tables of their own, not records: a record can be saved by any member, which would pass the rules by.
- One promise of one material to one order at a time, so what the order records as used can be taken off it.
- An order whose material is short or not known is left out unless a person ticks it. Then what is free is held, and what is missing is said.
- With roles on, an owner or a manager releases a plan and a technician may promise stock. The specifications do not say who, so this is ours.
- A plan's start and finish are for the order. Its steps come from the part's route, with no time of their own.

**Gaps**
- Works in the demos. `plan.sql` is on the live database, but a real site also needs records switched on, and the two have not been tried together by a signed-in member in the app.
- Drawing revisions came with slice 6. No stock on hold: a quality hold is on an order or a batch, not on an item.
- Using stock is recorded, never refused, so more can be promised than is there. Then both pages say so.
- The plan is a list to read by cell. It does not put a task on each person's list.

**To go back**: drop the trigger `monitor_jobs_free_stock`, the functions of `plan.sql` and its two tables. Nothing else uses them.

## Slice 5: quotes (31 December 2026, live in the demos)

| Requirement | Source | Component | Test | Status |
|---|---|---|---|---|
| CDD-5, a hundred lines add up to the same cent in any order | WP00-02, 31 Dec 2026 | `sums` in `monitor/quote.mjs`; whole cents checked in `supabase/quotes.sql` too | `monitor/quote.test.mjs` | Verified |
| MSI-012, a line says its kind, amount, currency, source, date and what sort of figure it is; one that is missing is kept as not known | WP00-03, plan 07 | `monitor_quote_clean`, `clean`, `draftLines`, `site/app/quote-page.js` | `quote-same.mjs` (60 requests, 36 refused, demo and database alike), `quote.test.mjs`, `tools/checks/pages/quotes.cjs` | Partial: lines carry no drawing revision of their own, so one made for another revision isn't refused |
| MSR-008, versions that never change, and approval of one exact version | plan 07 | `monitor_save_quote`, `monitor_move_quote` | the same, and `quotes.test.sql` for who may | Verified on a test database |
| MSR-007, an accepted quote becomes one order | plan 07 | `monitor_accept_quote`, `site/app/quotes.js` | `quote-race.sh`: eight connections at once make one order. A full list keeps the quote as it was | Verified on a test database |
| Quoted and actual cost side by side, never added | WP00-02, plan 07 | `actual` in `quote-page.js`, from Profit's `costOrders` | `quotes.cjs` | Partial: only in a simulated factory |

**Decisions**
- With roles on, only an owner or a manager opens, writes or approves quotes, as they show costs and margin. The specifications do not say who, so this is ours. The person who wrote a quote may approve it: a factory may have one manager.
- Material, machine time and labour are on every quote, even when not known. A quote with any cost not known can't go for approval.
- An amount typed over a worked-out one loses its source, which has to be typed again.
- Euro only. Expired is worked out from the date, on the site's clock.

**Gaps**
- Works in the demos. `quotes.sql` is on the live database, but a real site also needs records switched on, and no signed-in member has tried it in the app.
- No customer record: the name is typed. Drawings came with slice 6. No lowest margin, so a thin one is shown and not stopped.
- Halberd does not send the quote or make a document of it. Quotes awaiting approval are in the inbox (Overview, Tasks and Approvals; live in the demos), answered on the quote itself. What was decided on a quote is on the quote, and not in the list of decisions on Approvals.
- The inbox reads every quote at once, as the list does. Past a few hundred it should ask only for those that wait.
- A quote is accepted whole. A page left open since before can still save its older list of orders over the new one, as with any order; the quote keeps its order's number.

**To go back**: drop the functions of `quotes.sql` and its three tables. An order made from a quote stays an ordinary order.

## Slice 6: drawing revisions (31 December 2026, live in the demos)

| Requirement | Source | Component | Test | Status |
|---|---|---|---|---|
| MSR-012, one approved revision at a time; approving the next replaces it, and earlier ones stay as they were | WP00-02, plan 09 | `supabase/drawings.sql`, `monitor/drawing.mjs`, `site/app/drawing-page.js` | `drawing.test.mjs`, `drawing-same.mjs` (41 requests, 21 refused, demo and database alike), `drawings.test.sql`, `team.test.sql`, `pages/drawings.cjs` | Partial: see the gaps |
| MSI-012, a cost worked out for another revision does not count; a quote on a revision not approved, or replaced, goes no further | WP00-03, plan 07 | `counts` and `stopOf`; `monitor_quote_counts` and `monitor_drawing_must` | `quote.test.mjs`, `quote-same.mjs` (94 requests, 43 refused), `drawing-race.sh`, `pages/drawings.cjs` | Verified in the demos and on a test database |
| MSI-007, a released plan names the drawing revision of each order | WP00-03, plan 04 | `draftPlan`, `release`, `changedSince`; `monitor_release_plan` | `reserve.test.mjs`, `plan-same.mjs` (52 requests, 31 refused), `pages/drawings.cjs` | Verified in the demos and on a test database |

Gaps:
- Halberd keeps where a file is, not the file: the private file store of WP00-01 is not built.
- A drawing typed by hand on a quote is allowed, and the page says it can't be checked. A drawing whose name matches no part does not reach the plan.
- No change request record: a revision says what changed, and who sent, approved, replaced or withdrew it.
- With roles on, whoever saved a revision may also approve it. The live functions match the tested ones, and a trial there, undone at once, stopped a quote on a replaced revision; no signed-in member has used it yet.

Undo: run `quotes.sql` and `plan.sql` as they were, then drop the three `monitor_drawing*` tables and their functions. No other table changes.

## Slice 7: the work at each step (31 December 2026, live in the demos)

| Requirement | Source | Component | Test | Status |
|---|---|---|---|---|
| MSI-007, a later version of the plan replaces only the steps that have not started | WP00-03, plan 04 | `keptSteps` in `monitor/stepwork.mjs`, `release` in `reserve.mjs`; `monitor_release_plan` | `stepwork.test.mjs`, `stepwork-same.mjs`, `stepwork-race.sh`, `pages/stepwork.cjs` | Verified in the demos and on a test database |
| MSI-007, the plan's steps, each with its place and the work it holds | the same | `draftPlan`, `stepsOf` | the same | Partial: hours of work, no start and finish for each step |
| MSI-008, progress and blocked work; refused when the order is closed | WP00-03, plan 05 | `supabase/stepwork.sql`, `monitor/stepwork.mjs`, `site/app/stepwork-page.js`, `needs-stepwork.js` | `stepwork-same.mjs` (82 requests, 57 refused, demo and database alike), `stepwork.test.sql`, `team.test.sql`, `pages/stepwork.cjs` | Partial: a machine out of use is not a report of its own |
| Plan 05, production execution: who, when, good and scrap, stops, no quantity counted twice, reported and machine counts apart | plan 05 | the same | the same | Partial: see the gaps |

**Decisions**
- A report gives the total so far at a step, not an amount to add, and names the last report its sender saw. So one sent twice, or by two people at once, can't count twice.
- No step takes more good parts than the step before has given, and none finishes while parts wait at it.
- An order with work reported finishes on the route it began with, even when its part's route changes. The plan says so.
- Finishing every step does not mark the order finished, and nothing reported changes the parts a cell counts by itself.
- With roles on, anyone but a viewer reports.

**Gaps**
- Works in the demos. A real site also needs `stepwork.sql` run (then `plan.sql` again) and records switched on.
- No named person is given a step, and no skill is checked. A finished step is not checked by a second person.
- An open quality hold on an order is shown on the order, and does not stop a step.
- Labour and material used at a step are not recorded there. Rework is not told apart from scrap.
- A step is one place. The other stations a route allows are not offered.
- A page left open shows the reports it was opened with. A report made on an old one is refused.

**Fixed on the way**: a page whose code came late drew over the page a person had gone on to (`still` in `site/app/app.js`, `tools/checks/late.cjs`).

**To go back**: run `plan.sql` as it was, then drop `monitor_step_reports` and its two functions. No other table changes.

## Slice 8: hours with no readings left out (31 December 2026, live)

| Requirement | Source | Component | Test | Status |
|---|---|---|---|---|
| Plan 03, a share is never worked out on hours nobody read | plan 03 | `tally`, `fleetTally` in `monitor/scorecard.mjs`; `metrics.mjs`, `model.mjs`, `why.mjs`, `dayone.mjs`, `george.mjs`, `shifts.mjs` | `{scorecard,metrics,model,why,dayone,george,shifts}.test.mjs` | Verified on test data |
| Each page with these figures says how many hours are missing | the same | `unreadNote` on Overview, Fleet, Today, Line, Intelligence, Periods, Scorecard and a robot's page | `TRIAL_ONLY=gappy` in `trial-site.cjs` | Verified on the reference site with gaps |

**Decisions**
- Planned hours with no reading are left out of uptime, utilisation, OEE and downtime cost (decided by the owner, 31 December 2026).
- Hours outside the plan with no reading stay on the clock as not running, because a cell switched off for the night sends nothing.
- The demos have no missing planned hours, so their figures do not change.

**Gaps**
- Halberd cannot tell a robot that was switched off in planned time from a reader that failed. Its uptime can look better than it was. The missing hours are shown beside the figure, and the silent reader stays in the inbox.
- Not checked on a real factory's data.

The Today page moved to its own file, loaded when opened, to keep the start within its budget (160 KB of 165).

## Slice 9: the four workspaces (live 1 January 2027)

| Requirement | Source | Component | Test | Status |
|---|---|---|---|---|
| UX-WS-1 to 4, 6 and 7 | UI-00, UI-02 | `site/app/workspaces.js` (menus, and the workspace each address belongs to), `workspace-bar.js`, `workspace-page.js` | `tools/checks/pages/workspaces.cjs` at 375, 768 and 1,440 px, four demos and one customer's site | Verified in the demos and on a test customer's site |
| UX-WS-5, what a person may open | the same | slice 18 | slice 18 | Verified on test data |
| Command's first page, from figures already held | UI-00 | `site/app/business-page.js` | the same check, against Financials and Approvals | Verified in the demos |

**Decisions**
- The normal build has them. `HALBERD_WORKSPACES=0` builds the earlier menu, and then the built site holds none of this code.
- A menu lists only pages that work on that site. Suppliers, Engineering, Projects, Templates, Integrations and Sites are not listed, because they do not exist.
- Every earlier address still works. Tasks is called Inbox, Stock is Materials and Readers is Data health.
- The last workspace is remembered on the device, not on the account.

**Gaps**
- A menu hides nothing by role. It is not access control.

**To go back**: build with `HALBERD_WORKSPACES=0`. `tools/checks/pages/oldmenu.cjs` builds that and presses through it on every run.

**Found and fixed before it went live**
- Sentences and buttons sent people to pages by names the new menu does not have.
- Dismiss in the Inbox's panel did nothing, and high priority work was not listed first.
- On a phone the form that makes a task opened under the menu bar.
- Something opened while a page was being drawn again was thrown away. This was so with the earlier menu too.
- A temperature that was not read showed as "undefined at NaN", or counted as 0.
- After an answer on a customer's site the focus was lost, and two steps of the demo's tour pointed at nothing.

**Went live** on 1 January 2027: the database first (migration `customers`), then the site (`2c81492`). On the live site `workspaces.cjs` (143), `customers.cjs` (102), `jobrecord.cjs` (132), `stepwork.cjs` (175), `holds.cjs` (171), `first-look.cjs` (23) and `openbox.cjs` (2) had no failure. The switch moved between all four parts in the four demos, `#/orders/<id>` opened the job, and a pretend sign-in for each of four roles was offered what that role allows. No signed-in customer has used it.

## Slice 10: the workspaces' first pages read well (31 December 2026, built, switched off)

| Requirement | Source | Component | Test | Status |
|---|---|---|---|---|
| UX-OV-1 to 4 | UI-02 | `monitor/lead.mjs` (the opening sentences), `site/app/overview-head.js`, `command.js` | `monitor/lead.test.mjs`, `tools/checks/pages/spacepages.cjs` | Verified in four demos and on test customers' sites |
| UX-OV-5, five people | UI-02 | none | none | Open: needs people who have not seen Halberd |
| A list that could not be read is named, and never counted as 0 | UI-02, CDD-4 | `site/app/areas.js`, `business-page.js` | the same check, with one list and then every list failing | Verified in the demo |
| 40 orders, long names, the dark look, a phone | UI-02 | the first page of each workspace | the same check, with contrast measured on both looks | Verified on test data |

**Gaps**
- The first figure and the sentence cover the last 7 days. The plan asks for this shift, and no plan by shift is kept yet.
- What could stop the rest of the shift is not on the Overview yet.
- Contrast is measured on the first page of each workspace only.

## Slice 11: the inbox in six groups (live 1 January 2027)

| Requirement | Source | Component | Test | Status |
|---|---|---|---|---|
| UX-IN-1, 2, 3 | UI-02 | `monitor/inbox-groups.mjs`, `monitor/inbox-jobs.mjs` (a job that waits for a yes is counted), `site/app/inbox-view.js` | `monitor/inbox-groups.test.mjs`, `tools/checks/pages/inboxpage.cjs` | Verified in four demos and on a test customer's site |
| UX-IN-4, 5, 6 | UI-02 | `site/app/inbox-view.js`, `tasks-page.js` | `tools/checks/pages/inboxpage.cjs`: a repair recorded in six presses or fewer, "Not a problem" here, on Overview and on the map, and stock blocked | Verified in the demo |
| UX-IN-7, what the inbox opens on for each role | UI-02 | slice 18 | slice 18 | Verified on test data |
| Undo for ten seconds | UI-02 | `undoOf` | the same check: an answer, a yes | Partial: a recorded repair is not undone from here |

**Decisions**
- A task given to someone else is In progress, even before they start it.
- What needs nobody yet stays below the six groups, folded, and is not counted.
- There is no filter by site, because one site is open at a time. The header chooses it.

**Gaps**
- A repair that did not hold is under Recently changed only when its task was closed in the last 24 hours. The time of the verdict is not kept.

## Slice 12: how fresh a reading is, and what kind of figure it is (live 1 January 2027)

| Requirement | Source | Component | Test | Status |
|---|---|---|---|---|
| One freshness rule: Live, Delayed, Disconnected, Unknown, Simulated, Historical, and a closed site is not a fault | UI-01 section 6, WP00-02 section 7 | `monitor/freshness.mjs`, used by `connections.mjs`, `readers.mjs`, `scorecard.mjs` and `site/app/fresh.js` | `monitor/freshness.test.mjs` (13 tests) | Verified; Historical by unit test only |
| The label and its time on Overview, Map, Fleet, each record, Connections, Readers and each inbox item | UI-01, UI-02 | `site/app/fresh.js` and those pages | `tools/checks/pages/fresh.cjs`: readings 20 minutes, 3 hours and 30 hours old, none at all, one silent robot beside a live one, a closed site, four demos | Verified on a test customer's site and in the demos |
| Old readings turn figures soft and drop the change against normal; what a silent machine does now reads "Not known" | UI-01 | the same, `app.css` | the same | Verified |
| One set of evidence words: Observed, Calculated, Estimated, Predicted, Recommended | UI-01 section 7 | `command.js`, `system-page.js`, `george-kit.js` | the same | Verified |

**Decisions**
- The earlier menu keeps its earlier words and rules.
- A problem already found stays on the page when readings stop. Only "fine" becomes "Not known".
- `work-page.js` is a file of its own: the largest file is 47 KB compressed, for one more request.

**Gaps**
- A silent robot on the floor is pale and labelled. UI-01 asks for an outline only, which needs new pictures.
- A machine read every few seconds has no shorter limit of its own yet.
- A suggestion made from old readings still waits for a yes. It does not say how old they are.

## Slice 13: holds that stop work (live 31 December 2026)

| Requirement | Source | Component | Test | Status |
|---|---|---|---|---|
| UX-QA-2, an order on hold can't be sent until the hold is cleared, with a name and a reason | UI-03 | `monitor/holds.mjs`, `monitor/orderplan.mjs`, `supabase/holds.sql`, `site/app/{holds-ui,orders-page}.js` | `monitor/holds.test.mjs`, `supabase/tests/{holds.test.sql,holds-same.mjs,holds-race.sh}`, `tools/checks/pages/holds.cjs` | Verified on test data |
| The same order: only a stop can be reported at its steps | plan 05 | `monitor/stepwork.mjs`, `supabase/stepwork.sql`, `site/app/stepwork-page.js` | the same | Verified on test data |
| UX-MT-3, a batch on hold leaves "free to use" at once, and its orders are listed | UI-03 | `monitor/reserve.mjs`, `monitor/stock.mjs`, `supabase/plan.sql`, `site/app/{stock-page,quality-page}.js` | the same | Verified on test data |
| MSI-004, stock on hold told apart from free, and never a guess | WP00-03 | `stockFree`, `monitor_stock_free`, `monitor_stock_held` | the same | Partial: see slice 4 |
| Holds that can't be read stop the work and say so | plan 05 | `site/app/{orders,stepwork}-page.js` | `holds.cjs`, a customer's site with a pretend database | Verified on test data |

**Evidence**
- The demo and the database gave the same answer, in the same words, to 86 requests, 43 of them refused.
- A promise, a report and a sending made at the same moment as a hold all wait for it, and are refused.
- `holds.cjs`: four demos at 375, 768 and 1,440 px, two of them in the dark look, and a customer's site. 171 checks.

**Decisions**
- What is left of a batch is not known, so all that came of it counts as held, up to what is in stock.
- Promises already made stay. The page lists their orders and a person decides.
- An order that has begun stays in the plan while it is on hold, and says so.
- Who put a hold on or cleared it, and when, comes from the sign-in and not from the page.

**Gaps**
- What shows a hold can be cleared is typed. There is no file store yet.
- Anyone but a viewer can clear a hold until roles are live.
- An order on hold can still be taken off the list of open orders.
- Stock is not taken from a chosen batch, and a delivery is not inspected on arrival.
- No signed-in member has used it: a real site keeps no records yet.

**Went live** on 31 December 2026: the database first (migration `quality_holds`), then the site (`31c0798`). On the live site `holds.cjs` (demos, 156), `stepwork.cjs` (175), `lensrow.cjs` (47) and `first-look.cjs` (23) had no failure.
To undo the site, revert its commits. To undo the database, run `records.sql`, `stepwork.sql` and `plan.sql` from `0f0cdda` and drop the triggers `monitor_guard_*`.

**In the same release:** the nine Records pages keep one bar, on every width. Maintenance, Safety and Financials used to swap it for Factory's.

**After this slice:** the scorecard's wording for planned time under an hour went live on 31 December (`0f0cdda`), and was read on all four live demos.

## Slice 14: roles that hold (live 1 January 2027)

| Requirement | Source | Component | Test | Status |
|---|---|---|---|---|
| MSR-015, consequential actions approved: who may do what is decided in the database, for each action | plan 08 | `monitor/acts.mjs`, `supabase/{work,team}.sql` | `monitor/acts.test.mjs`, `supabase/tests/{work.test.sql,team.test.sql,work-same.mjs,work-race.sh}` | Verified on test data |
| The same: a yes is an owner's, or a manager's up to their limit | plan 08 | the same, and `monitor/approvals.mjs` | the same, `monitor/approvals.test.mjs`, `tools/checks/pages/roles.cjs` | Verified on test data for problems, repairs, jobs and purchases, live since 1 January 2027. Partial: no delegation or expiry |
| The same: nobody is offered a press their role would be refused | plan 08 | `site/app/limit.js`, `monitor/nextstep.mjs` and the pages that use them | `monitor/nextstep.test.mjs`, `roles.cjs` | Partial: problems, tasks, approvals and holds. Other forms say why when a save is refused |

MSR-004 (sharing) and MSR-014 (what George may show) stay partial: this slice decides who may act, not what a member may read.

**Evidence**
- The app's rules and the database's agree on 119 presses by four roles, 62 of them refused.
- A purchase can't be approved, rejected, or changed after its yes by a request made by hand.
- `roles.cjs`: an owner, a manager with a limit, a technician and a viewer against a pretend database, at 375, 768 and 1,440 px; two people at once; and a page opened before the change, which is told to reload.

**Found and fixed on the way**
- Overview never loaded for a signed-in site with an open repair whose problem had gone from the readings. Fixed on the live site on 1 January 2027, and checked there with a pretend sign-in.
- Approvals said that nothing waits while a job waited on Tasks.

**Gaps**
- A repair a technician takes on shows as "Approved" by them in the finding's stages. No approval record is written.
- The browser still works out what the readings say, though that approves and closes nothing.
- A task's owner is a name: two people whose emails start the same count as one.
- Members, viewers too, can read a site's webhook addresses.
- No signed-in member has used it.
- Start-up JavaScript is 164.1 KB with the four workspaces. The budget is 180, and it is held to 165.

**Live, 1 January 2027.** Both migrations ran, and every function matches its file. On the live site, four roles signed in against a pretend database: each was offered what its role allows, and the demos opened with no errors. `supabase/undo-work.sql` is the way back.

## Slice 15: customers

Design: [29-customers-design.md](29-customers-design.md). Live 1 January 2027, in the demos. A real site gets it only once it can keep records.

| Requirement | Source | Component | Test | Status |
|---|---|---|---|---|
| UX-CU-1: two spellings become one customer once a person confirms it | UI-03 §3 | `monitor/customers.mjs`, `supabase/customers.sql`, `site/app/customers-page.js` | `monitor/customers.test.mjs`, `supabase/tests/customers-same.mjs`, `tools/checks/pages/customers.cjs` | Verified on test data |
| UX-CU-2: "sent on time" matches the orders behind it, and opens them | UI-03 §3 | the same | the same | Verified on test data |
| UX-CU-3: no percentage with four finished orders | UI-03 §3 | the same | the same | Verified on test data |
| UX-CU-4: no price for someone without access to costs, on the page, in the record or in an export | UI-03 §3 | Quotes tab, filled only from `monitor_list_quotes`, which the database opens to owners and managers | `customers.cjs`, as a technician; `supabase/tests/team.test.sql`; slices 17 and 18 | Partial: no price on the page or in the record, and the page has no export. The agreed price is off the order since slice 17, live. Part prices, monthly costs and leases follow in slice 18, live. What the site's settings hold stays readable |

**Evidence:** the demo's rules and the database's agree on every request in `customers-same.mjs`. `customers.cjs` runs in a demo and on a pretend site, as owner, manager, technician and viewer, at 375, 768 and 1,440 px.

**Live**: `customers.sql` ran on 1 January 2027. Each function matches its file, every table still has row security, and nobody signed out can call any of it. An order marked sent is kept from then on. `supabase/undo-customers.sql` is the way back, and its test runs it both ways.

**Gaps**
- No signed-in member has used it.
- In a demo, an order taken off the list after it was sent leaves the customer's figures. On a real site it is kept.

## Slice 16: the job record

Design: [30-job-record-design.md](30-job-record-design.md). Live 1 January 2027.

| Requirement | Source | Component | Test | Status |
|---|---|---|---|---|
| UX-JB-1: from a finished job, its drawing revision, material batch and inspection result are one press away | UI-03 §6 | `site/app/job-page.js`, Overview | `tools/checks/pages/jobrecord.cjs` presses all three | Verified on test data |
| UX-JB-2: a part counted at two machines is made once | UI-03 §6 | `heard` in `monitor/business.mjs` and `lastSteps` in `monitor/stepwork.mjs`, read by `orderPlan` for every page | `monitor/business.test.mjs`, `monitor/stepwork.test.mjs` | Verified on test data |
| UX-JB-3: past its planned finish with nothing counted, a job does not read Made | UI-03 §6 | `stageOf` in the same file | the same, and `jobrecord.cjs` | Verified on test data |
| UX-JB-4: with labour not recorded, the margin line says so and gives no final figure | UI-03 §6 | `costRows` in the same file | the same, and `jobrecord.cjs` as an owner | Verified on test data |
| UX-JB-5: opened from Work, Site or Command, a job has one address | UI-03 §6 | `#/job/<id>`; `#/orders/<id>` goes there | `jobrecord.cjs`, from Orders, Jobs and the old address; `workspaces.cjs`, from a page of Work, Site and Command with the workspaces on | Verified on test data |

**Gaps**
- Budgeted, committed and planned costs are not kept for a job, and the Costs tab says so.
- Nobody's hours on a job are recorded, so a job quoted with much labour has no final margin.
- Fixtures, and a certificate tied to one job, are not kept.
- Nothing cancels a job: one taken off the list is gone.
- Two orders running at one cell at once count the same parts, as before.
- No signed-in member has used it.

## Slice 17: the agreed price stays in the quote (UX-CU-4, live 1 January 2027)

An accepted quote used to copy its price onto the order, in the site's settings, which every member can read. Now the order names the quote and its version, and the price is read from there. The database opens quotes to owners and managers alone.

- `supabase/quotes.sql`: `monitor_accept_quote` writes no price. `monitor_no_price` takes one off any order, whoever saves the list: a page still open from before, an API key or a file. Orders saved earlier are cleaned once. `supabase/undo-price.sql` is the way back.
- `agreedPrice` in `monitor/quote.mjs` is the one place that finds it. `costOrders` in `monitor/profit.mjs` never puts a part's own price in its place.
- Profit, Business overview, the job's Commercial and Costs tabs and the quote's page say who sees the price, or that it could not be read, and never that there is none.

**Evidence, on test data:** `supabase/tests/price.test.sql` (a technician and a viewer find no price, an older page's list is cleaned, accepted twice is one order, and the way back both ways), `quote-same.mjs`, `quote.test.mjs`, `profit.test.mjs`, and `jobrecord.cjs` as owner, manager, technician and viewer, and with the quotes refused to load.

**Gaps**
- A part's own price, the factory's costs by month and its leases are records, and every member can read those. Slice 18 closes that.
- On the live site this was checked in the demos and with pretend sign-ins. No signed-in member has used it.

## Slice 18: the right person at each step (live 1 January 2027)

| Requirement | Source | Component | Test | Status |
|---|---|---|---|---|
| UX-WS-5: a person with one workspace never sees the choice page; one with two sees two | UI-02 | `spacesFor` in `site/app/workspaces.js`, `workspace-bar.js`, `workspace-page.js` | `monitor/spaces.test.mjs`, `tools/checks/pages/roles.cjs` | Verified on test data |
| UX-IN-7: the inbox's first list follows the role | UI-02 | `groupOrder` in `monitor/inbox-groups.mjs` | `monitor/inbox-groups.test.mjs`, `roles.cjs` | Verified on test data |
| UX-PL-5: someone whose training ran out yesterday is not offered for today, and not known counts as no | UI-03 | `runners` in `monitor/people.mjs`, Planning | `monitor/people.test.mjs`, `tools/checks/pages/plan.cjs` | Verified on test data |
| UX-PE-1: training that ended yesterday leaves that machine's cover today, on People and in Planning | UI-03 | `coverage` and `runners` in the same file | the same | Verified on test data |
| UX-CU-4: prices only for people who may see costs | UI-03 | `monitor_list_records` in `supabase/records.sql`, `monitor_sees_costs` and two triggers in `team.sql`, `seesCosts` in `site/app/limit.js` | `supabase/tests/costs.test.sql`, `roles.cjs` | Partial, see the gaps |

- A technician has Site. A manager has Command, Work and Site. An owner has all four, and so does a viewer: the plan names no set for a viewer, so this is an assumption.
- A technician can still change a part. Its price stays as it was, and they can't send one or remove a part that has one.
- Planning names who can run every station an order goes through on the day it starts. It warns and does not block a release. Nobody is ranked.
- Hiding a menu entry is not a permission: an address typed by hand still opens, and the database decides what it shows.

**Live:** the changed parts of `team.sql` and `records.sql` ran on 1 January 2027, and each function matches its file. Every table has row security, and nobody can call the two new functions directly. `supabase/undo-costs.sql` is the way back.

**Gaps**
- No signed-in member has used it: the live site was checked in the demos and with pretend sign-ins.
- The site's settings are still readable by every member: what a part is worth, labour and stop costs, robot prices. So are supplier prices, which technicians need to draft a request.
- Planning checks the starting day, and says when training ends before the order does. It does not know who is on shift or away.
- Nobody is assigned to an order, so nothing stops an untrained person from reporting work at a step.

## Slice 19: record keeping, ready and off (1 January 2027)

The pages that keep records, run against a real Postgres made from `supabase/`. It proves slices built earlier rather than adding a requirement of its own. How to switch it on, back it up and go back: `31-keeping-records.md`.

| What | Component | Test | Status |
|---|---|---|---|
| An order from quote to sent, kept and read again, by an owner and a manager | every page that keeps records | `tools/checks/real-db.cjs` | Verified on simulated work |
| What a technician or a viewer may not do is refused by the database and said on the page | `team.sql`, `site/app/limit.js` | the same | Verified on simulated work. A viewer still sees some buttons that are refused |
| Long lists are whole: 50,000 movements and 50,000 checks | `monitor_read_records`, `monitor_record_most` in `records.sql`, `stock-page.js` | the same, `records.test.sql` | Verified on simulated work. On the live database since 1 January 2027, where no site has used it |
| A second person's save is refused by name, and a dropped connection loses nothing | `records.js`, `api.js`, `stepwork-page.js` | the same | Verified on simulated work |
| The owner's export holds every row, and deleting leaves none | `team.sql` | the same, `team.test.sql` | Verified on simulated work. No page offers either |
| A backup restores every row, counter and rule | `restored()` in `real-backend.cjs` | the same | Verified on a local Postgres, not inside Supabase |

**Faults found and fixed:** a machine that sends nothing could not be a step or have people trained on it; an order made where no cell counts could never be finished, and lost its count ten plans later; a stock count would have been cut at 1,000 movements and stopped at 5,000; the activity log dropped lines after 30 a minute; the stock page took 18 seconds with 50,000 movements; a slow save closed the next step's form; "Failed to fetch" was shown as it came.

**Gaps:** the list at the end of `31-keeping-records.md`. No member of a real site has used any of it.

## Slice 20: the Team page (1 January 2027)

Until now a factory had to ask Halberd to add or remove someone. The database could already do it (`supabase/team.sql`, live); no page did. On the live site since 1 January 2027, where its check passes. No database change.

| What | Source | Component | Test | Status |
|---|---|---|---|---|
| MSR-004: an owner sees who is on the site, changes a role or a limit, and removes someone | plan 08, UI-00 §4 | `site/app/team-page.js` | `tools/checks/pages/team.cjs`, `real-db.cjs` | Verified on simulated work |
| MSR-004: a person joins with a code that is shown once, works once and can be cancelled | the same | the same, `#/team/join` and the start page | the same, `team.test.sql` | Verified on simulated work |
| Managers, technicians and viewers read the list and may leave; the only owner may not | UI-01 §10 | the same | the same | Verified on simulated work |
| The demo has an example team, labelled | charter: simulation is labelled | `monitor/team-demo.mjs` | `team-demo.test.mjs`, which holds its refusals to the words of `team.sql` | Verified |

The Team tab of Data health is gone; its address opens the page.

**Gaps**
- No real person has joined with a code. The sign-up email on the way is Supabase's and was not tried here.
- People are shown by the part of their email before the @, so two can look the same. The date they joined tells them apart.
- The activity log says a role was changed or a member removed, and by whom, but not whose.
- Closed by slice 21: no page let an owner take the site's data out or delete the site.

## Slice 21: an owner's copy, and deleting the site (1 January 2027)

The database could do both already (`supabase/team.sql`, live); no page did. On `main` since 1 January 2027. No database change.

| What | Component | Test | Status |
|---|---|---|---|
| An owner downloads one file with everything the site keeps | `site/app/site-data-page.js`, `monitor/sitecopy.mjs` | `sitecopy.test.mjs`, `tools/checks/pages/site-data.cjs`, `real-db.cjs` (1,630 files) | Verified on simulated work |
| A copy that is short is never called one; a dropped connection is tried again | `monitor/sitecopy.mjs` | the same | Verified |
| An owner deletes the site by typing its name, after seeing what it holds; a change by someone else stops it | `site/app/site-data-page.js` | the same | Verified on simulated work |
| Managers, technicians and viewers are refused by the database and told who can | `team.sql` | the same | Verified |

**Gaps**
- The copy can be read by other software, but Halberd has no way to load it back in.
- The whole copy is held in the browser while it is made. A site with years of readings was not tried.
- Alert emails already sent stay with the email supplier and in Halberd's mailbox. The page says so; clearing them is by hand.

## Slice 22: the privacy notice and our own lettering (live 1 January 2027)

`site/privacy.html` rewritten; lettering served from our own site (`site/app/own-fonts.js`). Test: `tools/checks/pages/outside.cjs`.

## Slice 23: planning with real dates (live 1 January 2027)

Source: plan 04, and availability from plan 08, both version 1.0.

| What | Component | Test | Status |
|---|---|---|---|
| Each step placed on its station, nothing booked twice | `monitor/capacity.mjs` | `monitor/capacity.test.mjs` (500 brackets through saw, CNC, deburr and inspection) | Verified on made-up data |
| Every order has a date or what stops it; not known is said | `site/app/plan-dates.js` | `tools/checks/pages/plan.cjs`, four demos | Verified in the demos |
| Set-up time, and a step that waits for the whole order | `monitor/part-form.mjs`, `site/app/flow-page.js` | `monitor/flow.test.mjs` | Verified |
| Days away, dates only | `monitor/people.mjs`, `monitor/crew.mjs`, `site/app/people-page.js`, `site/privacy.html` | `monitor/people.test.mjs`, `tools/checks/pages/people.cjs` | Verified in the demos |
| Days nothing runs (`closure` records) | `site/app/plan-dates.js` | `tools/checks/pages/plan.cjs` | Verified in the demos |
| George names the page for records he doesn't read | `monitor/george.mjs` | `monitor/george.test.mjs` | Verified |

Gaps: an order late only by these limits is on Planning, not yet in the inbox or on the Orders page. Public holidays are typed in, not known.
Tools, fixtures and overtime are not counted. No real factory has used it.

Found on the way: the Safety trend drew a stop on the day before when it fell after the hour of the last reading. Each bar is now a day on the
site's calendar (`site/app/command-pages.js`, checked in `tools/checks/trial-site.cjs`).

## Slice 24: buying (1 January 2027)

Source: plan 06, version 1.0.

| What | Component | Test | Status |
|---|---|---|---|
| A supplier is approved with a reason, evidence and an end; nothing is approved or ordered without it | `monitor/buying.mjs`, `supabase/buying.sql`, `site/app/buying-page.js` | `monitor/buying.test.mjs`, `supabase/tests/buying.test.sql`, `buying-same.mjs`, `tools/checks/pages/buying.cjs` | Verified on a test database and in the demos |
| Quotes side by side: whole cost for the amount, in time or not, a reason when not the cheapest | `monitor/buying.mjs`, `site/app/buying-page.js` | the same | Verified in the demos and on a test database |
| An order is changed as a new version, with why and a new yes, the supplier included | `supabase/team.sql`, `supabase/buying.sql`, `site/app/stock-page.js` | `supabase/tests/team.test.sql`, `buying-same.mjs` | Verified |
| Goods are not stock until checked; what failed is never counted or promised | `monitor/goods-in.mjs`, `monitor_goods` | `monitor/goods-in.test.mjs` (500 brackets, three suppliers, two deliveries, one with a fault), `supabase/tests/buying-race.sh` | Verified on made-up data |
| A batch traced from supplier to the order that used it | `batchStory` in `monitor/goods-in.mjs`, `site/app/quality-page.js` | `tools/checks/pages/buying.cjs` | Verified in the demos |
| A supplier's record, as counts | `suppliers` in `monitor/stock.mjs` | `monitor/stock.test.mjs` | Verified |
| Each role is offered only its own presses | `site/app/stock-page.js`, `site/app/app.css` | `tools/checks/pages/buying.cjs`, `tools/checks/real-db.cjs` | Verified against a pretend and a test database |

Faults closed: a supplier could be swapped after the yes; a delivery was saved in two steps, so an order could say received with no stock added.

Gaps: Halberd sends nothing to a supplier, and no supplier signs in. Budgets, committed cost and matching invoices are not built. An exchange rate
is typed in. Use before this has no batch, so its trace stops there. Price on a request stays readable by every member. No real factory or supplier
has used it. On the live database since 1 January 2027.

## Slice 25: running the work (2 January 2027)

Source: plan 05, version 1.0.

| What | Component | Test | Status |
|---|---|---|---|
| An instruction for a step in revisions: written, sent, approved or sent back, withdrawn; an approved one never changes | `monitor/methods.mjs`, `supabase/running.sql`, `site/app/method-page.js` | `monitor/methods.test.mjs`, `supabase/tests/running.test.sql`, `running-same.mjs`, `tools/checks/pages/running.cjs` | Verified on a test database and in the demos |
| Each report names the revision it was worked to | `monitor/stepwork.mjs`, `supabase/stepwork.sql` | the same, `tools/checks/real-db.cjs` | Verified |
| Rework counted apart from good and scrap | `monitor/stepwork.mjs` | `monitor/stepwork.test.mjs`, `running.cjs` | Verified |
| A step with checks is finished only once they pass; who finished and who checked are both kept | `monitor/stepwork.mjs`, `site/app/stepwork-page.js` | the same | Verified |
| A handover signed by two names, with what was open | `monitor/handover.mjs`, `site/app/handover-sign.js` | `monitor/handover.test.mjs`, `running.cjs`, `real-db.cjs` | Verified |
| Reports made with no connection wait, go in order, and say why when refused | `monitor/waiting.mjs`, `site/app/waiting.js` | `monitor/waiting.test.mjs`, `running.cjs` | Verified against a pretend database |

Gaps: nobody is given a step by name and no skill is checked. Labour and material at a step are not recorded. Work must already be open when the
connection goes, and handovers don't wait on a device. Checking your own step is allowed and recorded as such. The two names of a handover are typed.
One real operation in a real factory has not been tried. On the live database since 2 January 2027; on a real site it shows once record keeping
is switched on.

## Slice 26: money (2 January 2027)

Source: plan 07, version 1.0.

| What | Component | Test | Status |
|---|---|---|---|
| Quoted, budget, planned, committed and actual cost side by side for a job, by kind, each with its source and date, never added together | `monitor/jobmoney.mjs`, `site/app/job-page.js` | `monitor/jobmoney.test.mjs`, `tools/checks/pages/money.cjs`, `tools/checks/real-db.cjs` | Verified on a test database and in the demos |
| A budget for a job or a month in versions; an approved one never changes; over budget goes in the inbox | `monitor/budget.mjs`, `supabase/money.sql`, `site/app/budget-page.js` | `monitor/budget.test.mjs`, `supabase/tests/money.test.sql`, `money-same.mjs`, `money.cjs` | Verified on a test database and in the demos |
| Invoice references; a supplier's is compared with what came | `monitor/invoice.mjs`, `site/app/invoice-page.js` | `monitor/invoice.test.mjs`, the same | Verified on a test database and in the demos |
| People's hours at a step give a job its labour cost, with no wages counted twice | `monitor/stepwork.mjs`, `monitor/profit.mjs` | `monitor/stepwork.test.mjs`, `jobmoney.test.mjs`, `real-db.cjs` | Verified |
| Only owners and managers are sent budgets and invoices | `supabase/records.sql`, `money.sql` | `money.test.sql`, `real-db.cjs`, `tools/checks/pages/roles.cjs` | Verified on a test database |
| One bracket job quoted, budgeted, bought for, made and invoiced, checked against sums by hand | all of the above | `jobmoney.test.mjs`, `real-db.cjs` | Verified, on made-up data |

Gaps: no cash forecast, no work in progress value, no second company in one account, no link to accounting software, no capital proposals. VAT is typed
and not checked. Halberd sends no invoice and takes no payment. Machines that send no readings have no cost, so a job through one has no complete
actual cost. An invoice that covers several orders has to be entered against one. On the live database since 2 January 2027; on a
real site it shows once record keeping is switched on.

## Next step

1. Five people who have not seen Halberd try the Overview (UX-OV-5).
