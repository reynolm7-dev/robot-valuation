import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cycleStarts, partsBetween, dayStart, todayOutput, wins, jobProgress, signoffCheck } from './business.mjs';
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
  assert.equal(jobProgress({ qty: 10, start: iso(now + 86400) }, h, { now }).status, 'waiting');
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
  assert.deepEqual(day.rows.map(r => r.value), [960, 0]); assert.equal(day.total, 960); assert.equal(day.how, MEASURES.parts.how);
  const sh = explore([{ hours: h }], { measure: 'parts', by: 'shift', from: D, to: D + 86400, cfg });
  assert.deepEqual(sh.rows.map(r => [r.label, r.value]), [['2026-12-07 Early', 480], ['2026-12-07 Late', 480]]);
  const pr = explore([{ hours: h }], { measure: 'producing', by: 'day', from: D, to: D + 86400, cfg });
  assert.equal(Math.round(pr.rows[0].value * 100), 67);   // 16 of 24 hours
  assert.equal(explore([{ hours: h }], { measure: 'value', by: 'week', from: D, to: D + 86400, cfg, eurPerPart: 2 }).rows[0].label, 'Week of 2026-12-07');
});
test('jobs from an ERP export: loose headers, two date styles, problems listed', () => {
  const csv = 'Item;Order no;Qty;Due date\r\nValve bodies;1060;"1,200";14/12/2026\nCaps;1061;0;2026-12-20\nFlanges;1062;300;next week\n';
  const { jobs, problems } = jobsFromCsv(csv, { now: D });
  assert.deepEqual(jobs.map(j => [j.name, j.customer, j.qty, j.due, j.start]), [['Valve bodies', '1060', 1200, '2026-12-14', '2026-12-07T06:00'], ['Flanges', '1062', 300, '', '2026-12-07T06:00']]);
  assert.equal(problems.length, 2);
  assert.match(jobsFromCsv('a,b\n1,2').problems[0], /header row needs/);
});

import { trialScore } from './business.mjs';
test('trial scorecard: findings that lasted, stops explained, first week against last', () => {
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
    reasonsGiven: 4, lostHours: 5, now, partsPerCycle: 2, eurPerPart: 1.5 });
  assert.equal(s.week, 3); assert.equal(s.comparable, true);
  assert.deepEqual(s.found.map(f => [f.check, f.level, f.hours]), [['Grip time', 'act', 2]]);   // the one-hour Cycle time blip is left out
  assert.deepEqual(s.stops, { safety: 1, recorded: 2, explained: 1 });
  assert.equal(s.parts.first, 7 * 8 * 40 * 2); assert.equal(s.parts.last, 7 * 8 * 50 * 2);
  assert.equal(s.parts.eur, Math.round((s.parts.last - s.parts.first) * 1.5));
  assert.ok(Math.abs(s.producing.first - 0.8) < 1e-9 && Math.abs(s.producing.last - 0.9) < 1e-9);
  const early = trialScore({ robots: [{ name: 'Cell 3', hours: hours.slice(0, 40) }], output: hours, now: S + 5 * 86400 });
  assert.equal(early.comparable, false); assert.equal(early.parts, null); assert.equal(early.week, 1);
  assert.equal(trialScore({ robots: [], now }), null);
});
