// A simulated factory for the website's demo: three robots tending machines on one line, six weeks of hourly
// summaries ending now, stop windows, a parts log and inspection results. Deterministic (the same `now` gives the same
// data) and pure, so the app can build it in the browser and the tests can check every feature finds what it should:
//   Cell 1 (UR10e, lathe): runs a lights-out night shift; its gripper is slowing down this last week. It slowed once
//     before, 18 to 12 days ago, with missed grips costing cycles, until Maintenance replaced its air regulator: the
//     demo's checked fix (see fixes below).
//   Cell 2 (UR10e, mill): the shoulder joint's current rises about 3% a week (wear), and it holds the line up. Its gripper
//     slowed too, 27 to 21 days ago, until its fingers were replaced: the demo's repair that held.
//   Cell 3 (UR5e, deburr and pack): repeated protective stops with an elbow current jump; slow hours make more rejects.
//   Every site: the week before last lost most of a Tuesday and Wednesday to a material shortage, so week-on-week
//   figures move.
import { findings, fromWire, mergeSummaries } from './rules.mjs';
import { MIXED_FLEET, MIXED_AREAS, fleetHours } from './fleet.mjs';
import { demoJobs } from './schedule.mjs';
import { siteSettings } from './shifts.mjs';
import { textFor, findingId } from './steps.mjs';

const HOUR = 3600, DAY = 86400, WEEK = 7 * DAY;
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; }; }
const r3 = v => Math.round(v * 1000) / 1000;
const WEEK5 = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];

