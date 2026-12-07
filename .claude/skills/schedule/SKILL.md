---
name: schedule
description: Noodle scheduler for this repo. Reads .noodle/mise.json and writes .noodle/orders-next.json. Use when Noodle's loop needs orders, or when /schedule is invoked.
schedule: "When orders are empty, after backlog changes, or when session history suggests re-evaluation"
---

# Schedule

Read `.noodle/mise.json` and write `.noodle/orders-next.json`. Never write `.noodle/orders.json`; the loop promotes the file itself. `noodle schema mise` and `noodle schema orders` are the source of truth for both formats.

Work without asking the user. This repo runs Noodle in supervised mode, so the user approves every merge.

## What to schedule

- **One item at a time.** Pick the highest backlog item that is open and not blocked. Finish it before starting another. If nothing is actionable, write `{"orders": []}`.
- **Order id** is the backlog item id, as a string.
- **Small, clear items** (one concern, a few files): one order with an `execute` stage. Use the item's title and any notes as the prompt.
- **Large or unclear items** (many files, new structure, open design questions): one stage with a prompt and no `do`, asking the agent to run `/plan` and write the plan to `brain/plans/`. Don't use `execute` for this. Next cycle the item has a `plan` field and can be executed phase by phase.
- **Items with a plan:** read the plan's overview and phase files. Schedule one `execute` stage per unfinished phase, in order, and put the phase brief in `extra_prompt`.
- **After a completed execute stage**, a `reflect` stage is optional. Add one only when the work taught something worth keeping in `brain/`.
- **Failures:** if an item has failed twice in recent history, don't schedule it again. Leave it for the user.

## Routing

- Every stage: `"provider": "claude"`, `"model": "opus"`, `"runtime": "process"`.
- Every order has a `rationale`: one sentence on why this item, now.

## Never schedule

- Anything that pushes to GitHub, deploys, sends email, or changes the Google Sheet, Linear or Supabase. Pushing to `main` publishes the live site, so the user does that.
- Work on items marked `#parked` or in a section named `Parked`.
