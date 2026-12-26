import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanPayee, fromTransactions } from '../statement.js';
import { parseStatement, matchStatement } from '../core.js';
import { handleExtract } from '../lib/extract.js';

test('UPI, card and ATM narrations give a readable payee', () => {
  const cases = {
    'UPI-RAJU TEA STALL-raju@okaxis-UTIB0000123-401234567890-PAYMENT': 'Raju Tea Stall',
    'UPI/DR/401234567890/MEGHNA ME/SBIN/meghna@ybl/Payment': 'Meghna Me',
    'TO TRANSFER-UPI/DR/401234567890/Daily Basket/YESB/q123@ybl/NA': 'Daily Basket',
    'UPI/P2M/401234567890/Sri Balaji Stores/YES BANK/UPI': 'Sri Balaji Stores',
    'UPI/401234567890/Payment/blinkit.rzp@hdfcbank/HDFC BANK/abc123': 'blinkit.rzp',
    'POS 416021XXXXXX1234 SWIGGY BANGALORE': 'Swiggy Bangalore',
    'ATW-416021XXXXXX1234-S1ACWL12-MUMBAI': 'ATM cash',
    'Paid to Manjunath K Auto UPI transaction ID 4012': 'Manjunath K Auto',
    'Coca-Cola Store': 'Coca-Cola Store',
    '': 'Unknown payee'
  };
  for (const [narration, payee] of Object.entries(cases)) assert.equal(cleanPayee(narration), payee, narration);
});

test('the balance fixes a swapped debit and flags a row that does not add up', () => {
  const line = (narration, debit, credit, balance) => ({ date: '05/01/2027', narration, debit, credit, balance });
  const read = fromTransactions([
    line('Opening Balance', '', '', '1,000.00'), line('chai', '20.00', '', '980.00 Cr'), line('auto', '', '60.00', '920.00'),
    line('SALARY', '', '40,000.00', '40,920.00'), line('UPI-X-1', '10.00', '', '1.00')
  ]);
  assert.deepEqual(read.rows.map(r => r.credit), [false, false, true, false]);
  assert.equal(read.unsure, 1);
});

test('a stray space inside a date does not lose the row', () => {
  const read = fromTransactions([{ date: '18/1 2/26', narration: 'chai', debit: '1 50.00' }, { date: '18 Dec 2026', narration: 'chai', debit: '20' }]);
  assert.deepEqual(read.rows.map(r => [new Date(r.ts).getMonth(), r.amount]), [[11, 150], [11, 20]]);
});

test('newest-first statements check out too', () => {
  const read = fromTransactions([
    { date: '06-Jan-27', narration: 'b', debit: '50', balance: '850' },
    { date: '05-Jan-27', narration: 'a', debit: '100', balance: '900' }
  ]);
  assert.equal(read.unsure, 0);
  assert.equal(read.checked, 1);
});

test('mandates and card repayments are never forgotten spends', () => {
  const rows = parseStatement('Date,Narration,Withdrawal Amt.,Deposit Amt.\n05/01/27,ACH D- BAJAJ FINANCE-123456,2500,\n06/01/27,CRED Club credit card bill,9000,\n07/01/27,UPI-RAJU TEA STALL-r@ybl-401234567890-UPI,20,');
  const m = matchStatement(rows, []);
  assert.equal(m.bills.length, 2);
  assert.deepEqual(m.missing.map(x => x.payee), ['Raju Tea Stall']);
});

test('extract: starts a job, collects rows, and refuses locked or odd files', async () => {
  const post = body => new Request('http://x/api/extract', { method: 'POST', body });
  const env = { SARVAM_API_KEY: 'k' };
  const calls = [];
  const fake = async url => { calls.push(url); return Response.json(url.endsWith('/extract') ? { job_id: 'job-12345678' } : url.endsWith('/status') ? { status: 'completed' } : { result: { transactions: [1] } }); };
  assert.deepEqual(await (await handleExtract(post('%PDF-1.7 ok'), env, fake)).json(), { job: 'job-12345678' });
  const got = await handleExtract(new Request('http://x/api/extract?job=job-12345678'), env, fake);
  assert.deepEqual(await got.json(), { done: true, partial: false, transactions: [1] });
  assert.equal((await handleExtract(post('%PDF-1.7 /Encrypt 5 0 R'), env, fake)).status, 422);
  assert.equal((await handleExtract(post('hello'), env, fake)).status, 415);
  assert.equal((await handleExtract(new Request('http://x/api/extract?job=../etc'), env, fake)).status, 400);
  assert.equal((await handleExtract(post('%PDF'), {}, fake)).status, 401);
  assert.equal(calls.length, 3);
});
