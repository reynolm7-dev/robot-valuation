import test from 'node:test';
import assert from 'node:assert/strict';
import { traceChart } from './tracechart.mjs';

const H = 3600, D = 86400, T0 = Date.UTC(2026, 11, 1) / 1000;   // a Tuesday, midnight in Dublin too
const hours = (from, n, v) => Array.from({ length: n }, (_, k) => ({ at: from + k * H, v: typeof v === 'function' ? v(k) : v }));
const line = (points, o = {}) => ({ form: 'line', step: 'hour', what: 'Time for the gripper to close', each: 'the middle of that hour\'s grips', unit: 'ms', digits: 0, normal: 210, watch: 242, act: 273, worse: 'high', points, from: T0, to: T0 + 4 * D, repairs: [], ...o });
const f = { from: T0 + 2 * D, last: T0 + 4 * D, open: true, level: 'watch', worst: 'watch' };
const draw = (t, o = {}) => traceChart(t, { ...f, ...o.f }, { width: o.width ?? 640, timezone: o.timezone ?? 'Europe/Dublin' });
const path = c => c.svg.match(/class="lline c-a" d="([^"]*)"/)[1], tags = (s, re) => [...s.matchAll(re)];
const sound = c => assert.doesNotMatch(`${c.svg}${c.table}${c.legend}`, /NaN|undefined|Infinity|null/);

test('a line breaks where the robot was off, so it never shows hours nobody read', () => {
  const two = draw(line([...hours(T0 + 8 * H, 8, 210), ...hours(T0 + D + 8 * H, 8, 212)])); sound(two);
  assert.equal(tags(path(two), /M/g).length, 2);
  // An hour or two without a reading is still one line; an hour on its own is a dot.
  assert.equal(tags(path(draw(line([...hours(T0 + 8 * H, 3, 210), ...hours(T0 + 13 * H, 3, 210)]))), /M/g).length, 1);
  assert.equal(tags(draw(line([...hours(T0 + 8 * H, 3, 210), { at: T0 + D, v: 220 }])).svg, /class="tdot1"/g).length, 1);
});

test('the normal and the limits are named with their values, and never on top of each other', () => {
  const c = draw(line(hours(T0 + 8 * H, 60, k => 205 + k)));
  const ys = tags(c.svg, /class="tlimt" x="0" y="([\d.]+)"/g).map(m => +m[1]).sort((a, b) => a - b);
  assert.equal(ys.length, 3); ys.slice(1).forEach((y, i) => assert.ok(y - ys[i] >= 14.9, `${ys}`));
  for (const words of ['Normal', '210 ms', 'Watch', '242 ms', 'Act now', '273 ms']) assert.ok(c.svg.includes(words), words);
  // A limit far above every reading would squash the line: it is told under the drawing instead.
  const far = draw(line(hours(T0 + 8 * H, 60, k => 210 + k / 10), { act: 900 }));
  assert.equal(tags(far.svg, /class="tlimt"/g).length, 2); assert.match(far.legend, /Act now starts at 900 ms\./); assert.ok(!far.svg.includes('Act now'));
});

test('a day in view has its values under the pointer and in the table, and the last reading is written out', () => {
  const c = draw(line([...hours(T0 + 8 * H, 8, 210), ...hours(T0 + D + 8 * H, 8, k => 240 + k)].map(p => ({ ...p, hit: p.v > 242 }))));
  assert.equal(tags(c.svg, /class="lhit"/g).length, 2); assert.equal(tags(c.table, /<tr>/g).length, 3);
  assert.match(c.svg, /data-tip="Wed 2 Dec\. 244 ms in the middle, 240 ms to 247 ms, flagged in 5 of 8 running hours"/);
  assert.match(c.table, /<td>Tue 1 Dec<\/td><td class="n">210 ms<\/td>/); assert.match(c.svg, /class="tendt"[^>]*>247 ms</);
});

test('a repair is marked, and its words stay on the drawing', () => {
  const at = T0 + 3.9 * D, t = line(hours(T0 + 8 * H, 80, 300), { repairs: [{ at, what: 'Replaced a part' }] });
  for (const width of [300, 640, 900]) { const c = draw(t, { width, f: { open: false, last: at } }); sound(c);
    assert.equal(tags(c.svg, /class="trep"/g).length, 1); assert.match(c.svg, /class="trep">.*text-anchor="end">Repaired Fri 4 Dec</); }
});

test('a share stays between 0 and 100%, whatever room the drawing leaves', () => {
  const c = draw(line(hours(T0 + 8 * H, 40, 99), { unit: '%', normal: 98, watch: 60, act: 40, worse: 'low', what: 'Share of its time producing' })); sound(c);
  assert.match(c.svg, /99%/); assert.ok(!/1\d\d%/.test(c.svg));
});

