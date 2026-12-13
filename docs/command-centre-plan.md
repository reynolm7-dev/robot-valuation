# Command centre: plan and checklist

The app becomes an industrial command centre: a dashboard of the work the robots do, not only of the robots. It answers
five questions on the first screen: what is happening now, are the robots and machines working, how much work they
complete, what is going wrong, and what the automation earns or saves.

## Decisions (13 Dec 2026)

- Scope: the whole app. Navigation: Overview, Fleet, Tasks, Production, Map, Maintenance, Intelligence, Analytics,
  Financials, Safety, then Settings. Existing pages merge in (Home → Overview, Robots → Fleet, Line → Map,
  Jobs and Parts → Production, Money → Financials, Notes → Maintenance, Apps → Settings).
- Shell: keep the ledger along the top and the left rail; drop the right outliner.
- Look: charcoal and brass, with a blue isometric map and colour-coded charts as the extra touch of colour.
- Fleet: arms, mobile robots (AMRs) and humanoids, public everywhere. Real maker and model names, with a note that
  Halberd has no link to those makers. Halberd connects only to Universal Robots arms today: humanoid and AMR data in
  the demo is simulated, and public copy says "one command centre for arms, mobile robots and humanoids" with
  "humanoid support in development".
- Demos: keep the machine shop, packing and welding demos; add a mixed-fleet demo.
- Intelligence: built-in answers from the site's own data, with links to the evidence. No paid AI.
- Planned only: autonomous task allocation, the robot marketplace, energy.
- Financials: typical cost estimates per robot type, shown as estimates the customer can change.
- Pictures: house-style drawings in the app and on the map; AI photos for the site and decks once a Gemini key is set.
- Stays private: building our own humanoids, buying factories.

## Headline figures

OEE, uptime (fleet availability), output, utilisation, cost per task.

## Checklist

### Data and engine
- [ ] 1. `monitor/fleet.mjs`: simulated humanoids and AMRs (tasks, status, battery, joint temperature, position), with tests
- [ ] 2. Mixed-fleet demo site: UR arms tending machines plus the simulated fleet, in the demo switcher
- [ ] 3. One fleet view for every site: arms from Halberd's analysis, humanoids and AMRs from the fleet data, with tests
- [ ] 4. `monitor/costs.mjs`: typical costs per robot type, cost per operating hour and per task, savings and payback, with tests
- [ ] 5. `monitor/intel.mjs`: insights and built-in answers to set questions, each with its evidence, with tests

### Shell
- [ ] 6. New rail with the ten sections and Settings, old links redirected, outliner removed, Planned items marked

### Sections
- [ ] 7. Overview: the command centre (headline figures, fleet by type, production against target, alerts, insights)
- [ ] 8. Fleet: every robot and machine, filters by type and status, a profile for each humanoid and AMR
- [ ] 9. Tasks: assigned, running, done and failed, success rate, repeated failures, each robot's task history
- [ ] 10. Maintenance: health scores, predicted service, wear, battery health, repairs, notes from the floor
- [ ] 11. Intelligence: insights, the question box with built-in answers, task allocation marked Planned
- [ ] 12. Analytics: colour-coded OEE (availability, performance, quality) and downtime by cause
- [ ] 13. Production, Financials, Safety: reshaped from Jobs, Parts, Line output, Money and stops
- [ ] 14. Map: the blue isometric floor with every robot and machine, moving robots, problem areas

### Art
- [ ] 15. Humanoid and AMR drawings in the house style, used on the map and in profiles

### Public material
- [ ] 16. Landing page: the command centre, the mixed fleet, honest support wording, fresh screenshots
- [ ] 17. Outreach: January emails, call script and grant drafts use the new wording

### Ship
- [ ] 18. Tests, site checks, docs and Linear updated; committed, deployed and checked live after each step
