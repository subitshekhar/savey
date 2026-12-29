// All the money logic. Pure functions, no page and no network, so it can be tested on its own.

import { EXEMPT, findApp, guessCat } from './categories.js';
import { cleanPayee, isFixed } from './statement.js';

export const SMALL = 500;       // banks can skip the SMS at or below this
const DAY = 86400000;
const MONTH_DAYS = 30.44;

export const startOfDay = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
export const dayGap = (a, b) => Math.round((startOfDay(b) - startOfDay(a)) / DAY);
const sum = rows => rows.reduce((s, r) => s + r.amount, 0);
export { sum };

export const isBill = text => /\b(rent|emi|loan|insurance|electricity|broadband)\b/i.test(text);

// --- "chai bees, auto saath" ------------------------------------------------
const NUM = {};
('zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'
  .split(' ')).forEach((w, i) => NUM[w] = i);
Object.assign(NUM, { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
  ek: 1, do: 2, teen: 3, char: 4, chaar: 4, paanch: 5, panch: 5, chhe: 6, che: 6, saat: 7, aath: 8, nau: 9, das: 10, dus: 10,
  gyarah: 11, barah: 12, baarah: 12, terah: 13, chaudah: 14, pandrah: 15, solah: 16, satrah: 17, atharah: 18, unnis: 19,
  bees: 20, bis: 20, pachees: 25, pachis: 25, tees: 30, tis: 30, paintees: 35, chalis: 40, chaalis: 40, paintalis: 45,
  pachas: 50, pachaas: 50, pachpan: 55, saath: 60, saatth: 60, painsath: 65, sattar: 70, pachhattar: 75, pachattar: 75,
  assi: 80, pachasi: 85, nabbe: 90, pachanve: 95,
  'बीस': 20, 'पच्चीस': 25, 'तीस': 30, 'चालीस': 40, 'पचास': 50, 'साठ': 60, 'सत्तर': 70, 'अस्सी': 80, 'नब्बे': 90,
  'दस': 10, 'पंद्रह': 15, 'पाँच': 5, 'पांच': 5, 'एक': 1, 'दो': 2, 'तीन': 3, 'चार': 4 });
const TIMES = { hundred: 100, sau: 100, 'सौ': 100, thousand: 1000, hazaar: 1000, hazar: 1000, 'हज़ार': 1000, 'हजार': 1000 };
const HALF = { dedh: 1.5, dhai: 2.5, adhai: 2.5, 'डेढ़': 1.5, 'ढाई': 2.5 };
const SKIP = new Set('rs inr rupee rupees rupaye rupay rupaya रुपये रुपए ka ki ke ko का की के for on of the spent paid i to at was mein me'.split(' '));
const JOIN = new Set(['and', 'aur', 'और', 'plus', '&', '+']);
const isNum = t => /^\d+(\.\d+)?$/.test(t) || t in NUM || t in TIMES || t in HALF;

