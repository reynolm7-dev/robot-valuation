import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cycleStarts, partsBetween, partsRead, dayStart, todayOutput, wins, jobProgress, heard, signoffCheck } from './business.mjs';
import { siteSettings } from './shifts.mjs';

// Hours of one robot: a cycle every `every` seconds from `from` to `to`, a stop at each time in `stops`.
function hoursOf(from, to, every = 60, stops = []) {
  const out = [];
  for (let h = from; h < to; h += 3600) {
    const cycles = []; for (let s = h; s < h + 3600 && s < to; s += every) cycles.push([s, every * 0.9, 1, 2, 3, 0, 0, 0]);
    out.push({ periodFrom: new Date(h * 1000).toISOString(), periodTo: new Date((h + 3600) * 1000).toISOString(),
      summary: { cycles, poweredMinutes: 60, stops: stops.filter(x => x >= h && x < h + 3600).map(at => ({ at, kind: 'Protective stop' })) } });
  }
  return out;
}
const D = Date.parse('2026-12-07T00:00:00Z') / 1000;   // a Monday; Dublin is on UTC in December

test('cycles and parts are counted inside the window only', () => {
  const h = hoursOf(D, D + 2 * 3600);
  assert.equal(cycleStarts(h, D + 1800, D + 3600).length, 30);
  assert.equal(partsBetween(h, D, D + 7200, 2), 240);
});

test('the day starts at local midnight', () => {
  assert.equal(dayStart(D + 5 * 3600 + 120, 'Europe/Dublin'), D);
  const summer = Date.parse('2026-07-01T10:30:00Z') / 1000;
  assert.equal(dayStart(summer, 'Europe/Dublin'), Date.parse('2026-06-30T23:00:00Z') / 1000);
});

test('today is set against the same weekday last week, to the same time', () => {
  const now = D + 7 * 86400 + 10 * 3600;
  const h = [...hoursOf(D + 6 * 3600, D + 14 * 3600, 60), ...hoursOf(D + 7 * 86400 + 6 * 3600, now, 120)];
  const o = todayOutput(h, { now, partsPerCycle: 1, eurPerPart: 2 });
  assert.equal(o.parts, 120);              // 4 hours at one a 2 minutes
  assert.equal(o.eur, 240);
  assert.equal(o.last, 240);               // last Monday 06:00 to 10:00 at one a minute
  assert.equal(o.lastDay, 480);
  assert.equal(Math.round(o.change * 100), -50);
  assert.equal(o.byHour[6].parts, 30); assert.equal(o.byHour[6].last, 60); assert.equal(o.byHour[12].parts, null);
});

test('no last week means no comparison', () => {
  const now = D + 10 * 3600, o = todayOutput(hoursOf(D, now), { now, eurPerPart: null });
  assert.equal(o.last, null); assert.equal(o.change, null); assert.equal(o.eur, null);
});

test('wins: output up, best shift and a stop-free streak', () => {
  const cfg = siteSettings({ shifts: [{ name: 'Early', from: '06:00', to: '14:00' }, { name: 'Late', from: '14:00', to: '22:00' }] });
  const now = D + 14 * 86400;
  const out = [...hoursOf(D, D + 7 * 86400, 120, [D + 3600]), ...hoursOf(D + 7 * 86400, now, 60)];
  // One very good Late shift: extra cycles on the second day.
  const extra = hoursOf(D + 8 * 86400 + 15 * 3600, D + 8 * 86400 + 20 * 3600, 30);
  const w = wins({ output: [...out, ...extra], robots: [{ name: 'Cell 1', hours: out }], cfg, now, eurPerPart: 1, reasonsGiven: 9, lostHours: 10 });
  const keys = w.map(x => x.key);
  assert.deepEqual(keys, ['up', 'shift', 'streak', 'reasons']);
  assert.match(w[1].title, /Late on Tuesday/);
  assert.match(w[2].title, /Cell 1: 13 days without a safety stop/);
});

test('wins say nothing they cannot show', () => {
  const now = D + 3 * 86400, h = hoursOf(D, now, 60, [now - 3600]);
  assert.deepEqual(wins({ output: h, robots: [{ name: 'A', hours: h }], cfg: siteSettings({}), now, reasonsGiven: 1, lostHours: 5 }), []);
});

