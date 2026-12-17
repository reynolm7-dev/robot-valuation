# Richer factory notes

## Context

The Agent page shows a Factory notes panel, but today it holds only four facts worked out from settings (shifts, the robot that sets the pace, service interval, part value). People on the floor know much more: what the site is aiming for, which problems are already known, and why things were decided. None of it reaches the brief or the answers, so Halberd repeats findings everyone already knows and can't say whether a figure is good or bad for this site.

The idea comes from the "institutional memory with hands" argument: a team's judgement only helps if it is written down where the work happens and used by the tool that does the work.

## Scope

In:
- Three kinds of note: **goals and targets**, **known problems**, **decisions and why**.
- Adding, editing and closing notes from the Agent page.
- Answers and the shift brief **cite and compare**: quote matching notes with who wrote them and when, compare figures with targets, and mark findings that match an open known problem as "already known".

Out:
- People and contacts (not chosen, and kept out of the public repo's habits).
- Any language model or new AI service. Matching is rules-based: subject, metric and words.
- Anything that sends commands to robots or changes their settings. Notes are read by Halberd, never acted on by machines.

## Constraints

- Rules-based engine, pure functions in `monitor/`, copied to `site/app/engine/` by the build's ENGINE list.
- Site data only: nothing private goes into `brain/` or the repo. Demo notes are labelled as simulated.
- Never fabricate numbers: a goal compared with "no data" says so.
- Every answer line keeps its kind tag (fact, calculated, estimate...). A quoted note gets its own kind, **Note**, so a reader can tell what a person wrote from what Halberd measured.
- Frontend rules from `docs/platform/figma/design-system-rules.md` (classes on every button, no all-caps eyebrows, brass only for actions).

### Alternatives check: where notes live

1. **Extend `settings.notes`** (the existing floor notes). Cheap, but floor notes are pinned observations tied to a moment and a robot's signals; mixing kinds would muddle search and the weekly report.
2. **New `settings.facts` list, saved with `saveList`** like notes and routines. Same storage, same activity-log line, no schema change, works in demo and signed-in sites. **Chosen.**
3. **New Supabase table.** Better for history and many writers, but needs a migration, RLS and policies for a small list. Revisit if a site passes a few hundred notes.

## Applicable skills

- `frontend-design`, `vectorlab-ux-skills:forms`, `labels`, `empty-states`, `verbs` for the editing panel.
- `dataviz` only if goals get a progress mark (phase 4).

## Phases

1. [[plans/01-richer-factory-notes/phase-1-fact-type]]
2. [[plans/01-richer-factory-notes/phase-2-storage]]
3. [[plans/01-richer-factory-notes/phase-3-panel]]
4. [[plans/01-richer-factory-notes/phase-4-goals-in-brief]]
5. [[plans/01-richer-factory-notes/phase-5-known-problems]]
6. [[plans/01-richer-factory-notes/phase-6-cite-in-answers]]
7. [[plans/01-richer-factory-notes/phase-7-decisions]]
8. [[plans/01-richer-factory-notes/phase-8-demo-notes]]
9. [[plans/01-richer-factory-notes/phase-9-docs]]

## Verification (whole plan)

- `npm test` passes, with new tests per phase.
- `node tools/build-site.mjs` builds and all local links resolve.
- Sweep (`tools/checks/sweep.cjs`) passes.
- Playwright screenshots of `#/agent` at 1440 and 390 with notes present and empty; no console errors, no horizontal scroll.
