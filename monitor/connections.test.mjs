import test from 'node:test';
import assert from 'node:assert/strict';
import { connections, dataQuality, filterConnections, parseEquipmentCsv, equipmentSupport, equipmentSummary, STATES } from './connections.mjs';
import { demoSite } from './demo-site.mjs';

const H = 3600, NOW = Date.UTC(2026, 11, 16, 12) / 1000;
const iso = t => new Date(t * 1000).toISOString();
const armHour = (serial, t, summary = {}) => ({ robot: { serial, model: 'UR10e' }, periodFrom: iso(t), periodTo: iso(t + H),
  summary: { poweredMinutes: 60, productiveShare: 0.8, energyWh: 200, maxTemperature: [35, 36], ...summary } });
const hoursUpTo = (serial, end, n = 30) => Array.from({ length: n }, (_, i) => armHour(serial, end - (n - i) * H));
const byKind = r => Object.fromEntries(r.list.map(c => [c.kind, c]));

test('every robot connection on a demo site is Simulated, never Live', () => {
  for (const factory of ['shop', 'packing', 'mixed']) {
    const d = { ...demoSite({ factory }), demo: true };
    const r = connections({ data: d, now: NOW + 30 * 86400 });
    const ur = byKind(r)['ur-rtde'];
    assert.equal(ur.state, 'Simulated', factory);
    assert.equal(ur.assets.length, 3);
    assert.ok(r.list.every(c => c.state !== 'Live'), `${factory}: nothing Live in a demo`);
    assert.ok(r.list.every(c => STATES.includes(c.state)));
    assert.deepEqual(r.problems, [], `${factory}: the demo data is clean`);
  }
});

test('the mixed demo lists humanoids and mobile robots as demo only, with no connector claimed', () => {
  const d = { ...demoSite({ factory: 'mixed' }), demo: true };
  const feed = byKind(connections({ data: d }))['machine-feed'];
  assert.equal(feed.state, 'Simulated');
  assert.match(feed.name, /demo only/);
  assert.match(feed.note, /no connector/);
});

test('a connected site is Live with fresh data and Disconnected once it stops', () => {
  const live = connections({ data: { settings: {}, hours: hoursUpTo('A1', NOW) }, now: NOW + 600 });
  assert.equal(byKind(live)['ur-rtde'].state, 'Live');
  assert.equal(byKind(live)['ur-rtde'].last, NOW);
  const gone = connections({ data: { settings: {}, hours: hoursUpTo('A1', NOW - 5 * H) }, now: NOW });
  assert.equal(byKind(gone)['ur-rtde'].state, 'Disconnected');
  const none = connections({ data: { settings: {}, hours: [] }, now: NOW });
  assert.equal(byKind(none)['ur-rtde'].state, 'Needs setup');
});

test('OPC UA and MQTT stay Planned until a gateway reports them', () => {
  const data = { settings: {}, hours: [] };
  let k = byKind(connections({ data, now: NOW }));
  assert.equal(k.opcua.state, 'Planned'); assert.equal(k.mqtt.state, 'Planned');
  k = byKind(connections({ data: { ...data, gateway: { connectors: [{ kind: 'opcua', lastAt: NOW - 600, assets: ['Lathe 1'] }] } }, now: NOW }));
  assert.equal(k.opcua.state, 'Live'); assert.deepEqual(k.opcua.assets, ['Lathe 1']); assert.equal(k.mqtt.state, 'Planned');
  k = byKind(connections({ data: { ...data, settings: { gateway: { connectors: [{ kind: 'mqtt', lastAt: iso(NOW - 10 * H) }] } } }, now: NOW }));
  assert.equal(k.mqtt.state, 'Disconnected');
});

test('webhooks need setup unless set in the site settings, and are never set up in a demo', () => {
  let k = byKind(connections({ data: { settings: {}, hours: [] }, now: NOW }));
  assert.equal(k['webhook-chat'].state, 'Needs setup'); assert.equal(k['webhook-workorders'].state, 'Needs setup');
  k = byKind(connections({ data: { settings: { hooks: { chat: 'https://hooks.slack.com/x', workorder: 'https://cmms.example.com/a' } }, hours: [] }, now: NOW }));
  assert.equal(k['webhook-chat'].state, 'Live'); assert.equal(k['webhook-workorders'].state, 'Live');
  assert.deepEqual(k['webhook-chat'].may, ['Tell people']);
  k = byKind(connections({ data: { demo: true, settings: { hooks: { chat: 'https://hooks.slack.com/x' } }, hours: [] }, now: NOW }));
  assert.equal(k['webhook-chat'].state, 'Needs setup');
});

test('data connectors only read', () => {
  const r = connections({ data: { settings: {}, hours: hoursUpTo('A1', NOW) }, now: NOW });
  for (const c of r.list.filter(c => !c.kind.startsWith('webhook'))) assert.deepEqual(c.may, ['Read'], c.kind);
});

test('data quality: missing, stale, out of range and duplicate identity', () => {
  const hours = [
    ...hoursUpTo('A1', NOW),                                    // clean
    ...hoursUpTo('A2', NOW - 6 * H),                            // stale
    ...hoursUpTo('A3', NOW - 48 * H),                           // missing
    ...hoursUpTo('A4', NOW).map((h, i) => i === 5 ? armHour('A4', Date.parse(h.periodFrom) / 1000, { productiveShare: 1.7 }) : h),
    armHour('A1', NOW - H),                                     // a second reading for one hour
  ];
  const settings = { robots: { A1: { name: 'Cell 1' }, A2: { name: 'Cell 2' }, A3: { name: 'Cell 3' }, A4: { name: 'cell 1' } } };
  const r = connections({ data: { settings, hours }, now: NOW });
  const of = id => r.quality.find(x => x.id === id).issues.map(i => i.check);
  assert.deepEqual(of('A2'), ['stale']);
  assert.deepEqual(of('A3'), ['missing']);
  assert.ok(of('A4').includes('range'));
  assert.ok(of('A4').includes('duplicate'), 'same name as Cell 1, ignoring case');
  assert.deepEqual(of('A1').filter(c => c === 'duplicate').length, 2, 'duplicate name and a doubled hour');
  assert.equal(r.problems.length, 4);
  assert.deepEqual(filterConnections(r.list, 'attention').map(c => c.kind).includes('ur-rtde'), true);
});

