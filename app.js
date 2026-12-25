import * as core from './core.js';
import { guess } from './guess.js';
import * as sample from './sample.js';
import { LANGS, sentence, loadFont } from './languages.js';
import { drawCard } from './share.js';

const { sum, SMALL, CATS } = core;
const $ = id => document.getElementById(id);
const rs = n => (n < 0 ? '-' : '') + '₹' + Math.abs(Math.round(n)).toLocaleString('en-IN');
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;
const shortDate = (d, o = {}) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', ...o });
const colour = c => `--c: var(--${(c || 'Other').toLowerCase()})`;

// Builds elements with textContent only. Payee names come from files, so never use innerHTML.
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el[k] = v;
    else if (k === 'class') el.className = v;
    else if (k in el && k !== 'list' && k !== 'style') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat().filter(k => k !== null && k !== undefined && k !== false));
  return el;
}
function icon(paths) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', paths); s.append(p); return s;
}
const MIC = 'M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5 11a7 7 0 0 0 14 0M12 18v3';

// --- State. Sample and real data never share a key --------------------------
const REAL = 'savey.v1', SAMPLE = 'savey.sample.v2';
const blank = () => ({ limit: 500, history: [], pending: [], gaps: [], rules: {}, profile: null, goal: null, lang: 'en', receipt: null });
let isSample = false, state = blank();
let selected = null, filter = null, showAll = false, arrive = true, justDone = new Set();
const now = () => isSample ? new Date(sample.SAMPLE_NOW) : new Date();

function read(store, key) { try { return JSON.parse(store.getItem(key)); } catch { return null; } }
function save() {
  try { (isSample ? sessionStorage : localStorage).setItem(isSample ? SAMPLE : REAL, JSON.stringify(state)); }
  catch { toast('This browser is not saving data. Turn off private browsing to keep your log.'); }
}
async function openSample(fresh) {
  const kept = !fresh && read(sessionStorage, SAMPLE);
  let next = kept;
  if (!next) {
    const res = await fetch('/sample-statement.csv');
    if (!res.ok) throw new Error('sample');
    next = { ...blank(), history: sample.sampleLog(), profile: sample.sampleProfile, goal: { ...sample.sampleGoal } };
    absorb(next, core.parseStatement(await res.text()));
  }
  isSample = true; state = next; reset();
}
function openReal() { isSample = false; state = { ...blank(), ...(read(localStorage, REAL) || {}) }; reset(); }
function reset() { selected = null; filter = null; showAll = false; arrive = true; $('toast').hidden = true; stopVoice(true); save(); render(); }

// Adds a statement to a state: matched rows teach payee rules, unmatched ones become gaps
function absorb(target, rows) {
  const m = core.matchStatement(rows, target.history);
  for (const { row, entry } of m.matched) target.rules[row.payee] = { item: entry.item, cat: entry.cat || core.guessCat(entry.item).cat };
  const known = new Set(target.gaps.map(g => g.id));
  const added = m.missing.filter(g => !known.has(g.id));
  target.gaps.push(...added);
  target.receipt = { read: m.read, matched: m.matched.length, missing: m.missing.length, bills: m.bills.length, credits: m.credits.length };
  return added;
}

// --- Toast with undo --------------------------------------------------------
let toastTimer = 0;
function toast(text, undo) {
  $('toast-text').textContent = text;
  $('undo').hidden = !undo;
  $('undo').onclick = () => { $('toast').hidden = true; undo?.(); };
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, undo ? 9000 : 6000);
}
function change(text, fn) {
  const before = JSON.stringify(state), wasSample = isSample;
  fn(); save(); render();
  toast(text, () => { if (wasSample !== isSample) return; state = JSON.parse(before); selected = null; save(); render(); });
}

