// What running the work needs a person for, for the inbox (areas.js): steps reported as stopped or waiting for their check, instructions that wait for
// approval, a shift's handover nobody took over, and reports this device could not get kept.
import { state } from './app.js';
import { recordsOf } from './records.js';
import { loadPlan } from './plans.js';
import { waiting, sendWaiting } from './waiting.js';
import { attention } from './engine/stepwork.js';
import { attention as methods } from './engine/methods.js';
import { attention as handovers } from './engine/handover.js';

export const KINDS = ['method', 'handover', 'part'];
export const load = async data => { if (waiting(data).length) await sendWaiting(data); return loadPlan(data); };
export function needs() {
  const d = state.data, lost = waiting(d).filter(x => x.no).length;
  return [...attention({ jobs: d.settings.jobs || [], plans: d.plan?.plans || [], work: d.plan ? d.plan.work : null }), ...methods(recordsOf(d, 'method'), id => recordsOf(d, 'part').find(p => p.id === id)?.name || id), ...handovers(recordsOf(d, 'handover')),
    ...(lost ? [{ id: 'stepwork:waiting:device', source: 'stepwork', sev: 'warn', name: 'This device', title: 'Reports made with no connection were not kept', fact: `${lost} ${lost === 1 ? 'was' : 'were'} refused when sent.`, next: 'See why, and report again what still holds', href: '#/orders/work' }] : [])];
}
