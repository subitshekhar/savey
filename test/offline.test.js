import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = file => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

test('every script the app loads is saved for offline use', () => {
  const shell = read('sw.js').match(/const SHELL = \[(.*)\]/)[1];
  const seen = new Set(), queue = ['app.js'];
  while (queue.length) {
    const file = queue.pop();
    if (seen.has(file)) continue;
    seen.add(file);
    assert.ok(shell.includes(`'/${file}'`), `${file} is missing from SHELL in sw.js`);
    for (const [, next] of read(file).matchAll(/^(?:import|export)\b.*?from '\.\/([\w-]+\.js)'/gm)) queue.push(next);
  }
  assert.ok(seen.size > 3);
});
