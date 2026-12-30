# The inbox

One list says what needs a person: `monitor/inbox.mjs`, fed by `siteInbox()` in `site/app/command.js`.

- **Never count or list problems on a page by itself.** Read `siteInbox()`; the Overview, Today, Tasks and the menu count must agree.
  `tools/checks/inbox.cjs` fails when they don't.
- **Taking a problem on goes through `takeOn()`** in `work-page.js`, from every page. It asks "Is it a real problem?" when nobody has
  said, so a finding can't be approved before it is confirmed. It returns an `undo()` that takes back the task and the answer.
  It makes no second open task for one problem.
- **The button and its words are not the page's to choose.** See [[next-step]].
- **A check's name for people is `sayCheck(f)`**, not `f.check`. Only the floor drawing and the tables of every check show `f.check`.
- `recordNow()` in `app.js` loads the findings record only when a site has an answered or left finding, a recorded repair, or a
  done task on a finding. `drawAgain()` then draws the page once more if that changes it, for the record and the areas together. The record must stay out of the start-up code.
- **Every "no" must take the item off the list.** A listed problem gets "Not a problem", an order, a line or a rule's to-do "Done", and only
  George's own suggestion "Dismiss". Dismissing the suggestion on a problem once said "Dismissed" and left the problem and the count
  where they were.
- **Anything new that lists problems leaves out `closedProblems()`.** The record's suggestions, George's page and the rules' to-dos once
  went on asking after "No, not a problem".
- **An area joins through `site/app/areas.js`**, loaded after the first page, never at start. What it works from is in one `needs-<area>.js` that its page
  uses too, and its `attention()` gives the items; its key goes in `AREAS` in `monitor/steps.mjs`. An item names in `same` the ids that
  say the same thing: the one listed first wins (checks, then Readers, Orders, Flow and the rest in the order of `areas.js`).
- Traps met: `svg { width: 100% }` in `app.css` makes any mark outside a sized parent fill its row, so size `.nymk` where it is used.
  Counts and names passed every check while the marks were 440 px wide: look at a picture too.

See [[next-step]], [[findings-record]], [[site-layout]], [[app-css-traps]].
- **The count in the menu waits until it is whole.** The newer areas and the findings record load after the first draw, so a number
  shown at once changes under the reader (7, then 22). `inboxRead.whole()` in `work-page.js` says when all of it is in; until then
  the menu gives no number and a page that lists the inbox adds `soFar()`. A page that can't say anything yet marks itself
  `[data-redraw]` and is drawn again then, as Approvals does. `tools/checks/pages/first-look.cjs` records every number shown.
- **A late redraw must never run over a field someone has changed**, and an inbox item must be one somebody can clear.
- Approvals' first list is Tasks' "to approve", so the two count the same. Problems that need an answer first are listed apart.
