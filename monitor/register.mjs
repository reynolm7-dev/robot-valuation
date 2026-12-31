// app engine
// The register of machines. Each machine has Halberd's own ID, given once and never used again. What a reader calls it (a
// controller's serial number, a gateway's name for it) is linked to that ID for a time, so a new controller or a move keeps
// one history. A name nobody linked is never guessed: its readings wait, and join the machine once a person links it.
// Pure functions, no I/O. supabase/register.sql keeps the same rules on a real site; register-change.mjs keeps them in the demo.
// This half loads at the start of the app, so what only the register's own page needs is in the other.
//
//   machine: { id, name, kind, maker, model, serial, alias, state, replaces, rev, by, at, links, places }
//     alias   what its page address and settings use: the first controller serial it had, so old links still work
//     links   [{ source, name, from, to, wrong, by, at }]   times in seconds; from null: ever; to null: still
//     places  [{ place, from, to, by }]
//   source is 'controller' for a robot's own serial number, else the gateway connector's id: a name is only unique in its source.
export const CONTROLLER = 'controller';
const H = 3600;
const sec = v => typeof v === 'number' ? v : Math.floor(Date.parse(v) / 1000);

export const openLink = (m, source = CONTROLLER) => m.links.find(l => l.source === source && l.to == null && !l.wrong) || null;
export const placeNow = m => m.places.find(p => p.to == null)?.place || '';

// Which machine a reading belongs to: by where it came from, what it was called there, and when it happened. Null: nobody has said.
export function resolve(list, source, name, t) {
  return list.find(m => m.links.some(l => !l.wrong && l.source === source && l.name === name && (l.from == null || t >= l.from) && (l.to == null || t < l.to))) || null;
}

// The readings under the machine they belong to, and those waiting for one. With no register yet, all as they came. A robot given a name
// of its own on the register carries it as robot.name; sentAs is the serial number it sent, where that is not its first controller's.
export function placeReadings(list, { hours, events }) {
  if (!list?.length) return { hours, events, aside: [], asideEvents: [] };
  const sort = (rows, time) => { const known = [], wait = [];
    for (const x of rows) { const name = x.robot?.serial || '', m = resolve(list, CONTROLLER, name, time(x));
      if (!m) { wait.push(x); continue; }
      const more = { ...(m.alias !== name && { serial: m.alias, sentAs: name }), ...(m.name && m.name !== `${x.robot?.model || ''} ${m.alias}`.trim() && { name: m.name }) };
      known.push(Object.keys(more).length ? { ...x, robot: { ...x.robot, ...more } } : x); }
    return [known, wait]; };
  const [h, aside] = sort(hours, x => sec(x.periodFrom)), [e, asideEvents] = sort(events, x => sec(x.at));
  return { hours: h, events: e, aside, asideEvents };
}

// The names in these readings that no machine has, newest first. files: what gateways sent.
export function waiting(list, { hours, events, files = [] }) {
  const out = new Map(), see = (source, name, t, end, what, more) => {
    if (resolve(list, source, name, t)) return;
    const key = JSON.stringify([source, name]), w = out.get(key) || { source, name, kind: 'arm', model: null, hours: 0, events: 0, readings: 0, first: t, last: end, ...more };
    w[what]++; w.first = Math.min(w.first, t); w.last = Math.max(w.last, end); if (more.model) w.model = more.model; out.set(key, w); };
  for (const h of hours) { const t = sec(h.periodFrom); see(CONTROLLER, h.robot?.serial || '', t, h.periodTo ? sec(h.periodTo) : t + H, 'hours', { model: h.robot?.model || null }); }
  for (const e of events) see(CONTROLLER, e.robot?.serial || '', sec(e.at), sec(e.at), 'events', { model: e.robot?.model || null });
  for (const f of files) for (const r of f.readings || []) see(f.connector?.id || '', r.assetId || '', Math.floor(r.t / 1000), Math.floor(r.t / 1000), 'readings', { kind: f.connector?.kind || '' });
  return [...out.values()].sort((a, b) => b.last - a.last || a.name.localeCompare(b.name));
}

// For the inbox: names nobody has linked yet.
export function attention(w) {
  if (!w.length) return [];
  const one = w.length === 1, called = x => x.name || 'a reader that gave no serial number';
  return [{ id: 'readers:waiting', source: 'readers', sev: 'warn', name: 'Register', title: 'Readings from an unknown machine',
    fact: one ? `Readings from ${called(w[0])} are kept aside until someone says which machine it is` : `Readings from ${w.length} names are kept aside until someone says which machines they are`,
    next: 'Say which machine it is on the register', href: '#/readers/register' }];
}
