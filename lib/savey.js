// Turns one voice clip into spends to add, change or delete. The Sarvam key stays on the server.
import { isLang, dictateCode } from '../languages.js';
import { appNamed, guessCat, place } from '../categories.js';
import { RULES } from './prompt/index.js';

const MAX_AUDIO = 1_500_000; // about 25 s of phone audio

const rupees = n => (typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 10_000_000 ? n : null);
const words = v => (typeof v === 'string' ? v.trim().toLowerCase().slice(0, 40) : '');
const paise = n => Math.round(n * 100) / 100;

// A real calendar day no later than today, or null
export function pastDate(value, today) {
  const day = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00Z`) : null;
  if (!day || Number.isNaN(+day) || day.toISOString().slice(0, 10) !== value) return null;
  return !today || value <= today ? value : null;
}

// The model reports what was said; the sums happen here
function newSpend(a, today) {
  const item = words(a.what);
  if (!item) return [];
  const total = rupees(a.amount) ?? (rupees(a.each) !== null && rupees(a.count) !== null ? a.each * a.count : null);
  let share = rupees(a.my_share);
  if (share === null && total !== null) {
    const people = a.split_between;
    if (Number.isInteger(people) && people > 1 && people <= 100) share = total / people;
    else share = Math.max(0, total - (rupees(a.owed_back) ?? 0));
  }
  if (share === 0 && total > 0) return []; // someone else is paying all of it
  const date = pastDate(a.date, today);
  const app = appNamed(a.app);
  let where = place(a.category, a.subcategory);
  if (where.cat === 'Other') { const { cat, sub } = guessCat(item); where = { cat, sub }; }
  return [{ item, amount: share > 0 ? paise(share) : null, ...where, ...(app ? { app } : {}), ...(date ? { date } : {}) }];
}

function change(a, today) {
  const t = a.target ?? {};
  const target = { what: words(t.what) || null, amount: rupees(t.amount), date: pastDate(t.date, today), all: t.all === true };
  if (a.do === 'delete') return [{ do: 'delete', target }];
  const given = a.set ?? {};
  const set = {};
  if (words(given.what)) set.item = words(given.what);
  if (rupees(given.amount) > 0) set.amount = given.amount;
  else if (rupees(given.add_amount) > 0) set.add_amount = given.add_amount;
  if (pastDate(given.date, today)) set.date = given.date;
  if (appNamed(given.app)) set.app = appNamed(given.app);
  const where = place(given.category, given.subcategory);
  if (where.cat !== 'Other') Object.assign(set, where);
  return Object.keys(set).length ? [{ do: 'edit', target: { ...target, all: false }, set }] : [];
}

// null means the answer could not be read
export function parseActions(raw, today) {
  let data;
  try { data = JSON.parse(String(raw).match(/\{[\s\S]*\}/)[0]); } catch { return null; }
  if (!Array.isArray(data?.actions)) return null;
  const actions = data.actions.slice(0, 20).filter(Boolean);
  return {
    items: actions.filter(a => a.do === 'add').flatMap(a => newSpend(a, today)),
    changes: actions.filter(a => a.do === 'edit' || a.do === 'delete').flatMap(a => change(a, today)),
    undo: actions.some(a => a.do === 'undo')
  };
}

// The days are listed so the model reads dates off them and never has to work them out
export function calendar(today, back = 31) {
  const show = i => {
    const d = new Date(Date.parse(`${today}T00:00:00Z`) - i * 86_400_000);
    return `${d.toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' })} ${d.toISOString().slice(0, 10)}`;
  };
  return `Today is ${show(0)}. Earlier days: ${Array.from({ length: back }, (_, i) => show(i + 1)).join(', ')}.`;
}

const reply = (status, body) => Response.json(body, { status });

export async function sarvam(fetchImpl, key, path, init, timeout = 20_000) {
  const res = await fetchImpl(`https://api.sarvam.ai${path}`, {
    ...init,
    headers: { ...init.headers, 'api-subscription-key': key },
    redirect: 'error',
    signal: AbortSignal.timeout(timeout)
  });
  if (!res.ok) throw Object.assign(new Error(`Sarvam answered ${res.status}`), { status: res.status });
  return res.json();
}

async function understand(fetchImpl, key, heard, today, log) {
  const res = await sarvam(fetchImpl, key, '/v2/chat/completions', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      model: 'gemma4', temperature: 0, max_tokens: 800,
      messages: [{ role: 'system', content: `${RULES}\n${calendar(today)}` }, { role: 'user', content: heard }]
    })
  });
  const answer = res.choices?.[0]?.message?.content;
  log(`heard:  ${heard}\nanswer: ${answer}\ntokens: ${res.usage?.prompt_tokens} in, ${res.usage?.completion_tokens} out`);
  return parseActions(answer, today);
}

// A visitor's own key comes with each request and is only passed on to Sarvam: never stored or logged here
export const ownKey = request => {
  const key = (request.headers.get('x-savey-key') || '').trim();
  return /^[\w-]{8,200}$/.test(key) ? key : null;
};

// Audio goes through speech-to-text first. { "text": "..." } skips that step, for testing.
export async function handle(request, env = process.env, fetchImpl = fetch, log = () => {}) {
  if (request.method !== 'POST') return reply(405, { error: 'Use POST' });
  const key = ownKey(request) || env.SARVAM_API_KEY;
  if (!key) return reply(401, { error: 'Voice needs a Sarvam API key. Add yours in Settings.' });
  const type = (request.headers.get('content-type') || '').split(';')[0];
  const sent = request.headers.get('x-savey-today') || '';
  const today = pastDate(sent) ?? new Date().toISOString().slice(0, 10);

  try {
    let heard;
    if (type.startsWith('audio/')) {
      const audio = await request.arrayBuffer();
      if (!audio.byteLength) return reply(400, { error: 'The recording was empty.' });
      if (audio.byteLength > MAX_AUDIO) return reply(413, { error: 'Recording too long. Keep it under 25 seconds.' });
      const form = new FormData();
      const ext = type.includes('webm') ? 'webm' : type.includes('ogg') ? 'ogg' : 'm4a';
      form.append('file', new Blob([audio], { type }), `clip.${ext}`);
      form.append('mode', 'codemix');
      const lang = request.headers.get('x-savey-lang');
      if (isLang(lang)) form.append('language_code', dictateCode(lang));   // otherwise Dictate works it out
      const data = await sarvam(fetchImpl, key, '/v2/dictate', { method: 'POST', headers: {}, body: form });
      heard = String(data.text || data.transcript || '').trim();
    } else if (type === 'application/json') {
      const text = (await request.json().catch(() => null))?.text;
      heard = typeof text === 'string' ? text.trim().slice(0, 500) : '';
      if (!heard) return reply(400, { error: 'Send some text.' });
    } else return reply(415, { error: 'Send an audio clip.' });

    const empty = { heard, items: [], changes: [], undo: false };
    if (!heard) return reply(200, { ...empty, parsed: true });
    // Now and then the model returns nothing readable; one more try usually fixes it
    const found = await understand(fetchImpl, key, heard, today, log) ?? await understand(fetchImpl, key, heard, today, log);
    return reply(200, found ? { heard, ...found, parsed: true } : { ...empty, parsed: false });
  } catch (error) {
    console.error(error.message); // status only
    if (error.status === 401 || error.status === 403) return reply(401, { error: 'Sarvam didn’t accept the API key. Check it in Settings.' });
    return reply(error.status === 429 ? 429 : 502, { error: 'Voice service error. Try again, or type it instead.' });
  }
}
