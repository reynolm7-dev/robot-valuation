# George, Halberd's assistant

George is a machine: write "George" or "it", never he or she.

## What is where

- `monitor/george.mjs`: what a typed question means (`understand`) and the answer (`reply`, which calls `answer`). Pure, so it is tested in
  Node. `monitor/ask.mjs` holds the older answers that the pages share, `monitor/say.mjs` the words for a robot, a day and a
  length of time, `monitor/why.mjs` what lost time and a single day are made of.
- `monitor/george-phrases.mjs`: about 500 things people type, with the question each one means. When George misses one, add
  the line there first, see the test fail, then widen a pattern in `george.mjs`.
- `site/app/george-kit.js` gathers what George answers from (`desk(kit)`). `george.js` is the panel, `agent-page.js` the page.
- George works from written rules on the site's own data. It is not a language model and must never be called one. It
  suggests; people approve.

## Rules for an answer

- Every line carries what it is: Fact, Calculated, Prediction, Estimate, Recommendation, Note. A figure without its basis
  doesn't go in.
- Say what can't be known and what would be needed ("I can't tell: no material or stock is recorded in Halberd").
- Say when to ask again. How much history an answer needs is in `NEEDS` (days) in `george.mjs`: findings 3, money and
  "how busy" 7, an unusual day 5 working days before it, a rise in lost time two full weeks.
- A question that names a month, a quarter or a year is never answered with a week in silence. `longAsked` and `monthSpan`
  (`why.mjs`) read and measure it; parts and lost time add up the month, and `reply` puts a line before every other answer
  that is about seven days. An answer that did use the month sets `span: true`.
- The app loads 42 days of hours. Say "the hours I read start on…", not that there are none before.
- A tie is never called "the most", and a quarter of the data is never called a trend.
- Two answers about the same thing name the same robot. "Which robot to help first" is `helpFirst(ctx)` in `ask.mjs`: use it
  for adding a robot, moving a robot and lost capacity alike.
- With one robot, answer about that robot in its own words (`ONE_Q`), not about "the most" of one.
- A name that isn't on the site ("Cell 7") is said back, before the answer about all of them.

## Traps

- `\b` doesn't match before `@asset`, the mark that stands for a robot's name while a question is read.
- Regex lookbehind breaks older Safari: don't use it in anything the browser loads.
- Machines are in `allRows().machines`, not in `rows`. A machine's id starts `m:`.
- An event's `at` is in seconds; an hour's `periodFrom` is a date in words.
- Machine checks have two wordings ("Blocked" and "Blocked by the next machine"): compare with `issueKey`.
- `george-kit.js`, `findings.js`, `ledger.js` and `repair.js` load when they are needed. Importing one of them from
  `app.js`, `command.js`, `data.js` or `work-page.js` puts it in the start-up code.