// --- Screens ---------------------------------------------------------------
const SCREENS = { today: 'safe-title', missing: 'ghost-title', spends: 'gap-title', goal: 'goal-title', settings: 'set-title' };
let screen = 'today';
const scrolled = {};
function show(name, focus) {
  const from = $(`screen-${screen}`);
  scrolled[screen] = from.scrollTop;
  if (name !== screen) stopVoice(true);
  screen = name;
  document.body.dataset.screen = name;
  for (const n of Object.keys(SCREENS)) $(`screen-${n}`).hidden = n !== name;
  document.querySelectorAll('.tabs a, .icon-btn').forEach(a => a.getAttribute('href') === `#${name}` ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  document.title = `${{ today: 'Today', missing: 'Missing spends', spends: 'Spends', goal: 'Goal', settings: 'Settings' }[name]}, Savey`;
  if (name === 'spends') renderChart();      // needs a visible box to measure
  $(`screen-${name}`).scrollTop = scrolled[name] || 0;
  if (focus) $(SCREENS[name])?.focus({ preventScroll: true });
}
const go = name => { if (location.hash === `#${name}`) show(name, true); else location.hash = name; };
function route() {
  if (readLink()) return;
  const name = location.hash.slice(1);
  show(name in SCREENS ? name : 'today', true);
}

// --- Missing payments -------------------------------------------------------
const smallGaps = () => state.gaps.filter(g => g.amount <= SMALL).sort((a, b) => new Date(a.ts) - new Date(b.ts));
const bigGaps = () => state.gaps.filter(g => g.amount > SMALL);
const openGaps = () => [...smallGaps(), ...bigGaps()].filter(g => g.status === 'open');

function renderGhosts() {
  const small = smallGaps(), big = bigGaps(), open = openGaps(), total = sum(small);
  const doneSmall = small.filter(g => g.status !== 'open');
  if (selected && !state.gaps.some(g => g.id === selected)) selected = null;
  if (!selected && open.length) selected = (open.find(g => state.rules[g.payee]) || open[0]).id;   // start where Savey already has a good guess

  const title = $('ghost-title'), sub = $('ghost-sub'), foot = $('ghost-foot');
  const skip = now() >= new Date(2027, 0, 1) ? 'Banks can now skip' : 'From January 2027 banks can skip';
  let nudge, go = 'Explain them';
  if (!state.receipt) {
    title.textContent = 'Find the spends your bank won’t text you about';
    sub.textContent = `${skip} the SMS for payments of ₹500 or less. Add a statement to see every payment you forgot to log.`;
    nudge = 'Add a bank statement to find them.'; go = 'Find my missing spends';
  } else if (!small.length) {
    title.textContent = 'Nothing is missing';
    sub.textContent = nudge = 'Every payment of ₹500 or less on this statement is in your log.'; go = 'See the details';
  } else if (doneSmall.length === small.length) {
    title.textContent = `${rs(total)} found and explained`;
    sub.textContent = nudge = `All ${plural(small.length, 'small payment')} now ${small.length === 1 ? 'has' : 'have'} a name.`; go = 'See them';
  } else {
    title.textContent = `Your bank ghosted you on ${rs(total)}`;
    sub.textContent = `${plural(small.length, 'payment')} of ₹500 or less ${small.length === 1 ? 'isn’t' : 'aren’t'} in your log. ${skip} the SMS for these.`;
    nudge = `${plural(small.length - doneSmall.length, 'small payment')} still ${small.length - doneSmall.length === 1 ? 'needs' : 'need'} a name.`;
  }
  $('nudge').replaceChildren(h('h2', {}, title.textContent), h('p', {}, nudge),
    small.length ? h('div', { class: 'minis', 'aria-hidden': 'true' }, small.map(g => h('span', { class: g.status === 'open' ? '' : 'done', style: colour(g.status === 'done' ? g.cat : 'Other') }, rs(g.amount)))) : '',
    h('span', { class: 'btn solid' }, go));
  const todo = small.length - doneSmall.length;
  $('badge').hidden = !todo; $('badge').textContent = todo;
  $('badge').setAttribute('aria-label', `${todo} to explain`);
  $('progress').replaceChildren(...(small.length ? [`${doneSmall.length} of ${small.length} explained`, h('div', { class: 'track' }, h('i', { style: `width:${doneSmall.length / small.length * 100}%` }))] : []));

  const wall = $('wall');
  wall.classList.toggle('arrive', arrive);
  wall.replaceChildren(...[...small, ...big].map((g, i) => {
    const done = g.status !== 'open';
    const name = { done: g.item, self: 'to myself', flagged: 'check this' }[g.status];
    const b = h('button', {
      class: `bubble${done ? ' done' : ''}${g.status === 'flagged' ? ' flagged' : ''}${justDone.has(g.id) ? ' pop' : ''}`,
      style: `${colour(g.status === 'done' ? g.cat : 'Other')}; --i:${i}; flex-grow:${Math.round(g.amount / 20)}`,
      'aria-pressed': String(g.id === selected),
      'aria-label': `${rs(g.amount)} to ${g.payee}, ${shortDate(g.ts)}, ${done ? name : 'not explained yet'}`,
      onclick: () => { selected = g.id; stopVoice(true); renderGhosts(); focusAsk(); }
    }, rs(g.amount), done && h('small', {}, name));
    return b;
  }));
  if (arrive) setTimeout(() => wall.classList.remove('arrive'), 1200);
  arrive = false; justDone.clear();

  const parts = [];
  if (!state.receipt) {
    parts.push(h('button', { class: 'btn solid', onclick: openUpload }, 'Add a statement'),
      !isSample && h('button', { class: 'text', onclick: () => trySample() }, 'Try with sample data'));
  } else {
    const r = state.receipt;
    parts.push(h('button', { class: 'btn solid', onclick: openShare, disabled: !small.length }, 'Share my count'),
      h('button', { class: 'text', onclick: openUpload }, isSample ? 'Use my own statement' : 'Add another statement'));
    const left = [r.bills && plural(r.bills, 'bill'), r.credits && plural(r.credits, 'credit')].filter(Boolean).join(' and ');
    parts.push(h('p', { class: 'small' },
      `${plural(r.read, 'row')} read: ${r.matched} in your log, ${r.missing} missing${left ? `, ${left} left out` : ''}.` +
      (big.length ? ` The total above leaves out ${plural(big.length, 'bigger payment')} (${rs(sum(big))}).` : '')));
  }
  foot.replaceChildren(...parts.filter(Boolean));
  renderAsk();
  if (screen === 'missing') wall.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest' });
}
const focusAsk = () => {
  const t = $('ask-title'); if (!t) return;
  t.focus({ preventScroll: true });
  $('ask').scrollTop = 0;
  if ($('screen-missing').scrollHeight > $('screen-missing').clientHeight + 4) $('ask').scrollIntoView({ block: 'nearest' });   // short phones
};

function suggestions(g) {
  const rule = state.rules[g.payee], cat = core.guessCat(g.payee);
  const byCat = { Food: ['chai', 'lunch', 'snacks'], Groceries: ['groceries', 'milk', 'snacks'], Travel: ['auto', 'metro', 'cab'], Shopping: ['clothes', 'photocopies', 'gift'], Fun: ['popcorn', 'movie', 'games'], Health: ['medicines', 'doctor'], Other: ['chai', 'snacks', 'auto'] };
  const hint = Object.entries({ metro: 'metro', juice: 'juice', xerox: 'photocopies', vada: 'vada pav', tea: 'chai', chai: 'chai', cab: 'cab', cinema: 'movie' }).find(([w]) => g.payee.toLowerCase().split(/\W+/).includes(w))?.[1];
  const list = [...new Set([rule?.item, hint, ...byCat[rule?.cat || cat.cat]].filter(Boolean))].slice(0, 4);
  return { list, learned: !!rule, sure: !!rule || cat.sure, cat: rule?.cat || cat.cat };
}

function renderAsk() {
  const g = state.gaps.find(x => x.id === selected), box = $('ask');
  box.hidden = !g;
  if (!g) return box.replaceChildren();
  const when = shortDate(g.ts, { weekday: 'short' }) + (g.hasTime ? ', ' + new Date(g.ts).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) : '');
  const head = h('h3', { id: 'ask-title', tabIndex: -1 }, `${rs(g.amount)} to ${g.payee}`);
  if (g.status !== 'open') {
    const text = { done: `${cap(g.item || '')}, filed under ${g.cat}.`, self: 'Moved to yourself, so it doesn’t count as spending.', flagged: 'You don’t recognise this one. Call the number on your card or passbook and ask your bank about it.' }[g.status];
    box.replaceChildren(head, h('p', { class: 'meta' }, when), h('p', { style: 'margin-top:12px' }, text),
      h('button', { class: 'text', onclick: () => { g.status = 'open'; delete g.item; delete g.cat; save(); render(); focusAsk(); } }, 'Change the answer'));
    return;
  }
  const others = state.gaps.filter(x => x.status === 'open' && x.id !== g.id && x.payee === g.payee);
  const same = others.length ? h('input', { type: 'checkbox', checked: true }) : null;
  const s = suggestions(g);
  const answer = (item, cat, status = 'done') => {
    const batch = [g, ...(same?.checked ? others : [])];
    const label = status === 'done' ? cap(item) : status === 'self' ? 'Moved to yourself' : 'Marked to check with your bank';
    change(batch.length > 1 ? `${label}, for ${batch.length} payments` : label, () => {
      for (const x of batch) { Object.assign(x, status === 'done' ? { status, item, cat } : { status }); justDone.add(x.id); }
      if (status === 'done') state.rules[g.payee] = { item, cat };
      selected = openGaps()[0]?.id || null;
    });
    if (selected) focusAsk(); else { $('ghost-title').tabIndex = -1; $('ghost-title').focus(); }
  };
  const input = h('input', { type: 'text', maxLength: 40, autocomplete: 'off', placeholder: 'Something else', 'aria-label': 'Say what it was' });
  const status = h('p', { class: 'small meta', role: 'status' });
  const fromText = t => {
    const item = t.trim().toLowerCase(); if (!item) { status.textContent = 'Type what it was first.'; input.focus(); return; }
    const c = core.guessCat(item);
    answer(item, c.sure ? c.cat : s.cat);
  };
  const mic = h('button', { type: 'button', class: 'mic', 'aria-label': 'Answer by voice' }, icon(MIC));
  mic.onclick = () => voice(mic, status, d => {
    input.value = d.items?.[0]?.item || d.item || d.heard || '';
    status.textContent = input.value ? `Heard “${d.heard || input.value}”. Check it, then save.` : 'Nothing heard. Try again.';
  });
  box.replaceChildren(...[
    head, h('p', { class: 'meta' }, when),
    h('p', { class: 'q' }, s.learned ? `Last time this was ${s.list[0]}. Same again?` : 'What was it?'),
    h('div', { class: 'chips' }, s.list.map((t, i) => h('button', { class: `chip${!i && s.sure ? ' best' : ''}`, onclick: () => { const c = core.guessCat(t); answer(t, c.sure ? c.cat : s.cat); } }, cap(t)))),
    h('form', { class: 'say-form', onsubmit: e => { e.preventDefault(); fromText(input.value); } }, mic, input, h('button', { class: 'btn solid' }, 'Save')),
    status,
    same && h('label', { class: 'same' }, same, `Same for ${others.length} more from here (${rs(sum(others))})`),
    h('div', { class: 'odd' },
      h('button', { class: 'text', onclick: () => answer(null, null, 'self') }, 'Sent to myself'),
      h('button', { class: 'text', onclick: () => answer(null, null, 'flagged') }, 'I don’t know this'))
  ].filter(Boolean));
}

