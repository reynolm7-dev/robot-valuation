// What each check means, in plain words: a title, why it matters and the practical next step. The findings record, George and
// the suggested jobs all read it, so a problem is described the same way and asks for the same thing wherever it shows.
// Pure functions, no I/O.
const low = s => s ? s[0].toLowerCase() + s.slice(1) : s;

// A problem's name on the floor and on Tasks: its robot and its check ("R1:Grip time"). The app shows a machine's check
// Blocked as "Blocked by the next machine"; both are the same problem.
export const issueKey = s => String(s || '').replace(/:Blocked by the next machine$/, ':Blocked');
// A finding's own id: its problem and the day it began ("R1:grip-time:20261207").
export const checkSlug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export const findingId = (subject, check, from) => `${subject}:${checkSlug(check)}:${new Date(from * 1000).toISOString().slice(0, 10).replace(/-/g, '')}`;
// The areas whose items join the inbox (site/app/areas.js), by the first part of an item's id, and what each page is called.
export const AREAS = { approvals: 'Approvals', drawings: 'Drawings', flow: 'Flow', money: 'Budgets and invoices', orders: 'Orders', people: 'People', profit: 'Profit', quality: 'Quality', quotes: 'Quotes', readers: 'Readers', stepwork: 'Work', stock: 'Stock' };
// An area's item that waits for a yes given on its own page: a purchase request, a quote, a drawing or an instruction.
export const waitsForYes = id => /^(stock|quotes|drawings|stepwork|money):approve:/.test(id || '');
export const areaOf = id => { const k = /^([a-z]+):/.exec(id || '')?.[1]; return k && Object.hasOwn(AREAS, k) ? k : null; };
// The page of the finding a problem belongs to. A service that is due, a robot in fault with nothing read, an order, a line, a
// mark only a lens draws (a safety stop, lost output, a request), a rule on several checks at once or an area's item has none.
export const findingHref = issue => !issue || areaOf(issue) || /^(h|order|line|rule):|:(service|status|safety|lost|request|any check|joint current)$/i.test(issue) ? null : `#/finding/${encodeURIComponent(issueKey(issue))}`;

// Whether an item of the inbox is a finding, to be answered and repaired, or only something to do. A rule's to-do is not one,
// even when it names a check: the check's own problem is listed by itself, or nobody needs to answer it.
export const isFinding = i => i.source !== 'rule' && String(i.id).includes(':') && !!findingHref(i.id);

const CURRENT = / joint current$/;
const SAFETY = { current: j => `Look at what the ${low(j || 'arm')} meets just before it stops: a fixture, a part out of place or a cable.`,
  speed: () => 'Find out who steps in and why, and move that work so they don\'t need to.', hot: () => 'Give the hot joint slower moves or a short rest, and check the air around the robot.' };
