// Finding and changing logged spends that were described by voice. Pure functions.
import { dayGap } from './core.js';

// What the user can change: their own log, and statement payments they have named
export const loggedEntries = s => [...s.history, ...s.gaps.filter(g => g.status === 'done')];

export const isoDay = d => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
export const noon = day => new Date(`${day}T12:00`);

const SKIP = ['and', 'the', 'for', 'wala', 'wali'];
const singular = w => (w.length > 3 ? w.replace(/s$/, '') : w);

// Newest first. With nothing described, the one logged last.
export function findMatches(entries, { what, amount, date, all }) {
  const newest = (a, b) => (b.loggedAt || 0) - (a.loggedAt || 0) || new Date(b.ts) - new Date(a.ts);
  if (!what && amount == null && !date) return all ? [] : [...entries].sort(newest).slice(0, 1);
  const numbers = entries
    .filter(e => (amount == null || e.amount === amount) && (!date || dayGap(e.ts, noon(date)) === 0))
    .sort((a, b) => new Date(b.ts) - new Date(a.ts));
  if (!what) return numbers;
  const wanted = what.split(/\s+/).filter(w => w.length > 2 && !SKIP.includes(w)).map(singular);
  // The entries sharing the most words. Names and apps come first: "auto" must not pull in a cab
  // just because both are filed under "Auto and cab".
  const best = textOf => {
    const scored = numbers.map(e => {
      const has = textOf(e).toLowerCase().split(/[^\p{L}\p{N}]+/u).map(singular);
      return [e, wanted.filter(w => has.some(x => x.startsWith(w))).length];
    });
    const top = Math.max(0, ...scored.map(x => x[1]));
    return top ? scored.filter(x => x[1] === top).map(x => x[0]) : [];
  };
  let named = best(e => `${e.item} ${e.app || ''}`);
  if (!named.length) named = best(e => `${e.cat} ${e.sub || ''}`);
  // The entry may use another word ("sabzi", "vegetables"), so fall back to the amount or date.
  // Never for "all", which would sweep up unrelated spends.
  return named.length || all || (amount == null && !date) ? named : numbers;
}

// The entry as it would be after an edit. A statement payment keeps the bank's amount and date.
export function edited(entry, { add_amount, amount, date, ...fields }) {
  const next = { ...entry, ...fields };
  if ('payee' in entry) return next;
  if (amount) next.amount = amount;
  else if (add_amount) next.amount = Math.round((entry.amount + add_amount) * 100) / 100;
  if (date) next.ts = noon(date).toISOString();
  return next;
}

export function removeEntry(s, entry) {
  if ('payee' in entry) {
    const gap = s.gaps.find(g => g.id === entry.id);
    gap.status = 'open'; delete gap.item; delete gap.cat; delete gap.sub;
  } else s.history = s.history.filter(e => e.id !== entry.id);
}
