import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { menuNames } from './page-names.mjs';

test('a sentence calls a page what the menu calls it', () => {
  assert.equal(menuNames('Approved. It is now a task on Tasks.'), 'Approved. It is now a task in the Inbox.');
  assert.equal(menuNames('and on <a href="#/tasks">Tasks</a>.'), 'and in the <a href="#/tasks">Inbox</a>.');
  assert.equal(menuNames('the price on the Stock page'), 'the price on the Materials page');
  assert.equal(menuNames("{ text: 'Open Profit', href: '#/profit/parts' }"), "{ text: 'Open Order profit', href: '#/profit/parts' }");
  assert.equal(menuNames("quotes: 'Quotes', readers: 'Readers', stock: 'Stock', profit: 'Profit' }"), "quotes: 'Quotes', readers: 'Data health', stock: 'Materials', profit: 'Order profit' }");   // the areas' names (monitor/steps.mjs), which the buttons use
  assert.equal(menuNames('Tasks finished first time. Left in stock.'), 'Tasks finished first time. Left in stock.');
});

// The sources of the app and its engine, without their comments: no sentence is left with a name the menu doesn't have.
test('no sentence in the app keeps an old name', () => {
  const files = [...readdirSync('site/app').filter(f => f.endsWith('.js')).map(f => `site/app/${f}`), ...readdirSync('monitor').filter(f => f.endsWith('.mjs') && !/\.test\./.test(f)).map(f => `monitor/${f}`).filter(f => readFileSync(f, 'utf8').startsWith('// app engine'))], left = [];
  for (const f of files) for (const line of menuNames(readFileSync(f, 'utf8')).split('\n')) {
    const code = line.replace(/^\s*\/\/.*|\s\/\/ .*$/, ''), m = /\b(?:on|On|in|In|under|Open|the|The)(?: the)? (?:<a[^>]*>)?(?:Tasks|Stock|Readers|Profit)\b/.exec(code);
    if (m) left.push(`${f}: ${code.slice(Math.max(0, m.index - 40), m.index + 60)}`); }
  assert.deepEqual(left, []);
});
