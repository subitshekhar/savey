import test from 'node:test';
import assert from 'node:assert/strict';
import { otherSite } from '../lib/limit.js';

const from = origin => new Request('https://savey.test/api/log', { method: 'POST', headers: origin ? { origin } : {} });

test('only the app itself may post to the server', () => {
  assert.equal(otherSite(from('https://savey.test')), false);
  assert.equal(otherSite(from()), false);
  assert.equal(otherSite(from('https://elsewhere.test')), true);
  assert.equal(otherSite(from('null')), true);
});
