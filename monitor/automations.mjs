// Rules: "when this happens, if this holds, then do this". Pure functions, no I/O, so the app, the tests and the
// trial page all work them out the same way. supabase/rules.sql runs the "check" trigger again on each upload, for
// the actions that leave the building (chat, work order, email); it reads the same rule shape saved in the settings.
//
// Rules only ever tell people. None of the actions reaches a robot: Halberd reads robots and never commands them.
//
// A rule: { id, name, on: true, when: { type, ...params }, if: { robots: [serial], from: 22, to: 6 }, then: [{ type, who }] }

export const TRIGGERS = {
  check: { label: 'A check reaches a level', server: true },
  stops: { label: 'A robot stops many times in a day' },
  job: { label: 'A job falls behind' },
  service: { label: 'A service comes due' },
  shift: { label: 'A shift count is off' },
};

// The checks in monitor/rules.mjs, as people pick them. "Joint current" covers each joint's own finding.
export const CHECKS = ['Any check', 'Safety stops', 'Joint current', 'Joint temperature', 'Cycle time', 'Grip time', 'Vacuum at pick', 'Time producing'];
export const LEVELS = { watch: 'Watch or worse', act: 'Act now' };

export const ACTIONS = {
  todo: { label: 'Add a to-do', short: 'add a to-do' },
  note: { label: 'Write it on the timeline', short: 'write it on the timeline' },
  chat: { label: 'Post to team chat', short: 'post to team chat', server: true },
  workorder: { label: 'Open a work order', short: 'open a work order', server: true },
  email: { label: "Email the site's contact", short: "email the site's contact", server: true },
};

export const MAX_RULES = 20;
// Which triggers each condition fits.
export const ROBOT_IF = ['check', 'stops', 'service'], HOUR_IF = ['check', 'stops', 'shift'];
const ID = /^[a-z0-9]{4,16}$/;

// Starting points people can pick from, then change.
export const TEMPLATES = [
  { name: 'Night stops to chat', when: { type: 'check', check: 'Safety stops', level: 'act' }, if: { from: 22, to: 6 }, then: [{ type: 'chat' }, { type: 'todo' }] },
  { name: 'Hot joint opens a work order', when: { type: 'check', check: 'Joint temperature', level: 'act' }, if: {}, then: [{ type: 'workorder' }, { type: 'note' }] },
  { name: 'Many stops in a day', when: { type: 'stops', count: 10 }, if: {}, then: [{ type: 'todo' }] },
  { name: 'Late job', when: { type: 'job' }, if: {}, then: [{ type: 'todo' }, { type: 'note' }] },
  { name: 'Service in the next week', when: { type: 'service', days: 7 }, if: {}, then: [{ type: 'todo' }] },
  { name: 'Shift count off by 5%', when: { type: 'shift', pct: 5 }, if: {}, then: [{ type: 'todo' }, { type: 'note' }] },
];

const int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;

// What is wrong with a rule, in words; an empty list when it can be saved.
export function ruleProblems(r) {
  const out = [];
  if (!r || typeof r !== 'object') return ['Not a rule'];
  if (!ID.test(r.id || '')) out.push('The rule has no id');
  if (typeof r.name !== 'string' || !r.name.trim() || r.name.length > 60) out.push('Give the rule a name of up to 60 characters');
  const w = r.when || {};
  if (!TRIGGERS[w.type]) out.push('Pick what starts the rule');
  if (w.type === 'check' && (!CHECKS.includes(w.check) || !LEVELS[w.level])) out.push('Pick a check and a level');
  if (w.type === 'stops' && !int(w.count, 1, 500)) out.push('Stops in a day must be a whole number from 1 to 500');
  if (w.type === 'service' && !int(w.days, 0, 90)) out.push('Days before the service must be from 0 to 90');
  if (w.type === 'shift' && !(typeof w.pct === 'number' && w.pct > 0 && w.pct <= 100)) out.push('The difference must be above 0% and at most 100%');
  const c = r.if || {};
  if (c.robots != null && !(Array.isArray(c.robots) && c.robots.length <= 50 && c.robots.every(s => typeof s === 'string' && s.length <= 60))) out.push('The robot list is not valid');
  if ((c.from != null) !== (c.to != null)) out.push('Give both ends of the time window');
  if (c.from != null && (!int(c.from, 0, 23) || !int(c.to, 0, 23) || c.from === c.to)) out.push('The time window must be two different hours from 0 to 23');
  if (c.robots?.length && !ROBOT_IF.includes(w.type)) out.push('Only checks, stops and service can be limited to some robots');
  if (c.from != null && !HOUR_IF.includes(w.type)) out.push('Only checks, stops and shifts can be limited to hours of the day');
  const t = Array.isArray(r.then) ? r.then : [];
  if (!t.length) out.push('Pick at least one thing to do');
  if (t.length > 5) out.push('At most five things to do');
  for (const a of t) {
    if (!ACTIONS[a?.type]) { out.push('One of the actions is not known'); continue; }
    if (ACTIONS[a.type].server && w.type !== 'check') out.push(`${ACTIONS[a.type].label} works only when a check reaches a level`);
    if (a.who != null && (typeof a.who !== 'string' || a.who.length > 40)) out.push('The name on the to-do is too long');
  }
  if (new Set(t.map(a => a?.type)).size !== t.length) out.push('Each action once');
  return [...new Set(out)];
}

