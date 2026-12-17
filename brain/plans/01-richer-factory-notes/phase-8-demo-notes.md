Back to [[plans/01-richer-factory-notes/overview]]

# Phase 8: Demo notes

Status: done. demoFacts in demo-site.mjs gives each of the four demos a goal, a known problem that matches a live suggestion, and a decision (the packing one is past its review date). Shown with an "Example note" label until edited.

## Goal
Each demo factory ships with a few notes of each kind so the feature can be seen without typing, each marked as simulated.

## Changes
- `monitor/demo-site.mjs`: seed `settings.facts` with `source: 'demo'`.
- `site/app/agent-page.js`: demo notes show "Example note".

## Data structures
None new.

## Verification
- Static: test that every demo note passes `validFact`.
- Runtime: all three demos show notes, a goal sentence in the brief and one "Already known" card; sweep passes.
