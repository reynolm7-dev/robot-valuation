import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { once } from 'node:events';
import { RtdeClient } from './rtde.mjs';

const packet = (command, body = Buffer.alloc(0)) => {
  const header = Buffer.alloc(3);
  header.writeUInt16BE(body.length + 3, 0);
  header.writeUInt8(command, 2);
  return Buffer.concat([header, body]);
};

test('RTDE client negotiates, subscribes and decodes a controller data packet', async () => {
  const server = net.createServer(socket => {
    let buffered = Buffer.alloc(0);
    socket.on('data', chunk => {
      buffered = Buffer.concat([buffered, chunk]);
      while (buffered.length >= 3) {
        const size = buffered.readUInt16BE(0);
        if (buffered.length < size) break;
        const command = buffered.readUInt8(2);
        const body = buffered.subarray(3, size);
        buffered = buffered.subarray(size);
        if (command === 86) socket.write(packet(86, Buffer.from([1])));
        else if (command === 118) {
          const version = Buffer.alloc(16);
          version.writeUInt32BE(5,0); version.writeUInt32BE(15,4); version.writeUInt32BE(2,8);
          socket.write(packet(118, version));
        } else if (command === 79) {
          const names = body.subarray(8).toString('latin1').split(',');
          const types = names.map(name => name === 'timestamp' ? 'DOUBLE' : name === 'runtime_state' ? 'INT32' : 'NOT_FOUND').join(',');
          socket.write(packet(79, Buffer.concat([Buffer.from([1]),Buffer.from(types,'latin1')])));
        }
        else if (command === 83) {
          socket.write(packet(83, Buffer.from([1])));
          const data = Buffer.alloc(13);
          data.writeUInt8(1,0); data.writeDoubleBE(123.5,1); data.writeInt32BE(2,9);
          setTimeout(() => socket.write(packet(85,data)), 5);
        } else if (command === 80) socket.write(packet(80, Buffer.from([1])));
      }
    });
  });
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  const address = server.address();
  const client = new RtdeClient('127.0.0.1',{port:address.port,timeoutMs:1000});
  try {
    await client.connect();
    const version = await client.negotiate();
    assert.deepEqual(version,{major:5,minor:15,bugfix:2,build:0});
    // Ask for two known RTDE fields; the fake controller returns the matching recipe types.
    const received = once(client,'data');
    await client.setupOutputs(['timestamp','runtime_state'],10);
    await client.start();
    const [sample] = await received;
    assert.equal(sample.timestamp,123.5);
    assert.equal(sample.runtime_state,2);
  } finally {
    await client.close().catch(()=>{});
    await new Promise(resolve=>server.close(resolve));
  }
});
