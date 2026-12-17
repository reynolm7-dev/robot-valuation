Back to [[plans/01-richer-factory-notes/overview]]

# Phase 4: Goals compared in the shift brief

Status: done. compareGoals in factnotes.mjs, goalSentence in brief.mjs, goalActual in the agent kit (last 7 days, daily average for figures that add up).

## Goal
The brief says how the site is doing against its goals: "OEE is 71% against your goal of 75% (set by J. on 3 Dec)".

## Changes
- `monitor/factnotes.mjs`: `compareGoals(goals, actuals)` returning `{ goal, actual, gap, state }` with `state` = met | short | no data.
- `monitor/brief.mjs`: `noteSummary` takes goal comparisons and adds one sentence for the largest gap.

## Data structures
Actuals come from the existing metric registry values for the period; no new data.

## Verification
- Static: tests for met, short, no data, and a goal on a robot that no longer exists.
- Runtime: demo brief shows the goal sentence; with no goals the brief is unchanged.
