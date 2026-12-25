// The next step in the head of a robot's or machine's record, the same for an arm, a machine and a mobile robot, so it is seen
// without scrolling past the drawing. Loaded with the drawings (art-kit.js), as every such record is.
import { esc, siteInbox, stepOn, whatHtml, pressStep } from './command.js';
import { itemOn } from './engine/inbox.js';

// id: the robot's or machine's. base: its record's address. A step that only leads back to this record is no step here, and has no
// button. solid: the head has a button to press, so nothing below it is drawn as loudly.
export function headStep(id, base) {
  const { item, step, html } = stepOn(id, base), here = !item || (step.do === 'open' && (step.href || '').startsWith(base));
  return here ? { html: '', lead: '', what: '', solid: false } : { html, lead: esc(item.title), what: whatHtml(step, item), solid: !!step.do };
}
// redraw: the record again, after the press. Focus then goes to the next step, or to the view shown when nothing is left to do.
export function bindHead(id, redraw) {
  document.querySelectorAll('#page .phead button[data-next]').forEach(b => b.onclick = async () => {
    if (!await pressStep(itemOn(siteInbox(), id), b, redraw)) return;
    (document.querySelector('#page .phead .nstep:is(a, button)') || document.querySelector('#page .ws-views [aria-current]'))?.focus({ preventScroll: true }); });
}
