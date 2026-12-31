# Roles made safe: answers, tasks and repairs with records of their own

Requirements: MSR-004, MSR-014, MSR-015. Status and tests are in [the ledger](27-implementation-ledger.md). `supabase/team.sql` stays off the live
database until everything here is built and tested, and the owner says yes.

## What was wrong

Answers, approvals and tasks are saved inside the site's settings as one text. A person whose role may not approve could still get past
the check with a request made by hand:

1. Moving a date in the kept copy of an old "not a problem" made it close a new problem.
2. Moving the date an old task was closed made its approval cover a new problem.
3. Leaving entries out of a save emptied a list, and an old page erased a newer answer.

## Records

`supabase/work.sql`:

| Table | One row is | Was |
|---|---|---|
| `monitor_work`, list `findings` | what people said about one problem | `settings.findings` |
| `monitor_work`, list `work` | one task, or one dismissed suggestion | `settings.work` |
| `monitor_work`, list `fixes` | one repair someone wrote down | `settings.fixes` |
| `monitor_work_log` | every version of a row and every removal, with the action, the person, their role and limit then, and whether it was a yes | new; added only |

Nobody reaches a table except through two functions: `monitor_list_work` reads, `monitor_do_work` does. A row has a version (`rev`): a change made from an old copy is refused, and says who
changed it. The app then reads the lists again and tries the same press once more on what stands.

## One function for each action

A press sends what it does, not the new list. All the actions of one press go in or none do. The database works out the new row itself.

| Action | Who may | What the database sets or refuses |
|---|---|---|
| answer: right, partly | anyone but a viewer | who and when |
| answer: not a problem; leave as it is | owner, manager | who and when |
| open a problem again | owner, manager, when it was closed that way | |
| worth, credit, same | anyone but a viewer; not on a closed problem unless they may close | who and when |
| refresh the kept copy | anyone but a viewer | left as it is on a closed problem; an approval in it must be one the database holds |
| add a to-do; dismiss a suggestion | anyone but a viewer | who and when |
| take a repair on yourself | anyone but a viewer | the owner is the person signed in |
| approve a repair for someone else; approve a waiting job | owner; manager within their limit | cost needed when there is a limit; marked as a yes in the log |
| start, tick, finish, check, reopen | anyone but a viewer | who and when; the steps in order |
| change owner, date or details | who may approve; or your own task, one nobody has that you take on, and to-dos | the cost can't be changed after a yes |
| undo a press | the person who made it, while nobody has changed the row since | the version before it comes back |
| take back | who may approve; or your own open task and to-dos | the row goes, its versions stay in the log |
| record a repair | anyone but a viewer | closes the open tasks of that problem in the same step |

A role check reads the member's role at that moment, inside the same step as the change.

## Moving what is there

In one step: each entry is copied as it is, with its own dates and names, marked as moved and with no user. The counts are compared, and the
lists are then taken out of the settings. An entry with no ID, or with one used twice, gets a new one. After that, a settings save that
still holds the lists (a page opened before the move) is refused and asks the person to reload.

## In the app

`keepLists` in `site/app/data.js` is the one place that saves lists. `monitor/acts.mjs` compares the list before and after a press and names the
actions; a change it can't name is an error, never a guess. An entry dropped only to keep the list short is not a removal. The pages do not
change. The demos keep their lists in the browser, as an owner.

## What this does not settle

- The kept copy of the readings, and whether a repair held, are worked out in the browser and sent. A person could send wrong ones by hand. They approve and close nothing: a closed problem keeps the
  copy it was closed on, and an approval in a copy must match a task. Working them out on the server needs the rules of `ledger.mjs` there.
- A task's owner is a name, as it was, so two people whose email starts the same are one person to these rules.

## Order of work

1. `monitor/acts.mjs`: from a change to its actions, with tests over every move in `work.mjs`, `jobs.mjs` and `ledger.mjs`.
2. `supabase/work.sql`: the tables, the actions, the move. Tests: every action by each of the four roles, requests made by hand, two at once, the move.
3. The app reads and saves through them, behind the build switch `HALBERD_TEAM`, off on the live site.
4. `team.sql`: its list comparison goes, the role checks stay, and it runs after `work.sql`.
5. What each role is offered (`site/app/limit.js`), and checks in the browser as an owner, a manager with a limit, a technician and a viewer (`tools/checks/pages/roles.cjs`).

All five are built, on the work branch. Nothing is live.

Undo: until `work.sql` is live, nothing has moved. After it is, the lists can be put back into the settings from the tables.
