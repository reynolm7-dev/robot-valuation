# The Same Next Step on Every Page: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every card and panel shows one clear main button, and a problem goes from the Overview to a recorded repair in six presses instead of nine.

**Architecture:** One pure function, `nextStep(item)`, decides the action and its words. One shared drawing function and one shared runner in `site/app/work-page.js` turn that into a button and carry it out, so each page only places the button and redraws itself. The question and the repair form stay as the shared dialogs in `site/app/repair.js`, loaded on demand.

**Tech Stack:** Plain HTML, CSS and vanilla ES modules; esbuild; `node --test`; Playwright.

**Spec:** `docs/platform/26-implementation-plan.md`, section U2.

## Global Constraints

- "Approving a suggestion makes a task for a person. It never spends money, changes a schedule or touches a machine."
- Found, confirmed, approved, done and checked stay separate stored steps, each with who and when.
- Start-up code stays under 160 KB gzipped and the largest file under 56 KB (`tools/checks/budgets.cjs`). `app.js`, `command.js`, `data.js` and `work-page.js` must not statically import `findings.js`, `ledger.js`, `repair.js`, `findings-page.js` or `tasks-page.js`.
- Every new button needs a class. Solid is for the main action only; vermilion is for faults only.
- Copy: sentence case, starts with a verb, no arrows, no middle dots, no exclamation marks. Text is 12px or larger, touch targets 44px.
- No existing action is removed: owner, due date, Dismiss with a reason, Not a problem, Done, Put back and Controls all stay.
- Work stays on `claude/ux-next-step`. Pushing to `main` deploys the live site and needs the owner's go-ahead.

## Decisions this plan makes

- The brief says the question opens in the panel. It opens as the shared dialog over the page instead, because Escape, focus return and the phone layout already work there and every page can use it.
- "Yes, approve the repair" is one press that saves two entries: confirmed and approved. No answer is chosen in advance.
- Solid buttons belong to cards, panels and dialogs. In lists (Today, Tasks) the same words appear on a secondary button, so a page is not a column of solid buttons.

## Review Focus

1. Pressing "Yes, approve the repair" twice quickly: one task is made. (Task 2)
2. Saving fails, for example with no connection: the reason is shown, nothing changes, and the button works again. (Task 3)
3. A robot with two problems: the card follows the worst one, and the other stays one press away. (Task 3)
4. The findings record cannot load: the page still draws, and pressing the main button says why it can't go on. (Task 3)
5. A 60-character robot name on a 390px screen: no button or text runs off the card. (Task 3)

---

### Task 1: The rule, and where each problem stands

**Files:**
- Create: `monitor/nextstep.mjs`, `monitor/nextstep.test.mjs` (both written)
- Modify: `monitor/inbox.mjs`, `monitor/ledger.mjs`, `tools/build-site.mjs` (written); `site/app/app.js` (`inboxMore`, `recordNow`)
- Test: `monitor/nextstep.test.mjs`, `monitor/inbox.test.mjs`

**Interfaces:**
- Produces: `nextStep(item | null, { href }) -> { do, text, href?, more: [{ do, text, href? }] }`, where `do` is `answer | approve | record | take | done | close | settle | dismiss | open | again | null`; `problemStep(state)`; `inbox({ …, standing: Map<issueId, state> })`, which sets `item.stands`; `findItem(B, id)` and `itemOn(B, subject)` from `inbox.mjs`, each `-> item | null`.

- [x] **Step 1: Write the failing tests for `nextStep` and `problemStep`, see them fail, write the rule** (49 tests pass across the three engine files)
- [x] **Step 2: Write the failing tests for the two lookups**

```js
test('a page finds an item by its id, and the worst one on a robot', () => {
  const at = (check, sev) => ({ id: `R1:${check}`, subject: 'R1', name: 'Cell 1', sev, title: check, fact: '' });
  const work = addTask([], { title: 'Check it', issue: 'R1:Grip time' }, { by: 'Ana', now: NOW });
  const B = inbox({ issues: [at('Cycle time', 'warn'), at('Grip time', 'crit')], work, now: NOW });
  assert.equal(itemOn(B, 'R1').id, 'R1:Grip time', 'the worst, even when someone has it');
  assert.equal(findItem(B, 'R1:Cycle time').stands, 'new');
  assert.equal(itemOn(B, 'R2'), null); assert.equal(findItem(B, 'nothing'), null);
});
```

- [x] **Step 3: Run `node --test monitor/inbox.test.mjs`.** Expected: FAIL, `itemOn` is not exported
- [x] **Step 4: Add `findItem` and `itemOn` to `monitor/inbox.mjs`.** Search `action`, `review`, `approval` and `hand`; `itemOn` sorts by severity, then list order; `findItem` normalises the id with the file's `idOf`
- [x] **Step 5: Pass `standing` from `inboxMore()` in `app.js`.** Keys are `issueKey` ids of open records from `recordNow()`. For robot arms, a latest repair whose `fixCheck(f).status` is `still` gives `still` without loading the record. `recordNow()` also loads the record when any stored finding has an `answer`, and redraws once when a state other than `new` arrives. A failed load leaves `standing` empty
  Built without the `fixCheck` shortcut: `standing` comes only from the findings record. The shortcut could disagree with the finding's own page, both ways, and the card, the panel and that page must agree.