export const DEMO_SETTINGS = {
  timezone: 'Europe/Dublin',
  shifts: [{ name: 'Early', from: '06:00', to: '14:00', days: WEEK5 }, { name: 'Late', from: '14:00', to: '22:00', days: WEEK5 },
    { name: 'Night', from: '22:00', to: '06:00', days: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu'] }],
  unattended: ['Night'], targetCycleSeconds: null, partsPerCycle: 1, priceEurPerKwh: 0.28, eurPerPart: 3.5, hoursPerWeek: 80,
  spares: [{ joint: 'Shoulder', part: 'UR10e size 4 joint (shoulder), exchange unit', leadTimeWeeks: 4, priceEur: 3400 }],
  robots: { '20235300101': { name: 'Cell 1: lathe tending' }, '20235300102': { name: 'Cell 2: mill tending' }, '20225300417': { name: 'Cell 3: deburr and pack' } },
  line: ['20235300101', '20235300102', '20225300417'],
  service: { everyHours: 1000 },
};

const SHOP_ROBOTS = [
  { serial: '20235300101', model: 'UR10e', cycle: 62, night: true, payload: 4.2, amps: [1.1, 5.2, 3.6, 0.8, 0.25, 0.2], watts: [310, 95], grip: true, slowsAgain: true, gripFix: { from: 18, at: 12, note: 'The gripper\'s air regulator was sticking. Replaced it.', labourH: 1.5, partsEur: 165 } },
  { serial: '20235300102', model: 'UR10e', cycle: 88, payload: 6.5, amps: [1.3, 6.1, 4.0, 0.9, 0.3, 0.2], watts: [330, 95], wear: 0.03, share: [0.9, 0.98], grip: true, gripFix: { from: 27, at: 21, note: 'The gripper\'s fingers were worn and slipped on the part. Replaced both.', labourH: 1, partsEur: 90 } },
  { serial: '20225300417', model: 'UR5e', cycle: 41, payload: 1.2, amps: [0.5, 3.4, 2.3, 0.4, 0.1, 0.08], watts: [170, 70], vacuum: true, collisions: true, partsLog: true },
];

// The two other demo sites. Same rules as the machine shop: every story is in the data, and the app has to find it.
//   Packing: Line A's palletiser (a UR20) runs its shoulder hot on the late shift and holds up the infeed conveyor;
//     Line A's case packer is losing vacuum (worn cups); Line B's infeed belt motor draws more and more current
//     (belt tension), and its layer palletiser keeps stopping on misaligned layers. Line B's case packer is healthy:
//     a demo where everything is flagged teaches nothing.
//   Welding: cell 2's shielding gas flow is falling (a leak), cell 1's wire feed motor draws more (a worn liner), and
//     cell 3 keeps stopping on its safeguard with the speed down first (people walking into the cell to load parts).
const SHIFTS2 = [{ name: 'Early', from: '06:00', to: '14:00', days: WEEK5 }, { name: 'Late', from: '14:00', to: '22:00', days: WEEK5 }];
export const FACTORIES = {
  shop: { name: 'Demo factory (simulated data)', label: 'Machine shop', settings: DEMO_SETTINGS, robots: SHOP_ROBOTS,
    machines: [
      { id: 'm-lathe', kind: 'cnc', name: 'Cell 1: CNC lathe', model: '2-axis lathe', night: true, cycle: 62, share: 0.88, signals: { spindleLoad: 42 },
        alarms: [['A-112', 'Coolant level low', 0.004]] },
      { id: 'm-mill', kind: 'cnc', name: 'Cell 2: CNC mill', model: '3-axis machining centre', cycle: 88, share: 0.94, signals: { spindleLoad: 55 },
        drift: { spindleLoad: 0.16 }, late: true, alarms: [['T-204', 'Tool life reached', 0.006, 3]] },
      { id: 'm-conv', kind: 'conveyor', name: 'Outfeed conveyor', model: 'Belt conveyor, 6 m', cycle: 41, share: 0.8, starved: 0.12, signals: { motorCurrent: 2.1 } },
      { id: 'm-pal', kind: 'palletiser', name: 'End-of-line palletiser', model: 'Layer palletiser', cycle: 240, share: 0.7, signals: { layerSeconds: 38 },
        alarms: [['P-031', 'Pallet dispenser empty', 0.015, 11]] },
    ] },
  packing: { name: 'Packing site (simulated data)', label: 'Packing and palletising',
    settings: { timezone: 'Europe/Dublin', shifts: SHIFTS2, unattended: [], targetCycleSeconds: null, partsPerCycle: 1, priceEurPerKwh: 0.26, eurPerPart: 1.2, hoursPerWeek: 80,
      spares: [{ joint: 'Shoulder', part: 'UR20 shoulder joint, exchange unit', leadTimeWeeks: 6, priceEur: 4200 }],
      robots: { '20245300511': { name: 'Line A: case packer' }, '20245300512': { name: 'Line A: palletiser' }, '20245300513': { name: 'Line B: case packer' } },
      line: ['20245300511', '20245300512', '20245300513'],
      // Two packing lines: which line each robot and machine belongs to (the model groups and adds them up by this).
      lineOf: { '20245300511': 'Line A', '20245300512': 'Line A', 'p-convA': 'Line A', '20245300513': 'Line B', 'p-convB': 'Line B', 'p-palB': 'Line B' } },
    robots: [
      { serial: '20245300511', model: 'UR10e', cycle: 24, payload: 6, amps: [1.2, 5.6, 3.8, 0.9, 0.3, 0.2], watts: [320, 95], vacuum: true, vacDrop: 0.14 },
      { serial: '20245300512', model: 'UR20', cycle: 32, payload: 18, amps: [2.4, 9.8, 6.1, 1.4, 0.5, 0.3], watts: [520, 120], hot: 24, share: [0.9, 0.97] },
      { serial: '20245300513', model: 'UR10e', cycle: 26, payload: 6, amps: [1.2, 5.5, 3.7, 0.9, 0.3, 0.2], watts: [320, 95] },
    ],
    machines: [
      { id: 'p-convA', kind: 'conveyor', name: 'Line A: infeed conveyor', model: 'Roller conveyor, 12 m', cycle: 24, share: 0.82, blocked: 0.03, blockedLate: 0.13, signals: { motorCurrent: 3.2 } },
      { id: 'p-convB', kind: 'conveyor', name: 'Line B: infeed conveyor', model: 'Belt conveyor, 9 m', cycle: 26, share: 0.8, starved: 0.06, signals: { motorCurrent: 2.6 }, drift: { motorCurrent: 0.36 } },
      { id: 'p-palB', kind: 'palletiser', name: 'Line B: layer palletiser', model: 'Layer palletiser', cycle: 300, share: 0.72, signals: { layerSeconds: 41 },
        alarms: [['L-118', 'Layer misaligned', 0.012, 4]] },
    ],
    repairs: { '20245300512': [{ daysIn: 12, what: 'Gripper foam pads replaced', by: 'Maintenance' }] } },
  welding: { name: 'Welding shop (simulated data)', label: 'Welding shop',
    settings: { timezone: 'Europe/Dublin', shifts: SHIFTS2, unattended: [], targetCycleSeconds: null, partsPerCycle: 1, priceEurPerKwh: 0.28, eurPerPart: 14, hoursPerWeek: 80,
      spares: [],
      robots: { '20235300721': { name: 'Weld cell 1: brackets' }, '20235300722': { name: 'Weld cell 2: frames' }, '20225300723': { name: 'Weld cell 3: small parts' } },
      line: ['20235300721', '20235300722', '20225300723'] },
    robots: [
      { serial: '20235300721', model: 'UR10e', cycle: 140, payload: 3.5, amps: [1.0, 4.8, 3.3, 0.8, 0.25, 0.2], watts: [300, 95], share: [0.88, 0.96], ampVar: 0.06 },
      { serial: '20235300722', model: 'UR10e', cycle: 210, payload: 3.5, amps: [1.0, 4.9, 3.4, 0.8, 0.25, 0.2], watts: [300, 95], share: [0.88, 0.96], ampVar: 0.06 },
      { serial: '20225300723', model: 'UR5e', cycle: 95, payload: 2.2, amps: [0.5, 3.3, 2.2, 0.4, 0.1, 0.08], watts: [170, 70], share: [0.88, 0.95], ampVar: 0.06, safeguard: true },
    ],
    machines: [
      { id: 'w-ps1', kind: 'welder', name: 'Weld cell 1: power source', model: 'MIG/MAG, 400 A', cycle: 140, share: 0.62, signals: { gasFlow: 15, wireMotorA: 1.8 },
        drift: { wireMotorA: 0.22 }, alarms: [['W-07', 'Wire stuck to contact tip', 0.01, 2]] },
      { id: 'w-ps2', kind: 'welder', name: 'Weld cell 2: power source', model: 'MIG/MAG, 400 A', cycle: 210, share: 0.64, signals: { gasFlow: 15, wireMotorA: 1.8 },
        drift: { gasFlow: -0.32 }, late: true, alarms: [['W-12', 'Gas pressure low', 0.002, 8]] },
      { id: 'w-ps3', kind: 'welder', name: 'Weld cell 3: power source', model: 'MIG/MAG, 300 A', cycle: 95, share: 0.58, signals: { gasFlow: 14, wireMotorA: 1.5 } },
    ],
    repairs: { '20235300722': [{ daysIn: 20, what: 'Torch neck and liner changed', by: 'Maintenance' }] } },
  // Mixed fleet: UR arms tend the machines, mobile robots bring parts from Stores, humanoids assemble on two lines.
  // The arms are measured as on a real site; the humanoids and mobile robots are simulated (see fleet.mjs).
  mixed: { name: 'Mixed-fleet plant (simulated data)', label: 'Mixed fleet: arms, mobile robots, humanoids',
    settings: { timezone: 'Europe/Dublin', shifts: SHIFTS2, unattended: [], targetCycleSeconds: null, partsPerCycle: 1, priceEurPerKwh: 0.28, eurPerPart: 18, hoursPerWeek: 80,
      spares: [], robots: { '20235300901': { name: 'Machining: lathe tending' }, '20235300902': { name: 'Machining: mill tending' }, '20245300903': { name: 'Dispatch: palletiser' } },
      line: ['20235300901', '20235300902', '20245300903'],
      areas: MIXED_AREAS, place: { '20235300901': 'Machining', '20235300902': 'Machining', '20245300903': 'Dispatch', 'x-lathe': 'Machining', 'x-mill': 'Machining', 'x-conv': 'Dispatch' },
      // Each assembly line's output is the last step's tasks done; its target, units an hour.
      lines: [{ id: 'Assembly 1', last: 'H-012', target: 36 }, { id: 'Assembly 2', last: 'H-015', target: 36 }] },
    robots: [
      { serial: '20235300901', model: 'UR10e', cycle: 70, payload: 4.2, amps: [1.1, 5.2, 3.6, 0.8, 0.25, 0.2], watts: [310, 95] },
      { serial: '20235300902', model: 'UR10e', cycle: 92, payload: 6.5, amps: [1.3, 6.1, 4.0, 0.9, 0.3, 0.2], watts: [330, 95], wear: 0.025, share: [0.9, 0.98] },
      { serial: '20245300903', model: 'UR20', cycle: 36, payload: 16, amps: [2.4, 9.8, 6.1, 1.4, 0.5, 0.3], watts: [520, 120] },
    ],
    machines: [
      { id: 'x-lathe', kind: 'cnc', name: 'Machining: CNC lathe', model: '2-axis lathe', cycle: 70, share: 0.86, signals: { spindleLoad: 44 }, alarms: [['A-112', 'Coolant level low', 0.004]] },
      { id: 'x-mill', kind: 'cnc', name: 'Machining: CNC mill', model: '3-axis machining centre', cycle: 92, share: 0.92, signals: { spindleLoad: 53 }, alarms: [['T-204', 'Tool life reached', 0.006]] },
      { id: 'x-conv', kind: 'conveyor', name: 'Dispatch: outfeed conveyor', model: 'Roller conveyor, 10 m', cycle: 36, share: 0.82, signals: { motorCurrent: 2.4 } },
    ],
    fleet: MIXED_FLEET },
};

// now: seconds. Returns { name, settings, hours, events, partsCsv, qualityCsv, repairs, fixes }.
export function demoSite({ now = Date.now() / 1000, weeks = 6, factory = 'shop' } = {}) {
  const F = FACTORIES[factory] ?? FACTORIES.shop, ROBOTS = F.robots;
  const end = Math.floor(now / HOUR) * HOUR, start = end - weeks * WEEK;
  const local = new Intl.DateTimeFormat('en-GB', { timeZone: F.settings.timezone, hourCycle: 'h23', weekday: 'short', hour: '2-digit' });
  const at = t => { const p = Object.fromEntries(local.formatToParts(new Date(t * 1000)).map(x => [x.type, x.value])); return { wd: p.weekday, h: +p.hour }; };
  const hours = [], events = [], parts = [], quality = [], fixes = [], work = [], said = [];
  for (const R of ROBOTS) {
    const rand = rng(+R.serial.slice(-5)), own = rng(+R.serial.slice(-5) + 1);
    const robot = { model: R.model, serial: R.serial, software: 'PolyScope 5.15' };
    // The hours this robot runs: weekdays on Early and Late, and Cell 1 also on weeknights.
    const slots = [];
    for (let t = start; t < end; t += HOUR) {
      const { wd, h } = at(t);
      const night = h >= 22 || h < 6;
      const ok = night ? R.night && (h >= 22 ? !['Fri', 'Sat'].includes(wd) : !['Sat', 'Sun'].includes(wd)) : wd !== 'Sat' && wd !== 'Sun';
      if (ok) slots.push({ t, h, night, wd });
    }
    // Stops: Cell 3 has four protective stops with a current jump in its last week; the others have a couple.
    const stopHours = new Set();
    const lastWeek = slots.filter(x => x.t >= end - WEEK && !x.night);
    if (R.safeguard) for (let k = 0; k < 5; k++) stopHours.add(lastWeek[Math.floor((k + 0.2 + rand() * 0.6) * lastWeek.length / 5)].t);
    if (R.collisions) for (let k = 0; k < 4; k++) stopHours.add(lastWeek[Math.floor((k + 0.2 + rand() * 0.6) * lastWeek.length / 4)].t);
    for (let k = 0; k < 2; k++) stopHours.add(slots[Math.floor((0.2 + k * 0.45 + rand() * 0.1) * slots.length)].t);
    const mine = [];
    // An earlier gripper slowdown, fixed on a weekday morning `at` days before the end (the first slot from 08:00).
    const fixAt = R.gripFix ? slots.find(x => x.t >= end - R.gripFix.at * DAY && x.h >= 8 && x.h < 14)?.t : null;
    // That finding is one of the demo's finished examples: the cell lead confirmed it and the plant manager approved the repair the
    // working day before. Roles, never names.
    if (fixAt) {
      const seen = slots.filter(x => x.h === 9 && x.t < fixAt - 12 * HOUR).at(-1).t + 40 * 60, id = findingId(R.serial, 'Grip time', seen), day = id.split(':').at(-1), text = textFor('Grip time');
      const name = F.settings.robots?.[R.serial]?.name || R.serial, demo = true, task = `demo-task-${R.serial}-${day}`;
      said.push({ id, robot: R.serial, check: 'Grip time', from: seen, answer: 'right', by: 'Cell lead', at: seen, demo });
      work.push({ id: task, title: `${text.title}, ${name}`, action: text.next, href: `#/finding/${encodeURIComponent(id)}`, source: 'person', by: 'Plant manager', at: seen + 95 * 60, state: 'done', owner: 'Maintenance',
        due: new Date(fixAt * 1000).toISOString().slice(0, 10), issue: `${R.serial}:Grip time`, closedBy: 'Maintenance', closedAt: fixAt, unchecked: true, demo });
      fixes.push({ id: `demo-fix-${R.serial}-${day}`, key: `r:${R.serial}`, serial: R.serial, checks: ['Grip time'], l: 'act', what: 'Replaced a part',
        note: R.gripFix.note, by: 'Maintenance', at: fixAt, labourH: R.gripFix.labourH, partsEur: R.gripFix.partsEur, task, demo });
    }
    // The program loaded: two part programs swapped each week, and, on the robot whose stops start in the last week,
    // a revised program loaded at the start of that week (the stops follow the change).
    const slug = (F.settings.robots?.[R.serial]?.name || R.model).replace(/^[^:]*:\s*/, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
    let prevProg;
    for (const { t, h, night, wd } of slots) {
      const weeksIn = (t - start) / WEEK, lastDays = (end - t) / DAY;
      // Lunch at 12:00 loses a block of time, the way real cells stop for a break; the other day hours run a little
      // fuller, so the week's share of time producing stays where it was.
      let share = (R.share ? R.share[0] + rand() * (R.share[1] - R.share[0]) : 0.86 + rand() * 0.11) * (h === 12 ? 0.65 : night ? 0.92 : 1.015);
      share = Math.min(0.995, share);
      // The week before last lost most of Tuesday and Wednesday to a material shortage (the lines waited for stock), so
      // the scorecard has a real change to show: last week against the one before is better, and the daily lines dip.
      if (lastDays > 7 && lastDays <= 14 && !night && (wd === 'Tue' || wd === 'Wed')) share *= 0.62;
      const slow = R.vacuum && rand() < 0.15 ? 1.09 : 1;            // Cell 3: a worn fixture makes some hours slow
      // An earlier slowdown: grips take longer and missed grips are retried, up to 6% slower cycles at its worst.
      const ramp = fixAt && t < fixAt && lastDays <= R.gripFix.from ? Math.min(1, (R.gripFix.from - lastDays) / (R.gripFix.from - R.gripFix.at)) : 0;
      const cs = R.cycle * (1 + (rand() - 0.5) * 0.03) * slow * (1 + 0.06 * ramp);
      const n = Math.max(1, Math.floor(HOUR * share / cs)), draws = R.slowsAgain ? n : Math.max(1, Math.floor(HOUR * share / (cs / (1 + 0.06 * ramp))));
      const wear = R.wear ? 1 + R.wear * Math.max(0, weeksIn - 0.4) : 1;
      const cycles = [];
      for (let i = 0; i < draws; i++) {   // as many draws as at its normal pace, so this story moves no other number of the demo
        const sec = cs * (1 + (rand() - 0.5) * 0.02), c = [r3(t + i * cs + 5), r3(sec), ...R.amps.map((a, j) => r3(a * (j === 1 ? wear : 1) * (1 + (rand() - 0.5) * 0.04)))];
        if (i >= n) continue;
        cycles.push(c);
        if (R.partsLog && t >= end - 3 * DAY) {                          // the parts log covers Cell 3's last 3 days
          const id = `DP-${new Date((t + i * cs) * 1000).toISOString().slice(2, 10).replace(/-/g, '')}-${String(parts.length + 1).padStart(5, '0')}`;
          parts.push([id, 'Cell 3', new Date((t + i * cs + 5) * 1000).toISOString(), new Date((t + i * cs + 5 + sec) * 1000).toISOString()]);
          const fail = rand() < (slow > 1 ? 0.12 : 0.006);
          quality.push([id, fail ? 'fail' : 'pass', fail ? ['Burr on edge', 'Burr on edge', 'Scratch', 'Dimension out'][Math.floor(rand() * 4)] : '']);
        }
      }
      const stops = [], programStops = [];
      if (stopHours.has(t)) {
        const s = t + Math.floor(HOUR * (0.3 + rand() * 0.4));
        const kind = R.safeguard && t >= end - WEEK ? 'Safeguard stop' : R.collisions && t >= end - WEEK ? 'Protective stop' : R.night && rand() < 0.5 ? 'Program stopped' : 'Protective stop';
        (kind === 'Program stopped' ? programStops : stops).push(kind === 'Program stopped' ? s : { at: s, kind });
        if (kind === 'Program stopped') share *= 0.9;
        events.push(stopWindow(R, robot, s, kind, rand, R.collisions && t >= end - WEEK));
      }
      // Power while moving follows the joints' current above idle: a wearing shoulder draws more, so the arm uses more.
      const amps = R.amps.reduce((x, y) => x + y, 0), pull = (amps + R.amps[1] * (wear - 1)) / amps;
      const [wOn, wIdle] = [R.watts[1] + (R.watts[0] - R.watts[1]) * pull, R.watts[1]];
      const vary = R.slowsAgain ? rand : own;
      const grips = R.grip ? cycles.map(() => r3((0.21 + 0.15 * ramp + (R.slowsAgain && lastDays < 8 ? 0.13 * (8 - lastDays) / 8 : 0)) * (1 + (vary() - 0.5) * 0.08))) : null;
      const vac = R.vacuum ? cycles.map(() => r3(0.8 - 0.03 * weeksIn / weeks - (R.vacDrop || 0) * weeksIn / weeks + (rand() - 0.5) * 0.02)) : null;
      const heat = R.hot ? R.hot * weeksIn / weeks * (h >= 14 && h < 22 ? 1 : 0.55) : 0;
      const hot = [33, 36 + (R.wear ? 6 * weeksIn / weeks : 0) + heat, 35, 32, 31, 30].map(v => r3(v + (night ? -2 : 0) + rand() * 2));
      const summary = { v: 1, from: t, to: t + HOUR - 0.1, minutes: 60, samples: 18000, poweredMinutes: 60, productiveShare: r3(share), stops, programStops,
        maxTemperature: hot, payloadKg: R.payload, energyWh: r3(share * wOn + (1 - share) * wIdle), idleWh: r3((1 - share) * wIdle),
        ...(grips && { grips }), ...(vac && { vacuum: vac }), cycles };
      const offline = R.vacuum && Math.abs(t - (end - 2 * DAY - 5 * HOUR)) < 1 ? 25 : 0;
      const prog = `${slug}_${Math.floor((t - start) / WEEK) % 2 ? 'B' : 'A'}${(R.collisions || R.safeguard) && t >= end - WEEK ? '_rev2' : ''}.urp`;
      const programs = { loaded: prog, changes: prevProg && prevProg !== prog ? [[t + 120, prog]] : [] };
      prevProg = prog;
      mine.push({ v: 1, robot, programs, periodFrom: new Date(t * 1000).toISOString(), periodTo: new Date((t + HOUR) * 1000).toISOString(),
        summary, findings: [], agent: { offlineMinutes: offline } });
    }
    // What the agent would have flagged each hour, against its first 3 days.
    const t0 = Date.parse(mine[0].periodFrom) / 1000;
    const base = mergeSummaries(mine.filter(h => Date.parse(h.periodFrom) / 1000 < t0 + 3 * DAY).map(h => fromWire(h.summary)));
    for (const h of mine) if (Date.parse(h.periodFrom) / 1000 >= t0 + 3 * DAY) h.findings = findings(base, fromWire(h.summary));
    hours.push(...mine);
  }
  events.forEach((e, i) => { e.id = factory === 'shop' ? `demo-${i}` : `${factory}-${i}`; });
  const machines = F.machines.flatMap(M => machineHours(M, { start, end, weeks, at }));
  const csv = rows => rows.map(r => r.map(v => /[",]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v).join(',')).join('\n') + '\n';
  const counts = F.settings.line?.at(-1) || ROBOTS.at(-1).serial;   // the robot whose cycles are finished parts
  const fleet = F.fleet ? { robots: F.fleet, ...fleetHours(F.fleet, { start, end, at }) } : null;
  return {
    name: F.name, factory: factory in FACTORIES ? factory : 'shop', settings: { ...F.settings, jobs: demoJobs(hours.filter(h => h.robot.serial === counts), { now: Math.max(...hours.map(h => Date.parse(h.periodTo) / 1000)), cfg: siteSettings(F.settings), partsPerCycle: F.settings.partsPerCycle || 1, robot: counts }) }, hours, events, machines, fleet,
    partsCsv: csv([['part_id', 'cell', 'start', 'end'], ...parts]), qualityCsv: csv([['part_id', 'result', 'reason'], ...quality]), fixes, work, findings: said,
    repairs: F.repairs ? Object.fromEntries(Object.entries(F.repairs).map(([k, list]) => [k, list.map(({ daysIn, ...x }) => ({ date: new Date((start + daysIn * DAY) * 1000).toISOString().slice(0, 10), ...x }))]))
      : { [ROBOTS[1].serial]: [{ date: new Date((start + 9 * DAY) * 1000).toISOString().slice(0, 10), what: 'Annual service: brakes tested, firmware updated to 5.15', by: 'Integrator' }] },
  };
}

// What someone did in the demo (kept in their browser) with the demo's own examples: those follow the day the demo is
// opened, so last week's make room for today's, and one someone changed today stays changed.
export function withExamples(kept, examples = []) {
  if (!kept) return examples;
  return [...kept.filter(x => !(x.demo || /^demo-/.test(x.id)) || examples.some(e => e.id === x.id)), ...examples.filter(e => !kept.some(x => x.id === e.id))];
}

// 60 s before the stop and 40 s after, 5 readings a second, with joint angles so the stop can be replayed in 3D.
function stopWindow(R, robot, at, kind, rand, collision) {
  const home = [0.2, -1.4, 1.6, -1.8, -1.57, 0.2], amp = [0.9, 0.35, 0.5, 0.4, 0.05, 0.9];
  const back = kind === 'Program stopped' ? 25 + rand() * 10 : 12 + rand() * 20;
  const samples = [];
  let frozen = null;
  for (let k = -300; k <= 200; k++) {
    const t = at + k / 5, stopped = t >= at && t < at + back;
    const ph = 2 * Math.PI * (t - at) / R.cycle;
    const q = stopped ? (frozen ??= home.map((h, j) => r3(h + amp[j] * Math.sin(ph + j)))) : home.map((h, j) => r3(h + amp[j] * Math.sin(ph + j)));
    const qd = stopped ? [0, 0, 0, 0, 0, 0] : amp.map((a, j) => r3(a * Math.cos(ph + j) * 2 * Math.PI / R.cycle));
    const jump = collision && t >= at - 1.5 && t < at ? 2.3 : 1;
    const guard = kind === 'Safeguard stop', slowed = guard && t >= at - 1.8 && t < at;
    const current = R.amps.map((a, j) => stopped ? r3(a * 0.3) : r3(a * (1 + (R.ampVar ?? 0.3) * Math.sin(ph + j)) * (j === 2 ? jump : 1) * (1 + (rand() - 0.5) * 0.05)));
    samples.push({ timestamp: r3(t), robot_mode: 7, safety_mode: stopped && kind !== 'Program stopped' ? (guard ? 5 : 3) : 1, runtime_state: stopped ? 1 : 2,
      speed_scaling: slowed ? 0.3 : 1, actual_q: q, actual_qd: qd, actual_current: current, joint_temperatures: [33, 38, 36, 32, 31, 30] });
  }
  return { v: 1, robot, at, kind, samples };
}

// One summary an hour for a machine that isn't a robot arm, on its line's schedule (weekdays, and nights if it runs
// them). Its story: a signal drifting (drift: share of change by the end, `late`: only in the last two weeks), alarms
// ([code, text, chance an hour, how many times more often in the last week]), and time blocked or waiting for parts.
function machineHours(M, { start, end, weeks, at }) {
  const rand = rng([...M.id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7));
  const machine = { id: M.id, kind: M.kind, name: M.name, model: M.model };
  const out = [];
  for (let t = start; t < end; t += HOUR) {
    const { wd, h } = at(t), night = h >= 22 || h < 6;
    if (night ? !(M.night && (h >= 22 ? !['Fri', 'Sat'].includes(wd) : !['Sat', 'Sun'].includes(wd))) : wd === 'Sat' || wd === 'Sun') continue;
    const weeksIn = (t - start) / WEEK, lastWeek = t >= end - WEEK;
    const alarms = [];
    for (const [code, text, p, more = 1] of M.alarms ?? []) if (rand() < p * (lastWeek ? more : 1))
      alarms.push({ at: r3(t + rand() * HOUR), code, text, seconds: Math.round(60 + rand() * 240) });
    const alarmMin = alarms.reduce((n, a) => n + a.seconds / 60, 0);
    const blocked = 60 * ((M.blocked ?? 0) + (M.blockedLate && lastWeek ? M.blockedLate * (h >= 14 && h < 22 ? 1.4 : 0.6) : 0)) * (0.7 + rand() * 0.6);
    const starved = 60 * (M.starved ?? 0) * (0.7 + rand() * 0.6);
    const running = Math.max(0, Math.min(60 - alarmMin - blocked - starved, 60 * M.share * (0.95 + rand() * 0.08) * (h === 12 ? 0.9 : 1)));
    const idle = Math.max(0, 60 - running - alarmMin - blocked - starved);
    const signals = {};
    for (const [k, v] of Object.entries(M.signals)) {
      const d = M.drift?.[k] ?? 0, span = M.late ? Math.max(0, (t - (end - 2 * WEEK)) / (2 * WEEK)) : weeksIn / weeks;
      signals[k] = r3(v * (1 + d * span) * (1 + (rand() - 0.5) * 0.04));
    }
    out.push({ v: 1, machine, periodFrom: new Date(t * 1000).toISOString(), periodTo: new Date((t + HOUR) * 1000).toISOString(),
      summary: { minutes: 60, states: { running: r3(running), idle: r3(idle), alarm: r3(alarmMin), blocked: r3(blocked), starved: r3(starved), off: 0 },
        cycles: Math.floor(running * 60 / M.cycle), alarms, signals } });
  }
  return out;
}

// ---- Example factory notes ----------------------------------------------------------------------------------------
// A goal, a known problem and a decision for each demo, so the Factory notes panel, the goal line in the shift brief,
// an "Already known" job and a decision in answers can all be seen without typing. Every one is marked source 'demo'
// and shown as an example. Written by roles, never by named people. Times are days before `end` (seconds); review
// dates are days from `end`, so one decision in the packing demo is always due to be looked at again.
const DEMO_FACTS = {
  shop: [
    { kind: 'goal', subject: 'site', metric: 'oee', target: 0.7, per: 'week', text: 'Keep the shop at 70% OEE or better', by: 'Plant manager', ago: 20 },
    { kind: 'problem', subject: 'robot:20225300417', text: 'Safety stops when the pallet from the saw arrives late and the cell waits in the guard', by: 'Cell lead', ago: 3 },
    { kind: 'decision', subject: 'robot:20235300101', text: 'Cell 1 keeps its current gripper fingers', why: 'The new set is on order and fitting it needs a half-day stop', until: 30, by: 'Maintenance', ago: 9 },
  ],
  packing: [
    { kind: 'goal', subject: 'site', metric: 'availability', target: 0.9, per: 'week', text: 'Both lines up 90% of planned time', by: 'Plant manager', ago: 25 },
    { kind: 'problem', subject: 'robot:20245300511', text: 'Vacuum cups wear quickly on the glossy cartons', by: 'Line A lead', ago: 4 },
    { kind: 'decision', subject: 'robot:20245300512', text: 'The palletiser runs at reduced speed on hot afternoons', why: 'Its shoulder runs hot when the hall is above 28 °C', until: -3, by: 'Maintenance', ago: 16 },
  ],
  welding: [
    { kind: 'goal', subject: 'site', metric: 'failures', target: 10, per: 'week', text: 'Fewer than 10 stops a week across the shop', by: 'Shop manager', ago: 18 },
    { kind: 'problem', subject: 'robot:20225300723', text: 'Safety stops when operators step in to clear spatter from the fixture', by: 'Weld lead', ago: 2 },
    { kind: 'decision', subject: 'site', text: 'Small parts run on the day shift only', why: 'Night shift has no one trained to change the torch tips', until: 45, by: 'Shop manager', ago: 12 },
  ],
  mixed: [
    { kind: 'goal', subject: 'line:Assembly 2', metric: 'availability', target: 0.9, per: 'week', text: 'Assembly 2 up 90% of planned time', by: 'Plant manager', ago: 21 },
    { kind: 'problem', subject: 'robot:AMR-008', text: 'Battery runs low before the end of the late shift', by: 'Dispatch lead', ago: 5 },
    { kind: 'decision', subject: 'site', text: 'Mobile robots charge in the break, not between runs', why: 'Charging between runs left Assembly 2 waiting for parts', until: 20, by: 'Plant manager', ago: 10 },
  ],
};
export function demoFacts(factory = 'shop', end = Date.now() / 1000) {
  const day = 86400, iso = s => new Date(s * 1000).toISOString().slice(0, 10);
  return (DEMO_FACTS[factory] || []).map(({ ago, until, ...n }, k) => ({
    id: `demo-fact-${factory}-${k}`, ...n, at: Math.floor(end - ago * day), source: 'demo',
    ...(n.kind === 'problem' ? { status: 'open' } : {}), ...(n.kind === 'decision' ? { until: iso(end + until * day) } : {}) }));
}
