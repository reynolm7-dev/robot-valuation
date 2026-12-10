import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { alertEmail } from '../site/app/alert-preview.js';

const sql = fs.readFileSync(new URL('../supabase/alerts.sql', import.meta.url), 'utf8');
const sqlText = sql.replace(/''/g, "'");

test('the alert preview in the app uses the same wording as the email the database sends', () => {
  const e = alertEmail({ robot: { model: 'UR5e', serial: '1' }, periodFrom: '2026-12-09T18:00:00Z',
    findings: [{ check: 'Safety stops', level: 'act', detail: '4 stops' }, { check: 'Elbow joint current', level: 'act', detail: 'up 30%' }, { check: 'Grip time', level: 'act', detail: 'x' }] }, 'Plant');
  assert.equal(e.subject, 'Act now: Safety stops and 1 more, UR5e 1 (Plant)');
  assert.match(e.text, /^UR5e 1 at Plant needs action\. In the hour starting 2026-12-09 18:00 \(UTC\):/);
  assert.doesNotMatch(e.text, /Grip time/);
  for (const line of e.text.split('\n').slice(4).filter(Boolean)) assert.ok(sqlText.includes(line), `alerts.sql has: ${line}`);
  assert.ok(sqlText.includes("'Act now: %s%s, %s (%s)'"));
  assert.ok(sqlText.includes("'%s at %s needs action. In the hour starting %s (UTC):'"));
  assert.equal(alertEmail({ findings: [{ check: 'Safety stops', level: 'watch' }] }, 'Plant'), null);
});
