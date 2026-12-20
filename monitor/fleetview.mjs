// One view of every robot on a site, whatever it is: arms that Halberd measures, and humanoids and mobile robots
// (simulated in the demo, see fleet.mjs). Each row has the same fields, so the command centre can add them up,
// sort them and draw them the same way. The app builds the arms' rows from its own analysis; this module builds the
// fleet's rows and does the sums.
import { KINDS, KIND_PLURAL, fleetStats, fleetFindings, fleetNow, serviceDue } from './fleet.mjs';

const DAY = 86400;
// rows: { id, name, kind, maker, model, area, status, task, battery, sched, work, idle, charge, fault, maint,
//   availability, utilisation, done, failed, success, perHour, wh, health, level, findings, service, href, simulated }
export function fleetRows(fleet, { from, to }) {
  if (!fleet) return [];
  return fleet.robots.map(R => {
    const hs = fleet.hours.filter(x => x.id === R.id), upto = hs.filter(x => x.from < to);
    const s = fleetStats(hs, { from, to }), f = fleetFindings(R, upto), now = fleetNow(R, upto);
    return { id: R.id, name: R.id, kind: R.kind, maker: R.maker, model: R.model, area: now.area, home: R.area, status: now.status, task: now.task, battery: now.battery,
      sched: s.sched, work: s.work, idle: s.idle, charge: s.charge, fault: s.fault, maint: s.maint, availability: s.availability, utilisation: s.utilisation,
      done: s.done, failed: s.failed, fails: s.fails, success: s.success, perHour: s.perHour, wh: s.wh, distM: s.distM, slow: s.slow, estop: s.estop, zone: s.zone,
      health: f.health, level: f.level, findings: f.findings, service: upto.length ? serviceDue(R, upto) : null,
      href: `#/fleet/${encodeURIComponent(R.id)}`, simulated: true, taskName: R.task };
  });
}

// The sums for the command centre. Shares are weighted by scheduled minutes, so a robot that ran all week counts more
// than one that ran an hour.
export function fleetSummary(rows) {
  const w = (k, by = 'sched') => { const t = rows.reduce((n, r) => n + (r[k] != null && r[by] ? r[by] : 0), 0); return t ? rows.reduce((n, r) => n + (r[k] != null && r[by] ? r[k] * r[by] : 0), 0) / t : null; };
  const active = r => !['Offline', 'Fault', 'Stopped'].includes(r.status) && r.level !== 'act';
  const kinds = ['humanoid', 'amr', 'arm', 'machine'].map(kind => {
    const rs = rows.filter(r => r.kind === kind);
    return rs.length ? { kind, label: KIND_PLURAL[kind] || 'Machines', n: rs.length, active: rs.filter(active).length, working: rs.filter(r => r.status === 'Working').length, act: rs.filter(r => r.level === 'act').length, watch: rs.filter(r => r.level === 'watch').length } : null;
  }).filter(Boolean);
  const robots = rows.filter(r => r.kind !== 'machine');
  const done = robots.reduce((n, r) => n + (r.done || 0), 0), failed = robots.reduce((n, r) => n + (r.failed || 0), 0);
  return { total: robots.length, active: robots.filter(active).length, kinds, availability: w('availability'), utilisation: w('utilisation'),
    done, failed, success: done + failed ? done / (done + failed) : null,
    alerts: rows.flatMap(r => (r.findings || []).filter(f => f.level !== 'ok').map(f => ({ ...f, row: r })))
      .sort((a, b) => (a.level === 'act' ? 0 : 1) - (b.level === 'act' ? 0 : 1) || (a.check === 'Service' ? 1 : 0) - (b.check === 'Service' ? 1 : 0)) };
}

// Units out of each assembly line between from and to: the last step's tasks done, against its target an hour over
// the hours that step was scheduled.
export function lineOutput(fleet, lines = [], { from, to }) {
  if (!fleet) return [];
  return lines.map(L => {
    const s = fleetStats(fleet.hours.filter(x => x.id === L.last), { from, to });
    const target = Math.round(L.target * s.sched / 60);
    return { id: L.id, last: L.last, done: s.done, target, share: target ? s.done / target : null };
  });
}

// Every task of the fleet between from and to, newest first, with counts by robot and the most common failures.
export function taskLog(fleet, { from = -Infinity, to = Infinity, id = null } = {}) {
  const list = (fleet?.tasks || []).filter(t => t.at >= from && t.at < to && (!id || t.id === id));
  const reasons = {}; for (const t of list) if (!t.ok) reasons[t.reason] = (reasons[t.reason] || 0) + 1;
  // Repeated failures: the same robot failing the same way three or more times.
  const rep = {}; for (const t of list) if (!t.ok) { const k = `${t.id}|${t.reason}`; rep[k] = (rep[k] || 0) + 1; }
  return { list: list.slice().reverse(), done: list.filter(t => t.ok).length, failed: list.filter(t => !t.ok).length,
    reasons: Object.entries(reasons).sort((a, b) => b[1] - a[1]),
    repeated: Object.entries(rep).filter(([, n]) => n >= 3).map(([k, n]) => { const [id, reason] = k.split('|'); return { id, reason, n }; }).sort((a, b) => b.n - a.n),
    avgSec: list.length ? list.reduce((n, t) => n + t.sec, 0) / list.length : null };
}

export { KINDS, KIND_PLURAL, DAY };
