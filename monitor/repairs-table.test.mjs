// One table for what may be said of a problem and its repair, walked a day at a time to day 90 on hours shaped as the monitor
// uploads them: the 42 days a real site holds, 14 days of stop readings, and only what each hour flagged. A row says who does
// what, and what must be true on its key days; the rules under every row are checked on every day.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fromWire, mergeSummaries, findings, MIN_CYCLES } from './rules.mjs';
import { stopsFinding } from './stops.mjs';
import { ledger, answerFinding, reopenFinding, worthFinding, repairCameBack } from './ledger.mjs';
import { pilotReport, trialWindow } from './reports.mjs';
import { reply } from './george.mjs';

const DAY = 86400, HOUR = 3600, T0 = Date.parse('2026-12-07T00:00:00Z') / 1000, HELD = 42, SIGNS = 14;   // a Monday
const inside = (d, spans) => spans.some(([a, b]) => d >= a && d < b);

// When the robot works, and what an hour it doesn't work looks like.
const shift = d => d % 7 < 5 && d % 1 >= 0.25 && d % 1 < 22 / 24;
const PLANS = {
  'day and night': { on: () => true },
  'program stopped at nights and weekends': { on: shift, share: 0 },
  'program left running at nights and weekends': { on: shift, share: 1 },
  'switched off at nights and weekends': { on: shift, off: true },
  'cycles never found': { on: () => true, blind: true },
};
// What goes wrong. Twelve cycles of 300 s an hour; slow ones take 360, so ten are made, and an hour of it costs two parts.
const joint = name => [{ kind: 'current', joint: name, text: '' }];
const KINDS = {
  slow: { check: 'Cycle time' }, hot: { check: 'Joint temperature' },
  elbow: { check: 'Safety stops', signs: joint('Elbow'), kind: 'Protective stop', every: 24 }, base: { check: 'Safety stops', signs: joint('Base'), kind: 'Protective stop', every: 24 },
  unknown: { check: 'Safety stops', signs: [], kind: 'Safeguard stop', every: 1, times: 5 },
};
const LOSS = 2;
// spells: [[kind, from day, to day]]. All 90 days once, each hour judged as the monitor judges it.
function robot(plan, spells) {
  const p = PLANS[plan], hours = [], stories = []; let base = null;
  for (let i = 0; i < 90 * 24; i++) {
    const d = i / 24 + 1e-6, at = T0 + i * HOUR, on = p.on(d); if (!on && p.off) continue;
    const bad = k => on && spells.some(([kind, a, b]) => kind === k && inside(d, [[a, b]])), seconds = bad('slow') ? 360 : 300, stops = [];
    for (const [k, v] of Object.entries(KINDS)) if (v.signs && bad(k) && i % v.every === (v.every > 1 ? 12 : 0)) for (let n = 0; n < (v.times || 1); n++) { const s = { at: at + 60 + n * 600, kind: v.kind }; stops.push(s); stories.push({ ...s, id: `${i}.${n}`, seconds: 30, signs: v.signs, summary: '' }); }
    const summary = { v: 1, from: at, to: at + HOUR, minutes: 60, samples: 36000, poweredMinutes: 60, productiveShare: on ? 0.95 : p.share, stops, programStops: [], maxTemperature: Array(6).fill(bad('hot') ? 64 : 40), payloadKg: 1,
      cycles: on && !p.blind ? Array.from({ length: HOUR / seconds }, (_, c) => [at + c * seconds, seconds, 1, 1, 1, 1, 1, 1]) : [] };
    if (d >= 3 && !base) base = mergeSummaries(hours.map(h => fromWire(h.summary)));
    hours.push({ periodFrom: new Date(at * 1000).toISOString(), periodTo: new Date((at + HOUR) * 1000).toISOString(), robot: { serial: 'A1', model: 'UR5e' }, baseline: base ? { from: 'a', to: 'b' } : 'building',
      findings: findings(base && summary.cycles.length >= MIN_CYCLES ? base : null, fromWire(summary)).filter(f => f.level !== 'ok'), summary });
  }
  return { hours, stories };
}
// Everything the site holds on day d, and what the record, the report and George make of it.
function look({ hours, stories }, d, stored, fixes, check) {
  const now = T0 + d * DAY, held = hours.filter(h => { const at = Date.parse(h.periodFrom) / 1000; return at < now && at >= now - HELD * DAY; }), signs = stories.filter(s => s.at < now && s.at >= now - SIGNS * DAY);
  // The week against the first three days held, as analyseRobot() works it out.
  const at = h => Date.parse(h.periodFrom) / 1000, start = Math.max(now - 7 * DAY, at(held[0]) + 3 * DAY), sum = hs => mergeSummaries(hs.map(h => fromWire(h.summary))), base = sum(held.filter(h => at(h) < at(held[0]) + 3 * DAY)), week = sum(held.filter(h => at(h) >= start));
  const weekly = week ? findings(base, week).map(f => (f.check === 'Safety stops' ? stopsFinding(f, signs.filter(s => s.at >= start)) : f)) : [];
  return { now, held, list: ledger({ arms: [{ id: 'A1', name: 'Cell 1', hours: held, events: [], stories: signs, stopsSince: now - SIGNS * DAY, hoursSince: Math.max(T0, now - HELD * DAY), weekly, base }], stored, fixes: fixes.filter(f => f.at <= now), now, eurPerPart: 2 }).filter(f => f.check === check) };
}
// What is said of a repair: by the record, and in the report's and George's own words.
const said = f => f.returned ? 'came back' : f.unsure ? 'can\'t say' : !f.steps.done ? '' : { fixed: 'held', checking: 'checking', still: 'not held' }[f.state] ?? f.state;
const words = t => /can't say|isn't known/.test(t) ? 'can\'t say' : /came back|showed it again/.test(t) ? 'came back' : /^(Held|Yes, it held)/.test(t) ? 'held' : /^(Not known yet|Too early)/.test(t) ? 'checking' : /^(Did not hold|Better|No\.)/.test(t) ? 'not held' : '';

