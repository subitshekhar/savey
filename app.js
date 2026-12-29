import * as core from './core.js';
import { guess } from './guess.js';
import * as sample from './sample.js';
import { MAP, CATS, COLOURS, EXEMPT, findApp, guessCat, migrate } from './categories.js';
import { QUICK, inPeriod, totals, fold, weekday, byWeekday, grade, limitScore, namedScore, bankSplit } from './insights.js';
import * as statement from './statement.js';
import { loggedEntries, findMatches, edited, removeEntry, isoDay, noon } from './changes.js';
import { drawCard } from './share.js';
import { factsOf, purchaseOf, askedAmount, isFollowUp } from './facts.js';
import { LANGS, SPOKEN, isLang, otherScript } from './languages.js';

const { sum, SMALL } = core;
const $ = id => document.getElementById(id);
const rs = n => (n < 0 ? '-' : '') + '₹' + Math.abs(Math.round(n)).toLocaleString('en-IN');
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;
const shortDate = (d, o = {}) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', ...o });
const colour = c => `--c: ${COLOURS[c] || COLOURS.Other}`;
const filed = ({ cat, sub = '' }) => ({ cat, sub });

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
// The same idea for drawings: an SVG element with its attributes and children
function svgEl(tag, attrs, ...kids) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const k in attrs) el.setAttribute(k, attrs[k]);
  el.append(...kids);
  return el;
}
const icon = paths => svgEl('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, svgEl('path', { d: paths }));
const MIC = 'M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5 11a7 7 0 0 0 14 0M12 18v3';

// One list of every subcategory, grouped by category. The plain category name means "not sure which".
function catSelect(now, label, pick) {
  const option = (cat, sub) => h('option', { value: `${cat}|${sub}`, selected: cat === now.cat && sub === (now.sub || '') }, sub || cat);
  return h('select', { 'aria-label': label, onchange: e => { const [cat, sub] = e.target.value.split('|'); pick({ cat, sub }); } },
    CATS.map(c => MAP[c].length ? h('optgroup', { label: c }, option(c, ''), MAP[c].map(x => option(c, x))) : option(c, '')));
}

// --- State. Sample and real data never share a key --------------------------
const REAL = 'savey.v1', SAMPLE = 'savey.sample.v5';
const blank = () => ({ monthly: 0, history: [], pending: [], gaps: [], rules: {}, goal: null, receipt: null, undo: [] });
// Older data had income, bills and a daily limit. They become the one monthly limit.
function upgrade(data) {
  const s = migrate(data);
  if (!s.monthly) s.monthly = s.profile ? s.profile.income - s.profile.fixed : (s.limit || 500) * 30;
  delete s.profile; delete s.limit;
  return s;
}
let isSample = false, state = blank();
let selected = null, filter = null, period = 'month', only = null, showAll = false;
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
    next = { ...blank(), history: sample.sampleLog(), monthly: sample.sampleMonthly, goal: { ...sample.sampleGoal } };
    absorb(next, core.parseStatement(await res.text()));
  }
  isSample = true; state = upgrade(next); reset();
}
function openReal() { isSample = false; state = upgrade({ ...blank(), ...(read(localStorage, REAL) || {}) }); reset(); }
function reset() { selected = null; openRing = null; filter = null; only = null; period = 'month'; showAll = false; talk = []; $('toast').hidden = true; stopVoice(true); save(); render(); }

// Adds a statement to a state: matched rows teach payee rules, unmatched ones become gaps
function absorb(target, rows) {
  const m = core.matchStatement(rows, target.history);
  for (const { row, entry } of m.matched) target.rules[row.payee] = { item: entry.item, ...filed(entry.cat ? entry : guessCat(entry.item)) };
  const known = new Set(target.gaps.map(g => g.id));
  const added = m.missing.filter(g => !known.has(g.id));
  target.gaps.push(...added);
  // ids of logged spends the bank also shows: the "logged" side of Missing
  target.matched = [...new Set([...(target.matched || []), ...m.matched.map(x => x.entry.id)])];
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
  const { undo = [], ...rest } = state, wasSample = isSample;
  const step = { text, data: JSON.stringify(rest) };
  state.undo = [...undo, step].slice(-10);
  fn(); save(); render();
  toast(text, () => { if (wasSample === isSample) undoLast(); });
}
function undoLast() {
  const stack = state.undo || [], step = stack.pop();
  if (!step) return null;
  state = upgrade({ ...blank(), ...JSON.parse(step.data), undo: stack });
  selected = null; save(); render();
  return step.text;
}

// --- Screens ---------------------------------------------------------------
const SCREENS = { today: 'safe-title', missing: 'ghost-title', spends: 'score-title', goal: 'goal-title', settings: 'set-title' };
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

// Names a batch of payments at once, and remembers the answer for that merchant
function answerGaps(batch, item, place, status = 'done') {
  const label = status === 'done' ? cap(item) : status === 'self' ? 'Moved to yourself' : 'Marked to check with your bank';
  change(batch.length > 1 ? `${label}, for ${batch.length} payments` : label, () => {
    for (const x of batch) Object.assign(x, status === 'done' ? { status, item, ...place } : { status });
    if (status === 'done') state.rules[batch[0].payee] = { item, ...place };
    selected = null;
  });
}
const openAsk = id => { selected = id; stopVoice(true); renderGhosts(); focusAsk(); };
const closeAsk = () => { selected = null; stopVoice(true); renderGhosts(); $('ghost-title').focus(); };

// One row per merchant; the button names all of that merchant's payments
function merchantRow(list) {
  const g = list[0], total = sum(list), open = g.status === 'open', s = suggestions(g);
  const meta = list.length === 1 ? `${rs(total)}, ${shortDate(g.ts)}` : `${list.length} payments, ${rs(total)}`;
  const main = h('button', { class: 'who', 'aria-label': `${g.payee}, ${meta}. Details.`, onclick: () => openAsk(g.id) }, h('b', {}, g.payee), h('span', {}, meta));
  const word = !open ? { done: cap(g.item || ''), self: 'To myself', flagged: 'Check with bank' }[g.status] : s.sure ? `${cap(s.list[0])}${s.learned ? ' ✓' : '?'}` : 'What was it?';
  const act = h('button', {
    class: `chip${open && s.learned ? ' best' : ''}`, 'aria-label': open && s.sure ? `${g.payee} was ${s.list[0]}` : `${word}, ${g.payee}`,
    onclick: () => open && s.sure ? answerGaps(list, s.list[0], filedAs(s.list[0], s)) : openAsk(g.id)
  }, word);
  return h('li', {}, main, act);
}
const byPayee = gaps => Object.values(gaps.reduce((o, g) => ((o[g.payee] ||= []).push(g), o), {}))
  .sort((x, y) => sum(y) - sum(x));

function renderGhosts() {
  if (selected && !state.gaps.some(g => g.id === selected)) selected = null;
  const open = openGaps(), split = bankSplit(state);
  $('badge').hidden = !open.length; $('badge').textContent = open.length;
  $('badge').setAttribute('aria-label', `${open.length} to explain`);

  const title = $('ghost-title'), sum$ = $('bank-split'), foot = $('ghost-foot');
  if (!state.receipt) {
    title.textContent = 'See where your unlogged money went';
    sum$.replaceChildren(h('p', { class: 'lede' }, 'Add a bank statement to compare it with what you logged.'));
    $('wall').replaceChildren();
    foot.replaceChildren(...[h('button', { class: 'btn solid', onclick: openUpload }, 'Add a statement'),
      !isSample && h('button', { class: 'text', onclick: () => trySample() }, 'Try with sample data')].filter(Boolean));
    return renderAsk();
  }
  // Statements added before matches were kept have no logged side to compare with
  const known = !!state.matched, total = split.logged + split.missing;
  title.replaceChildren(h('small', {}, known ? 'Left your bank' : 'Not logged'), rs(known ? total : split.missing));
  const side = (cls, name, v) => h('p', { class: cls }, h('b', {}, rs(v)), h('span', {}, name));
  sum$.replaceChildren(...(known ? [
    h('div', { class: 'split-bar', 'aria-hidden': 'true' }, h('i', { style: `flex:${split.logged}` }), h('i', { class: 'rest', style: `flex:${split.missing}` })),
    h('div', { class: 'sides' }, side('in', 'Logged', split.logged), side('out', 'Not logged', split.missing))] : []));

  // Familiar: named before, or the shop's name says enough. The rest is worth a look.
  const strange = list => !state.rules[list[0].payee] && (list.some(g => g.amount > SMALL) || !suggestions(list[0]).sure);
  const groups = byPayee(open), flagged = byPayee(state.gaps.filter(g => g.status === 'flagged'));
  const named = byPayee(state.gaps.filter(g => g.status === 'done' || g.status === 'self'));
  const block = (name, lists, cls = '') => lists.length && [h('h2', {}, name), h('ul', { class: `merchants ${cls}` }, lists.map(merchantRow))];
  $('wall').replaceChildren(...[
    !open.length && !flagged.length && h('p', { class: 'muted' }, 'Everything is logged.'),
    block('Look into these', [...flagged, ...groups.filter(strange)], 'look'),
    block('Looks familiar', groups.filter(l => !strange(l))),
    named.length && h('details', {}, h('summary', {}, `Named (${named.length})`), h('ul', { class: 'merchants' }, named.map(merchantRow)))
  ].flat().filter(Boolean));
  foot.replaceChildren(h('button', { class: 'btn solid', onclick: openUpload }, isSample ? 'Use my own statement' : 'Add bank statement'),
    split.missing > 0 && h('button', { class: 'text', onclick: openShare }, 'Share my count') || '');
  renderAsk();
}
// The category for a name: from the word itself when clear, else from the merchant
const filedAs = (item, s) => { const c = guessCat(item); return c.sure ? filed(c) : s.filed; };
const focusAsk = () => {
  const t = $('ask-title'); if (!t) return;
  t.focus({ preventScroll: true });
  $('ask').scrollTop = 0;
  if ($('screen-missing').scrollHeight > $('screen-missing').clientHeight + 4) $('ask').scrollIntoView({ block: 'nearest' });   // short phones
};

