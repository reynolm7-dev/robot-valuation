// The website's demo factory: every feature should find the story the simulated data was built to show.
import test from 'node:test';
import assert from 'node:assert/strict';
import { demoSite } from './demo-site.mjs';
import { analyseRobot, byRobot, weeklyReport } from './analyse.mjs';
import { siteSettings } from './shifts.mjs';
import { wearVerdict } from './wear.mjs';
import { parseCsv, traceParts, qualityLink } from './parts.mjs';
import { stationProfile, bottleneck, simulate } from './line.mjs';
import { serviceRecord } from './service-record.mjs';
import { sha256 } from './sha256.mjs';
import crypto from 'node:crypto';

const d = demoSite({ now: Date.UTC(2026, 11, 8, 17) / 1000 });
const site = siteSettings(d.settings);
const robots = byRobot(d.hours, d.events);
const [c1, c2, c3] = robots.map(r => analyseRobot({ hours: r.hours, events: r.events, site }));

test('the demo is the same every time for the same moment', () => {
  const again = demoSite({ now: Date.UTC(2026, 11, 8, 17) / 1000 });
  assert.equal(sha256(JSON.stringify(again.hours.slice(0, 50))), sha256(JSON.stringify(d.hours.slice(0, 50))));
  assert.equal(robots.length, 3);
});

test('each robot shows its story', () => {
  assert.ok(c1.findings.some(f => f.check === 'Grip time' && f.level !== 'ok'));
  assert.ok(c2.trend.ready);
  const sh = c2.trend.joints.find(j => j.name === 'Shoulder');
  assert.equal(sh.status, 'wearing');
  assert.ok(sh.weeksLeft > 2 && sh.weeksLeft < 8);
  assert.equal(c2.spares[0].joint, 'Shoulder');
  assert.ok(c2.risk.p > c1.risk.p && c2.risk.p > c3.risk.p);
  assert.equal(c3.stops.length, 4);
  assert.ok(c3.stops.every(s => /Elbow joint current jumped/.test(s.summary)));
  assert.match(weeklyReport({ hours: robots[2].hours, events: robots[2].events, site }), /Repeated:<\/b> 4 protective stops/);
  assert.ok(c1.power.kwh > 0 && c1.production.shifts.length === 3);
});

test('parts, quality, line and service record work on the demo', () => {
  const recs = traceParts(parseCsv(d.partsCsv), robots[2].hours);
  assert.ok(recs.length > 1000);
  assert.ok(qualityLink(recs, parseCsv(d.qualityCsv)).flagged.some(f => f.signal === 'cycle time'));
  const st = robots.map(r => stationProfile(r.serial, r.hours));
  assert.equal(bottleneck(st, { eurPerPart: 3.5, partsPerWeek: simulate(st, { hours: 80 }).parts }).station, '20235300102');
  assert.equal(serviceRecord(robots[1].hours, robots[1].events, d.repairs['20235300102']).repairs.length, 1);
});

test('the browser SHA-256 matches Node', () => {
  for (const s of ['', 'abc', 'x'.repeat(56), 'é€😀'.repeat(40)]) assert.equal(sha256(s), crypto.createHash('sha256').update(s).digest('hex'));
});

test('the weekly report verdict covers findings, wear trend and spares', () => {
  const d = demoSite(), site = siteSettings(d.settings), end = new Date(Date.now() + 864e5).toISOString().slice(0, 10);
  for (const r of byRobot(d.hours, d.events)) {
    const data = { hours: r.hours, events: r.events, site }, a = analyseRobot(data, { weekEnding: end });
    if (!a?.now) continue;
    const levels = [...a.findings.map(f => f.level), wearVerdict(a.trend, a.spares)?.level].filter(Boolean);
    const worst = levels.includes('act') ? 'Act now' : levels.includes('watch') ? 'Watch' : 'OK';
    const verdict = weeklyReport(data, { weekEnding: end }).match(/<p class="verdict">(.*?)<\/p>/s)[1].replace(/<[^>]+>/g, '');
    assert.ok(verdict.includes(worst), `${r.robot?.serial ?? 'robot'}: expected ${worst}, report says ${verdict.trim()}`);
    if (worst !== 'OK') assert.doesNotMatch(verdict, /Nothing needs attention/);
  }
  // Cell 2 is the sample report's robot: a wearing shoulder with a spare to order must not read as all-clear.
  const sample = weeklyReport({ hours: robots[1].hours, events: robots[1].events, site });
  const verdict = sample.match(/<p class="verdict">(.*?)<\/p>/s)[1].replace(/<[^>]+>/g, '');
  assert.doesNotMatch(verdict, /Nothing needs attention/);
  assert.match(verdict, /Shoulder joint current is \+\d+%.*spare/);
});

test('every demo has a goal, a known problem and a decision, all valid examples', async () => {
  const { demoFacts, FACTORIES } = await import('./demo-site.mjs');
  const { validFact } = await import('./factnotes.mjs');
  for (const f of Object.keys(FACTORIES)) {
    const list = demoFacts(f, 1765000000);
    assert.deepEqual(list.map(n => n.kind).sort(), ['decision', 'goal', 'problem'], f);
    for (const n of list) { assert.deepEqual(validFact(n), [], `${f}: ${n.text}`); assert.equal(n.source, 'demo'); assert.ok(n.at < 1765000000); }
  }
  assert.ok(demoFacts('packing', 1765000000).find(n => n.kind === 'decision').until < '2025-12-06', 'one decision is past its review date');
});
