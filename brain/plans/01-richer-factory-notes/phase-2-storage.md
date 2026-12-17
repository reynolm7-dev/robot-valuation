Back to [[plans/01-richer-factory-notes/overview]]

# Phase 2: Storage and engine wiring

Status: done. Engine copy builds; `AG.facts` gives the Agent page list, save, edit, close, reopen and remove; a demo save survives a reload and logs an activity line.

## Goal
Fact notes load and save with the site, like floor notes and routines.

## Changes
- `tools/build-site.mjs`: add `factnotes` to the ENGINE list.
- `site/app/app.js`: `factsOf()` reading `settings.facts`; save, edit and close through `saveList(state.data, 'facts', ...)` with an activity-log line ("Added a goal: ...", "Closed a known problem: ...").

## Data structures
`state.data.settings.facts`: array of fact notes from phase 1, newest first.

## Verification
- Static: build passes; the engine copy exists in `dist/app/engine/factnotes.js`.
- Runtime: in a browser console on the demo, save a note, reload, and see it in `settings.facts` and the activity log.