function suggestions(g) {
  const rule = state.rules[g.payee], cat = guessCat(g.payee);
  const byCat = { 'Eating out': ['chai', 'lunch', 'snacks'], Kitchen: ['groceries', 'milk', 'snacks'], Travel: ['auto', 'metro', 'cab'], Lifestyle: ['clothes', 'haircut'], Leisure: ['popcorn', 'movie', 'games'], 'Health and learning': ['medicines', 'photocopies', 'doctor'] };
  const hint = Object.entries({ metro: 'metro', juice: 'juice', xerox: 'photocopies', vada: 'vada pav', tea: 'chai', chai: 'chai', cab: 'cab', cinema: 'movie' }).find(([w]) => g.payee.toLowerCase().split(/\W+/).includes(w))?.[1];
  const list = [...new Set([rule?.item, hint, ...(byCat[rule?.cat || cat.cat] || ['chai', 'snacks', 'auto'])].filter(Boolean))].slice(0, 4);
  return { list, learned: !!rule, sure: !!rule || cat.sure, filed: filed(rule?.cat ? rule : cat) };
}

function renderAsk() {
  const g = state.gaps.find(x => x.id === selected), box = $('ask');
  box.hidden = !g;
  if (!g) return box.replaceChildren();
  const when = shortDate(g.ts, { weekday: 'short' }) + (g.hasTime ? ', ' + new Date(g.ts).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) : '');
  const head = h('h3', { id: 'ask-title', tabIndex: -1 }, `${rs(g.amount)} to ${g.payee}`);
  if (g.status !== 'open') {
    const text = { done: `${cap(g.item || '')}, filed under ${g.sub || g.cat}.`, self: 'Moved to yourself, so it doesn’t count as spending.', flagged: 'You don’t recognise this one. Call the number on your card or passbook and ask your bank about it.' }[g.status];
    box.replaceChildren(head, h('p', { class: 'meta' }, when), h('p', { style: 'margin-top:12px' }, text),
      h('div', { class: 'odd' }, h('button', { class: 'text', onclick: () => { g.status = 'open'; delete g.item; delete g.cat; delete g.sub; save(); render(); focusAsk(); } }, 'Change the answer'),
        h('button', { class: 'text', onclick: closeAsk }, 'Close')));
    return;
  }
  const others = state.gaps.filter(x => x.status === 'open' && x.id !== g.id && x.payee === g.payee);
  const same = others.length ? h('input', { type: 'checkbox', checked: true }) : null;
  const s = suggestions(g);
  const answer = (item, place, status) => answerGaps([g, ...(same?.checked ? others : [])], item, place, status);
  const input = h('input', { type: 'text', maxLength: 40, autocomplete: 'off', placeholder: 'Something else', 'aria-label': 'Say what it was' });
  const status = h('p', { class: 'small meta', role: 'status' });
  const fromText = t => {
    const item = t.trim().toLowerCase(); if (!item) { status.textContent = 'Type what it was first.'; input.focus(); return; }
    answer(item, filedAs(item, s));
  };
  const mic = h('button', { type: 'button', class: 'mic', 'aria-label': 'Answer by voice' }, icon(MIC));
  mic.onclick = () => voice(mic, status, d => {
    input.value = d.items?.[0]?.item || d.heard || '';
    status.textContent = input.value ? `Heard “${d.heard || input.value}”. Check it, then save.` : 'Nothing heard. Try again.';
  });
  box.replaceChildren(...[
    head, h('p', { class: 'meta' }, when),
    h('p', { class: 'q' }, s.learned ? `Last time this was ${s.list[0]}. Same again?` : 'What was it?'),
    h('div', { class: 'chips' }, s.list.map((t, i) => h('button', { class: `chip${!i && s.sure ? ' best' : ''}`, onclick: () => answer(t, filedAs(t, s)) }, cap(t)))),
    h('form', { class: 'say-form', onsubmit: e => { e.preventDefault(); fromText(input.value); } }, mic, input, h('button', { class: 'btn solid' }, 'Save')),
    status,
    same && h('label', { class: 'same' }, same, `Same for ${others.length} more from here (${rs(sum(others))})`),
    h('div', { class: 'odd' },
      h('button', { class: 'text', onclick: () => answer(null, null, 'self') }, 'Sent to myself'),
      h('button', { class: 'text', onclick: () => answer(null, null, 'flagged') }, 'I don’t know this'),
      h('button', { class: 'text', onclick: closeAsk }, 'Close'))
  ].filter(Boolean));
}

// --- Safe to spend ----------------------------------------------------------
function renderSafe() {
  const s = core.safeToday(state, now()), left = Math.round(s.left), over = left < 0;
  $('safe-title').textContent = over ? 'Over for today by' : 'Safe to spend today';
  $('safe-num').textContent = (over ? '−' : '') + rs(Math.abs(left));
  $('safe-num').style.setProperty('--chars', $('safe-num').textContent.length);
  $('safe-num').className = `safe-num${over ? ' over' : left > 0 ? ' left' : ''}`;
  const saved = Math.round(core.savings(state, now()).month);
  $('safe-sub').replaceChildren(`${rs(s.today)} spent of ${rs(s.allowance)} today. `, h('button', { class: 'text', onclick: openPlan }, 'Change limit'),
    h('span', { class: 'saved-line' }, `${saved < 0 ? 'Over limit' : 'Saved'} this month: `, h('b', { class: saved < 0 ? 'down' : 'up' }, rs(Math.abs(saved)))));
  const month = s.before + s.today, week = core.weekSpend(state, now());
  const weekLimit = s.budget / s.lastDay * 7;
  $('meters').replaceChildren(...[['This week', week, weekLimit, 'Resets Monday'], ['This month', month, s.budget, `Resets 1 ${new Date(now().getFullYear(), now().getMonth() + 1, 1).toLocaleDateString('en-IN', { month: 'short' })}`]].map(([name, v, max, note]) => {
    const pct = max > 0 ? v / max * 100 : 100;
    return h('div', { class: 'meter' }, h('p', {}, h('b', {}, name), `${rs(v)} of ${rs(Math.max(0, max))}`),
      h('div', { class: 'track' }, h('i', { class: pct > 100 ? 'over' : pct >= 90 ? 'near some' : pct > 0 ? 'some' : '', style: `width:${Math.min(100, pct)}%` })),
      h('p', {}, h('span', {}, pct > 100 ? `${rs(v - max)} over` : `${Math.round(pct)}% used`), h('span', {}, note)));
  }), goalMeter());
}
// How long the rest of a goal takes at the recent saving pace
function timeLeft(left) {
  const days = core.daysToSave(left, core.savings(state, now()).pace);
  return days ? `About ${plural(days, 'day')} left` : 'Not saving yet';
}
function goalMeter() {
  const g = core.filledGoal(state, now());
  if (!g) return h('div', { class: 'meter' }, h('p', {}, h('b', {}, 'Saving goal'), h('button', { class: 'text', onclick: openGoal }, 'Set a goal')));
  const pct = Math.min(100, g.saved / g.amount * 100), left = g.amount - g.saved;
  return h('div', { class: 'meter' }, h('p', {}, h('b', {}, g.name), `${rs(g.saved)} of ${rs(g.amount)}`),
    h('div', { class: 'track' }, h('i', { class: `goal ${core.goalStatus(state, now()).tone}${pct > 0 ? ' some' : ''}`, style: `width:${pct}%` })),
    h('p', {}, h('span', {}, left > 0 ? timeLeft(left) : 'Goal reached'), h('span', {}, left > 0 ? `${rs(left)} to go` : '')));
}

// --- Three rings: the month at a glance ---------------------------------------
let openRing = null, pickedDay = null;
const WORDS_FOR = { good: 'Good', watch: 'Watch', low: 'Low' };
const RING_NAMES = { limit: 'Within limit', named: 'Tracked', goal: 'Goal' };
const monthDay = d => new Date(now().getFullYear(), now().getMonth(), d);
// The goal ring takes its colour and word from the same status as the Goal screen
const toneOf = (key, x) => key === 'goal' ? x.tone || 'none' : grade(x.score);
const wordFor = (key, x) => key === 'goal' ? x.word : WORDS_FOR[toneOf(key, x)];