test('a job: on time, behind, done and waiting', () => {
  const now = D + 4 * 86400, h = hoursOf(D, now, 60);   // 1,440 parts a day
  const iso = s => new Date(s * 1000).toISOString();
  const on = jobProgress({ qty: 8000, start: iso(D), due: '2026-12-14' }, h, { now });
  assert.equal(on.made, 5760); assert.equal(Math.round(on.rate), 1440); assert.equal(on.status, 'ontime');
  const late = jobProgress({ qty: 20000, start: iso(D), due: '2026-12-12' }, h, { now });
  assert.equal(late.status, 'behind'); assert.ok(late.need > late.rate);
  const done = jobProgress({ qty: 100, start: iso(D), due: '2026-12-12' }, h, { now });
  assert.equal(done.status, 'done'); assert.equal(done.made, 100); assert.equal(done.eta, D + 99 * 60);
  const wait = jobProgress({ qty: 10, start: iso(now + 86400) }, h, { now }); assert.equal(wait.status, 'waiting'); assert.equal(wait.started, false); assert.equal(on.started, true); assert.equal(done.started, true);
  assert.equal(jobProgress({ qty: 0, start: iso(D) }, h, { now }).status, 'bad');
});

test('a sign-off is checked against the count', () => {
  assert.deepEqual(signoffCheck({ good: 470, scrap: 10 }, 500), { good: 470, scrap: 10, total: 480, counted: 500, gap: -20, yield: 470 / 480 });
});

import { explore, jobsFromCsv, MEASURES } from './business.mjs';
test('explore: parts by day and by shift, time producing, a definition with each', () => {
  const cfg = siteSettings({ shifts: [{ name: 'Early', from: '06:00', to: '14:00' }, { name: 'Late', from: '14:00', to: '22:00' }] });
  const h = hoursOf(D + 6 * 3600, D + 22 * 3600, 60).map(x => ({ ...x, summary: { ...x.summary, productiveShare: 1 } }));
  const day = explore([{ hours: h }], { measure: 'parts', by: 'day', from: D, to: D + 2 * 86400, cfg, eurPerPart: 2 });
  assert.deepEqual(day.rows.map(r => r.value), [960, null]); assert.equal(day.total, 960); assert.equal(day.how, MEASURES.parts.how);
  const sh = explore([{ hours: h }], { measure: 'parts', by: 'shift', from: D, to: D + 86400, cfg });
  assert.deepEqual(sh.rows.map(r => [r.label, r.value]), [['Mon 7 Dec, Early', 480], ['Mon 7 Dec, Late', 480]]);
  const pr = explore([{ hours: h }], { measure: 'producing', by: 'day', from: D, to: D + 86400, cfg });
  assert.equal(Math.round(pr.rows[0].value * 100), 67);   // 16 of 24 hours
  assert.equal(explore([{ hours: h }], { measure: 'value', by: 'week', from: D, to: D + 86400, cfg, eurPerPart: 2 }).rows[0].label, 'Week of 7 Dec');
});
test('jobs from an ERP export: loose headers, two date styles, problems listed', () => {
  const csv = 'Item;Order no;Qty;Due date\r\nValve bodies;1060;"1,200";14/12/2026\nCaps;1061;0;2026-12-20\nFlanges;1062;300;next week\n';
  const { jobs, problems } = jobsFromCsv(csv, { now: D });
  assert.deepEqual(jobs.map(j => [j.name, j.customer, j.qty, j.due, j.start]), [['Valve bodies', '1060', 1200, '2026-12-14', '2026-12-07T06:00'], ['Flanges', '1062', 300, '', '2026-12-07T06:00']]);
  assert.equal(problems.length, 2);
  assert.match(jobsFromCsv('a,b\n1,2').problems[0], /header row needs/);
});