// --- Safe to spend ----------------------------------------------------------
function renderSafe() {
  const s = core.safeToday(state, now()), over = s.left < 0;
  $('safe-title').textContent = over ? 'Over for today by' : 'Safe to spend today';
  $('safe-num').textContent = rs(Math.abs(s.left));
  $('safe-sub').replaceChildren(`${rs(s.today)} spent so far today. `, s.mode === 'limit' ? h('button', { class: 'text', onclick: openPlan }, 'Set income and bills') : h('button', { class: 'text', onclick: openPlan }, 'Edit plan'));
  const lines = s.mode === 'plan'
    ? [['Income', rs(state.profile.income)], ['Fixed bills', '-' + rs(state.profile.fixed)], state.goal && [`Kept for ${state.goal.name}`, '-' + rs(s.goal)], ['Spent before today', '-' + rs(s.before)], [`Left for ${plural(s.daysLeft, 'day')}`, rs(s.budget - s.before), 1], ['Per day', rs(s.allowance)], ['Spent today', '-' + rs(s.today)]].filter(Boolean)
    : [['Daily limit', rs(s.allowance)], ['Spent today', '-' + rs(s.today)]];
  $('work-list').replaceChildren(...lines.flatMap(([a, b, line]) => [h('dt', { class: line ? 'sumline' : '' }, a), h('dd', { class: line ? 'sumline' : '' }, b)]));

  const month = s.before + s.today, week = core.weekSpend(state, now());
  const weekLimit = s.budget / s.lastDay * 7;
  $('meters').replaceChildren(...[['This week', week, weekLimit, 'Resets Monday'], ['This month', month, s.budget, `Resets 1 ${new Date(now().getFullYear(), now().getMonth() + 1, 1).toLocaleDateString('en-IN', { month: 'short' })}`]].map(([name, v, max, note]) => {
    const pct = max > 0 ? v / max * 100 : 100;
    return h('div', { class: 'meter' }, h('p', {}, h('b', {}, name), `${rs(v)} of ${rs(Math.max(0, max))}`),
      h('div', { class: 'track' }, h('i', { class: pct > 100 ? 'over' : pct > 0 ? 'some' : '', style: `width:${Math.min(100, pct)}%` })),
      h('p', {}, h('span', {}, pct > 100 ? `${rs(v - max)} over` : `${Math.round(pct)}% used`), h('span', {}, note)));
  }));

  const gapTotal = sum(smallGaps());
  $('lang').value = state.lang;
  $('say').lang = state.lang;
  $('say').textContent = sentence(state.lang, Math.max(0, s.left), gapTotal);
  $('say').style.fontFamily = loadFont(state.lang);
  $('say-status').textContent = '';
}

