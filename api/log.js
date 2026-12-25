// Vercel function: POST /api/log. Guards the public link, then hands over to lib/savey.js.
import { handle, ownKey } from '../lib/savey.js';

const LIMIT = 20;                     // calls per visitor...
const WINDOW_MS = 10 * 60 * 1000;     // ...per 10 minutes (per server instance)
const hits = new Map();

function limited(ip) {
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter(t => now - t < WINDOW_MS);
  recent.push(now);
  hits.set(ip, recent);
  return recent.length > LIMIT;
}

export async function POST(request) {
  const ip = (request.headers.get('x-forwarded-for') || 'local').split(',')[0].trim();
  // The limit protects the shared key. People using their own key spend only their own credit.
  if (!ownKey(request) && limited(ip)) return Response.json({ error: 'Too many voice requests. Try again in a few minutes.' }, { status: 429 });
  return handle(request);
}