export function rulesProblems(rules) {
  if (!Array.isArray(rules)) return ['Rules must be a list'];
  if (rules.length > MAX_RULES) return [`At most ${MAX_RULES} rules`];
  const ids = new Set(), out = [];
  for (const r of rules) { for (const p of ruleProblems(r)) out.push(`${r?.name || 'A rule'}: ${p}`); if (ids.has(r?.id)) out.push('Two rules share an id'); ids.add(r?.id); }
  return out;
}

const hh = h => `${String(h).padStart(2, '0')}:00`;
const list = a => a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`;

// The rule as one sentence: "When the Safety stops check reaches Act now, if it is on Cell 2 between 22:00 and 06:00, then post to team chat."
export function describeRule(r, { nameOf = s => s } = {}) {
  const w = r.when || {}, c = r.if || {};
  const when = {
    check: () => `${w.check === 'Any check' ? 'any check' : `the ${w.check} check`} reaches ${w.level === 'act' ? 'Act now' : 'Watch'}`,
    stops: () => `a robot stops ${w.count} times or more in a day`,
    job: () => 'a job falls behind',
    service: () => w.days ? `a robot's service is due within ${w.days} day${w.days === 1 ? '' : 's'}` : "a robot's service is overdue",
    shift: () => `a signed-off shift count is more than ${w.pct}% off Halberd's`,
  }[w.type]?.() || 'something happens';
  const ifs = [];
  if (c.robots?.length) ifs.push(`it is on ${list(c.robots.map(nameOf))}`);
  if (c.from != null) ifs.push(`it is between ${hh(c.from)} and ${hh(c.to)}`);
  const acts = (r.then || []).map(a => a.type === 'todo' && a.who ? `add a to-do for ${a.who}` : ACTIONS[a.type]?.short).filter(Boolean);
  return `When ${when}${ifs.length ? `, if ${ifs.join(' and ')}` : ''}, then ${list(acts) || 'do nothing'}.`;
}

const parts = (t, tz) => Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' })
  .formatToParts(new Date(t * 1000)).map(p => [p.type, p.value]));
export const localDay = (t, tz) => { const p = parts(t, tz); return `${p.year}-${p.month}-${p.day}`; };
const localHour = (t, tz) => +parts(t, tz).hour;
// Whether an hour of the day falls in a window; a window may run past midnight (22 to 6).
export const inWindow = (h, from, to) => from < to ? h >= from && h < to : h >= from || h < to;

const RANK = { ok: 0, watch: 1, act: 2 };
// Whether a finding from monitor/rules.mjs matches a check as people picked it.
export function checkMatches(pick, check) {
  if (pick === 'Any check') return true;
  if (pick === 'Joint current') return / joint current$/.test(check);
  return pick === check;
}

