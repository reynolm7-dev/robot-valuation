# Agent-first Halberd: Town walkthrough and redesign proposal

Status, 17 December 2026: proposal approved. Steps 1 to 5 are live or partly live (see 5.2); steps 6 and 7 follow.
Nothing here changes a calculation, a data model or a demo figure.

The brief asked for three things:
- study how Town (town.com) works;
- take Linear's interface discipline;
- redesign Halberd so that the agent is the first thing an operator uses, with every existing page still there behind it.

This document has five parts:
1. A walkthrough of Town.
2. What to adopt, adapt or avoid.
3. What Halberd already has.
4. The proposed structure and the six journeys.
5. The build plan.

The mock-up is [15-mock-agent.html](15-mock-agent.html).

**How this fits the work already on `main`.** This proposal was written alongside three other pieces, and it builds on them
rather than replacing them:
- [11-agent-first.md](11-agent-first.md) added the Ask Halberd dock to every module on 15 December. The dock stays as the quick
  way to ask from any page. The Agent page proposed here is where its answers go to become threads, investigations, tasks
  and routines.
- [12-factory-platform.md](12-factory-platform.md) defines Design, Build, Connect, Operate and Intelligence. This proposal
  covers the Operate and Intelligence interface, and Connections follows Connect: read-only, with UR as the only real connector
  today.
- [14-factory-workspace-ui.md](14-factory-workspace-ui.md) added the Factory Workspace and its versioned profile. In the
  structure below it is the profile tab of each factory under Factories.

---

## 1. Town walkthrough

**Sources.** Town's public pages and docs, read on 16 December 2026. Each section names its pages:
- the home and product pages;
- the docs under `/docs/` (Getting started, Using Town, Features, Routines, Safety, Integrations);
- three product stories: "A simpler way to work with your Townie", "How a Townie gets to know you" and "Townies will text you".

**Limits.** No account was used and no logged-in screen was seen. Where a behaviour is only described in the docs, this
section says so.

### A. The main assistant

