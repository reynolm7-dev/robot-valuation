// What People works from, for its page and the inbox (areas.js): the machines, the day it is, and what the team and the safety
// records need someone for.
import { handMachines } from './hand-machines.js';
import { state, dataEnd } from './app.js';
import { allRows, fleetEnd } from './command.js';
import { recordsOf } from './records.js';
import { attention as teamAttention } from './engine/people.js';
import { attention as safetyAttention } from './engine/safetylog.js';

export const KINDS = ['person', 'incident', 'assessment', 'tooling', 'life', 'acceptance'];
export const tz = () => state.site?.timezone || 'Europe/Dublin';
export const assetsOf = () => { const a = allRows(); return [...a.rows, ...a.machines, ...handMachines()].map(r => ({ id: r.id, name: r.name, kind: r.kind, href: r.href })); };
export const endOf = () => dataEnd() || fleetEnd(state.data.fleet) || Date.now() / 1000;
export const dayIn = t => new Intl.DateTimeFormat('sv-SE', { timeZone: tz() }).format(new Date(t * 1000));
// Today: the end of the demo's data, or the day it is at the factory.
export const todayOf = () => dayIn(state.data.demo ? endOf() : Date.now() / 1000);
export function needsOf(assets, today) {
  const all = kind => recordsOf(state.data, kind);
  const safety = safetyAttention({ incidents: all('incident'), assessments: all('assessment'), life: all('life'), assets, today });
  return [...safety, ...teamAttention({ people: all('person'), assets, today })];
}
export const needs = () => needsOf(assetsOf(), todayOf());
