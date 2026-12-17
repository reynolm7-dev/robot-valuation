# Brain

The `brain/` directory is an Obsidian vault: persistent memory across sessions. It comes from Lauren Tan's brainmaxxing (github.com/poteto/brainmaxxing, MIT, see `brain/LICENSE-brainmaxxing`). Skills: `/reflect`, `/meditate`, `/ruminate`, `/plan`, `/review`, `/brain`.

- **Read first.** Read brain files relevant to your task before acting.
- **Write** after mistakes, corrections, or notable codebase learnings.
- **Structure:** One topic per file. Directories with `[[wikilink]]` indexes — no inlined content.
- **Maintain:** Delete outdated notes and stale artifacts.
- **This repo is public.** Never write personal details (names, emails, phone numbers), contacts, prices agreed with sellers, keys or anything from the private Google Sheet into `brain/`. Keep notes about the code and how to work on it.

# Noodle

Noodle (github.com/poteto/noodle, MIT) can run agents on this repo in a loop. Config: `.noodle.toml` (supervised mode: you approve every merge). Backlog: `todos.md`. Skills: `noodle`, `schedule`, `execute` in `.claude/skills/`. Backlog scripts: `adapters/`. Runtime state lives in `.noodle/` and agent worktrees in `.worktrees/`; both are git-ignored. Agents never push: pushing to `main` deploys the live site.

# Design

Before building UI from a Figma design, or sending a page to Figma, read `docs/platform/figma/design-system-rules.md` (tokens, components, icons, assets and the visual rules).
