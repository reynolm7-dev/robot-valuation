// app engine
// The team and what each can do: a name or a role, and for each machine whether they run, set up or repair it, with the day
// that training runs out if it has one. Nothing more is kept about anyone: no scores, no ranking, no watching of their work.
// Pure functions, no I/O.
import { addDays, longDate } from './safetylog.mjs';

export const SKILLS = ['run', 'set up', 'repair'];
const SOON = 30, DATE = /^\d{4}-\d{2}-\d{2}$/;
const orList = w => w.length < 2 ? w.join('') : `${w.slice(0, -1).join(', ')} or ${w.at(-1)}`;

export function cleanPerson(f) {
  const name = String(f.name ?? '').trim().slice(0, 60);
  if (!name) throw new Error('Give a name or a role.');
  const skills = [];
  for (const s of f.skills || []) {
    const can = SKILLS.filter(k => (s.can || []).includes(k));
    if (!s.asset || !can.length) continue;
    const until = String(s.until ?? '').trim() || null;
    if (until && !/^\d{4}-\d{2}-\d{2}$/.test(until)) throw new Error('Give "until" as a date, or leave it empty.');
    skills.push({ asset: s.asset, can, until });
  }
  // Days away: dates only. Why is nobody's business here, and a stay that is over is not kept.
  const away = (f.away || []).filter(a => a.from || a.to).map(a => ({ from: String(a.from || '').trim(), to: String(a.to || '').trim() || String(a.from || '').trim() }));
  for (const a of away) if (!DATE.test(a.from) || !DATE.test(a.to) || a.to < a.from) throw new Error('Give the first and the last day away, in that order.');
  const still = away.filter(a => !f.today || a.to >= f.today).sort((a, b) => a.from < b.from ? -1 : 1);
  return { name, skills, ...(still.length && { away: still }) };
}
export const isAway = (p, on) => (p.away || []).some(a => a.from <= on && on <= a.to);

// Whether somebody who has the skill at a station is here on a day. why, when nobody is: 'unknown' (nobody is listed there at all), 'nobody'
// (listed, but nobody has this skill), 'ended' (the training has run out) or 'away'. on '' asks only whether anybody is listed.
export function onShift({ people = [], asset, skill, on }) {
  const at = people.flatMap(p => (p.skills || []).filter(s => s.asset === asset).map(s => ({ p, s }))); if (!at.length) return { who: [], why: 'unknown' };
  const can = at.filter(x => x.s.can.includes(skill)), now = can.filter(x => !x.s.until || x.s.until >= on), who = now.filter(x => !isAway(x.p, on)).map(x => x.p);
  return { who, why: who.length ? null : !can.length ? 'nobody' : now.length ? 'away' : 'ended' };
}

