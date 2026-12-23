# Product plan: what Assay does, what it needs, what it shows, how it's built

Written 8 December 2026. This is the single source for Assay's product. The website's feature list, the build order in
Linear and the code follow this file. When one changes, change this first.

**Assay in one line:** the service behind the robots in a factory. It reads everything the robots and the line already
report, builds a live model of the factory from it, and turns that into answers: what will stop, what is slowing the
line, what each part cost, and what would happen if something changed.

**Who it's for first:** Universal Robots cobots that load and unload CNC machines in Irish precision-machining
shops, most of them subcontractors to medical-device and aerospace companies. The features below work for any robot,
but the first ones built, the outreach and the examples aim at these shops. What they want most is more hours of
production from the cells they already have, above all unattended hours at night and at weekends, without hiring an
automation engineer.

**What customers pay for:** fewer unplanned stops and more good parts per shift. Every feature below is judged by how
much it adds to one of those two, in euro.

## 1. Words used in this plan

Each word means exactly this, here, on the website and in the code.

| Word | Meaning |
|---|---|
| **Site** | One factory building that Assay is connected to |
| **Line** | A chain of stations that make one product, one after another |
| **Cell** | One station on a line: a robot (or several) and the machines around it, inside one guarded area |
| **Robot** | One robot arm with its controller, identified by its serial number |
| **Signal** | One kind of measurement from one source, for example "joint 2 current" or "cell 3 parts made" |
| **Reading** | One value of a signal at one moment, with a timestamp |
| **Cycle** | One repeat of a robot's job, from when it leaves a pose to when it returns to that same pose |
| **Part** | One item the line makes. A part record lists every cell and cycle that touched it |
| **Stop** | Any time a robot that should be working isn't: protective stop, program stop, fault, or waiting for material |
| **Baseline** | How a robot behaves when it's known to be healthy: its first days on Assay, or after a repair |
| **Check** | One rule that compares a robot's recent readings with its baseline or with a limit |
| **Check result** | What one check says now: **OK**, **Watch** (changed, keep an eye on it) or **Act now** (likely to cause a stop) |
| **Finding** | One problem on one robot or machine, kept from the day it was found, through what was decided and done, to the checked result |
| **Alert** | An email (later a phone notification) sent when a check result turns to Act now |
| **Availability** | Share of planned time the cell was producing |
| **Speed** | Ideal cycle time divided by actual cycle time |
| **Quality** | Share of parts made that passed inspection |
| **OEE** | Overall equipment effectiveness: availability × speed × quality. The factory industry's standard score for a line |
| **Twin** | Assay's model of a site: its layout, every robot's live state, and every part's record. Section 3 |
| **Connector** | A small read-only program that reads one kind of source (a robot brand, a PLC, a meter) and turns it into signals |
| **Agent** | The program on a PC on the factory's network that runs the connectors and sends data to Assay (`monitor/agent.mjs`) |
| **Read-only** | Assay never sends a robot, PLC or machine a command, and never changes a program or setting |

## 2. What Assay takes in

Every input is read-only. A site starts with source A only. B to F are added when a feature that needs them is
switched on, and only with the factory's agreement.

| Source | What we read | How | Cost to the factory | Status |
|---|---|---|---|---|
| **A. Robot controller** | Joint angles, speeds, currents and temperatures; joint and robot voltage; tool position; robot mode and safety mode; program state; speed setting; payload; robot current and voltage (power); model, serial number and software version | Universal Robots: RTDE port 30004 at 10 readings a second (up to 125 if needed), Dashboard Server port 29999. Other brands: their own interfaces, one connector each | None: a network cable or switch port | **Built** for Universal Robots (`monitor/rtde.mjs`, `dashboard.mjs`) |
| **B. Line controller (PLC)** | Each station's state (running, starved, blocked, faulted), parts in and out, reject counts, part IDs | OPC UA, the standard read interface on most modern PLCs | Their integrator opens read access, about an hour | Planned |
| **C. Quality data** | Pass or fail per part, measured dimensions, reason for reject | Export from the inspection machine or the factory's production system (MES), or the PLC's reject counts | Depends on the system: a file export is enough to start | Planned |
| **D. Energy meters** | Power per cell or per line | Existing meters over Modbus or OPC UA, or a clamp meter Assay lends | None, or a meter at about €100 | Planned. Robot arms alone are covered by source A |
| **E. Layout** | Where each cell, robot and machine stands | A photo and a sketch with measurements on the first visit; the robot maker's published 3D model of each robot | 30 minutes on the first visit | Planned |
| **F. The factory's own numbers** | Shift times, target cycle time, what an hour of stopped line costs, price of each spare part | Typed in once at set-up, changed any time | 15 minutes | Partly built (baseline settings) |

