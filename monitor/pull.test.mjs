import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';

// A pretend database: answers what pull.mjs and publish.mjs ask for, and keeps what they send.
async function database(tables) {
  const asked = [], sent = [];
  const server = http.createServer((q, r) => {
    const url = new URL(q.url, 'http://x'), table = url.pathname.split('/').pop(); asked.push(q.url); let body = '';
    q.on('data', d => { body += d; }).on('end', () => {
      if (q.method === 'POST') { sent.push(JSON.parse(body)); r.writeHead(204).end(); return; }
      if (!tables[table]) { r.writeHead(404, { 'Content-Type': 'application/json' }).end('{"code":"PGRST205","message":"no such table"}'); return; }
      const after = +(url.searchParams.get('id') || '').replace('gt.', '') || 0;
      r.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(tables[table].filter(x => table !== 'monitor_uploads' || x.id > after)));
    });
  });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  return { url: `http://127.0.0.1:${server.address().port}`, asked, sent, close: () => server.close() };
}
const run = (db, script, ...args) => new Promise(done => {
  const p = spawn(process.execPath, [new URL(script, import.meta.url).pathname, ...args], { env: { ...process.env, SUPABASE_URL: db.url, SUPABASE_SECRET_KEY: 'sb_secret_test', NO_PROXY: '127.0.0.1' } });
  let out = ''; p.stdout.on('data', d => { out += d; }); p.stderr.on('data', d => { out += d; }); p.on('close', code => done({ code, out }));
});
const uploads = [{ id: 1, name: 'summary-1.json', body: { periodFrom: 'x' } }, { id: 2, name: '../../evil.json', body: {} }];

test('pull.mjs brings the register and the robots’ names with the uploads', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'halberd-pull-'));
  const db = await database({ monitor_sites: [{ id: 's1', settings: { robots: { A1: { name: 'Press tending' } } } }], monitor_uploads: uploads,
    monitor_machine_links: [{ machine_id: 'HM-1', source: 'controller', name: 'A1', from: null, to: '2027-01-09T00:00:00+00:00', wrong: false }], monitor_machines: [{ id: 'HM-1', name: 'Cell 1', alias: 'A1' }] });
  const { code, out } = await run(db, './pull.mjs', '--site', 'cell-3', '--out', dir); db.close();
  assert.equal(code, 0, out);
  assert.deepEqual(fs.readdirSync(dir).sort(), ['.pulled', 'register.json', 'summary-1.json']);
  const kept = JSON.parse(fs.readFileSync(path.join(dir, 'register.json'), 'utf8'));
  assert.equal(kept.robots.A1.name, 'Press tending');
  assert.equal(kept.machines[0].links[0].from, null); assert.equal(kept.machines[0].links[0].to, Date.UTC(2027, 0, 9) / 1000);
  assert.ok(db.asked.filter(q => /machine|uploads/.test(q)).every(q => /site_id=eq\.s1/.test(q)), 'only this site’s');
});
test('pull.mjs works on a database with no register, and stops on any other refusal', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'halberd-pull-')), sites = [{ id: 's1', settings: {} }];
  const db = await database({ monitor_sites: sites, monitor_uploads: uploads }), a = await run(db, './pull.mjs', '--site', 'cell-3', '--out', dir); db.close();
  assert.equal(a.code, 0, a.out); assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, 'register.json'), 'utf8')).machines, []);
  const odd = await database({ monitor_sites: sites, monitor_uploads: uploads, monitor_machine_links: [] }), b = await run(odd, './pull.mjs', '--site', 'cell-3', '--out', dir); odd.close();
  assert.notEqual(b.code, 0, 'half a register is not taken for none');
});
test('publish.mjs titles a report by the robot it is for, whatever the robot is called', async () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'halberd-publish-')), 'r.html');
  fs.writeFileSync(file, '<meta name="halberd-robot" content="A1"><p>Old serial 7 press, UR5e, serial A1.</p>');
  const db = await database({ monitor_sites: [{ id: 's1' }] }), { code, out } = await run(db, './publish.mjs', '--site', 'cell-3', '--file', file, '--week-ending', '2027-01-10'); db.close();
  assert.equal(code, 0, out); assert.equal(db.sent[0].title, 'Weekly robot health report, serial A1');
});
