// What Readers works from, for its page and the inbox (areas.js): the robots a site has or names, the clock it is judged by, what
// arrived from them, and what the site's own limits caught.
import { state, nameOf, dataEnd } from './app.js';
import { recordsOf } from './records.js';
import { received, attention as missing } from './engine/readers.js';
import { waiting, attention as waitingItem } from './engine/register.js';
import { dryRun, attention as caught } from './engine/limits.js';
import { freshHours } from './fresh.js';

export const KINDS = ['limit', 'escalation', 'routine', 'equipment'];
export const tz = () => state.site.timezone;
// A real site is judged by today's clock, so a silent reader's gap keeps growing. It is the time the site's data was first
// shown here: a tab left open does not fetch new uploads, and must not call them missing.
const seenAt = new WeakMap();
export const now = () => { if (state.data.demo) return dataEnd(); if (!seenAt.has(state.data)) seenAt.set(state.data, Math.floor(Date.now() / 1000)); return seenAt.get(state.data); };
// A real site loads 42 days of hours, so a robot silent for longer has none: it is still listed where Settings names it.
// A machine retired on the register is no longer expected to send.
const retired = serial => (state.data.register || []).some(m => m.alias === serial && m.state === 'retired');
export const robots = () => {
  const out = state.robots.filter(r => !retired(r.serial)).map(r => ({ serial: r.serial, name: nameOf(r), hours: r.hours }));
  if (!state.data.demo) for (const [serial, x] of Object.entries(state.data.settings.robots || {})) if (!retired(serial) && !out.some(r => r.serial === serial)) out.push({ serial, name: x?.name || serial, hours: [] });
  return out;
};
export const arrived = (list, days = 7) => received({ robots: list, cfg: state.site, now: now(), days, grace: state.data.demo ? 0 : 1, ...(__WORKSPACES__ && !state.data.demo && { fresh: freshHours }) });
export function needs() {
  // A robot Settings still names but that has sent nothing in all that is loaded has most likely been taken out. Readers lists it; the inbox
  // doesn't, as nobody could clear it.
  const list = robots().filter(r => r.hours.length), limits = recordsOf(state.data, 'limit');
  // What a limit caught counts for a day, so only that day is read.
  const wait = waitingItem(waiting(state.data.register, { hours: state.data.aside || [], events: state.data.asideEvents || [] }));
  return [...wait, ...missing({ received: arrived(list), refused: state.data.refused, now: now() }), ...(limits.length ? caught({ run: dryRun({ robots: list, limits, now: now(), days: 1, tz: tz() }), now: now() }) : [])];
}