**Rules for inputs:**
- Nothing is installed on a robot or PLC, and no program is changed.
- Data leaves the site outgoing-only, encrypted (HTTPS), or by weekly file if the factory prefers.
- The factory owns its data. Assay uses it without the factory's name to improve checks for everyone.

## 3. The twin: Assay's model of a factory

The twin is what every feature reads from. It has three levels, each built on the one before.

| Level | What it is | What it needs | Built when |
|---|---|---|---|
| **1. Data twin** | Every signal from every source, lined up on one clock: robot states, cycles, stops, parts, energy. No pictures | Source A, then B to D | Now (source A) |
| **2. 3D view** | The site's layout in 3D, with each robot moving exactly as its joint angles say: live, or replayed for any moment, including the two minutes around every stop | Level 1, source E, the maker's robot models | After the online view (Section 6) |
| **3. Simulation** | Level 2 with time sped up and changes allowed: a new cell, a faster speed, another shift. Each robot's speed and current limits come from its maker's data; each station's times come from its real recorded cycles | Level 2, and at least 4 weeks of level 1 data from that line | After 3D view, when a factory asks to plan a change |

**Honest note:** the 3D view is how people look at the twin, not where the value is. A factory manager pays for "joint 2
will need a gearbox in about 6 weeks" and "cell 4 costs you 40 minutes a shift". The 3D view makes those findings easy
to see and explain, and it sells well. It comes after the answers, not before.

## 4. Every feature

Each feature lists: its **job** in one sentence, what it **takes in**, what it **works out**, what it **shows**, what
it's **worth** to the customer, and its **status**. Status words are the website's: **In the trial** (works today),
**Building now** (ready during the first trials, January to March 2027), **Planned** (built when trial factories ask).

### Robot health

**F1. Health checks** · In the trial
- **Job:** notice when a robot starts working harder or running hotter than it did when healthy.
- **Takes in:** source A: joint currents while moving, joint temperatures, safety stops, cycle times.
- **Works out:** each joint's mean current while moving, against its baseline; hottest joint; stops per hour. Limits
  are in `LIMITS` in `monitor/rules.mjs`: current +15% Watch, +30% Act now; 60 °C Watch, 70 °C Act now; 1 and 4
  stops an hour; cycle time +10% and +25%.
- **Shows:** one line per check with its finding (OK, Watch, Act now) and the numbers behind it.
- **Worth:** catches a heavier payload, a sticking gripper, a collision or early joint wear before it stops the line.

**F2. Stop recordings** · In the trial (what happened before each stop, repeated causes: `monitor/stops.mjs`)
- **Job:** show exactly what happened just before every stop.
- **Takes in:** source A at 10 readings a second, kept for 60 seconds either side of every stop.
- **Works out:** stop type (protective, program, fault, waiting) from robot mode and safety mode; what changed in
  the seconds before (current spike, speed change, position).
- **Shows:** a timeline of each stop with its type, length and the readings around it. With the 3D view (F11), a
  replay of the robot moving into the stop.
- **Worth:** cuts the time to find a cause from hours of guessing to minutes. Repeated causes become visible.

**F3. Wear trend** · In the trial (`monitor/wear.mjs`; shown once a robot has 4 weeks of data)
- **Job:** say how fast each joint is wearing and roughly when it reaches the Act now limit.
- **Takes in:** F1's weekly mean current per joint, 4 to 12 weeks of it.
- **Works out:** a straight-line fit of current against time; rise per week; weeks left until +30%; how sure the fit
  is (shown only with 4 or more weeks and a steady job).
- **Shows:** each joint's trend line and "about N weeks to Act now", or "steady".
- **Worth:** turns a surprise breakdown into a planned repair on a weekend.

