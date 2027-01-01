# People and safety records

`#/people` (`site/app/people-page.js`; rules in `monitor/people.mjs` and `monitor/safetylog.mjs`). Tabs: People, Safety records,
Machines' records. `#/people/report/<YYYY-MM>` is the month on one page. A robot's record has the same block under
Tooling and life (`machineBlock`).

Rules it follows:
- A person is a name or a role and what they can do on each machine. No scores, ranking or monitoring, nothing about health.
- Days away are dates only (`away` on a person, three in the form). Never ask for or keep why, and ones that are over are dropped on save.
  `onShift` in `monitor/crew.mjs` says who is trained and here on a day; `runners` leaves out anyone away. The privacy notice names these dates.
- Halberd records assessments and tests. It never says a cell is safe or claims a standard. Say "not a legal accident report" where
  incidents are written.
- A signed acceptance test is never changed (the kind is in `monitor_record_fixed()`); a new test is a new record.
- Maker's limits are what someone typed. Never fill in a real maker's figures.
- The report counts stops from the Safety page's own incidents (`safetyIncidents`), with the same sums (`safetyCounts`).

Traps:
- `records.js` keeps `at`, `by` and `rev` for itself: records here say `date` and `who`.
- Service is one rule, `serviceDue` in `monitor/insights.mjs`: hours, months or cycles, whichever first. A date or cycles result has
  `says` and no hours; anything that prints hours must print `says` instead. With only hours set the result is unchanged.
- A real site holds about 42 days of readings. Months need a last service date and are judged against today; cycles count only
  when that date is inside the readings held; otherwise the result is `unknown`, with no due date. Order rows with `sortServices`.
- No reading is not zero: the report's `counts` is null for a month without readings, and it names the days that have them.
  A limit's figure carries the dates it was read over, and hours held are never "under" the rated life.
