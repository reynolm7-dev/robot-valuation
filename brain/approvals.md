# Approvals and history

`#/approvals` lists what waits for a yes and every decision. `#/approvals/<robot|job|task|finding>/<id>` is one history.
Rules in `monitor/approvals.mjs` and `monitor/history.mjs`; the form is `site/app/approval-form.js`.

## Rules
- Levels: automatic, needs approval, not offered. An unknown kind needs approval. Machine settings, safety settings and
  commands are never offered. Anything that costs money needs a yes (`RULES.limit` is 0 and has no control).
- Until there are roles every member can approve, and the form and the page say so.
- A yes changes no machine and no order. It makes a task, or says a person may go ahead.
- `approval` records are never changed: `{ kind, title, subject, answer, why, eur, basis }`, plus `asked`, `effect` and `ref`
  (a finding's `robot:check`) so a history can find them.
- Decisions are read back from where they are kept (records, tasks, findings), so a repair approved anywhere is listed
  without writing it twice.
- The real-problem question (`askReal`) and a finding's page show the form's facts (`detailHtml(requestFor(…))`) beside
  their own buttons, so a yes stays one press. Both keep the answer through `keepAnswer`, as the form does, and both offer
  "Request changes" where records can be kept.
- The task or change is saved first and the record second. A record with `made` only adds its details to what it made,
  so once that is undone it is not listed (`decisions`).

## Traps
- A request may give `current()`. When it is false at the press, nothing is saved: the item was dealt with meanwhile.
- One event once: the same answer as a record and as a task or finding step within ten minutes is one entry, and an activity
  note that only says a listed step again is dropped. A new note the app writes for a step goes in `SAID` in `history.mjs`.
- `loadRecords` keeps what it first read. In a demo `loadApprovals` reads again, so the examples are not lost when another
  page asked first.
- On a real site without the records table the form's answer is only in the activity log.

- A real site loads only weeks of readings and the latest of its log and lists: a history says from when it is complete
  (`reach` in `history.mjs`), and never that nothing happened before.