// --- What you logged against what left --------------------------------------
let points = [];
function renderChart() {
  const t = core.runningTotals(state, now()), end = t.at(-1), diff = end.real - end.logged;
  points = t;
  $('gap-title').textContent = diff ? `You logged ${rs(end.logged)}. You spent ${rs(end.real)}.` : end.real ? `You’ve spent ${rs(end.real)} this month` : 'Your month starts here';
  const p = core.projection(state, now());
  const bigOnes = sum(core.inMonth(bigGaps().filter(g => g.status !== 'self'), now()));
  $('gap-sub').textContent = end.real ? (bigOnes ? `The gap is ${rs(diff)}: ${rs(diff - bigOnes)} in small payments and ${rs(bigOnes)} in bigger ones. ` : '') + (p ? `At this pace you’ll spend about ${rs(Math.round(p / 100) * 100)} this month, not counting fixed bills.` : 'An estimate for the month appears after 7 days of spends.') : 'Add a spend or a statement and the running total shows up here.';
  $('chart-table').replaceChildren(h('thead', {}, h('tr', {}, h('th', {}, 'Up to'), h('th', {}, 'Logged'), h('th', {}, 'Really spent'))),
    h('tbody', {}, t.map(d => h('tr', {}, h('td', {}, `${d.day} ${now().toLocaleDateString('en-IN', { month: 'short' })}`), h('td', {}, rs(d.logged)), h('td', {}, rs(d.real))))));
  $('chart').parentElement.hidden = !end.real;
  if (end.real && screen === 'spends') drawChart(diff > 0);
}
function drawChart(hasGap) {
  const box = $('chart'), W = box.clientWidth || 320, H = W < 500 ? 200 : 290, L = 46, R = 14, T = 14, B = 26;
  const last = new Date(now().getFullYear(), now().getMonth() + 1, 0).getDate();
  const max = Math.max(...points.map(p => p.real)), step = [100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000, 500000].find(s => max / s <= 4) || max;
  const top = Math.ceil(max / step) * step;
  const x = d => L + (d - 1) / (last - 1) * (W - L - R), y = v => T + (1 - v / top) * (H - T - B);
  const NS = 'http://www.w3.org/2000/svg';
  const s = (tag, a, text) => { const e = document.createElementNS(NS, tag); for (const k in a) e.setAttribute(k, a[k]); if (text) e.textContent = text; return e; };
  const line = k => points.map((p, i) => `${i ? 'L' : 'M'}${x(p.day)} ${y(p[k])}`).join('');
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, height: H, role: 'img', 'aria-label': `Running total this month. Logged ${rs(points.at(-1).logged)}, really spent ${rs(points.at(-1).real)}.` });
  for (let v = 0; v <= top; v += step) svg.append(s('line', { class: 'grid', x1: L, x2: W - R, y1: y(v), y2: y(v) }), s('text', { x: L - 8, y: y(v) + 5, 'text-anchor': 'end' }, v >= 1000 ? `₹${v / 1000}k` : `₹${v}`));
  for (const d of [1, 8, 15, 22, last]) svg.append(s('text', { x: x(d), y: H - 4, 'text-anchor': d === last ? 'end' : d === 1 ? 'start' : 'middle' }, String(d)));
  if (hasGap) svg.append(s('path', { class: 'wedge', d: line('real') + [...points].reverse().map(p => `L${x(p.day)} ${y(p.logged)}`).join('') + 'Z' }), s('path', { class: 'logged', d: line('logged') }));
  svg.append(s('path', { class: 'real', d: line('real') }));
  const e = points.at(-1);
  svg.append(s('circle', { class: 'dot', cx: x(e.day), cy: y(e.real), r: 5 }));
  const cross = s('g', { visibility: 'hidden' }); svg.append(cross);
  const tip = h('div', { class: 'tip', hidden: true });
  const show = ev => {
    const px = ev.clientX - box.getBoundingClientRect().left;
    const p = points[Math.max(0, Math.min(points.length - 1, Math.round((px - L) / (W - L - R) * (last - 1))))];
    cross.setAttribute('visibility', 'visible');
    cross.replaceChildren(s('line', { class: 'cross', x1: x(p.day), x2: x(p.day), y1: T, y2: H - B }), s('circle', { class: 'dot', cx: x(p.day), cy: y(p.real), r: 5 }));
    tip.hidden = false;
    tip.replaceChildren(h('b', {}, `By ${p.day} ${now().toLocaleDateString('en-IN', { month: 'short' })}`), h('br'), `Spent ${rs(p.real)}`, ...(hasGap ? [h('br'), `Logged ${rs(p.logged)}`, h('br'), `Missing ${rs(p.real - p.logged)}`] : []));
    tip.style.left = Math.max(0, Math.min(W - tip.offsetWidth, x(p.day) > W / 2 ? x(p.day) - tip.offsetWidth - 10 : x(p.day) + 10)) + 'px';
  };
  box.onpointermove = box.onpointerdown = show;
  box.onpointerleave = () => { tip.hidden = true; cross.setAttribute('visibility', 'hidden'); };
  box.replaceChildren(svg, tip, hasGap ? h('div', { class: 'legend' }, h('span', {}, h('i'), 'Really spent'), h('span', {}, h('i', { class: 'dash' }), 'Logged by you'), h('span', {}, h('i', { class: 'fill' }), 'Missing')) : '');
}

