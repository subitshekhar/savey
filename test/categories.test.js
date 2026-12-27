import test from 'node:test';
import assert from 'node:assert/strict';
import * as c from '../core.js';
import { guessCat, migrate } from '../categories.js';
import { findMatches } from '../changes.js';

const now = new Date(2026, 11, 25, 18);
const spend = (id, item, amount, extra) => ({ id, item, amount, ts: now.toISOString(), sub: '', ...extra });

test('typed spends get a subcategory and the app', () => {
  const one = t => { const { item, amount, sub, app } = c.parseSpend(t)[0]; return [item, amount, sub, app]; };
  assert.deepEqual(one('milk from blinkit 60'), ['milk', 60, 'Milk and dairy', 'Blinkit']);
  assert.deepEqual(one('swiggy 400'), ['swiggy order', 400, 'Ordered-in meals', 'Swiggy']);
  assert.deepEqual(one('instamart se doodh 30'), ['doodh', 30, 'Milk and dairy', 'Swiggy Instamart']);
  assert.deepEqual(one('chai 20'), ['chai', 20, 'Chai and snacks', undefined]);
});

test('bills and transfers never eat into the limits', () => {
  const state = { monthly: 500 * new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate(), gaps: [], goal: null, history: [spend('a', 'chai', 20, { cat: 'Eating out' }), spend('b', 'rent', 9000, { cat: 'Bills and EMIs' })] };
  assert.equal(c.safeToday(state, now).left, 480);
  assert.equal(c.weekSpend(state, now), 20);
  assert.equal(c.runningTotals(state, now).at(-1).real, 20);
});

test('old categories move over once, and keep what they can', () => {
  const old = (item, cat) => ({ item, cat });
  const state = migrate({ history: [old('nail cut', 'Health'), old('lunch at yumi', 'Food'), old('cigarettes', 'Shopping'), old('chai', 'Fun')], gaps: [{ payee: 'x', status: 'open' }], rules: { x: old('groceries', 'Groceries') } });
  assert.deepEqual(state.history.map(e => [e.cat, e.sub]), [['Lifestyle', 'Salon and grooming'], ['Eating out', 'Restaurant and cafe meals'], ['Other', ''], ['Leisure', '']]);
  assert.equal(state.rules.x.sub, 'Groceries and ration');
  const before = JSON.stringify(state);
  assert.equal(JSON.stringify(migrate(state)), before);
});

test('deleting autos never offers a cab, but a category name still works', () => {
  const log = [spend('a', 'auto', 60, { cat: 'Travel', sub: 'Auto and cab' }), spend('b', 'cab home', 265, { cat: 'Travel', sub: 'Auto and cab' }), spend('c', 'milk', 60, { cat: 'Kitchen', sub: 'Milk and dairy', app: 'Blinkit' })];
  const ids = what => findMatches(log, { what, all: true }).map(e => e.id).sort();
  assert.deepEqual(ids('auto'), ['a']);
  assert.deepEqual(ids('travel'), ['a', 'b']);
  assert.deepEqual(ids('blinkit order'), ['c']);
});

test('shop names on a statement', () => {
  assert.equal(guessCat('Metro Card Recharge').sub, 'Metro, bus and train');
  assert.equal(guessCat('Threadline Clothing').sub, 'Clothes and footwear');
  assert.equal(guessCat('Q70443 QR Merchant').sure, false);
});
