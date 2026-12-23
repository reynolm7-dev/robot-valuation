// F3 wear trend and F9 spare parts forecast, from hourly summaries. Pure functions, no I/O.
// Wear trend: each joint's mean current while moving, one point a day (the median of that day's cycles), as a rise
// against the baseline. A straight line through those points gives the rise per week and the weeks left until the Act
// now limit (+30%). Shown only with 4 or more weeks of data and a steady job (median cycle time within 10% of the
// baseline), because a change of job changes the currents too.
// Spare parts: for each joint wearing towards Act now, the part to order and when, from site.json "spares"
// ([{ "joint": "Shoulder", "part": "...", "leadTimeWeeks": 4, "priceEur": 2400 }]). Halberd only drafts the order.
import { fromWire, JOINTS, LIMITS } from './rules.mjs';

const DAY = 86400, WEEK = 7 * DAY;
// A typed array sorts numbers without a comparator call per pair.
const median = a => { const s = Float64Array.from(a).sort(), m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : null; };

// Least squares through (x, y). Returns slope, intercept and r² (how well a straight line fits, 0 to 1).
export function fitLine(points) {
  const n = points.length;
  if (n < 2) return null;
  const mx = points.reduce((t, p) => t + p.x, 0) / n, my = points.reduce((t, p) => t + p.y, 0) / n;
  let sxx = 0, sxy = 0, syy = 0;
  for (const p of points) { sxx += (p.x - mx) ** 2; sxy += (p.x - mx) * (p.y - my); syy += (p.y - my) ** 2; }
  if (!sxx) return null;
  const slope = sxy / sxx;
  return { slope, intercept: my - slope * mx, r2: syy ? (sxy * sxy) / (sxx * syy) : 1 };
}

// hours: hourly summary files. base: the baseline summary (mergeSummaries of the baseline hours). end: seconds.
export function wearTrend(hours, base, end, { minWeeks = 4 } = {}) {
  const days = new Map();
  for (const h of hours) {
    if (!h.summary?.samples) continue;
    const t = Date.parse(h.periodFrom) / 1000;
    if (t >= end) continue;
    const d = Math.floor(t / DAY);
    if (!days.has(d)) days.set(d, []);
    days.get(d).push(...fromWire(h.summary).cycles);
  }
  const daily = [...days.entries()].filter(([, c]) => c.length >= 10).sort((a, b) => a[0] - b[0])
    .map(([d, cycles]) => ({ t: d * DAY, cycleSeconds: median(cycles.map(c => c.seconds)),
      current: JOINTS.map((_, j) => median(cycles.map(c => c.meanCurrent[j]).filter(v => v != null))) }));
  const spanWeeks = daily.length > 1 ? (daily.at(-1).t - daily[0].t) / WEEK : 0;
  const steady = base?.cycleSeconds ? daily.every(d => Math.abs(d.cycleSeconds / base.cycleSeconds - 1) <= 0.10) : false;
  const ready = spanWeeks >= minWeeks && daily.length >= 14 && steady;
  const [, act] = LIMITS.currentRise;
  const joints = JOINTS.map((name, j) => {
    const b = base?.meanCurrent?.[j];
    if (b == null || b < 0.05) return { name, joint: j, status: 'n/a' };
    const pts = daily.filter(d => d.current[j] != null).map(d => ({ x: (d.t - daily[0].t) / WEEK, y: d.current[j] / b - 1 }));
    const fit = fitLine(pts);
    if (!fit || !ready) return { name, joint: j, status: 'learning', points: pts };
    const nowX = (end - daily[0].t) / WEEK, nowRise = fit.intercept + fit.slope * nowX;
    // Under 1% a week, or a poor fit, counts as steady: day-to-day noise, not wear.
    const wearing = fit.slope >= 0.01 && fit.r2 >= 0.5;
    const weeksLeft = wearing ? Math.max(0, (act - nowRise) / fit.slope) : null;
    return { name, joint: j, status: wearing ? (nowRise >= act ? 'act' : 'wearing') : 'steady', risePerWeek: fit.slope,
      riseNow: nowRise, r2: fit.r2, weeksLeft, points: pts };
  });
  return { ready, steady, spanWeeks, days: daily.length, joints };
}

// Which parts to order, and by when. spares: from site.json. Parts with no entry are listed with "lead time unknown".
export function sparesForecast(trend, spares = [], { marginWeeks = 1 } = {}) {
  return trend.joints.filter(j => j.weeksLeft != null).map(j => {
    const s = spares.find(x => x.joint === j.name) ?? {};
    const lead = s.leadTimeWeeks ?? null;
    const orderInWeeks = lead == null ? null : Math.max(0, j.weeksLeft - lead - marginWeeks);
    return { joint: j.name, part: s.part ?? `${j.name} joint drive`, leadTimeWeeks: lead, priceEur: s.priceEur ?? null,
      weeksLeft: j.weeksLeft, orderInWeeks, urgent: orderInWeeks != null && orderInWeeks < 2 };
  }).sort((a, b) => a.weeksLeft - b.weeksLeft);
}

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// Rounded before the sign is chosen, so a rise of 0.3% reads 0%, not +0%.
const pct = x => { const n = Math.round(x * 100); return `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n)}%`; };
const weeks = w => w < 1 ? 'under a week' : `about ${Math.round(w)} week${Math.round(w) === 1 ? '' : 's'}`;