- [x] **Step 6: Run `npm test` and `npm run build`.** Expected: 0 failures; the build reports that all links resolve
- [x] **Step 7: Commit** `Say where each problem stands, for the next step`

### Task 2: One press to answer, and an undo that takes back both entries

**Files:**
- Modify: `site/app/repair.js` (`askReal`), `site/app/work-page.js` (`takeOn`), `site/app/app.css`
- Test: `tools/checks/inbox.cjs`, `tools/checks/nextstep.cjs`

**Interfaces:**
- Produces: `askReal(item, answer = '', { owner = '', due = '' } = {}) -> { findings, wrong, owner, due } | {} | { answered: true } | null`; `takeOn(…) -> { task, undo } | { wrong: true, undo } | { answered: true } | null`, with `undo: () => Promise<void>`.

- [x] **Step 1: Change `inbox.cjs` to the new dialog, and watch it fail.** Replace each `input[value=…]` choice with `dialog [data-answer=right|partly|wrong]`. The owner is typed in the dialog under "Set an owner and a due date". Keep every existing assertion except "and needs an answer", since there is no empty submit any more
- [x] **Step 2: Add the double press to `nextstep.cjs`**

```js
await d.locator('dialog [data-answer=right]').dblclick(); await d.waitForTimeout(500);
await go(d, 'tasks'); ok(await d.locator('.wk-grp:has(#wkOpen) .wk-row').count() === 1, 'a double press makes one task');
```

- [x] **Step 3: Rebuild the `askReal` dialog.** Heading `#realH` "Is it a real problem?", then the evidence, then "What would be done: " with `item.next` when there is one. Buttons:

| Button | Look | Result |
|---|---|---|
| `[data-answer=right]` "Yes, approve the repair" | Solid | Saves at once |
| `[data-answer=partly]` "Partly" | Secondary | Shows "What else is behind it?" and a submit "Approve the repair" |
| `[data-answer=wrong]` "No, not a problem" | Quiet | Shows "Why is it not a problem?" and a submit "Close it" |
| `[data-back]` "Back" | Quiet | Returns to the three answers |
| "Cancel" | Quiet | Resolves `null`, as Escape does |

  The heading takes focus on opening. A `details` holds the Owner and Due fields. Buttons are disabled after the first valid press
- [x] **Step 4: Return `undo` from `takeOn`.** It removes the new task by id and puts back that one finding's earlier stored entry (or removes the entry when there was none), in a single `saveLists`; other entries are left alone. The owner and due date from the dialog win over the caller's
- [x] **Step 5: Run `node tools/checks/inbox.cjs http://127.0.0.1:8130/` against a fresh build.** Expected: `inbox: all fine`
- [x] **Step 6: Commit** `Answer and approve in one press, and undo both`

### Task 3: The Overview card and panel

**Files:**
- Modify: `site/app/work-page.js`, `site/app/command.js` (`mainAct`, `cardHtml`, `panelHtml`, `makeTask`, `accept`, `pick`), `site/app/app.css`
- Test: `tools/checks/nextstep.cjs`

**Interfaces:**
- Consumes: `nextStep`, `itemOn`, `findItem`, `takeOn` with `undo`.
- Produces, in `work-page.js`:
  - `stepHtml(step, id, { quiet = false, more = true } = {}) -> string`. The main action has class `nstep` and `data-next="<do>"` with `data-item="<id>"`; it is an `<a class="btn nstep">` when the step has an `href`, and `<p class="nstep nwait" role="status">` when `do` is null. `quiet` makes it `secondary`
  - `runStep(data, item, what, { by, owner = '' }) -> { did: 'task' | 'wrong' | 'repair' | 'nothing' | 'closed' | 'settled', text, undo? } | null`. `record` and `done` go through `finishTask`

- [x] **Step 1: Run `nextstep.cjs`.** Expected: FAIL, no `#ovCard .nstep` (seen)
- [x] **Step 2: Add the failing checks for Review Focus 2 to 5 to `nextstep.cjs`**
  - Saving fails: on the practice customer (`trial-backend.cjs`, stage `trial`), abort the `monitor_save_settings` request and approve. An error message shows, `.nstep` is enabled and still reads "Say if it is a real problem"
  - Two problems: pick a robot with two in the mixed demo. The card names the worst, and "Also found" in the panel links to the other's finding
  - The record cannot load: abort `**/chunks/findings-*.js`, open the shop demo and press `.nstep`. The Overview is drawn, an error message shows, and there is no uncaught error
  - Long name: a robot named with 60 characters, at 390px. `#ovCard` has `scrollWidth <= clientWidth`
