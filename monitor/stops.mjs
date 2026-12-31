// F2: what happened just before each stop, from the stop windows the agent keeps (event-*.json). Pure functions.
// Signs it looks for, in the 2 seconds before the stop, against the rest of the window before it:
//   a joint's current jumping (a collision, a jam or a heavy part), speed turned down, the arm still moving, a hot joint.
import { JOINTS } from './rules.mjs';

const PLAYING = 2, NORMAL = 1;
const median = a => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : null; };

export function stopStory(e) {
  const s = e.samples ?? [];
  const before = s.filter(x => x.timestamp < e.at), after = s.filter(x => x.timestamp >= e.at);
  const back = after.find(x => x.timestamp > e.at + 0.5 && x.runtime_state === PLAYING && x.safety_mode === NORMAL);
  const seconds = back ? back.timestamp - e.at : null;
  const last2 = before.filter(x => x.timestamp >= e.at - 2), earlier = before.filter(x => x.timestamp < e.at - 2);
  const signs = [];
  if (last2.length && earlier.length >= 5 && last2[0].actual_current) {
    let worst = null;
    JOINTS.forEach((name, j) => {
      const normal = median(earlier.map(x => Math.abs(x.actual_current[j])));
      const peak = Math.max(...last2.map(x => Math.abs(x.actual_current[j])));
      if (normal >= 0.2 && peak / normal >= 1.5 && (!worst || peak / normal > worst.ratio)) worst = { name, peak, ratio: peak / normal };
    });
    if (worst) signs.push({ kind: 'current', joint: worst.name, text: `${worst.name} joint current jumped to ${worst.peak.toFixed(1)} A, ${worst.ratio.toFixed(1)} times normal: likely a collision, a jam or a part heavier than usual` });
  }
  const minSpeed = Math.min(...last2.map(x => x.speed_scaling ?? 1));
  if (minSpeed < 0.5) signs.push({ kind: 'speed', text: `speed was down to ${Math.round(minSpeed * 100)}% (someone near the cell, or the speed slider)` });
  if (last2.at(-1)?.actual_qd?.some(v => Math.abs(v) > 0.05)) signs.push({ kind: 'moving', text: 'the arm was moving when it stopped' });
  const hot = Math.max(...before.flatMap(x => x.joint_temperatures ?? []));
  if (hot >= 60) signs.push({ kind: 'hot', text: `a joint was at ${hot.toFixed(0)} °C` });
  const summary = signs.length ? signs.map(x => x.text).join('; ')
    : /program/i.test(e.kind) ? 'No signs of a fault: stopped from the teach pendant or by the program itself' : 'No clear sign in the readings before it';
  return { at: e.at, kind: e.kind, seconds, signs, summary };
}

