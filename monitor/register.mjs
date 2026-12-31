// app engine
// The register of machines. Each machine has Halberd's own ID, given once and never used again. What a reader calls it (a
// controller's serial number, a gateway's name for it) is linked to that ID for a time, so a new controller or a move keeps
// one history. A name nobody linked is never guessed: its readings wait, and join the machine once a person links it.
// Pure functions, no I/O. supabase/register.sql keeps the same rules on a real site; this file keeps them in the demo.
//
//   machine: { id, name, kind, maker, model, serial, alias, state, replaces, rev, by, at, links, places }
//     alias   what its page address and settings use: the first controller serial it had, so old links still work
//     links   [{ source, name, from, to, wrong, by, at }]   times in seconds; from null: ever; to null: still
//     places  [{ place, from, to, by }]
//   source is 'controller' for a robot's own serial number, else the gateway connector's id: a name is only unique in its source.
export const STATES = ['draft', 'commissioned', 'active', 'retired'];
export const CONTROLLER = 'controller';
const H = 3600, hourStart = t => Math.floor(t / H) * H;
// Readings come in whole hours, so the hour of a change belongs to both sides of it.
const hourEnd = t => hourStart(t) + H;
const sec = v => typeof v === 'number' ? v : Math.floor(Date.parse(v) / 1000);
const no = why => { throw new Error(why); };

const LETTERS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';   // none that can be taken for another
export const newMachineId = () => `HM-${[...crypto.getRandomValues(new Uint8Array(8))].map(n => LETTERS[n % 32]).join('')}`;
export const openLink = (m, source = CONTROLLER) => m.links.find(l => l.source === source && l.to == null && !l.wrong) || null;
export const placeNow = m => m.places.find(p => p.to == null)?.place || '';

// Which machine a reading belongs to: by where it came from, what it was called there, and when it happened. Null: nobody has said.
export function resolve(list, source, name, t) {
  return list.find(m => m.links.some(l => !l.wrong && l.source === source && l.name === name && (l.from == null || t >= l.from) && (l.to == null || t < l.to))) || null;
}

