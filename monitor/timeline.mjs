// The event log: one time-ordered list of what happened on a site, built from the records Halberd already keeps, plus
// the comments people leave. Pure functions: the app shows it as a timeline on each robot, each job and the whole site.
//
// An entry: { at (unix seconds), kind, subject, title, detail?, who?, tone, id?, mine? }
//   subject  'robot:<serial>', 'job:<id>' or 'site': whose timeline it belongs on (the site timeline shows them all)
//   kind     stops, cause, alert, service, job-start, job-done, shift, comment, change
//   tone     good (a win), watch, act, note (people's words and changes)
//
// Stops are grouped per robot per day, so a busy week reads as a few lines, not fifty.

const n = v => Number(v).toLocaleString('en-IE');
export const dayKey = (t, tz) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(t * 1000));

// robots:   [{ serial, name, stops: [{ id, at, kind, seconds }] }]
// causes:   { [stop id]: { text, at } }                        (site settings)
// jobs:     [{ job: { id, name, customer, qty, start }, p: jobProgress(...) }]
// signoffs: [{ key, shift, from, at, good, scrap, counted, by, note }]
// repairs:  { [serial]: [{ date: 'YYYY-MM-DD', what, by }] }
// alerts:   [{ subject, sent_at }]                             (emailed Act now alerts)
// activity: [{ id?, at, who, what, kind?, subject?, mine? }]   (the server's log of changes and comments)
export function eventLog({ robots = [], causes = {}, jobs = [], signoffs = [], repairs = {}, alerts = [], activity = [], now = Infinity, tz = 'UTC' } = {}) {
  const out = [];
  const add = e => { if (Number.isFinite(e.at) && e.at <= now) out.push(e); };
  const stopAt = new Map();
  for (const r of robots) {
    const subject = `robot:${r.serial}`, days = new Map();
    for (const s of r.stops || []) {
      if (s.id != null) stopAt.set(String(s.id), { r, s });
      const k = dayKey(s.at, tz);
      if (!days.has(k)) days.set(k, []);
      days.get(k).push(s);
    }
    for (const list of days.values()) {
      list.sort((a, b) => a.at - b.at);
      const kinds = new Map();
      for (const s of list) kinds.set(s.kind || 'Stop', (kinds.get(s.kind || 'Stop') || 0) + 1);
      const slow = list.filter(s => s.seconds == null || s.seconds > 60).length;
      add({ at: list.at(-1).at, kind: 'stops', subject, where: r.name, tone: 'watch',
        title: list.length === 1 ? `Stopped: ${list[0].kind || 'stop'}` : `${list.length} stops`,
        detail: [list.length > 1 ? [...kinds].map(([k, n]) => `${n} ${k.toLowerCase()}`).join(', ') : '',
          list.length === 1 ? (slow ? 'took over a minute to restart' : 'back producing within a minute')
            : slow ? `${slow === list.length ? 'each' : slow} took over a minute to restart` : 'each back producing within a minute']
          .filter(Boolean).join('; ') });
    }
  }
  for (const [id, c] of Object.entries(causes)) {
    const hit = stopAt.get(String(id));
    if (!c?.text || !hit) continue;
    add({ at: c.at ?? hit.s.at, kind: 'cause', subject: `robot:${hit.r.serial}`, where: hit.r.name, tone: 'good',
      title: `Cause found: ${c.text}`, detail: `For the ${(hit.s.kind || 'stop').toLowerCase()} at ${new Date(hit.s.at * 1000).toISOString().slice(0, 16).replace('T', ' ')} UTC` });
  }
  for (const [serial, list] of Object.entries(repairs || {})) {
    const r = robots.find(x => x.serial === serial);
    for (const x of list || []) add({ at: Date.parse(`${x.date}T12:00:00Z`) / 1000, kind: 'service', subject: `robot:${serial}`, where: r?.name || serial, tone: 'good',
      title: x.what, who: x.by || null });
  }
  for (const a of alerts) {
    const r = robots.find(x => x.name && a.subject?.includes(x.name));
    add({ at: Date.parse(a.sent_at) / 1000, kind: 'alert', subject: r ? `robot:${r.serial}` : 'site', where: r?.name, tone: 'act', title: `Alert sent: ${a.subject}` });
  }
  for (const { job, p } of jobs) {
    const subject = `job:${job.id}`, start = Date.parse(/(Z|[+-]\d\d:?\d\d)$/.test(job.start || '') ? job.start : `${job.start}Z`) / 1000;
    add({ at: start, kind: 'job-start', subject, where: job.name, tone: 'note', title: `Job started: ${job.name}`, detail: [`${n(p.qty)} parts`, job.customer].filter(Boolean).join(', ') });
    if (p.status === 'done' && p.eta) add({ at: p.eta, kind: 'job-done', subject, where: job.name, tone: p.note === 'Done, late' ? 'watch' : 'good',
      title: `Job done: ${job.name}`, detail: `${n(p.qty)} parts${p.note === 'Done, late' ? ', after its due date' : p.due ? ', on time' : ''}` });
  }
  for (const x of signoffs) {
    const gap = x.counted == null ? null : (+x.good || 0) + (+x.scrap || 0) - x.counted;
    add({ at: x.at ?? x.to ?? x.from, kind: 'shift', subject: 'site', tone: 'good', who: x.by || null,
      title: `Signed off the ${x.shift ? `${x.shift} shift` : 'shift'}`,
      detail: [`${n(x.good)} good, ${n(x.scrap)} scrap`, gap == null ? '' : gap === 0 ? 'matches Halberd\'s count' : `${n(Math.abs(gap))} ${gap > 0 ? 'more' : 'fewer'} than Halberd counted`, x.note].filter(Boolean).join('; ') });
  }
  const nameOf = sub => sub?.startsWith('robot:') ? robots.find(r => `robot:${r.serial}` === sub)?.name
    : sub?.startsWith('job:') ? jobs.find(j => `job:${j.job.id}` === sub)?.job.name : undefined;
  for (const a of activity) {
    const comment = a.kind === 'comment';
    // A sign-off already has its own entry, with the counts.
    if (!comment && /^Signed off the /.test(a.what)) continue;
    add({ at: a.at, kind: comment ? 'comment' : 'change', subject: a.subject || 'site', where: nameOf(a.subject), tone: 'note', title: a.what, who: a.who, id: a.id ?? null, mine: !!a.mine });
  }
  return out.sort((a, b) => b.at - a.at || (a.kind === 'comment') - (b.kind === 'comment'));
}

// One record's timeline: a robot's or a job's entries; 'site' (or nothing) gives every entry.
export const timelineFor = (log, subject) => !subject || subject === 'site' ? log : log.filter(e => e.subject === subject);

// The kinds a timeline can be filtered by, in the order they're offered.
export const KINDS = [
  ['all', 'Everything', () => true],
  ['comment', 'Comments', e => e.kind === 'comment'],
  ['stops', 'Stops and causes', e => ['stops', 'cause', 'alert'].includes(e.kind)],
  ['jobs', 'Jobs', e => e.kind.startsWith('job-')],
  ['shift', 'Shifts', e => e.kind === 'shift'],
  ['service', 'Service', e => e.kind === 'service'],
  ['change', 'Changes', e => e.kind === 'change'],
];

// Entries grouped by local day, newest day first: [{ day: 'YYYY-MM-DD', entries }].
export function byDay(entries, tz = 'UTC') {
  const out = [];
  for (const e of entries) { const k = dayKey(e.at, tz); if (out.at(-1)?.day !== k) out.push({ day: k, entries: [] }); out.at(-1).entries.push(e); }
  return out;
}
