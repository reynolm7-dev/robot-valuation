Back to [[plans/01-richer-factory-notes/overview]]

# Phase 6: Answers cite matching notes

Status: done. ask() quotes up to two notes (kind "Note", with who and when) and one goal comparison, before the recommendations. A note on a robot is weighed only against the lines about that robot. Screenshot: docs/platform/22-factory-notes-answer.png.

## Goal
Ask Halberd answers quote the notes that bear on the question, with who wrote them and when, under a new kind tag, **Note**.

## Changes
- `monitor/ask.mjs`: `ask()` reads `ctx.facts`; adds `note` to `KIND_LABEL`; appends up to two note blocks for the asset or topic asked about, plus a goal comparison when the question is about a metric with a goal.
- `site/app/command.js`: `askCtx` passes facts; `answerHtml` styles the Note tag.

## Data structures
Answer block gains kind `note` with `by` and `at`.

## Verification
- Static: tests that an asset question cites that asset's open problem and not a closed one; that no facts leaves answers unchanged.
- Runtime: ask "How is Robot 2 doing?" in the demo and see the quoted note with its date.
