import test from 'node:test';
import assert from 'node:assert/strict';
import { siteLead, moneyLead, missedText } from './lead.mjs';

const say = x => siteLead(x).map(s => s.t).join('');
const cell = { name: 'Cell 3: deburr and pack', title: 'It keeps stopping after a current jump on the elbow', href: '#/finding/a', source: 'check' };

test('how the site is going, then the most urgent thing by name', () => {
  assert.equal(say({ out: 1.01, late: 1, top: cell, whole: true }), 'Output over the last 7 days is at its normal, but one order will be late. Start with Cell 3: deburr and pack. It keeps stopping after a current jump on the elbow.');
  assert.deepEqual(siteLead({ out: 1, top: cell }).filter(s => s.href), [{ t: cell.name, href: cell.href }]);
});
test('a late order that is itself the first thing is said once', () => {
  assert.equal(say({ out: 1, late: 1, top: { name: 'Bearing caps', title: 'The order will be late', href: '#/job/j3', source: 'order' }, whole: true }), 'Output over the last 7 days is at its normal. Start with Bearing caps. The order will be late.');
});
test('low output is said as a share, of a target only where there is one', () => {
  assert.match(say({ out: 0.8, target: true, whole: true }), /^Output over the last 7 days is 80% of target/);
  const none = say({ out: 0.8, late: 2, whole: true }); assert.match(none, /is 80% of a normal week, and two orders will be late\./); assert.doesNotMatch(none, /plan|target/);
});
test('all well is said only when it is known', () => {
  const calm = /Nothing needs anyone/;
  assert.match(say({ out: 1, whole: true }), calm);
  assert.doesNotMatch(say({ out: 1, whole: false }), calm);                      // the rest of the inbox is still loading
  assert.doesNotMatch(say({ out: 1, whole: true, missed: ['Materials'] }), calm);
  assert.doesNotMatch(say({ out: 1, whole: true, last: 'Thu 31 Dec, 19:00' }), calm);
  assert.doesNotMatch(say({ whole: true, learning: true }), calm);
});
test('UX-OV-3: a robot that sends nothing is named, and all is not well', () => {
  const one = say({ out: 1, quiet: ['Cell 2'], whole: true }); assert.match(one, /Cell 2 is not sending data\./); assert.doesNotMatch(one, /Nothing needs anyone/);
  assert.match(say({ out: 1, quiet: ['Cell 2', 'Cell 3'], whole: true }), /Two robots are not sending data\./);
  assert.match(say({ out: 1, last: 'Thu 31 Dec, 19:00', whole: true }), /No reading has come since Thu 31 Dec, 19:00\./);
});
test('unknown output is never said as 0, and an unnamed item still has its link', () => {
  assert.equal(say({ out: null, whole: true }), 'Nothing needs anyone.');
  assert.equal(say({ out: null, learning: true }), 'Halberd is still learning what is normal here.');
  assert.deepEqual(siteLead({ out: null, top: { name: '', title: 'Service overdue', href: '#/x' } }), [{ t: 'Start with this: ' }, { t: 'Service overdue', href: '#/x' }, { t: '.' }]);
});

const pay = x => moneyLead(x).map(s => s.t).join(''), hinge = { name: 'Bearing caps', href: '#/job/j3' };
test('Command names the late order and links to it', () => {
  assert.equal(pay({ open: 4, late: [hinge], yes: 2 }), 'Bearing caps will be late, one of four open orders, and two things wait for your yes.');
  assert.deepEqual(moneyLead({ open: 4, late: [hinge], yes: 2 })[0], { t: 'Bearing caps', href: '#/job/j3' });
  assert.equal(pay({ open: 1, late: [hinge], yes: 0 }), 'Bearing caps, the only open order, will be late, and nothing waits for your yes.');
  assert.equal(pay({ open: 40, late: [hinge, hinge, hinge], yes: 1 }), 'Bearing caps and two more of 40 open orders will be late, and one thing waits for your yes.');
});
test('Command with nothing late, no order, or approvals not known', () => {
  assert.equal(pay({ open: 4, late: [], yes: 0 }), 'All four open orders are on time, and nothing waits for your yes.');
  assert.equal(pay({ open: 1, late: [], yes: null }), 'The open order is on time.');
  assert.equal(pay({ open: 0, late: [], yes: 0 }), 'No order is open, and nothing waits for your yes.');
  assert.doesNotMatch(pay({ open: 0, late: [], yes: 0, missed: ['Materials'] }), /nothing waits/);   // one of the lists was not read
  assert.match(pay({ open: 0, late: [], yes: 3, missed: ['Materials'] }), /at least three things wait/);
});
test('what could not be checked is named', () => {
  assert.equal(missedText([]), ''); assert.equal(missedText(['Materials']), 'Materials could not be checked. Reload the page to try again.');
  assert.equal(missedText(['Materials', 'Quality', 'People']), 'Materials, Quality and People could not be checked. Reload the page to try again.');
});
