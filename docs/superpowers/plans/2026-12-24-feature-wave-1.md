# Feature wave 1: ten areas at once

> **For agentic workers:** each area is built by one agent in its own worktree, reviewed by another, then joined. Tick the boxes of your own area only.

**Goal:** build the features on the feature list that need nothing from outside this repo: no change to the live database, no customer's hardware, no paid service, no language model, no command to a machine.

**Spec:** `docs/platform/26-implementation-plan.md`, U3 to U7, and the feature lines quoted under each area below.

## What is shared, and already there

| File | What it gives |
|---|---|
| `site/app/modules.js` | The nine new pages, already in the menu. Each loads on first open: `modulePage(arg, sub)`. Set `real: true` on your line only if the page works on a real site from data Halberd already has |
| `site/app/records.js` | `loadRecords`, `recordsOf`, `saveRecord`, `removeRecord`, `newId`: records saved one by one. In a demo they stay in the browser, on top of your example records |
| `supabase/records.sql` | The table behind it, tested, **not run on the live database** |
| `site/app/approval-form.js` | `askApproval(request)`: the only form that asks for a yes |
| `// app engine` | As the first line of a new `monitor/*.mjs`, puts it in the app |
| `site/app/app.css` | A marked block for each area. Write only inside your own |
| `tools/checks/pages/` | Your browser check goes here as `<key>.cjs`; `run-all.mjs` finds it by itself |

### Records other areas read

Only the owner's page edits a kind. Others read it with `loadRecords` and must work when it is empty.

| Kind | Owner | Shape |
|---|---|---|
| `part` | Flow | `{ name, route: [{ station, minutes, note }], material: [{ item, qty }], price }` (`station` is a robot serial or `m-…`; `material.item` is an `item` id; `price` in euro a piece, or null) |
| `item` | Stock | `{ name, unit, use: 'material' or 'spare', min, place, supplier, cost, leadDays }` |
| `stock-move` | Stock | `{ item, qty, why: 'count', 'used', 'received' or 'waste', order, at }`, never changed |
| `inspection` | Quality | `{ order, part, at, good, scrap, reasons: [{ why, n }], batch }` |
| `hold` | Quality | `{ about: 'order:<id>' or 'batch:<name>', why, open, clearedBy }` |
| `approval` | Approvals | `{ kind, title, subject, answer, why, eur, basis }`, never changed |
| `person` | People | `{ name, skills: [{ asset, can: ['run', 'set up', 'repair'], until }] }` |

An order is in `data.settings.jobs`. It is about a part when `job.part` is the part's id, or else when the names match.

### What each engine module also gives

`attention({ … })` returns the things in its area that need a person, as items `monitor/inbox.mjs` takes: `{ id: '<area>:<thing>', source: '<area>', sev: 'crit' or 'warn', name, title, fact, next, href }`. Joining them to the inbox is a later step. Do not change `inbox.mjs`.

## Global constraints

