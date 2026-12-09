// A simulated factory for the website's demo: three robots tending machines on one line, six weeks of hourly
// summaries ending now, stop windows, a parts log and inspection results. Deterministic (the same `now` gives the same
// data) and pure, so the app can build it in the browser and the tests can check every feature finds what it should:
//   Cell 1 (UR10e, lathe): runs a lights-out night shift; its gripper is slowing down this last week.
//   Cell 2 (UR10e, mill): the shoulder joint's current rises about 3% a week (wear), and it holds the line up.
//   Cell 3 (UR5e, deburr and pack): repeated protective stops with an elbow current jump; slow hours make more rejects.
import { findings, fromWire, mergeSummaries } from './rules.mjs';

const HOUR = 3600, DAY = 86400, WEEK = 7 * DAY;
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; }; }
const r3 = v => Math.round(v * 1000) / 1000;

export const DEMO_SETTINGS = {
  timezone: 'Europe/Dublin',
  shifts: [{ name: 'Early', from: '06:00', to: '14:00' }, { name: 'Late', from: '14:00', to: '22:00' }, { name: 'Night', from: '22:00', to: '06:00' }],
  unattended: ['Night'], targetCycleSeconds: null, partsPerCycle: 1, priceEurPerKwh: 0.28, eurPerPart: 3.5, hoursPerWeek: 80,
  spares: [{ joint: 'Shoulder', part: 'UR10e size 4 joint (shoulder), exchange unit', leadTimeWeeks: 4, priceEur: 3400 }],
  robots: { '20235300101': { name: 'Cell 1: lathe tending' }, '20235300102': { name: 'Cell 2: mill tending' }, '20225300417': { name: 'Cell 3: deburr and pack' } },
  line: ['20235300101', '20235300102', '20225300417'],
};

const ROBOTS = [
  { serial: '20235300101', model: 'UR10e', cycle: 62, night: true, payload: 4.2, amps: [1.1, 5.2, 3.6, 0.8, 0.25, 0.2], watts: [310, 95], grip: true },
  { serial: '20235300102', model: 'UR10e', cycle: 88, payload: 6.5, amps: [1.3, 6.1, 4.0, 0.9, 0.3, 0.2], watts: [330, 95], wear: 0.03, share: [0.9, 0.98] },
  { serial: '20225300417', model: 'UR5e', cycle: 41, payload: 1.2, amps: [0.5, 3.4, 2.3, 0.4, 0.1, 0.08], watts: [170, 70], vacuum: true, collisions: true },
];

