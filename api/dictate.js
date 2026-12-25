// Sends a short voice clip to Sarvam Dictate and returns { amount, item, heard }.
// The API key stays here, on the server. It never reaches the browser.

const MAX_BYTES = 1_500_000;          // about 25 s of phone audio
const LIMIT = 20;                     // calls per visitor...
const WINDOW_MS = 10 * 60 * 1000;     // ...per 10 minutes (per server instance)
const hits = new Map();

const RULES = [
  'Return only a JSON object with two keys.',
  '"amount": number | null, the rupees the speaker paid, in digits.',
  '"item": string | null, what it was paid for, one to three words, in English, lower case.',
  'Use null for anything that was not said. Do not guess.'
].join(' ');

const reply = (status, body) => Response.json(body, { status });

// Simple rate limit so a public link cannot drain the credits quickly
function limited(ip) {
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter(t => now - t < WINDOW_MS);
  recent.push(now);
  hits.set(ip, recent);
  return recent.length > LIMIT;
}

// Dictate returns the JSON as a string, sometimes wrapped in extra text
export function parseOutput(text) {
  const match = (text || '').match(/\{[\s\S]*\}/);
  if (!match) return { amount: null, item: null };
  try {
    const data = JSON.parse(match[0]);
    const amount = Number(data.amount);
    return {
      amount: Number.isFinite(amount) && amount > 0 ? amount : null,
      item: typeof data.item === 'string' && data.item.trim() ? data.item.trim().slice(0, 40) : null
    };
  } catch {
    return { amount: null, item: null };
  }
}

export async function POST(request) {
  if (!process.env.SARVAM_API_KEY) return reply(500, { error: 'SARVAM_API_KEY is not set on the server.' });

  const ip = (request.headers.get('x-forwarded-for') || 'local').split(',')[0].trim();
  if (limited(ip)) return reply(429, { error: 'Too many voice requests. Try again in a few minutes.' });

  const type = request.headers.get('content-type') || '';
  if (!type.startsWith('audio/')) return reply(415, { error: 'Send an audio clip.' });

  const audio = await request.arrayBuffer();
  if (!audio.byteLength) return reply(400, { error: 'The recording was empty.' });
  if (audio.byteLength > MAX_BYTES) return reply(413, { error: 'Recording too long. Keep it under 25 seconds.' });

  const form = new FormData();
  const ext = type.includes('webm') ? 'webm' : type.includes('ogg') ? 'ogg' : 'm4a';
  form.append('file', new Blob([audio], { type: type.split(';')[0] }), `clip.${ext}`);
  form.append('mode', 'codemix');
  form.append('output_rules', RULES);

  let res;
  try {
    res = await fetch('https://api.sarvam.ai/v2/dictate', {
      method: 'POST',
      headers: { 'api-subscription-key': process.env.SARVAM_API_KEY },
      body: form,
      signal: AbortSignal.timeout(20_000)
    });
  } catch {
    return reply(504, { error: 'Sarvam did not answer in time.' });
  }
  if (!res.ok) {
    console.error('dictate failed', res.status, res.headers.get('x-request-id'));
    return reply(502, { error: 'Voice service error. Type it instead.' });
  }

  const data = await res.json();
  return reply(200, { ...parseOutput(data.output?.text), heard: data.text || '' });
}