export function parseSpend(text) {
  const clean = String(text).toLowerCase().replace(/₹/g, ' ').replace(/(\d),(?=\d{2,3}\b)/g, '$1').replace(/(\d)(?=[^\d.\s,])/g, '$1 ');
  const tokens = clean.match(/\d+\.\d+|\d+|[\p{L}\p{M}'-]+|[,;\n&+]/gu) || [];
  const out = [];
  let words = [], amount = null;
  const flush = () => {
    if (amount > 0) out.push({ item: words.join(' ') || 'something', amount });
    words = []; amount = null;
  };
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (/^[,;\n]$/.test(t) || JOIN.has(t)) { if (amount !== null) flush(); continue; }
    if (isNum(t)) {
      if (amount !== null) flush();
      let total = 0, part = 0, any = false;
      for (; i < tokens.length; i++) {
        const n = tokens[i];
        if (n in HALF) part = HALF[n];
        else if (n in TIMES) { part = (part || 1) * TIMES[n]; total += part; part = 0; }
        else if (n in NUM) {
          if (any && part && !(part >= 20 && part % 10 === 0 && NUM[n] < 10)) break;
          part += NUM[n];
        }
        else if (isNum(n)) { if (part) break; part = Number(n); }
        else if (n === 'and' && total && isNum(tokens[i + 1] || '')) continue;
        else break;
        any = true;
      }
      i--;
      amount = total + part;
      // "20 chai" puts the number first; "chai 20" has already collected its words
      if (words.length) flush();
      continue;
    }
    if (!SKIP.has(t)) words.push(t);
  }
  flush();
  return out.map(e => {
    const { app, rest } = findApp(e.item), { cat, sub } = guessCat(e.item);
    return { ...e, item: app ? rest || `${app.toLowerCase()} order` : e.item, cat, sub, ...(app ? { app } : {}) };
  });
}

// --- Statement --------------------------------------------------------------
function csvRows(text) {
  const rows = [[]];
  let cell = '', quoted = false;
  const s = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) { if (c === '"' && s[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') quoted = false; else cell += c; }
    else if (c === '"') quoted = true;
    else if (c === ',' || c === '\t') { rows.at(-1).push(cell.trim()); cell = ''; }
    else if (c === '\n') { rows.at(-1).push(cell.trim()); cell = ''; rows.push([]); }
    else cell += c;
  }
  rows.at(-1).push(cell.trim());
  return rows;
}
const MON = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
export function parseDate(s, time = '') {
  let y, m, d, x;
  if ((x = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) [y, m, d] = [+x[1], +x[2], +x[3]];
  else if ((x = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/))) [d, m, y] = [+x[1], +x[2], +x[3]];
  else if ((x = s.match(/^(\d{1,2})[ -]([a-z]{3})[a-z]*[ ,-]*(\d{2,4})/i))) [d, m, y] = [+x[1], MON.indexOf(x[2].toLowerCase()) + 1, +x[3]];
  else if ((x = s.match(/^([a-z]{3})[a-z]* (\d{1,2}),? (\d{4})/i))) [m, d, y] = [MON.indexOf(x[1].toLowerCase()) + 1, +x[2], +x[3]];
  else return null;
  if (y < 100) y += 2000;
  const t = time.match(/^(\d{1,2}):(\d{2})/);
  const date = new Date(y, m - 1, d, t ? +t[1] : 12, t ? +t[2] : 0);
  return m >= 1 && date.getMonth() === m - 1 && date.getDate() === d ? date : null;
}
export const money = s => Math.abs(parseFloat(String(s ?? '').replace(/[₹,\s]/g, ''))) || 0;

export function parseStatement(text) {
  const rows = csvRows(text);
  const find = (row, re) => row.findIndex(c => re.test(c));
  const h = rows.findIndex(r => find(r, /date/i) >= 0 && find(r, /debit|withdraw|amount/i) >= 0);
  if (h < 0) throw new Error('No date and debit columns found. Export the statement as CSV from your bank and try again.');
  const head = rows[h];
  const col = {
    date: find(head, /date/i), time: find(head, /^time/i), payee: find(head, /narration|description|particular|payee|details|remark/i),
    debit: find(head, /debit|withdraw/i), credit: find(head, /credit|deposit/i), amount: find(head, /amount/i), type: find(head, /type|dr.?\/.?cr/i)
  };
  const out = [];
  for (const r of rows.slice(h + 1)) {
    const date = parseDate(r[col.date] || '', r[col.time] || '');
    if (!date) continue;
    let debit = col.debit >= 0 ? money(r[col.debit]) : 0;
    let credit = col.credit >= 0 ? money(r[col.credit]) : 0;
    if (col.debit < 0) {
      const v = money(r[col.amount]);
      const isCredit = col.type >= 0 ? /^c/i.test(r[col.type]) : !/^-|dr/i.test(r[col.amount]) && /cr/i.test(r[col.amount]);
      if (isCredit) credit = v; else debit = v;
    }
    if (debit || credit) out.push({ ts: date.toISOString(), hasTime: col.time >= 0 && !!r[col.time], payee: cleanPayee(r[col.payee]), amount: debit || credit, credit: !debit, ...(isFixed(r[col.payee]) ? { bill: true } : {}) });
  }
  if (!out.length) throw new Error('No payments found in that file. Check that it covers at least one payment.');
  return out;
}

// Match on exact amount: same day first, then one day either side. Each log entry is used once.
export function matchStatement(rows, log) {
  const free = new Set(log.map(e => e.id));
  const result = { matched: [], missing: [], bills: [], credits: [], read: rows.length };
  let open = [];
  for (const r of rows) (r.credit ? result.credits : r.bill || isBill(r.payee) ? result.bills : open).push(r);
  for (const reach of [0, 1]) {
    open = open.filter(r => {
      const hit = log.filter(e => free.has(e.id) && e.amount === r.amount && Math.abs(dayGap(e.ts, r.ts)) <= reach)
        .sort((a, b) => Math.abs(new Date(a.ts) - new Date(r.ts)) - Math.abs(new Date(b.ts) - new Date(r.ts)))[0];
      if (!hit) return true;
      free.delete(hit.id);
      result.matched.push({ row: r, entry: hit });
      return false;
    });
  }
  const seen = new Map();
  result.missing = open.map(r => {
    const k = `${startOfDay(r.ts).getTime()}|${r.payee}|${r.amount}`;
    seen.set(k, (seen.get(k) || 0) + 1);
    return { id: `${k}|${seen.get(k)}`, ts: r.ts, hasTime: r.hasTime, payee: r.payee, amount: r.amount, status: 'open' };
  });
  return result;
}

// --- Totals and plans -------------------------------------------------------
export const spendsOf = s => [...s.history, ...s.gaps.filter(g => g.status !== 'self')];
// Bills and transfers are listed but never eat into the everyday limits
export const isEveryday = r => !EXEMPT.includes(r.cat);
const everyday = s => spendsOf(s).filter(isEveryday);
export const inMonth = (rows, now) => rows.filter(r => { const d = new Date(r.ts); return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear(); });

// A goal over the monthly limit with no date is open-ended: nothing is due this month
export function goalPlan(goal, now, monthly) {
  if (!goal) return null;
  const left = Math.max(0, goal.amount - goal.saved);
  const end = goal.by ? new Date(goal.by + 'T12:00') : new Date(now.getFullYear(), now.getMonth() + 1, 0, 12);   // no date: this month
  const days = Math.max(1, dayGap(now, end));
  const perDay = left / days;
  const open = !goal.by && goal.amount > monthly;
  return { left, days, perDay, open, perMonth: open ? 0 : Math.min(left, perDay * MONTH_DAYS) };
}
// What it takes to have a dated goal full in time. Money left under the limit is what gets saved,
// so needing more a day than the limit allows means the date can't be made.
export function onTrack(goal, plan, pace, now, monthly) {
  if (dayGap(now, new Date(goal.by + 'T12:00')) <= 0) return { state: 'past' };
  if (plan.perDay <= pace) return { state: 'ok' };
  if (plan.perDay > monthly / monthDays(now)) return { state: 'never' };
  return { state: 'short', extra: Math.ceil(plan.perDay - pace) };
}
// Days until the goal is full at this saving rate; null when nothing is being saved
export const daysToSave = (left, perDay) => perDay > 0 && left / perDay <= 36500 ? Math.ceil(left / perDay) : null;

export const monthDays = d => new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
export const dailyLimit = (state, date) => state.monthly / monthDays(date);

export function safeToday(state, now) {
  const rows = inMonth(everyday(state), now);
  const today = sum(rows.filter(r => dayGap(r.ts, now) === 0));
  const before = sum(rows.filter(r => dayGap(r.ts, now) > 0));
  const lastDay = monthDays(now), daysLeft = lastDay - now.getDate() + 1, allowance = dailyLimit(state, now);
  return { today, before, daysLeft, lastDay, allowance, left: allowance - today, budget: state.monthly };
}

// What each day left unspent, from the first spend onwards. An overspent day takes it back.
// Today counts too, so every new spend moves the goal at once.
export function savings(state, now) {
  const rows = everyday(state).filter(r => dayGap(r.ts, now) >= 0), days = [];
  if (rows.length) {
    const spent = new Map();
    for (const r of rows) { const k = +startOfDay(r.ts); spent.set(k, (spent.get(k) || 0) + r.amount); }
    const end = startOfDay(now);
    for (const d = new Date(Math.min(...spent.keys())); d <= end; d.setDate(d.getDate() + 1)) {
      const out = spent.get(+d) || 0;
      days.push({ date: new Date(d), spent: out, saved: dailyLimit(state, d) - out });
    }
  }
  const mine = days.filter(d => d.date.getMonth() === now.getMonth() && d.date.getFullYear() === now.getFullYear());
  const add = list => list.reduce((a, d) => a + d.saved, 0);
  // Pace: the average of the last 30 days, so one day does not swing a long goal
  const recent = days.slice(-30), pace = recent.length ? Math.max(0, add(recent)) / recent.length : 0;
  return { days: mine, month: add(mine), total: add(days), pace };
}

// The goal holds what was already put by, plus everything saved under the limit
export const filledGoal = (state, now) => state.goal && { ...state.goal, saved: state.goal.saved + Math.max(0, Math.round(savings(state, now).total)) };

// The one answer to "how is the goal doing", shared by Today and the Goal screen
export function goalStatus(state, now) {
  const goal = filledGoal(state, now);
  if (!goal) return null;
  const plan = goalPlan(goal, now, state.monthly), { pace } = savings(state, now);
  const days = daysToSave(plan.left, pace), late = goal.by ? dayGap(now, new Date(goal.by + 'T12:00')) <= 0 || plan.perDay > pace : !plan.open && days > plan.days;
  const tone = !plan.left ? 'good' : !days ? 'low' : late ? 'watch' : 'good';
  const share = Math.min(100, Math.floor(goal.saved / goal.amount * 100));
  // Score: how much of the needed saving pace you have. A goal with no due date only needs saving at all.
  const score = tone === 'good' ? 100 : !days ? 0 : Math.min(99, Math.floor(pace / plan.perDay * 100));
  return { goal, plan, pace, days, tone, share, score, word: tone === 'good' ? 'On track' : tone === 'watch' ? 'Behind' : 'Not saving' };
}

export function weekSpend(state, now) {
  const monday = startOfDay(now); monday.setDate(monday.getDate() - (monday.getDay() + 6) % 7);
  return sum(everyday(state).filter(r => new Date(r.ts) >= monday && new Date(r.ts) <= new Date(+startOfDay(now) + DAY - 1)));
}
// Running totals per day: what was logged against what really left the account
export function runningTotals(state, now) {
  const logged = inMonth(state.history.filter(isEveryday), now), gaps = inMonth(state.gaps.filter(g => g.status !== 'self' && isEveryday(g)), now);
  let a = 0, b = 0;
  return Array.from({ length: now.getDate() }, (_, i) => {
    const on = rows => sum(rows.filter(r => new Date(r.ts).getDate() === i + 1));
    a += on(logged); b += on(gaps);
    return { day: i + 1, logged: a, real: a + b };
  });
}

// Is this mic level (dB) speech? Judged against the room's noise and the voice heard so far,
// so a fan or traffic still counts as a pause.
export function speechDetector() {
  let floor = -35, peak = -Infinity;
  return level => {
    floor = Math.min(floor, level);
    peak = Math.max(peak, level);
    return level > Math.max(-45, floor + 10, peak - 20);
  };
}
