# The job record

Requirements: UI-03 section 6, UX-JB-1 to 5. Status and tests are in [the ledger](27-implementation-ledger.md).

One job has one page, `#/job/<id>`, with nine tabs under it (`/commercial`, `/costs` and so on). It owns no figures. Each tab reads what another page keeps, and links to it there.

## Decisions

- **The stage is worked out, never typed.** It is the furthest one there is evidence for. Draft: no quantity, date or customer yet. Planned: its part has a route. Scheduled: it has a cell and a finish date. Released: it is in the released plan. In production: a part is counted, or a person reported work. Made: every part is counted, or a person marked it finished. Closed: it is marked sent.
- **On hold** and **Blocked** are said over the stage, and the stage under them stays visible.
- **A date never makes a job Made.**
- **Made is counted at one cell.** Where no cell counts a job, it is what people reported good at its last step. Steps are never added up.
- **No final margin until every large cost has an actual.** Large is a tenth of what was quoted, or a cost nobody quoted. The line names what is missing.
- **Prices and costs** are shown to owners and managers only.
- **A list that can't be read** says so. It is never shown as none.
- On a phone the tabs are a list under the overview.

## Way back

`#/orders/<id>` was a page of its own and now goes to the job. Undoing this slice is reverting its commit: it adds no table and changes no record.
