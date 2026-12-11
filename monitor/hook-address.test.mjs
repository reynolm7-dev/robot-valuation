import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hookHost, publicIp } from '../supabase/functions/hook-relay/address.js';

test('hook addresses: public https names on port 443 only', () => {
  for (const u of ['https://localhost./x', 'https://0x7f.1/x', 'https://2130706433/x', 'https://127.0.0.1.nip.io/x',
    'https://metadata.google.internal./x', 'https://example.com:5432/x', 'http://example.com/x', 'https://10.0.0.5/x', 'https://[::1]/x'])
    assert.equal(hookHost(u), null, u);
  assert.equal(hookHost('https://Hooks.Zapier.com/hooks/catch/1/x'), 'hooks.zapier.com');
  assert.equal(hookHost('https://api.example.com:443/wo?x=1'), 'api.example.com');
});

test('resolved addresses: private, loopback, metadata and reserved are refused', () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.4', '169.254.169.254', '100.64.0.1',
    '0.0.0.0', '224.0.0.1', '255.255.255.255', '198.18.0.1', '::1', '::', 'fe80::1', 'fc00::1', 'fd12:3456::1', '::ffff:10.0.0.1',
    '::ffff:a00:1', '2002:7f00:1::', '2001::1', '2001:db8::1', '64:ff9b::a00:1', 'nonsense', '1.2.3', '1.2.3.256'])
    assert.equal(publicIp(ip), false, ip);
  for (const ip of ['8.8.8.8', '172.32.0.1', '52.1.2.3', '2606:4700::1111', '2a00:1450:4001:80b::200e'])
    assert.equal(publicIp(ip), true, ip);
});