// For each machine, who can do what today. assets: [{ id, name }]. A skill past its date does not count.
//   [{ asset, by: { run: [{ id, name, until, soon }], 'set up': […], repair: […] }, listed }]
// listed: somebody is recorded on this machine at all, so an empty column means a gap rather than nothing entered yet.
export function coverage({ people = [], assets = [], today }) {
  return assets.map(asset => {
    const by = Object.fromEntries(SKILLS.map(k => [k, []])); let listed = false;
    for (const p of people) for (const s of p.skills || []) {
      if (s.asset !== asset.id) continue;
      listed = true;
      if (s.until && s.until < today) continue;
      for (const k of s.can) by[k]?.push({ id: p.id, name: p.name, until: s.until || null, soon: !!s.until && s.until <= addDays(today, SOON) });
    }
    return { asset, by, listed };
  });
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
// What needs someone, as items monitor/inbox.mjs takes: one machine once for what only one person, or nobody, can do, and
// each training that runs out within a month. A machine with nobody listed at all is left to the page to say.
export function attention({ people = [], assets = [], today }) {
  const out = [];
  for (const row of coverage({ people, assets, today })) {
    if (!row.listed) continue;
    const { asset } = row, none = SKILLS.filter(k => !row.by[k].length), one = SKILLS.filter(k => row.by[k].length === 1);
    if (none.length || one.length) {
      const facts = [...one.map(k => `${cap(k)}: ${row.by[k][0].name}`), ...none.map(k => `${cap(k)}: nobody`)];
      out.push({ id: `people:only:${asset.id}`, source: 'people', sev: 'warn', name: asset.name,
        title: [one.length && `Only one person can ${orList(one)}`, none.length && `${one.length ? 'nobody' : 'Nobody'} can ${orList(none)}`].filter(Boolean).join(', and ') + ' it',
        fact: `${facts.join('. ')}.`, next: 'Choose who learns it next.', href: '#/people', step: 'Choose who learns it', form: 'team', key: asset.id });
    }
    const soon = new Map(SKILLS.flatMap(k => row.by[k].filter(x => x.soon).map(x => [x.id, x])));
    for (const x of soon.values()) out.push({ id: `people:until:${x.id}:${asset.id}`, source: 'people', sev: 'warn', name: asset.name,
      title: 'Training runs out soon', fact: `${x.name}, until ${longDate(x.until)}.`, next: 'Book the refresher, then change the date.', href: '#/people', step: 'Change the date', form: 'person', key: x.id });
  }
  return out;
}
const cap = w => w[0].toUpperCase() + w.slice(1);

// ---- The demo's examples --------------------------------------------------------------------------------------------------------
// Made up, on the demo's own machines, with dates counted back from the end of its data. Roles, never people. The limits
// are examples too, not any maker's figures. assets: [{ id, name, kind }]; end: seconds.
const STORY = {
  shop: [['near-miss', 2, 'arm', 'The gripper let go of a part over the outfeed table while the arm was moving.'],
    ['incident', 0, 'arm', 'A part stood proud in the lathe chuck and the arm pushed against it. The protective stop held.', 'Added a seated-part check before the door closes.'],
    ['near-miss', 3, 'machine', 'A pallet was left in the walkway beside the palletiser.', 'Marked a set-down bay on the floor, clear of the walkway.']],
  packing: [['near-miss', 1, 'arm', 'A case slipped from the vacuum gripper above the pallet.'],
    ['incident', 0, 'arm', 'A conveyor guard was found open after a jam was cleared.', 'The guard now has a tag that the shift lead checks at handover.'],
    ['near-miss', 2, 'machine', 'A pallet truck was parked across the palletiser\'s approach.', 'Marked a parking bay for the truck.']],
  welding: [['near-miss', 1, 'arm', 'Weld spatter reached the walkway past the end of the screen.'],
    ['incident', 0, 'arm', 'A bracket fixture was loaded the wrong way round and the arm stopped against it.', 'The fixture now only seats one way.'],
    ['near-miss', 2, 'machine', 'A gas cylinder was left unchained beside the cell.', 'Added a chain point and a place for the spare.']],
  mixed: [['near-miss', 0, 'mobile', 'A mobile robot and a hand pallet truck met at the blind corner by Stores.'],
    ['incident', 0, 'arm', 'A part stood proud in the lathe chuck and the arm pushed against it. The protective stop held.', 'Added a seated-part check before the door closes.'],
    ['near-miss', 0, 'machine', 'A charging lead was left across the aisle.', 'Moved the socket to the wall side.']],
};
const PAYLOAD = { shop: [8, 8, 3], packing: [10, 25, 10], welding: [6, 6, 4], mixed: [8, 8, 25] };

export function demoRecords(factory, assets, end) {
  const today = new Date(end * 1000).toISOString().slice(0, 10), day = n => addDays(today, n);
  const arms = assets.filter(a => a.kind === 'arm'), machines = assets.filter(a => a.kind === 'machine'), fleet = assets.filter(a => a.kind !== 'arm' && a.kind !== 'machine');
  const mobile = fleet.filter(a => a.kind !== 'humanoid');
  const pick = (list, i) => (list.length ? list : arms)[i % (list.length || arms.length)];
  const demo = (id, body) => ({ id: `demo-${id}`, ...body, demo: true });

  // Two people for everything, but one machine where only the early setter can set up and only the fitter can repair.
  const lone = arms[1], all = can => assets.map(a => ({ asset: a.id, can, until: null }));
  const person = [
    demo('p1', { name: 'Setter, early shift', skills: all(['run', 'set up']) }),
    demo('p2', { name: 'Setter, late shift', skills: assets.map(a => ({ asset: a.id, can: a === lone ? ['run'] : ['run', 'set up'], until: null })), away: [{ from: day(6), to: day(10) }] }),
    demo('p3', { name: 'Maintenance fitter', skills: all(['repair']) }),
    demo('p4', { name: 'Cell lead, night shift', skills: assets.map(a => ({ asset: a.id, can: a === lone ? ['run'] : ['run', 'repair'], until: a === arms[0] ? day(19) : null })) }),
  ];
  const incident = (STORY[factory] || STORY.shop).map(([kind, i, of, what, changed], k) => demo(`i${k}`, { kind, date: day([-6, -23, -47][k]),
    asset: pick({ arm: arms, machine: machines, mobile }[of], i).id, what, looked: changed ? 'Maintenance fitter' : '', changed: changed || '', closed: changed ? day([0, -20, -44][k]) : null }));
  const assessment = arms.slice(0, 3).map((a, i) => demo(`a${i}`, { asset: a.id, ref: `Cell risk assessment ${i + 1}, office file`, date: day([-165, -377, -344][i]), review: day([200, -12, 21][i]) }));
  const tooling = [
    [0, -9, 'Gripper fingers changed', 'Flat jaws', 'Serrated jaws'],
    [1, -16, 'Payload setting in the program', '6 kg', '6.5 kg'],
    [2, -30, 'Tool centre point taught again', '', ''],
  ].filter(([i]) => arms[i]).map(([i, n, what, from, to], k) => demo(`t${k}`, { asset: arms[i].id, date: day(n), what, from, to, who: 'Setter, early shift' }));
  const life = arms.slice(0, 3).map((a, i) => demo(`l${i}`, { asset: a.id, installed: day([-341, -505, -700][i]), warranty: day([24, 225, -335][i]), retired: null,
    limits: { payloadKg: (PAYLOAD[factory] || PAYLOAD.shop)[i], tempC: 60, hoursPerDay: 20, ratedHours: 35000 } }));
  const test = (id, a, n, checks, note = '') => demo(id, { asset: a.id, date: day(n), checks: checks.map(([what, pass]) => ({ what, pass })), note, signed: 'Cell lead', passed: checks.every(c => c[1]) });
  const acceptance = [
    test('x0', arms[0], -335, [['Every stop button stops the arm', true], ['The program runs 50 cycles without a stop', true], ['Cycle time within the quoted time', true]]),
    ...(arms[2] ? [test('x1', arms[2], -41, [['Every stop button stops the arm', true], ['The program runs 50 cycles without a stop', false]], 'Stopped twice at the pick.'),
      test('x2', arms[2], -34, [['Every stop button stops the arm', true], ['The program runs 50 cycles without a stop', true]])] : []),
  ];
  return { person, incident, assessment, tooling, life, acceptance };
}
