Back to [[plans/01-richer-factory-notes/overview]]

# Phase 5: Known problems mark findings as already known

Status: done. matchProblem in factnotes.mjs; workView returns `known`; Agent brief and Tasks list them as "Already known" with the note, and they leave the waiting count.

## Goal
When a suggestion or unusual finding matches an open known problem (same subject and overlapping words or check), it is shown as "Already known" with the note quoted, and it no longer counts as a new job waiting for approval.

## Changes
- `monitor/factnotes.mjs`: `matchProblem(finding, problems)`.
- `monitor/work.mjs`: `suggestionsFrom` tags matches with `known: note`.

## Data structures
Suggestion gains optional `known` (the matching fact note).

## Verification
- Static: tests for a match, a closed problem (no match), a different robot (no match).
- Runtime: in the demo, add a problem for the robot behind the top suggestion; the card shows "Already known" and the waiting count drops by one.
