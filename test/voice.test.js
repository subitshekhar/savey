import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, handle } from '../lib/savey.js';
import { findMatches, edited, removeEntry, noon } from '../changes.js';

const TODAY = '2026-12-25';
const parse = actions => parseActions(JSON.stringify({ actions }), TODAY);
const e = (id, item, amount, day, extra = {}) => ({ id, item, amount, cat: 'Eating out', sub: '', ts: noon(day).toISOString(), ...extra });

test('the sums happen in code: price per piece, shares, future dates', () => {
  const r = parse([
    { do: 'add', what: '4 chai', each: 10, count: 4, category: 'Eating out', subcategory: 'Chai and snacks' },
    { do: 'add', what: 'dinner', amount: 800, split_between: 2, date: '2026-12-24', category: 'Kitchen', subcategory: 'Ordered-in meals', app: 'swiggy' },
    { do: 'add', what: 'auto', amount: 60, date: '2027-01-02', category: 'nonsense' }
  ]);
  assert.deepEqual(r.items, [
    { item: '4 chai', amount: 40, cat: 'Eating out', sub: 'Chai and snacks' },
    { item: 'dinner', amount: 400, cat: 'Eating out', sub: 'Ordered-in meals', app: 'Swiggy', date: '2026-12-24' },
    { item: 'auto', amount: 60, cat: 'Travel', sub: 'Auto and cab' }
  ]);
  assert.equal(parseActions('sorry', TODAY), null);
});

test('matching, editing and deleting', () => {
  const log = [e('a', 'chai', 20, '2026-12-23'), e('b', '4 chai', 20, '2026-12-24'), e('c', 'auto', 60, '2026-12-24')];
  const ids = t => findMatches(log, t).map(x => x.id);
  assert.deepEqual(ids({ what: 'chais' }), ['b', 'a']);
  assert.deepEqual(ids({ what: 'chai', date: '2026-12-23' }), ['a']);
  assert.deepEqual(ids({ date: '2026-12-24', all: true }), ['b', 'c']);
  assert.deepEqual(ids({ what: 'pizza', date: '2026-12-24', all: true }), []);
  assert.equal(edited(log[0], { add_amount: 10 }).amount, 30);

  const paid = { id: 'g', payee: 'Tea Stall', item: 'chai', amount: 20, status: 'done' };
  assert.equal(edited(paid, { amount: 99, item: 'coffee' }).amount, 20);   // the bank's figure stays
  const state = { history: [...log], gaps: [paid] };
  removeEntry(state, paid);
  removeEntry(state, log[0]);
  assert.equal(paid.status, 'open');
  assert.equal(state.history.length, 2);
});

test('the server never calls Sarvam without a key, and sends words to the model', async () => {
  const req = () => new Request('http://x/api/log', { method: 'POST', headers: { 'content-type': 'application/json', 'x-savey-today': TODAY }, body: JSON.stringify({ text: 'chai 20' }) });
  assert.equal((await handle(req(), {})).status, 401);
  const used = [];
  const spy = async (url, init) => { used.push(init.headers['api-subscription-key']); return Response.json({ choices: [{ message: { content: '{"actions":[]}' } }] }); };
  const own = req(); own.headers.set('x-savey-key', 'visitor-key-123');
  await handle(own, { SARVAM_API_KEY: 'shared' }, spy);
  await handle(req(), { SARVAM_API_KEY: 'shared' }, spy);
  assert.deepEqual(used, ['visitor-key-123', 'shared']);
  const refused = async () => new Response('no', { status: 403 });
  assert.equal((await handle(req(), { SARVAM_API_KEY: 'k' }, refused)).status, 401);
  const fake = async () => Response.json({ choices: [{ message: { content: '{"actions":[{"do":"undo"}]}' } }] });
  const out = await (await handle(req(), { SARVAM_API_KEY: 'k' }, fake)).json();
  assert.equal(out.undo, true);
  assert.equal(out.heard, 'chai 20');
});