import { trialScore } from './business.mjs';
test('trial scorecard: the findings from the record, stops explained, first week against last', () => {
  const S = Date.parse('2026-11-02T00:00:00Z') / 1000, now = S + 21 * 86400;
  const hour = (at, { cycles = 0, prod = 0.9, finds = [], stops = 0 } = {}) => ({ periodFrom: new Date(at * 1000).toISOString(),
    summary: { poweredMinutes: 60, productiveShare: prod, cycles: Array.from({ length: cycles }, (_, i) => [at + i * 60, 60]), stops: Array.from({ length: stops }, () => ({ at, kind: 'Protective stop' })) },
    findings: finds });
  const hours = [];
  for (let d = 0; d < 21; d++) for (let h = 8; h < 16; h++) {
    const at = S + d * 86400 + h * 3600;
    hours.push(hour(at, { cycles: d < 7 ? 40 : 50, prod: d < 7 ? 0.8 : 0.9, stops: d === 3 && h === 9 ? 1 : 0,
      finds: d === 1 ? [{ check: 'Time producing', level: 'act' }] : d === 2 && h < 10 ? [{ check: 'Grip time', level: h === 9 ? 'act' : 'watch', detail: 'slow' }] : d === 5 && h === 8 ? [{ check: 'Cycle time', level: 'watch' }] : [] }));
  }
  const s = trialScore({ robots: [{ name: 'Cell 3', hours, events: [{ id: 7 }, { id: 8 }] }], output: hours, causes: { 7: { text: 'guard opened' } },
    reasonsGiven: 4, lostHours: 5, now, partsPerCycle: 2, eurPerPart: 1.5, found: [{ id: 'one' }] });
  assert.equal(s.week, 3); assert.equal(s.comparable, true);
  // What counts as a finding is the record's to say (ledger.mjs, trialCount): hours flagged twice are not one.
  assert.deepEqual(s.found, [{ id: 'one' }]);
  assert.deepEqual(s.stops, { safety: 1, recorded: 2, explained: 1 });
  assert.equal(s.parts.first, 7 * 8 * 40 * 2); assert.equal(s.parts.last, 7 * 8 * 50 * 2);
  assert.equal(s.parts.eur, Math.round((s.parts.last - s.parts.first) * 1.5));
  assert.ok(Math.abs(s.producing.first - 0.8) < 1e-9 && Math.abs(s.producing.last - 0.9) < 1e-9);
  const early = trialScore({ robots: [{ name: 'Cell 3', hours: hours.slice(0, 40) }], output: hours, now: S + 5 * 86400 });
  assert.equal(early.found, null); assert.equal(early.comparable, false); assert.equal(early.parts, null); assert.equal(early.week, 1);
  assert.equal(trialScore({ robots: [], now }), null);
});

test('an order is due at the end of that day at the site, in summer time too', () => {
  const now = Date.parse('2026-07-06T09:00:00Z') / 1000, due = tz => jobProgress({ qty: 10, start: '2026-07-10T06:00', due: '2026-07-10' }, [], { now, cfg: tz && { timezone: tz } }).due;
  const day = (t, timeZone) => new Date(t * 1000).toLocaleDateString('en-CA', { timeZone });
  for (const tz of ['Europe/Dublin', 'Europe/Berlin', 'America/New_York', 'Pacific/Auckland']) { assert.equal(day(due(tz), tz), '2026-07-10', tz); assert.equal(day(due(tz) + 1, tz), '2026-07-11', tz); }
  assert.equal(due(null), Date.parse('2026-07-10T23:59:59Z') / 1000);
});

test('explore labels read as dates people use, and keep the full date for a spreadsheet', () => {
  const cfg = siteSettings({ timezone: 'Europe/Dublin', shifts: [{ name: 'Early', from: '06:00', to: '14:00' }] }), from = Date.parse('2026-12-07T06:00:00Z') / 1000;
  const first = by => explore([{ hours: [] }], { measure: 'parts', by, from, to: from + 3600, cfg }).rows[0];
  assert.deepEqual([first('hour').label, first('hour').iso], ['Mon 7 Dec, 06:00', '2026-12-07 06:00']);
  assert.deepEqual([first('day').label, first('day').iso], ['Mon 7 Dec', '2026-12-07']);
  assert.deepEqual([first('shift').label, first('shift').iso], ['Mon 7 Dec, Early', '2026-12-07 Early']);
  assert.deepEqual([first('week').label, first('week').iso], ['Week of 7 Dec', '2026-12-07']);
});