- [x] **Step 3: Write `stepHtml` and `runStep`, and use them in the card and the panel.** The card keeps "Why" (`#ovCardWhy`) as a quiet button; with no problem the main action is "Open the full record" and "Details" is quiet. The card shows "What to do: " with `item.next` when the step is `approve`. In the panel "Open its record" stays secondary
- [x] **Step 4: After a step, repaint in place and focus the new `.nstep`.** `did: 'task'` shows the undo bar with `undo`; `wrong` redraws the page. Remove `mainAct`, `makeTask` and the `fcmain`, `fpmain`, `fcmaindone` and `fpmaindone` classes from `command.js` and `app.css`
- [x] **Step 5: Run `nextstep.cjs`.** Expected: every line up to "One wording on every page" is `ok`, at 1440 and 390, including `6 presses to a recorded repair`
- [x] **Step 6: Commit** `One main button on the Overview's card and panel`

### Task 4: The other panels and records

**Files:**
- Modify: `site/app/command-pages.js` (`mapPanel`, `profilePage`), `site/app/app-pages.js` (`panelHtml`, `suggestBlock`, `bindSuggest`, `jobPage`), `site/app/agent-page.js` (`data-job-ok`)
- Test: `tools/checks/nextstep.cjs`

**Interfaces:**
- Consumes: `stepHtml`, `runStep`, `itemOn`, `findItem`.

- [x] **Step 1: Run `nextstep.cjs`.** Expected: FAIL at `#vpanel .nstep`
- [x] **Step 2: Place the step on each surface**

| Surface | Item | Placement |
|---|---|---|
| Map panel | `itemOn(B, r.id)` | Solid, first in the button row; "Open its record" stays secondary, and is dropped when it is already the main action |
| Robots panel (`#vpanel`) | `itemOn(B, r.serial)` | Solid under the status line; "Open full record" stays secondary, and is dropped when it is already the main action |
| Robot and machine record (`.sg`) | Each suggestion and open task, by `findItem` | First one solid, the rest secondary; replaces "Investigate". "Dismiss" and its reasons stay for suggestions |
| Mobile robot and humanoid record | `itemOn(B, id)` | Solid in the page head; nothing when it has no problem |
| Order | `findItem(B, 'order:<id>')` | Its own page does not offer "Open the order": it shows "Make a task" solid, then "Mark done". "Share with the customer" is secondary while the order is late, solid otherwise |
| George's page | `findItem` on the suggestion's issue, else the suggestion | Replaces "Approve" on each card, secondary after the first |

- [x] **Step 3: Change the sentence above the record's suggestions** to "Approving makes a task for a person, listed on Tasks. Nothing is sent to the robot." (or "machine")
- [x] **Step 4: Run `nextstep.cjs`.** Expected: the map, robot, record and order lines are `ok`; Today and Tasks still fail
- [x] **Step 5: Commit** `The same next step on the map, records, orders and George's page`

### Task 5: Today and Tasks

**Files:**
- Modify: `site/app/app.js` (`todoHtml`, `markTodo`), `site/app/tasks-page.js` (`itemRow`, `taskRow`)
- Test: `tools/checks/nextstep.cjs`, `tools/checks/inbox.cjs`, `tools/checks/findings.cjs`

**Interfaces:**
- Consumes: `stepHtml(…, { quiet: true })`, `runStep`.

- [x] **Step 1: Run `nextstep.cjs`.** Expected: FAIL at `.todo … .nstep`
- [x] **Step 2: Today.** `.nstep` replaces "Take it" and passes `owner: myName()`, so the task is still in that person's name. "Done" (`[data-st=done]`) stays
- [x] **Step 3: Tasks, waiting rows.** `answer` is a plain `.nstep` that opens the question. `approve` and `take` keep the owner and due form in `details.wk-approve`, with `.nstep` on its `summary`. "Not a problem", "Dismiss" and "Done" stay as they are
- [x] **Step 4: Tasks, open rows.** A task about a problem reads "Record the repair"; any other reads "Mark done". Both keep `[data-close]`, and "Put back" stays
- [x] **Step 5: Run the three checks.** Expected: `next step: all fine`, `inbox: all fine`, and no failure in `findings.cjs`
- [x] **Step 6: Commit** `The same next step on Today and Tasks`

### Task 6: Prove it, write it down, push the branch

**Files:**
- Modify: `tools/checks/run-all.mjs`, `docs/platform/26-implementation-plan.md` (U2), `brain/inbox.md`, `brain/index.md`
- Create: `brain/next-step.md`

- [x] **Step 1: Add `nextstep.cjs` to `CHECKS` in `run-all.mjs`** as "the same next step on every page, six presses to a recorded repair"
- [x] **Step 2: Run `npm test`, `npm run build` and `npm run check:site`.** Expected: 0 failures and `All site checks passed`, with start-up under 160 KB
- [x] **Step 3: Look at the card, question, panel, Today and Tasks** at 1440 and 390, light and dark. Fix anything cut off, overlapping or out of line
- [x] **Step 4: Update the brief and `brain/`.** The brief records what was built and the dialog decision. `brain/next-step.md` says where the rule lives and that a new surface uses `stepHtml` and `runStep`
- [ ] **Step 5: Commit, push `claude/ux-next-step`, and confirm GitHub's test run passes.** Then ask the owner about `main`
