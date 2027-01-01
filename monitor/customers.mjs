// app engine
// Customers: who the factory makes things for. An order and a quote hold the customer's name as it was typed, so a customer keeps every
// spelling that is theirs, and an order is theirs when its name is exactly one of them. Two spellings that look alike are only a question
// for a person: nothing is joined by a guess. supabase/customers.sql keeps the same rules on a real site. Pure functions, no I/O.
//   customer { id, name, names: [every spelling], terms, joined: [ids of records that are the same customer] }
//   contact  { id, customer, name, role, email, phone }
//   sent     { id: the order's, name, customer, qty, due, sentAt, sentBy }: an order that left, kept after the list of orders drops it
const YEAR = 365 * 86400;
export const FEW = 5;   // finished orders before "sent on time" is a share
export const OPEN = ['request', 'review', 'costed', 'awaiting', 'approved', 'sent'];   // a quote still in play
const text = v => String(v ?? '').trim();
// How alike two names have to be for Halberd to ask whether they are one: the same but for capitals, spaces, full stops and commas.
const alike = name => text(name).toLowerCase().replace(/[.,]/g, '').replace(/\s+/g, ' ');

// The customers as people see them: a record joined to another is a part of it. byId has the old addresses too.
export function resolve(records) {
  const all = new Map(records.map(r => [r.id, r])), under = new Set(records.flatMap(r => r.joined || []));
  const gather = (r, seen = new Set()) => seen.has(r.id) ? [] : (seen.add(r.id), [r, ...(r.joined || []).flatMap(id => all.has(id) ? gather(all.get(id), seen) : [])]);
  const list = records.filter(r => !under.has(r.id)).map(r => { const parts = gather(r); return { ...r, parts, ids: parts.map(p => p.id), allNames: [...new Set(parts.flatMap(p => p.names))] }; })
    .sort((a, b) => a.name.localeCompare(b.name, 'en'));
  return { list, byId: new Map(list.flatMap(c => c.ids.map(id => [id, c]))), byName: new Map(list.flatMap(c => c.allNames.map(n => [n, c]))) };
}

// The names on orders and quotes that are no customer's yet, those that look alike together. like: a customer it looks like.
// used: [{ name, from: 'order' | 'quote' }].
export function unlinked(used, records) {
  const { list, byName } = resolve(records), groups = new Map();
  for (const { name: raw, from } of used) {
    const name = text(raw); if (!name || byName.has(name)) continue;
    const key = alike(name), g = groups.get(key) || { names: [], orders: 0, quotes: 0, like: list.find(c => c.allNames.some(n => alike(n) === key))?.id ?? null };
    if (!g.names.includes(name)) g.names.push(name);
    g[from === 'quote' ? 'quotes' : 'orders']++; groups.set(key, g);
  }
  return [...groups.values()];
}

export const sentRecord = j => ({ id: j.id, name: j.name, customer: text(j.customer), qty: j.qty, due: j.due || null, sentAt: j.sent.at, sentBy: j.sent.by || null });
// Every order that was sent: those on the list as it is now, and those it has dropped. One on the list whose "sent" was taken back is not.
export const allSent = (jobs, kept) => [...jobs.filter(j => j.sent).map(sentRecord), ...kept.filter(s => !jobs.some(j => j.id === s.id))];

// Sent on time: of the orders with a date that were sent in the last 12 months, those sent on that day or before, by the factory's clock.
// share is null under five. undated: sent with no date to keep. judged: the orders behind the figure, late ones first.
export function onTime(sent, { now, dayOf }) {
  const year = sent.filter(s => s.sentAt > now - YEAR && s.sentAt <= now + 86400), judged = year.filter(s => s.due).map(s => ({ ...s, day: dayOf(s.sentAt), late: dayOf(s.sentAt) > s.due }));
  judged.sort((a, b) => b.late - a.late || b.sentAt - a.sentAt);
  const good = judged.filter(s => !s.late).length;
  return { judged, good, undated: year.length - judged.length, share: judged.length >= FEW ? good / judged.length : null };
}

// Where one customer stands. rows: the order book's (late is its word, never this file's). quotes: null when they could not be read.
export function standing(c, { rows, quotes, sent, now, dayOf }) {
  const mine = new Set(c.allNames), has = name => mine.has(text(name));
  const orders = rows.filter(x => has(x.job.customer) && !x.job.sent).sort((a, b) => (a.job.due || '9').localeCompare(b.job.due || '9'));
  const all = quotes && quotes.filter(q => has(q.versions[0].body.customer));
  return { orders, late: orders.filter(x => x.p.status === 'behind'), next: orders.find(x => x.job.due)?.job.due ?? null, quotes: all, open: all && all.filter(q => OPEN.includes(q.state)), time: onTime(sent.filter(s => has(s.customer)), { now, dayOf }) };
}

