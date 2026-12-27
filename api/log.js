// Vercel function: POST /api/log. Guards the public link, then hands over to lib/savey.js.
import { handle, ownKey } from '../lib/savey.js';
import { limiter, otherSite } from '../lib/limit.js';

const limited = limiter(20); // calls per visitor per 10 minutes

export async function POST(request) {
  if (otherSite(request)) return Response.json({ error: 'Open Savey to use this.' }, { status: 403 });
  // The limit protects the shared key. People using their own key spend only their own credit.
  if (!ownKey(request) && limited(request)) return Response.json({ error: 'Too many voice requests. Try again in a few minutes.' }, { status: 429 });
  return handle(request);
}
