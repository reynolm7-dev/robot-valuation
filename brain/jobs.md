# Jobs

A task on Tasks is a job with a stage. The rules are in `monitor/jobs.mjs` (and, for what other pages also need, in
`monitor/work.mjs`: `approvalOf`, `doneBlock`, `closeTask`).

- **A stage follows from facts on the task**, never a field of its own: waiting for approval, approved, owner, started,
  done, checked. Adding a task or approving a suggestion is the approval; only one added as waiting is New.
- **Done is not checked.** A repair waits for the readings; a task that asked for a check waits for a person.
  Tasks saved before jobs have no such mark and stay Completed.
- **A real site loads only its latest weeks of readings.** A repair from before them is not judged from later hours
  (`verdictOf` with `since`), and `keepVerdicts` writes down a repair that held, for the next save to keep.
- **The list lives in the site settings**, so details are short and the whole list is held under `JOBS_BYTES`.
- **`closeTask` throws** for a job that is not approved, or whose ordered steps are not all ticked. Callers say why.

See [[inbox]], [[next-step]], [[findings-record]].
