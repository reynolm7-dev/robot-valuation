import test from 'node:test';
import assert from 'node:assert/strict';
import { csvText } from '../site/app/download.js';

test('a file\'s cells keep commas, quotes and line breaks, and a note can\'t run as a formula', () => {
  assert.equal(csvText([['Finding', 'EUR'], ['Slow, but "fine"', 487], [null, 0], ['two\nlines', -3]]), 'Finding,EUR\r\n"Slow, but ""fine""",487\r\n,0\r\n"two\nlines",-3\r\n');
  assert.equal(csvText([['=HYPERLINK("x")'], ['+1'], ['@now'], ['-cmd']]), '"\'=HYPERLINK(""x"")"\r\n"\'+1"\r\n"\'@now"\r\n"\'-cmd"\r\n');
});
