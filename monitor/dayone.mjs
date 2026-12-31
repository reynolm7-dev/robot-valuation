// The day 1 email of a trial (docs/customer-success.md, offer/trial-emails.md), filled from the robot's own data.
// Health checks start on day 3, so day 1 carries the trial: one honest summary of the first full shift and one
// sentence on the most surprising number. Every number comes from the hourly summaries; nothing is guessed. A site that
// hasn't typed its shifts has no plan, so its email counts clock hours and asks for the shift times. Fields
// the data can't give (the contact's name, who gets alerts, a call slot) stay as [brackets] for the sender to fill.

import { tally, headline } from './scorecard.mjs';
import { localHour, shiftAt, plannedAt, shiftsFor } from './shifts.mjs';

const HOUR = 3600, DAY = 86400;
const t = h => Date.parse(h.periodFrom) / 1000;
const median = xs => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const hh = h => `${String(h % 24).padStart(2, '0')}:00`;
const h1 = v => (Math.round(v * 10) / 10).toLocaleString('en-IE');
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

// The first full shift after monitoring began, or with no shifts set the first full day, or failing both the hours so
// far. Returns { from, to, label, kind } with from/to in seconds, or null with no data.
export function firstWindow(hours, cfg, now) {
  if (!hours.length) return null;
  const t0 = Math.ceil(Math.min(...hours.map(t)) / HOUR) * HOUR, tz = cfg.timezone;
  const day = x => new Date(x * 1000).toLocaleDateString('en-IE', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '');
  if (cfg.raw?.shifts?.length) {
    for (let h = t0; h < now; h += HOUR) {
      const at = shiftAt(h, cfg); if (!at || at.worked === false) continue;
      const s = cfg.shifts[at.shift]; if (localHour(h, tz).hour !== s.from) continue;
      const len = ((s.to - s.from) + 24) % 24 || 24;
      if (h + len * HOUR <= now) return { from: h, to: h + len * HOUR, kind: 'shift', label: `${s.name} shift on ${day(h)}, ${hh(s.from)} to ${hh(s.to)}` };
    }
  }
  for (let h = t0; h < now; h += HOUR) {
    if (localHour(h, tz).hour !== 0) continue;
    let e = h + HOUR; while (localHour(e, tz).hour !== 0) e += HOUR;
    if (e <= now) return { from: h, to: e, kind: 'day', label: `${day(h)}, midnight to midnight` };
    break;
  }
  const n = Math.max(1, Math.floor((now - t0) / HOUR));
  return { from: t0, to: t0 + n * HOUR, kind: 'hours', label: `first ${plural(n, 'hour')}, from ${hh(localHour(t0, tz).hour)} on ${day(t0)}` };
}

// What the window holds, from the canonical tally plus the per-hour detail the email needs.
export function dayOneFacts(hours, cfg, win, partsPerCycle = cfg.partsPerCycle || 1) {
  const inWin = hours.filter(h => t(h) >= win.from && t(h) < win.to);
  const x = tally([{ hours }], { from: win.from, to: win.to, cfg, partsPerCycle }), hd = headline(x);
  const stops = inWin.flatMap(h => h.summary?.stops || []), programStops = inWin.reduce((n, h) => n + (h.summary?.programStops?.length || 0), 0);
  const kinds = new Map(); for (const s of stops) kinds.set(s.kind, (kinds.get(s.kind) || 0) + 1);
  const cycles = inWin.flatMap(h => (h.summary?.cycles || []).map(c => Array.isArray(c) ? c[1] : c.seconds));
  const byHour = new Map(inWin.map(h => [Math.floor(t(h) / HOUR) * HOUR, h.summary]));
  const run = s => s ? (s.productiveShare || 0) * (s.poweredMinutes || 0) / 60 : 0, plan = cfg.noShifts ? null : shiftsFor(hours, cfg);
  const slots = []; for (let h = win.from; h < win.to; h += HOUR) {
    const at = shiftAt(h, cfg), name = at ? cfg.shifts[at.shift].name : null;
    slots.push({ at: h, read: !!byHour.get(h), run: run(byHour.get(h)), planned: !!plan && plannedAt(h, plan), unattended: !!name && cfg.unattended.has(name), shift: name });
  }
  const un = slots.filter(s => s.unattended && s.planned && s.read), staffed = slots.filter(s => !s.unattended && s.planned && s.read);
  const sum = xs => xs.reduce((a, s) => a + s.run, 0);
  return {
    plannedHours: plan ? x.plannedHours : null, unreadHours: plan ? x.unreadHours : 0, producingHours: plan ? x.runningPlannedHours : x.runningHours, uptime: plan ? hd.uptime : null, runningHours: x.runningHours,
    clockHours: Math.round((win.to - win.from) / HOUR), noPlan: !plan,
    cycles: x.cycles, parts: cfg.partsPerCycle > 1 ? x.parts : null, medianCycle: median(cycles), target: cfg.target,
    stops: stops.length, stopKinds: [...kinds], stopTimes: stops.map(s => s.at), programStops,
    unattended: un.length ? { hours: un.length, producing: sum(un), shifts: [...new Set(un.map(s => s.shift))] } : null,
    staffed: staffed.length ? { hours: staffed.length, producing: sum(staffed) } : null,
    slots,
  };
}

