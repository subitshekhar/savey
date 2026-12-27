import test from 'node:test';
import assert from 'node:assert/strict';
import { limiter, otherSite } from '../lib/limit.js';

const from = origin => new Request('https://savey.test/api/log', { method: 'POST', headers: origin ? { origin } : {} });

test('only the app itself may post to the server', () => {
  assert.equal(otherSite(from('https://savey.test')), false);
  assert.equal(otherSite(from()), false);
  assert.equal(otherSite(from('https://elsewhere.test')), true);
  assert.equal(otherSite(from('null')), true);
});

test('a visitor is limited, and allowed again after the window', t => {
  t.mock.method(Date, 'now', () => clock);
  let clock = 0;
  const limited = limiter(2, 1000);
  const call = () => limited(from());
  assert.deepEqual([call(), call(), call(), call()], [false, false, true, true]);
  clock = 1000;
  assert.equal(call(), false);
});
