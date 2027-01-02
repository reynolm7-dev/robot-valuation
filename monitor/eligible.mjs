// app engine
// Who can do what: what a machine asks for, the proof and the permission people have, and one answer to "can they do it?". The rules of supabase/people.sql,
// for demos and for what a page shows. Both must give the same answers in the same words (supabase/tests/people-same.mjs). Pure functions, no I/O.
//   need    { id, station, work ('run', 'set up', 'repair'), proof, permit, certs: [name] }, one for a machine and a kind of work. None: nothing is asked there, and nobody is checked.
//   proof   { person, what (a kind of work, or 'certificate'), station, cert, ref (where it is kept), from, until, state ('waiting', 'confirmed', 'withdrawn'), why, … }
//   permit  { person, work, station, from, until, other (only with someone who is allowed alone), state ('given', 'taken'), why, … }
//   turn    { id, job, step, station, person, on, shift, beside, … }, who a step of the released plan is given to
//   person  people.mjs, and here: { type, company, last (their last day), shifts: [name], account }
// Having a skill never gives the permission. What is not known is said to be that, and never counts as a yes. Nothing here scores or compares anyone, and
// nothing judges whether a person is competent or a machine is safe: it says what people wrote down and confirmed.
import { addDays, longDate } from './safetylog.mjs';