// now: seconds. Returns { name, settings, hours, events, partsCsv, qualityCsv, repairs }.
export function demoSite({ now = Date.now() / 1000, weeks = 6 } = {}) {
  const end = Math.floor(now / HOUR) * HOUR, start = end - weeks * WEEK;
  const local = new Intl.DateTimeFormat('en-GB', { timeZone: DEMO_SETTINGS.timezone, hourCycle: 'h23', weekday: 'short', hour: '2-digit' });
  const at = t => { const p = Object.fromEntries(local.formatToParts(new Date(t * 1000)).map(x => [x.type, x.value])); return { wd: p.weekday, h: +p.hour }; };
  const hours = [], events = [], parts = [], quality = [];
  for (const R of ROBOTS) {
    const rand = rng(+R.serial.slice(-5));
    const robot = { model: R.model, serial: R.serial, software: 'PolyScope 5.15' };
    // The hours this robot runs: weekdays on Early and Late, and Cell 1 also on weeknights.
    const slots = [];
    for (let t = start; t < end; t += HOUR) {
      const { wd, h } = at(t);
      const night = h >= 22 || h < 6;
      const ok = night ? R.night && (h >= 22 ? !['Fri', 'Sat'].includes(wd) : !['Sat', 'Sun'].includes(wd)) : wd !== 'Sat' && wd !== 'Sun';
      if (ok) slots.push({ t, h, night });
    }
    // Stops: Cell 3 has four protective stops with a current jump in its last week; the others have a couple.
    const stopHours = new Set();
    const lastWeek = slots.filter(x => x.t >= end - WEEK && !x.night);
    if (R.collisions) for (let k = 0; k < 4; k++) stopHours.add(lastWeek[Math.floor((k + 0.2 + rand() * 0.6) * lastWeek.length / 4)].t);
    for (let k = 0; k < 2; k++) stopHours.add(slots[Math.floor((0.2 + k * 0.45 + rand() * 0.1) * slots.length)].t);
    const mine = [];
    for (const { t, h, night } of slots) {
      const weeksIn = (t - start) / WEEK, lastDays = (end - t) / DAY;
      let share = (R.share ? R.share[0] + rand() * (R.share[1] - R.share[0]) : 0.86 + rand() * 0.11) * (h === 12 ? 0.92 : 1) * (night ? 0.92 : 1);
      const slow = R.vacuum && rand() < 0.15 ? 1.09 : 1;            // Cell 3: a worn fixture makes some hours slow
      const cs = R.cycle * (1 + (rand() - 0.5) * 0.03) * slow;
      const n = Math.max(1, Math.floor(HOUR * share / cs));
      const wear = R.wear ? 1 + R.wear * Math.max(0, weeksIn - 0.4) : 1;
      const cycles = [];
      for (let i = 0; i < n; i++) {
        const sec = cs * (1 + (rand() - 0.5) * 0.02);
        cycles.push([r3(t + i * cs + 5), r3(sec), ...R.amps.map((a, j) => r3(a * (j === 1 ? wear : 1) * (1 + (rand() - 0.5) * 0.04)))]);
        if (R.vacuum && t >= end - 3 * DAY) {                          // the parts log covers Cell 3's last 3 days
          const id = `DP-${new Date((t + i * cs) * 1000).toISOString().slice(2, 10).replace(/-/g, '')}-${String(parts.length + 1).padStart(5, '0')}`;
          parts.push([id, 'Cell 3', new Date((t + i * cs + 5) * 1000).toISOString(), new Date((t + i * cs + 5 + sec) * 1000).toISOString()]);
          const fail = rand() < (slow > 1 ? 0.12 : 0.006);
          quality.push([id, fail ? 'fail' : 'pass', fail ? ['Burr on edge', 'Burr on edge', 'Scratch', 'Dimension out'][Math.floor(rand() * 4)] : '']);
        }
      }
      const stops = [], programStops = [];
      if (stopHours.has(t)) {
        const s = t + Math.floor(HOUR * (0.3 + rand() * 0.4));
        const kind = R.collisions && t >= end - WEEK ? 'Protective stop' : R.night && rand() < 0.5 ? 'Program stopped' : 'Protective stop';
        (kind === 'Program stopped' ? programStops : stops).push(kind === 'Program stopped' ? s : { at: s, kind });
        if (kind === 'Program stopped') share *= 0.9;
        events.push(stopWindow(R, robot, s, kind, rand, R.collisions && t >= end - WEEK));
      }
      // Power while moving follows the joints' current above idle: a wearing shoulder draws more, so the arm uses more.
      const amps = R.amps.reduce((x, y) => x + y, 0), pull = (amps + R.amps[1] * (wear - 1)) / amps;
      const [wOn, wIdle] = [R.watts[1] + (R.watts[0] - R.watts[1]) * pull, R.watts[1]];
      const grips = R.grip ? cycles.map(() => r3((0.21 + (lastDays < 8 ? 0.13 * (8 - lastDays) / 8 : 0)) * (1 + (rand() - 0.5) * 0.08))) : null;
      const vac = R.vacuum ? cycles.map(() => r3(0.8 - 0.03 * weeksIn / weeks + (rand() - 0.5) * 0.02)) : null;
      const hot = [33, 36 + (R.wear ? 6 * weeksIn / weeks : 0), 35, 32, 31, 30].map(v => r3(v + (night ? -2 : 0) + rand() * 2));
      const summary = { v: 1, from: t, to: t + HOUR - 0.1, minutes: 60, samples: 18000, poweredMinutes: 60, productiveShare: r3(share), stops, programStops,
        maxTemperature: hot, payloadKg: R.payload, energyWh: r3(share * wOn + (1 - share) * wIdle), idleWh: r3((1 - share) * wIdle),
        ...(grips && { grips }), ...(vac && { vacuum: vac }), cycles };
      const offline = R.vacuum && Math.abs(t - (end - 2 * DAY - 5 * HOUR)) < 1 ? 25 : 0;
      mine.push({ v: 1, robot, periodFrom: new Date(t * 1000).toISOString(), periodTo: new Date((t + HOUR) * 1000).toISOString(),
        summary, findings: [], agent: { offlineMinutes: offline } });
    }
    // What the agent would have flagged each hour, against its first 3 days.
    const t0 = Date.parse(mine[0].periodFrom) / 1000;
    const base = mergeSummaries(mine.filter(h => Date.parse(h.periodFrom) / 1000 < t0 + 3 * DAY).map(h => fromWire(h.summary)));
    for (const h of mine) if (Date.parse(h.periodFrom) / 1000 >= t0 + 3 * DAY) h.findings = findings(base, fromWire(h.summary));
    hours.push(...mine);
  }
  events.forEach((e, i) => { e.id = `demo-${i}`; });
  const csv = rows => rows.map(r => r.map(v => /[",]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v).join(',')).join('\n') + '\n';
  return {
    name: 'Demo factory (simulated data)', settings: DEMO_SETTINGS, hours, events,
    partsCsv: csv([['part_id', 'cell', 'start', 'end'], ...parts]), qualityCsv: csv([['part_id', 'result', 'reason'], ...quality]),
    repairs: { '20235300102': [{ date: new Date((start + 9 * DAY) * 1000).toISOString().slice(0, 10), what: 'Annual service: brakes tested, firmware updated to 5.15', by: 'Integrator' }] },
  };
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
    const current = R.amps.map((a, j) => stopped ? r3(a * 0.3) : r3(a * (1 + 0.3 * Math.sin(ph + j)) * (j === 2 ? jump : 1) * (1 + (rand() - 0.5) * 0.05)));
    samples.push({ timestamp: r3(t), robot_mode: 7, safety_mode: stopped && kind !== 'Program stopped' ? 3 : 1, runtime_state: stopped ? 1 : 2,
      speed_scaling: 1, actual_q: q, actual_qd: qd, actual_current: current, joint_temperatures: [33, 38, 36, 32, 31, 30] });
  }
  return { v: 1, robot, at, kind, samples };
}