**F4. Gripper and tool checks** · In the trial (`gripper` in the agent config names the signals; checks in `monitor/rules.mjs`)
- **Job:** catch a slow gripper or weak vacuum before it drops parts.
- **Takes in:** source A: the tool's digital and analog inputs (a set-up step per robot names which signal is which).
- **Works out:** time from "grip" output to "gripped" input on every cycle; vacuum level at pick.
- **Shows:** grip time and vacuum against baseline, with findings.
- **Worth:** grippers are among the most common causes of stops on pick-and-place cells.

### Production

**F5. Production and OEE** · In the trial (cycles, stops, time producing, shifts and days)
- **Job:** show how much each robot and line actually produced, and where the time went.
- **Takes in:** source A (cycles, stops, program state); source F (shift times, target cycle); later source B (parts
  made) and C (rejects) for the quality part of OEE.
- **Works out:** availability, speed and, once quality data is connected, OEE, for each robot, shift and day.
- **Shows:** a table per shift and day: time producing, stops by type, median cycle, parts, OEE; best and worst shift;
  hours produced in unattended shifts. Built in `monitor/shifts.mjs`, set per site in `site.json` (shift times, which
  shifts are unattended, target cycle, parts per cycle). Parts are estimated from cycles until source B is connected.
- **Worth:** most lines lose more output to small stops and slow cycles than to breakdowns. This puts a number on it.

**F6. Bottleneck finder** · In the trial for lines where every robot is connected (`monitor/line.mjs`); PLC station states later
- **Job:** show which station holds up the whole line, and what fixing it is worth.
- **Takes in:** source B (each station's running, starved, blocked and faulted time) or several robots on one line from
  source A; source F (what an hour of line time is worth).
- **Works out:** the station that is most often running while others wait for it (the active bottleneck); time lost to
  it per shift; euro value from source F.
- **Shows:** the line as a row of stations coloured by state over a shift; the bottleneck named, with "fixing this is
  worth about €X a week".
- **Worth:** tells the factory where one euro of improvement buys the most output. Strong second reason to buy.

### Parts and quality

**F7. Part traceability** · In the trial from CSV exports (`monitor/parts.mjs`); a live PLC connector later
- **Job:** keep a record, for every part made, of which cells and robots made it and how they were behaving.
- **Takes in:** source B (part IDs and when each part entered and left each cell); source A for every cycle.
- **Works out:** for each part ID: cells, robots, cycle times, and any Watch or Act now finding at that moment.
- **Shows:** search by part ID or time; a part's record as one page; "parts made while joint 3 was at Act now: 214".
- **Worth:** high for factories that must prove how parts were made (medical devices, pharma, automotive suppliers):
  a recall can be narrowed to the parts that were actually at risk. Low for others.

**F8. Quality link** · In the trial from CSV inspection results (`monitor/parts.mjs`)
- **Job:** find when robot behaviour and rejected parts go together.
- **Takes in:** F7's part records; source C (pass or fail, measurements, reject reasons).
- **Works out:** reject rate against each robot signal (current, cycle time, temperature, speed setting); flags a
  signal when rejects rise with it.
- **Shows:** "rejects at cell 2 rise from 1% to 4% when cycle time drops below 5.2 s".
- **Worth:** fewer scrapped parts, with the cause named. Needs quality data most small factories keep on paper, so it
  comes late.

### Spares and energy

**F9. Spare parts forecast** · In the trial (`monitor/wear.mjs`, parts and lead times in `site.json`)
- **Job:** have the replacement part on the shelf before the old one fails.
- **Takes in:** F3's weeks-to-Act-now per joint; source F (lead time and price of each part).
- **Works out:** which parts will be needed within their lead time; a draft order.
- **Shows:** "order a joint 2 drive for robot UR10e-1734 within 2 weeks (lead time 4 weeks, about 6 weeks of wear
  left)". The factory or its integrator places the order. **Assay never buys anything on the factory's behalf.**
- **Worth:** a stop that waits 3 weeks for a part costs far more than the part. This removes the wait.

**F10. Energy per robot and per part** · In the trial for robot arms (`monitor/energy.mjs`); whole cells need source D
- **Job:** show what each robot and each part costs in electricity.
- **Takes in:** source A (robot voltage × robot current = power of the arm); source D for whole cells and lines;
  F5's part counts; source F (price per kWh).