function scores() {
  const limit = limitScore(state, now()), named = namedScore(state, now()), goal = core.goalStatus(state, now());
  return {
    limit: { ...limit, note: limit.score === null ? 'Add a spend' : `${limit.within} of ${plural(limit.days.length, 'day')}` },
    named: { ...named, note: named.score === null ? 'Add a spend' : named.unnamed ? `${rs(named.unnamed)} untracked` : 'All tracked' },
    goal: goal ? { ...goal, note: `${rs(goal.goal.saved)} of ${rs(goal.goal.amount)}` } : { score: null, missing: 'goal', note: 'Set a goal' }
  };
}
function ringSvg(score, missing) {
  const svg = svgEl('svg', { viewBox: '0 0 100 100', 'aria-hidden': 'true' }), circle = { cx: 50, cy: 50, r: 42 };
  svg.append(svgEl('circle', { ...circle, class: 'ring-track' }));
  if (score) svg.append(svgEl('circle', { ...circle, class: 'ring-fill', pathLength: 100, transform: 'rotate(-90 50 50)', 'stroke-dasharray': `${score} 100`, ...(score === 100 ? { 'stroke-linecap': 'butt' } : {}) }));
  svg.append(svgEl('text', { x: 50, y: 61, 'text-anchor': 'middle' }, score ?? (missing === 'goal' ? '+' : '–')));
  return svg;
}
function renderScores() {
  const all = scores();
  $('score-title').textContent = now().toLocaleDateString('en-IN', { month: 'long' });
  $('rings').replaceChildren(...Object.entries(all).map(([key, x]) => h('button', {
    class: `ring ${toneOf(key, x)}`, 'data-key': key, 'aria-expanded': String(openRing === key), 'aria-controls': 'ring-panel',
    'aria-label': `${RING_NAMES[key]}: ${x.score === null ? 'no score yet' : `${x.score} out of 100, ${wordFor(key, x)}`}. ${x.note}.${x.missing === 'goal' ? '' : ' Show details.'}`,
    onclick: () => toggleRing(key)
  }, ringSvg(x.score, x.missing), h('b', {}, RING_NAMES[key]), x.score !== null && h('em', {}, wordFor(key, x)), x.score === null && h('small', {}, x.note))));   // a scored ring shows its note once opened
  renderPanel(all);
}
function toggleRing(key) {
  if (key === 'goal' && !state.goal) return openGoal();   // same form as the goal bar below
  openRing = openRing === key ? null : key; pickedDay = null;
  for (const b of $('rings').children) b.setAttribute('aria-expanded', String(b.dataset.key === openRing));
  renderPanel(scores());
  if (openRing) $('ring-panel').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}
function renderPanel(all) {
  const box = $('ring-panel');
  box.hidden = !openRing;
  if (!openRing) return box.replaceChildren();
  box.setAttribute('aria-label', `${RING_NAMES[openRing]} details`);
  const x = all[openRing], [head, ...rest] = { limit: limitPanel, named: namedPanel, goal: goalPanel }[openRing](x);
  // the untracked panel already shows its amounts
  const note = openRing === 'limit' && x.score !== null && h('p', { class: 'muted' }, `${x.note} under your limit`);
  box.replaceChildren(...[head, note, ...rest].filter(Boolean));
}
const panelHead = text => h('div', { class: 'row-head' }, h('h2', {}, text), h('button', { class: 'text', onclick: () => toggleRing(openRing) }, 'Close'));
const action = (label, onclick) => h('button', { class: 'btn solid', onclick }, label);

// A calendar: green days stayed under, red ones went over
function limitPanel(x) {
  if (!x.days.length) return [panelHead('No days to show yet'), action('Add a spend', () => openAdd())];
  const over = x.days.filter(d => !d.within);
  const day = x.days.find(d => d.day === pickedDay) || [...over].sort((a, b) => b.total - a.total)[0] || x.days.at(-1);
  const blanks = weekday(monthDay(1)), last = new Date(now().getFullYear(), now().getMonth() + 1, 0).getDate();
  const cells = Array.from({ length: last }, (_, i) => {
    const d = x.days.find(v => v.day === i + 1);
    if (!d) return h('span', { class: 'cell' }, String(i + 1));
    return h('button', { class: `cell ${d.within ? 'in' : 'out'}`, 'aria-pressed': String(d === day), 'aria-label': `${shortDate(monthDay(d.day), { weekday: 'long' })}, ${rs(d.total)}, ${d.within ? 'within limit' : 'over limit'}`,
      onclick: () => { pickedDay = d.day; renderPanel(scores()); $('ring-panel').querySelector('.cell[aria-pressed=true]')?.focus({ preventScroll: true }); } }, String(d.day));
  });
  return [panelHead(over.length ? `Over on ${plural(over.length, 'day')}` : 'Under your limit every day'),
    h('p', { class: 'legend-dots' }, h('span', { class: 'in' }, `Under ${rs(x.limit)}`), h('span', { class: 'out' }, 'Over')),
    h('div', { class: 'two' },
      h('div', { class: 'month' }, ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(d => h('span', { class: 'dow', 'aria-hidden': 'true' }, d)), Array.from({ length: blanks }, () => h('span')), cells),
      h('div', { class: 'day-card' },
        h('p', { class: 'muted' }, shortDate(monthDay(day.day), { weekday: 'long' })),
        h('p', { class: 'big' }, rs(day.total)),
        h('p', { class: day.within ? 'good' : 'low' }, day.within ? `${rs(x.limit - day.total)} under` : `${rs(day.total - x.limit)} over`),
        h('ul', { class: 'mini' }, [...day.items].sort((a, b) => b.amount - a.amount).map(r => h('li', {}, h('span', {}, r.status === 'open' || r.status === 'flagged' ? r.payee : cap(r.item)), h('b', {}, rs(r.amount)))))))];
}

function nameIt(id) { selected = id; renderGhosts(); go('missing'); setTimeout(focusAsk, 50); }
function namedPanel(x) {
  if (!x.total) return [panelHead('Nothing to track yet'), action('Add a spend', () => openAdd())];
  if (!x.open.length) return [panelHead('Every rupee is tracked')];
  return [panelHead(`${plural(x.open.length, 'payment')} untracked`),
    h('div', { class: 'split-bar', role: 'img', 'aria-label': `${rs(x.total - x.unnamed)} tracked, ${rs(x.unnamed)} untracked` }, h('i', { style: `flex:${x.total - x.unnamed}` }), h('i', { class: 'rest', style: `flex:${x.unnamed}` })),
    h('p', { class: 'ends' }, h('span', {}, `${rs(x.total - x.unnamed)} tracked`), h('span', {}, `${rs(x.unnamed)} untracked`)),
    h('p', { class: 'muted small' }, 'Biggest first. Tap one to say what it was.'),
    h('ul', { class: 'pick' }, x.open.slice(0, 3).map(r => h('li', {}, h('button', { onclick: () => nameIt(r.id) },
      h('span', {}, r.payee, h('small', {}, shortDate(r.ts, { weekday: 'short' }))), h('b', {}, rs(r.amount)), h('i', { 'aria-hidden': 'true' }, '›'))))),
    action(x.open.length > 3 ? `Name all ${x.open.length}` : 'Name them', () => go('missing'))];
}

// Two bars on one scale: what will be left, and what the goal needs
function goalPanel(x) {
  if (x.missing === 'goal') return [panelHead('Pick something to save for'), action('Set a goal', openGoal)];
  const { goal, plan, pace } = x, left = plan.left;
  const t = goal.by && left ? core.onTrack(goal, plan, pace, now(), state.monthly) : null;
  const next = !left ? 'Fully saved' : t?.state === 'short' ? `Save ${rs(t.extra)} more a day to make your date` : t?.state === 'past' ? 'Your date has passed' : t?.state === 'never' ? 'Pick a later date' : timeLeft(left);
  return [panelHead(goal.name), h('p', {}, next), action('Open goal', () => go('goal'))];
}

// --- Spends: three pictures of the same money ---------------------------------
const UNNAMED = 'Untracked';
const catOf = r => r.status === 'open' || r.status === 'flagged' ? UNNAMED : r.cat || guessCat(r.item || '').cat;
const appOf = r => r.app || ('payee' in r && findApp(r.payee).app) || null;
const catColour = c => c === UNNAMED ? '--c: var(--saffron)' : colour(c);
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
// filter narrows only the list below: { by: 'sub' | 'day' | 'app', key }
const matches = (r, f) => f.by === 'sub' ? (r.sub || '') === f.key : f.by === 'day' ? weekday(r.ts) === f.key : appOf(r) === f.key;
const filterName = f => f.by === 'day' ? `${DAYS[f.key]}s` : f.key || 'No detail';

// Everyday spending, or the one category picked above (bills only show when picked)
const viewRows = () => inPeriod(core.spendsOf(state), period, now()).filter(r => only ? catOf(r) === only : core.isEveryday(r));
function pickCat(c) { only = c; filter = null; showAll = false; renderSpends(); renderLog(); }
function pickFilter(by, key) { filter = filter?.by === by && filter.key === key ? null : { by, key }; showAll = false; renderSpends(); renderLog(); }
const pressed = (by, key) => String(filter?.by === by && filter.key === key);

function renderSpends() {
  const all = inPeriod(core.spendsOf(state), period, now());
  if (only && !all.some(r => catOf(r) === only)) only = null;
  const rows = viewRows(), total = sum(rows);
  if (filter && !rows.some(r => matches(r, filter))) filter = null;
  const span = period === '7d' ? 'in the last 7 days' : 'this month';

  $('gap-title').textContent = total ? `${rs(total)} ${span}` : `Nothing spent ${span}`;
  $('gap-sub').textContent = only ? `${only} only.` : 'Everyday spending. Rent, bills and transfers are left out.';
  $('period').replaceChildren(...[['7d', '7 days'], ['month', 'This month']].map(([key, label]) =>
    h('button', { 'aria-pressed': String(period === key), onclick: () => { period = key; filter = null; showAll = false; renderSpends(); renderLog(); } }, label)));
  const present = totals(all, catOf).map(([c]) => c);
  $('cat-chips').replaceChildren(...[null, ...present].map(c =>
    h('button', { class: 'chip', 'aria-pressed': String(only === c), style: c ? catColour(c) : '', onclick: () => pickCat(c) }, c && h('span', { class: 'swatch' }), c || 'All')));

  renderRing(rows, total);
  renderDays(rows);
  renderApps(rows, total);
}

