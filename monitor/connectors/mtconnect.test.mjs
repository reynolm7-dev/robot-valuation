// The MTConnect reader against a simulated agent: a tiny HTTP server on this machine that answers /probe, /current and
// /sample as an agent does. No real machine has been read.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseXml, parseDocument, MtConnectConnector, checkMtConnectConfig } from './mtconnect.mjs';
import { simulatedAgent } from './mtconnect-sim.mjs';

const make = (url, more = {}) => new MtConnectConnector({ id: 'mill', url, timeoutMs: 1000, ...more }, { log: () => {} });
const collect = c => { const got = []; c.onData(r => got.push(r)); return got; };

test('the XML reader reads what an agent sends and refuses the rest', () => {
  const d = parseXml('<?xml version="1.0"?><!-- a --><a:x xmlns:a="u" id="1 &amp; 2"><y/><z>t &lt; <![CDATA[<b>]]></z></a:x>');
  assert.equal(d.name, 'x');
  assert.equal(d.attrs.id, '1 & 2');
  assert.deepEqual(d.children.map(c => [c.name, c.text]), [['y', ''], ['z', 't < <b>']]);
  for (const bad of ['', 'not xml', '<a><b></a>', '<a>', '<a x=1></a>', '<a/><b/>', '<!DOCTYPE a [<!ENTITY e "x">]><a>&e;</a>', '<a>'.repeat(80) + '</a>'.repeat(80)]) {
    assert.throws(() => parseXml(bad), /XML/, bad.slice(0, 30));
  }
  assert.throws(() => parseDocument('<html/>'), /not an MTConnect/);
});

test('it reads the state, counts, values and conditions, and follows new samples', async () => {
  const agent = await simulatedAgent(), c = make(agent.url), got = collect(c);
  await c.poll();
  const by = s => got.filter(r => r.signal === s).at(-1);
  assert.equal(by('state').value, 'running');
  assert.equal(by('state').raw, 'ACTIVE');
  assert.equal(by('part_count').value, 12);
  assert.equal(by('spindle_speed').value, 8000);
  assert.equal(by('state').assetId, 'Mill-1');
  assert.equal(c.health().state, 'live');
  got.length = 0;
  agent.add('PartCount', '13');
  agent.add('Execution', 'READY');
  agent.condition('Fault', 'T-204', 'Tool life reached');
  await c.poll();
  assert.equal(by('part_count').value, 13);
  assert.equal(by('state').value, 'idle');
  assert.deepEqual([by('condition:cond').value, by('condition:cond').raw], ['fault', { code: 'T-204', text: 'Tool life reached' }]);
  got.length = 0;
  await c.poll();
  assert.equal(got.length, 0, 'nothing new, nothing sent twice');
  assert.ok(agent.requests.every(r => r.startsWith('GET ')));
  await c.close(); await agent.close();
});

test('a value the machine cannot give is marked bad', async () => {
  const agent = await simulatedAgent(), c = make(agent.url), got = collect(c);
  agent.add('SpindleSpeed', 'UNAVAILABLE');
  await c.poll();
  const r = got.filter(x => x.signal === 'spindle_speed').at(-1);
  assert.deepEqual([r.value, r.quality], [null, 'bad']);
  await c.close(); await agent.close();
});

test('an agent that restarted is read afresh', async () => {
  const agent = await simulatedAgent(), c = make(agent.url), got = collect(c);
  await c.poll();
  agent.restart();
  agent.add('PartCount', '1');
  got.length = 0;
  await c.poll();
  assert.equal(c.health().restarts, 1);
  assert.equal(got.filter(r => r.signal === 'part_count').at(-1).value, 1);
  await c.close(); await agent.close();
});