// What each rule would have done between `from` and `now`, newest first. Each firing is once per rule, subject and
// local day, the same as the database does for alerts: { rule, key, at, subject, title, detail, server }.
// ctx: robots [{ serial, name, hours: [{ periodFrom, findings }], stops: [{ at }] }], jobs [{ job, p }],
//      service [{ serial, name, dueAt, overdue }], signoffs [{ key, at, shift, good, scrap, counted }], tz, now, from.
export function fireRules(rules, ctx) {
  const { robots = [], jobs = [], service = [], signoffs = [], tz = 'Europe/Dublin', now, from = now - 7 * 86400 } = ctx;
  const out = [], seen = new Set();
  const push = (r, f) => { const day = localDay(f.at, tz), key = `${r.id}|${f.subjectKey}|${day}`;
    if (seen.has(key)) return; seen.add(key);
    out.push({ rule: r, key, at: f.at, day, subject: f.subject, title: f.title, detail: f.detail, server: (r.then || []).some(a => ACTIONS[a.type]?.server) }); };
  for (const r of rules || []) {
    if (r.on === false || ruleProblems(r).length) continue;
    const w = r.when, c = r.if || {}, okRobot = s => !c.robots?.length || c.robots.includes(s);
    const okHour = t => c.from == null || inWindow(localHour(t, tz), c.from, c.to);
    if (w.type === 'check') for (const rb of robots.filter(x => okRobot(x.serial))) for (const h of rb.hours || []) {
      const at = Date.parse(h.periodFrom) / 1000;
      if (!(at >= from && at <= now) || !okHour(at)) continue;
      const f = (h.findings || []).filter(x => RANK[x.level] >= RANK[w.level] && checkMatches(w.check, x.check));
      if (f.length) push(r, { at, subjectKey: rb.serial, subject: `robot:${rb.serial}`, title: `${rb.name}: ${f[0].check} at ${f[0].level === 'act' ? 'Act now' : 'Watch'}`, detail: f[0].detail || '' });
    }
    if (w.type === 'stops') for (const rb of robots.filter(x => okRobot(x.serial))) {
      const byDay = new Map();
      for (const s of rb.stops || []) { if (!(s.at >= from && s.at <= now) || !okHour(s.at)) continue;
        const d = localDay(s.at, tz), e = byDay.get(d) || { n: 0, last: 0 }; e.n++; e.last = Math.max(e.last, s.at); byDay.set(d, e); }
      for (const [, e] of byDay) if (e.n >= w.count) push(r, { at: e.last, subjectKey: rb.serial, subject: `robot:${rb.serial}`, title: `${rb.name} stopped ${e.n} times in a day`, detail: `The rule is set at ${w.count}` });
    }
    if (w.type === 'job') for (const j of jobs) if (j.p?.status === 'behind')
      push(r, { at: now, subjectKey: j.job.id, subject: `job:${j.job.id}`, title: `${j.job.name} will be late at this pace`, detail: j.p.left != null ? `${Number(j.p.left).toLocaleString('en-IE')} parts to go` : '' });
    if (w.type === 'service') for (const s of service.filter(x => okRobot(x.serial) && x.dueAt))
      if (s.overdue || s.dueAt - now <= w.days * 86400) push(r, { at: now, subjectKey: s.serial, subject: `robot:${s.serial}`, title: s.overdue ? `${s.name}: service overdue` : `${s.name}: service due`, detail: '' });
    if (w.type === 'shift') for (const s of signoffs) {
      const total = (+s.good || 0) + (+s.scrap || 0);
      if (!(s.at >= from && s.at <= now) || !s.counted || !okHour(s.at)) continue;
      const off = Math.abs(total - s.counted) / s.counted * 100;
      if (off > w.pct) push(r, { at: s.at, subjectKey: s.key || `${s.shift}-${s.at}`, subject: 'site', title: `${s.shift ? `${s.shift} shift` : 'Shift'} count ${Math.round(off)}% off Halberd's`, detail: `${total.toLocaleString('en-IE')} signed off, ${Number(s.counted).toLocaleString('en-IE')} counted` });
    }
  }
  return out.sort((a, b) => b.at - a.at);
}

// A fresh id for a new rule.
export const newRuleId = (rand = Math.random) => Array.from({ length: 10 }, () => 'abcdefghijklmnopqrstuvwxyz0123456789'[Math.floor(rand() * 36)]).join('');
