// The sums behind the three pictures on the Spends screen. No page, so they can be tested.
import { startOfDay, dayGap, monthDays, dailyLimit, savings, projection, goalPlan, inMonth, spendsOf, isEveryday, sum } from './core.js';

export const QUICK = ['Blinkit', 'Zepto', 'Swiggy Instamart', 'BigBasket'];

// '7d' is today and the six days before it, so it is never empty just because it is Monday
export function periodStart(period, now) {
  const d = startOfDay(now);
  if (period === '7d') d.setDate(d.getDate() - 6);
  else d.setDate(1);
  return d;
}
export const inPeriod = (rows, period, now) => rows.filter(r => {
  const t = new Date(r.ts);
  return t >= periodStart(period, now) && dayGap(t, now) >= 0;
});

export function totals(rows, keyOf) {
  const by = new Map();
  for (const r of rows) by.set(keyOf(r), (by.get(keyOf(r)) || 0) + r.amount);
  return [...by].sort((a, b) => b[1] - a[1]);
}

// A ring can only be read with a few slices, so the small ones are added together
export function fold(list, max = 5, rest = 'Everything else') {
  if (list.length <= max + 1) return list;
  return [...list.slice(0, max), [rest, list.slice(max).reduce((s, [, v]) => s + v, 0)]];
}

export const weekday = ts => (new Date(ts).getDay() + 6) % 7;   // Monday is 0

// Average per weekday, so a month with five Fridays does not make Friday look worse
export function byWeekday(rows, period, now) {
  const days = Array.from({ length: 7 }, () => ({ total: 0, times: 0 }));
  for (const d = periodStart(period, now); dayGap(d, now) >= 0; d.setDate(d.getDate() + 1)) days[weekday(d)].times++;
  for (const r of rows) days[weekday(r.ts)].total += r.amount;
  return days.map(d => ({ ...d, average: d.times ? d.total / d.times : 0 }));
}

// --- The three rings, always about this month --------------------------------
export const grade = score => score === null ? 'none' : score >= 75 ? 'good' : score >= 50 ? 'watch' : 'low';
const isUnnamed = r => r.status === 'open' || r.status === 'flagged';
const everydayThisMonth = (state, now) => inMonth(spendsOf(state), now).filter(r => isEveryday(r) && dayGap(r.ts, now) >= 0);

// Share of days that stayed under the daily amount, counted from the first spend of the month
export function limitScore(state, now) {
  const rows = everydayThisMonth(state, now);
  const limit = dailyLimit(state, now);
  const first = rows.length ? Math.min(...rows.map(r => new Date(r.ts).getDate())) : null;
  const days = first === null ? [] : Array.from({ length: now.getDate() - first + 1 }, (_, i) => {
    const day = first + i, items = rows.filter(r => new Date(r.ts).getDate() === day), total = sum(items);
    return { day, items, total, within: total <= limit };
  });
  const within = days.filter(d => d.within).length;
  return { score: days.length ? Math.round(within / days.length * 100) : null, days, within, limit };
}

// Share of the money that has a name
export function namedScore(state, now) {
  const rows = everydayThisMonth(state, now), open = rows.filter(isUnnamed).sort((a, b) => b.amount - a.amount);
  const total = sum(rows), unnamed = sum(open);
  // Never round up to 100 while a payment is still unnamed
  return { score: total ? Math.min(open.length ? 99 : 100, Math.round((1 - unnamed / total) * 100)) : null, total, unnamed, open };
}

// What is likely to be saved by month end, against what the goal needs this month
export function goalScore(state, now) {
  if (!state.goal) return { score: null, missing: 'goal' };
  const spend = projection(state, now);
  if (spend === null) return { score: null, missing: 'days' };
  const s = savings(state, now), had = state.goal.saved + Math.max(0, Math.round(s.total - s.month));   // before this month
  const plan = goalPlan({ ...state.goal, saved: had }, now, state.monthly), room = state.monthly, left = room - spend;
  const need = plan.open && plan.left ? 1 : plan.perMonth;   // open-ended: saving anything is on track
  const score = need ? Math.round(Math.max(0, Math.min(1, left / need)) * 100) : 100;
  return { score, need, open: plan.open, spend, left, room, lastDay: monthDays(now) };
}
