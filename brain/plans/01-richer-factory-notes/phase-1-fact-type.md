Back to [[plans/01-richer-factory-notes/overview]]

# Phase 1: Fact note type and pure helpers

Status: done (monitor/factnotes.mjs, 6 tests).

## Goal
A pure module, `monitor/factnotes.mjs`, that defines the three note kinds and validates and normalises a note. No UI.

## Changes
- New `monitor/factnotes.mjs` with `KINDS`, `makeFact(input, { by, now })` and `validFact(note)`.
- New `monitor/factnotes.test.mjs`.

## Data structures
A fact note:
- `id`, `kind` (`goal` | `problem` | `decision`), `text`, `subject` (`site`, `robot:<id>` or `line:<id>`), `by`, `at`, `source` (`person` or `demo`).
- Goal: `metric` (an id from the metric registry, such as `oee` or `output`), `target` (number), `per` (day | week).
- Problem: `status` (`open` | `closed`), `closedAt`, `closedBy`.
- Decision: `why`, `until` (optional date after which it is shown as "to review").

## Verification
- Static: tests for each kind, missing text, unknown metric, a target that is not a number, a decision with no why.
- Runtime: none yet (no UI).