// --- Categories and list ----------------------------------------------------
const catOf = r => r.status === 'open' || r.status === 'flagged' ? 'Not explained' : r.cat || core.guessCat(r.item || '').cat;
function renderCats() {
  const rows = core.inMonth(core.spendsOf(state), now()), by = {};
  for (const r of rows) by[catOf(r)] = (by[catOf(r)] || 0) + r.amount;
  const list = Object.entries(by).sort((a, b) => b[1] - a[1]), max = list[0]?.[1] || 1;
  if (filter && !by[filter]) filter = null;
  $('cats').replaceChildren(...list.map(([c, v]) => h('li', {}, h('button', {
    'aria-pressed': String(filter === c), style: `${c === 'Not explained' ? '--c: var(--saffron)' : colour(c)}; --w:${v / max}`,
    onclick: () => { filter = filter === c ? null : c; showAll = false; renderCats(); renderLog(); if (filter) $('log-title').scrollIntoView({ block: 'start' }); }
  }, h('span', {}, c), h('b', {}, rs(v)), h('i')))));
  if (!list.length) $('cats').append(h('li', { class: 'muted' }, 'Categories show up after your first spend.'));
}
function renderLog() {
  let rows = core.spendsOf(state).filter(r => r.status !== 'open' || filter === 'Not explained').sort((a, b) => new Date(b.ts) - new Date(a.ts));
  if (filter) rows = core.inMonth(rows, now()).filter(r => catOf(r) === filter);
  $('log-title').textContent = filter ? `${filter}, ${rs(sum(rows))}` : 'Your spends';
  $('clear-filter').hidden = !filter;
  const seen = showAll ? rows : rows.slice(0, 7), days = new Map();
  for (const r of seen) { const k = core.startOfDay(r.ts).getTime(); days.set(k, [...(days.get(k) || []), r]); }
  $('log').replaceChildren(...[...days].flatMap(([k, list]) => {
    const ago = core.dayGap(k, now());
    return [h('p', { class: 'day' }, ago === 0 ? 'Today' : ago === 1 ? 'Yesterday' : shortDate(k, { weekday: 'short' })), ...list.map(entryRow)];
  }));
  if (!rows.length) $('log').append(h('p', { class: 'muted', style: 'margin-top:12px' }, 'Nothing here yet. Say “chai 20, auto 60” to add two at once.'));
  $('more').hidden = rows.length <= 7;
  $('more').textContent = showAll ? 'Show fewer' : `Show all ${rows.length}`;
  const today = core.spendsOf(state).filter(r => core.dayGap(r.ts, now()) === 0).sort((a, b) => new Date(b.ts) - new Date(a.ts));
  $('today-log').replaceChildren(...(today.length ? today.map(entryRow) : [h('p', { class: 'muted' }, 'Nothing yet. Tap the mic and say “chai 20, auto 60”.')]));
}
function entryRow(r) {
  const isGap = 'payee' in r, unnamed = isGap && r.status !== 'done', cat = catOf(r), name = unnamed ? r.payee : r.item;
  return h('div', { class: 'entry' },
    h('div', {}, h('p', { class: 'what' }, name),
      unnamed ? h('button', { class: 'text small', onclick: () => { selected = r.id; renderGhosts(); go('missing'); setTimeout(focusAsk, 50); } }, r.status === 'flagged' ? 'Check with your bank' : 'Say what it was')
        : h('label', { class: 'cat-pick', style: colour(cat) }, h('span', { class: 'swatch' }), h('span', { class: 'sr' }, `Category for ${name}`),
          h('select', { onchange: e => { const v = e.target.value; change(`${cap(name)} moved to ${v}`, () => { r.cat = v; if (isGap) state.rules[r.payee] = { item: r.item, cat: v }; }); } }, CATS.map(c => h('option', { selected: c === cat }, c))), isGap && 'found by Savey')),
    h('span', { class: 'amt' }, rs(r.amount)),
    isGap ? h('span') : h('button', { class: 'bin', 'aria-label': `Delete ${name}, ${rs(r.amount)}`, onclick: () => change(`${cap(name)} deleted`, () => { state.history = state.history.filter(x => x.id !== r.id); }) }, icon('M5 7h14M10 4h4M7 7l1 13h8l1-13M10 11v5M14 11v5')));
}

// --- Goal -------------------------------------------------------------------
let cut = 200;
function renderGoal() {
  const g = state.goal, box = $('goal');
  if (!g) {
    return box.replaceChildren(h('h1', { id: 'goal-title', tabIndex: -1 }, 'What are you saving for?'), h('p', { class: 'muted' }, 'Set one goal and Savey works out what’s safe to spend each day.'), h('div', { class: 'acts' }, h('button', { class: 'btn solid', onclick: openGoal }, 'Set a goal')));
  }
  const p = core.goalPlan(g, now()), missing = sum(smallGaps()), byDate = shortDate(g.by + 'T12:00', { year: 'numeric' });
  const out = h('output', {}), amount = h('span');
  const slide = h('input', { type: 'range', min: 0, max: 1000, step: 50, value: cut, id: 'cut', oninput: e => { cut = +e.target.value; tell(); } });
  const tell = () => {
    amount.textContent = `Spend ${rs(cut)} less a week`;
    slide.setAttribute('aria-valuetext', `${rs(cut)} less a week`);
    const n = core.goalPlan(g, now(), cut).sooner;
    out.textContent = cut && n > 0 ? `You get there ${plural(n, 'day')} sooner` : 'You get there on the day you picked';
  };
  tell();
  box.replaceChildren(...[
    h('h1', { id: 'goal-title', tabIndex: -1 }, p.left ? g.name : `${g.name} is fully saved`),
    h('div', { class: 'card' },
      h('p', { class: 'big' }, rs(g.saved), h('small', {}, ` of ${rs(g.amount)}`)),
      h('div', { class: 'track' }, h('i', { style: `width:${Math.min(100, g.saved / g.amount * 100)}%` })),
      p.left > 0 ? h('p', {}, `Put aside ${rs(p.perMonth)} a month to finish by ${byDate}.`) : '',
      h('div', { class: 'acts' }, p.left > 0 && h('button', { class: 'btn solid', onclick: openPutAside }, 'I put money aside'), h('button', { class: 'text', onclick: openGoal }, 'Edit goal'))),
    p.left > 0 && h('div', { class: 'card' }, h('label', { htmlFor: 'cut', style: 'font-weight:600' }, amount), slide, out),
    p.left > 0 && missing > 0 && h('div', { class: 'card' }, h('p', {}, `The ${rs(missing)} missing from your log is worth ${plural(Math.round(missing / p.perDay), 'day')} of saving for this.`), h('a', { class: 'text', href: '#missing' }, 'See those payments'))
  ].filter(Boolean));
}