function renderRing(rows, total) {
  const keyOf = only ? r => r.sub || '' : catOf;
  const slices = fold(totals(rows, keyOf)).map(([key, v], i) => ({
    key, v, label: key || (only && total === v ? only : 'No detail'), share: total ? v / total : 0,
    // The biggest is orange; the rest are fainter shades of one colour, and names say which is which
    style: !i ? '--c: var(--saffron)' : key === UNNAMED || key === 'Everything else' ? '--c: var(--field)' : `--c: var(--accent); --o:${[.75, .57, .43, .32, .24][i - 1]}`,
    pick: only ? () => pickFilter('sub', key) : key === 'Everything else' ? null : () => pickCat(key)
  }));
  $('ring-title').textContent = !slices.length ? 'No spends to show' : slices.length === 1 ? `It’s all ${slices[0].label}` : `${slices[0].label} takes the most`;
  if (!slices.length) return $('ring').replaceChildren(h('p', { class: 'muted' }, 'Add a spend and the ring fills up.'));
  const svg = svgEl('svg', { viewBox: '0 0 200 200', 'aria-hidden': 'true' });
  let from = 0;
  for (const x of slices) {
    const len = x.share * 100, gap = slices.length > 1 ? .6 : 0;
    const arc = svgEl('circle', { cx: 100, cy: 100, r: 80, pathLength: 100, style: x.style, transform: 'rotate(-90 100 100)', 'stroke-dasharray': `${Math.max(.3, len - gap)} 100`, 'stroke-dashoffset': -from });
    if (x.pick) arc.onclick = x.pick;
    svg.append(arc);
    from += len;
  }
  svg.append(svgEl('text', { x: 100, y: 108, class: 'ring-pct', 'text-anchor': 'middle' }, `${Math.round(slices[0].share * 100)}%`),
    svgEl('text', { x: 100, y: 132, class: 'ring-name', 'text-anchor': 'middle' }, slices[0].label.length > 18 ? 'biggest part' : slices[0].label));
  $('ring').replaceChildren(svg, h('ul', { class: 'key' }, slices.map(x => h('li', {},
    h(x.pick ? 'button' : 'div', { style: x.style, ...(x.pick ? { onclick: x.pick, ...(only ? { 'aria-pressed': pressed('sub', x.key) } : {}) } : {}) },
      h('span', { class: 'swatch' }), h('span', {}, x.label), h('b', {}, rs(x.v)), h('small', {}, `${Math.round(x.share * 100)}%`))))));
}

function renderDays(rows) {
  const days = byWeekday(rows, period, now()), max = Math.max(...days.map(d => d.average));
  const top = days.findIndex(d => d.average === max);
  $('days-title').textContent = !max ? 'No pattern yet' : period === '7d' ? `${DAYS[top]} was your biggest day` : `${DAYS[top]}s cost you the most`;
  $('days').replaceChildren(...days.map((d, i) => h('button', {
    class: max && i === top ? 'top' : '', disabled: !d.total, 'aria-pressed': pressed('day', i), style: `--h:${max ? d.average / max : 0}`,
    'aria-label': `${DAYS[i]}, ${rs(d.average)}${period === 'month' ? ' on average' : ''}`, onclick: () => pickFilter('day', i)
  }, h('b', {}, d.average >= 1000 ? `₹${(d.average / 1000).toFixed(1)}k` : rs(d.average)), h('i'), h('span', {}, DAYS[i].slice(0, 3)))));
  const each = list => list.reduce((t, d) => t + d.total, 0) / (list.reduce((t, d) => t + d.times, 0) || 1);
  $('days-sub').textContent = max ? `A weekend day: ${rs(each(days.slice(5)))}. A weekday: ${rs(each(days.slice(0, 5)))}.` : '';
}

function renderApps(rows, total) {
  const list = totals(rows.filter(appOf), appOf), max = list[0]?.[1] || 1;
  const viaApps = list.reduce((t, [, v]) => t + v, 0), quick = list.filter(([a]) => QUICK.includes(a)).reduce((t, [, v]) => t + v, 0);
  $('apps-title').textContent = list.length ? `${list[0][0]} gets the most` : 'No app spends yet';
  $('apps').replaceChildren(...list.map(([app, v], i) => h('li', {},
    h('button', { class: i ? '' : 'top', 'aria-pressed': pressed('app', app), style: `--w:${v / max}`, onclick: () => pickFilter('app', app) },
      h('em', { 'aria-hidden': 'true' }, app.replace('Swiggy Instamart', 'Instamart')[0]), h('span', {}, app, QUICK.includes(app) && h('small', {}, 'quick delivery')), h('b', {}, rs(v)), h('i')))),
    h('li', { class: 'muted small' }, list.length
      ? `${Math.round(viaApps / total * 100)}% of your spending goes through apps${quick ? `, ${rs(quick)} of it on quick delivery` : ''}.`
      : 'Say “milk from Blinkit” and the app shows up here.'));
}

function renderLog() {
  const narrowed = only || filter || period === '7d';
  let rows = core.spendsOf(state).filter(r => r.status !== 'open' || only === UNNAMED || filter).sort((a, b) => new Date(b.ts) - new Date(a.ts));
  if (narrowed) rows = inPeriod(rows, period, now()).filter(r => (!only || catOf(r) === only) && (!filter || (matches(r, filter) && (only || core.isEveryday(r)))));
  $('log-title').textContent = narrowed ? `${[only, filter && filterName(filter)].filter(Boolean).join(', ') || 'Last 7 days'}, ${rs(sum(rows))}` : 'Your spends';
  $('clear-filter').hidden = !(only || filter);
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
        : h('div', { class: 'cat-pick', style: colour(cat) }, h('span', { class: 'swatch' }),
          catSelect({ cat, sub: r.sub }, `Category for ${name}`, x => change(`${cap(name)} moved to ${x.sub || x.cat}`, () => { Object.assign(r, x); if (isGap) state.rules[r.payee] = { item: r.item, ...x }; })),
          h('span', { class: 'via' }, [appOf(r) && `on ${appOf(r)}`, isGap && 'found by Savey', EXEMPT.includes(cat) && 'not in limits'].filter(Boolean).join(', ')))),
    h('span', { class: 'amt' }, rs(r.amount)),
    isGap ? h('span') : h('button', { class: 'bin', 'aria-label': `Delete ${name}, ${rs(r.amount)}`, onclick: () => change(`${cap(name)} deleted`, () => { state.history = state.history.filter(x => x.id !== r.id); }) }, icon('M5 7h14M10 4h4M7 7l1 13h8l1-13M10 11v5M14 11v5')));
}

// --- Goal -------------------------------------------------------------------
let cut = 0;
// The goal's date beside the estimate, and what closes the gap when there is one
function datePlan(g, p, pace) {
  const full = d => shortDate(d, { year: 'numeric' }), days = core.daysToSave(p.left, pace);
  const likely = new Date(now()); likely.setDate(likely.getDate() + (days || 0));
  const t = core.onTrack(g, p, pace, now(), state.monthly);
  const side = (name, value, cls) => h('p', {}, h('span', {}, name), h('b', { class: cls }, value));
  const saving = `You save ${rs(pace * 7)} a week now`;
  const act = {
    short: ['To make your date', pace > 0 ? `${rs(t.extra)} less a day` : `Save ${rs(t.extra)} a day`],
    never: ['Even spending nothing won’t do it', 'Pick a later date'],
    past: ['Your date has passed', 'Pick a new date'],
    ok: ['To make your date', 'Nothing to change']
  }[t.state];
  return {
    dates: h('div', { class: `card dates${days ? '' : ' low'}` }, side('Goal date', full(g.by + 'T12:00'), ''),
      side('Likely (estimate)', days ? full(likely) : 'Not saving yet', t.state === 'ok' ? 'up' : 'down')),
    fix: h('div', { class: `card fix ${t.state}` }, h('span', {}, act[0]), h('b', {}, act[1]), h('small', { class: 'pace' }, saving),
      (t.state === 'never' || t.state === 'past') && h('button', { class: 'text', onclick: openGoal }, 'Change goal'))
  };
}
function renderGoal() {
  const g = state.goal, box = $('goal');
  if (!g) {
    return box.replaceChildren(h('h1', { id: 'goal-title', tabIndex: -1 }, 'What are you saving for?'), h('p', { class: 'muted' }, 'What you don’t spend under your limit goes into it.'), h('div', { class: 'acts' }, h('button', { class: 'btn solid', onclick: openGoal }, 'Set a goal')));
  }
  const filled = core.filledGoal(state, now()), p = core.goalPlan(filled, now(), state.monthly), missing = sum(smallGaps().filter(x => x.status === 'open'));
  const { pace, tone } = core.goalStatus(state, now());
  const dated = !!g.by && p.left > 0;
  if (dated) cut = 0;   // a dated goal states what to cut, so there is no slider
  // Same figures and colour as the goal ring on Today
  const share = Math.min(100, filled.saved / g.amount * 100), circle = { cx: 90, cy: 90, r: 74 };
  const next = h('b'), state_ = h('small'), togo = h('b'), ends = h('b'), weekB = h('b'), weekS = h('span'), amount = h('span');
  const plan = dated ? datePlan(g, p, pace) : null;
  const cell = (value, label) => h('p', {}, value, label);
  const card = h('div', { class: `card forecast ${tone}`, 'aria-live': 'polite' },
    svgEl('svg', { viewBox: '0 0 180 180', role: 'img', 'aria-label': `${rs(filled.saved)} saved of ${rs(g.amount)}` },
      svgEl('defs', {}, svgEl('linearGradient', { id: 'ring-grad', x1: 0, y1: 0, x2: 1, y2: 1 }, svgEl('stop', { offset: 0, class: 'from' }), svgEl('stop', { offset: 1, class: 'to' }))),
      svgEl('circle', { ...circle, class: 'ring-track' }),
      share > 0 ? svgEl('circle', { ...circle, class: 'ring-fill', pathLength: 100, transform: 'rotate(-90 90 90)', 'stroke-dasharray': `${Math.max(1, share)} 100` }) : '',
      svgEl('text', { x: 90, y: 92, class: 'count' }, rs(filled.saved)), svgEl('text', { x: 90, y: 114, class: 'unit' }, `of ${rs(g.amount)}`)),
    next, state_,
    ...(plan ? [] : [p.left > 0 ? h('div', { class: 'stats' }, cell(togo, 'to go'), cell(ends, 'finish'), cell(weekB, weekS)) : '',
    h('p', { class: 'goal-of' }, `Goal ${rs(g.amount)}`, h('button', { class: 'text', onclick: openGoal }, 'Edit'))]));
  // The ring shows today's pace; the slider shows what spending less would change
  const slide = h('input', { type: 'range', min: 0, max: 1000, step: 50, value: cut, id: 'cut', oninput: e => { cut = +e.target.value; tell(); } });
  const tell = () => {
    amount.textContent = cut ? `Spend ${rs(cut)} less a week` : 'Spend less a week';
    slide.setAttribute('aria-valuetext', `${rs(cut)} less a week`);
    const after = core.daysToSave(p.left, pace + cut / 7);
    const date = new Date(now()); date.setDate(date.getDate() + (after || 0));
    state_.textContent = { good: p.left ? 'On track' : '', watch: 'Behind your date', low: 'Not saving yet' }[tone];
    const soon = core.daysToSave(p.left, pace + cut / 7);
    next.textContent = !p.left ? 'You’ve got it' : soon ? `Yours in ${plural(soon, 'day')}` : '';
    if (plan) next.append(next.textContent ? ' · ' : '', state_);
    togo.textContent = !after ? '–' : after < 60 ? `${after} days` : after < 730 ? `${Math.round(after / 30.44)} mo` : `${Math.round(after / 365)} yr`;
    ends.textContent = after ? date.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' }) : '–';
    weekB.textContent = rs(pace * 7 + cut);   // the rate every figure here is worked out from
    weekS.textContent = cut ? `a week, +${rs(cut)}` : 'a week';
  };
  tell();
  box.replaceChildren(...[
    h('div', { class: 'goal-head' }, h('h1', { id: 'goal-title', tabIndex: -1 }, p.left ? g.name : `${g.name} is fully saved`),
      plan && h('button', { class: 'text', onclick: openGoal }, 'Edit')),
    card,
    plan?.dates,
    plan?.fix,
    p.left > 0 && !dated && h('div', { class: 'card' }, h('label', { htmlFor: 'cut', style: 'font-weight:600' }, amount), slide),
    p.left > 0 && missing > 0 && h('div', { class: 'card' }, h('p', {}, `${rs(missing)} not logged`), h('a', { class: 'text', href: '#missing' }, 'See payments'))
  ].filter(Boolean));
}

