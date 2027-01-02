// The next step: the one main action for whatever needs a person, and the quiet ones beside it. The card on the floor, every
// panel, Today, Tasks and the finding's own page ask here, so no two of them ask for different things. Approving, doing and
// checking stay three steps: an approval asks for the repair to be recorded, and a recorded repair waits for Halberd's check.
// Pure functions, no I/O.
import { findingHref, isFinding, areaOf, AREAS } from './steps.mjs';

// What a finding asks for, by where it stands. A closed one asks for nothing.
const PROBLEM = {
  new: { do: 'answer', text: 'Say if it is a real problem' },
  confirmed: { do: 'approve', text: 'Approve the repair' },
  approved: { do: 'record', text: 'Record the repair' },
  checking: { do: null, text: 'Halberd is checking the repair' },
  still: { do: 'again', text: 'Decide again' },
};
export const problemStep = state => PROBLEM[state] || null;

// x: an item of the inbox (inbox.mjs), or null for a robot or machine nothing is wrong with. href: that one's full record.
// Returns { do, text, href?, more: [{ do, text, href? }] }. do says what pressing it does: answer, approve, record, take (make a
// task), done, close, settle, dismiss, or open and again (go to href); null when there is nothing to press but to wait.
export function nextStep(x, { href = null } = {}) {
  if (!x) return { do: 'open', text: 'Open the full record', href, more: [] };
  if (x.source === 'job') return { do: 'approve', text: 'Approve', more: [] };   // a job added as waiting for a yes (inbox-groups.mjs)
  if (x.source === 'fixed') return { do: 'close', text: 'Close task', more: [] };
  if (x.source === 'george') return { do: 'approve', text: 'Approve', more: [{ do: 'dismiss', text: 'Dismiss' }] };
  if (isFinding(x)) { const finding = findingHref(x.id), s = problemStep(x.stands || (x.task ? 'approved' : 'new')) || PROBLEM.new;
    return s.do === 'again' ? { ...s, href: finding, more: [] } : { ...s, more: [{ do: 'open', text: 'Open the finding', href: finding }] }; }
  if (x.task) return { do: 'done', text: 'Mark done', more: [] };
  // Only its own page says when an area's item is over, so it has no Done of its own.
  if (areaOf(x.id)) return { do: 'open', text: { quotes: 'Open the quote', drawings: 'Open the drawing', money: { approve: 'Open the budget', over: 'Open the budget' }[x.id.split(':')[1]] || 'Open the invoices', stepwork: { approve: 'Open the instruction', handover: 'Open the handover', waiting: 'Open the reports' }[x.id.split(':')[1]] || 'Open the step' }[areaOf(x.id)] || `Open ${AREAS[areaOf(x.id)]}`, href: x.href, more: [{ do: 'take', text: 'Make a task' }] };
  if (x.source === 'service') return { do: 'take', text: 'Book the service', more: [{ do: 'settle', text: 'Done' }] };
  if (x.source === 'order' || x.source === 'line') return { do: 'open', text: x.source === 'order' ? 'Open the order' : 'Open Production', href: x.href, more: [{ do: 'take', text: 'Make a task' }, { do: 'settle', text: 'Done' }] };
  return { do: 'take', text: 'Make a task', more: x.source === 'rule' ? [{ do: 'settle', text: 'Done' }] : [] };
}

// The same step as one role may take it, so that nobody is offered a press that would be refused. A technician takes a repair on
// under their own name, and says yes to nothing for someone else. Whoever may only look is told what it waits for; links stay.
const WAITS = { answer: 'Waits for someone who knows the robot', approve: 'Waits for approval', record: 'Waits for the repair' }, leads = s => !!s.href;
export function forRole(step, x, role) {
  if (role === 'technician' && step.do === 'approve') return x?.source === 'job' ? { do: null, text: 'Waits for an owner or a manager', more: [] } : { ...step, text: x?.source === 'george' ? 'Take it on' : 'Take the repair on' };
  if (role !== 'viewer') return step;
  const more = step.more.filter(leads);
  return !step.do || leads(step) ? { ...step, more } : { do: null, text: WAITS[step.do] || 'Waits for someone to take it on', more };
}