test('sequence numbers that have left the buffer are counted as lost', async () => {
  const agent = await simulatedAgent({ bufferSize: 10 }), c = make(agent.url), got = collect(c);
  await c.poll();
  for (let i = 0; i < 30; i++) agent.add('PartCount', String(20 + i));
  got.length = 0;
  await c.poll();
  assert.ok(c.health().lost > 0, 'counted');
  assert.equal(got.filter(r => r.signal === 'part_count').at(-1).value, 49);
  await c.close(); await agent.close();
});

test('a long run of samples is read in pieces', async () => {
  const agent = await simulatedAgent(), c = make(agent.url, { count: 5 }), got = collect(c);
  await c.poll();
  got.length = 0;
  for (let i = 0; i < 12; i++) agent.add('PartCount', String(100 + i));
  await c.poll();
  assert.equal(got.length, 12);
  await c.close(); await agent.close();
});

test('slow, large, broken and redirected answers are refused and counted', async () => {
  const agent = await simulatedAgent(), c = make(agent.url, { timeoutMs: 150, maxBytes: 4000 }), got = collect(c);
  for (const fault of ['slow', 'huge', 'broken', 'redirect', 'error500']) {
    agent.fault = fault;
    await c.poll();
    assert.equal(c.health().state, 'disconnected', fault);
    assert.ok(c.health().lastError, fault);
  }
  assert.equal(got.length, 0);
  assert.equal(c.health().errorCount, 5);
  agent.fault = null;
  await c.poll();
  assert.equal(c.health().state, 'live');
  await c.close(); await agent.close();
});

test('it connects, keeps polling and stops when closed', async () => {
  const agent = await simulatedAgent(), c = make(agent.url, { pollMs: 1000 }), got = collect(c);
  await c.connect();
  assert.ok(got.length);
  agent.add('PartCount', '99');
  await new Promise(r => setTimeout(r, 1300));
  assert.equal(got.filter(r => r.signal === 'part_count').at(-1).value, 99);
  await c.close();
  const n = agent.requests.length;
  await new Promise(r => setTimeout(r, 1300));
  assert.equal(agent.requests.length, n);
  await agent.close();
});

test('a setting that is wrong is said, and nothing is tried', async () => {
  for (const url of ['ftp://x', 'http://user:pw@host/', '', undefined]) assert.ok(checkMtConnectConfig({ url }).length, String(url));
  assert.ok(checkMtConnectConfig({ url: 'http://host:5000', device: '../x' }).length);
  const c = make('nonsense');
  await c.connect();
  assert.equal(c.health().state, 'needs-setup');
});

test('the gateway can make one', async () => {
  const { createConnector } = await import('../gateway.mjs');
  const c = await createConnector({ kind: 'mtconnect', id: 'mill', url: 'http://127.0.0.1:1' }, { log: () => {} });
  assert.equal(c.kind, 'mtconnect');
});

test('a rate or limit that would hammer the agent stops that connector alone, and is said', async () => {
  const url = 'http://host:5000';
  for (const more of [{ pollMs: 0 }, { pollMs: 999 }, { pollMs: 'fast' }, { pollMs: '2000' }, { pollMs: Infinity }, { timeoutMs: 0 }, { timeoutMs: 'x' }, { count: 0 }, { count: 2.5 }, { count: 100000 }, { maxBytes: 0 }, { maxBytes: 'big' }]) {
    assert.ok(checkMtConnectConfig({ url, ...more }).length, JSON.stringify(more));
  }
  assert.deepEqual(checkMtConnectConfig({ url, pollMs: 1000, timeoutMs: 5000, count: 500, maxBytes: 2_000_000 }), []);
  const { createConnector } = await import('../gateway.mjs');
  // One wrong CNC entry must not stop the robot and the other readers on the same PC.
  const said = [], bad = await createConnector({ kind: 'mtconnect', id: 'mill', url, pollMs: 0 }, { log: m => said.push(m) });
  assert.match(said.join(), /mill.*pollMs/);
  await bad.connect();   // asks the agent nothing and sets no timer
  assert.equal(bad.health().state, 'needs-setup');
  assert.equal(bad.timer, undefined);
});