test('dataQuality flags an id reported by two feeds', () => {
  const recs = [{ t: NOW - H, end: NOW, problems: [] }];
  const q = dataQuality([{ id: 'X', name: 'Arm', feed: 'arm', recs }, { id: 'X', name: 'Lathe', feed: 'machine', recs }], NOW);
  assert.ok(q.every(a => a.issues.some(i => i.check === 'duplicate')));
});

test('filters: all, live, needs attention, not set up, planned', () => {
  const r = connections({ data: { settings: {}, hours: hoursUpTo('A1', NOW) }, now: NOW });
  assert.equal(filterConnections(r.list, 'all').length, r.list.length);
  assert.deepEqual(filterConnections(r.list, 'live').map(c => c.kind), ['ur-rtde']);
  assert.deepEqual(filterConnections(r.list, 'planned').map(c => c.kind), ['opcua', 'mqtt']);
  assert.deepEqual(filterConnections(r.list, 'attention'), [], 'nothing here is broken');
  const setup = filterConnections(r.list, 'setup');
  assert.ok(setup.length > 0 && setup.every(c => c.state === 'Needs setup'));
});

test('equipment support: UR via RTDE supported, OPC UA and MQTT planned, the rest not yet', () => {
  assert.equal(equipmentSupport({ maker: 'Universal Robots', model: 'UR10e' }).level, 'supported');
  assert.equal(equipmentSupport({ model: 'UR5e', protocol: 'RTDE' }).level, 'supported');
  assert.equal(equipmentSupport({ maker: 'DMG Mori', kind: 'CNC', protocol: 'OPC UA' }).protocol, 'opcua');
  assert.equal(equipmentSupport({ kind: 'Conveyor', protocol: 'mqtt' }).level, 'planned');
  assert.equal(equipmentSupport({ kind: 'Press', protocol: 'Profinet' }).level, 'none');
  assert.match(equipmentSupport({ kind: 'Press' }).note, /CSV/);
  const hum = equipmentSupport({ kind: 'Humanoid', maker: 'Universal Robots' });
  assert.equal(hum.level, 'none'); assert.match(hum.note, /humanoids or mobile robots/);
  assert.equal(equipmentSupport({ kind: 'AMR', protocol: 'MQTT' }).level, 'planned');
});

test('parseEquipmentCsv reads a list with any column order, quotes and a BOM', () => {
  const csv = '\uFEFFName,Maker,Model,Line,Area,Protocol/interface,Kind\r\n"Case packer, line A",Universal Robots,UR10e,Line A,Packing,RTDE,Robot arm\r\nLathe 1,DMG Mori,CLX 350,Line A,Machining,OPC UA,CNC\r\nPress 2,Schuler,,Line B,,Profinet,Press\r\n';
  const r = parseEquipmentCsv(csv);
  assert.deepEqual(r.errors, []);
  assert.equal(r.rows.length, 3); assert.equal(r.ok, 3);
  assert.equal(r.rows[0].name, 'Case packer, line A'); assert.equal(r.rows[0].lineName, 'Line A');
  assert.deepEqual(r.rows.map(x => x.support.level), ['supported', 'planned', 'none']);
  assert.deepEqual(equipmentSummary(r.rows), { total: 3, ok: 3, errors: 0, supported: 1, planned: 1, none: 1 });
});

test('parseEquipmentCsv: semicolons, per-row errors and file errors', () => {
  const r = parseEquipmentCsv('name;kind;protocol\nConveyor 1;conveyor;MQTT\n;cnc;\nConveyor 1;conveyor;\n=cmd;x;\nA;b;c;d\n');
  assert.equal(r.rows.length, 5);
  assert.deepEqual(r.rows.map(x => x.line), [2, 3, 4, 5, 6]);
  assert.deepEqual(r.rows[0].errors, []);
  assert.match(r.rows[1].errors[0], /Name is missing/);
  assert.match(r.rows[2].errors[0], /Same name as line 2/);
  assert.match(r.rows[3].errors[0], /formula/);
  assert.match(r.rows[4].errors[0], /4 values/);
  assert.equal(r.ok, 1); assert.equal(r.skipped, 4);
  assert.match(parseEquipmentCsv('').errors[0], /empty/);
  assert.match(parseEquipmentCsv('kind,maker\ncnc,x\n').errors[0], /no name column/);
  assert.match(parseEquipmentCsv('name\n').errors[0], /no rows/);
  assert.match(parseEquipmentCsv('name\n"open\n').errors[0], /quote/);
});

test('imported equipment shows under the planned connector it is waiting for', () => {
  const eq = parseEquipmentCsv('name,protocol\nLathe 1,OPC UA\nBroken,\n,MQTT\n').rows;
  const k = byKind(connections({ data: { settings: {}, hours: [] }, now: NOW, equipment: eq }));
  assert.deepEqual(k.opcua.assets, ['Lathe 1']); assert.equal(k.opcua.assetsFrom, 'equipment list');
  assert.deepEqual(k.mqtt.assets, [], 'rows with errors are left out');
  assert.equal(k.opcua.state, 'Planned');
});
