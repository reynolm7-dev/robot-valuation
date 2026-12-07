---
name: execute
description: >-
  How Noodle agents implement a backlog item or plan phase in this repo: scope it, work in a worktree,
  run the site checks, commit, and hand back. Triggers: "execute", "implement", "build this".
schedule: "When backlog items, or phases of their linked plans, are ready for implementation"
---

# Execute

Do the work described in the order's prompt. Work on your own; don't ask the user. Supervised mode means the user reviews your work before it merges.

## 1. Scope

- **Plan phase:** read the phase file in `brain/plans/` and the plan's overview. Only do that phase.
- **Backlog item:** the order's prompt and `todos.md` entry are the scope.
- Read `CLAUDE.md` and the brain notes that bear on the task. Write down, in your first message, what will change and what won't.

## 2. Work in a worktree

Never edit files on `main`. Run `noodle worktree create <short-name>`, then work with absolute paths or `noodle worktree exec <short-name> <command>`. Don't `cd` into the worktree.

## 3. Verify

Run, from the worktree:

- `npm run check:site`: builds `dist/` and runs the browser checks (Playwright). It must pass.
- `npm test`: when you touched `server/`.

For visible changes, take a screenshot of the changed page and look at it. Don't commit failing work: fix it and run the checks again.

## 4. Commit

Plain-English, sentence-case messages that say what changed for a visitor or for the business, for example "Shop: show the Health Check date on each listing". One commit per logical change. Then run `noodle worktree merge <short-name>`. In supervised mode this waits for the user's approval.

## 5. Hand back

```bash
noodle event emit --session $NOODLE_SESSION_ID stage_yield --payload '{"message": "Done: <one-line summary>"}'
```

## Rules for this repo

- **Never push** to GitHub. Pushing to `main` deploys the public site; the user pushes.
- **No secrets.** Never write API keys or the Supabase service_role key into files. `.env` stays local.
- **The repo is public.** No personal details, contacts or private sheet data in code, docs or `brain/`.
- **Stay in scope.** Note anything else you find in your hand-back message; don't fix it.
- **Brand rules for the site:** no eyebrow labels, arrows or middle dots; square corners; signal yellow only for verification, position and focus. Listing photos must be real; model photos are labelled and credited.