// --- A payment the Shortcut just reported -----------------------------------
function newMoment(m) {
  const g = guess(isSample ? sample.samplePlaces() : state.history, m);
  if (g.level === 'auto') change(`Logged ${g.item}, ${rs(g.amount)}`, () => addEntry(g.item, g.amount, core.guessCat(g.item).cat, 'auto', m));
  else { state.pending.push({ ...m, guess: g }); save(); render(); }
  go('today'); $('screen-today').scrollTop = 0;
  setTimeout(() => $('moment-title')?.focus({ preventScroll: true }), 50);
}
function addEntry(item, amount, cat, source, m = {}) {
  state.history.push({ id: newId(), ts: m.ts || now().toISOString(), lat: m.lat ?? null, lng: m.lng ?? null, item: item.trim().toLowerCase(), amount, cat, source });
}
function renderMoment() {
  const m = state.pending[0], box = $('moment');
  box.hidden = !m; if (!m) return;
  const g = m.guess, time = new Date(m.ts).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
  const known = g.level === 'confirm';
  box.replaceChildren(h('p', { class: 'muted' }, `Payment at ${time}`), h('h2', { id: 'moment-title', tabIndex: -1, style: 'outline:none' }, known ? `${cap(g.item)}, ${rs(g.amount)}?` : 'What did you pay for?'),
    h('div', { class: 'acts' },
      known && h('button', { class: 'btn solid', onclick: () => change(`${cap(g.item)}, ${rs(g.amount)} saved`, () => { state.pending.shift(); addEntry(g.item, g.amount, core.guessCat(g.item).cat, 'yes', m); }) }, 'Yes, save it'),
      h('button', { class: `btn ${known ? 'line' : 'solid'}`, onclick: () => openAdd(m) }, known ? 'Something else' : 'Say what it was'),
      h('button', { class: 'text', onclick: () => change('Payment removed', () => state.pending.shift()) }, 'Didn’t pay')),
    state.pending.length > 1 ? h('p', { class: 'muted' }, `${state.pending.length - 1} more waiting`) : '');
}

// --- Voice: same /api/dictate contract as the live app, plus an optional items list ---
let rec = null, recTimer = 0;
function stopVoice(cancel) { if (rec && rec.state !== 'inactive') { rec.cancelled = !!cancel; rec.stop(); } }
async function voice(btn, status, done, label) {
  if (rec) return stopVoice();
  const set = on => { btn.classList.toggle('live', on); btn.setAttribute('aria-label', on ? 'Stop recording' : 'Record your voice'); if (label) label.textContent = on ? 'Stop' : 'Speak'; };
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
  catch { status.textContent = 'The microphone is blocked. Allow it in your browser settings, or type instead.'; return; }
  if (!btn.isConnected || rec) return stream.getTracks().forEach(t => t.stop());
  const chunks = [], r = rec = new MediaRecorder(stream);
  r.ondataavailable = e => chunks.push(e.data);
  r.onstop = async () => {
    clearTimeout(recTimer); stream.getTracks().forEach(t => t.stop()); rec = null; set(false);
    if (r.cancelled) return;
    status.textContent = 'Working out what you said…'; btn.disabled = true;
    try {
      const res = await fetch('/api/dictate', { method: 'POST', headers: { 'content-type': r.mimeType || 'audio/mp4' }, body: new Blob(chunks, { type: r.mimeType }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Voice isn’t available right now. Type it instead.');
      if (btn.isConnected) done(data);
    } catch (e) { status.textContent = e instanceof TypeError ? 'No connection. Type it instead.' : e.message; }
    finally { btn.disabled = false; }
  };
  r.start(); set(true); status.textContent = 'Listening. Tap again to stop.';
  recTimer = setTimeout(() => stopVoice(), 25000);
}

// Browsers load their voices late, so the first list is often empty
async function deviceVoices() {
  const s = window.speechSynthesis; if (!s) return [];
  if (!s.getVoices().length) await new Promise(done => { s.addEventListener('voiceschanged', done, { once: true }); setTimeout(done, 1500); });
  return s.getVoices();
}
async function speak() {
  const text = $('say').textContent, lang = LANGS.find(l => l.code === state.lang), out = $('say-status'), b = $('play');
  b.disabled = true; out.textContent = '';
  try {
    const res = await fetch('/api/speak', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, language: lang.bcp }) });
    if (!res.ok || !/^audio/.test(res.headers.get('content-type') || '')) throw 0;
    const url = URL.createObjectURL(await res.blob()), a = new Audio(url);
    a.onended = () => URL.revokeObjectURL(url); await a.play();
  } catch {
    const v = (await deviceVoices()).find(v => v.lang.replace('_', '-').startsWith(lang.code));
    if (!v) out.textContent = `No ${lang.english} voice is available in this browser.`;
    else { const u = new SpeechSynthesisUtterance(text); u.voice = v; u.lang = v.lang; speechSynthesis.cancel(); speechSynthesis.speak(u); out.textContent = 'Read by your device’s own voice.'; }
  } finally { b.disabled = false; }
}

// --- Sheets -----------------------------------------------------------------
const sheet = $('sheet');
function openSheet(title, ...body) {
  sheet.replaceChildren(h('div', { class: 'sheet-head' }, h('h2', { id: 'sheet-title', tabIndex: -1 }, title), h('button', { class: 'text', onclick: () => sheet.close() }, 'Close')), ...body);
  if (!sheet.open) sheet.showModal();
  $('sheet-title').focus();
}
sheet.onclose = () => stopVoice(true);
sheet.onclick = e => { if (e.target === sheet) sheet.close(); };

