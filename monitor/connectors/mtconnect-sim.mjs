// A simulated MTConnect agent for tests and for trying the reader out: an HTTP server on 127.0.0.1 that answers /probe,
// /current and /sample for one made-up machine. It is not a real agent and no real machine is behind it.
import http from 'node:http';

const ITEMS = { avail: ['Availability', 'Events', 'AVAILABLE'], exec: ['Execution', 'Events', 'ACTIVE'], pc: ['PartCount', 'Events', '12'],
  speed: ['SpindleSpeed', 'Samples', '8000'], cond: ['System', 'Condition', 'Normal'] };
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

export async function simulatedAgent({ bufferSize = 1000, port = 0 } = {}) {
  let instance = 1000, seq = 1, buffer = [], latest = new Map();
  const put = (id, value, attrs = {}) => {
    const o = { id, value, attrs, sequence: seq++, timestamp: new Date(Date.now()).toISOString() };
    buffer.push(o); latest.set(id, o);
    if (buffer.length > bufferSize) buffer.shift();
  };
  const start = () => { seq = 1; buffer = []; latest = new Map(); for (const [id, [, , v]] of Object.entries(ITEMS)) put(id, v); };
  start();

  const item = o => {
    const [type, category] = ITEMS[o.id];
    if (category === 'Condition') return `<${o.value} dataItemId="${o.id}" sequence="${o.sequence}" timestamp="${o.timestamp}" type="SYSTEM"${o.attrs.code ? ` nativeCode="${esc(o.attrs.code)}"` : ''}>${esc(o.attrs.text || '')}</${o.value}>`;
    return `<${type} dataItemId="${o.id}" sequence="${o.sequence}" timestamp="${o.timestamp}">${esc(o.value)}</${type}>`;
  };
  const streams = (list, next) => {
    const group = cat => { const l = list.filter(o => ITEMS[o.id][1] === cat); return l.length ? `<${cat}>${l.map(item).join('')}</${cat}>` : ''; };
    return `<?xml version="1.0" encoding="UTF-8"?><MTConnectStreams xmlns="urn:mtconnect.org:MTConnectStreams:2.0"><Header instanceId="${instance}" bufferSize="${bufferSize}" firstSequence="${buffer[0].sequence}" lastSequence="${seq - 1}" nextSequence="${next}"/><Streams><DeviceStream name="Mill-1" uuid="sim-mill-1"><ComponentStream component="Controller" componentId="c">${group('Samples')}${group('Events')}${group('Condition')}</ComponentStream></DeviceStream></Streams></MTConnectStreams>`;
  };
  const error = code => `<?xml version="1.0"?><MTConnectError><Header instanceId="${instance}"/><Errors><Error errorCode="${code}">${code}</Error></Errors></MTConnectError>`;
  const probe = () => `<?xml version="1.0"?><MTConnectDevices><Header instanceId="${instance}"/><Devices><Device name="Mill-1" uuid="sim-mill-1" id="d"><DataItems>${
    Object.entries(ITEMS).map(([id, [type, category]]) => `<DataItem id="${id}" category="${category === 'Samples' ? 'SAMPLE' : category === 'Events' ? 'EVENT' : 'CONDITION'}" type="${type.replace(/[A-Z]/g, (c, i) => (i ? '_' : '') + c).toUpperCase()}"/>`).join('')}</DataItems></Device></Devices></MTConnectDevices>`;

  const agent = { requests: [], fault: null, add: (type, value) => put(Object.keys(ITEMS).find(k => ITEMS[k][0] === type), value),
    condition: (level, code, text) => put('cond', level, { code, text }), restart: () => { instance++; start(); } };
  const server = http.createServer((req, res) => {
    agent.requests.push(`${req.method} ${req.url}`);
    const send = (body, status = 200) => { res.writeHead(status, { 'Content-Type': 'application/xml' }); res.end(body); };
    if (agent.fault === 'slow') return void setTimeout(() => send('<a/>'), 600).unref();
    if (agent.fault === 'huge') return send(`<a>${'x'.repeat(20000)}</a>`);
    if (agent.fault === 'broken') return send('<MTConnectStreams><Header');
    if (agent.fault === 'redirect') { res.writeHead(302, { Location: '/elsewhere' }); return res.end(); }
    if (agent.fault === 'error500') return send('server trouble', 500);
    const u = new URL(req.url, 'http://x'), what = u.pathname.split('/').pop();
    if (what === 'probe') return send(probe());
    if (what === 'current') return send(streams([...latest.values()], seq));
    if (what === 'sample') {
      const from = +u.searchParams.get('from'), count = +u.searchParams.get('count') || 100;
      if (from < buffer[0].sequence || from > seq) return send(error('OUT_OF_RANGE'), 404);
      const list = buffer.filter(o => o.sequence >= from).slice(0, count);
      return send(streams(list, list.length ? list.at(-1).sequence + 1 : from));
    }
    send(error('UNSUPPORTED'), 404);
  });
  await new Promise(r => server.listen(port, '127.0.0.1', r));
  agent.url = `http://127.0.0.1:${server.address().port}`;
  agent.close = () => new Promise(r => { server.closeAllConnections(); server.close(r); });
  return agent;
}
