Back to [[plans/01-richer-factory-notes/overview]]

# Phase 3: Factory notes panel on the Agent page

## Goal
People can read, add, edit and close goals, known problems and decisions from the right column of the Agent page. The four settings-derived facts stay, marked as coming from settings.

## Changes
- `site/app/agent-page.js`: `knowHtml` lists notes grouped by kind, with an "Add a note" form (kind, text, subject, and the fields for that kind).
- `site/app/agent.css`: `.ax-fact*` styles.

## Data structures
None new.

## Verification
- Static: tests pass; every new button has a class.
- Runtime: Playwright adds one of each kind, closes the problem, edits the decision; screenshots at 1440 and 390; empty state reads as an invitation ("Write down what this site is aiming for").
