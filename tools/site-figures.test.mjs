// The figures the public pages show. They come from the demo factory by the product's own code, so these tests hold the
// story each page tells: if the engine changes and the story no longer runs, the build stops here, not on the site.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LIMITS } from '../monitor/rules.mjs';
import { briefing, cellStops, CHECKS, chartHtml, checksHtml, gripStory, gripWords, jobsHtml, reportCss, sampleReport, stopsHtml, tableHtml } from './site-figures.mjs';

const BAD = /NaN|undefined|null|\[object/;

test('the example briefing leads with output and has three jobs waiting', () => {
  const b = briefing();
  assert.match(b.gain, /^\+[\d,]+$/); assert.match(b.lost, /^[\d,]+$/); assert.match(b.odd, /^\d+$/); assert.match(b.gripRise, /^\d+%$/);
  assert.ok(+b.gain.replace(/\D/g, '') < 1500, 'finished parts, not every robot\'s cycles added up');
  assert.equal(b.jobs.length, 3); assert.equal(b.jobs.filter(j => j.act).length, 1); assert.ok(b.jobs[0].act, 'the urgent job comes first');
  assert.ok(b.jobs.some(j => /grip time/.test(j.title)), 'the gripper that How it works follows is on the slip');
  const html = jobsHtml(b);
  assert.doesNotMatch(html, BAD); assert.match(html, /<strong>Cell 1, lathe tending: grip time<\/strong>/); assert.match(html, /<strong>Bearing caps will be late at this pace<\/strong><p>Plan about \d+ more running hours before/);
  assert.ok(!b.jobs.some(j => /spare time/.test(j.title)), 'a night shift a robot never runs is not its spare time');
});

test('the home page: the elbow current jumps before every one of Cell 3\'s stops, on different days', () => {
  const s = cellStops(), html = stopsHtml(s);
  assert.equal(s.stops.length, 4); assert.equal(s.count, 'four'); assert.match(s.name, /^Cell 3/); assert.match(s.title, /current jump on the elbow/); assert.match(s.next, /elbow meets/);
  assert.equal(new Set(s.stops.map(x => x.when.split(' ')[0])).size, 4, 'the page says they came on different days');
  for (const x of s.stops) { assert.ok(x.peak / x.normal >= 1.5); assert.ok(x.points.length > 40 && x.points.every(p => p.t >= -10 && p.t < 0)); }
  assert.doesNotMatch(html, BAD); assert.equal((html.match(/<li>/g) || []).length, 4);
});

test('the gripper story runs in order: notice, act, repair, check, return', () => {
  const s = gripStory(), w = gripWords(s), [notice, act, repair, proof, back] = s.events;
  assert.ok(notice.ms >= s.watch && notice.ms < s.act); assert.ok(act.ms >= s.act);
  assert.ok(repair.ms < s.watch && proof.ms < s.watch, 'back to normal after the repair'); assert.ok(back.ms >= s.watch);
  assert.ok([notice, act, repair, proof, back].every((e, i, a) => !i || e.t > a[i - 1].t));
  assert.equal(s.checked.status, 'fixed'); assert.equal(w.verdict, 'Fixed, checked'); assert.ok(w.ran >= 48);
  assert.ok(w.daysAhead >= 1, 'Watch comes at least a day before Act now'); assert.doesNotMatch(JSON.stringify(w), BAD);
});

test('the chart, its hours and its table show the same readings', () => {
  const s = gripStory(), html = chartHtml(s), hours = JSON.parse(html.match(/<script type="application\/json" id="gripHours">(.*?)<\/script>/s)[1]);
  assert.equal(hours.length, s.points.length); assert.ok(hours.length > 300); assert.doesNotMatch(html, BAD);
  for (const [x, y, ms, when, level] of hours) { assert.ok(x >= 0 && x <= 100 && y >= 0 && y <= 100, `${when} is on the chart`); assert.ok(ms > 100); assert.match(when, /^Week [1-4], \w+day \d\d:00$/); assert.match(level, /^(ok|watch|act)$/); }
  assert.match(html, /aria-valuetext="Week 4, \w+day \d\d:00: \d+ ms, (Normal|Watch|Act now)"/);
  assert.equal((html.match(/class="ev (up|down)"/g) || []).length, 5);
  const table = tableHtml(s); assert.doesNotMatch(table, BAD); assert.ok((table.match(/<tr>/g) || []).length > 15);
});

test('every limit Halberd checks has a row, with the figures from the rules', () => {
  assert.deepEqual(CHECKS.map(c => c.key).sort(), Object.keys(LIMITS).sort());
  const html = checksHtml(); assert.doesNotMatch(html, BAD);
  for (const words of ['25% slower', '50% slower', '60 °C', '70 °C', 'Under 90%', '10% lower']) assert.ok(html.includes(words), words);
});

test('the sample report keeps its findings and only styles itself', () => {
  const { css, html } = sampleReport();
  assert.match(html, /class="verdict"/); assert.match(html, /<h1>/); assert.doesNotMatch(html, /<main|<style|Read-only/i);
  assert.doesNotMatch(css, /:root|prefers-color-scheme/); assert.match(css, /^@page/m); assert.match(css, /\.report \{/);
});

test("the report's page rules stay out of the site's own page", () => {
  const css = reportCss(':root { --ground:#fff } body { margin:0 } main { max-width:1px } h1 { color:red } @media print { :root { --ink:#000 } body { font-size:1px } main { padding:0 } h1 { margin:0 } }');
  assert.doesNotMatch(css, /:root|main/); assert.match(css, /&\s*\{ margin:0 \}/); assert.match(css, /h1 \{ color:red \}/); assert.match(css, /@media print \{[^}]*&\s*\{ font-size:1px \}/);
});
