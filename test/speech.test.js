import { test } from 'node:test';
import assert from 'node:assert';
import { speechDetector } from '../core.js';

const heard = levels => levels.map(speechDetector());

test('a pause is noticed in a quiet and in a noisy room', () => {
  for (const noise of [-60, -38]) {
    assert.deepStrictEqual(heard([noise, -15, -18, noise, noise]), [false, true, true, false, false]);
  }
});

test('noise alone is not speech, and talking at once is', () => {
  assert.ok(!heard([-32, -31, -33, -32]).some(Boolean));
  assert.ok(heard([-18])[0]);
});
