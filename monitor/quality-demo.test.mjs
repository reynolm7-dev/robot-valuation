import test from 'node:test';
import assert from 'node:assert/strict';
import { demoSite, FACTORIES } from './demo-site.mjs';
import { demoRecords } from './quality-demo.mjs';
import { attention, record } from './quality.mjs';

test('each demo factory shows a size heading out, an open hold, a certificate running out and results on its own orders', () => {
  const now = Date.parse('2026-12-24T12:00:00Z') / 1000;
  for (const factory of Object.keys(FACTORIES)) {
    const d = demoSite({ factory, now }), end = Math.floor(now / 3600) * 3600, jobs = d.settings.jobs;
    const r = demoRecords({ factory, jobs, hours: d.hours, partsCsv: factory === 'shop' ? d.partsCsv : null, qualityCsv: factory === 'shop' ? d.qualityCsv : null, end });
    const items = attention({ plans: r['inspection-plan'], measures: r.measure, certificates: r.certificate, holds: r.hold, jobs, today: '2026-12-24' });
    assert.deepEqual(items.map(i => i.id.split(':')[1]).sort(), ['cert', 'hold', 'size'], factory);
    for (const x of r.inspection) assert.ok(jobs.some(j => j.id === x.order), factory);
    assert.ok(record(r.inspection, jobs[1].id).checked > 20, factory);
  }
});

test('the examples stay with the demo\'s own orders when a person adds one or takes one away', () => {
  const jobs = demoSite({ factory: 'packing', now: Date.parse('2026-12-24T12:00:00Z') }).settings.jobs, of = list => demoRecords({ factory: 'packing', jobs: list, end: 1798113600 }), was = of(jobs);
  assert.deepEqual(of([{ id: 'jnew', name: 'Rush brackets', qty: 900 }, ...jobs]), was);
  assert.ok(!of(jobs.filter(j => j.id !== jobs[0].id)).hold.some(h => h.about === `order:${jobs[2].id}`));
});
