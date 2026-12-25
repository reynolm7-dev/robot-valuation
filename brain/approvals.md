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
  so once that is undone it is not listed (`decisions`). Opening a
  finding again is not an undo: its answer stays listed.

## Which occurrence a decision belongs to
- One rule, `occurrenceOf` in `monitor/occurrence.mjs`, read by `decisions`, the history, the findings record and the
  inbox. An occurrence ends when the problem went back to normal, was answered or closed, or its repair was recorded.
  Where the records cannot show that one ended, it has not.
- A start that only moves with the readings or the week is not an ending (`loose` runs in `ledger.mjs`: held by the
  week's check alone; `began` is set only where the readings show a quiet week before).
- Take back and Put back remove the one task pressed; undoing a dismissal removes the one dismissal (`bringBack`).
- A yes belongs to its own occurrence: an older open task does not cover a problem that is back (`currentWork`), and a
  repair's cost goes on the approval of its occurrence or on none.
- A decision is never replaced: deciding a suggestion again adds an entry. A suggestion's key (`h:…`) is never a
  problem's id.

## Left on purpose
- A finding's history keeps only its latest check of a repair.
- Cards and Tasks approve in one press, with no separate approval record.
- The form, the real-problem question and a finding's page are three forms that share one save.
- The floor panel has no history.

## Traps
- A request may give `current()`. When it is false at the press, nothing is saved: the item was dealt with meanwhile.
- One event once: the same answer as a record and as a task or finding step within ten minutes is one entry, and an activity
  note that only says a listed step again is dropped. A new note the app writes for a step goes in `SAID` in `history.mjs`.
- `loadRecords` keeps what it first read. In a demo `loadApprovals` reads again, so the examples are not lost when another
  page asked first.
- On a real site without the records table the form's answer is only in the activity log.

- A real site loads only weeks of readings and the latest of its log and lists: a history says from when it is complete
  (`reach` in `history.mjs`), and never that nothing happened before.
