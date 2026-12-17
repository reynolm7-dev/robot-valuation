# Factory notes

Goals, known problems and decisions people write on the Agent page, and how Halberd uses them. Plan: [[plans/01-richer-factory-notes/overview]].

- **Storage.** `settings.facts` (max 60, `saveList` in `data.js`), each change logged to the activity log. Demo: in the browser, seeded by `demoFacts()` in `monitor/demo-site.mjs` with `source: 'demo'`. Editing a demo note makes it `source: 'person'`.
- **Type.** `monitor/factnotes.mjs`: `makeFact` / `validFact` (subject `site`, `robot:<id>` or `line:<id>`; goal needs a `METRIC_DEFS` id, numeric target, day or week; decision needs a why, optional `until` date). Percent targets are stored as fractions; the form takes 75 for 75%.
- **Goals in the brief.** `compareGoals(goals, valueOf)` with `kit.goalActual` (command.js): last 7 days from `factsOf(model, scope)`; figures in `ADDITIVE` with a goal "a day" use the daily average. `LOWER_BETTER` flips met/short. `goalSentence` in `brief.mjs` names the goal furthest short.
- **Known problems.** `matchProblem(suggestion, problems, { subject, name })`: same robot (or both site-wide) and one shared word by its first four letters, ignoring the robot's name and filler words. A match moves the job to `known` in `workView`, out of the approval count.
- **Answers.** `ask()` wraps `askCore()` with `withNotes()`: up to two quoted notes (kind `note`, with `by` and `at`) and one goal comparison, before the recommendations. A robot note is weighed only against the lines about that robot (a word elsewhere in a long answer pulled in wrong notes). A recommendation that an active decision on the same robot covers becomes a note saying what was decided.
- **Decisions hold back jobs.** `matchDecision` (same subject, a shared word, still in force) tags a job `decided`; `workView` lists it with the known ones under "Already known or decided" on Tasks and in the brief. After the review date it no longer matches, so the job comes back (the packing demo shows this).
- **Decisions.** `activeDecisions` / `dueForReview` compare `until` as a UTC date; past ones show under To review and in `reviewSentence`.
- **Kit gotchas.** `agentKit().rows` needs `id` and `kind` for the About list and matching. `askCtx().facts` is a getter, because the kit is built once per route and notes change while the page is open.
- No language model is involved and nothing is sent to a machine.
