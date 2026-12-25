// app engine
// Example records for Readers in a demo. Kept apart from readers.mjs, so only a demo loads it.
const DAY = 86400;

// The machines a site's data already names, for its equipment list.
const KIND = { cnc: 'CNC machine', conveyor: 'Conveyor', palletiser: 'Palletiser', welder: 'Welder' };
export function equipmentFromData(data) {
  const out = new Map(), names = data.settings?.robots || {};
  for (const h of data.hours || []) { const id = h.robot?.serial; if (id && !out.has(id)) out.set(id, { id, name: names[id]?.name || id, kind: 'Robot arm', maker: 'Universal Robots', model: h.robot.model || '', protocol: 'RTDE' }); }
  for (const h of data.machines || []) { const m = h.machine; if (m && !out.has(m.id)) out.set(m.id, { id: m.id, name: m.name, kind: KIND[m.kind] || 'Machine', maker: '', model: m.model || '', protocol: m.kind === 'cnc' ? 'MTConnect' : m.kind === 'conveyor' ? 'MQTT' : 'OPC UA' }); }
  return [...out.values()];
}

// The demo's examples: limits of its own, who is told when nobody answers, one timed routine and the machines it names.
export function demoRecords(data, end) {
  const demo = x => ({ by: 'Example', at: end - 5 * DAY, rev: 1, ...x });
  return {
    limit: [demo({ id: 'demo-temperature', check: 'temperature', robot: '', watch: 40, act: 50 }), demo({ id: 'demo-stops', check: 'stops', robot: '', watch: null, act: 1 })],
    escalation: [demo({ id: 'site', steps: [{ who: 'Shift lead', after: 0 }, { who: 'Maintenance', after: 30 }, { who: 'Plant manager', after: 120 }] })],
    routine: [demo({ id: 'demo-morning', time: '07:30', days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'], who: 'Shift lead', what: 'readings' })],
    equipment: equipmentFromData(data).map(e => demo(e)),
  };
}
