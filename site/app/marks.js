// The status marks: one set for the whole app. Each state has its own shape as well as its colour, and its word goes with
// it wherever it is shown. A square is OK, a triangle Watch, an octagon Act now, an open ring something due soon, a dashed
// square a robot Halberd is still learning, a diamond information, an open circle no data, and an open square still to do.
// On the floor, and in the lists beside it, the same shapes are larger and have an ink edge, to stand clear of the pictures.
// What a robot is doing isn't its health, so that has a mark of its own: a round dot in the colour the plan gives it.
const f = v => Number(v.toFixed(2));
const SHAPE = {
  ok: [[-0.84, -0.84], [0.84, -0.84], [0.84, 0.84], [-0.84, 0.84]],
  watch: [[0, -1.05], [1.15, 0.9], [-1.15, 0.9]],
  act: [[-0.41, -1], [0.41, -1], [1, -0.41], [1, 0.41], [0.41, 1], [-0.41, 1], [-1, 0.41], [-1, -0.41]],
  info: [[0, -1.1], [1.1, 0], [0, 1.1], [-1.1, 0]],
};
export const shape = (k, x, y, r) => `M${SHAPE[k].map(([a, b]) => `${f(x + a * r)} ${f(y + b * r)}`).join('L')}z`;

// For text: level is ok, watch, act, info, due, learning, todo or none.
export const mark = level => `<svg class="smk ${level}" viewBox="-8 -8 16 16" aria-hidden="true">${SHAPE[level] ? `<path d="${shape(level, 0, level === 'watch' ? 0.5 : 0, level === 'ok' ? 6.6 : 6.9)}"/>`
  : level === 'learning' || level === 'todo' ? '<rect x="-5.5" y="-5.5" width="11" height="11"/>' : '<circle r="5.2"/>'}</svg>`;

// For the floor and its lists, by how much something needs someone: crit, warn or attn. Centred on x, y.
export const MARKS = {
  crit: (x, y, r = 10) => `<path class="fv-mk crit" d="${shape('act', x, y, r)}"/>`,
  warn: (x, y, r = 10) => `<path class="fv-mk warn" d="${shape('watch', x, y, r)}"/>`,
  attn: (x, y, r = 8) => `<circle class="fv-mk attn" cx="${f(x)}" cy="${f(y)}" r="${r}"/>`,
};
export const mkSvg = sev => `<svg class="nymk" viewBox="-13 -13 26 26" width="18" height="18" aria-hidden="true">${MARKS[sev](0, 0)}</svg>`;

// What a robot, a machine or a task is doing, as a dot and its word. A fault is the octagon: it is health as well.
const DOING = { Working: 'work', Running: 'work', 'In progress': 'work', Idle: 'idle', Charging: 'charge', Fault: 'fault', Maintenance: 'maint', 'Planned upkeep': 'maint' };
export const doing = status => `<span class="doing d-${DOING[status] || 'off'}">${String(status).replace(/&/g, '&amp;').replace(/</g, '&lt;')}</span>`;
