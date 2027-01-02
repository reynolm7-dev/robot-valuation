# Running the work: instructions, rework, checks, handovers, no connection

Rules `monitor/methods.mjs`, `handover.mjs`, `stepwork.mjs`, `waiting.mjs`; the same in `supabase/running.sql` and `stepwork.sql`
(`running-same.mjs` presses both). Pages: `method-page.js`, `stepwork-page.js`, `handover-sign.js`; saving: `running-rules.js`.
Checks: `tools/checks/pages/running.cjs`, `stepwork.cjs`, `real-db.cjs`. See [[orders]], [[roles]], [[keeping-records]].

- A step is worked to the newest approved revision, and every report names it. An approved revision never changes: the next one is a new record.
- Withdrawing the newest does not bring the one before back. The step then takes only a stop.
- Rework is not scrap and not good. What comes good is added to good once. A step with rework waiting can't be finished.
- Finished is not checked: a step whose instruction has checks is `checking` until someone passes it or sends it back.
- A handover lists what was open when it was signed. The newer areas load after the page, so saving waits for `inboxRead.whole()`, and says what it
  could not read. Never read `siteInbox()` for a record without asking that.
- With no connection, reports wait in `halberd.waiting.<site>` and go in order, under the account that made them. Only 22023, 40001 and 42501 are
  refusals; anything else goes on waiting. A refused one stays with its reason until a person removes it.
- `loadPlan(data, { keep: true })` is for Work only: every other page says it could not read, rather than show an old plan.

## Traps

- PL/pgSQL: `if case ... end ...` needs brackets, and `run.sh` hides the error. Run a copy without `2>/dev/null`.
- An option named like a function of the same file hides it (`keep` in `plans.js` crashed only the demos with stock to free). `plan.cjs` caught it.
- A signed form in a check must be filled straight after a reload too, not only after a walk that has loaded everything.
