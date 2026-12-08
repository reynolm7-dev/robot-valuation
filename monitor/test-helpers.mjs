// Shared by the tests: summaries in upload form, without a robot.
const AMPS = [0.5, 3.5, 2.4, 0.4, 0.02, 0.03];
// One hour of 60 cycles of 30 s, with the shoulder's current multiplied by `k`.
export const hour = (t, k = 1, seconds = 30) => ({ periodFrom: new Date(t * 1000).toISOString(), summary: { v: 1, from: t, to: t + 3600, minutes: 60,
  samples: 36000, poweredMinutes: 60, productiveShare: 1, stops: [], programStops: [], maxTemperature: [30, 30, 30, 30, 30, 30], payloadKg: 1,
  cycles: Array.from({ length: 60 }, (_, i) => [t + i * seconds, seconds, ...AMPS.map((a, j) => j === 1 ? a * k : a)]) } });
