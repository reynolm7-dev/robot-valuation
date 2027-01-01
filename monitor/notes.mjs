// Notes from the floor: what people on the site know about a robot ("squeals before the gripper fails"), pinned with
// the signals from around that moment, so the note and the data can be read together. When the same robot gets notes
// with the same check flagged, Halberd offers to make it a rule. Pure functions, no I/O: the app runs this in the
// browser and the weekly report reads notes from the site settings.
//   note: { id, subject: 'robot:<serial>' | 'machine:<id>', text, by, at (unix s), signals }
import { fromWire, mergeSummaries, findings, highest } from './rules.mjs';

const DAY = 86400, HOUR = 3600;
const t = h => Date.parse(h.periodFrom) / 1000;
const median = a => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : null; };

// The signals around a moment: the last 2 hours with data at or before `at` (within 6 hours of it), against the
// robot's own normal. null when there's no data from around then.
export function noteSignals(hours, at, { baselineDays = 3 } = {}) {
  const all = hours.filter(h => h.summary?.samples > 0).sort((a, b) => t(a) - t(b));
  if (!all.length) return null;
  const near = all.filter(h => t(h) <= at && t(h) > at - 6 * HOUR).slice(-2);
  if (!near.length) return null;
  const baseEnd = t(all[0]) + baselineDays * DAY;
  const base = mergeSummaries(all.filter(h => t(h) < baseEnd).map(h => fromWire(h.summary)));
  const now = mergeSummaries(near.map(h => fromWire(h.summary)));
  const found = t(near[0]) >= baseEnd ? findings(base, now) : [];
  const r1 = v => v == null ? null : Math.round(v * 10) / 10;
  return {
    from: t(near[0]), to: t(near.at(-1)) + HOUR,
    flagged: found.filter(f => f.level !== 'ok').map(f => ({ check: f.check, level: f.level })),
    cycle: r1(now.cycleSeconds), gripMs: now.grips?.length ? Math.round(median(now.grips) * 1000) : null,
    stops: now.stops.length, hottest: r1(highest(now.maxTemperature)),
  };
}

// The signals in a few words: "Grip time at Watch; cycle 62.4 s, grip 310 ms, hottest joint 38.2 °C".
export function signalsLine(s) {
  if (!s) return 'No robot data from around then';
  const lv = { watch: 'Watch', act: 'Act now' };
  const flags = s.flagged.length ? s.flagged.map(f => `${f.check} at ${lv[f.level]}`).join(', ') : 'Nothing flagged';
  const vals = [s.cycle != null && `cycle ${s.cycle} s`, s.gripMs != null && `grip ${s.gripMs} ms`, s.stops ? `${s.stops} stop${s.stops === 1 ? '' : 's'}` : null,
    s.hottest != null && `hottest joint ${s.hottest} °C`].filter(Boolean);
  return `${flags}; ${vals.join(', ')}`;
}

// Notes matching a search: every word must appear in the text, who wrote it or what was flagged.
export function searchNotes(notes, q = '', nameOf = () => '') {
  const words = String(q).toLowerCase().split(/\s+/).filter(Boolean);
  return notes.filter(n => { const hay = `${n.text} ${n.by} ${nameOf(n.subject)} ${(n.signals?.flagged || []).map(f => f.check).join(' ')}`.toLowerCase();
    return words.every(w => hay.includes(w)); }).sort((a, b) => b.at - a.at);
}

// A check as the rule builder names it: each joint's own current is "Joint current".
const pick = check => / joint current$/.test(check) ? 'Joint current' : check;
// Notes on the same robot with the same check flagged (at least `min`), that no rule covers yet, newest first:
// [{ serial, check, level, notes }]. level is the lowest level among them, so the rule catches each case.
export function ruleSuggestions(notes, rules = [], { min = 2 } = {}) {
  const groups = new Map();
  for (const n of notes) {
    if (!n.subject?.startsWith('robot:')) continue;
    const serial = n.subject.slice(6);
    for (const f of n.signals?.flagged || []) {
      const k = `${serial}|${pick(f.check)}`;
      if (!groups.has(k)) groups.set(k, { serial, check: pick(f.check), level: f.level, notes: [] });
      const g = groups.get(k); if (!g.notes.includes(n)) g.notes.push(n);
      if (f.level === 'watch') g.level = 'watch';
    }
  }
  const covered = g => rules.some(r => r.when?.type === 'check' && (r.when.check === g.check || r.when.check === 'Any check') && (!r.if?.robots?.length || r.if.robots.includes(g.serial))
    && (r.when.level === 'watch' || r.when.level === g.level));
  return [...groups.values()].filter(g => g.notes.length >= min && !covered(g))
    .map(g => ({ ...g, notes: g.notes.sort((a, b) => b.at - a.at) })).sort((a, b) => b.notes[0].at - a.notes[0].at);
}

// The rule a suggestion makes: a to-do and a timeline note when that check reaches the level on that robot, named
// after the newest note so the to-do says what people know.
export function suggestedRule(s, id) {
  const text = s.notes[0].text.replace(/\s+/g, ' ').trim();
  return { id, name: text.length > 60 ? `${text.slice(0, 57)}…` : text, on: true, when: { type: 'check', check: s.check, level: s.level }, if: { robots: [s.serial] }, then: [{ type: 'todo' }, { type: 'note' }] };
}

// The weekly report's section: this robot's notes in the week, with the signals pinned to each.
export function renderNotes(notes, serial, start, end, tz = 'Europe/Dublin') {
  const mine = notes.filter(n => n.subject === `robot:${serial}` && n.at >= start && n.at < end).sort((a, b) => a.at - b.at);
  if (!mine.length) return '';
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const when = at => new Date(at * 1000).toLocaleString('en-IE', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).replace(',', '');
  return `<h2>Notes from the floor</h2>
<p class="muted">What people on the site noted about this robot this week, with what Halberd measured around then.</p>
<ul>${mine.map(n => `<li><b>${esc(n.text)}</b> <span class="muted">${esc(n.by)}, ${esc(when(n.at))}. ${esc(signalsLine(n.signals))}.</span></li>`).join('')}</ul>`;
}