// The one sentence on the most surprising number. Rules in order; the first that holds wins.
export function surprise(f, tz) {
  if (f.unattended && f.staffed && f.unattended.hours >= 2) {
    const u = f.unattended.producing / f.unattended.hours, s = f.staffed.producing / f.staffed.hours;
    if (s - u >= 0.2) return `With no one on the floor (${f.unattended.shifts.join(' and ')} shift${f.unattended.shifts.length > 1 ? 's' : ''}), it was producing for ${Math.round(u * 100)}% of the time, against ${Math.round(s * 100)}% on staffed shifts.`;
    if (u - s >= 0.1) return `It did better with no one on the floor: ${Math.round(u * 100)}% of the ${f.unattended.shifts.join(' and ')} shift${f.unattended.shifts.length > 1 ? 's' : ''} producing, against ${Math.round(s * 100)}% on staffed shifts.`;
  }
  if (f.stops >= 3) {
    const hrs = f.stopTimes.map(x => localHour(x, tz).hour);
    let best = null; for (let a = 0; a < 24; a++) { const n = hrs.filter(h => h === a || h === (a + 1) % 24).length; if (!best || n > best.n) best = { a, n }; }
    if (best.n >= 3 && best.n / f.stops >= 0.6) return `${best.n === f.stops ? `All ${f.stops}` : `${best.n} of its ${f.stops}`} ${best.n === f.stops ? 'of its ' : ''}safety stops came between ${hh(best.a)} and ${hh(best.a + 2)}.`;
  }
  if (f.programStops >= 6 && f.runningHours > 0) {
    const every = Math.round(f.runningHours * 60 / f.programStops);
    return `The program stopped ${f.programStops} times, about once every ${plural(Math.max(1, every), 'minute')} it was producing.`;
  }
  let run = null, cur = null;
  for (const s of f.slots) { if (s.read && (s.planned || f.noPlan) && s.run < 0.1) { cur = cur ? { ...cur, n: cur.n + 1 } : { at: s.at, n: 1 }; if (!run || cur.n > run.n) run = cur; } else cur = null; }
  if (run && run.n >= 2) return `It stood still for ${run.n} ${f.noPlan ? '' : 'planned '}hours in a row, from ${hh(localHour(run.at, tz).hour)} to ${hh(localHour(run.at, tz).hour + run.n)}.${f.noPlan ? ' If that is outside your shifts, send me your shift times and Halberd will count only those hours.' : ''}`;
  if (f.target && f.medianCycle) {
    const d = f.medianCycle / f.target - 1;
    if (Math.abs(d) >= 0.1) return `Its middle cycle took ${h1(f.medianCycle)} seconds, ${Math.round(Math.abs(d) * 100)}% ${d > 0 ? 'slower' : 'faster'} than your target of ${h1(f.target)}.`;
  }
  if (f.uptime != null) return `It was producing for ${Math.round(f.uptime * 100)}% of its planned hours.`;
  return `It made ${f.cycles.toLocaleString('en-IE')} cycles in the ${h1(f.runningHours)} hours it was producing.`;
}

