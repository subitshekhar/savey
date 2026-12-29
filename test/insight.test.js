import test from 'node:test';
import assert from 'node:assert/strict';
import { factsOf, purchaseOf, askedAmount, isFollowUp } from '../facts.js';
import { handleInsight, questions } from '../lib/insight.js';

const state = { monthly: 30000, history: [{ id: 'a', item: 'chai', cat: 'Eating out', amount: 100, ts: '2027-01-10T12:00:00' }], gaps: [], goal: null };
const facts = factsOf(state, new Date('2027-01-10T18:00:00'));
const post = body => new Request('http://x/api/insight', { method: 'POST', body: JSON.stringify(body) });
const env = { SARVAM_API_KEY: 'test-key-123' };

test('the sums are done before any model sees them', () => {
  assert.equal(facts.left_this_month, 29900);
  assert.equal(facts.days_left_including_today, 22);
  assert.equal(facts.left_today, 868);
  const over = factsOf({ ...state, monthly: 50 }, new Date('2027-01-10T18:00:00'));
  assert.deepEqual([over.left_today, over.over_month_limit_by], [0, 50]);
  const p = purchaseOf({ ...state, goal: { name: 'Goa', amount: 25000, saved: 5000 } }, new Date('2027-01-10T18:00:00'), 500);
  assert.deepEqual([p.left_this_month_after, p.goal.saved_before - p.goal.saved_after], [29400, 500]);
  assert.ok(p.goal.delay_days > 0);
  assert.equal(askedAmount('If I were to spend 2,000 rupees today, how will it affect my goal?'), 2000);
  assert.equal(askedAmount('can I buy shoes for 2k'), 2000);
  assert.equal(askedAmount('how much can I spend in 20 days?'), null);
  assert.equal(askedAmount('What should I cut?'), null);
  assert.ok(isFollowUp('पर अगर मैं खरीद लेता हूँ तो मेरा goal कितने दिन आगे shift होगा?'));
  assert.ok(!isFollowUp('What should I cut?'));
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
  assert.equal((await handleInsight(post({ pad: 'x'.repeat(21_000) }), env, never)).status, 413);
});

test('a chosen language is answered in English, then translated', async () => {
  const sent = [];
  const fake = async (url, init) => {
    const body = JSON.parse(init.body);
    sent.push(body.model);
    return Response.json(url.endsWith('/translate') ? { translated_text: `[${body.target_language_code}] ${body.input}` } : { choices: [{ message: { content: 'You have ₹430.' } }] });
  };
  const res = await handleInsight(post({ mode: 'chat', lang: 'ta', facts, messages: [{ role: 'user', content: 'How much today?' }] }), env, fake);
  assert.deepEqual(await res.json(), { answer: '[ta-IN] You have ₹430.', english: 'You have ₹430.' });
  assert.deepEqual(sent, ['sarvam-105b', 'sarvam-translate:v1']);
});
