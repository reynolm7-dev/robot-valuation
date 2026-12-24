// What each order has made and has left, as Stock counts it, and the demo's example records.
import { jobRows } from './app.js';
export const orderRows = () => jobRows().filter(j => j.p.status !== 'bad').map(({ job, p }) => ({ id: job.id, name: job.name, part: job.part, due: p.due ?? null, made: p.made || 0, left: p.status === 'done' ? 0 : p.left ?? Math.max(0, (p.qty || 0) - (p.made || 0)) }));
