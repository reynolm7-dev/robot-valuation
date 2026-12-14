# Customer success: the value at hour 1, day 1, day 3, week 1 and months 1 to 3

Written 10 December 2026. This is how a trial factory gets value from Halberd, step by step, from the hour the monitor
connects to the third paid month. It follows the product as built (`docs/product-plan.md`). The two emails that carry
the trial are in `offer/trial-emails.md`.

**Built around two facts from the code.** The monitor sends a summary every hour, and a robot's healthy baseline is
its first 3 days (`baselineDays: 3` in `monitor/agent.mjs`). So health checks can't judge anything before day 3,
and the first two days have to earn trust another way. The wear trend (F3) needs 4 weeks of data, so it appears at
the very end of the 4-week trial.

## The value, step by step

| When | What the customer gets | What they feel | Proof it landed |
|---|---|---|---|
| **Hour 1** | The robot shows up in Halberd: its model, serial number and software version, whether it is running, and the first hour's cycles and stops | "It's connected and it didn't touch anything" | The first hourly summary arrives, and their IT contact signs off |
| **Day 1** | A first shift report (F5): hours producing, stops by type, median cycle time, and hours produced in unattended shifts | "I didn't know it stopped that often at night" | They open the report or forward it |
| **Day 3** | The baseline is set and health checks (F1) go live: first OK, Watch and Act now findings, with the numbers behind them | "It knows what normal looks like for *my* robot" | Findings show up; alerts (F13) are on |
| **Week 1** | The first weekly report, plus a 15-minute call. It shows repeated stop causes and the minute before each stop (F2), and what to check | "This saves me time finding out why it stopped" | They do one thing the report suggested |
| **Month 1** (trial ends) | Four weeks of history, so the wear trend (F3) unlocks and spare parts can be forecast (F9). A trial review tallies what was caught and the hours produced | "Stopping this would leave me blind" | They agree to the monthly fee in writing |
| **Month 2** | More robots or the whole line, which brings the bottleneck finder (F6) with a euro value per week. A private link for their integrator (F16) | "It tells me where to spend" | A second robot is added, or the integrator uses the link |
| **Month 3** | The first planned repair instead of a breakdown, a monthly owner summary, and the robot's service record (F17) | "Downtime is now something I plan for" | They renew and give a referral or a named quote (with written consent) |

## What we do at each step

- **Before hour 1:** send the trial terms (`offer/trial-terms.html`), the site setup sheet (`offer/site-setup.pdf`: production questions and the network sheet for IT), and ask for the site
  settings: shift times, which shifts run unattended, target cycle time, and what an hour of stopped line costs.
  Without the stopped-line cost, nothing later can be put in euro. Settings shows which of the four are still missing.
- **Hour 1:** stay on the call or on site until the first summary arrives, then send a short note that says
  it's connected and what it reads. This step is mostly about trust.
- **Day 1:** send the first shift report by email with one sentence on the most surprising number. Don't wait for
  the weekly report. Template: *Day 1* in `offer/trial-emails.md`; the app fills it in
  (Reports, Day 1 email).
- **Day 3:** send a "baseline set" note that explains Watch and Act now, and confirm who gets alerts.
- **Week 1:** a 15-minute call to walk through the report and agree on one action. Book the week 4 review on this
  call. Write down what they cared about: that becomes the trial-end story.
- **Weeks 2 and 3:** weekly reports. Reach out within the hour if something turns to Act now.
- **Week 4:** the trial-end review using their own numbers: stops caught, causes found, hours produced, wear trend.
  Then the ask: a monthly fee per robot, agreed in writing. Nothing renews by itself (trial terms, section 8).
  Template: *Week 4* in `offer/trial-emails.md`.
- **Months 2 and 3:** offer to connect the next robot, share with their integrator, and send a monthly summary. At
  month 3, look back at the quarter and ask for a referral.

## Risks to plan for

1. **Day 1 has to carry the trial.** Health findings start at day 3, and the wear trend appears only at week 4. If
   the day 1 shift report is dull, the customer goes quiet before anything else lands, so the day 1 email matters
   more than any feature.
2. **The best value lands on the trial's last day.** The wear trend needs 4 weeks of data, and the trial is 4 weeks
   long. That's fine if the review is booked in week 1 for the end of week 4. If it slips, the trial ends before
   they see it.
3. **A quiet robot means quiet findings.** A healthy robot may show all OK for four weeks. The trial-end story then
   has to lean on production (stops, unattended hours, the minute before each stop) rather than "we caught a
   failure". The week 4 email has a version for each case.
4. **Alerts aren't live yet.** Product plan F13 says they get switched on and tested on URSim by 4 January 2027
   (Linear STA-64). The day 3 step depends on that.
5. **Success targets** (for example the share of trials that convert, or time to first action) are set after the
   first 3 trials, not guessed now.
