# The next step

One rule says what the main button is: `nextStep(item)` in `monitor/nextstep.mjs`. Its table of finding states also words the
finding's own page (`nextOf()` in `ledger.mjs`).

- **A new page uses `stepHtml()` and `runStep()` from `work-page.js`, and writes no step wording.** The item comes from
  `findItem()` or `itemOn()` (see [[inbox]]). Give `nextStep` the href of the record the page is about. The one exception is
  `onFloor` in `command.js`, for marks that only a lens draws.
- **Bind `button[data-next]`**, not `[data-next]`: links carry it too.
- **`dismiss`, `again` and `open` are the page's to handle.** `runStep` returns null for them. Dismiss needs `reasonForm()`.
- **One solid button in a panel.** In lists pass `quiet: true`, which draws the secondary button.
- **Pass `button` to `runStep`.** It holds it with `aria-busy`, not `disabled`, so the question can give focus back.

Traps met while building it:

- `standing` comes only from the findings record ([[findings-record]]). A shortcut through an arm's own repair check could
  disagree with the finding's page, both ways, so it went.
- An `answer` press never approves. With nothing left to ask it saves nothing and says someone has answered. An approval must
  come from a button that says approve.
- A page with its own Undo removes the old bar after a later step. The old Undo would take back only half.
- A double click's second press can land on whatever has taken the button's place. `runStep` drops it.
- To test "the record cannot load", block `{findings,repair}-*.js`: the record's code is in a shared chunk.

Checked by `monitor/nextstep.test.mjs` and `tools/checks/nextstep.cjs`.