- **Halberd only suggests.** Nothing sends a command to a machine, spends money or changes a schedule. No text says a machine will act. A press that approves something makes a record or a task for a person.
- **Say what is real.** Demo records are examples and are labelled simulated, as the rest of the demo is. On a real site there are no sample records: an empty page says what it is for and offers the one thing that starts it (a file to read in, or a first entry). Nothing claims a connection that does not exist.
- **Every figure has a basis.** Say what a number is worked out from; never add estimated and measured savings together; never show a number the data can't support, say what is missing instead.
- **The Plan page and the what-if simulations stay hidden** (owner's decision). No route to `#/plan`.
- **The five menu sections stay.** No new section and no further pages in the menu than `modules.js` lists; more views are tabs inside your page (`#/<key>/<view>`).
- **Existing pages, names and actions stay.** You may add one link or a small block to an existing page where a person would look for your area. Keep such edits to a few lines.
- **Start-up code stays small.** `app.js`, `command.js`, `data.js`, `work-page.js` and `modules.js` must not import your module. Your page imports what it needs.
- **The look.** `docs/platform/figma/design-system-rules.md`, `brain/design-system.md` and `brain/app-css-traps.md`. Few boxes, hairlines, the app's own table, tabs, head and form classes. Sentence case, no all-caps labels, middle dots, arrows or exclamation marks. Text 12px or larger, contrast 4.5:1, touch targets 44px. One solid button at most in view; it starts with a verb. Vermilion is for faults only. Works in both looks, at 1440 and at 390 wide.
- **Copy.** Irish/UK spelling, plain words, short sentences. "George" or "it", never "he". They/them for people.
- **Accessibility.** One h1, labelled inputs, real buttons, focus that goes somewhere sensible after a press, tables with headers.
- **Security.** Everything from a person or a file goes through `esc()`. Files are read in the browser, with a size limit and a clear message about each row that can't be read.
- **Public repo.** No personal details, real customers, prices agreed with anyone, business plans or model names in files.
- **No new libraries.**

## The areas

Each area: engine first with failing unit tests, then the page, then a browser check of its main journey at 1440 and 390, then its notes in `brain/<key>.md`. Order the work so the most useful lines come first; a line that can't be done honestly is left out and reported, not faked.

### 1. Jobs (`work.mjs`, `work-page.js`, `tasks-page.js`, `repair.js` askRepair)
- [x] **Job stages** (U3): New, Approved, Assigned, In progress, Awaiting verification, Completed, each following from a recorded fact; no skipped step; "done" never reads as "checked"; old tasks keep their meaning
- [x] **Checklist, parts and safety:** a checklist, tools, parts, a safety note and the expected time on a job
- [x] **Steps in order:** a step waits for the one before it when the job says so
- [x] **Priority** on tasks people add, and the list in that order
- [x] **Filter the inbox** on Tasks: by source, urgency and person, kept in the address

### 2. Approvals and history (`approvals.mjs`, `history.mjs`, `approvals-page.js`, `approval-form.js`, `repair.js` askReal, `findings-page.js`)
- [ ] **One approval form** (U4): what, why, what it affects, cost and effect with their basis, evidence, who may decide, earlier decisions; Approve, Reject, Request changes, the last two asking why. The places that approve today use it, in the same number of presses. Partly: the real-problem question and the finding page show the same facts but keep their own buttons
- [x] **Approval levels:** automatic, needs approval, not offered; an unknown kind needs approval; machine and safety settings are never offered
- [x] **Spending limits** as a rule, which says plainly that every member may approve until roles exist
- [ ] **One history** (U5) for a robot, an order, a task and a finding: found, confirmed, approved, assigned, repaired, checked, in order, nothing twice, in the panel and on each record. Partly: not in the floor panel; robot and job records link to it, their own lists stay
- [x] The Approvals page: what waits, and every decision with who and when

### 3. Orders (`orderplan.mjs`, `orders-page.js`)
- [x] **Measured rates:** the real minutes a part takes on each cell, from finished orders
- [x] **Honest dates:** a finish date for each order, and what would make it late
- [x] **Rush orders:** try a new order first and see which dates slip, before saving it
- [x] **A date to promise:** the earliest date the plan can keep
- [x] **Which cell can take it:** cells that have made the part, with their next free hours
- [x] **When a robot stops:** the orders at risk and the cells that could take them; a person moves the job
- [x] **Best-paying order first,** offered beside due-date order when parts have a price
- [x] **Done and sent:** marks an order finished, then sent

### 4. Flow (`flow.mjs`, `flow-page.js`)
- [x] **Route through the factory:** the steps each part takes and the cells that can do them (owns `part`)
- [x] **Output forecast:** where the shift and the week will end at this pace, with its range
- [x] **Work in progress:** what waits between stations and for how long, worked out from counts, saying how sure it is
- [x] **Replay a shift:** a past shift played back on the map
- [x] **Instructions and procedures:** the right instruction beside the job and the machine, as text or a link
- [x] **Links between things:** a robot's gripper, machine, line, orders and parts, on its record

### 5. Stock and purchasing (`stock.mjs`, `stock-page.js`)
- [x] **Stock list, read in** from a CSV file, with a preview before it is saved
- [x] **Stock counts** by place, and what runs low
- [x] **Material check:** the coming weeks' orders against stock, and what runs short and when
- [x] **Material used by order,** and what was wasted
- [x] **Suppliers:** prices, delivery times and record of delivering on time
- [x] **Purchase requests and orders:** a request, a yes through `askApproval`, ordered by a person outside Halberd, then received
- [x] **Robot parts in time:** drafts the request for a part that wear says is running out

### 6. Quality (`quality.mjs`, `quality-page.js`)
- [x] **Inspection results** read from a file, matched to the readings and kept
- [x] **Quality record:** good, scrap and the reasons for each order
- [x] **Certificates** with a warning a month before one runs out
- [x] **Inspection plans:** what to check, how often and against which limit
- [x] **Drift in measured sizes:** a chart, and a warning before a size leaves tolerance
- [x] **Failures and rework,** **batch trace** from material to customer, and **quality hold** that a named person clears

### 7. Profit (`profit.mjs`, `profit-page.js`)
- [x] **Cost of each order** from its hours and cells
- [x] **Floor price:** the least to charge for a part made before
- [x] **Whole-factory costs:** wages, rent, materials and outside work beside the robots' own
- [x] **Profit by order, product and line**
- [x] **Leases and loans** from the contract
- [x] **First-hour setup:** shifts, closed days, the cost of a stopped hour, the paid hours each robot replaced
- [x] **The next robot** and **plan against result:** cost and payback from the hours the first one really ran, then what it returned

### 8. People and safety records (`people.mjs`, `safetylog.mjs`, `people-page.js`)
- [x] **Team and skills:** who can run, set up and repair each machine, and where only one person can
- [x] **Incidents and near misses:** what happened, who looked into it, what changed. Few personal details, and it says so
- [x] **Risk assessments** beside each cell, with a review date
- [x] **Safety report:** a month on one page, to print
- [ ] **Tooling and settings log,** **maker's limits** against real loads and hours, and the **life record** (installed, warranty, service, retired), on each robot's record (Done on the arms' records. Humanoid and mobile robot records have no block yet.)
- [x] **Service by date or cycles** as well as hours
- [x] **Acceptance tests** for a new cell, and who signed them

### 9. Dashboards and reports (`reports.mjs`, `measures.mjs`, `dashboards-page.js`)
- [x] **Pilot report:** what a trial found, did and proved in four weeks, to print, from the findings record; works on a real site
- [x] **What was normal:** each robot's normal after three days, on a sheet to agree and sign
- [x] **Weekly robot report** made by itself, and the **weekly note:** what improved, what needs a decision, what it was worth, shown in the app with its email text (no email is sent)
- [x] **Reports on request:** George offers one when asked
- [x] **Your own dashboard,** and **your own measures** from a safe list of figures and operations, no code
- [x] **Products and lines compared**

### 10. Readers, alerts and team (`readers.mjs`, `limits.mjs`, `readers-page.js`, `supabase/team.sql`, `monitor/connectors/`)
- [x] **Readings received:** the share of expected readings that came from each robot; works on a real site
- [ ] **OPC UA and MQTT** readings on a page, and the **equipment list** kept for the site (partly: kept on a real site only once records.sql is run)
- [x] **CNC machines read directly:** a read-only MTConnect reader with a simulated machine to test against
- [x] **Reader identity and log:** which reader sent what, its version and its connections
- [ ] **Error codes:** the controller's own number beside each stop where the reader has it (partly: safety mode number, not the error-log code)
- [x] **Your own limits** on a check, **escalation** when nobody answers, and **timed routines,** shown as a dry run
- [ ] **Roles, invites and keeping or deleting data:** SQL with row-level security and tests on a local database. Not run on the live one. (SQL and tests done; no screens for them)
- [x] **Halberd's own health**

## Not in this wave, and why

| Feature | Waits for |
|---|---|
| Emails to customers, sign-up email, weekly note by email | A domain for Halberd's email |
| Roles, spending limits and new records on real sites | The owner's yes to change the live database |
| Daily backups | The paid database plan |
| Any wording for George | The owner's decision on a language model |
| Photos and files | File storage on the live database |
| Phone alerts, two-step sign-in | A service to choose |
| Other makers' arms, ROS 2, vibration, PLC and MES systems, one-minute readings | Hardware or a site to test on |
| Line what-if, trying a robot before buying | Hidden by the owner's decision |
| Planning and building a factory, several sites, humanoids | A second wave, after these ten |

## Joining

1. One reviewer for each area, on its own diff, against this plan.
2. Areas join `claude/feature-wave-1` one at a time: unit tests, build and the area's own check after each.
3. Then the inbox takes each area's `attention`, George learns the new subjects, and the whole site check runs.
4. One review of the whole wave. It goes live only when the owner says so.
