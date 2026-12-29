// What the insight models get to read. The sums happen here, never in a model.
import { safeToday, weekSpend, savings, filledGoal, spendsOf, isEveryday, inMonth, dayGap, daysToSave, sum } from './core.js';
import { totals, weekday, namedScore } from './insights.js';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const top = (rows, keyOf, n = 6) => Object.fromEntries(totals(rows, keyOf).slice(0, n).map(([k, v]) => [k, Math.round(v)]));

export function factsOf(state, now) {
  const s = safeToday(state, now), goal = filledGoal(state, now), { pace } = savings(state, now);
  const all = spendsOf(state).filter(r => isEveryday(r) && dayGap(r.ts, now) >= 0);
  const month = inMonth(all, now), spent = sum(month);
  const last = inMonth(all, new Date(now.getFullYear(), now.getMonth() - 1, 1));
  const named = month.filter(r => r.item), unnamed = namedScore(state, now);
  return {
    today: `${DAYS[weekday(now)]} ${now.getDate()}/${now.getMonth() + 1}/${now.getFullYear()}`,
    monthly_limit: state.monthly,
    spent_this_month: Math.round(spent),
    left_this_month: Math.round(state.monthly - spent),
    days_left_including_today: s.daysLeft,
    projected_month_total: Math.round(spent / now.getDate() * s.lastDay),
    daily_limit: Math.round(s.allowance),
    spent_today: Math.round(s.today),
    left_today: state.monthly < spent ? 0 : Math.round(s.allowance - s.today),
    over_month_limit_by: Math.max(0, Math.round(spent - state.monthly)),
    spent_this_week: Math.round(weekSpend(state, now)),
    spent_last_month: last.length ? Math.round(sum(last)) : null,
    by_category: top(month, r => r.cat || 'Not named yet'),
    by_item: top(named, r => r.item),
    times_bought: Object.fromEntries(totals(named.map(r => ({ ...r, amount: 1 })), r => r.item).slice(0, 5)),
    by_weekday: top(month, r => DAYS[weekday(r.ts)], 7),
    by_app: top(month.filter(r => r.app), r => r.app),
    unnamed_payments: { count: unnamed.open.length, total: Math.round(unnamed.unnamed), biggest: unnamed.open.slice(0, 3).map(g => ({ to: g.payee, amount: g.amount })) },
    goal: goal ? { name: goal.name, target: goal.amount, saved: goal.saved, saving_per_day: Math.round(pace), days_to_finish: daysToSave(Math.max(0, goal.amount - goal.saved), pace), wanted_by: goal.by || null } : null
  };
}

// What one purchase today would do: the same sums, run again with it added
export function purchaseOf(state, now, amount) {
  const before = factsOf(state, now);
  const after = factsOf({ ...state, history: [...state.history, { id: 'what-if', item: 'this purchase', cat: 'Other', amount, ts: now.toISOString() }] }, now);
  const was = before.goal, will = after.goal;
  return {
    price: amount,
    left_today_before: before.daily_limit - before.spent_today,
    left_today_after: before.daily_limit - after.spent_today,
    left_this_month_before: before.left_this_month,
    left_this_month_after: after.left_this_month,
    can_spend_per_day_for_rest_of_month: Math.round(after.left_this_month / after.days_left_including_today),
    goal: was && { name: was.name, target: was.target, saved_before: was.saved, saved_after: will.saved,
      days_to_finish_before: was.days_to_finish,
      delay_days: was.saving_per_day > 0 ? Math.ceil(amount / was.saving_per_day) : null }
  };
}

// "And how does it affect my goal?" is still about the spend just discussed
export const isFollowUp = text => /why|buy|spend|afford|goal|affect|\bit\b|this|that|kharch|kharid|खर्च|खरीद|गोल|असर|क्यों/i.test(text);

// The amount in "what if I spend 2,000 today?", or null when the question isn't about spending a sum
// shortcut: reads digits only, not "two thousand"; use core.parseSpends' number words if voice needs it
export function askedAmount(text) {
  if (!/spend|buy|pay|afford|purchase|cost|kharch|kharid|खर्च|खरीद/i.test(text)) return null;
  const found = text.match(/(\d[\d,]*(?:\.\d+)?)\s*(k\b)?(?!\s*(?:days?|months?|weeks?|%|[\d,]))/i);
  const amount = found ? +found[1].replace(/,/g, '') * (found[2] ? 1000 : 1) : 0;
  return amount >= 10 && amount <= 10_000_000 ? amount : null;
}