import { onFactoryClock } from './business.mjs';
test("a time typed on the factory's clock is kept as that moment, summer and winter", () => {
  assert.equal(onFactoryClock('2026-07-06T08:00', 'Europe/Dublin'), '2026-07-06T07:00Z');
  assert.equal(onFactoryClock('2026-12-07T08:00', 'Europe/Dublin'), '2026-12-07T08:00Z');
  assert.equal(onFactoryClock('2026-07-06T08:00', 'America/New_York'), '2026-07-06T12:00Z');
  assert.equal(onFactoryClock('2026-07-06T07:00Z', 'Europe/Dublin'), '2026-07-06T07:00Z');
  assert.equal(onFactoryClock('', 'Europe/Dublin'), '');
});

import { trialLines, renderTrial } from '../site/app/trial.js';
test('the trial scorecard says what was found in the record\'s words, and says nothing about it until the record is read', () => {
  const f = { name: 'Cell 1', title: 'The gripper is slow to close', worst: 'act', from: Date.parse('2026-12-07T06:00:00Z') / 1000, evidence: 'Flagged in 102 of 102 running hours', state: 'fixed', open: false, steps: { confirmed: { at: 1 } } };
  const s = { start: Date.parse('2026-11-25T00:00:00Z') / 1000, days: 27, week: 4, stops: { safety: 0, recorded: 0, explained: 0 }, reasons: { given: 0, lost: 0 }, parts: null, producing: null, found: null };
  assert.deepEqual(trialLines(s), []);
  assert.deepEqual(trialLines({ ...s, found: [f] }), ['1 problem found that you can act on, 1 confirmed by your team']);
  assert.deepEqual(trialLines({ ...s, found: [] }), ['No problem found yet that you can act on']);
  const html = renderTrial({ site: 'Trial site', timezone: 'Europe/Dublin', score: { ...s, found: [f] } });
  for (const w of ['The gripper is slow to close', 'Act now', 'Flagged in 102 of 102 running hours', 'Fixed, checked']) assert.ok(html.includes(w), w);
  assert.doesNotMatch(html, /undefined|NaN|null|googleapis/);
  // A change of one is a point, and no change is said in words.
  const t = o => renderTrial({ site: 'Trial site', timezone: 'Europe/Dublin', score: { ...s, found: [], ...o } }), P = (first, last) => ({ first, last, change: last / first - 1 });
  const same = { first: 0.8, last: 0.8 }; assert.match(t({ parts: P(1000, 1200), producing: same }), /\+20%/); assert.doesNotMatch(t({ parts: P(1000, 1001), producing: same }), /[+−]0/);
  assert.match(trialLines({ ...s, found: [], parts: P(1000, 1001) }).at(-1), /in the first \(no change\)$/);
  assert.match(t({ parts: P(1000, 1200), producing: { first: 0.80, last: 0.81 } }), /\+1 point</); assert.match(t({ parts: P(1000, 1200), producing: { first: 0.80, last: 0.77 } }), /−3 points</);
});

test('parts made on earlier cells stay on an order that was moved; one with none reads as before', () => {
  const at = Date.parse('2026-12-07T12:00:00Z') / 1000, hours = hoursOf(at - 6 * 3600, at);   // a part a minute
  const job = { qty: 5000, start: '2026-12-07T10:00', before: [{ robot: 'R', made: 2400, until: at - 7200 }] };
  const p = jobProgress(job, hours, { now: at });
  assert.deepEqual([p.made, p.qty, p.left, p.carried, p.started], [2520, 5000, 2480, 2400, true]);
  const soon = jobProgress({ ...job, start: '2026-12-08T10:00' }, hours, { now: at });
  assert.deepEqual([soon.made, soon.share, soon.started, soon.status], [2400, 0.48, true, 'waiting']);
  assert.equal(jobProgress({ ...job, qty: 2450 }, hours, { now: at }).eta, Date.parse('2026-12-07T10:49:00Z') / 1000, 'done on the 50th part here');
  assert.equal(jobProgress({ ...job, before: [{ made: 9e9 }, { made: -5 }, { made: 'x' }] }, hours, { now: at }).made, 5000, 'never past the order');
  const { before, ...plain } = job;
  assert.deepEqual(Object.keys(jobProgress(plain, hours, { now: at })), ['made', 'qty', 'share', 'rate', 'eta', 'due', 'need', 'left', 'started', 'status', 'note']);
});

