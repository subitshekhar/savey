// Vercel function: POST /api/insight. Same guards as /api/log, then lib/insight.js.
import { ownKey } from '../lib/savey.js';
import { handleInsight } from '../lib/insight.js';
import { limiter, otherSite } from '../lib/limit.js';

const limited = limiter(20); // calls per visitor per 10 minutes on the shared key

export async function POST(request) {
  if (otherSite(request)) return Response.json({ error: 'Open Savey to use this.' }, { status: 403 });
  if (!ownKey(request) && limited(request)) return Response.json({ error: 'Too many questions. Try again in a few minutes.' }, { status: 429 });
  return handleInsight(request);
}