// Why a customer can't be saved (or removed, when body is null), or ''. all: every customer record. contacts: every contact.
export function customerRefusal(all, id, body, contacts = []) {
  const at = all.find(c => (c.joined || []).includes(id)), name = x => all.find(c => c.id === x)?.name;
  if (at) return `${name(id)} is joined to ${at.name}: change it there`;
  if (!body) return all.find(c => c.id === id)?.joined?.length ? 'take apart the customers joined to it first' : contacts.some(x => x.customer === id) ? 'remove its contacts first' : '';
  const good = n => typeof n === 'string' && n === text(n) && n.length >= 1 && n.length <= 60, names = body.names, joined = body.joined || [];
  if (!good(text(body.name)) || !good(body.name)) return 'give the customer a name, in up to 60 characters';
  if (!Array.isArray(names) || names.length > 20 || !names.every(good) || new Set(names).size !== names.length) return 'a customer can have up to 20 names, of up to 60 characters each';
  if (!names.includes(body.name)) return 'a customer\'s own name has to be among its names';
  if (typeof (body.terms ?? '') !== 'string' || (body.terms || '').length > 200) return 'terms can be up to 200 characters';
  for (const n of names) { const other = all.find(c => c.id !== id && c.names.includes(n)); if (other) return `${n} is already a name of ${other.name}`; }
  if (!Array.isArray(joined) || joined.length > 20 || !joined.every(j => typeof j === 'string') || new Set(joined).size !== joined.length) return 'up to 20 customers can be joined to one';
  for (const j of joined) {
    if (j === id) return 'a customer can not be joined to itself';
    if (!name(j)) return 'the customer to join was not found';
    const other = all.find(c => c.id !== id && (c.joined || []).includes(j)); if (other) return `${name(j)} is already joined to ${other.name}`;
  }
  return '';
}
// Only what is needed to reach someone at work.
export function contactRefusal(all, x) {
  if (!all.some(c => c.id === x.customer)) return 'that customer was not found';
  if (!text(x.name) || text(x.name).length > 80) return 'give a name, in up to 80 characters';
  if (text(x.role).length > 60) return 'a role can be up to 60 characters';
  if (text(x.email) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text(x.email)) || text(x.email).length > 120) return 'that is not an email address';
  return text(x.phone).length > 40 ? 'a phone number can be up to 40 characters' : '';
}

// What changed in each version, newest first. names: { id: name } of the customers that were joined.
export function changes(versions, names = {}) {
  const say = (a, b) => {
    if (!b) return 'Removed'; if (!a) return 'Added';
    const plus = (x, y) => (y || []).filter(v => !(x || []).includes(v)), called = id => names[id] || 'another customer', out = [];
    if (a.name !== b.name) out.push(`Renamed from ${a.name} to ${b.name}`);
    for (const n of plus(a.names, b.names)) out.push(`Added the name ${n}`); for (const n of plus(b.names, a.names)) out.push(`Took off the name ${n}`);
    if ((a.terms || '') !== (b.terms || '')) out.push(b.terms ? `Set the terms: ${b.terms}` : 'Took off the terms');
    for (const j of plus(a.joined, b.joined)) out.push(`Joined ${called(j)} to it`); for (const j of plus(b.joined, a.joined)) out.push(`Took ${called(j)} apart from it`);
    return out.join('. ') || 'Saved with no change';
  };
  const v = [...versions].sort((a, b) => a.rev - b.rev);
  return v.map((x, i) => ({ at: x.at, by: x.by, rev: x.rev, what: say(v[i - 1]?.body, x.body) })).reverse();
}

// A demo's customers. Example Motors is on an order and is no customer yet, so bringing a name in can be tried.
export function demoCustomers({ now }) {
  const DAY = 86400, by = 'Halberd', iso = t => new Date(t * 1000).toISOString().slice(0, 10), at = now - 200 * DAY;
  const c = (id, name, names, terms) => ({ id, name, names, terms, joined: [], by, at, rev: 1 });
  // Sent at midday: near midnight, a site's own day is not the day in UTC, and an order sent on its day would look late.
  const noon = t => Math.floor(t / DAY) * DAY + DAY / 2;
  const left = (n, name, customer, qty, ago, late) => ({ id: `past${n}`, name, customer, qty, due: iso(now - (ago + late) * DAY), sentAt: noon(now - ago * DAY), sentBy: by, by, at: noon(now - ago * DAY), rev: 1 });
  return {
    customer: [c('pumps', 'Example Pumps', ['Example Pumps', 'example pumps ltd'], 'Paid 30 days after delivery. They collect.'), c('valves', 'Example Valves', ['Example Valves'], '')],
    contact: [{ id: 'pumps1', customer: 'pumps', name: 'Example buyer', role: 'Purchasing', email: 'buyer@example.com', phone: '', by, at, rev: 1 }],
    sent: [left(1, 'Pump housings', 'Example Pumps', 400, 24, -2), left(2, 'Bearing caps', 'Example Pumps', 250, 52, -1), left(3, 'Pump housings', 'Example Pumps', 400, 81, 3), left(4, 'Impeller plates', 'example pumps ltd', 150, 118, 0),
      left(5, 'Pump housings', 'example pumps ltd', 350, 160, -4), left(6, 'Bearing caps', 'example pumps ltd', 200, 205, -1), left(7, 'Valve bodies', 'Example Valves', 300, 40, -1), left(8, 'Valve bodies', 'Example Valves', 300, 95, 2)],
  };
}
