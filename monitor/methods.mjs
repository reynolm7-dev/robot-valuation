// app engine
// The instruction a step is worked to, and its revisions: the rules of supabase/running.sql, for demos and for what a page shows. Both must
// give the same answers in the same words (supabase/tests/running-same.mjs). Pure functions, no I/O.
//   method   { id, part, step (from 1), station, n (1, 2, 3 for that step), title, lines: [text], checks: [{ what, unit, low, high }], note (what
//              changed), state, why, writtenBy, writtenAt, approvedBy, approvedAt, endedBy, endedAt }
// Each revision is a record of its own. An approved one never changes, so a report that names it says what its sender had in front of them.
// The newest approved one is the one to work to. When that is withdrawn, none is: the one before does not come back by itself.
export const STATES = { draft: 'Draft', review: 'In review', approved: 'Approved', replaced: 'Replaced', withdrawn: 'Withdrawn' };
const text = v => typeof v === 'string' ? v.trim() : '', said = (v, most) => text(v).length >= 1 && text(v).length <= most, num = v => v === null || typeof v === 'number';
export const methodId = m => `${m.part}.${m.step}.${m.n}`;
const sameStep = (a, b) => a.part === b.part && a.step === b.step;
const CONTENT = ['title', 'lines', 'checks', 'note'], flat = m => JSON.stringify(CONTENT.map(k => k === 'checks' && Array.isArray(m.checks) ? m.checks.map(c => [c?.what, c?.unit, c?.low, c?.high]) : m[k] ?? null));

function contentNo(m) {
  if (!said(m.title, 80)) return 'give the instruction a title, in up to 80 characters';
  if (!Array.isArray(m.lines) || m.lines.length < 1 || m.lines.length > 30 || m.lines.some(l => !said(l, 300))) return 'write 1 to 30 lines, each up to 300 characters';
  if (!Array.isArray(m.checks) || m.checks.length > 10 || m.checks.some(c => !said(c?.what, 80) || typeof c.unit !== 'string' || text(c.unit).length > 12 || !num(c.low) || !num(c.high) || c.low !== null && c.high !== null && c.low > c.high))
    return 'each check says what to look at, and its limits as numbers, the lower one first';
  if (m.n > 1 ? !said(m.note, 300) : text(m.note).length > 300) return 'say what changed since the last revision, in up to 300 characters';
  return '';
}
// Why a save is refused, or ''. was: the record as kept, null when new. now: as sent, null to remove it. list: every revision kept.
export function methodRefusal(was, now, list) {
  if (!now) return !was || was.state === 'draft' ? '' : 'an instruction that was sent for approval stays on record: withdraw it instead';
  if (!was) {
    if (!said(now.part, 70)) return 'choose the part it is for';
    if (!Number.isInteger(now.step) || now.step < 1 || now.step > 100 || !said(now.station, 80)) return 'choose the step it is for';
    if (now.state !== 'draft') return 'a new instruction is a draft until someone approves it';
    const mine = list.filter(m => sameStep(m, now)), next = Math.max(0, ...mine.map(m => m.n)) + 1, open = mine.find(m => ['draft', 'review'].includes(m.state));
    if (open) return `revision ${open.n} is still open: finish it or remove it first`;
    if (now.n !== next) return `revision ${next} is the next one for this step`;
    return now.id !== methodId(now) ? 'this id does not belong to that revision' : contentNo(now);
  }
  if (!sameStep(was, now) || was.station !== now.station || was.n !== now.n) return 'an instruction stays with its step: write another for another step';
  const same = flat(was) === flat(now);
  if (was.state === 'draft') return now.state === 'draft' || now.state === 'review' ? contentNo(now) : 'send it for approval first';
  if (was.state === 'review') {
    if (!same) return 'it is in review, so it can not be changed: send it back first';
    return now.state === 'approved' ? '' : now.state !== 'draft' ? 'approve it or send it back' : said(now.why, 300) ? '' : 'say why it goes back, in up to 300 characters';
  }
  if (was.state === 'withdrawn') return 'it was withdrawn: write the next revision';
  if (!same || now.state !== 'withdrawn') return 'an approved instruction does not change: write the next revision';
  return said(now.why, 300) ? '' : 'say why it is withdrawn, in up to 300 characters';
}
// The record as it is kept: who did what, and when, is never taken from what was sent.
export function keepMethod(was, now, { by, at }) {
  const draft = now.state === 'draft' && was?.state !== 'review' || was?.state === 'draft', from = draft ? now : was;
  return { part: text(now.part), step: now.step, station: text(now.station), n: now.n, title: text(from.title), lines: from.lines.map(text), checks: from.checks.map(c => ({ what: text(c.what), unit: text(c.unit), low: c.low, high: c.high })), note: text(from.note) || null,
    state: now.state, why: was && (was.state === 'review' && now.state === 'draft' || now.state === 'withdrawn') ? text(now.why) : draft && now.state === 'draft' ? was?.why ?? null : null,
    writtenBy: draft ? by : was.writtenBy, writtenAt: draft ? at : was.writtenAt, approvedBy: now.state === 'approved' ? by : was?.approvedBy ?? null, approvedAt: now.state === 'approved' ? at : was?.approvedAt ?? null,
    endedBy: now.state === 'withdrawn' ? by : null, endedAt: now.state === 'withdrawn' ? at : null };
}

// The one to work to at a step of a part, done at that station: the newest that was approved, whether or not it was withdrawn since. null when there is none.
export const current = (list, part, step, station) => !part ? null : list.filter(m => m.part === part && m.step === step && m.station === station && ['approved', 'withdrawn'].includes(m.state)).reduce((a, m) => !a || m.n > a.n ? m : a, null);
// How one revision reads now: an approved one that a later one took the place of is replaced.
export const standing = (m, list) => m.state === 'approved' && list.some(x => sameStep(x, m) && x.n > m.n && ['approved', 'withdrawn'].includes(x.state)) ? 'replaced' : m.state;

// Why what was found does not pass, or ''. A check with no limits is looked at: true when it is right.
export const isLook = c => c.low === null && c.high === null;
export function checksSaid(checks, found) {
  if (!Array.isArray(found) || found.length !== checks.length || checks.some((c, k) => typeof found[k] !== (isLook(c) ? 'boolean' : 'number'))) return 'say what you found for each check';
  const out = checks.find((c, k) => isLook(c) ? !found[k] : c.low !== null && found[k] < c.low || c.high !== null && found[k] > c.high);
  return out ? `${out.what} is outside its limits: send the step back instead` : '';
}
export const limitsText = c => isLook(c) ? '' : `${c.low === null ? `up to ${c.high}` : c.high === null ? `${c.low} or more` : `${c.low} to ${c.high}`}${c.unit ? ` ${c.unit}` : ''}`;

// What the inbox is given: each revision that waits for a yes. partName: a part's ID to its name.
export const attention = (list, partName = id => id) => list.filter(m => m.state === 'review').map(m => ({ id: `stepwork:approve:${m.id}`, source: 'stepwork', sev: 'warn', name: `${partName(m.part)}, step ${m.step}`, title: 'An instruction waits for approval',
  fact: `Revision ${m.n}: ${m.title}.${m.note ? ` What changed: ${m.note.length > 80 ? `${m.note.slice(0, 79).trimEnd()}…` : m.note.replace(/\.$/, '')}.` : ''}`, next: 'Open it to approve it or send it back', href: `#/orders/instructions/${encodeURIComponent(m.id)}` }));
