// The website's demo factory: every feature should find the story the simulated data was built to show.
import test from 'node:test';
import assert from 'node:assert/strict';
import { demoSite } from './demo-site.mjs';
import { analyseRobot, byRobot, weeklyReport } from './analyse.mjs';
import { siteSettings } from './shifts.mjs';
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

test('the weekly report gives the same verdict as the app for the same week', () => {
  const d = demoSite(), site = siteSettings(d.settings), end = new Date(Date.now() + 864e5).toISOString().slice(0, 10);
  for (const r of byRobot(d.hours, d.events)) {
    const data = { hours: r.hours, events: r.events, site }, a = analyseRobot(data, { weekEnding: end });
    if (!a?.now) continue;
    const worst = a.findings.some(f => f.level === 'act') ? 'Act now' : a.findings.some(f => f.level === 'watch') ? 'Watch' : 'OK';
    const verdict = weeklyReport(data, { weekEnding: end }).match(/<p class="verdict">(.*?)<\/p>/s)[1].replace(/<[^>]+>/g, '');
    assert.ok(verdict.includes(worst), `${r.robot?.serial ?? 'robot'}: app says ${worst}, report says ${verdict.trim()}`);
  }
});