// --- A payment the Shortcut just reported -----------------------------------
function newMoment(m) {
  const g = guess(isSample ? sample.samplePlaces() : state.history, m);
  if (g.level === 'auto') change(`Logged ${g.item}, ${rs(g.amount)}`, () => addEntry(g.item, g.amount, guessCat(g.item), 'auto', m));
  else { state.pending.push({ ...m, guess: g }); save(); render(); }
  go('today'); $('screen-today').scrollTop = 0;
  setTimeout(() => $('moment-title')?.focus({ preventScroll: true }), 50);
}
function addEntry(item, amount, place, source, m = {}) {
  state.history.push({ id: newId(), loggedAt: Date.now(), ts: m.ts || now().toISOString(), lat: m.lat ?? null, lng: m.lng ?? null, item: item.trim().toLowerCase(), amount, ...filed(place), ...(place.app ? { app: place.app } : {}), source });
}
function renderMoment() {
  const m = state.pending[0], box = $('moment');
  box.hidden = !m; if (!m) return;
  const g = m.guess, time = new Date(m.ts).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
  const known = g.level === 'confirm';
  box.replaceChildren(h('p', { class: 'muted' }, `Payment at ${time}`), h('h2', { id: 'moment-title', tabIndex: -1, style: 'outline:none' }, known ? `${cap(g.item)}, ${rs(g.amount)}?` : 'What did you pay for?'),
    h('div', { class: 'acts' },
      known && h('button', { class: 'btn solid', onclick: () => change(`${cap(g.item)}, ${rs(g.amount)} saved`, () => { state.pending.shift(); addEntry(g.item, g.amount, guessCat(g.item), 'yes', m); }) }, 'Yes, save it'),
      h('button', { class: `btn ${known ? 'line' : 'solid'}`, onclick: () => openAdd(m) }, known ? 'Something else' : 'Say what it was'),
      h('button', { class: 'text', onclick: () => change('Payment removed', () => state.pending.shift()) }, 'Didn’t pay')),
    state.pending.length > 1 ? h('p', { class: 'muted' }, `${state.pending.length - 1} more waiting`) : '');
}

// --- Voice: /api/log returns { heard, items, changes, undo, parsed } ---
let rec = null, recTimer = 0;
// The key is kept apart from the spending data, so "Download my data" never includes it
const KEY = 'savey.key';
const savedKey = () => { try { return localStorage.getItem(KEY) || ''; } catch { return ''; } };
// '' means work it out from what is said or typed
const savedLang = () => { try { const l = localStorage.getItem('savey.lang'); return isLang(l) ? l : ''; } catch { return ''; } };
const langSelect = () => {
  const s = h('select', { class: 'lang', 'aria-label': 'Language' }, h('option', { value: '' }, 'Auto language'), ...Object.entries(LANGS).map(([code, name]) => h('option', { value: code, lang: code }, name)));
  s.value = savedLang();
  s.onchange = () => { try { localStorage.setItem('savey.lang', s.value); } catch {} for (const other of document.querySelectorAll('select.lang')) other.value = s.value; };
  return s;
};
const voiceHeaders = (type, key = savedKey()) => ({ 'content-type': type, 'x-savey-today': isoDay(now()), 'x-savey-lang': savedLang(), ...(key ? { 'x-savey-key': key } : {}) });
// Recording ends by itself: a pause after speech, nothing said at all, or the length limit
const PAUSE_SECONDS = 2.5, NOTHING_SECONDS = 8, MAX_SECONDS = 25;
function stopVoice(cancel) { if (rec && rec.state !== 'inactive') { rec.cancelled = !!cancel; rec.stop(); } }
// Voice needs a key. Without one, the key in the header shakes to point at what is missing.
function needKey() {
  if (savedKey()) return false;
  if (sheet.open) sheet.close();
  const b = $('key-btn');
  b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake', 'alert');   // restart the shake; stays red until tapped
  b.focus({ preventScroll: true });
  return true;
}
async function voice(btn, status, done, label) {
  if (rec) return stopVoice();
  if (needKey()) return;
  const set = on => { btn.classList.toggle('live', on); btn.setAttribute('aria-label', on ? 'Stop recording' : 'Record your voice'); if (label) label.textContent = on ? 'Stop' : 'Speak'; };
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
  catch { status.textContent = 'The microphone is blocked. Allow it in your browser settings, or type instead.'; return; }
  if (!btn.isConnected || rec) return stream.getTracks().forEach(t => t.stop());
  const chunks = [], r = rec = new MediaRecorder(stream);
  r.ondataavailable = e => chunks.push(e.data);
  // Listens to the level of the mic, so a pause can end the recording
  const audio = new AudioContext(), analyser = audio.createAnalyser(), samples = new Float32Array(analyser.fftSize);
  audio.createMediaStreamSource(stream).connect(analyser);
  audio.resume();
  const started = Date.now();
  let lastSpeech = null;
  const isSpeech = core.speechDetector();
  r.onstop = async () => {
    clearInterval(recTimer); audio.close(); stream.getTracks().forEach(t => t.stop()); rec = null; set(false);
    if (r.cancelled) return;
    if (r.silent) { status.textContent = 'I didn’t hear anything. Tap Speak to try again.'; return; }
    status.textContent = 'Working out what you said…'; btn.disabled = true;
    try {
      const res = await fetch('/api/log', { method: 'POST', headers: voiceHeaders(r.mimeType || 'audio/mp4'), body: new Blob(chunks, { type: r.mimeType }) });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401 && btn.isConnected) { status.replaceChildren(`${data.error} `, h('button', { type: 'button', class: 'text', onclick: openKey }, 'Add my key')); return; }
      if (!res.ok) throw new Error(data.error || 'Voice isn’t available right now. Type it instead.');
      if (btn.isConnected) done(data);
    } catch (e) { status.textContent = e instanceof TypeError ? 'No connection. Type it instead.' : e.message; }
    finally { btn.disabled = false; }
  };
  r.start(); set(true); status.textContent = 'Listening… pause when you’re done, or tap Stop.';
  recTimer = setInterval(() => {
    analyser.getFloatTimeDomainData(samples);
    const level = 10 * Math.log10(samples.reduce((t, x) => t + x * x, 0) / samples.length);
    const seconds = (Date.now() - started) / 1000;
    if (isSpeech(level)) lastSpeech = seconds;
    const silent = lastSpeech === null && seconds >= NOTHING_SECONDS;
    if (silent || seconds >= MAX_SECONDS || (lastSpeech !== null && seconds - lastSpeech >= PAUSE_SECONDS)) { r.silent = silent; stopVoice(); }
  }, 100);
}

// --- Sheets -----------------------------------------------------------------
const sheet = $('sheet');
function openSheet(title, ...body) {
  sheet.className = '';
  sheet.replaceChildren(h('div', { class: 'sheet-head' }, h('h2', { id: 'sheet-title', tabIndex: -1 }, title), h('button', { class: 'text', onclick: () => sheet.close() }, 'Close')), ...body);
  if (!sheet.open) sheet.showModal();
  $('sheet-title').focus();
}
sheet.onclose = () => stopVoice(true);
sheet.onclick = e => { if (e.target === sheet) sheet.close(); };