export const WORK = ['run', 'set up', 'repair'];
export const DOING = { run: 'run it', 'set up': 'set it up', repair: 'repair it' };
const SOON = 30, text = v => typeof v === 'string' ? v.trim() : '', said = (v, most) => text(v).length >= 1 && text(v).length <= most, blank = v => v == null || v === '', same = (a, b) => text(a).toLowerCase() === text(b).toLowerCase();
export const isDay = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T12:00:00Z`)) && addDays(v, 0) === v;
const or = (v, f) => blank(v) ? null : f ? f(v) : v, flat = (o, keys) => JSON.stringify(keys.map(k => o[k] ?? null));
export const bare = id => String(id ?? '').replace(/^m:/, '');   // People keeps a machine as m:<id>, a part's steps without
export const needId = (station, work) => `${work === 'set up' ? 'set-up' : work}.${station}`;
export const needAt = (needs, station, work) => (needs || []).find(n => n.station === station && n.work === work) || null;

// ---- Saving each record: why it is refused, or '', and how it is kept -----------------------------------------------------------
// was: the record as kept, null when new. now: as sent, null to remove it. ctx: the lists kept, and today. Who may do it is the database's to say.
const known = (ctx, id) => (ctx.people || []).find(p => p.id === id);
const period = x => !isDay(x.from) ? 'give the first day as a date' : !blank(x.until) && (!isDay(x.until) || x.until < x.from) ? 'the last day is a date on or after the first' : '';
const RULES = {
  person(was, now, ctx) {
    if (!now) return ['proofs', 'permits', 'turns', 'times'].some(k => (ctx[k] || []).some(x => x.person === was?.id || x.beside === was?.id)) || (ctx.work || []).some(w => [w.person, w.setter, w.beside].includes(was?.id)) ? 'there are records about them: give their last day instead' : '';
    if (!said(now.name, 60)) return 'give a name or a role, in up to 60 characters';
    const others = (ctx.people || []).filter(p => p.id !== now.id);
    if (others.some(p => same(p.name, now.name) && (blank(p.last) || p.last >= ctx.today))) return 'someone of that name is already on the list';
    if (!blank(now.type) && !['employee', 'contractor'].includes(now.type)) return 'say whether they are an employee or a contractor';
    if (text(now.company).length > 80) return 'give the company in up to 80 characters';
    if (!blank(now.last) && !isDay(now.last)) return 'give their last day as a date';
    const shifts = now.shifts ?? []; if (!Array.isArray(shifts) || shifts.length > 10 || shifts.some(s => !said(s, 40)) || new Set(shifts.map(s => text(s).toLowerCase())).size < shifts.length) return 'name each shift once, in up to 40 characters';
    const away = now.away ?? []; if (!Array.isArray(away) || away.some(a => !isDay(a?.from) || !isDay(a.to) || a.to < a.from)) return 'give the first and the last day away, in that order';
    if (!blank(now.account)) {
      if (now.account !== was?.account && ctx.members && !ctx.members.includes(now.account)) return 'that account is not on this site';
      if (others.some(p => p.account === now.account)) return 'that account is already linked to someone else';
    }
    return '';
  },
  need(was, now) {
    if (!now) return '';
    if (!said(now.station, 70)) return 'choose the machine';
    if (!WORK.includes(now.work)) return 'choose the kind of work';
    if (now.id !== needId(now.station, now.work)) return 'this id does not belong to that machine';
    const certs = now.certs ?? []; if (!Array.isArray(certs) || certs.length > 10 || certs.some(c => !said(c, 60)) || new Set(certs.map(c => text(c).toLowerCase())).size < certs.length) return 'name each certificate once, in up to 60 characters';
    return now.proof === true || now.permit === true || certs.length ? '' : 'choose at least one thing to ask for, or remove it';
  },
  proof(was, now, ctx) {
    if (!now) return !was || was.state === 'waiting' ? '' : 'a proof that was confirmed or withdrawn stays on record';
    if (was && was.person !== now.person) return 'a proof stays with its person';
    const is = flat(keptProof(now), PROOF), kept = was && flat(was, PROOF) === is;
    if (!was || was.state === 'waiting') {
      const no = !known(ctx, now.person) ? 'that person is not on the list' : ![...WORK, 'certificate'].includes(now.what) ? 'say what it shows' : now.what === 'certificate' ? said(now.cert, 60) ? '' : 'name the certificate, in up to 60 characters' : said(now.station, 70) ? '' : 'choose the machine';
      if (no) return no;
      if (!said(now.ref, 160)) return 'say where it is kept, in up to 160 characters';
      if (period(now)) return period(now);
      if (now.from > ctx.today) return 'the day it was given is today or earlier';
      if (now.state === 'waiting') return '';
      if (!was) return 'it waits until someone confirms it';
      if (!kept) return 'save it first, then confirm it';
      return now.state === 'confirmed' ? '' : now.state !== 'withdrawn' ? 'confirm it or withdraw it' : said(now.why, 200) ? '' : 'say why, in up to 200 characters';
    }
    if (was.state === 'withdrawn') return 'it was withdrawn: add another';
    if (!kept || now.state !== 'withdrawn') return 'a confirmed proof does not change: withdraw it or add another';
    return said(now.why, 200) ? '' : 'say why, in up to 200 characters';
  },
  permit(was, now, ctx) {
    if (!now) return 'a permission stays on record: take it back instead';
    if (!was) {
      if (!known(ctx, now.person)) return 'that person is not on the list';
      if (!WORK.includes(now.work)) return 'choose the kind of work';
      if (!said(now.station, 70)) return 'choose the machine';
      return period(now) || (now.state === 'given' ? '' : 'a new permission is given first');
    }
    if (was.state === 'taken') return 'it was taken back: give another';
    if (flat(was, PERMIT) !== flat(keptPermit(now), PERMIT) || now.state !== 'taken') return 'a permission does not change: take it back or give another';
    return said(now.why, 200) ? '' : 'say why, in up to 200 characters';
  },
  turn(was, now, ctx) {
    if (!now) return '';
    if (typeof now.job !== 'string' || !Number.isInteger(now.step) || now.id !== `${now.job}.${now.step}`) return 'this id does not belong to that step';
    const at = stepIn(ctx, now.job, now.step); if (!at) return 'that step is not in the plan';
    if (at.done) return 'this step is finished';
    if (!known(ctx, now.person)) return 'that person is not on the list';
    if (!isDay(now.on) || now.on < ctx.today) return 'give today or a later day';
    if (!blank(now.shift) && !said(now.shift, 40)) return 'give the shift in up to 40 characters';
    return mayNot(ctx, { person: now.person, beside: or(now.beside), station: at.station, work: 'run', on: now.on, shift: or(now.shift, text) });
  },
};
const PROOF = ['person', 'what', 'station', 'cert', 'ref', 'from', 'until'], PERMIT = ['person', 'work', 'station', 'from', 'until', 'other'];
const keptProof = x => ({ person: x.person, what: x.what, station: x.what === 'certificate' ? null : or(x.station, text), cert: x.what === 'certificate' ? or(x.cert, text) : null, ref: or(x.ref, text), from: or(x.from), until: or(x.until) });
const keptPermit = x => ({ person: x.person, work: x.work, station: or(x.station, text), from: or(x.from), until: or(x.until), other: x.other === true });
export const crewRefusal = (kind, was, now, ctx) => RULES[kind](was, now, ctx);
// As it is kept: who did what, and when, is never taken from what was sent.
export function keepCrew(kind, was, { id, ...now }, { by, at }, ctx = {}) {
  const ended = now.state !== was?.state;
  if (kind === 'person') return { ...now, name: text(now.name), type: or(now.type) ?? 'employee', company: or(now.company, text), last: or(now.last), shifts: (now.shifts ?? []).map(text), away: (now.away ?? []).map(a => ({ from: a.from, to: a.to })), account: or(now.account) };
  if (kind === 'need') return { station: now.station, work: now.work, proof: now.proof === true, permit: now.permit === true, certs: (now.certs ?? []).map(text) };
  if (kind === 'proof') { const wait = now.state === 'waiting', yes = now.state === 'confirmed';
    return { ...keptProof(now), state: now.state, why: now.state === 'withdrawn' ? text(now.why) : null, addedBy: wait ? by : was.addedBy, addedAt: wait ? at : was.addedAt, confirmedBy: yes ? by : was?.confirmedBy ?? null, confirmedAt: yes ? at : was?.confirmedAt ?? null, endedBy: wait || yes ? null : by, endedAt: wait || yes ? null : at }; }
  if (kind === 'permit') return { ...keptPermit(now), state: now.state, why: now.state === 'taken' ? text(now.why) : null, givenBy: ended && was ? was.givenBy : by, givenAt: ended && was ? was.givenAt : at, takenBy: now.state === 'taken' ? by : null, takenAt: now.state === 'taken' ? at : null };
  return { job: now.job, step: now.step, station: stepIn(ctx, now.job, now.step)?.station ?? null, person: now.person, on: now.on, shift: or(now.shift, text), beside: or(now.beside), givenBy: by, givenAt: at };
}
// A step of the newest plan, of an order that is still open: { station, done }, or null.
function stepIn(ctx, job, step) {
  const plan = (ctx.plans || []).reduce((a, p) => !a || p.version > a.version ? p : a, null), x = plan?.orders.find(o => o.job === job)?.steps?.[step - 1];
  if (!x || !(ctx.jobs || []).some(j => j.id === job && !j.finished && !j.sent)) return null;
  return { station: x.station, done: (ctx.work || []).reduce((a, w) => w.job === job && w.step === step && (!a || w.n > a.n) ? w : a, null)?.state === 'done' };
}

// ---- Can they do it? -----------------------------------------------------------------------------------------------------------------
// { can: 'yes', 'no', 'with' (only with someone who is allowed alone) or 'unknown', why: [words], here: false when they are gone, away or on another shift,
//   asked: whether anything is asked for this work there, fit: the same answer, left aside whether they are here }. on: a day. shift: a name, or null to leave it out.
export function answer(ctx, { person, station, work, on, shift = null }) {
  const p = known(ctx, person), need = needAt(ctx.needs, station, work); if (!p) return { can: 'no', why: ['they are not on the list'], here: false, asked: !!need, fit: 'no' };
  const gone = [], bad = [], open = [], away = (p.away || []).some(a => a.from <= on && on <= a.to), shifts = p.shifts || [], doing = DOING[work]; let other = false;
  if (!blank(p.last) && p.last < on) gone.push(`their last day was ${longDate(p.last)}`);
  if (away) gone.push(`they are away on ${longDate(on)}`);
  if (shift && shifts.length && !shifts.some(s => same(s, shift))) gone.push(`they do not work the ${shift} shift`);
  if (need) {
    if (shift && !shifts.length) open.push('which shifts they work is not written down');
    if (need.proof) { const [no, not] = proofOf(ctx, p.id, x => x.what === work && x.station === station, `proof that they can ${doing}`, on); if (no) bad.push(no); if (not) open.push(not); }
    for (const c of need.certs || []) { const [no, not] = proofOf(ctx, p.id, x => x.what === 'certificate' && same(x.cert, c), `proof of “${c}”`, on); if (no) bad.push(no); if (not) open.push(not); }
    if (need.permit) {
      const mine = (ctx.permits || []).filter(x => x.person === p.id && x.work === work && x.station === station), given = mine.filter(x => x.state === 'given'), now = given.filter(x => x.from <= on && (blank(x.until) || x.until >= on));
      const ended = given.filter(x => !blank(x.until) && x.until < on).map(x => x.until).sort().at(-1), next = given.filter(x => x.from > on).map(x => x.from).sort()[0];
      if (now.length) other = now.every(x => x.other);
      else bad.push(next ? `their permission to ${doing} starts on ${longDate(next)}` : ended ? `their permission to ${doing} ended on ${longDate(ended)}` : mine.length ? `their permission to ${doing} was taken back` : `they have no permission to ${doing}`);
    }
  }
  const fit = bad.length ? 'no' : open.length ? 'unknown' : other ? 'with' : 'yes';
  return { can: gone.length ? 'no' : fit, why: [...gone, ...bad, ...open, ...(!gone.length && fit === 'with' ? ['they may only do it with someone who is allowed alone'] : [])], here: !gone.length, asked: !!need, fit };
}
// [why not, what is not known]: one of them, or neither when a confirmed proof covers the day.
function proofOf(ctx, person, is, what, on) {
  const mine = (ctx.proofs || []).filter(x => x.person === person && is(x)), yes = mine.filter(x => x.state === 'confirmed');
  if (yes.some(x => x.from <= on && (blank(x.until) || x.until >= on))) return ['', ''];
  if (mine.some(x => x.state === 'waiting')) return ['', `the ${what} waits to be confirmed`];
  const ended = yes.filter(x => !blank(x.until) && x.until < on).map(x => x.until).sort().at(-1);
  return ended ? [`the ${what} ended on ${longDate(ended)}`, ''] : mine.some(x => x.state === 'withdrawn') ? [`the ${what} was withdrawn`, ''] : ['', `no ${what} is kept`];
}
const nameOf = (ctx, id) => known(ctx, id)?.name || 'This person';
// Why someone may not do it, in words, or ''. beside: who is there with them, for those who may only do it with someone.
// ctx.sees(id): whether whoever asks may see the reasons about that person; left out, they may.
export function mayNot(ctx, ask) {
  const a = answer(ctx, ask), who = nameOf(ctx, ask.person), why = !ctx.sees || ctx.sees(ask.person) ? `: ${a.why.join(', and ')}` : '. An owner or a manager can see why';
  if (a.can === 'no') return `${who} can not do this${why}`;
  if (a.can === 'unknown') return `it is not known whether ${who} can do this${why}`;
  if (a.can === 'yes') return '';
  if (!ask.beside || ask.beside === ask.person) return `${who} may only do this with someone who is allowed alone: say who`;
  return answer(ctx, { ...ask, person: ask.beside }).can === 'yes' ? '' : `${nameOf(ctx, ask.beside)} is not allowed to do this alone, so can not be there for ${who}`;
}
// Why a step can not begin, or go on, with these people, or ''. setup: the step has some. Where nothing is asked nobody is checked, and nobody need be named.
export function startNo(ctx, { person, setter, beside, station, setup, on }) {
  for (const id of [person, setter, beside]) if (!blank(id) && !known(ctx, id)) return 'that person is not on the list';
  const run = needAt(ctx.needs, station, 'run'), set = setup && needAt(ctx.needs, station, 'set up');
  if ((run || set) && blank(person)) return 'say who is doing this step';
  return (run ? mayNot(ctx, { person, beside, station, work: 'run', on }) : '') || (set ? mayNot(ctx, { person: blank(setter) ? person : setter, beside, station, work: 'set up', on }) : '');
}

// ---- Enough people? ------------------------------------------------------------------------------------------------------------------
// Who can do a kind of work at a station on a day, and on a shift when one is named: { who, other (only with someone), away, unknown: people, asked, listed }.
// Where nothing is asked it goes by the training written down, as People does. A person who has nothing to do with the station is left out.
export function able(ctx, { station, work = 'run', on, shift = null }) {
  const out = { who: [], other: [], away: [], unknown: [], out: [], asked: !!needAt(ctx.needs, station, work), listed: false };
  for (const p of ctx.people || []) {
    const mine = (p.skills || []).filter(s => bare(s.asset) === station), a = answer(ctx, { person: p.id, station, work, on, shift });
    const held = [...(ctx.proofs || []), ...(ctx.permits || [])].some(x => x.person === p.id && x.station === station); if (!mine.length && !held) continue;
    if (!blank(p.last) && p.last < on) continue;
    out.listed = true;
    if (!out.asked) { const can = mine.filter(s => s.can.includes(work)); if (!can.length) continue; if (!can.some(s => !s.until || s.until >= on)) { out.out.push(p); continue; } }
    if (a.fit === 'unknown') out.unknown.push(p); else if (a.fit === 'no') out.out.push(p); else if (!a.here) { if ((p.away || []).some(x => x.from <= on && on <= x.to)) out.away.push(p); } else out[a.can === 'with' ? 'other' : 'who'].push(p);
  }
  return out;
}

// ---- What needs someone ----------------------------------------------------------------------------------------------------------------
// For the inbox, as monitor/inbox.mjs takes them. placeOf: a station's ID to its name. Only what something asks for is followed.
export function attention(ctx, placeOf = id => id) {
  const { today } = ctx, out = [], put = (id, name, title, fact, next, href = '#/people/proof') => out.push({ id: `people:${id}`, source: 'people', sev: 'warn', name, title, fact, next, href });
  const needs = ctx.needs || [], here = id => { const p = known(ctx, id); return p && (blank(p.last) || p.last >= today); };
  for (const x of ctx.proofs || []) if (x.state === 'waiting' && here(x.person)) put(`proof:${x.id}`, nameOf(ctx, x.person), 'Proof waits to be confirmed', `${showsText(x, placeOf)}. Kept at: ${x.ref}.`, 'Look at it, then confirm it or withdraw it');
  const groups = new Map(), add = (k, x) => (groups.get(k) || groups.set(k, []).get(k)).push(x);
  for (const x of ctx.proofs || []) if (x.state === 'confirmed' && here(x.person) && needs.some(n => x.what === 'certificate' ? n.certs?.some(c => same(c, x.cert)) : n.proof && n.station === x.station && n.work === x.what)) add(`proof|${x.person}|${x.what}|${x.station ?? text(x.cert).toLowerCase()}`, x);
  for (const x of ctx.permits || []) if (x.state === 'given' && here(x.person) && needs.some(n => n.permit && n.station === x.station && n.work === x.work)) add(`permit|${x.person}|${x.work}|${x.station}`, x);
  for (const [k, list] of groups) {
    if (list.some(x => blank(x.until))) continue;
    const last = list.reduce((a, x) => x.until > a.until ? x : a), permit = k.startsWith('permit'); if (last.until > addDays(today, SOON)) continue;
    put(`ends:${last.id}`, nameOf(ctx, last.person), `${permit ? 'Permission' : 'Proof'} ${last.until < today ? 'has run out' : 'runs out soon'}`, `${permit ? `${cap(last.work)} ${placeOf(last.station)}` : showsText(last, placeOf)}, until ${longDate(last.until)}.`, permit ? 'Give it again, if it still holds' : 'Add the new proof');
  }
  for (const t of ctx.turns || []) {
    const at = stepIn(ctx, t.job, t.step), now = (ctx.work || []).reduce((a, w) => w.job === t.job && w.step === t.step && (!a || w.n > a.n) ? w : a, null); if (!at || at.done || now?.began != null) continue;
    const no = mayNot(ctx, { ...t, station: at.station, work: 'run', on: t.on < today ? today : t.on, shift: t.shift }); if (!no) continue;
    put(`turn:${t.id ?? `${t.job}.${t.step}`}`, (ctx.jobs || []).find(j => j.id === t.job)?.name || t.job, 'A step needs someone else', `Step ${t.step}, at ${placeOf(at.station)}, on ${longDate(t.on)}: ${no}.`, 'Give it to someone who can', `#/orders/work/${encodeURIComponent(at.station)}`);
  }
  const newest = new Map(); for (const w of ctx.work || []) { const k = `${w.job}.${w.step}`; if (!(newest.get(k)?.n > w.n)) newest.set(k, w); }
  for (const w of newest.values()) {
    const at = w.state === 'going' && w.person && stepIn(ctx, w.job, w.step); if (!at) continue;
    const no = mayNot(ctx, { person: w.person, beside: w.beside, station: at.station, work: 'run', on: today }); if (!no) continue;
    put(`turn:${w.job}.${w.step}`, (ctx.jobs || []).find(j => j.id === w.job)?.name || w.job, 'A step needs someone else', `Step ${w.step}, at ${placeOf(at.station)}, is in progress: ${no}.`, 'Say who takes it over', `#/orders/work/${encodeURIComponent(at.station)}`);
  }
  return out;
}
const cap = w => w[0].toUpperCase() + w.slice(1);
export const showsText = (x, placeOf = id => id) => x.what === 'certificate' ? `Certificate: ${x.cert}` : `${cap(x.what)} ${placeOf(x.station)}`;
