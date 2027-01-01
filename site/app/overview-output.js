// Output by day on Site's Overview: one bar a day against a normal day (or the lines' target), over 7, 14 or 28 days. One day is always
// picked, and what it made and what happened then stand beside the chart, so nothing is only in a tooltip. Loaded when it is first on the screen.
import { esc, num, pc } from './command.js';

const SPANS = [7, 14, 28], view = { span: 7, day: null };
// The axis ends on a round number, so its half is one people can read too.
const nice = v => { const e = 10 ** Math.floor(Math.log10(Math.max(1, v))), m = v / e; return Math.max(2, (m <= 1 ? 1 : m <= 1.2 ? 1.2 : m <= 1.6 ? 1.6 : m <= 2 ? 2 : m <= 3 ? 3 : m <= 4 ? 4 : m <= 5 ? 5 : m <= 6 ? 6 : m <= 8 ? 8 : 10) * e); };

// D: the days as command.js daily() has them over the longest span; near: the same over the 14 days the page's own figure uses. since: the
// first reading held, as days before it are not the site's. A site with no line targets is set against one normal day, and it is that one
// on every span, so a choice of span never moves the line.
export function outputDays(D, near, { lines, read, since }) {
  const normal = lines ? null : near.all.find(d => d.target > 0)?.target || 0;
  const days = D.all.map(d => ({ a: d.a, b: d.b, partial: !!d.partial, out: d.out, target: lines ? d.target : d.target > 0 || d.out > 0 ? normal : 0, ran: d.sched > 0 && (lines || d.target > 0 || d.out > 0), read: read(d.a, d.b) }));
  return days.filter(d => d.b > since);
}
// What was made in these days against what those days would normally make: the sum the figure at the top of the page is.
export const against = days => { const on = days.filter(d => d.ran), t = on.reduce((n, d) => n + d.target, 0); return { out: on.reduce((n, d) => n + d.out, 0), share: t ? on.reduce((n, d) => n + d.out, 0) / t : null }; };
const than = (share, name) => { const p = Math.round((share - 1) * 100); return p ? `${num(Math.abs(p))}% ${p > 0 ? 'above' : 'below'} ${name}` : `the same as ${name}`; };