function openAdd(moment, listen) {
  const label = h('span', {}, 'Speak'), mic = h('button', { type: 'button', class: 'btn big-mic' }, icon(MIC), label);
  const input = h('input', { type: 'text', autocomplete: 'off', placeholder: 'chai 20, auto 60', maxLength: 200, dir: 'auto' });
  const status = h('p', { class: 'muted', role: 'status' }, 'Try “chai bees, auto saath”. That makes two entries.');
  const check = h('div', { class: 'check' }), cards = h('div', { class: 'cards' }), go = h('button', { class: 'btn solid', disabled: true }, 'Save');
  let items = [];
  const show = () => {
    check.replaceChildren(...items.map(it => h('div', {},
      h('input', { type: 'text', value: it.item, maxLength: 40, 'aria-label': 'What it was', oninput: e => { it.item = e.target.value; ready(); } }),
      h('input', { type: 'number', value: it.amount, min: 1, step: 'any', inputMode: 'decimal', 'aria-label': `Amount for ${it.item} in rupees`, oninput: e => { it.amount = +e.target.value; ready(); } }),
      h('div', { class: 'cat-pick' }, catSelect(it, `Category for ${it.item}`, x => Object.assign(it, x)), it.app && h('span', { class: 'via' }, `on ${it.app}`)),
      h('input', { type: 'date', value: it.date || (moment ? isoDay(moment.ts) : isoDay(now())), max: isoDay(now()), 'aria-label': `Date for ${it.item}`, onchange: e => { it.date = e.target.value; } }))));
    ready();
  };
  const ready = () => {
    const ok = items.length && items.every(i => i.item.trim() && i.amount > 0);
    go.disabled = !ok; go.textContent = ok ? `Save ${items.length > 1 ? `${items.length} spends, ` : ''}${rs(sum(items))}` : 'Save';
  };
  let reading = 0;
  input.oninput = () => {
    clearTimeout(reading);
    items = core.parseSpend(input.value); status.textContent = items.length || !input.value.trim() ? 'Check the amounts before you save.' : 'Add an amount, like “chai 20”.'; show();
    // The rules above read English. Other scripts go to the model, and the rules' guess stays if that fails.
    const typed = input.value.trim();
    if (!savedKey() || !otherScript(typed)) return;
    status.textContent = 'Reading…'; go.disabled = true;
    reading = setTimeout(async () => {
      const d = await fetch('/api/log', { method: 'POST', headers: voiceHeaders('application/json'), body: JSON.stringify({ text: typed }) })
        .then(r => (r.ok ? r.json() : null)).catch(() => null);
      if (input.value.trim() !== typed) return;
      if (d?.items?.length) items = d.items.map(i => ({ ...i, amount: i.amount ?? '' }));
      status.textContent = 'Check the amounts before you save.'; show();
    }, 900);
  };
  const describe = e => `${cap(e.item)} · ${rs(e.amount)} · ${shortDate(e.ts)} · ${e.sub || e.cat}${e.app ? ` · ${e.app}` : ''}`;
  // Nothing already logged is touched until a button here is pressed
  const card = c => {
    const found = findMatches(loggedEntries(state), c.target).slice(0, c.target.all ? 50 : 5);
    if (!found.length) return null;
    const box = h('div', { class: 'card confirm' });
    const done = () => { box.remove(); if (!cards.children.length && !items.length) sheet.close(); };
    const apply = list => {
      const verb = c.do === 'delete' ? 'deleted' : 'changed';
      change(list.length > 1 ? `${list.length} spends ${verb}` : `${cap(list[0].item)} ${verb}`, () => {
        for (const e of list) {
          if (c.do === 'delete') { removeEntry(state, e); continue; }
          const rows = 'payee' in e ? state.gaps : state.history;
          rows[rows.findIndex(x => x.id === e.id)] = edited(e, c.set);
        }
      });
      done();
    };
    const many = c.target.all && found.length > 1;
    const title = many ? `Delete these ${found.length} spends?` : found.length > 1 ? `Which one should I ${c.do === 'edit' ? 'change' : 'delete'}?` : `${c.do === 'edit' ? 'Change' : 'Delete'} this spend?`;
    box.append(h('h3', {}, title), ...found.map(e => h('div', { class: 'choice' },
      h('div', {}, h('p', {}, describe(e)), c.do === 'edit' && h('p', { class: 'after' }, `becomes ${describe(edited(e, c.set))}`)),
      !many && h('button', { type: 'button', class: 'btn line', onclick: () => apply([e]) }, c.do === 'edit' ? 'Change' : 'Delete'))),
      h('div', { class: 'acts' }, many && h('button', { type: 'button', class: 'btn solid', onclick: () => apply(found) }, 'Delete all'),
        h('button', { type: 'button', class: 'text', onclick: done }, 'Cancel')));
    return box;
  };
  mic.onclick = () => voice(mic, status, d => {
    const said = `Heard “${d.heard}”.`;
    const hadCards = cards.children.length;
    cards.replaceChildren();
    // Words heard but not understood: leave them in the box to fix by hand
    if (!d.parsed) { input.value = d.heard; input.oninput(); status.textContent = `${said} I couldn’t work that out, so fix it below.`; return; }
    items = d.items.map(i => ({ ...i, amount: i.amount ?? '' }));
    show();
    const notes = [];
    if (d.undo) {
      if (hadCards) notes.push('Cancelled.');
      else { const undone = undoLast(); notes.push(undone ? `Undone: ${undone}.` : 'Nothing to undo.'); }
    }
    const built = d.changes.map(card);
    cards.append(...built.filter(Boolean));
    if (built.includes(null)) notes.push('I couldn’t find that spend in your log.');
    if (cards.children.length) notes.push('Confirm below.');
    if (items.length) notes.push(items.some(i => !i.amount) ? 'Add the missing amount, then save.' : 'Check, then save.');
    status.textContent = !d.heard ? 'I didn’t catch any words. Try again.' : `${said} ${notes.join(' ') || 'Nothing to add, change or delete.'}`;
  }, label);
  openSheet(moment ? 'What did you pay for?' : 'Add a spend', h('form', {
    onsubmit: e => {
      e.preventDefault(); if (go.disabled) return;
      const done = items.map(i => ({ ...i }));
      sheet.close();
      change(done.length > 1 ? `${done.length} spends saved` : `${cap(done[0].item)}, ${rs(done[0].amount)} saved`, () => {
        if (moment) state.pending = state.pending.filter(p => p !== moment);
        done.forEach(i => addEntry(i.item, i.amount, i, 'typed', i.date ? { ...moment, ts: noon(i.date).toISOString() } : moment));
      });
    }
  }, mic, h('label', {}, 'Or type it', input), langSelect(), status, cards, check, go));
  if (listen) mic.click();   // one tap on the centre button is enough
}

function openKey() {
  const have = savedKey(), status = h('p', { role: 'status' });
  const input = h('input', { type: 'password', autocomplete: 'off', spellcheck: false, maxLength: 200, required: true, placeholder: have ? `Current key ends in ${have.slice(-4)}` : 'Paste your key' });
  const go = h('button', { class: 'btn solid' }, 'OK');
  openSheet('Add your API key', h('form', { onsubmit: async e => {
    e.preventDefault();
    const key = input.value.trim().replace(/^["']|["']$/g, '');
    if (!/^[\w-]{8,200}$/.test(key)) { status.className = 'err'; status.textContent = 'That doesn’t look like an API key. Copy it again from Sarvam.'; return; }
    go.disabled = true; status.className = ''; status.textContent = 'Checking the key…';
    try {
      const res = await fetch('/api/log', { method: 'POST', headers: voiceHeaders('application/json', key), body: JSON.stringify({ text: 'chai 20' }) });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'The key could not be checked. Try again.');
      localStorage.setItem(KEY, key);
      if (sheet.contains(go)) sheet.close();
      render(); toast('API key saved. Voice is ready.');
    } catch (err) { status.className = 'err'; status.textContent = err instanceof TypeError ? 'No connection. Try again.' : err.message; }
    finally { go.disabled = false; }
  } },
    h('p', { class: 'muted' }, 'For voice. Get one at ', h('a', { href: 'https://dashboard.sarvam.ai', target: '_blank', rel: 'noopener' }, 'dashboard.sarvam.ai'), '. It stays in this browser, and use is charged to your account.'),
    h('label', {}, 'API key', input), status, go,
    have && h('button', { type: 'button', class: 'text', onclick: () => { localStorage.removeItem(KEY); sheet.close(); render(); toast('API key removed'); } }, 'Remove my key')));
  sheet.className = 'mini';   // a small box in the middle, closed with a cross
  const cross = sheet.querySelector('.sheet-head button');
  cross.textContent = '×'; cross.setAttribute('aria-label', 'Close');
  input.focus();
}
// Sends a PDF or photo to be read, then waits for the rows. Returns null if the sheet is closed meanwhile.
async function readStatement(file, status) {
  const key = savedKey(), auth = key ? { 'x-savey-key': key } : {};
  const ask = async (url, init) => {
    const res = await fetch(url, init);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'PDF reading isn’t available right now. Use the CSV version of your statement.');
    return data;
  };
  const gone = () => !status.isConnected || !sheet.open;
  const { job } = await ask('/api/extract', { method: 'POST', headers: { 'content-type': file.type || 'application/octet-stream', ...auth }, body: file });
  for (let tries = 0; tries < 80; tries++) {
    status.textContent = `Reading ${file.name}… this can take a minute. Keep this open.`;
    await new Promise(r => setTimeout(r, 3000));
    if (gone()) return null;
    const data = await ask(`/api/extract?job=${encodeURIComponent(job)}`, { headers: auth });
    if (data.done) return gone() ? null : { ...statement.fromTransactions(data.transactions), partial: data.partial };
  }
  throw new Error('That took too long. Try again, or use the CSV from your bank.');
}
function openUpload() {
  const status = h('p', { role: 'status' });
  openSheet('Add a bank statement',
    h('p', {}, 'Download this month’s statement from your bank’s app or website, then pick the file here.'),
    h('p', { style: 'margin-top:10px' }, 'A CSV is matched inside this browser and never uploaded. A PDF or photo is sent to Sarvam to be read, and Sarvam keeps files for about 8 days.'),
    h('div', { class: 'acts' }, h('button', { class: 'btn solid', onclick: () => $('file').click() }, 'Choose a file'), h('a', { class: 'text', href: '/sample-statement.csv', download: 'savey-sample-statement.csv', style: 'display:inline-flex;align-items:center' }, 'Get a sample CSV')), status);
  $('file').onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    status.className = ''; status.textContent = `Reading ${f.name}…`;
    try {
      let rows, note = '';
      if (/\.(pdf|png|jpe?g)$/i.test(f.name)) {
        const found = await readStatement(f, status);
        if (!found) return; // the sheet was closed
        rows = found.rows;
        if (found.unsure) note = `. Check ${plural(found.unsure, 'row')} against your statement: the balance doesn’t add up there`;
        else if (found.partial || found.skipped) note = '. Some lines couldn’t be read, so check your statement';
        if (!rows.length) throw new Error('No payments could be read from that file. Use the CSV from your bank.');
      } else if (/\.xlsx?$/i.test(f.name)) throw new Error('Excel files aren’t read yet. Save it as CSV and add that.');
      else rows = core.parseStatement(await f.text());
      if (isSample) openReal();
      const added = absorb(state, rows);
      selected = null; save(); render(); sheet.close();
      toast((added.length ? `${plural(added.length, 'missing payment')} found` : 'Nothing new is missing') + note);
      go('missing');
    } catch (err) { status.className = 'err'; status.textContent = err.message; }
  };
}