function openAdd(moment) {
  const label = h('span', {}, 'Speak'), mic = h('button', { type: 'button', class: 'btn big-mic' }, icon(MIC), label);
  const input = h('input', { type: 'text', autocomplete: 'off', placeholder: 'chai 20, auto 60', maxLength: 200 });
  const status = h('p', { class: 'muted', role: 'status' }, 'Try “chai bees, auto saath”. That makes two entries.');
  const check = h('div', { class: 'check' }), go = h('button', { class: 'btn solid', disabled: true }, 'Save');
  let items = [];
  const show = () => {
    check.replaceChildren(...items.map(it => h('div', {},
      h('input', { type: 'text', value: it.item, maxLength: 40, 'aria-label': 'What it was', oninput: e => { it.item = e.target.value; ready(); } }),
      h('input', { type: 'number', value: it.amount, min: 1, step: 'any', inputMode: 'decimal', 'aria-label': `Amount for ${it.item} in rupees`, oninput: e => { it.amount = +e.target.value; ready(); } }),
      h('select', { 'aria-label': `Category for ${it.item}`, onchange: e => { it.cat = e.target.value; } }, CATS.map(c => h('option', { selected: c === it.cat }, c))))));
    ready();
  };
  const ready = () => {
    const ok = items.length && items.every(i => i.item.trim() && i.amount > 0);
    go.disabled = !ok; go.textContent = ok ? `Save ${items.length > 1 ? `${items.length} spends, ` : ''}${rs(sum(items))}` : 'Save';
  };
  input.oninput = () => { items = core.parseSpend(input.value); status.textContent = items.length || !input.value.trim() ? 'Check the amounts before you save.' : 'Add an amount, like “chai 20”.'; show(); };
  mic.onclick = () => voice(mic, status, d => {
    const all = core.parseSpend(d.heard || '');   // the server returns one item; the transcript may hold more
    const got = d.items?.length ? d.items : all.length > 1 ? all : d.amount ? [{ item: d.item || 'something', amount: d.amount }] : all;
    items = got.map(i => ({ item: String(i.item || i.what || 'something'), amount: Number(i.amount) || 0, cat: CATS.includes(i.cat || i.category) ? i.cat || i.category : core.guessCat(i.item || i.what || '').cat }));
    status.textContent = items.length ? `Heard “${d.heard || items.map(i => `${i.item} ${i.amount}`).join(', ')}”. Check it, then save.` : 'No amount heard. Try again, or type it.';
    show();
  }, label);
  openSheet(moment ? 'What did you pay for?' : 'Add a spend', h('form', {
    onsubmit: e => {
      e.preventDefault(); if (go.disabled) return;
      const done = items.map(i => ({ ...i }));
      sheet.close();
      change(done.length > 1 ? `${done.length} spends saved` : `${cap(done[0].item)}, ${rs(done[0].amount)} saved`, () => {
        if (moment) state.pending = state.pending.filter(p => p !== moment);
        done.forEach(i => addEntry(i.item, i.amount, i.cat, 'typed', moment));
      });
    }
  }, mic, h('label', {}, 'Or type it', input), status, check, go));
}

function openUpload() {
  const status = h('p', { role: 'status' });
  openSheet('Add a bank statement',
    h('p', {}, 'Download this month’s statement from your bank’s app or website, then pick the file here.'),
    h('p', { style: 'margin-top:10px' }, 'A CSV is matched inside this browser and never uploaded. A PDF is sent to Sarvam to be read, and Sarvam can keep files for 45 days.'),
    h('div', { class: 'acts' }, h('button', { class: 'btn solid', onclick: () => $('file').click() }, 'Choose a file'), h('a', { class: 'text', href: '/sample-statement.csv', download: 'savey-sample-statement.csv', style: 'display:inline-flex;align-items:center' }, 'Get a sample CSV')), status);
  $('file').onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    status.className = ''; status.textContent = `Reading ${f.name}…`;
    try {
      let rows;
      if (/\.pdf$/i.test(f.name) || f.type === 'application/pdf') {
        const res = await fetch('/api/extract', { method: 'POST', headers: { 'content-type': 'application/pdf' }, body: f });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !Array.isArray(data.rows)) throw new Error(data.error || 'PDF reading isn’t available right now. Use the CSV version of your statement.');
        rows = data.rows.map(r => ({ ts: core.parseDate(String(r.date), r.time || '')?.toISOString(), hasTime: !!r.time, payee: String(r.payee || 'Unknown payee'), amount: Number(r.debit || r.credit) || 0, credit: !r.debit })).filter(r => r.ts && r.amount);
        if (!rows.length) throw new Error('No payments could be read from that PDF. Use the CSV version.');
      } else rows = core.parseStatement(await f.text());
      if (isSample) openReal();
      const added = absorb(state, rows);
      selected = null; arrive = true; save(); render(); sheet.close();
      toast(added.length ? `${plural(added.length, 'missing payment')} found` : 'Nothing new is missing');
      go('missing');
    } catch (err) { status.className = 'err'; status.textContent = err.message; }
  };
}