const TEXT = {
  'Cycle time': { title: 'Cycles are slower than normal', why: 'Each part takes longer than this robot\'s normal, so the cell makes fewer parts in the same hours.',
    next: 'Watch one full cycle and look for a wait on a sensor, a gripper or a door.' },
  'Joint temperature': { title: 'A joint is running hot', why: 'A hot joint wears its grease faster, and the arm stops itself when a joint passes its limit.',
    next: 'Check the air around the robot, and give that joint slower moves or a short rest in the hot hours.' },
  'Grip time': { title: 'The gripper is slow to close', why: 'Every cycle waits for the gripper, and a slow grip can be the first sign of lost air or worn fingers.',
    next: 'Check the gripper\'s air pressure, regulator and hoses, then its fingers.' },
  'Vacuum at pick': { title: 'The vacuum is weaker at the pick', why: 'A weak vacuum drops parts before it fails outright.', next: 'Check the cups, the filter and the hoses, and change worn cups.' },
  'Time producing': { title: 'It is producing for less of its time', why: 'The robot is on but working less, so the cell makes fewer parts.',
    next: 'Give each lost hour a reason and see what it waited for most.' },
  'Battery health': { title: 'The battery runs out sooner', why: 'It works fewer hours on a charge, so it spends more of the shift charging.', next: 'Plan a battery change, and share its work out until then.' },
  'Failed tasks': { title: 'More of its tasks fail', why: 'Each failed task is done again or left for someone, and the line it feeds waits.', next: 'Look at the most common reason first, where it happens.' },
  'Time running': { title: 'The machine runs for less of its time', why: 'The machine is on but running less than in its first days.', next: 'Look at what it was doing in the hours it wasn\'t running.' },
  Blocked: { title: 'It waits for the next machine', why: 'It is ready but the machine after it isn\'t taking parts.', next: 'Find what holds up the machine after it.' },
  'Waiting for parts': { title: 'It waits for parts', why: 'It is ready but nothing arrives from the machine before it.', next: 'Find what holds up the machine before it.' },
  Alarms: { title: 'It raises more alarms than normal', why: 'Each alarm stops the machine until someone clears it.', next: 'Start with the alarm that comes up most.' },
};
const SIGNS = { current: j => `a current jump on the ${low(j || 'joint')}`, speed: () => 'someone slows it down', hot: () => 'a joint gets hot' };
export function textFor(check, { cause = null, stops = 0, detail = '' } = {}) {
  if (check === 'Safety stops') return { title: cause ? `It keeps stopping after ${SIGNS[cause.sign]?.(cause.joint) || 'the same sign'}` : 'It stops more than normal',
    why: 'Each stop ends the cycle and needs a person to clear it. The same sign before each one points to one cause.', next: SAFETY[cause?.sign]?.(cause?.joint) || 'Read what each stop had just before it, and find the cause once.' };
  if (CURRENT.test(check)) { const j = check.replace(CURRENT, ''); return { title: `The ${low(j)} joint draws more current`,
    why: 'The joint uses more current to do the same work. A worn gearbox, a dragging brake, a heavier payload or a stiff cable can show this way first.',
    next: 'Check the payload set in the program and the cable at that joint. If both are right, ask your integrator to inspect the joint.' }; }
  if (check === 'Joint temperature' && /above the .*limit/i.test(detail)) return { ...TEXT[check], next: 'Inspect the joint before the next shift, and give it slower moves or a rest until then.' };
  const alarm = check === 'Alarms' && String(detail).match(/Most often: (.+?) \(\d+\)/)?.[1];
  if (alarm) return { ...TEXT[check], next: `Find out why "${alarm}" keeps coming up.` };
  // The app shows a machine's check Blocked as 'Blocked by the next machine'.
  const known = TEXT[check] || TEXT[String(check).replace(/ by the next machine$/, '')]; if (known) return known;
  // A machine's own signal (spindle load, motor current): its check already ends with what to look at.
  const advice = String(detail).match(/\(([+−-]?\d+%)\)\.\s*(.+)$/)?.[2];
  return { title: `${check} is away from normal`, why: 'It has moved away from the machine\'s own first days, which is often the first sign of wear.', next: advice || 'Look at it before the next shift.' };
}

// What a check read, as a sentence of its own: without the advice, which the next step gives. text: what textFor() said.
const TELL = /^(?:Check|Look|Clean|Plan|Replace|Order|Inspect|Start|Find|Change|Watch|Give|Likely)\b/;
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;
export function readingOf(detail, text = {}) {
  const t = String(detail || '').replace(/^Hottest: (\w+) at (\S+ °C)/, (m, j, v) => `The ${j.toLowerCase()} joint reached ${v}`).replace(/(\d) %/g, '$1%').replace(/\bat baseline\b/g, 'in its first days');
  const s = t.split(/\.\s+(?=[A-Z])/).map(x => x.replace(/\.$/, '').replace(/: (?:inspect|check|look|clean|replace)\b.*$/, '').trim()).filter(Boolean)
    .filter((x, i) => !i || !(TELL.test(x) || text?.next?.includes(x) || text?.why?.includes(x)));
  return s.length ? `${cap(s.join('. '))}.` : '';
}

// A check as people read it: a problem is called what its finding is called; anything else keeps the check's name.
export const sayCheck = f => (f.level === 'act' || f.level === 'watch') && !/^service$/i.test(f.check) ? textFor(f.check, { cause: f.cause, detail: f.detail }).title : f.check;