// x: { days, unit, lines, tz, log }
export function outputInto(el, x) {
  const fmt = (t, o) => new Date((t + 43200) * 1000).toLocaleDateString('en-IE', { timeZone: x.tz, ...o }).replace(',', '');
  const name = x.lines ? 'target' : 'a normal day', days = x.days.slice(-view.span), sum = against(days), top = nice(Math.max(...days.map(d => Math.max(d.out, d.target)), 1));
  if (days.length < 2) { el.innerHTML = '<h2>Output by day</h2><p class="small muted">A chart of each day shows here from the second day of readings.</p>'; return; }
  let at = days.findIndex(d => d.a === view.day); if (at < 0) at = days.length - 1;
  const every = days.length > 16 ? 7 : days.length > 8 ? 2 : 1, few = days.length <= 8;
  const says = d => !d.read ? 'No readings came in.' : !d.ran ? 'Not a working day.' : `${num(d.out)} ${x.unit}${d.partial ? ' so far' : ''}${d.target ? d.partial ? `. ${x.lines ? 'The target' : 'A normal full day'} is ${num(d.target)}` : `, ${than(d.out / d.target, name)}` : ''}.`;
  const long = d => fmt(d.a, { weekday: 'long', day: 'numeric', month: 'long' });
  const note = d => { const on = x.log.filter(e => e.at >= d.a && e.at < d.b && e.kind !== 'comment'), rank = { act: 0, watch: 1 }, list = [...on].sort((p, q) => (rank[p.tone] ?? 2) - (rank[q.tone] ?? 2) || p.at - q.at).slice(0, 3).sort((p, q) => p.at - q.at);
    return `<h3>${esc(long(d))}</h3><p>${esc(says(d))}</p>${list.length ? `<ul>${list.map(e => `<li><span class="small muted">${esc(new Date(e.at * 1000).toLocaleTimeString('en-IE', { timeZone: x.tz, hour: '2-digit', minute: '2-digit' }))}</span><span>${esc(e.title)}${e.where ? `<span class="small muted">${esc(e.where)}</span>` : ''}</span></li>`).join('')}</ul>${on.length > list.length ? `<p class="small"><a href="#/timeline">${num(on.length - list.length)} more on the timeline</a></p>` : ''}` : '<p class="small muted">Nothing was logged that day.</p>'}`; };
  const pct = v => `${Math.min(100, v / top * 100).toFixed(2)}%`;
  el.innerHTML = `<div class="oohead"><h2>Output by day</h2><div class="seg" role="group" aria-label="How many days">${SPANS.map(n => `<button type="button" data-span="${n}" aria-pressed="${n === view.span}"${n > SPANS[0] && x.days.length <= SPANS[SPANS.indexOf(n) - 1] ? ' disabled' : ''}>${n} days</button>`).join('')}</div></div>
<p class="oosum"><b>${num(sum.out)}</b> ${esc(x.unit)}${sum.share == null ? '. A normal day is not known yet.' : `, ${pc(sum.share)} of ${x.lines ? 'target' : 'normal'}.`}</p>
<div class="oorow"><div class="oochart"><div class="ooplot"><div class="oogrid" aria-hidden="true">${[1, 0.5, 0].map(k => `<span style="bottom:${k * 100}%"><i>${num(top * k)}</i></span>`).join('')}</div>
<div class="oobars" id="ooBars" role="slider" tabindex="0" aria-label="Output by day. Arrow keys choose a day" aria-valuemin="1" aria-valuemax="${days.length}">${days.map((d, i) => `<span class="ooday${d.partial ? ' part' : ''}" data-i="${i}">${d.ran && d.read ? `<i class="oobar" style="height:${pct(d.out)}"></i>` : ''}${d.target ? `<i class="oonorm" style="bottom:${pct(d.target)}"></i>` : ''}</span>`).join('')}</div></div>
<div class="oodays${few ? ' few' : ''}" aria-hidden="true">${days.map((d, i) => `<span>${(days.length - 1 - i) % every ? '' : `<i>${esc(few ? fmt(d.a, { weekday: 'short', day: 'numeric' }) : fmt(d.a, { day: 'numeric', month: 'short' }))}</i>`}</span>`).join('')}</div>
<p class="ookey small muted"><span><i class="oobar"></i>${esc(x.unit[0].toUpperCase() + x.unit.slice(1))}</span>${days.some(d => d.target) ? `<span><i class="oonorm"></i>${x.lines ? 'Target' : 'A normal day'}</span>` : ''}${days.some(d => d.partial) ? '<span><i class="oobar part"></i>Day not finished</span>' : ''}</p></div>
<div class="ooday-says" id="ooSays"></div></div>
<table class="vh"><caption>Output by day</caption><thead><tr><th scope="col">Day</th><th scope="col">Output</th></tr></thead><tbody>${days.map(d => `<tr><td>${esc(long(d))}</td><td>${esc(says(d))}</td></tr>`).join('')}</tbody></table>`;
  const bars = el.querySelector('#ooBars'), cols = [...bars.children];
  const show = i => { at = Math.max(0, Math.min(days.length - 1, i)); cols.forEach((c, k) => c.classList.toggle('on', k === at));
    bars.setAttribute('aria-valuenow', at + 1); bars.setAttribute('aria-valuetext', `${long(days[at])}. ${says(days[at])}`); el.querySelector('#ooSays').innerHTML = note(days[at]); };
  const keep = i => { show(i); view.day = at === days.length - 1 ? null : days[at].a; }, kept = () => { const i = days.findIndex(d => d.a === view.day); return i < 0 ? days.length - 1 : i; };
  show(at);
  // Pointing looks at a day. A press keeps it, so the mouse can cross the other bars on its way to what is beside the chart.
  const under = e => { const r = bars.getBoundingClientRect(); return Math.max(0, Math.min(days.length - 1, Math.floor((e.clientX - r.left) / r.width * days.length))); };
  bars.onpointermove = e => { const i = under(e); if (e.pointerType !== 'mouse') { if (e.buttons) keep(i); } else if (i !== at) show(i); };
  bars.onpointerdown = e => keep(under(e));
  bars.onpointerleave = () => show(kept());
  bars.onkeydown = e => { const to = { ArrowLeft: at - 1, ArrowDown: at - 1, ArrowRight: at + 1, ArrowUp: at + 1, Home: 0, End: days.length - 1 }[e.key]; if (to == null) return; e.preventDefault(); keep(to); };
  el.querySelectorAll('[data-span]').forEach(b => b.onclick = () => { view.span = +b.dataset.span; view.day = null; outputInto(el, x); el.querySelector(`[data-span="${view.span}"]`).focus({ preventScroll: true }); });
}