test('CDD-4: a day the robot sent nothing is not a day it made nothing', () => {
  const D = Date.UTC(2026, 11, 7) / 1000, cfg = siteSettings({ timezone: 'UTC' }), hour = (d, cycles) => ({ periodFrom: new Date((D + d * 86400) * 1000).toISOString(), summary: { cycles, stops: [], poweredMinutes: 60, productiveShare: 0 } });
  const of = measure => explore([{ hours: [hour(0, [[D + 60, 30], [D + 120, 30]]), hour(2, [])] }], { measure, by: 'day', from: D, to: D + 3 * 86400, cfg });
  assert.deepEqual(of('parts').rows.map(r => r.value), [2, null, 0]); assert.equal(of('parts').mean, 1); assert.equal(of('parts').total, 2); assert.equal(of('parts').gaps, 1);
  for (const m of ['on', 'stops', 'producing']) assert.equal(of(m).rows[1].value, null, m);
  assert.equal(explore([{ hours: [] }], { measure: 'parts', by: 'day', from: D, to: D + 86400, cfg }).total, null, 'nothing read is no total of 0');
});

test('parts in a time no readings came for are not known, and a time with readings and no parts is 0', () => {
  const rd = (t, cycles) => ({ periodFrom: new Date(t * 1000).toISOString(), summary: { poweredMinutes: 60, cycles } }), T = 1766966400;
  const h = [rd(T, [[60, 30], [120, 30]]), rd(T + 3600, [])];
  assert.equal(partsRead(h, T, T + 3600, 2), partsBetween(h, T, T + 3600, 2));
  assert.equal(partsRead(h, T + 3600, T + 7200), 0);
  assert.equal(partsRead(h, T + 7200, T + 10800), null);
  assert.equal(partsRead([], T, T + 3600), null);
});

test('UX-JB-2: a part passing two machines is made once: what people reported counts only where no cell counted it, and a finished order is over', () => {
  const now = Date.parse('2026-12-10T12:00:00Z') / 1000, job = { qty: 40, start: '2026-12-10T08:00', due: '2026-12-20' }, none = jobProgress(job, [], { now });
  assert.equal(heard(job, none, null), none, 'nothing said changes nothing');
  const half = heard(job, none, { good: 20, at: now - 60 }); assert.deepEqual([half.made, half.left, half.share, half.status === 'done', half.started], [20, 20, 0.5, false, true]);
  const all = heard(job, none, { good: 42, at: now - 60 }); assert.deepEqual([all.made, all.status, all.eta, all.note], [40, 'done', now - 60, 'Done']);
  const kept = heard({ ...job, finished: { at: now - 30, by: 'Bo', good: 40 } }, none, null); assert.deepEqual([kept.made, kept.said, kept.status], [40, 'reported', 'done'], 'the count kept when it was marked finished stands once its plan is no longer read');
  const counted = { ...none, made: 7, share: 7 / 40 }; assert.equal(heard(job, counted, { good: 40, at: now }), counted, 'a cell that counts is believed');
  const over = heard({ ...job, finished: { at: now - 30, by: 'Bo' } }, counted, null); assert.deepEqual([over.made, over.status, over.eta], [7, 'done', now - 30], 'a person marked it finished: done, with the count as it was');
  assert.equal(heard({ ...job, due: '2026-12-09', finished: { at: now, by: 'Bo' } }, jobProgress({ ...job, due: '2026-12-09' }, [], { now }), null).note, 'Done, late');
  const moved = { ...none, made: 15, carried: 15 }; assert.equal(heard(job, moved, { good: 25, at: now }).made, 25, 'the last step is reported in full, not on top of what was carried');
  assert.equal(heard({ ...job, sent: { at: now } }, { ...none, status: 'bad' }, null).status, 'bad');
});