// The wear trend's contribution to a report's overall verdict, so the headline can't say "nothing needs
// attention" above a wearing joint or a spare that has to be ordered now. A spare due within a week is
// Act now (the order itself is the action); a wearing joint, or a spare due later, is Watch. Returns
// null when no joint is wearing.
export function wearVerdict(trend, spares = []) {
  const wearing = trend.joints.filter(j => j.weeksLeft != null).sort((a, b) => a.weeksLeft - b.weeksLeft);
  if (!wearing.length) return null;
  const j = wearing[0], s = spares.find(x => x.joint === j.name);
  const level = j.status === 'act' || (s?.orderInWeeks != null && s.orderInWeeks < 1) ? 'act' : 'watch';
  const wear = j.status === 'act'
    ? `${j.name} joint current is at the Act now limit (${pct(j.riseNow)} against the baseline)`
    : `${j.name} joint current is ${pct(j.riseNow)} against the baseline and wearing, ${weeks(j.weeksLeft)} from the Act now limit`;
  const order = !s ? '' : s.orderInWeeks == null ? '; check the spare part lead time'
    : s.orderInWeeks < 1 ? `; order the ${j.name.toLowerCase()} spare now (lead time ${s.leadTimeWeeks} week${s.leadTimeWeeks === 1 ? '' : 's'})`
    : `; order the ${j.name.toLowerCase()} spare within ${weeks(s.orderInWeeks).replace('about ', '')}`;
  return { level, text: `${wear}${order}.` };
}

export function renderWear(trend, spares) {
  if (!trend.ready) {
    const why = !trend.steady && trend.days ? 'the job changed (cycle time moved more than 10% from the baseline), so currents can\'t be compared over time'
      : `this needs at least 4 weeks of data with a steady job; so far there are ${trend.spanWeeks.toFixed(1)} weeks`;
    return `<h2>Wear trend</h2>\n<p class="muted">Not shown yet: ${why}.</p>`;
  }
  // Each joint's rise against the baseline as a bar on a scale to the Act now limit (+30%), with a mark at Watch (+15%).
  const lv = j => j.status === 'act' ? 'act' : j.weeksLeft != null ? 'watch' : 'ok';
  const row = j => `<li class="${lv(j)}"><span>${esc(j.name)}<span class="sub">${j.status === 'n/a' ? 'Too little current to compare' :
    j.status === 'steady' ? 'Steady' : j.status === 'act' ? '<span class="lvl act">At the Act now limit</span>' : `<b>${weeks(j.weeksLeft)} to Act now</b>`}</span></span>`
    + `<span class="bar"><i style="width:${Math.max(0, Math.min(100, (j.riseNow ?? 0) / 0.30 * 100)).toFixed(0)}%"></i><b style="left:50%"></b></span>`
    + `<span class="val">${j.riseNow != null ? pct(j.riseNow) : ''}<span class="sub">${j.risePerWeek != null ? `${pct(j.risePerWeek)} a week` : ''}</span></span></li>`;
  const order = spares.length ? `<h2>Spare parts to order</h2>
<div class="tiles">${spares.map(s => `<div class="tile ${s.orderInWeeks != null && s.orderInWeeks < 1 ? 'act' : 'watch'}"><span class="k">${esc(s.part)}</span>`
    + `<span class="v">${s.orderInWeeks == null ? 'Check lead time' : s.orderInWeeks < 1 ? 'Order now' : `Order within ${weeks(s.orderInWeeks).replace('about ', '')}`}</span>`
    + `<p>Wear left: ${weeks(s.weeksLeft)}. Lead time: ${s.leadTimeWeeks == null ? 'unknown, ask the supplier' : `${s.leadTimeWeeks} weeks`}.${s.priceEur ? ` About €${s.priceEur.toLocaleString('en-IE')}.` : ''}</p></div>`).join('')}</div>
<p class="muted">A draft for you or your integrator. Halberd never orders anything on your behalf.</p>` : '';
  return `<h2>Wear trend</h2>
<p>Each joint's current while moving, against the baseline, over ${trend.spanWeeks.toFixed(0)} weeks. A joint that works steadily harder is usually wearing.</p>
<ul class="bars" aria-label="Rise in each joint's current against the baseline">
${trend.joints.map(row).join('\n')}
</ul>
<p class="muted">The bar runs to the Act now limit (+30%); the mark is Watch (+15%). A straight line through one point a day. Joints rising under 1% a week, or not in a straight line, show as steady.</p>
${order}`;
}
