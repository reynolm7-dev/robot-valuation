// One person's saves, one after another. The site's settings are saved whole, so a save worked out while another is on its way
// would put back what that one changed. Pure functions, no I/O.

// Returns a function that runs what it is given once everything given before it has ended, well or badly. Its busy() says whether
// a save is waiting or running, and failed() how many have failed. counts: false for something in turn that saves nothing.
export function turns() {
  let last = Promise.resolve(), n = 0, bad = 0;
  const inTurn = (fn, counts = true) => { n += counts; const run = last.then(fn).finally(() => { n -= counts; }); last = run.catch(() => { bad += counts; }); return run; };
  inTurn.busy = () => n > 0; inTurn.failed = () => bad;
  return inTurn;
}

// Settings someone worked out (raw) from what stood then (was), on top of what stands now: a part they left alone is taken as it
// is now.
export function onto(raw, was, now) {
  if (was === now) return raw;
  const out = { ...raw }, alone = k => JSON.stringify(raw[k]) === JSON.stringify(was[k]);
  for (const k of Object.keys({ ...raw, ...now })) if (alone(k)) { if (k in now) out[k] = now[k]; else delete out[k]; }
  return out;
}