// The email. robot: { name, model, serial }. opts: firstName, alertsTo, callSlot, link (all optional; missing ones
// stay as [brackets]). now: seconds.
export function dayOneEmail({ robot, hours, cfg, now, firstName, alertsTo, callSlot, link }) {
  const win = firstWindow(hours, cfg, now); if (!win) return null;
  const f = dayOneFacts(hours, cfg, win), tz = cfg.timezone;
  const t0 = Math.min(...hours.map(t));
  const day = x => new Date(x * 1000).toLocaleDateString('en-IE', { timeZone: tz, weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '');
  const time = x => new Date(x * 1000).toLocaleTimeString('en-IE', { timeZone: tz, hour: '2-digit', minute: '2-digit' });
  const b = (v, ph) => v ? v : `[${ph}]`;
  const what = win.kind === 'shift' ? 'shift' : win.kind === 'day' ? 'day' : 'hours';
  const stopLine = f.stops || f.programStops
    ? `${f.stops ? f.stopKinds.map(([k, n]) => plural(n, k.toLowerCase())).join(', ') : 'no safety stops'}${f.programStops ? `, and the program stopped ${f.programStops === 1 ? 'once' : `${f.programStops} times`}` : ''}`
    : 'none';
  const lines = [
    f.plannedHours ? `- Producing: ${h1(f.producingHours)} of ${plural(f.plannedHours, 'planned hour')} (${Math.round((f.uptime || 0) * 100)}%)` : f.noPlan ? `- Producing: ${h1(f.producingHours)} of ${win.kind === 'hours' ? `the ${plural(f.clockHours, 'hour')} read so far` : plural(f.clockHours, 'hour')}` : `- Producing: ${h1(f.runningHours)} hours`,
    f.unreadHours ? `- No readings: ${plural(f.unreadHours, 'planned hour')}, left out of the figure above` : null,
    `- Cycles: ${f.cycles.toLocaleString('en-IE')}${f.parts != null ? ` (${f.parts.toLocaleString('en-IE')} parts)` : ''}`,
    `- Stops: ${stopLine}`,
    f.medianCycle ? `- Cycle time: ${h1(f.medianCycle)} seconds in the middle of the range${f.target ? ` (your target is ${h1(f.target)})` : ''}` : null,
    f.unattended ? `- No one on the floor: ${h1(f.unattended.producing)} of ${plural(f.unattended.hours, 'hour')} producing on the ${f.unattended.shifts.join(' and ')} shift${f.unattended.shifts.length > 1 ? 's' : ''}` : null,
  ].filter(Boolean);
  const sentence = surprise(f, tz), id = [robot.model, robot.serial && `serial ${robot.serial}`].filter(Boolean).join(', ');
  const subject = `${robot.name}: its first ${what === 'hours' ? 'hours' : what} on Halberd`;
  const text = [
    `Hi ${b(firstName, 'first name')},`, '',
    `Halberd has been reading ${robot.name}${id ? ` (${id})` : ''} since ${time(t0)} on ${day(t0)}.`, '',
    `Here's its ${win.kind === 'hours' ? win.label : `first full ${what}, ${win.kind === 'shift' ? 'the ' : ''}${win.label}`}:`, '',
    ...lines, '',
    sentence, '',
    'What happens next:', '',
    `- ${day(t0 + 3 * DAY)}: Halberd will have learned what normal looks like for this robot, and the health checks start. If something turns to Act now, ${b(alertsTo, 'who gets alerts')} get an email within the hour.`,
    `- ${day(t0 + 7 * DAY)}: your first weekly report, and a 15-minute call to go through it. Does ${b(callSlot, 'day and time')} suit you?`, '',
    `The report is here: ${b(link, 'link')}. If you'd like to stop the trial at any time, reply and I'll switch it off the same day.`, '',
    '[Name]',
  ].join('\n');
  return { subject, text, facts: f, surprise: sentence, window: win };
}
