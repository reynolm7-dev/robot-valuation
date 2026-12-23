# The line model: when robots are one line, and what a change adds

`monitor/line.mjs`; tests in `monitor/factory.test.mjs`. The app's Line page, the figure, George and the handover all read
`shellData().line` and `bn`.

- **The count is the level, the simulation only the change.** What a line makes is counted from its last robot. The
  simulation says what a second robot, a faster cell or longer hours would add. It never states the output by itself.
- **Robots are one line only when their counts match** (within 15%, none zero, `oneLine`) or when Settings says so
  (`settings.flow`: `line` or `cells`). Otherwise each is a cell of its own, and a second robot adds only to the job beside it. The page
  says which it is and why.
- In separate cells no robot "sets the pace": the busiest "has the least spare time".
- Until 23 Dec 2026 the page always simulated one line. On the demo shop it said 2,347 parts a week where 6,240 were
  counted, because waiting was read as breakdowns and a robot that makes two parts a cycle was misread.
- Test it on lines whose truth is known (build one, then ask). On a line where one robot takes two parts a cycle, a second
  robot really adds 22%; the old model said 74%, this one 24%.
- A planned robot stops as often as the one it replaces (`tryPlanned`), or it looks better than it is.
- The Plan page (`#/plan`) has been hidden since 11 Dec 2026 at the founder's request: "simulated answers built on guessed numbers". Its
  route goes to `#/line`. Look at a page's route before calling a feature built.
- A script whose name ends in `line.mjs` starts `line.mjs`'s own command-line block when it imports it. Name it otherwise.
