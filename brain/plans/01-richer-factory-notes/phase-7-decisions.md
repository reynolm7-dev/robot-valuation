Back to [[plans/01-richer-factory-notes/overview]]

# Phase 7: Decisions in answers, with review dates

## Goal
Answers and recommendations about a subject show the decision that applies ("Kept on one shift until March: waiting for the new fixture"), and decisions past their `until` date are listed as "to review" in the panel and the brief.

## Changes
- `monitor/factnotes.mjs`: `activeDecisions(decisions, subject, now)` and `dueForReview(decisions, now)`.
- `monitor/ask.mjs`: recommendation blocks that conflict with an active decision on the same subject say so instead of repeating the advice.

## Data structures
None new.

## Verification
- Static: tests for active, expired and no-date decisions.
- Runtime: a decision with a past date appears under "To review" on the Agent page.
