// app engine
// The demo's register of machines, simulated: every robot under its own serial number, so no figure on any page moves. One robot has had
// an earlier controller and one has moved, both long before the demo's readings. The last machine the gateway reads is left waiting.
import { CONTROLLER } from './register.mjs';
import { change } from './register-change.mjs';

const DAY = 86400, LETTERS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
// The same made-up ID each time, so a link to it goes on working.
const idFor = s => { let a = 2166136261, out = ''; for (let i = 0; i < 8; i++) { for (const c of `${s}|${i}`) a = Math.imul(a ^ c.charCodeAt(0), 16777619) >>> 0; out += LETTERS[(a >>> 11) % 32]; } return `HM-${out}`; };
const KIND = { mtconnect: 'cnc', mqtt: 'conveyor', opcua: 'other' };

// robots: [{ serial, name, model }]. files: what the demo's gateway sent. now: the end of the demo's readings, in seconds.
export function demoRegister({ factory, robots, files, now }) {
  const by = 'Example', start = now - 200 * DAY, names = [];
  const make = (list, t, ...machines) => change(list, { do: 'add', machines }, { now: t, by, newId: () => idFor(`${factory}|${list.length}|${names.push(0)}`) });
  let list = [];
  robots.forEach((r, i) => { list = make(list, start, { name: r.name, kind: 'arm', maker: 'Universal Robots', model: r.model, place: i === 1 ? 'Goods in' : `Cell ${i + 1}`, link: { source: CONTROLLER, name: i === 0 ? `${r.serial}-old` : r.serial } }); });
  const on = (i, t, op) => { if (list[i]) list = change(list, { id: list[i].id, rev: list[i].rev, ...op }, { now: t, by }); };
  // Its page address is the number it has now, as on every other page of the demo.
  if (list[0]) { on(0, now - 120 * DAY, { do: 'link', source: CONTROLLER, name: robots[0].serial, instead: true }); list[0].alias = robots[0].serial; }
  on(1, now - 90 * DAY, { do: 'move', place: 'Cell 2' });
  for (const f of files.slice(0, -1)) list = make(list, start, { name: f.readings[0].assetId, kind: KIND[f.connector.kind], link: { source: f.connector.id, name: f.readings[0].assetId } });
  return list;
}