// The readings under the machine they belong to, and those waiting for one. With no register yet, all as they came.
export function placeReadings(list, { hours, events }) {
  if (!list?.length) return { hours, events, aside: [], asideEvents: [] };
  const sort = (rows, time) => { const known = [], wait = [];
    for (const x of rows) { const name = x.robot?.serial || '', m = resolve(list, CONTROLLER, name, time(x));
      if (!m) wait.push(x); else known.push(m.alias === name ? x : { ...x, robot: { ...x.robot, serial: m.alias, sentAs: name } }); }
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

const text = (v, max) => { const s = String(v ?? '').trim(); return s.length > max ? no(`that is too long: ${max} characters at most`) : s; };
const named = v => text(v, 80) || no('give the machine a name');
const when = (at, now) => { const t = at == null ? now : Math.floor(at); if (!Number.isFinite(t)) no('say when'); if (t > now + 60) no('that time is in the future'); return t; };

// One change to the register, checked as the database checks it. Returns the new list; the old one is left as it was.
export function change(list, op, { now, by, newId = newMachineId }) {
  const next = structuredClone(list), get = id => next.find(m => m.id === id) || no('no such machine');
  const touch = m => { m.rev++; m.by = by; m.at = now; };
  const link = (m, l, { instead = false, at } = {}) => {
    const source = text(l.source, 80) || no('say where the name comes from'), name = text(l.name, 120);
    if (m.state === 'retired') no('this machine is retired');
    const holder = next.find(x => x.links.some(y => !y.wrong && y.to == null && y.source === source && y.name === name));
    if (holder) no(`this name is already linked to ${holder.name}`);
    const t = when(at, now), had = openLink(m, source);
    if (had && !instead && source === CONTROLLER) no('this machine already has a controller: say that this one took its place');
    if (had && instead) { if (had.from != null && t < had.from) no('that is before the one it had was put in'); had.to = hourEnd(t); }
    // A name used elsewhere before starts here where that ended. One put in place of another starts at the swap.
    const ended = Math.max(-Infinity, ...next.flatMap(x => x.links).filter(y => !y.wrong && y.source === source && y.name === name).map(y => y.to));
    const from = Math.max(ended, had && instead ? hourStart(t) : -Infinity);
    if (source === CONTROLLER && m.alias === m.id && name && !m.links.some(y => y.source === CONTROLLER && !y.wrong) && !next.some(x => x.alias === name)) m.alias = name;
    m.links.push({ source, name, from: from === -Infinity ? null : from, to: null, wrong: false, by, at: now });
    if (m.state === 'draft') m.state = 'active';
  };
  const retire = (m, at) => { if (m.state === 'retired') no('this machine is already retired'); const t = when(at, now);
    for (const l of m.links) if (l.to == null) { if (l.from != null && t < l.from) no('that is before its link began'); l.to = hourEnd(t); }
    for (const p of m.places) if (p.to == null) p.to = Math.max(t, p.from ?? t);
    m.state = 'retired'; };

  if (op.do === 'add') {
    if (!op.machines?.length) no('say which machines');
    for (const x of op.machines) {
      const id = newId(); if (next.some(m => m.id === id)) no('that ID is already used');
      const m = { id, name: named(x.name), kind: text(x.kind, 40), maker: text(x.maker, 80), model: text(x.model, 80), serial: text(x.serial, 80), alias: id, state: 'draft', replaces: null, rev: 1, by, at: now, links: [], places: [] };
      if (x.replaces) { const old = get(x.replaces); retire(old, x.since); touch(old); m.replaces = old.id; }
      if (text(x.place, 80)) m.places.push({ place: text(x.place, 80), from: now, to: null, by });
      next.push(m); if (x.link) link(m, x.link);
    }
    return next;
  }
  const m = get(op.id); if (m.rev !== op.rev) no(`changed by ${m.by}`);
  if (op.do === 'edit') {
    for (const [k, max] of [['kind', 40], ['maker', 80], ['model', 80], ['serial', 80]]) if (k in op) m[k] = text(op[k], max);
    if ('name' in op) m.name = named(op.name);
    if ('state' in op && op.state !== m.state) { if (!STATES.includes(op.state)) no(`no such state: ${op.state}`); if (op.state === 'retired') no('Retire the machine instead'); m.state = op.state; }
  } else if (op.do === 'link') link(m, op, op);
  else if (op.do === 'unlink') {
    // One that has ended can still be taken back as wrong.
    const l = [...m.links].reverse().find(y => !y.wrong && (y.to == null || op.wrong) && y.source === op.source && y.name === op.name) || no('no such link');
    if (op.wrong) { l.wrong = true; l.to ??= now; if (m.alias === l.name && l.source === CONTROLLER) m.alias = m.id; }
    else { const t = when(op.at, now); if (l.from != null && t < l.from) no('that is before its link began'); l.to = hourEnd(t); }
  } else if (op.do === 'move') {
    const place = text(op.place, 80) || no('say where it went'), t = when(op.at, now), here = m.places.find(p => p.to == null);
    if (m.state === 'retired') no('this machine is retired');
    if (here?.place === place) no('it is already there'); if (here && t < here.from) no('that is before it came to where it is now');
    if (here) here.to = t; m.places.push({ place, from: t, to: null, by });
  } else if (op.do === 'retire') retire(m, op.at);
  else no(`no such change: ${op.do}`);
  touch(m); return next;
}

// For the inbox: names nobody has linked yet.
export function attention(w) {
  if (!w.length) return [];
  const one = w.length === 1, called = x => x.name || 'a reader that gave no serial number';
  return [{ id: 'readers:waiting', source: 'readers', sev: 'warn', name: 'Register', title: 'Readings from an unknown machine',
    fact: one ? `Readings from ${called(w[0])} are kept aside until someone says which machine it is` : `Readings from ${w.length} names are kept aside until someone says which machines they are`,
    next: 'Say which machine it is on the register', href: '#/readers/register' }];
}
