// Simulated control for the demo factories. Every action here changes only what the demo shows in this browser: no
// command leaves the page and nothing reaches a robot, a machine or a PLC. Real control would go through a separate,
// explicitly authorised and safety-validated control system; that adapter does not exist, and `controlAdapter('live')`
// says so instead of pretending.
//
// The design is a log of actions (what a person did, when) folded into a state, so the same log can be replayed,
// undone and shown as a history. Pure functions, no I/O: the app keeps the log in localStorage per demo factory.

export const SPEEDS = [0.5, 0.75, 1, 1.1, 1.2];
export const ACTIONS = {
  stop: 'Stop',
  start: 'Start',
  unavailable: 'Take out of service',
  available: 'Return to service',
  assign: 'Assign task',
  speed: 'Set speed',
  maintenance: 'Request maintenance',
  closeRequest: 'Close maintenance request',
  prioritise: 'Move order to the front',
};

// action: { type, asset?, job?, task?, speed?, note?, at (seconds), by }
export function simState(actions = []) {
  const assets = {}, requests = [], order = [];
  const A = id => (assets[id] ||= { running: true, available: true, task: null, speed: 1 });
  for (const a of actions) {
    if (a.type === 'stop') A(a.asset).running = false;
    else if (a.type === 'start') { A(a.asset).running = true; A(a.asset).available = true; }
    else if (a.type === 'unavailable') { A(a.asset).available = false; A(a.asset).running = false; }
    else if (a.type === 'available') { A(a.asset).available = true; A(a.asset).running = true; }
    else if (a.type === 'assign') A(a.asset).task = a.task || null;
    else if (a.type === 'speed') A(a.asset).speed = SPEEDS.includes(+a.speed) ? +a.speed : 1;
    else if (a.type === 'maintenance') requests.push({ id: a.id || `mr-${a.at}`, asset: a.asset, note: a.note || '', at: a.at, by: a.by || '', open: true });
    else if (a.type === 'closeRequest') { const r = requests.find(x => x.id === a.id); if (r) r.open = false; }
    else if (a.type === 'prioritise') { const k = order.indexOf(a.job); if (k >= 0) order.splice(k, 1); order.unshift(a.job); }
  }
  return { assets, requests, order, count: actions.length };
}

// The rows every page reads, with the simulated changes laid over them. A stopped or out-of-service asset shows as
// Stopped; a new task replaces the one it was doing; a maintenance request adds a finding so it shows on Maintenance,
// Overview and the map like any other.
export function applySim(rows, S) {
  if (!S || !S.count) return rows;
  return rows.map(r => {
    const a = S.assets[r.id], reqs = S.requests.filter(q => q.open && q.asset === r.id);
    if (!a && !reqs.length) return r;
    const o = { ...r, sim: { ...(a || {}), requests: reqs } };
    if (a && !a.running) { o.status = 'Stopped'; o.task = a.available ? 'Stopped from Halberd (simulated)' : 'Out of service (simulated)'; }
    else if (a?.task) o.task = a.task;
    if (a && a.running && a.speed !== 1 && o.status === 'Working') o.task = `${o.task} at ${Math.round(a.speed * 100)}% speed`;
    if (reqs.length) o.findings = [...(o.findings || []), ...reqs.map(q => ({ check: 'Maintenance requested', level: 'watch', detail: q.note ? `Requested in the demo: ${q.note}` : 'Requested in the demo from Halberd.', simulated: true }))];
    if (reqs.length && o.level === 'ok') o.level = 'watch';
    return o;
  });
}

// How fast the line runs against its normal, for the production plan: a serial line goes at its slowest step, and a
// stopped step stops it. ids: the assets on the line, in any order.
export function rateFactor(ids, S) {
  if (!S || !S.count) return 1;
  let f = 1;
  for (const id of ids) { const a = S.assets[id]; if (!a) continue; f = Math.min(f, a.running ? a.speed : 0); }
  return f;
}

// Orders in the order a person set: those moved to the front first, the rest as they were.
export function orderFirst(orders, S) {
  if (!S || !S.order?.length) return orders;
  const rank = id => { const k = S.order.indexOf(id); return k < 0 ? Infinity : k; };
  return [...orders].sort((a, b) => rank(a.id) - rank(b.id));
}

// One line of the control log, in plain words.
export function describeAction(a, nameOf = id => id) {
  const who = nameOf(a.asset || '');
  switch (a.type) {
    case 'stop': return `Stopped ${who}`;
    case 'start': return `Started ${who}`;
    case 'unavailable': return `Took ${who} out of service`;
    case 'available': return `Returned ${who} to service`;
    case 'assign': return a.task ? `Gave ${who} the task: ${a.task}` : `Put ${who} back on its own task`;
    case 'speed': return `Set ${who} to ${Math.round((+a.speed || 1) * 100)}% speed`;
    case 'maintenance': return `Asked for maintenance on ${who}${a.note ? `: ${a.note}` : ''}`;
    case 'closeRequest': return `Closed the maintenance request on ${who}`;
    case 'prioritise': return `Moved ${a.jobName || 'an order'} to the front of the plan`;
    default: return 'Changed the demo';
  }
}

// Where a control action goes. The demo has one adapter, and it only records. There is no live adapter: Halberd reads
// from robots today and never commands them.
export function controlAdapter(mode) {
  if (mode === 'simulated') return { mode, live: false, send: a => ({ ok: true, simulated: true, action: a }) };
  return { mode, live: false, send: () => ({ ok: false, reason: 'Control of real equipment is not available. Halberd reads from robots and does not command them.' }) };
}