const num = (label, value, props = {}) => { const input = h('input', { type: 'number', inputMode: 'numeric', min: 0, value: value ?? '', ...props }); return { input, el: h('label', {}, label, input) }; };
function openPlan() {
  const a = num('Income each month (₹)', state.profile?.income), b = num('Rent, EMIs and other fixed bills (₹)', state.profile?.fixed), c = num('Daily limit if you leave income empty (₹)', state.limit, { min: 1, required: true });
  const err = h('p', { class: 'err', role: 'alert' });
  openSheet('Your plan', h('form', { onsubmit: e => {
    e.preventDefault(); const income = +a.input.value, fixed = +b.input.value;
    if (income && fixed >= income) { err.textContent = 'Fixed bills are as big as your income. Check both amounts.'; return; }
    sheet.close(); change('Plan saved', () => { state.profile = income ? { income, fixed } : null; state.limit = +c.input.value; });
  } }, h('p', { class: 'muted' }, 'These stay in this browser.'), a.el, b.el, c.el, err, h('button', { class: 'btn solid' }, 'Save plan')));
}
function openGoal() {
  const g = state.goal, tomorrow = new Date(+now() + 86400000), iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const name = h('input', { type: 'text', required: true, maxLength: 30, value: g?.name || '', placeholder: 'Goa trip' }), amt = num('How much (₹)', g?.amount, { min: 1, required: true }), saved = num('Already saved (₹)', g?.saved || 0), by = h('input', { type: 'date', required: true, min: iso(tomorrow), value: g?.by || '' });
  openSheet(g ? 'Edit goal' : 'Set a goal', h('form', { onsubmit: e => {
    e.preventDefault(); sheet.close();
    change('Goal saved', () => { state.goal = { name: name.value.trim(), amount: +amt.input.value, saved: +saved.input.value, by: by.value }; });
  } }, h('label', {}, 'What for', name), amt.el, saved.el, h('label', {}, 'By when', by), h('button', { class: 'btn solid' }, 'Save goal'),
    g && h('button', { type: 'button', class: 'text', onclick: () => { sheet.close(); change('Goal removed', () => { state.goal = null; }); } }, 'Remove goal')));
}
function openPutAside() {
  const a = num('How much did you put aside? (₹)', '', { min: 1, required: true });
  openSheet('I put money aside', h('form', { onsubmit: e => { e.preventDefault(); const v = +a.input.value; sheet.close(); change(`${rs(v)} added to ${state.goal.name}`, () => { state.goal.saved += v; }); } },
    h('p', { class: 'muted' }, 'Savey can’t see your balance or move money, so this is just your own record.'), a.el, h('button', { class: 'btn solid' }, 'Add it')));
}
async function openShare() {
  const canvas = h('canvas', { id: 'share-canvas', width: 1080, height: 1350, role: 'img', 'aria-label': 'Preview of your share picture' });
  const show = h('input', { type: 'checkbox' }), status = h('p', { role: 'status' });
  const draw = () => drawCard(canvas, smallGaps(), show.checked, now(), isSample);
  show.onchange = draw;
  openSheet('Share my count', canvas, h('label', { class: 'same', style: 'display:flex' }, show, 'Show rupee amounts'),
    h('div', { class: 'acts' }, h('button', { class: 'btn solid', onclick: () => canvas.toBlob(async blob => {
      const file = new File([blob], 'savey.png', { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
      const url = URL.createObjectURL(blob); h('a', { href: url, download: 'savey.png' }).click(); setTimeout(() => URL.revokeObjectURL(url), 2000);
      status.textContent = 'Picture saved to your downloads.';
    }) }, 'Share picture')), h('p', { class: 'muted small', style: 'margin-top:10px' }, 'Shop names are never on the picture.'), status);
  await document.fonts.load('800 100px "Anek Latin"').catch(() => {}); draw();
}

// --- Page -------------------------------------------------------------------
function render() {
  $('mode-btn').hidden = !isSample; $('mode-btn').textContent = 'Exit sample';
  $('set-mode-title').textContent = isSample ? 'Use my own data' : 'See the sample';
  $('set-mode-sub').textContent = isSample ? 'You’re looking at a made-up January 2027' : 'Your own data stays as it is';
  $('set-plan-now').textContent = state.profile ? `${rs(state.profile.income)} income, ${rs(state.profile.fixed)} bills` : `${rs(state.limit)} daily limit`;
  $('wipe-title').textContent = isSample ? 'Reset the sample' : 'Delete my data'; $('wipe-sub').textContent = isSample ? 'Puts every payment back' : 'Removes everything from this browser';
  $('scenes').hidden = !isSample;
  renderMoment(); renderGhosts(); renderSafe(); renderChart(); renderCats(); renderLog(); renderGoal();
}
const trySample = fresh => openSample(fresh).then(() => go('today')).catch(() => toast('The sample could not load. Check your connection and try again.'));

$('mode-btn').onclick = $('set-mode').onclick = () => { if (isSample) { openReal(); go('today'); } else trySample(); };
$('set-plan').onclick = openPlan; $('set-upload').onclick = openUpload;
$('add').onclick = () => openAdd();
$('clear-filter').onclick = () => { filter = null; renderCats(); renderLog(); };
$('more').onclick = () => { showAll = !showAll; renderLog(); };
$('play').onclick = speak;
$('lang').append(...LANGS.map(l => h('option', { value: l.code, lang: l.code }, l.name)));
$('lang').onchange = e => { state.lang = e.target.value; save(); renderSafe(); };
$('scene-list').append(...sample.SCENES.map(s => h('button', { class: 'chip', onclick: () => { state.pending = []; newMoment(sample.sceneMoment(s)); } }, s.label)));
$('export').onclick = () => {
  const url = URL.createObjectURL(new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' }));
  h('a', { href: url, download: isSample ? 'savey-sample-data.json' : 'savey-data.json' }).click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
};
$('wipe').onclick = () => {
  if (isSample) return openSheet('Start the sample again?', h('p', {}, 'This is sample data. Your own data isn’t touched.'), h('div', { class: 'acts' }, h('button', { class: 'btn solid', onclick: () => { sheet.close(); trySample(true); } }, 'Reset the sample')));
  openSheet('Delete your data?', h('p', {}, 'This removes every spend, statement and goal from this browser. It can’t be undone.'),
    h('div', { class: 'acts' }, h('button', { class: 'btn solid', onclick: () => { try { localStorage.removeItem(REAL); } catch {} sheet.close(); openReal(); toast('Your data is deleted'); } }, 'Delete everything'), h('button', { class: 'text', onclick: () => sheet.close() }, 'Keep it')));
};
let lastW = innerWidth;
addEventListener('resize', () => { if (innerWidth !== lastW) { lastW = innerWidth; if (screen === 'spends') renderChart(); } });

// The iPhone Shortcut opens /#t=2026-12-25T20:06&lat=12.9&lng=77.6
function readLink() {
  const p = new URLSearchParams(location.hash.slice(1));
  if (!p.has('t')) return false;
  history.replaceState(null, '', location.pathname + '#today');
  show('today');
  const when = new Date(p.get('t')), n = v => v !== null && v.trim() !== '' && Number.isFinite(+v) ? +v : null;
  openReal();
  newMoment({ ts: (isNaN(when) ? new Date() : when).toISOString(), lat: n(p.get('lat')), lng: n(p.get('lng')) });
  return true;
}
addEventListener('hashchange', route);
if (!readLink()) {
  const mine = read(localStorage, REAL);
  if (mine?.history?.length || mine?.gaps?.length || mine?.pending?.length || mine?.goal || mine?.profile) openReal();
  else await openSample().catch(openReal);   // first visit: show it working, clearly labelled
  const name = location.hash.slice(1);
  show(name in SCREENS ? name : 'today');
}

// --- Install ----------------------------------------------------------------
let installEvent = null;
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
$('install-row').hidden = !!standalone;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvent = e; });
addEventListener('appinstalled', () => { $('install-row').hidden = true; toast('Savey is installed'); });
$('install').onclick = async () => {
  if (installEvent) { const e = installEvent; installEvent = null; return e.prompt(); }
  const ios = /iPhone|iPad/.test(navigator.userAgent);
  openSheet('Install Savey', h('p', {}, ios ? 'In Safari, tap Share, then Add to Home Screen.' : 'Open your browser’s menu and choose Install or Add to Home screen.'));
};
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