- **Works out:** kWh per robot per shift; kWh and euro per part; energy used while not producing (idle robots).
- **Shows:** a table per robot and per line; idle energy flagged.
- **Worth:** modest for arms alone, larger once whole cells are metered. Useful for factories that report energy use.

### Seeing the factory

**F11. 3D view and replay** · In the trial for stop replays (`site/app/replay.html`); the whole floor needs source E
- **Job:** see the factory floor and every robot moving as it really is, live or at any moment in the past.
- **Takes in:** twin level 1; source E (layout); the maker's published robot models.
- **Works out:** each robot's pose from its joint angles, placed in the layout.
- **Shows:** a 3D floor in the browser. Click a robot to see its findings. Scrub back to any stop and watch it happen.
- **Worth:** makes every other finding faster to understand and explain to a manager, an integrator or an insurer.
  Little value on its own.

**F12. Online view** · In the trial (`site/app/`, `supabase/online.sql` and `sites.sql`, reports published with `monitor/publish.mjs`). Every feature has a page: robots, one robot (findings, trends, shifts, wear and spares, energy, stops with 3D replay, risk, service record), line (bottleneck, what-if, plan a new cell), parts and quality (CSV read in the browser), reports with share links, settings, and connect a robot (self-serve upload token). A demo factory (`app/?demo=1`) shows all of it without signing in
- **Job:** one signed-in place for a factory's robots, findings, reports and alerts.
- **Takes in:** everything above that is switched on for the site.
- **Shows:** sites, lines and robots with their latest findings; every weekly report; settings for source F.
- **Worth:** needed once a factory has more than a couple of robots, or more than one person wants the reports.

