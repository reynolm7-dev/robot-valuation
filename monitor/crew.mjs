// app engine
// Who is trained and here on a day, for the plan. Apart from people.mjs, which every page's first load carries: only Planning needs this.
import { coverage } from './people.mjs';
import { able, needAt } from './eligible.mjs';

export const isAway = (p, on) => (p.away || []).some(a => a.from <= on && on <= a.to);

// Whether somebody who has the skill at a station is here on a day. why, when nobody is: 'unknown' (nobody is listed there at all), 'nobody'
// (listed, but nobody has this skill), 'ended' (the training has run out), 'away', 'shift' (they work other shifts) or 'allowed' (the machine asks for proof or a
// permission, and nobody known to have it is here). on '' asks only whether anybody is listed. shift: the name of one, or null.
// crew: { needs, proofs, permits } (eligible.mjs); unread: what people have is not shown to whoever asks, so it goes by the training alone and the caller says so.
export function onShift({ people = [], asset, skill, on, shift = null, crew = null }) {
  if (on && crew && !crew.unread && needAt(crew.needs, asset, skill)) {
    const a = able({ people, ...crew }, { station: asset, work: skill, on, shift }), who = [...a.who, ...(a.who.length ? a.other : [])];
    return { who, why: who.length ? null : a.away.length && !a.other.length ? 'away' : 'allowed' };
  }
  const at = people.flatMap(p => (p.skills || []).filter(s => s.asset === asset).map(s => ({ p, s }))); if (!at.length) return { who: [], why: 'unknown' };
  const can = at.filter(x => x.s.can.includes(skill)), now = can.filter(x => !x.s.until || x.s.until >= on), here = now.filter(x => !(x.p.last && x.p.last < on) && !isAway(x.p, on)), who = here.filter(x => !shift || !x.p.shifts?.length || x.p.shifts.some(s => s.toLowerCase() === shift.toLowerCase())).map(x => x.p);
  return { who, why: who.length ? null : !can.length ? 'nobody' : here.length ? 'shift' : now.length ? 'away' : 'ended' };
}

// Who may run an order on a day: everyone who can run every one of its stations then, with the first of their dates that ends. Training past its date
// does not count, and a station nobody is listed on is not known, which counts as nobody. on: 'YYYY-MM-DD'.
//   { who: [{ name, until }], gaps: [{ station, why: 'unknown' | 'nobody' | 'ended' | 'away', until? (the last day someone could) }] }
// Both empty: each station has somebody, but nobody runs them all.
export function runners({ people = [], stations = [], on }) {
  const at = [...new Set(stations)], gaps = [], can = at.map(asset => { const row = coverage({ people, assets: [{ id: asset }], today: on })[0], run = row.by.run.filter(x => !isAway(people.find(p => p.id === x.id), on));
    return { ...row, gone: row.by.run.length > 0 && !run.length, by: { ...row.by, run } }; });
  for (const row of can) if (!row.by.run.length) {
    const was = people.flatMap(p => p.skills || []).filter(s => s.asset === row.asset.id && s.can.includes('run') && s.until).map(s => s.until).sort().at(-1);
    gaps.push({ station: row.asset.id, why: !row.listed ? 'unknown' : row.gone ? 'away' : was ? 'ended' : 'nobody', ...(was && !row.gone && { until: was }) });
  }
  const who = gaps.length || !at.length ? [] : can[0].by.run.filter(p => can.every(r => r.by.run.some(x => x.id === p.id)))
    .map(p => ({ name: p.name, until: can.flatMap(r => r.by.run.filter(x => x.id === p.id && x.until).map(x => x.until)).sort()[0] || null }));
  return { who, gaps };
}
