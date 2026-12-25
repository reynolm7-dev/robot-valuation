# Jobs

A task on Tasks is a job with a stage. The rules are in `monitor/jobs.mjs` (and, for what other pages also need, in
`monitor/work.mjs`: `closeTask`, `recordRepair`).

- **A stage follows from facts on the task**, never a field of its own: waiting for approval, approved, owner, started,
  done, checked, missed. Adding a task or approving a suggestion is the approval; only one added as waiting is New.
  Start is optional: an approved job can go straight to done, and no start time is made up.
- **Done is not checked.** A repair waits for the readings; a task that asked for a check waits for a person.
  Tasks saved before jobs have no such mark and stay Completed.
- **One rule says whether a repair held: the findings record's**, read through `verdictOf` for the task's own repair. A
  later repair never closes an earlier one as held. Came back or still there: did not hold.
  **What is saved stays**: nothing is saved before the record's whole check, and afterwards only "held" can change, to
  "did not hold", when the problem comes back. Missing readings never undo it. A state it does not know, an
  unsure repair, or no normal days loaded from before the problem: not known.
  One gap is left: stops are loaded for 14 days, so if they come back and nobody saves from Tasks for weeks, a saved
  "held" is never put right.
- **The list lives in the site settings**: the details of all jobs stay under `JOBS_BYTES`, and the oldest finished jobs
  give theirs up before anyone is refused. A full list never drops waiting work silently; the change is refused.
- **`closeTask` throws** for a job that is not approved, or whose ordered steps are not all ticked. Callers say why.

See [[inbox]], [[next-step]], [[findings-record]].
