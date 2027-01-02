# Money: budgets, invoices, five figures for a job

Rules `monitor/budget.mjs`, `invoice.mjs`, `jobmoney.mjs`; the same in `supabase/money.sql` (`money-same.mjs` presses both).
Pages: `budget-page.js`, `invoice-page.js`, the Costs tab in `job-page.js`; what they work from: `needs-money.js`; saving: `money-rules.js`.
Checks: `tools/checks/pages/money.cjs`, `real-db.cjs` (one job by hand from quote to invoice). See [[profit]], [[job-record]], [[buying]], [[roles]].

- Quoted, budget, planned, committed and actual are five answers to five questions. Never add them. A column with nothing in it is not drawn.
- Goods leave Committed as they come (`stillToCome`), and are an actual cost only when used. A supplier's invoice for an order is compared with what
  passed its check and is never a cost itself. One that names only a job is that job's cost.
- Hours typed at a step make labour the job's own, and its wages are then left out of the month's share. Until then wages are in the overhead, so
  labour and overhead are judged as one (`judge`, `lesson`).
- `actual` is null while a part of that kind is missing; `known` is the part that is known. Show it as "At least", and use it for "over budget".
- An approved budget never changes: a change sits in `next` until its own yes. An amount never goes in an activity note: everyone reads the log.
- An order made by people's reports has no start written down: it began when its first step did (`beganAt`), or Profit calls it not started.
- Only owners and managers are sent budgets and invoices. Approve with a plain `ask()`, never `askApproval`: its records are read by everyone.

## Traps

- `todayOn()` in a demo is the last day of its data, not the computer's. A check that types yesterday as a due day is not past due yet.
- `.st-inline` forms inside a closed `details` exist but are hidden: wait for the `details`.
