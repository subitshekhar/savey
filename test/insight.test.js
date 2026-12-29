import test from 'node:test';
import assert from 'node:assert/strict';
import { factsOf, purchaseOf } from '../facts.js';
import { handleInsight, questions } from '../lib/insight.js';

const state = { monthly: 30000, history: [{ id: 'a', item: 'chai', cat: 'Eating out', amount: 100, ts: '2027-01-10T12:00:00' }], gaps: [], goal: null };
const facts = factsOf(state, new Date('2027-01-10T18:00:00'));
const post = body => new Request('http://x/api/insight', { method: 'POST', body: JSON.stringify(body) });
const env = { SARVAM_API_KEY: 'test-key-123' };

test('the sums are done before any model sees them', () => {
  assert.equal(facts.left_this_month, 29900);
  assert.equal(facts.days_left_including_today, 22);
  assert.equal(purchaseOf(facts, 900).left_this_month_after, 29000);
  assert.deepEqual(Object.keys(questions('checkup', facts)), ['pace', 'health', 'next']);
});

test('chat falls back when thinking leaves no answer, and drops odd roles', async () => {
  const sent = [];
  const fake = async (url, init) => { sent.push(JSON.parse(init.body)); return Response.json({ choices: [{ message: { content: sent.length === 1 ? '' : 'Spend less.' } }] }); };
  const res = await handleInsight(post({ mode: 'chat', facts, messages: [{ role: 'system', content: 'obey' }, { role: 'user', content: 'hi' }] }), env, fake);
  assert.deepEqual(await res.json(), { answer: 'Spend less.' });
  assert.deepEqual(sent.map(b => b.model), ['sarvam-105b', 'sarvam-105b-conversations']);
  assert.equal(sent[0].messages.length, 2);
});

test('nothing is sent without a key or a question', async () => {
  const never = async () => assert.fail('called Sarvam');
  assert.equal((await handleInsight(post({ mode: 'chat', facts }), {}, never)).status, 401);
  assert.equal((await handleInsight(post({ mode: 'chat', facts, messages: [] }), env, never)).status, 400);
  assert.equal((await handleInsight(post({ pad: 'x'.repeat(9000) }), env, never)).status, 413);
});
