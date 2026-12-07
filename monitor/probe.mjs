// Quick check: connect, print identity and one second of data. Usage: node monitor/probe.mjs [host]
import { RtdeClient } from './rtde.mjs';
import { identify } from './dashboard.mjs';

const host = process.argv[2] || '127.0.0.1';
console.log(await identify(host));
const r = new RtdeClient(host);
await r.connect();
console.log('controller', await r.negotiate());
console.log(await r.setupOutputs());
let n = 0;
r.on('data', d => { if (n++ === 0) console.log(d); });
await r.start();
setTimeout(async () => { console.log('samples in 1 s:', n); await r.close(); }, 1000);