// Groups the week's stops by cause, so repeats stand out. A current jump counts per joint: four jumps on the elbow are
// one cause, a jump on the elbow and one on the wrist are two.
export function repeatedCauses(stories) {
  const counts = new Map();
  for (const s of stories) for (const x of s.signs.length ? s.signs : [{ kind: 'none' }]) {
    const key = `${s.kind}|${x.kind}|${x.joint ?? ''}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts.entries()].filter(([, n]) => n >= 3).map(([k, n]) => { const [kind, sign, joint] = k.split('|'); return { kind, sign, n, ...(joint ? { joint } : {}) }; });
}

// After the stop a cause was noted for: how many stops followed, and how many showed the same sign (the repeated cause,
// or the noted stop's own first sign when nothing repeats).
export function sinceFix(stories, noted, top = null) {
  const after = stories.filter(s => s.at > noted.at);
  const sign = top ? { kind: top.sign, joint: top.joint } : noted.signs?.[0] ? { kind: noted.signs[0].kind, joint: noted.signs[0].joint } : null;
  const same = sign ? after.filter(s => s.signs.some(x => x.kind === sign.kind && (sign.joint == null || x.joint === sign.joint))).length : 0;
  return { after: after.length, same };
}

// The stops that share the main repeated cause (the same one the Safety stops finding names), with what that cause is.
// null when no cause repeats. Used to ask what fixing it would give back.
export function repeatedStops(stories) {
  const rep = repeatedCauses(stories).filter(r => r.sign !== 'none' && r.sign !== 'moving');
  if (!rep.length) return null;
  const top = rep.find(r => r.sign === 'current') ?? rep[0];
  const match = stories.filter(s => s.kind === top.kind && s.signs.some(x => x.kind === top.sign && (top.joint == null || x.joint === top.joint)));
  return { cause: top.sign === 'current' ? `the ${top.joint.toLowerCase()} current jumps` : SIGN[top.sign], stops: match };
}

// The weekly Safety stops finding, raised when the stop windows show one cause repeating. The hourly rule only sees a
// count, and four stops in a week is a low rate an hour; the same current jump before three of them is not chance.
// A repeated current jump is Act now (a collision or a jam keeps happening); any other repeated cause is Watch.
// causes: notes people wrote for stops ({ [id]: { text, at } }). The newest one for this week's stops is quoted, so the
// team sees the stops were looked at; the level stays as the data says until the stops stop.
export function stopsFinding(finding, stories, causes = {}) {
  const rep = repeatedCauses(stories).filter(r => r.sign !== 'none' && r.sign !== 'moving');
  if (!rep.length || !finding) return finding;
  const top = rep.find(r => r.sign === 'current') ?? rep[0];
  const level = top.sign === 'current' ? 'act' : finding.level === 'act' ? 'act' : 'watch';
  const which = top.n === stories.length ? 'each one' : `${top.n} of them`;
  const cause = top.sign === 'current' ? `a current jump on the ${top.joint.toLowerCase()} before ${which}` : `${SIGN[top.sign]} before ${which}`;
  // The cause noted for the latest stop that has one is quoted; the stops after that stop show whether the fix held.
  const noted = stories.filter(s => s.id != null && causes[s.id]?.text).sort((a, b) => b.at - a.at);
  const since = noted.length ? sinceFix(stories, noted[0], top) : null;
  const advice = noted.length
    ? `Cause noted for ${noted.length === stories.length ? (stories.length === 1 ? 'it' : 'all of them') : `${noted.length} of them`}: ${causes[noted[0].id].text.replace(/\.$/, '')}. ${since.same ? `${since.same} more with the same sign since, so the fix hasn't held yet.` : 'None with the same sign since.'}`
    : top.sign === 'current' ? 'Likely a collision or a jam that keeps happening: find the cause once.' : 'Find the cause once.';
  return { ...finding, level, cause: { sign: top.sign, ...(top.joint ? { joint: top.joint } : {}) }, detail: `${finding.detail}, with ${cause}. ${advice}`, ...(noted.length ? { causeNoted: true } : {}) };
}

// How serious a week of stops on one robot is: by their number, or by the robot's own Safety stops check where that is worse,
// because one cause that keeps coming back matters at fewer stops. null when neither has anything to say.
export function stopsLevel(n, finding = null) {
  const count = n >= 5 ? 'act' : n >= 3 ? 'watch' : null, check = ['watch', 'act'].includes(finding?.level) ? finding.level : null;
  return count === 'act' || check === 'act' ? 'act' : count || check;
}

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const SIGN = { current: 'a current jump', speed: 'speed turned down', moving: 'stopping mid-move', hot: 'a hot joint', none: 'no clear sign' };
const len = s => s == null ? 'over a minute' : s < 60 ? `${Math.round(s)} s` : `${(s / 60).toFixed(1)} min`;

// One sentence per kind of stop that repeats, naming every sign seen before it: "Repeated: 4 protective stops this
// week, with a current jump on the elbow and stopping mid-move before them. Worth finding the cause once."
export function repeatedLines(stories) {
  const byKind = new Map();
  for (const r of repeatedCauses(stories)) { if (!byKind.has(r.kind)) byKind.set(r.kind, []); byKind.get(r.kind).push(r); }
  return [...byKind].map(([kind, list]) => {
    const n = Math.max(...list.map(r => r.n));
    const signs = list.map(r => r.sign === 'current' && r.joint ? `a current jump on the ${r.joint.toLowerCase()}` : SIGN[r.sign]);
    const named = signs.length > 1 ? `${signs.slice(0, -1).join(', ')} and ${signs.at(-1)}` : signs[0];
    return `<b>Repeated:</b> ${n} ${esc(kind.toLowerCase())}s this week, with ${esc(named)} before them. Worth finding the cause once.`;
  });
}

// causes: notes people wrote once they found why a stop happened, keyed by the stop's id ({ text, at }).
export function renderStops(stories, timezone = 'Europe/Dublin', causes = {}) {
  if (!stories.length) return '<h2>Stops this week</h2>\n<p>None recorded.</p>';
  const when = t => new Date(t * 1000).toLocaleString('en-IE', { timeZone: timezone, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).replace(',', '');
  return `<h2>Stops this week</h2>
${repeatedLines(stories).map(t => `<p>${t}</p>`).join('\n')}
${(() => { const cause = s => (s.id != null && causes[s.id]?.text) || ''; const any = stories.some(cause);
  return `<div class="tablewrap"><table><tr><th>When</th><th>What</th><th>Back producing after</th><th>Just before it</th>${any ? '<th>Cause found</th>' : ''}</tr>
${stories.map(s => `<tr><td class="num">${esc(when(s.at))}</td><td>${esc(s.kind)}</td><td class="num">${len(s.seconds)}</td><td>${esc(s.summary)}</td>${any ? `<td>${esc(cause(s)) || 'Not yet'}</td>` : ''}</tr>`).join('\n')}`; })()}
</table></div>`;
}

// Stops on each date of the 7 x 24 hours up to `end` (seconds), which is what "the last 7 days" means everywhere else, so
// the days add up to the count beside them. Unless the data ends at midnight that is 8 dates, the first and last of them
// part days. `dayStart` gives the start of a moment's date in the factory's own time zone.
// hours: the robot's hourly readings, when the caller has them: a day none came for has n null, not known.
export function stopDays(stops, end, dayStart, hours = null) {
  const from = end - 7 * 86400, days = [];
  for (let t = dayStart(from); t < end; t = dayStart(t + 36 * 3600)) days.push({ t, n: 0 });   // 36 hours on is the next date, however long the day
  for (const s of stops) if (s.at >= from && s.at < end) days.findLast(d => d.t <= s.at).n++;
  if (hours) { const read = new Set(hours.map(h => dayStart(Date.parse(h.periodFrom) / 1000))); for (const d of days) if (!d.n && !read.has(d.t)) d.n = null; }
  return days;
}