const num = (label, value, props = {}) => { const input = h('input', { type: 'number', inputMode: 'numeric', min: 0, value: value ?? '', ...props }); return { input, el: h('label', {}, label, input) }; };
function openPlan() {
  const days = core.monthDays(now());
  const day = num('Each day (₹)', Math.round(state.monthly / days), { min: 1, required: true });
  const month = num('Each month (₹)', state.monthly, { min: 1, required: true });
  day.input.oninput = () => { month.input.value = day.input.value ? Math.round(day.input.value * days) : ''; };
  month.input.oninput = () => { day.input.value = month.input.value ? Math.round(month.input.value / days) : ''; };
  const err = h('p', { class: 'err', role: 'alert' });
  openSheet('Spending limit', h('form', { onsubmit: e => {
    e.preventDefault(); const v = Math.round(+month.input.value);
    sheet.close(); change('Limit saved', () => { state.monthly = v; });
  } }, h('p', { class: 'muted' }, 'Fill either one. Leave out rent and bills.'), month.el, day.el, err, h('button', { class: 'btn solid' }, 'Save')));
}
// Made-up spends for this month, so the limit and savings can be tried. Removing them puts the old limit back.
const hasDemo = () => state.history.some(r => r.source === 'demo');
function toggleDemo() {
  if (hasDemo()) change('Sample spends removed', () => { state.history = state.history.filter(r => r.source !== 'demo'); state.monthly = state.before || state.monthly; delete state.before; });
  else change('Sample spends added', () => { state.before = state.monthly; state.monthly = 1000 * core.monthDays(now()); state.history.push(...sample.monthSpends(now())); });
  go('today');
}
function openGoal() {
  const g = state.goal, tomorrow = new Date(+now() + 86400000), iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const amt = num('How much to save (₹)', g?.amount, { min: 1, required: true }), err = h('p', { class: 'err', role: 'alert' });
  const name = h('input', { type: 'text', maxLength: 30, value: g?.name || '', placeholder: 'Goa trip, new iPhone' }), saved = num('Saved before this (₹)', g?.saved || 0), by = h('input', { type: 'date', min: iso(tomorrow), value: g?.by || '' });
  openSheet(g ? 'Edit goal' : 'Set a goal', h('form', { onsubmit: e => {
    e.preventDefault(); const amount = +amt.input.value;
    sheet.close();
    const what = name.value.trim() || 'My goal';
    change('Goal saved', () => { state.goal = { name: what, amount, saved: g ? +saved.input.value : 0, by: by.value }; });
  } }, amt.el, h('label', {}, 'What is it for? (optional)', name), g && saved.el, h('label', {}, 'By when (optional)', by), err, h('button', { class: 'btn solid' }, 'Save goal'),
    g && h('button', { type: 'button', class: 'text', onclick: () => { sheet.close(); change('Goal removed', () => { state.goal = null; }); } }, 'Remove goal')));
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

// --- Ask Savey: Prism decides, 105B explains --------------------------------
let talk = [];   // this visit's chat; never saved
// Kept outside the pop-up: a request outlives it, and whichever pop-up is open shows the result
let asking = null, askFailed = null, redrawTalk = () => {};
const ASKS = { 'Cut spends': 'What should I cut?', 'My goal': 'How do I reach my goal faster?' };
const VERDICT = { buy: 'Buy it', wait: 'Wait', skip: 'Skip it' };
const TONE = { buy: 'good', wait: 'watch', skip: 'low', Comfortable: 'good', Steady: 'good', Tight: 'watch', Overspending: 'low' };
const STEPS = { missing: ['Name missing payments', () => go('missing')], goal: ['Set my goal', () => openGoal()], limit: ['Change my limit', () => openPlan()], spends: ['See my spends', () => go('spends')], log: ['Log a spend', () => openAdd()] };
const stepButton = key => h('button', { type: 'button', class: 'btn solid', onclick: () => { sheet.close(); STEPS[key][1](); } }, STEPS[key][0]);

async function insight(body) {
  const key = savedKey();
  const res = await fetch('/api/insight', { method: 'POST', headers: { 'content-type': 'application/json', ...(key ? { 'x-savey-key': key } : {}) }, body: JSON.stringify(body) })
    .catch(() => { throw new Error('No connection. Try again.'); });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || 'Insights aren’t available right now.'), { status: res.status });
  return data;
}

