// Machines on the register that send no readings and never will by themselves here: a CNC machine nobody has connected, say. Work is planned at
// them and reported by people, so they are places like any other, and no count is ever shown for one. They go by the register's own ID.
// A robot is left out: it goes by its serial number, which is not known until it sends. In a demo, its machines are already on the floor.
import { state } from './app.js';
export const handMachines = () => (state.data?.register || []).filter(m => m.state !== 'retired' && m.kind !== 'arm' && !(state.data.demo && m.links.length) && !state.machines.some(x => x.m.id === m.id))
  .map(m => ({ id: m.id, name: m.name, kind: m.kind || 'machine', href: `#/readers/register/${encodeURIComponent(m.id)}` }));
