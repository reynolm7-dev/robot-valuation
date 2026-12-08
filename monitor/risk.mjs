// F18 risk score: the chance a robot stops without warning in the next 3 months. Internal only until the Guarantee
// plan exists. Pure functions.
// Until there is a year of fleet data, the weights below are a starting guess, not fitted. calibrate() measures how
// good the score is once real outcomes are known (from the findings log), and fitWeights() refits them.
import { LIMITS } from './rules.mjs';

// Each feature is scaled to roughly 0 (fine) to 1 (at its Act now limit).
export function features({ trend, now, ageYears = null }) {
  const clamp = v => Math.max(0, Math.min(1.5, v));
  const wearing = trend?.joints?.filter(j => j.weeksLeft != null) ?? [];
  const minWeeks = wearing.length ? Math.min(...wearing.map(j => j.weeksLeft)) : null;
  const perHour = now?.poweredMinutes ? now.stops.length / (now.poweredMinutes / 60) : 0;
  const hottest = now?.maxTemperature ? Math.max(...now.maxTemperature) : 30;
  return {
    wear: minWeeks == null ? 0 : clamp(1 - minWeeks / 13),                 // 13 weeks = the 3-month horizon
    currentRise: clamp(Math.max(0, ...(trend?.joints ?? []).map(j => j.riseNow ?? 0)) / LIMITS.currentRise[1]),
    stops: clamp(perHour / LIMITS.stopsPerHour[1]),
    heat: clamp((hottest - 40) / (LIMITS.temperatureC[1] - 40)),
    age: ageYears == null ? 0.3 : clamp(ageYears / 10),
  };
}

export const WEIGHTS = { bias: -3.0, wear: 2.5, currentRise: 1.5, stops: 1.0, heat: 1.0, age: 0.8 };
const sigmoid = z => 1 / (1 + Math.exp(-z));

export function riskScore(f, w = WEIGHTS) {
  const z = w.bias + Object.keys(f).reduce((t, k) => t + (w[k] ?? 0) * f[k], 0);
  const p = sigmoid(z);
  const top = Object.entries(f).map(([k, v]) => [k, (w[k] ?? 0) * v]).sort((a, b) => b[1] - a[1]).filter(([, v]) => v > 0.2).map(([k]) => k);
  return { p, band: p >= 0.3 ? 'high' : p >= 0.1 ? 'medium' : 'low', drivers: top };
}

// history: [{ features, stopped (true if it stopped without warning within 3 months) }].
// Brier score: mean squared error of the probabilities (0 is perfect, 0.25 is a coin toss).
export function calibrate(history, w = WEIGHTS) {
  if (!history.length) return null;
  const scored = history.map(h => ({ p: riskScore(h.features, w).p, y: h.stopped ? 1 : 0 }));
  const brier = scored.reduce((t, s) => t + (s.p - s.y) ** 2, 0) / scored.length;
  const base = scored.reduce((t, s) => t + s.y, 0) / scored.length;
  const high = scored.filter(s => s.p >= 0.3);
  return { robots: scored.length, stopped: scored.filter(s => s.y).length, brier, brierIfConstant: base * (1 - base),
    highBandHitRate: high.length ? high.filter(s => s.y).length / high.length : null };
}

// Logistic regression by gradient descent, starting from the current weights. Needs at least 50 robots with 5 stops.
export function fitWeights(history, { steps = 3000, rate = 0.1, l2 = 0.01 } = {}) {
  if (history.length < 50 || history.filter(h => h.stopped).length < 5) return null;
  const w = { ...WEIGHTS }, keys = Object.keys(history[0].features);
  for (let i = 0; i < steps; i++) {
    const g = Object.fromEntries(['bias', ...keys].map(k => [k, 0]));
    for (const h of history) {
      const err = riskScore(h.features, w).p - (h.stopped ? 1 : 0);
      g.bias += err;
      for (const k of keys) g[k] += err * h.features[k];
    }
    w.bias -= rate * g.bias / history.length;
    for (const k of keys) w[k] -= rate * (g[k] / history.length + l2 * w[k]);
  }
  return w;
}
