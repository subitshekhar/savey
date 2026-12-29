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

// What one purchase would do to today, the month and the goal
export function purchaseOf(facts, amount) {
  const left = facts.left_this_month - amount;
  const pace = facts.goal?.saving_per_day;
  return {
    price: amount,
    left_today_after: facts.daily_limit - facts.spent_today - amount,
    left_this_month_after: left,
    per_day_for_rest_of_month_after: Math.round(left / facts.days_left_including_today),
    goal_delay_days: pace > 0 ? Math.ceil(amount / pace) : null
  };
}