function openInsight() {
  const log = h('div', { class: 'talk', role: 'log', 'aria-label': 'Chat with Savey' }), status = h('p', { class: 'small err', role: 'status' });
  const next = h('div', { class: 'chips' });
  const input = h('input', { type: 'text', autocomplete: 'off', maxLength: 300, dir: 'auto', placeholder: 'Ask anything', 'aria-label': 'Your question' });
  const thing = h('input', { type: 'text', maxLength: 40, placeholder: 'Item', 'aria-label': 'What you want to buy' });
  const price = h('input', { type: 'number', min: 1, step: 'any', inputMode: 'decimal', placeholder: '₹', 'aria-label': 'Price in rupees', required: true });
  const buy = h('form', { class: 'buy-form', hidden: true, onsubmit: e => { e.preventDefault(); decide(); } }, thing, price, h('button', { class: 'btn solid' }, 'Check'));
  let player = null;

  const speaker = (text, lang = savedLang()) => {
    if (lang && !SPOKEN.includes(lang)) return null;
    const b = h('button', { type: 'button', class: 'listen', 'aria-label': 'Listen' }, icon('M4 9v6h4l5 4V5L8 9zM17 9a5 5 0 0 1 0 6'));
    b.onclick = async () => {
      player?.pause(); b.disabled = true;
      try { player = new Audio(`data:audio/wav;base64,${(await insight({ mode: 'speak', text, lang })).audio}`); await player.play(); }
      catch (e) { status.textContent = e.message; }
      b.disabled = false;
    };
    return b;
  };
  const bar = (name, v) => h('li', {}, h('span', {}, name), h('span', { class: 'track' }, h('i', { style: `width:${v}%` })), h('b', {}, `${v}%`));
  const verdictCard = ({ pick, odds }) => [h('b', { class: `big ${TONE[pick]}` }, VERDICT[pick]), h('ul', { class: 'odds' }, Object.entries(odds).map(([k, v]) => bar(VERDICT[k], v)))];
  const monthCard = r => (r.empty ? [h('b', { class: 'big' }, 'Nothing logged yet'), stepButton('log')] : [
    ...(r.over ? [h('b', { class: 'big low' }, `Over by ${rs(r.over)}`)] : [h('b', { class: `big ${TONE[r.health] || ''}` }, r.health), h('ul', { class: 'odds' }, bar('On track', r.onTrack))]),
    r.cut && h('p', { class: 'cut' }, 'Cut ', h('b', {}, r.cut.pick)), stepButton(r.next.pick)]).filter(Boolean);
  // Before and after, so the effect is seen rather than read
  const effectCard = p => h('ul', { class: 'effect' }, [['Today', p.left_today_before, p.left_today_after], ['Month', p.left_this_month_before, p.left_this_month_after],
    p.goal && [p.goal.name, p.goal.saved_before, p.goal.saved_after]].filter(Boolean).map(([name, was, will]) =>
    h('li', {}, h('span', {}, name), h('span', {}, rs(was), ' → ', h('b', { class: will < was ? 'down' : '' }, rs(will))))),
    p.goal?.delay_days > 0 && h('li', {}, h('span', {}, 'Goal later by'), h('b', { class: 'down' }, plural(p.goal.delay_days, 'day'))));
  const bubble = m => h('div', { class: `bubble ${m.role}` },
    ...[m.verdict ? verdictCard(m.verdict) : m.month ? monthCard(m.month) : [m.effect && effectCard(m.purchase), h('p', { dir: 'auto' }, m.content)].filter(Boolean)].flat(),
    m.role === 'assistant' && speaker(m.content, m.verdict || m.month ? 'en' : m.lang));

  const tile = (name, path, onclick) => h('button', { type: 'button', class: 'tile', onclick }, icon(path), name);
  const chip = (name, onclick, tone = '') => h('button', { type: 'button', class: `chip ${tone}`, onclick }, name);
  const askBuy = () => { buy.hidden = false; thing.focus(); };
  const draw = () => {
    const busy = asking === talk;
    status.replaceChildren(...(askFailed ? [`${askFailed.message} `, askFailed.status === 401 && h('button', { type: 'button', class: 'text', onclick: openKey }, 'Add my key')].filter(Boolean) : []));
    const starters = !talk.length && !busy;
    log.replaceChildren(...(starters ? [h('div', { class: 'tiles' },
      tile('My month', 'M4 19V5M4 19h16M8 15l4-5 3 3 4-6', () => checkup()),
      tile('Can I buy?', 'M5 8h14l-1 12H6zM9 8a3 3 0 0 1 6 0', askBuy),
      tile('Cut spends', 'M6 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM6 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM8 8l12 9M8 16L20 7', () => ask(ASKS['Cut spends'])),
      tile('My goal', 'M6 21V4M6 5h11l-2.5 4L17 13H6', () => ask(ASKS['My goal'])))] : talk.map(bubble)),
      ...(busy ? [h('div', { class: 'bubble dots', 'aria-label': 'Thinking' }, h('i'), h('i'), h('i'))] : []));
    // Quick follow-ups once there is something to follow up on
    next.replaceChildren(...(starters || busy ? [] : [talk.at(-1)?.role === 'assistant' && chip('Why?', () => ask('Why?'), 'why'),
      chip('Can I buy?', askBuy), chip('My goal', () => ask(ASKS['My goal']))].filter(Boolean)));
    // Show the start of the newest answer, not its end
    const last = log.lastElementChild;
    log.scrollTop = last ? last.offsetTop - log.offsetTop : 0;
  };

  // One request at a time. An answer that arrives after the data changed goes to the old chat and is never shown.
  async function run(said, work) {
    if (asking === talk) return false;
    const chat = talk, mine = { role: 'user', content: said };
    asking = chat; askFailed = null; buy.hidden = true;
    chat.push(mine); draw();
    try { await work(chat); return true; }
    catch (e) {
      if (chat.at(-1) === mine) chat.pop();
      if (chat === talk) askFailed = e;
      return false;
    } finally { if (asking === chat) asking = null; redrawTalk(); }
  }
  const ask = async text => {
    if (!text.trim()) return;
    if (await run(text.trim(), async chat => {
      // Other languages are turned into English first, so the sums below can be read from them
      const mine = chat.at(-1);
      let asked = text, lang = savedLang();
      if (otherScript(text) && !(lang === 'hi')) {
        const r = await insight({ mode: 'english', text, lang });
        lang = r.lang;
        if (lang !== 'hi') asked = mine.english = r.english;
      }
      const messages = chat.map(({ role, content, english }) => ({ role, content: english || content }));
      // A sum in the question is worked out here; a follow-up keeps the one just discussed
      const amount = askedAmount(asked), purchase = amount ? purchaseOf(state, now(), amount)
        : isFollowUp(asked) && !Object.values(ASKS).includes(asked) ? chat.findLast(m => m.purchase)?.purchase : null;
      // Hindi asked in Hindi needs no translating
      const target = lang === 'hi' && otherScript(text) ? '' : lang;
      const { answer, english } = await insight({ mode: 'chat', lang: target, facts: { ...factsOf(state, now()), ...(purchase && { purchase }) }, messages });
      chat.push({ role: 'assistant', content: answer, english, lang, purchase, effect: !!purchase });
    })) input.value = '';
  };
  const checkup = () => run('My month', async chat => {
    const facts = factsOf(state, now());
    if (!facts.spent_this_month) return chat.push({ role: 'assistant', month: { empty: true }, content: 'Nothing is logged this month yet.' });
    const month = { ...await insight({ mode: 'checkup', facts }), over: facts.over_month_limit_by };
    const verdict = month.over ? `Over the monthly limit by ${rs(month.over)}.` : `This month looks ${month.health}. ${month.onTrack}% chance of staying within the limit.`;
    chat.push({ role: 'assistant', month, content: `${verdict}${month.cut ? ` Cut ${month.cut.pick}.` : ''}` });
  });
  const decide = () => {
    const amount = +price.value, what = thing.value.trim() || 'this';
    run(`${thing.value.trim() || 'Buy'} ${rs(amount)}?`, async chat => {
      const purchase = { what, ...purchaseOf(state, now(), amount) };
      const { verdict } = await insight({ mode: 'afford', facts: { ...factsOf(state, now()), purchase } });
      chat.push({ role: 'assistant', verdict, purchase, content: `${VERDICT[verdict.pick]}: ${what} for ${rs(amount)}.` });
      thing.value = price.value = '';
    });
  };

  const mic = h('button', { type: 'button', class: 'mic', 'aria-label': 'Ask by voice' }, icon(MIC));
  mic.onclick = () => voice(mic, status, d => { status.textContent = ''; input.value = d.heard || ''; ask(input.value); });
  openSheet('Ask Savey', langSelect(), log, next, buy, status,
    h('form', { class: 'say-form', onsubmit: e => { e.preventDefault(); ask(input.value); } }, input,
      h('button', { class: 'send', 'aria-label': 'Send' }, icon('M12 19V5M6 11l6-6 6 6')), mic),
    h('p', { class: 'fine' }, 'Shares spends with Sarvam · AI can be wrong'));
  sheet.className = 'ask-sheet';
  const cross = sheet.querySelector('.sheet-head button');
  cross.textContent = '×'; cross.setAttribute('aria-label', 'Close');
  sheet.addEventListener('close', () => { player?.pause(); askFailed = null; }, { once: true });
  redrawTalk = draw;
  draw();
}

// --- Page -------------------------------------------------------------------
function render() {
  $('mode-btn').hidden = !isSample; $('mode-btn').textContent = 'Exit sample';
  $('set-mode-title').textContent = isSample ? 'Use my own data' : 'See the sample';
  $('set-mode-sub').textContent = isSample ? 'You’re looking at a made-up January 2027' : 'Your own data stays as it is';
  $('set-plan-now').textContent = `${rs(state.monthly)} a month, ${rs(core.dailyLimit(state, now()))} a day`;
  $('demo-row').hidden = isSample;
  $('set-demo-title').textContent = hasDemo() ? 'Remove sample spends' : `Fill ${now().toLocaleDateString('en-IN', { month: 'long' })} with sample spends`;
  $('set-demo-sub').textContent = hasDemo() ? 'Your own entries stay' : 'Sets the limit to ₹1,000 a day';
  $('wipe-title').textContent = isSample ? 'Reset the sample' : 'Delete my data'; $('wipe-sub').textContent = isSample ? 'Puts every payment back' : 'Removes everything from this browser';
  $('set-key-now').textContent = savedKey() ? `Yours is added, ending in ${savedKey().slice(-4)}` : 'Add your own to use voice';
  $('scenes').hidden = !isSample;
  $('key-btn').hidden = !!savedKey();
  renderMoment(); renderGhosts(); renderSafe(); renderScores(); renderSpends(); renderLog(); renderGoal();
}
const trySample = fresh => openSample(fresh).then(() => go('today')).catch(() => toast('The sample could not load. Check your connection and try again.'));

$('mode-btn').onclick = $('set-mode').onclick = () => { if (isSample) { openReal(); go('today'); } else trySample(); };
$('set-plan').onclick = openPlan; $('set-demo').onclick = toggleDemo; $('set-upload').onclick = openUpload; $('set-key').onclick = openKey;
$('ask-savey').onclick = openInsight;
$('add').onclick = () => needKey() || openAdd(undefined, true);
$('key-btn').onclick = () => { $('key-btn').classList.remove('shake', 'alert'); openKey(); };
$('clear-filter').onclick = () => pickCat(null);
$('more').onclick = () => { showAll = !showAll; renderLog(); };
$('scene-list').append(...sample.SCENES.map(s => h('button', { class: 'chip', onclick: () => { state.pending = []; newMoment(sample.sceneMoment(s)); } }, s.label)));
$('export').onclick = () => {
  const url = URL.createObjectURL(new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' }));
  h('a', { href: url, download: isSample ? 'savey-sample-data.json' : 'savey-data.json' }).click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
};
$('wipe').onclick = () => {
  if (isSample) return openSheet('Start the sample again?', h('p', {}, 'This is sample data. Your own data isn’t touched.'), h('div', { class: 'acts' }, h('button', { class: 'btn solid', onclick: () => { sheet.close(); trySample(true); } }, 'Reset the sample')));
  openSheet('Delete your data?', h('p', {}, 'This removes every spend, statement and goal from this browser, and your API key. It can’t be undone.'),
    h('div', { class: 'acts' }, h('button', { class: 'btn solid', onclick: () => { try { localStorage.removeItem(REAL); localStorage.removeItem(KEY); } catch {} sheet.close(); openReal(); toast('Your data is deleted'); } }, 'Delete everything'), h('button', { class: 'text', onclick: () => sheet.close() }, 'Keep it')));
};
let lastW = innerWidth;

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
  if (mine?.history?.length || mine?.gaps?.length || mine?.pending?.length || mine?.goal || mine?.profile || mine?.monthly) openReal();
  else await openSample().catch(openReal);   // first visit: show it working, clearly labelled
  const name = location.hash.slice(1);
  show(name in SCREENS ? name : 'today');
  // Ask for the key once, on the first visit
  if (!savedKey() && !read(localStorage, 'savey.asked')) { try { localStorage.setItem('savey.asked', '1'); } catch {} openKey(); }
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
