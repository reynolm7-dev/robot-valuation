# The next step

One rule says what the main button is: `nextStep(item)` in `monitor/nextstep.mjs`. Its table of finding states also words the
finding's own page (`nextOf()` in `ledger.mjs`).

- **A new page uses `stepHtml()` and `runStep()` from `work-page.js`, and writes no step wording.** The item comes from
  `findItem()` or `itemOn()` (see [[inbox]]). Give `nextStep` the href of the record the page is about. The one exception is
  `onFloor` in `command.js`, for marks that only a lens draws.
- **Bind `button[data-next]`**, not `[data-next]`: links carry it too.
- **`dismiss`, `again` and `open` are the page's to handle.** `runStep` returns null for them. Dismiss needs `reasonForm()`.
- **`isFinding(item)` in `steps.mjs` is the one test for "there is a finding behind this".** A rule's to-do and a task made from a
  safety, lost output or request mark have none: they are marked done, and no repair is asked about.
- **Look the item up again at the press**, and pass it even when it is null. `runStep` answers "settled" when the item no longer asks for
  that step. `itemFor(B, task)` finds the item of an open task.
- **Redraw after a save through `pressStep()` or `ifHere()`** (`command.js`). Someone may have gone to another page while it saved.
- **Give `saveList`, `saveLists` a function, not a list.** One person's saves go one after another (`turns.mjs`), so the function gets the
  list as the save before it left it. Return null when there is nothing to save after all: they then resolve false, and the page says why.
  A plain list worked out at the press loses what a save on its way adds to the same list. Notes, jobs, rules and facts still pass one.
- **A form gives `saveSettings` the settings it was drawn from**, as its third argument, and after each save what it saved.
  Else it puts back what was saved since it was drawn. Building from `data.settings` at the press needs no third argument.
- **Read a site again with `refreshSite(data)`**, never with `loadSite` on a site kept from before: that brings its old settings back.
- **`saving()` says a save is waiting or on its way.** Leaving the page then asks first; signing out waits for `saved()`, which is
  false when one failed. Anything else run in turn passes `false`, as `refreshSite` does.
- **Ask `openFor(work, { issue, key })` before making a task**, inside that function. It finds the open task for the same problem or
  suggestion. `reopenTask` gives null beside an open one, `dismiss` refuses, and `settle` closes it.
- **A record's head has the step** (`record-head.js`, loaded with the drawings). Rows below a solid head button are quiet.
- **One solid button in a panel.** In lists pass `quiet: true`, which draws the secondary button.
- **Pass `button` to `runStep`.** It holds it with `aria-busy`, not `disabled`, so the question can give focus back.

Traps met while building it:

- `standing` comes only from the findings record ([[findings-record]]). A shortcut through an arm's own repair check could
  disagree with the finding's page, both ways, so it went.
- An `answer` press never approves. With nothing left to ask it saves nothing. It says someone has answered only when there is an
  answer. An approval must come from a button that says approve.
- The old Undo bar goes as the next step starts. It would take back only half. Today and Tasks have no Undo bar.
- A double click's second press can land on whatever has taken the button's place. `runStep` drops it.
- `frameSections()` moves an `h2`'s id to the window it makes. To focus such a heading use `#id h2`, or its section, with `tabindex="-1"`.
- A redraw that is put right at once passes a check of the page's end state: `mapStays()` in the check watches every change.
- To test "the record cannot load", block `{findings,repair}-*.js`: the record's code is in a shared chunk.

Checked by `monitor/nextstep.test.mjs` and `tools/checks/nextstep.cjs`.