const AT = 12 - 2 / 24, REPAIR = check => ({ serial: 'A1', checks: [check], l: 'watch', at: T0 + AT * DAY, by: 'Ann', what: 'Cam tightened', note: '' });
const agree = (stored, f, list, d) => answerFinding(stored, f, { answer: 'right', cause: 'Loose', by: 'Ann', now: T0 + d * DAY }, list), reject = (stored, f, list, d) => answerFinding(stored, f, { answer: 'wrong', cause: 'New part', by: 'Ann', now: T0 + d * DAY }, list);
const worth = (stored, f, list, d) => worthFinding(stored, f, { eur: 900, how: 'overtime saved', by: 'Ann', now: T0 + d * DAY }, list);
const second = list => list.filter(f => f.from > T0 + 15 * DAY).at(-1);
// What people do about the later finding, by day.
const LATER = { unanswered: {}, yes: { 25: agree }, no: { 25: reject }, 'taken back': { 25: reject, 26: (stored, f, list) => reopenFinding(stored, f, list) } };

// expect: { day: ['state: what is said of its repair', …] }, oldest finding first. most: findings at most on any day; never: what is
// never said on any day; lost: the days of loss there really were by then (slow spells only).
const rows = [];
const row = (name, plan, spells, o) => rows.push({ name, plan, spells, repair: true, most: 1, never: [], later: {}, ...o });
// A repair that worked, and one that cured nothing, on every kind of robot. Slow or hot from Monday day 7, repaired Friday evening.
for (const plan of Object.keys(PLANS)) {
  const k = plan === 'cycles never found' ? 'hot' : 'slow', all = plan === 'day and night' || k === 'hot';
  row(`${plan}: a repair that worked`, plan, [[k, 7, AT]], { never: ['came back', 'can\'t say', 'not held'], until: 53, expect: { 11: ['confirmed: '], 14: [all ? 'fixed: held' : 'checking: checking'], 16: ['fixed: held'], 30: ['fixed: held'], 53: ['fixed: held'], 90: ['unsure: can\'t say'] } });
  row(`${plan}: a repair that worked, with a word saved since`, plan, [[k, 7, AT]], { never: ['came back', 'can\'t say', 'not held'], later: { 20: worth }, expect: { 16: ['fixed: held'], 53: ['fixed: held'], 90: ['fixed: held'] } });
  // Nobody saves a word after day 10, so from day 54 the hours held no longer reach back to it: what is still there is a finding of its own.
  row(`${plan}: a repair that cured nothing`, plan, [[k, 7, 90]], { most: 2, never: ['came back', 'held'], expect: { 14: [all ? 'still: not held' : 'checking: checking'], 16: ['still: not held'], 30: ['still: not held'], 50: ['still: not held'], 90: ['unsure: can\'t say', 'new: '] } });
  row(`${plan}: one whose problem returns after a quiet week`, plan, [[k, 7, AT], [k, 21, 26]], { most: 2, never: ['can\'t say', 'not held'], until: 53, expect: { 20: ['fixed: held'], 23: ['back: came back', 'new: '], 30: ['back: came back', 'gone: '] } });
}
row('left running, hot in every shift, nobody repairs it', 'program left running at nights and weekends', [['hot', 7, 90]], { repair: false, most: 2, expect: { 14: ['confirmed: '], 30: ['confirmed: '], 50: ['confirmed: '], 90: ['confirmed: ', 'new: '] } });
// The same known sign, another one, and none, by what people say of the later finding; day 70 has lost the hours of all of it.
const first = { came: 'back: came back', held: 'fixed: held', open: 'unsure: can\'t say' };
const matrix = [['slow', 'slow', 'came'], ['elbow', 'elbow', 'came'], ['elbow', 'base', 'held'], ['elbow', 'unknown', 'held'], ['unknown', 'unknown', 'open'], ['unknown', 'elbow', 'open']];
for (const [a, b, says] of matrix) for (const [answer, later] of Object.entries(LATER)) {
  const now = first[answer === 'no' ? 'held' : says], other = says === 'held' ? ['came back', 'can\'t say'] : says === 'open' ? ['came back'] : ['can\'t say'];
  // Nobody has saved a word since the repair, and the hours after it are gone: nobody can say, however good it looked. The signs of
  // stops go after 14 days, and with them which stops came later.
  const lost = answer === 'unanswered' ? first.open : now;
  const alone = answer === 'unanswered', signs = alone && a !== 'slow', at52 = signs ? (says === 'held' && b === 'unknown' ? first.held : first.open) : now;
  row(`${a}, then ${b}, ${answer}`, 'day and night', [[a, 7, AT], [b, 21, 26]], { most: 2, never: other, until: signs ? 36 : 53, later, expect: { 18: ['fixed: held'], 24: [first[says], 'new: '], 27: [now, null], 30: [now, null], 52: signs ? [at52] : [now, null], 70: [lost, ...(answer === 'unanswered' ? [] : [null])], 90: [lost, ...(answer === 'unanswered' ? [] : [null])] } });
}
row('never answered, closed by itself', 'day and night', [['slow', 20, 26]], { repair: false, silent: true, expect: { 25: ['new: '], 28: ['gone: '], 33: ['gone: '], 60: ['gone: '] } });
row('confirmed, closed by itself, found again and left for months', 'day and night', [['slow', 7, 12], ['slow', 30, 90]], { repair: false, most: 3, later: { 40: agree, 70: agree }, expect: { 20: ['gone: '], 39: ['gone: ', 'new: '], 40: ['gone: ', 'confirmed: '], 72: ['gone: ', 'confirmed: '], 90: ['gone: ', 'confirmed: '] } });

