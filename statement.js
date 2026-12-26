// Turns statement rows, from a CSV or from Sarvam's reading of a PDF, into the shape the app logs.
// No AI here: narrations are cleaned, dates parsed and balances checked with plain code.
import { parseDate, money } from './core.js';

// Words in a narration that say how money moved, not who got it
const NOISE = new Set(('upi dr cr p2m p2a p2p imps neft rtgs pos ecom mmt inft bil onl ib mb to by transfer trf from payment paid sent received pay '
  + 'collect debit credit txn ref no na ok yes purchase card ach nach ecs d c').split(' '));
const BANKS = /^(?:[A-Z]{4}0[A-Z0-9]{6}|SBIN|HDFC|ICIC|UTIB|KKBK|PUNB|YESB|BARB|CNRB|IDIB|INDB|IDFB|PYTM|AIRP|UBIN|IOBA|BKID)$/i;
const BANK_NAMES = /^(?:(?:yes|axis|hdfc|icici|kotak|state|union|canara|indian|federal|idfc|indusind|paytm payments?|airtel payments?) bank.*|bank of .*|sbi)$/i;

const tidy = s => s.replace(/\s+/g, ' ').trim().slice(0, 40);
const title = s => (s === s.toUpperCase() ? s.toLowerCase().replace(/(^|\s)\p{L}/gu, c => c.toUpperCase()) : s);

// "UPI-RAJU TEA STALL-raju@okaxis-UTIB0000123-401234567890-PAYMENT" gives "Raju Tea Stall"
export function cleanPayee(narration) {
  // SBI puts "TO TRANSFER-" in front of the real narration
  const text = String(narration || '').replace(/\s+/g, ' ').trim().replace(/^(to|by) (transfer|clearing)[ -]*/i, '');
  if (!text) return 'Unknown payee';
  if (/\b(atm|atw|nwd|eaw)\b|cash (wdl|withdrawal)/i.test(text)) return 'ATM cash';
  const card = text.match(/^(?:POS|ECOM|VPS|MPS)[ /-]+(?:[\dX*]{4,}[ /-]+)*(.+)$/i);
  const app = text.match(/^(?:paid to|sent to|received from|money sent to)\s+(.+?)(?:\s+(?:upi|transaction|utr|debited|credited|ref)\b.*)?$/i);
  if (app) return title(tidy(app[1]));
  const body = card ? card[1] : text;
  // Only split on hyphens when the narration is built from them, so "Coca-Cola" survives
  const parts = body.split(body.includes('/') ? /\// : (body.match(/-/g) || []).length > 1 || /^(upi|neft|imps|ach|nach|rtgs)\b/i.test(body) ? /-/ : /\n/).map(p => p.trim()).filter(Boolean);
  // What follows the UPI ID is the bank and reference numbers, so the name is looked for before it
  const at = parts.findIndex(p => p.includes('@'));
  const name = parts.slice(0, at < 0 ? parts.length : at).find(p => /\p{L}{2}/u.test(p) && !p.includes('@') && !BANKS.test(p) && !BANK_NAMES.test(p)
    && !/\d{6,}/.test(p) && !p.toLowerCase().split(/[\s.]+/).every(w => NOISE.has(w)));
  const handle = parts[at]?.split('@')[0];
  return title(tidy(name || handle || body)) || 'Unknown payee';
}

// Loan and bill mandates, card repayments and money to yourself are not forgotten spends
export const isFixed = narration => /\b(ach|nach|ecs|emi|rent|loan|insurance|electricity|broadband|sip|mutual fund)\b|credit ?card (bill|payment)|\bcred[ .]club\b|\bcc ?(bill|payment)\b|\bself\b|own account/i.test(String(narration));

// The running balance proves each row. It fixes a debit read as a credit, and counts rows that don't add up.
export function checkBalances(rows) {
  const near = (a, b) => Math.abs(a - b) < 0.01;
  const effect = r => (r.credit ? r.amount : -r.amount);
  const fits = step => rows.filter((r, i) => {
    const before = rows[i - step];
    return before && r.balance != null && before.balance != null && near(Math.abs(r.balance - before.balance), r.amount);
  }).length;
  const step = fits(-1) > fits(1) ? -1 : 1; // -1: newest first
  let checked = 0, unsure = 0;
  const fixed = rows.map((r, i) => {
    const before = rows[i - step];
    if (!before || r.balance == null || before.balance == null) return r;
    checked++;
    const change = r.balance - before.balance;
    if (near(change, effect(r))) return r;
    if (near(change, -effect(r))) return { ...r, credit: !r.credit };
    unsure++;
    return r;
  });
  return { rows: fixed, checked, unsure };
}

// Sarvam copies each line as printed: {date, time, narration, debit, credit, balance}
export function fromTransactions(list) {
  const read = [];
  let skipped = 0;
  for (const t of Array.isArray(list) ? list : []) {
    const narration = String(t?.narration || '').replace(/\s+/g, ' ').trim();
    if (/^(opening|closing) balance|^(brought|carried) forward|^(b\/f|c\/f)$|^(grand )?total\b/i.test(narration)) continue;
    const debit = money(t?.debit), credit = money(t?.credit);
    // Reading a page can put a stray space inside a number: "18/1 2/26"
    const close = v => String(v || '').trim().replace(/(?<=[\d/:.-])\s+(?=[\d/:.-])/g, '');
    const time = close(t?.time);
    const date = parseDate(close(t?.date), time);
    if (!date || !(debit || credit)) { skipped++; continue; }
    const balance = String(t.balance ?? '').trim();
    read.push({
      ts: date.toISOString(), hasTime: /\d:\d\d/.test(time), payee: cleanPayee(narration), amount: debit || credit, credit: !debit,
      balance: balance ? money(balance) * (/^-|dr\.?$/i.test(balance) ? -1 : 1) : null, ...(isFixed(narration) ? { bill: true } : {})
    });
  }
  const { rows, checked, unsure } = checkBalances(read);
  return { rows: rows.map(({ balance, ...r }) => r), checked, unsure, skipped };
}
