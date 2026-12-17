// Local stand-ins for the connector tests, all on 127.0.0.1 and a free port, so the tests run offline in CI:
// an OPC UA server (node-opcua) with a few variables that change, an MQTT broker (aedes) and Halberd's ingest.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import http from 'node:http';

export const tmpDir = (p = 'halberd-conn-') => fs.mkdtempSync(path.join(os.tmpdir(), p));
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export async function until(f, { timeoutMs = 5000, everyMs = 25, what = 'condition' } = {}) {
  const end = Date.now() + timeoutMs;
  for (;;) {
    const v = await f();
    if (v) return v;
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await sleep(everyMs);
  }
}
export function freePort() {
  return new Promise((res, rej) => { const s = net.createServer(); s.unref(); s.on('error', rej); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => res(port)); }); });
}

// An OPC UA server with Press4.Speed (Double, rising every 50 ms), Press4.Mode (Int32, set by the test) and
// Press4.Temperature (Double). Restart it on the same port with start({ port }).
export async function opcuaServer({ port, pki } = {}) {
  const { OPCUAServer, OPCUACertificateManager, Variant, DataType, StatusCodes } = await import('node-opcua');
  port ??= await freePort();
  pki ??= tmpDir('halberd-opcua-pki-');
  const server = new OPCUAServer({ port, hostname: '127.0.0.1', resourcePath: '/UA/Halberd', allowAnonymous: true,
    serverCertificateManager: new OPCUACertificateManager({ rootFolder: path.join(pki, 'server'), automaticallyAcceptUnknownCertificate: true }),
    userManager: { isValidUser: (u, p) => u === 'reader' && p === 'test-only' } });
  await server.initialize();
  const as = server.engine.addressSpace, ns = as.getOwnNamespace();
  const dev = ns.addObject({ organizedBy: as.rootFolder.objects, browseName: 'Press4' });
  const v = (name, dataType, value) => ns.addVariable({ componentOf: dev, nodeId: `s=Press4.${name}`, browseName: name, dataType, minimumSamplingInterval: 50,
    value: new Variant({ dataType: DataType[dataType], value }) });
  const speed = v('Speed', 'Double', 0), mode = v('Mode', 'Int32', 1), temp = v('Temperature', 'Double', 41.5);
  let n = 0;
  const tick = setInterval(() => speed.setValueFromSource(new Variant({ dataType: DataType.Double, value: ++n })), 50);
  await server.start();
  const nsIndex = ns.index;
  return {
    port, pki, nsIndex, endpoint: `opc.tcp://127.0.0.1:${port}/UA/Halberd`,
    setMode: m => mode.setValueFromSource(new Variant({ dataType: DataType.Int32, value: m })),
    setTemperature: (t, bad) => temp.setValueFromSource(new Variant({ dataType: DataType.Double, value: t }), bad ? StatusCodes.BadSensorFailure : StatusCodes.Good),
    read: name => ({ Speed: speed, Mode: mode, Temperature: temp })[name].readValue().value.value,
    async stop() { clearInterval(tick); await server.shutdown(0); },
  };
}

// An MQTT broker on a free port. Restart it on the same port with mqttBroker({ port }).
export async function mqttBroker({ port, authenticate } = {}) {
  const { Aedes } = await import('aedes');
  port ??= await freePort();
  const broker = await Aedes.createBroker(authenticate ? { authenticate } : {});
  const server = net.createServer(broker.handle);
  const sockets = new Set();
  server.on('connection', s => { sockets.add(s); s.on('close', () => sockets.delete(s)); });
  await new Promise(r => server.listen(port, '127.0.0.1', r));
  return {
    port, url: `mqtt://127.0.0.1:${port}`, broker,
    async stop() {
      for (const s of sockets) s.destroy();
      await new Promise(r => server.close(() => r()));
      await new Promise(r => broker.close(() => r()));
    },
  };
}

// Halberd's ingest (the monitor_ingest RPC): stores each file by name and fails while `down` is true.
export function ingestServer() {
  const got = new Map(), state = { down: false, calls: 0, names: [] };
  const srv = http.createServer((req, res) => {
    let b = ''; req.on('data', d => b += d); req.on('end', () => {
      state.calls++;
      if (state.down) { res.writeHead(503); return res.end('down'); }
      const j = JSON.parse(b);
      state.names.push(j.p_name);
      got.set(j.p_name, j);
      res.writeHead(200, { 'Content-Type': 'application/json' }); res.end('"stored"');
    });
  });
  return new Promise(r => srv.listen(0, '127.0.0.1', () => r({ srv, got, state, url: `http://127.0.0.1:${srv.address().port}`, stop: () => new Promise(x => srv.close(x)) })));
}
