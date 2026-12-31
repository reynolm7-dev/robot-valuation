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
- Roles (`team.sql`) are not live, so any member of a site may change its register.
- Tried on simulated data and a test database only. No real factory's readings yet.

## The rest, as found on 31 December 2026

A first reading of the code against the requirements that have wording. Rows marked partial need their own look before work starts.

| Requirement | What exists | Status |
|---|---|---|
| MSR-002, several organisations and sites | Sites kept apart by the database, several to a person; no organisation above a site | Partial |
| MSR-003, owner, legal entity and operator told apart | | Missing |
| MSR-004, sharing under control | Share links and customer job links; roles built, not live | Partial |
| MSR-005, where and when each reading came from | Times, reader version, units on gateway readings, provenance marks in the app | Partial |
| MSR-006 and ICD-9, never writes to a machine | `monitor/readonly.test.mjs`, `connector.test.mjs` | Verified on simulators |
| MSR-007, a quote followed to production | Orders and job stages; no quote record behind them | Partial |
| MSR-008, versioned quotes with approval | | Missing |
| MSR-009, planned, forecast, actual and estimate apart | `monitor/metrics.mjs`, marks in the app | Partial |
| MSR-010, scheduling limits | Shifts and planned time only | Partial |
| MSR-011, work done is recorded | Records built, not live for real sites | Partial |
| MSR-012, design revisions | | Missing |
| MSR-013, templates never overwrite | | Missing |
| MSR-014, George answers from evidence and only what you may see | Answers name their source; permissions wait for roles | Partial |
| MSR-015, consequential actions approved | `monitor/approvals.mjs`; enforced by the database only once roles are live | Partial |
| MSR-016 to MSR-020 | | Deferred |
| CDD-1, every table and kind of record has one owner | Listed in `monitor/owners.test.mjs`, which fails on a new one nobody owns. `monitor_records` and `monitor_invites` are still to be added to the private data dictionary | Verified |
| CDD-4, an empty value never shows as 0 | `tools/checks/trial-site.cjs`: every page of a site with no robot, and the two pages it found wrong (Explore on days with no readings, Maintenance with no upkeep logged). A gap inside a busy site is checked on those two pages only | Partial: every page empty, two pages with gaps |
| CDD-5, a hundred lines add up in any order | No quote lines yet | Missing |
| ICD-1, ICD-2 | Data check slice | Verified |
| ICD-4, a day cut off loses and repeats nothing | `monitor/offline-day.test.mjs`: 24 simulated hours, with a restart and three lost answers. Still to run for a real day with a real reader | Verified on a simulated clock |
| ICD-7, ICD-8 | | Missing |
| VT-MS and FT tests | Titles only: no steps to run yet | Blocked |
| The numbers reserved for subsystems 02 to 11 | About 1,577 numbers with no wording. Nothing is claimed against them | Blocked |

## Slice 3: one name in alerts, reports and the API (31 December 2026, not live)

| Requirement | Source | Component | Test | Status |
|---|---|---|---|---|
| MSR-001, one identity for a machine everywhere | charter, 31 Dec 2026 | `monitor_robot_known` in `supabase/alerts.sql`, used by alerts, `rules.sql` and `api.sql`; `monitor/pull.mjs`, `weekly.mjs`, `publish.mjs`; `robot.name` in `monitor/register.mjs` | `rules.test.sql`, `register.test.sql`, `monitor/pull.test.mjs`, `monitor/weekly.test.mjs`, `monitor/alert-preview.test.mjs` | Verified on a test database |

- The name given in the app comes first, then the register's, then model and serial number. A name never costs an alert: if it cannot be
  worked out, the alert goes out with the serial number, as before.
- An alert's text keeps the model and the serial number the controller sent beside the name. Once a day means once a robot, so a
  new name or a new controller sends nothing twice.
- A site with several robots now gets one weekly report each. Before, their hours were added together in one.
- Found on the way: Halberd's reporting key could not read any table on the live database, so the weekly report could not be made
  there. The key now reads uploads, names and the register, and saves reports, and nothing else. This waits for the live database too.

**To go live**: run `online.sql`, `sites.sql`, `register.sql`, `alerts.sql`, `rules.sql` and `api.sql` changes, then the site.
**To go back**: run the earlier `alerts.sql`, `rules.sql` and `api.sql`. No stored data changes.

## Next step

1. Put slice 3 live, which needs a go-ahead. Then gaps inside a busy site on the other pages (CDD-4).
2. Nothing else is approved before 3 February 2027. The redesign's first phase waits for its two page specifications to be approved.