Sources: [/docs/using-town/web-app](https://www.town.com/docs/using-town/web-app),
[/docs/getting-started/the-new-town](https://www.town.com/docs/getting-started/the-new-town),
[/stories/town-redesign](https://www.town.com/stories/town-redesign) (30 September 2026), [/product](https://www.town.com/product).

- **Entry.**
  - Town opens on the *main thread*: "your ongoing conversation with your Townie".
  - The product page's example opens with a greeting and the day's first meeting.
  - Next come buttons for "Talk live about your day", "Listen to your briefing" and "Read full briefing".
  - Then the day's schedule, and a short list under "What I can help with today:", for example "Your reply to Jamie is drafted."
- **One place to start.** The redesign removed the decision about where things go: "You shouldn't have to decide where
  something belongs, choose the right feature, or set up a workflow before your Townie can help."
- **Starting and finding conversations.**
  - **+New** starts a thread, or the Townie offers to move a bigger piece of work into one.
  - A **branch icon** on any reply starts a thread from that reply.
  - Search (**⌘K**) covers full text in chats and tasks, plus routines, people, pages and the content library.
- **Context.**
  - Saved preferences and memories carry across threads, and each thread has its own access and approval settings.
  - Conversations from email, text and Slack land in the same thread list.
- **Ongoing work and suggestions.**
  - Each morning the Townie puts the **top three priorities** at the top of the main thread. The list stays at three, can't be reordered, and an item drops off when it is done.
  - Clicking one starts a thread on it.
  - Below the three sit suggestions, such as a routine worth setting up.
  - For things that can't wait, it texts the user with "a plan for what to do about it".
- **Navigation.**
  - The sidebar has Threads, Ideas, Powers (Routines, Skills, Integrations, Explore), Wiki, Library and Team.
  - Settings sits under the avatar, and approvals live on a Notifications page behind a bell.
- **What makes it a colleague rather than a chatbot.**
  - One continuous main thread instead of blank chats.
  - A daily briefing it prepares unasked.
  - A ledger of what is owed and promised, kept from the user's own sources.
  - Visible, editable memory (the Wiki).
  - Work that carries on in a thread while the user does something else.
  - Short progress updates rather than every step ("You see the result").

### B. Threads

Sources: [/docs/using-town/assistant](https://www.town.com/docs/using-town/assistant), web-app, the-new-town,
[/stories/group-threads](https://www.town.com/stories/group-threads).

- **One thread per job.** Research, planning and longer projects each get a thread. The old task list became threads:
  "Archiving replaces the old checkbox." Pinned threads act as the to-do list.
- **Context in a thread.** "Use the same thread to follow up so your Townie can use the messages already there."
- **Layout.** The conversation is on the left. A detail panel slides in on the right when the Townie creates or refers to a
  document or routine, and it can be resized from 320 to 800 px.
- **Organising.**
  - Rename, pin, mark as unread, move to a collection, archive.
  - Each thread holds up to 20 bookmarked items (a routine, file or link) pinned for everyone in it.
- **Other people and assistants.**
  - Adding a teammate to a thread brings their Townie too. Access is set per thread and can change.
  - "Your Townie knows your side of the work. Their Townie knows theirs."
- **Multi-step work.**
  - The Townie works in the thread and shows short updates.
  - **@-mentions** reference routines or other context.
  - **@ create actions** start a doc, deck, email draft or routine from the input.
- **Results.**
  - Documents and routines open in the detail panel.
  - A thread can be shared as a read-only link after a privacy pass.

### C. Tasks and ongoing work

Sources: the-new-town, [/docs/features/suggestions](https://www.town.com/docs/features/suggestions),
[/stories/proactivity](https://www.town.com/stories/proactivity).

- **No separate task app.** Outstanding work is pinned threads plus the top three. Done means archived. In progress is any
  thread the Townie is still working in.
- **The ledger.** Town keeps a running ledger of "what you need to do, what you're waiting on from other people, and when
  each is due", built from email, Slack, calendar and meeting notes, then weighed against the user's role and projects.
- **Reviews.** Approvals queue on the Notifications page, grouped by session. Approve all, Reject all and Dismiss each ask for confirmation.
- **Ownership.** In group threads each person's Townie works for its own person. Ownership beyond that is not stated on the public pages.
- **Progress visibility.**
  - An unread marker on threads.
  - Routine sessions: Completed, Failed or Pending approval.
  - A Logs view across routines.

### D. Memory and knowledge

Sources: [/docs/features/context-and-memory](https://www.town.com/docs/features/context-and-memory),
[/docs/features/wiki](https://www.town.com/docs/features/wiki), [/stories/how-a-townie-gets-to-know-you](https://www.town.com/stories/how-a-townie-gets-to-know-you).

- **Two layers.**
  - *Memories*: short saved facts, preferences and instructions, at most 1,000 tokens each, global or per routine.
  - *The Wiki*: "a living synthesis" with pages for Overview, Recent updates, Goals, Projects, Profile and People.
- **Upkeep.** A nightly pass "promotes the durable facts up into your Profile, retires what's gone stale, merges duplicates,
  and cross-checks the whole thing against your recent activity". The docs warn that it may not run every night.
- **Inspecting and correcting.**
  - Open the Wiki and edit any section, or use **Edit with chat**.
  - **Recent updates** shows what changed.
  - Ask "What memories do you have saved?".
  - A list of memories at `/about-you/memories` can be viewed, added to and deleted.
- **Important rules, stated plainly in the docs.**
  - "Memories guide your Townie. Settings and routines enforce."
  - "Memories don't change approvals or permissions."
  - A correction made mid-chat helps only that chat unless it is saved.
- **Where it learns from.** Email, calendar, contacts and conversations; connected tools are searched when a task needs them.

### E. Integrations and permissions

Sources: [/docs/integrations](https://www.town.com/docs/integrations), [/docs/integrations/mcp-servers](https://www.town.com/docs/integrations/mcp-servers), /product.

- **Directory.**
  - About 300 integrations, each with a docs page.
  - Filters: **All**, **Popular**, **Connected**.
  - Each card has a one-line purpose ("CRM contacts and deals") and its state ("1 account connected").
- **What a connection gives.** It lets the Townie read and search the tool, and "when explicitly permitted, take actions".
- **Several accounts per tool**, each with a name of its own, so the Townie knows which is which.
- **Custom connections** via MCP servers. The list shows each enabled server, with a note that turning a server off does not
  disconnect it.
- **Advice in the docs.** "The goal isn't a full set of green checkmarks — it's giving your Townie enough context."

### F. Routines

Sources: [/docs/features/routines](https://www.town.com/docs/features/routines), [/docs/routines/custom-routines/wizard](https://www.town.com/docs/routines/custom-routines/wizard),
[/docs/routines/custom-routines/triggers](https://www.town.com/docs/routines/custom-routines/triggers), web-app.

- **What they are.** "Repeatable jobs your Townie handles behind the scenes", written in plain language: "every morning at
  8am, send me a short rundown of my day."
- **Built by conversation.** "You don't fill out a form. You have a conversation." The Townie fills in:
  - name and description;
  - instructions;
  - triggers;
  - tools;
  - mode.
  A configuration preview on the left can also be edited by hand.
- **Trying them out.** Ask it to run now, or do a dry run, then iterate.
- **Triggers.** Manual, Schedule (daily, weekdays, weekly or custom, with a timezone), incoming email, calendar start, end and change, voice recording and webhook. A routine can have several triggers.
- **Stock routines** such as Morning Briefing and Auto-inbox, and team routines that others install.
- **Detail page tabs.** Settings, Recent sessions, Memories, Info, Webhook.
- **Each session shows:**
  - its status (Completed, Failed, Pending approval);
  - the trigger;
  - the actions;
  - timing;
  - errors;
  - optionally, the reasoning trace.
- **Modes.**
  - Auto, or **Human in the loop** (asks before anything other people would see).
  - Per-tool overrides: Auto, Ask each time, Always allow.
  - New routines start in auto mode.

### G. Documents

Source: [/docs/using-town/town-document](https://www.town.com/docs/using-town/town-document).

- **Making one.** Create from the Library, by asking ("Create a doc summarizing my meeting notes"), or from a routine.
- **Layout.** The document is on the left and the chat column on the right, and it can collapse. "Every message you send includes
  full document context". Edits appear inline and highlighted.
- **Editing.**
  - Slash commands for inline requests.
  - Multi-select (up to 100 ranges).
  - Comments, which the Townie can resolve in a batch.
- **Export.** Word, Excel, PDF or Markdown, Google Drive, Notion, Dropbox, email, Slack.
- **Library.** Every document lands in the Library, and a routine's output lands in that routine's folder.

### H. Permissions, approvals and trust

Sources: [/docs/safety/modes-approvals](https://www.town.com/docs/safety/modes-approvals), [/docs/safety](https://www.town.com/docs/safety).

- **Per-thread setting** (a shield in the message box): Auto, Balanced or Strict.
- **Approval card options:** **Allow**, **Reject**, **Switch to auto mode**. An approval shows:
  - which routine is asking;
  - what action it wants to take;
  - its reasoning;
  - the scope of the approval.
- **Defaults by setting.** Threads with only trusted contacts and threads with outsiders have their own defaults. If Town can't tell who
  is in a thread, the thread starts in Strict mode.
- **Built-in safe actions** (reading, labelling, drafts) run without asking. Anything other people would see asks first in
  Human in the loop.
- **Risky combinations.** Town flags any routine that can read private data, take in untrusted input and send things out, when it is saved.
- **Progressive trust.** Start strict, then widen once the behaviour is known.
- **Marketing promise.** "Anything that sends, books, shares, or writes to another system waits for your permission."

### Interaction patterns worth naming

1. **Open on the colleague, not the dashboard.** One standing thread with a briefing and the top three.
2. **Work gets a home of its own.** Bigger work moves to a thread that keeps its context and can be pinned, shared or archived.
3. **The result, not the steps.** Short progress notes. The detail sits one click away.
4. **Side panel for artefacts.** Documents and routines open beside the conversation, not instead of it.
5. **Visible, correctable knowledge.** A wiki the user can read, edit and audit.
6. **Plain-language automation with a dry run** before anything runs for real.
7. **Graded trust.** Read freely, ask before anything others see, and widen trust per tool over time.
8. **One search for everything** (⌘K).

---

## 2. Town to Halberd: adopt, adapt, avoid

| Town | Halberd equivalent | Decision | Why |
|---|---|---|---|
| Main thread with Townie | **Halberd agent**: a standing factory thread for the chosen factory | Adopt | One place to start is the core of the brief. |
| Morning briefing, top three | **Shift briefing** and **Top three for this factory** | Adapt | Built from Halberd's own findings (Act now, late orders, service due) and wins, not from an inbox. |
| Threads | **Investigations**: one per problem, incident or improvement | Adapt | An investigation keeps its question, evidence, findings, actions and outcome together. |
| Tasks as archived threads | **Tasks** as a real list: actions for people, approvals, follow-ups | Adapt | Factories need named owners, due dates and a record. Archiving is not enough for maintenance. |
| Ledger of promises | **Factory ledger**: open orders, service due, open work orders, open actions | Adapt | Built from records Halberd holds, never from people's private email. |
| Memory and Wiki | **Factory knowledge**: assets, lines, targets, shifts, procedures, incidents | Adapt | Every fact carries its source and date and can be corrected, and corrections are kept as history. |
| Integrations directory | **Connections** (Halberd Connect) | Adapt | Industrial states: Live, Simulated, Disconnected, Needs setup, Planned. Plus what data each gives and whether it can only read. |
| Routines | **Routines**: monitoring and analysis jobs | Adopt | The plain-language set-up, dry run, session history and modes all carry over. |
| Town Docs and Library | **Reports**: performance, downtime, maintenance, ROI and incident reports, with the agent beside them | Adopt | Halberd already makes reports. They gain a library and editing beside the agent. |
| Approvals, modes, per-tool rules | **Approvals** for actions that leave Halberd (alerts, work orders, sent reports) | Adapt | Same levels. Machine control is not a level at all (see section 4.7). |
| Group threads with other Townies | **Shared investigations** with teammates | Adapt, later | Useful once sites have several users. Not in the first build. |
| Personal mascots, voice briefings, texting | George (since 22 December 2026) | Adapt | The assistant has a name and a picture, because the founder asked for them. Voice and texting stay out: urgent items already go to chat as Act now alerts. |
| Agent edits the user's own documents | n/a | Avoid | Reports are generated from data. The agent may draft text but not change figures. |
| Memory learned silently from email | n/a | Avoid | Halberd learns only from connected equipment, settings and what people type into it. |
| "Switch to auto mode" on an approval card | Only for routines that tell people | Adapt | Never for anything that reaches a machine. |

---

## 3. What Halberd already has

Halberd already has most of the parts. What it lacks is the shape that puts them behind one agent.

| Brief's area | Already in the code | Gap |
|---|---|---|
| Agent | **Ask Halberd** (`monitor/ask.mjs`): 12 question types plus questions about a named asset, answered from the site's own data. Every statement is typed Fact, Calculated, Estimate, Prediction or Recommendation, with a link to its page. When the data can't answer, it says what is missing. | Lives inside the Intelligence page. No standing thread, no history, no follow-ups, no briefing. |
| Briefing | Overview's Priority issues, the "Act now" count, Production's late orders, Maintenance's service due, `insights()` | Not written as a briefing. No top three. |
| Investigations | Notes (`monitor/notes.mjs`), the timeline and event log (`monitor/timeline.mjs`), production jobs with comments (`#/job`) | No investigation record that joins a question, its evidence and its actions. |
| Tasks | Work orders by webhook (Settings, Alerts), service due, jobs | No in-app action list with owner, state and approval. |
| Factories | One site per account, a site picker, demo factories, lines and areas from the model (`monitor/model.mjs`), asset profiles | No organisation level. Factory, line and asset navigation is spread over Map, Fleet and Production. |
| Intelligence | Findings, anomalies, predictions, what changed, economics, the Definitions page | Not searchable as one list. |
| Routines | **Rules** (`monitor/automations.mjs`): triggers (check level, stops, job behind, service due, shift count), conditions, actions that tell people, templates, `fireRules()`, server checks in `supabase/rules.sql` | No plain-language set-up, no dry run, no session history in the app. |
| Connections | Connect a robot (`#/connect`), Apps (`#/apps`), the UR agent (`monitor/agent.mjs`, RTDE plus Dashboard Server, read only), alerts to Teams, Slack and webhooks | No single list with states, data and permissions per connection. Only UR is real. |
| Reports | Weekly report, monthly summary, trial scorecard, handover sheet, parts report, Reports list (`#/reports`) | Not made from the agent. No editing beside it. |
| Approvals | Rules only tell people. Settings saves need a confirmation. The activity log (`logActivity`) | No approval queue and no per-action permission level. |

**Things to keep exactly as they are:**
- the data model;
- the metric registry (`monitor/metrics.mjs`);
- every calculation;
- the demo factories;
- factory selection;
- asset profiles;
- the UR agent;
- the alert hooks;
- every existing page.

---

## 4. Proposed structure

### 4.1 Navigation

The left sidebar follows Linear's discipline: one column of short labels, quiet until hovered, with the work list
beneath the sections. The house style stays: charcoal, Grenze headings, Barlow, square edges, the status shapes, and
brass only on the logo and the primary action.

```
Halberd                          Your organisation › Mixed-fleet plant ▾      ⌘K
─────────────
Agent             (the factory thread)
Tasks          3
Factories
Intelligence
Routines
Connections
Reports
─────────────
Investigations
  ▪ Throughput this week
  ▪ Line A case packer vacuum
  + New investigation
─────────────
Settings
```

- **Agent** is the landing page. It shows the factory thread, the shift briefing and the top three.
- **Factories** is the existing app, reorganised as Organisation › Factory › Line › Asset. Every current page stays
  as a tab of the factory: Overview, Map, Fleet, Production, Maintenance, Safety, Financials. The asset page is the
  approved asset mock-up (`09-mock-asset.html`).
- **The context line** at the top names the organisation, the factory and any selected line or asset. The agent answers about that.
- **⌘K** grows from today's Jump to: it searches investigations, assets, reports, routines, connections and pages.
- **Shortcuts:**
  - `G` then `A`, `T`, `F`, `I`, `R`, `C` to move between sections;
  - `N` for a new investigation;
  - `/` to put the cursor in the agent's box;
  - `?` for the list of shortcuts.

**A naming clash to settle.** Today "Tasks" (`#/tasks`) is the log of jobs robots did, such as deliveries and picks. In the new
structure "Tasks" means work for people. The robot log moves to Factory › Fleet as **Work log**.

### 4.2 The agent: what it is and what it is not

The agent is Ask Halberd made into a thread.

**What it is:**
- It answers from the factory's own data with the engine's own functions.
- Every statement is typed, and every answer links to the page that shows the evidence.
- It understands the selected factory, line or asset.
- It keeps a history per factory, and an investigation keeps its own.

**What it is not, and says so on screen:**
- It is not a language model. The label reads "Built-in answers from this factory's data. No AI service."
- When a question is outside what it can answer, it says so and lists the questions it can answer. It does not guess.
- It never says it did something it didn't. Proposed actions are cards that wait for a person.

**A language model** (the Claude API reader that is built but switched off) stays a later, paid step. If it is ever
switched on, it would only word the answers. The figures and their types would still come from the engine, and the agent
label would change to say so.

**Agent unavailable.** If the agent fails to load, or the factory turns it off in Settings (or `?agent=off` for the demo):
- the Agent page shows a short notice and the factory briefing as plain figures, with links;
- every other section works as before, because none of them depends on the agent.

### 4.3 Tasks

One list, with four groups:

| Group | Contents | Source |
|---|---|---|
| Needs your approval | Actions the agent or a routine proposed (create a work order, send a report, post an alert) | Agent, routines |
| Open | Actions assigned to a person, with owner, due date and the asset | People, approved proposals |
| Follow-ups | Service due, late orders, open investigations past their review date | Engine (service, orders), investigations |
| Done | Closed actions with who closed them and when | Activity log |

Every row shows who made it, with a "Suggested by Halberd" or "Assigned by <person>" tag, so suggestions and real assignments
never look the same.

### 4.4 Factory knowledge

This sits under Intelligence as "What Halberd knows". It has seven pages:
- **Factory:** name, timezone, shifts, targets.
- **Lines:** order of assets, the asset that sets output.
- **Assets:** identity, maker, model, area, service interval, connection.
- **Procedures:** text the factory adds, such as how to recover a docking fault.
- **Incidents:** faults and safety events from the model.
- **Targets and costs.**
- **People:** roles only, and only what the factory types in.

Each fact shows:
- its source: Settings, a connection, the engine, or a person and when they entered it;
- the date it was last true;
- a **Correct** button.

A correction is saved with who made it and why, and the old value stays visible under History. Corrections to measured
figures are not allowed. They can only be annotated, because a reading is a reading.

### 4.5 Routines

Today's rules become routines. They keep the same triggers, conditions and "tell people" actions, plus:
- **plain-language set-up**, where the agent fills in the fields and the person checks them before switching it on;
- **a dry run against recorded data**, which shows when it would have fired in the last 7 or 28 days;
- **a session list** of each run: trigger, result, actions proposed or taken, approvals. In the demo, sessions are replays
  of the routine over the demo's recorded hours, and they are labelled as replays;
- **a mode**: Tell me only, Ask before telling others, Tell others without asking.

The brief's examples map onto existing engine functions:

| Routine | Engine |
|---|---|
| Daily factory briefing | `insights()`, Overview figures |
| Weekly downtime analysis | `ask('downtime')`, downtime by cause |
| Cycle time up more than 10% | the cycle time check on arms and machines, `whatChanged()` |
| Repeated robot failures | `ask('faults')`, notes' rule suggestions |
| Maintenance summary | `ask('maintenance')`, service due |
| Energy watch | energy per part, where an asset reports it. Arms report it; the others say "no energy data" |
| Weekly automation ROI report | `economics()` |
| Bottleneck flag | the line's output-setting asset, `ask('invest')` |

### 4.6 Connections

This is Halberd Connect's front door. One list, filtered by **All**, **Live**, **Needs attention** and **Planned**.

| State | Meaning |
|---|---|
| Live | Data arriving now. Last reading time shown. |
| Simulated | Demo data generated in the browser. Always labelled. |
| Disconnected | Was live. Shows how long ago it stopped and what the gateway last reported. |
| Needs setup | A connector Halberd has, added for this factory and not finished. |
| Planned | A connector Halberd does not have yet. Shown so the asset register is complete, never as available. |

**Each row shows:**
- the system;
- its protocol;
- the assets behind it;
- the data it gives (states, cycles, alarms, energy);
- its access, which today reads **Read only** for every connector;
- its data quality (missing or stale hours).

**Today:**
- Universal Robots (RTDE plus Dashboard Server) is the only connector that exists. It is Live on a connected site and Simulated in the demos.
- OPC UA, MQTT, CSV import, Teams, Slack and the work-order webhook:
  - the chat and webhook hooks exist;
  - OPC UA and MQTT are Planned;
  - CSV parts import exists for parts and quality.

### 4.7 Permissions

There are four levels. The fourth is not a level Halberd offers.

| Level | What it allows | Default |
|---|---|---|
| Read | Read connected data, answer, analyse, draft | Always on |
| Record | Write inside Halberd: notes, investigations, tasks, report drafts | On |
| Tell people | Post alerts, open work orders in another system, send reports | Ask each time; can be set to Always allow per routine |
| Control equipment | Commands to robots, PLC changes, program edits | **Not available.** Halberd's connectors only read. Control needs a separate, safety-validated system authorised by the factory, which Halberd does not provide. |

**Every action is in the activity log:**
- who or what proposed it;
- who approved it;
- when it ran;
- what happened.

Agent answers never count as safety instructions. Every recommendation about a machine says "Check with the machine's
safety procedure."

### 4.8 The six journeys

Each journey runs on demo data, labelled as simulated. The figures below come from the packing demo on 16 December 2026, the
same ones the mock-up shows. They move a little day to day because the demo is generated for the current date. The mixed-fleet
demo shows a real fall in output, but its causes sit with humanoids and mobile robots, whose support is still in development, so
the mock-up does not lead with it.

1. **Understand the factory.**
   - Halberd opens on Agent.
   - The briefing gives this week's output (+30 units, +0%), time lost to faults and waiting (about 2,699 units' worth, not
     priced) and the top three.
   - "What's happening in the factory today?" returns the briefing in full, each line linked to its page.
2. **Investigate a problem.**
   - The question: "Why has production throughput declined this week?"
   - The answer comes from `ask('output')` and `ask('changed')`. In the packing demo it has not declined: output rose 30 units.
     Halberd says so, says there is no line target to measure "down" against, and breaks the change down by asset (Line A case
     packer +81 units, Line B case packer −54 units).
   - It continues with the value of lost output ("not priced" when there is no margin) and next steps.
   - **Open as investigation** keeps all of it in a thread.
3. **Create a routine.**
   - The request: "Monitor our robotic palletising cells and alert me if their average cycle time increases by more than 10%."
   - The agent fills in the routine: palletiser assets, cycle time against the last 14 working days, more than 10%, checked every
     hour, tell me only.
   - The person reviews the data sources, threshold, frequency and permissions, runs the dry run, and switches it on.
4. **Generate a report.**
   - The request: "Prepare a weekly factory performance report."
   - It produces the report from the existing figures, with comparisons, anomalies and money, opened beside the agent.
   - The person can edit the wording. Figures are locked and say where they came from.
5. **Review and approve an action.**
   - The agent's finding on Line A case packer (vacuum at pick 0.64 against 0.80 at baseline, −19%) carries a proposed task:
     "Check Line A case packer's suction cups, filter and hoses".
   - The person opens the evidence, then chooses **Approve** or **Reject**.
   - Approving creates the task, and the activity log records the proposal, the approval and the task.
6. **Recover from agent failure.**
   - With `?agent=off` the Agent page says the agent is unavailable.
   - The briefing figures, Factories, asset profiles, history, charts, tables, alerts and Reports all still work.

---

## 5. Build plan

The build follows the brief's order and starts only after the mock-up is approved. It reorganises the shell; it does not rebuild pages.

| Step | Work | Touches |
|---|---|---|
| 1 | Shell: new sidebar, context line, ⌘K over everything, shortcuts. Old addresses redirect. | `index.html`, `app.js`, `system.css` |
| 2 | Agent page: thread from Ask Halberd, briefing, top three, typed statements, evidence links, agent-off fallback | new `agent.js`, `monitor/ask.mjs` (add intents: today, briefing, report, routine) |
| 3 | Investigations and Tasks: stored per site (local for the demo, a Supabase table for real sites), proposals and approvals, activity log | new `work.js`, `supabase/work.sql` |
| 4 | Routines: rules plus plain-language set-up, dry run over recorded data, sessions | `monitor/automations.mjs`, rules page |
| 5 | Connections: one list with states and permissions, Planned connectors listed honestly | apps and connect pages |
| 6 | Reports beside the agent; Factory knowledge with sources and corrections | reports pages, new `knowledge.js` |
| 7 | Tests for the six journeys and agent-off (Playwright, in the repo), docs, deploy | `tests/e2e/` |

**Decisions (16 December 2026):**
1. Halberd opens on the Agent page. Overview stays one click away.
2. The Victoria 3-style top strip stays on the factory pages.
3. The agent stays rules-based for now. A paid language model is planned once Halberd is funded (see 5.1).

### 5.1 Plan for a language model

The built-in agent already has the shape a language model needs, so adding one later changes how answers are worded, not
where the numbers come from.
- **The numbers stay in the engine.** Every figure keeps coming from `monitor/ask.mjs`, `economics.mjs`, `explain.mjs` and
  `anomaly.mjs`. The model calls those as tools and words the result. It never works out a figure itself.
- **The same answer shape.** The model returns the same typed statements (fact, calculated, estimate, prediction,
  recommendation), each with its source link, so the thread, investigations and reports do not change.
- **What it adds.** It can take open questions the keyword matcher misses, follow-ups that depend on earlier turns, and
  plain-language routine set-up.
- **The rules engine stays as the fallback.** When the model is unavailable or over budget, the Agent page answers from the
  rules engine and says so. `?agent=off` is the test for the case where neither answers.
- **Limits that do not change.** The model gets read and suggest tools only. It cannot send commands to machines or change PLC
  settings. Customer data is not used to train a model.
- **When.** After funding, as the current budget is a few hundred euro a year. Before then: log the questions the matcher
  misses (in the browser only), so the first model work starts from real questions.

### 5.2 Progress

| Step | State |
|---|---|
| 2. Agent page | Live. `#/agent` is the landing page: briefing, worth your attention, a thread kept per site in the browser, Open as investigation with follow-ups (`#/investigation/<id>`), navigation by typing ("open fleet"), and `?agent=off`, which pauses questions on the Agent page and Intelligence and hides the dock. New question: "What's happening in the factory today?". "Why has throughput declined?" now answers from the output question, and when output rose it says so, then gives causes, money and next steps. Since 17 December 2026 the page is a desk: the shift note (paper) beside Ask Halberd, from the approved mock-up `docs/platform/19-mock-agent.html`. The note opens with one sentence (`monitor/brief.mjs`, tested), then output, time lost and unusual days, where the change came from robot by robot, Jobs for today with Approve and Dismiss (the same jobs and storage as Tasks, at most three when Watch findings top it up), and service coming up. Investigations keep the single-column thread. |
| 1. Shell | Live (17 December 2026). The sidebar is grouped Work (Agent, Tasks), Factory (Overview, Map, Fleet, Production, Maintenance, Safety, Financials), Understand (Intelligence, Routines, Reports) and Configure (Connections, Settings). It stays the house icon rail, so the investigations list stays on the Agent page rather than in the sidebar. The robot task log is now Work log (`#/worklog`), reached from Fleet. Not done: the context line naming organisation and factory, ⌘K over investigations and routines, and the `G` shortcuts. |
| 3. Tasks | Live (17 December 2026). `#/tasks` has the four groups. Suggestions come from the same findings as "Worth your attention"; Approve asks for an owner and a due date, Dismiss keeps it from coming back while it stays the same. Every row says "Suggested by Halberd, approved by" or "Assigned by". Stored in the site settings as `work` (in the browser for the demo), each change in the activity log. Logic and tests in `monitor/work.mjs`. Not done: routine proposals in Needs your approval, and a separate Supabase table. |
| 4. Routines | Partly live (17 December 2026). Rules are now called Routines. The editor has a dry run over the last 7 or 28 days, and the list shows this week's sessions, both labelled as replays over the recorded hours. Not done: plain-language set-up and the three modes. |
| 5. Connections | Live (16 December 2026): `#/connections`, see section 4.6. |
| 6, 7 | To do: Reports beside the agent and Factory knowledge; Playwright tests for the six journeys in `tests/e2e/` (today the journeys are covered by `tools/checks/`). |
