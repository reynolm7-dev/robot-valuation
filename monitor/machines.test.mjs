// Machines beside the robots, and the packing and welding demo sites: each story must come out of the data.
import test from 'node:test';
import assert from 'node:assert/strict';
import { demoSite, FACTORIES } from './demo-site.mjs';
import { analyseRobot, byRobot } from './analyse.mjs';
import { siteSettings } from './shifts.mjs';
import { byMachine, analyseMachine, machineFindings, machinePeriod, machineDays } from './machines.mjs';
import { dailyProblems } from './ledger.mjs';

const NOW = Date.UTC(2026, 11, 8, 17) / 1000;
const site = f => { const d = demoSite({ now: NOW, factory: f }); return { d, s: siteSettings(d.settings) }; };
const level = (list, check) => list.find(x => x.check === check)?.level;
const machines = d => Object.fromEntries(byMachine(d.machines).map(m => [m.machine.name, analyseMachine(m)]));
const robots = (d, s) => Object.fromEntries(byRobot(d.hours, d.events).map(r => [d.settings.robots[r.serial].name, analyseRobot({ hours: r.hours, events: r.events, site: s })]));

test('every demo factory has robots, machines and settings that check out', () => {
  for (const f of Object.keys(FACTORIES)) {
    const { d } = site(f);
    assert.equal(d.factory, f);
    assert.equal(byRobot(d.hours, d.events).length, 3);
    assert.ok(byMachine(d.machines).length >= 3);
    assert.ok(d.events.every(e => e.id));
  }
});

test('machine shop: the mill tool wears, the conveyor waits on the line, the palletiser runs out of pallets', () => {
  const m = machines(site('shop').d);
  assert.equal(level(m['Cell 2: CNC mill'].findings, 'Spindle load while cutting'), 'watch');
  assert.equal(level(m['Outfeed conveyor'].findings, 'Waiting for parts'), 'watch');
  assert.notEqual(level(m['End-of-line palletiser'].findings, 'Alarms'), 'ok');
  assert.equal(level(m['Cell 1: CNC lathe'].findings, 'Alarms'), 'ok');
});

test('packing: hot palletiser, worn cups, a blocked conveyor and a tight belt', () => {
  const { d, s } = site('packing'), r = robots(d, s), m = machines(d);
  assert.equal(level(r['Line A: palletiser'].findings, 'Joint temperature'), 'watch');
  assert.notEqual(level(r['Line A: case packer'].findings, 'Vacuum at pick'), 'ok');
  assert.equal(level(m['Line A: infeed conveyor'].findings, 'Blocked'), 'act');
  assert.equal(level(m['Line B: infeed conveyor'].findings, 'Drive motor current'), 'act');
  assert.notEqual(level(m['Line B: layer palletiser'].findings, 'Alarms'), 'ok');
  // Only the stories are flagged: Line B's case packer is healthy, and the palletiser isn't flagged for time producing
  assert.ok(r['Line B: case packer'].findings.every(f => f.level === 'ok'));
  assert.equal(level(r['Line A: palletiser'].findings, 'Time producing'), 'ok');
});

test('welding: a gas leak, a worn liner and people walking into cell 3', () => {
  const { d, s } = site('welding'), r = robots(d, s), m = machines(d);
  assert.equal(level(m['Weld cell 2: power source'].findings, 'Shielding gas flow'), 'act');
  assert.equal(level(m['Weld cell 1: power source'].findings, 'Wire feed motor current'), 'watch');
  const stops = r['Weld cell 3: small parts'];
  assert.equal(level(stops.findings, 'Safety stops'), 'watch');
  assert.match(stops.findings.find(x => x.check === 'Safety stops').detail, /speed/);
  assert.ok(stops.stops.every(x => x.kind === 'Safeguard stop'));
});

test('a period adds up its states and works out the cycle time', () => {
  const h = { machine: { id: 'x', kind: 'cnc' }, periodFrom: '2026-01-05T08:00:00Z',
    summary: { states: { running: 45, idle: 10, alarm: 5, blocked: 0, starved: 0, off: 0 }, cycles: 45, alarms: [{ at: 0, code: 'A', text: 'A', seconds: 300 }], signals: { spindleLoad: 50 } } };
  const p = machinePeriod([h], 0, Infinity);
  assert.equal(p.onMinutes, 60); assert.equal(p.share('running'), 0.75); assert.equal(p.cycleSeconds, 60); assert.equal(p.signals.spindleLoad, 50);
});

test('day by day, a machine\'s last day reads the same as its analysis now, and its problems have a first day', () => {
  for (const f of Object.keys(FACTORIES)) for (const m of byMachine(site(f).d.machines)) {
    const days = machineDays(m), a = analyseMachine(m), flagged = l => l.filter(x => x.level !== 'ok').map(x => x.check).sort();
    assert.ok(days.length > 7, m.machine.name);
    assert.ok(days.every((d, i) => i === 0 || d.at > days[i - 1].at), 'oldest first, no day twice');
    assert.ok(days.at(-1).at < a.end, 'no day after the data ends');
    assert.deepEqual(flagged(days.at(-1).findings), flagged(a.findings), `${f}: ${m.machine.name}`);
    const open = dailyProblems(days, a.end).filter(e => e.open);
    for (const c of flagged(a.findings).filter(x => x !== 'Service')) { const e = open.find(x => x.check === c); assert.ok(e, `${m.machine.name}: ${c} has a record`); assert.ok(e.from <= a.end && e.last <= a.end && e.days >= 1); }
  }
});
test('a machine with no hours has no days', () => assert.deepEqual(machineDays({ hours: [], machine: { kind: 'cnc' } }), []));

test('what a machine check says reads as a sentence, and a fall has a minus sign', () => {
  const period = o => ({ share: s => o.share?.[s] ?? 0, alarmsPerDay: 0, alarms: [], byCode: [], signals: o.signals || {} });
  const said = (kind, base, now) => Object.fromEntries(machineFindings(kind, period(base), period(now)).map(f => [f.check, f.detail]));
  const c = said('conveyor', { share: { running: 0.7 } }, { share: { running: 0.65, blocked: 0.2, starved: 0.12 } });
  assert.equal(c.Blocked, 'For 20% of the time it was on, it was ready but the next machine wasn\'t taking parts. Look at the machine after it.');
  assert.equal(c['Waiting for parts'], 'For 12% of the time it was on, it waited for parts from the machine before it. Look at the machine before it.');
  const alarms = { alarms: Array(12).fill(0), alarmsPerDay: 1.7, byCode: [{ text: 'Pallet dispenser empty', n: 12 }] }, rate = base => machineFindings('palletiser', { ...period({}), alarmsPerDay: base }, { ...period({}), ...alarms }).find(f => f.check === 'Alarms').detail;
  assert.match(rate(0), /1\.7 a day against none in its first days/); assert.match(rate(0.5), /against 0\.5 in its first days/);
  assert.match(said('welder', { signals: { gasFlow: 14 } }, { signals: { gasFlow: 11.2 } })['Shielding gas flow'], /\(−20%\)/);
});