**F13. Weekly report and alerts** · In the trial (report); Built, to switch on and test on URSim by 4 January 2027 (alerts)
- **Job:** tell the right people what changed, without them having to log in.
- **Shows:** one page per robot each week (what changed, what to check, what's fine); an email the hour a finding
  turns to Act now, at most once a day per robot and check; an email to Assay when a site goes quiet for 2 hours.
- **Worth:** this is how most customers will use Assay day to day.

### Planning changes

**F14. Try before you buy** · In the trial for Universal Robots cells (`monitor/line.mjs`); sold per project
- **Job:** before a factory buys a robot cell, show how it would perform in their real line.
- **Takes in:** twin level 3 for the existing line; the planned robot's maker data (reach, payload, joint speeds); the
  planned job's pick and place points.
- **Works out:** reach and collision check in the layout; estimated cycle time from the robot's speed limits;
  effect on the whole line's output using the line's real recorded times.
- **Shows:** the new cell in the 3D view; "cycle about 6.1 s; line output +12%; pays back in about 14 months".
- **Worth:** high, once, at the moment of buying. Also useful to integrators quoting a cell. Accuracy target: within
  10% of the real cycle time, checked against every cell installed after a prediction.

**F15. What-if planner** · In the trial (`monitor/line.mjs`)
- **Job:** answer "what happens if we change this?" before changing it.
- **Takes in:** twin level 3.
- **Works out:** the line's output, OEE and energy under a change: another shift, a speed change, a new robot, a
  station removed.
- **Shows:** today against the change, side by side, in parts per week and euro.
- **Worth:** medium. Valuable to larger sites planning investment; most small factories ask it rarely.

### Partners and guarantee

**F16. Share with your integrator** · In the trial (private report links that expire, `supabase/online.sql`)
- **Job:** let whoever services a robot see its findings and stop recordings, with the factory's permission.
- **Shows:** a private link per robot or report, expiring after 30 days; the factory chooses who gets it.
- **Worth:** shorter repairs, because the technician arrives knowing what's wrong.

**F17. A robot's service record** · In the trial (`monitor/service-record.mjs`)
- **Job:** a dated, signed history of one robot: hours, findings, stops, repairs.
- **Shows:** one PDF per robot serial, for selling, leasing or insuring it.
- **Worth:** a robot with a proven history is worth more and easier to insure.

**F18. Risk score** · Built, internal (`monitor/risk.mjs`): starting weights until a year of fleet data refits them
- **Job:** estimate the chance a robot stops without warning in the next 3 months.
- **Takes in:** F1 to F3 across every robot Assay watches, and what actually happened to them.
- **Works out:** a score per robot, checked against real stops. Used to price the guarantee with an insurer.
- **Shows:** nothing to customers until the guarantee exists; then the price of cover per robot.
- **Worth:** this is what makes the Guarantee plan possible, and nobody else has the data to build it.

**F19. Other robot brands** · Planned
- One connector per brand: FANUC, ABB, KUKA, then others. Each reads the same kinds of signals into the same names,
  so every feature works on every brand. Built in the order trial factories need them. Some brands need paid
  controller options; check on a real controller first. 1 to 3 weeks each.

## 5. Which features customers will actually pay for

Ranked by: how clearly it saves or makes money, how often the customer uses it, and how little extra data it needs.

| Rank | Feature | Why it ranks here | Plan |
|---|---|---|---|
| 1 | Health checks, alerts, weekly report (F1, F13) | Directly prevents stops. Works with source A alone. Used every week | Watch |
| 2 | Production and OEE, bottleneck finder (F5, F6) | More output from the same line, with a euro figure. Every factory manager is measured on it | Watch |
| 3 | Wear trend and spare parts forecast (F3, F9) | Turns breakdowns into planned repairs; removes waiting for parts | Watch |
| 4 | Stop recordings (F2) | Shorter stops. Valued most by maintenance staff and integrators | Watch |
| 5 | Share with integrator, service record (F16, F17) | Shorter repairs; value at resale and insurance | Partners |
| 6 | Try before you buy (F14) | Very high value, but once per purchase. Also brings in new factories and integrators | Sold per project |
| 7 | Part traceability and quality link (F7, F8) | Very high for regulated factories, low for others. Needs B and C. Moves up if the first shops are medical-device subcontractors | Add-on for regulated sites |
| 8 | Energy (F10) | Real but modest for arms alone | Watch |
| 9 | What-if planner (F15) | Occasional use, larger sites | Later |
| 10 | 3D view (F11) | Little value alone; makes 1 to 9 clearer and sells them | Watch |
| Internal | Risk score (F18) | Enables the Guarantee plan | Guarantee |

**What this means for the build:** the first trials need only ranks 1, 3 and 4 on source A, plus F5. Ranks 2 and 7
need source B (the PLC), so connecting PLCs is the biggest step after the trials. The 3D view and simulation come
after the answers they display.

## 6. How it's built

### Parts of the system

```
Factory network                         Assay cloud                              People
───────────────                         ───────────                              ──────
Robot (A) ─┐                            Ingest  →  Store  →  Checks  →  Twin  →  Online view (F12), 3D (F11)
PLC   (B) ─┼─ Agent: connectors ─ HTTPS ─┘        (summaries,  (rules.mjs)        Weekly report, alerts (F13)
Meter (D) ─┘  outbox, raw store            stops, parts)                          Integrator links (F16)
```

| Part | What it does | Built with | Status |
|---|---|---|---|
| **Agent** | Runs on a PC on the factory network. Runs connectors, keeps raw readings locally (2 GB rolling), sends hourly summaries and stop windows | Node 20, no dependencies (`monitor/agent.mjs`, `outbox.mjs`) | Built |
| **Connectors** | One per source type. Each outputs the same signal names (`robot.joint[2].current`, `cell.parts_out`) | `monitor/rtde.mjs`, `dashboard.mjs` today; OPC UA next | UR built |
| **Ingest** | Accepts uploads from a site's token, outgoing-only from the factory | Supabase (Postgres, row-level security) (`supabase/monitor.sql`) | Built |
| **Store** | Hourly summaries, stops, findings, part records. Raw readings stay on the agent unless a stop window or replay needs them | Postgres now; its time-series extension (TimescaleDB) past about 50 robots | Summaries built |
| **Checks** | One set of rules and limits for reports, alerts and the online view, so they never disagree | `monitor/rules.mjs` (`LIMITS`), run by the monitor on site each hour (for alerts) and in reports | Built |
| **Twin** | Lines up every signal by time and place; serves the 3D view and simulation | Postgres views (level 1), browser 3D with three.js and the makers' robot models (level 2), a step-by-step line simulation (level 3) | Level 1 partly |
| **Online view** | Sign-in, sites, robots, findings, reports, stop replays, share links | The website (`site/app/`) plus Supabase Auth; each user sees only their own sites (`supabase/online.sql`) | Built |
| **Notifications** | Act now alerts and quiet-site alerts | A database trigger and a 15-minute job sending through Resend (`supabase/alerts.sql`) | Built, to switch on |

### Data model (the tables every feature shares)

`site` → `line` → `cell` → `robot` (serial, brand, model); `signal` (name, unit, source); `summary` (robot, hour,
cycles, currents, temperatures, stops, energy); `stop` (robot, start, end, type, window); `part` (id, cells, times);
`finding` (robot, check, level, numbers, time); `alert` (finding, sent to, sent at). Settings from source F live on
`site` and `line`.

### Build order

On 8 December 2026 every feature except F19 (other brands) was built ahead of this order, at the founder's request, and
tested on simulated data. Each still has to pass its gate on a real site before it's sold as proven.


Each step starts only when the step before works on a real robot, and is tested on the simulator (URSim) first.

| When | Build | Needs | Gate to the next step |
|---|---|---|---|
| By 4 Jan 2027 | F13 alerts: Act now emails and quiet-site emails | Email alerts working in Supabase | An alert arrives within an hour of a simulated payload change |
| January | F5 shifts and days (built 8 Dec 2026) | Shift times per site | Trial report shows per-shift table |
| February | F12 online view | One trial factory asking for more than email | A factory user signs in and sees only their robots |
| March | F3 wear trend | 4 weeks of real data | Trend matches what the factory says happened |
| April to May | OPC UA connector (source B); F6 bottleneck finder; F10 energy | A trial factory willing to open PLC read access | Bottleneck named and confirmed by the factory |
| Summer 2027 | F11 3D view and replay; F9 spare parts forecast; F16 sharing | Layouts from trial sites | A stop replayed in 3D on a real site |
| Late 2027 | F14 try before you buy; F19 a second robot brand | Twin level 3; a factory planning a new cell | Predicted cycle within 10% of the real one |
| 2028 | F7, F8 traceability and quality; F15 what-if; F18 risk score | Sources B and C at a regulated site; a year of fleet data | Risk score agrees with real stops well enough for an insurer |

### Rules that hold for every feature

- **Read-only.** No feature sends a command to any machine. F9 drafts orders; people place them. This holds
  until Assay runs cells itself (step 3 of `docs/long-term-plan.md`), which will be a separate, safety-assessed product.
- **Same limits everywhere** (`LIMITS` in `monitor/rules.mjs`).
- **Every feature is tested on the simulator first**, then on a real robot, and has a test in `monitor/*.test.mjs`.
- **Every number shown says where it came from** (which signal, which time range), so a customer can check it.
- **A feature is built when a paying or trial factory needs it**, in the order of Section 5, not because it's possible.

## 7. Pricing (starting guesses, to test on the January calls)

These are hypotheses. The trial calls test the Watch price ("€49 to €99 a month per robot", then stop talking). Change
this table when calls show otherwise.

| What | Includes | Price to test | Why this shape |
|---|---|---|---|
| **Watch** | F1 to F5, F10 to F13 for each robot | €49 to €99 a month per robot; start at €79 | Per robot grows with the factory, like a Shopify subscription. One avoided stop of a few hours pays for years |
| **Line add-on** | F6 bottleneck finder and line OEE, once the PLC is connected | €150 to €300 a month per line | Only for factories with a PLC and a real line; worth more than single robots |
| **Traceability add-on** | F7, F8 | €300 to €800 a month per site | Only regulated factories need it, and to them it's worth a lot |
| **Try before you buy** | F14 for one planned cell | €1,500 to €5,000 per project, credited against a year of Watch | Paid once, at the moment of buying; brings in new factories |
| **Partners** | F16, F17 | Free to the integrator; the factory pays Watch | Integrators bring factories; charging them slows that |
| **Guarantee** | Cover against unwarned stops | A percentage of the cover, priced from F18 with an insurer | Can't be priced until a year of fleet data exists |

Discounts: free 4-week trial on one robot for the first three factories; no setup fee; monthly, no long contract
until there's proof customers stay.

## 8. What it costs to run

| Item | Now (trials) | At about 50 robots | Notes |
|---|---|---|---|
| Website hosting (GitHub Pages, later Cloudflare Pages) | €0 | €0 | Move to Cloudflare Pages before the first paying customer |
| Database and sign-in (Supabase) | €0 (free plan, 500 MB) | About €25 a month (Pro plan) | About 1 MB a day per robot of summaries: the free plan fills after roughly 10 robots for a few months |
| Email alerts (Resend) | €0 (free plan, 100 emails a day) | About €20 a month | Alerts are capped at one a day per robot and check |
| Agent PC lent to a factory | €150 to €250 each, once | Factories supply their own PC | Only if the factory has no PC to spare. A few hundred euro a year is the whole own-money budget, so lend at most one or two |
| Clamp energy meter (F10 for whole cells) | €0 until asked | About €100 each | Lend only to factories that ask for energy figures |
| Domain name | About €15 a year | Same | After the name check (STA-37) |
| Insurance (product liability, professional indemnity) | Get a quote before the first paid contract | Quote needed | Required before charging; the guarantee needs an insurance partner on top |
| Simulator (URSim), code tools | €0 | €0 | |

**Gross margin:** at €79 a robot and roughly €1 a robot a month in hosting and email, software margin is above 95%.
The real cost is time: set-up visits and support. Keep set-up under an hour per robot.

## 9. Build times

Time to build with Claude Code, then time on a real robot. Real-robot testing and waiting for factories usually take
longer than the code.

| Feature | Code and simulator tests | Then on a real site |
|---|---|---|
| F13 alerts | 2 to 3 days | One trial week |
| F5 shifts and days | 1 day | One weekly report |
| F12 online view | 4 to 6 days | One factory user signing in |
| F3 wear trend | 2 days | 4 to 12 weeks of data |
| OPC UA connector (source B) | 1 to 2 weeks | Half a day on site with the integrator |
| F6 bottleneck finder | 3 to 5 days | Two weeks of line data |
| F10 energy | 2 days | One week |
| F11 3D view and replay | 1 to 2 weeks | A site layout |
| F9 spare parts forecast | 2 to 3 days | Needs F3 |
| F16, F17 sharing and service record | 2 days each | |
| F14 try before you buy | 3 to 6 weeks | One planned cell to compare against |
| F19 each new robot brand | 1 to 3 weeks | A controller to read from |
| F7, F8 traceability and quality | 1 to 2 weeks | A regulated site with part IDs |
| F15 what-if planner | 2 to 3 weeks | Needs F14's simulation |
| F18 risk score | 1 to 2 weeks | A year of fleet data |

## 10. How to build it well

- **One language end to end.** JavaScript (Node 20) on the agent, in the cloud functions and in the browser, so rules
  are written once (`monitor/rules.mjs`) and run everywhere.
- **Simulator first, always.** Every feature gets a scripted URSim run that produces the effect it detects (heavier
  payload, slower cycle, a stop), and a test that checks the finding.
- **Real data becomes tests.** With the factory's permission, anonymised recordings from trials are kept as test
  files, so a check that worked once keeps working.
- **Switch features on per site.** Each site has a list of enabled features, so a half-built feature can run at one
  trial factory without reaching the others.
- **Small, finished pieces.** One feature, one Linear issue, one set of tests, deployed. Nothing half-done on `main`.
- **Answers before pictures.** Build the number first (F6's "€X a week"), then the 3D view that shows it.

## 11. Who does what

Claude Code builds and tests in this repository. Some things only you can do, because they need a person, a
signature, a password or a real factory.

| Claude Code (in this session) | You |
|---|---|
| Write every feature's code and tests; run them on the simulator | Talk to factories, integrators and investors: emails, calls, visits |
| Keep the website, plans, Linear and documents up to date | Plug in the agent PC on site and get the factory's IT to approve it |
| Draft emails, one-pagers, call scripts, applications and the pitch | Send emails from your own account; sign agreements and trial terms |
| Research competitors, grants, investors, rules | Run SQL and set keys in Supabase and Resend (both are blocked from this session, and keys never go in chat) |
| Read trial data and write the weekly reports | Check findings with the factory: did that really happen? |
| Write the set-up steps for each site | Test on real robots on site, and on any robot you can borrow |
| Review code and plans when asked | Decide: pricing, what to build next, Go / Pivot / Stop |
| | Insurance, legal advice, company formation, paying for anything |

**Where you'll need outside help:** a solicitor or law clinic for the trial terms and data agreement; an insurance
broker for cover (and later the guarantee); an integrator to open PLC access at each site; and later, a robotics
engineer as the first hire.
