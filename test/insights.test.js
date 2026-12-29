import { goalStatus } from '../core.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { inPeriod, fold, byWeekday, grade, limitScore, namedScore } from '../insights.js';

const now = new Date(2027, 0, 23, 20);   // a Saturday
const on = (day, amount) => ({ ts: new Date(2027, 0, day, 12).toISOString(), amount });

test('7 days is today and the six before; the month starts on the 1st', () => {
  const rows = [on(1, 1), on(16, 2), on(17, 3), on(23, 4), on(24, 5)];
  assert.deepEqual(inPeriod(rows, '7d', now).map(r => r.amount), [3, 4]);
  assert.deepEqual(inPeriod(rows, 'month', now).map(r => r.amount), [1, 2, 3, 4]);
});

test('weekdays are averaged over how often each one happened', () => {
  const days = byWeekday([on(1, 400), on(8, 200), on(4, 90)], 'month', now);
  assert.deepEqual([days[4].times, days[4].average], [4, 150]);   // Fridays 1, 8, 15, 22
  assert.deepEqual([days[0].times, days[0].average], [3, 30]);    // Mondays 4, 11, 18
});

test('small slices are added together', () => {
  const list = 'abcdefg'.split('').map((k, i) => [k, 7 - i]);
  assert.deepEqual(fold(list).at(-1), ['Everything else', 3]);
  assert.equal(fold(list.slice(0, 6)).length, 6);
});

const state = extra => ({ history: [], gaps: [], goal: null, monthly: 3100, ...extra });

test('within limit counts days from the first spend, today included', () => {
  const l = limitScore(state({ history: [on(20, 50), on(21, 300)] }), now);
  assert.deepEqual([l.days.length, l.within, l.score], [4, 3, 75]);
  assert.equal(limitScore(state(), now).score, null);
});

test('named is by money, and stays under 100 while anything is unnamed', () => {
  const s = state({ history: [on(20, 999)], gaps: [{ ...on(21, 1), status: 'open' }] });
  assert.equal(namedScore(s, now).score, 99);
  s.gaps[0].status = 'done';
  assert.equal(namedScore(s, now).score, 100);
});


test('grades', () => assert.deepEqual([null, 75, 74, 50, 49].map(grade), ['none', 'good', 'watch', 'watch', 'low']));

test('the goal has one status for both screens', () => {
  assert.equal(goalStatus(state(), now), null);
  const goal = { name: 'x', amount: 3000, saved: 0, by: '2027-12-31' };
  const history = [17, 18, 19, 20, 21, 22, 23].map(d => on(d, 100));
  assert.equal(goalStatus(state({ goal, history, monthly: 31000 }), now).tone, 'good');
  assert.equal(goalStatus(state({ goal, history, monthly: 31000 }), now).score, 100);
  const behind = goalStatus(state({ goal: { ...goal, amount: 10000000 }, history, monthly: 31000 }), now).score;
  assert.ok(behind >= 0 && behind < 100);
  assert.equal(goalStatus(state({ goal: { ...goal, amount: 10000000 }, history, monthly: 31000 }), now).tone, 'watch');
  assert.equal(goalStatus(state({ goal: { ...goal, amount: 10000000 }, history, monthly: 500 }), now).tone, 'low');
});