test('stops are columns by day in two named kinds, and a day without any still says so', () => {
  const t = { form: 'count', step: 'day', names: { same: 'After a current jump on the elbow', other: 'Other stops' }, days: [0, 1, 2, 3].map(k => ({ at: T0 + k * D, same: k === 1 ? 0 : k, other: k === 3 ? 1 : 0 })), from: T0, to: T0 + 4 * D, repairs: [] };
  const c = draw(t); sound(c);
  assert.equal(tags(c.svg, /class="tc-same"/g).length, 2); assert.equal(tags(c.svg, /class="tc-other"/g).length, 1);
  assert.match(c.legend, /class="lkey legend".*After a current jump on the elbow.*Other stops/); assert.equal(tags(c.svg, /class="lhit"/g).length, 4);
  assert.match(c.svg, /data-tip="Tue 1 Dec\. None"/); assert.match(c.svg, /data-tip="Fri 4 Dec\. 3: After a current jump on the elbow\. 1: Other stops"/);
});

test('days follow the factory\'s own clock, over a change of the clocks too', () => {
  const from = Date.UTC(2026, 9, 23, 23) / 1000, c = draw(line(hours(from, 96, 210), { from, to: from + 4 * D }), { f: { from: from + D, last: from + 2 * D, open: false } }); sound(c);
  assert.deepEqual(tags(c.table, /<tr><td>([^<]+)<\/td>/g).map(m => m[1]), ['Sat 24 Oct', 'Sun 25 Oct', 'Mon 26 Oct', 'Tue 27 Oct']);
});

test('the days under the drawing are never cut at its edge', () => {
  // The last day has only just begun, so its name would run past the edge: it is left out and the days before keep theirs.
  for (const width of [342, 640]) for (const [form, t] of [['line', line(hours(T0 + 8 * H, 15 * 24, 210), { to: T0 + 15 * D + 6 * H })], ['count', { form: 'count', names: { same: 'Stops', other: 'Other stops' }, days: Array.from({ length: 14 }, (_, k) => ({ at: T0 + k * D, same: 1, other: 0 })), from: T0, to: T0 + 14 * D, repairs: [], unit: '', digits: 0 }]]) {
    const c = draw(t, { width }), days = tags(c.svg, /class="ax" x="([\d.]+)" y="[\d.]+" text-anchor="(start|middle)">(\d+ \w+)</g).map(m => [+m[1], m[2], m[3]]);
    assert.ok(days.length >= 3, `${form} ${width}: ${days}`);
    for (const [x, from, words] of days) assert.ok(x + words.length * 6.4 * (from === 'start' ? 1 : 0.5) <= width, `${form} ${width}: "${words}" ends past the edge`);
  }
});

test('a limit\'s name has its own room, so the line never runs through it', () => {
  for (const [width, o] of [[342, {}], [640, {}], [342, { normal: 52.4, watch: 62.5, act: 70.5, unit: '°C', digits: 1 }]]) {
    const c = draw(line(hours(T0 + 8 * H, 60, k => (o.normal ?? 210) + k / 4), o), { width }), start = +c.svg.match(/class="tlim [^"]*" x1="([\d.]+)"/)[1];
    const longest = Math.max(...tags(c.svg, /class="tlimt"[^>]*>(.*?)<\/text>/g).map(m => m[1].replace(/<[^>]*>/g, '').length));
    assert.ok(start >= longest * 5.9 + 4, `${width}: the line starts at ${start}, the name needs ${longest * 5.9 + 4}`);
  }
});

test('stops by day are shaded by whole days, so a column is never half in and half out', () => {
  const t = { form: 'count', names: { same: 'Stops', other: 'Other stops' }, days: Array.from({ length: 10 }, (_, k) => ({ at: T0 + k * D, same: k > 4 ? 1 : 0, other: 0 })), from: T0, to: T0 + 10 * D, repairs: [], unit: '', digits: 0 };
  const c = draw(t, { f: { from: T0 + 5 * D + 15 * H, last: T0 + 9 * D } }), [, x, w] = c.svg.match(/class="tflag \w+" x="([\d.]+)" y="[\d.]+" width="([\d.]+)"/).map(Number), day = (640 - 26 - 14) / 10;
  assert.ok(Math.abs(x - (26 + 5 * day)) < 0.2, `starts at ${x}, the day starts at ${26 + 5 * day}`); assert.ok(Math.abs(x + w - (640 - 14)) < 0.2);
});

test('a finding the readings no longer show is not drawn as flagged until today', () => {
  const t = line(hours(T0 + 5 * D, 72, 210), { from: T0 + 5 * D, to: T0 + 8 * D }), gone = draw(t, { f: { waits: { held: false } } }), part = draw(line(hours(T0 + 8 * H, 160, 210)), { f: { waits: { held: true } } });
  sound(gone); assert.doesNotMatch(gone.svg, /class="tflag /, 'nothing to shade: it ended before the days drawn'); assert.match(gone.svg, /Flagged Thu 3 Dec to Fri 4 Dec/);
  assert.match(part.svg, /class="tflag /); assert.match(part.svg, /Flagged Thu 3 Dec to Fri 4 Dec/); assert.match(draw(t).svg, /Flagged since Thu 3 Dec/);
});
