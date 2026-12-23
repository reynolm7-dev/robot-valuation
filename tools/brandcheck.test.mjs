import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// The brand check installs Pillow into an environment of its own and starts again there. An environment's Python is a link to
// the computer's own, so the two look the same by path: on GitHub every reading after the first stopped for that reason.
test('the brand check tells the computer\'s Python from the one in its own environment', () => {
  const dir = mkdtempSync(join(tmpdir(), 'brandcheck-')), script = join(dir, 'scripts', 'brandcheck.py');
  try {
    mkdirSync(join(dir, 'scripts')); cpSync('.claude/skills/brand-check/scripts/brandcheck.py', script);
    execFileSync('python3', ['-m', 'venv', '--without-pip', join(dir, '.venv')]);
    const ask = python => execFileSync(python, ['-c', `import sys; sys.path.insert(0, sys.argv[1]); import brandcheck; print(brandcheck.in_own_env())`, join(dir, 'scripts')], { encoding: 'utf8', env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } }).trim();
    assert.equal(ask('python3'), 'False');
    assert.equal(ask(join(dir, '.venv', 'bin', 'python')), 'True');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
