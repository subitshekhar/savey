// Vercel function: POST /api/log. Guards the public link, then hands over to lib/savey.js.
import { handle, ownKey } from '../lib/savey.js';
import { limiter } from '../lib/limit.js';

const limited = limiter(20); // calls per visitor per 10 minutes

export async function POST(request) {
  // The limit protects the shared key. People using their own key spend only their own credit.
  if (!ownKey(request) && limited(request)) return Response.json({ error: 'Too many voice requests. Try again in a few minutes.' }, { status: 429 });
  return handle(request);
}