for (const r of rows) test(r.name, () => {
  const data = robot(r.plan, r.spells), check = KINDS[r.spells[0][0]].check, fixes = r.repair ? [REPAIR(check)] : [], loss = d => data.hours.filter(h => h.summary.cycles[0]?.[1] === 360 && Date.parse(h.periodFrom) / 1000 < T0 + d * DAY).length * LOSS;
  let stored = [];
  const problems = [], bad = (d, what) => problems.push(`day ${d}: ${what}`);
  for (let d = 8; d <= 90; d++) {
    let { list, now, held } = look(data, d, stored, fixes, check);
    if (d === 10 && !r.silent) { stored = agree(stored, list[0], list, d); ({ list } = look(data, d, stored, fixes, check)); }
    if (r.later[d]) { stored = r.later[d](stored, second(list) || list[0], list, d); ({ list } = look(data, d, stored, fixes, check)); }
    list = [...list].sort((a, b) => a.from - b.from);
    const got = list.map(f => `${f.state}: ${said(f)}`), key = r.expect[d];
    if (key && (key.length !== got.length || key.some((k, i) => k && k !== got[i]))) bad(d, `should read ${key.map(k => k ?? 'anything').join(', ')} and reads ${got.join(', ') || 'nothing'}`);
    if (list.length > r.most) bad(d, `${list.length} findings`);
    for (const f of list) {
      const s = said(f);
      if (r.never.includes(s) && !(d >= r.until)) bad(d, `says ${s}`);
      if (f.value.verified && s !== 'held') bad(d, `counts a gain and says ${s}`);
      if (fixes.length && f.steps.done && repairCameBack([f], fixes[0]) !== ({ 'came back': 'back', 'can\'t say': 'unsure' }[s] ?? false)) bad(d, 'the list of repairs says something else');
    }
    const lost = list.reduce((n, f) => n + (f.value.estimated?.parts || 0), 0); if (check === 'Cycle time' && lost > loss(d) * 1.01) bad(d, `${lost} parts lost, of ${loss(d)}`);
    if (!key && d % 14) continue;
    // The report and George agree with the record, and the report says nothing is still there that isn't.
    const rep = pilotReport({ robots: [{ id: 'A1', name: 'Cell 1', hours: held }], findings: list, window: trialWindow({ first: Math.max(T0, now - HELD * DAY), now }), now, eurPerPart: 2, normal: { A1: 300 }, eventsFrom: now - SIGNS * DAY }), all = [...rep.found, ...rep.other], text = JSON.stringify(rep);
    for (const f of list) { const x = all.find(y => y.id === f.id), s = said(f); if (!x) continue;
      if (f.steps.done && words(x.held) !== s) bad(d, `the record says ${s}, the report "${x.held}"`);
      if (/Still showing/.test(x.held) && !f.open) bad(d, `the report says "${x.held}"`); }
    const holds = list.filter(f => said(f) === 'held').length; if (!holds && /\d ha(s|ve) held/.test(rep.headline)) bad(d, `headline "${rep.headline}"`);
    const again = list.find(f => f.waits?.later); if (again && /approve the repair/i.test(rep.next.filter(x => /^Earlier finding/.test(x)).join())) bad(d, 'the report asks for a repair of what was found again later');
    const none = rep.missed.find(x => /made no finding/.test(x)); if (none && list.length && !list.some(f => f.cause) && said(list[0]) !== 'held' && !r.later[25]) bad(d, `the report says "${none}"`);
    const done = list.filter(f => f.steps.done)[0];
    if (done) { const t = reply({ id: 'repair', assetId: 'A1' }, { rows: [{ id: 'A1', name: 'Cell 1', kind: 'arm', href: '#', findings: [], level: 'ok' }], now, clock: now, since: T0, findings: list, tz: 'Europe/Dublin' }).blocks[0].text; if (words(t) !== said(done)) bad(d, `the record says ${said(done)}, George "${t}"`); }
    assert.ok(!/undefined|NaN/.test(text));
  }
  assert.deepEqual(problems.slice(0, 8), []);
});
