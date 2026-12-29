import { onTrack } from '../core.js';
import { bankSplit } from '../insights.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as c from '../core.js';
import * as s from '../sample.js';
const rows = c.parseStatement(readFileSync(new URL('../sample-statement.csv', import.meta.url), 'utf8'));
const m = c.matchStatement(rows, s.sampleLog());
const small = m.missing.filter(g => g.amount <= 500);
const state = { monthly: s.sampleMonthly, history: s.sampleLog(), gaps: m.missing, goal: s.sampleGoal };
const pairs = t => c.parseSpend(t).map(e => [e.item, e.amount]);

test('sample statement gives the hand-checked gap', () => {
  const byHand = 20*5 + 60+120+70 + 85+145+110+60 + 100*2 + 70+140 + 310 + 45*2 + 240 + 36+24 + 480;
  assert.equal(byHand, 2340);
  assert.equal(c.sum(small), byHand);
  assert.equal(small.length, 23);
  assert.deepEqual(m.missing.filter(g => g.amount > 500).map(g => g.amount), [749]);
});
test('every statement row lands in exactly one group', () =>
  assert.equal(m.matched.length + m.missing.length + m.bills.length + m.credits.length, m.read));
test('ids are unique', () => assert.equal(new Set(m.missing.map(g => g.id)).size, m.missing.length));
test('a log entry matches only once, and one day of drift is allowed', () => {
  const row = d => ({ ts: new Date(2027, 0, d, 9).toISOString(), payee: 'x', amount: 20 });
  const log = [{ id: 'a', amount: 20, ts: new Date(2027, 0, 5, 9).toISOString() }];
  const r = c.matchStatement([row(4), row(5)], log);
  assert.equal(new Date(r.missing[0].ts).getDate(), 4);
  assert.equal(c.matchStatement([row(6)], log).missing.length, 0);
  assert.equal(c.matchStatement([row(7)], log).missing.length, 1);
});
test('safe to spend is a day of the monthly limit, less today', () => {
  const r = c.safeToday(state, s.SAMPLE_NOW);
  assert.equal(r.before, 11523); assert.equal(r.today, 170);
  assert.equal(r.allowance, 600); assert.equal(r.left, 430);
});
test('savings add up every day from the first spend, today and overspending included', () => {
  const x = c.savings(state, s.SAMPLE_NOW);
  assert.equal(x.days.length, 22);   // 2 to 23 January, today counts as it happens
  assert.equal(x.month, 22 * 600 - c.safeToday(state, s.SAMPLE_NOW).before - c.safeToday(state, s.SAMPLE_NOW).today);
  const more = { ...state, history: [...state.history, { ts: s.SAMPLE_NOW.toISOString(), amount: 500 }] };
  assert.equal(c.savings(more, s.SAMPLE_NOW).month, x.month - 500);
  assert.equal(c.filledGoal(state, s.SAMPLE_NOW).saved, s.sampleGoal.saved + Math.max(0, x.total));
  assert.equal(c.savings({ ...state, history: [], gaps: [] }, s.SAMPLE_NOW).total, 0);
});
test('a goal with no date is due at the end of the month', () => {
  const p = c.goalPlan({ name: 'My goal', amount: 5000, saved: 1000, by: '' }, s.SAMPLE_NOW);
  assert.equal(p.days, 8); assert.equal(p.perMonth, 4000);
});
test('the finish date follows the saving rate', () => {
  assert.equal(c.daysToSave(6100, 100), 61);
  assert.equal(c.daysToSave(6100, 100 + 200 / 7), 48);
  assert.equal(c.daysToSave(6100, 0), null);
});
test('a goal can be bigger than the monthly limit', () => {
  const big = { name: 'iPhone', amount: 100000, saved: 0, by: '' };
  assert.deepEqual([c.goalPlan(big, s.SAMPLE_NOW, 50000).open, c.goalPlan(big, s.SAMPLE_NOW, 50000).perMonth], [true, 0]);
  assert.equal(c.goalPlan({ ...big, by: '2027-05-01' }, s.SAMPLE_NOW, 50000).open, false);
  const old = { monthly: 31000, gaps: [], history: [{ ts: new Date(2026, 10, 1).toISOString(), amount: 100000 }] };
  assert.ok(c.savings(old, s.SAMPLE_NOW).pace > 900, 'only the last 30 days set the pace');
  assert.equal(c.daysToSave(100000, 0.001), null);
});
test('running totals end on the month total', () => {
  const t = c.runningTotals(state, s.SAMPLE_NOW).at(-1);
  assert.equal(t.real, 11693); assert.equal(t.real - t.logged, 2340 + 749);
});
test('spoken amounts', () => {
  assert.deepEqual(pairs('chai bees, auto saath'), [['chai', 20], ['auto', 60]]);
  assert.deepEqual(pairs('Chai 20 and auto 60'), [['chai', 20], ['auto', 60]]);
  assert.deepEqual(pairs('chai 20 auto 60'), [['chai', 20], ['auto', 60]]);
  assert.deepEqual(pairs('fifteen rupees chai'), [['chai', 15]]);
  assert.deepEqual(pairs('lunch one hundred and fifty'), [['lunch', 150]]);
  assert.deepEqual(pairs('sabzi dedh sau aur doodh dhai sau'), [['sabzi', 150], ['doodh', 250]]);
  assert.deepEqual(pairs('₹1,240 groceries'), [['groceries', 1240]]);
  assert.deepEqual(pairs('auto twenty five'), [['auto', 25]]);
  assert.deepEqual(pairs('20 chai 60 auto'), [['chai', 20], ['auto', 60]]);
  assert.deepEqual(pairs('चाय बीस और ऑटो साठ'), [['चाय', 20], ['ऑटो', 60]]);
  assert.deepEqual(pairs('hello'), []);
});
test('statement formats', () => {
  const one = t => c.parseStatement(t)[0];
  assert.equal(one('Txn Date,Description,Amount,Type\n04-Jan-27,Tea,20.00,DR').amount, 20);
  assert.equal(one('Date,Details,Amount,Type\n2027-01-04,Refund,20,CR').credit, true);
  assert.throws(() => c.parseStatement('hello'));
  assert.equal(c.parseDate('31/02/2027'), null);
});

test('bankSplit compares logged money with unexplained money', () => {
  const history = [{ id: 'a', amount: 100 }, { id: 'b', amount: 50 }];
  const gaps = [{ amount: 20, status: 'open' }, { amount: 30, status: 'done' }, { amount: 40, status: 'flagged' }, { amount: 90, status: 'self' }];
  assert.deepEqual(bankSplit({ history, gaps, matched: ['a'] }), { logged: 130, missing: 60 });
  assert.deepEqual(bankSplit({ history, gaps: [] }), { logged: 0, missing: 0 });
});

test('onTrack says what a dated goal needs', () => {
  const now = new Date(2026, 11, 1, 12), goal = { by: '2026-12-31' };
  const at = (perDay, pace, by = goal.by) => onTrack({ by }, { perDay }, pace, now, 31000);
  assert.deepEqual(at(200, 250), { state: 'ok' });
  assert.deepEqual(at(300, 180), { state: 'short', extra: 120 });
  assert.deepEqual(at(1200, 180), { state: 'never' });
  assert.deepEqual(at(300, 0, '2026-11-30'), { state: 'past' });
});
