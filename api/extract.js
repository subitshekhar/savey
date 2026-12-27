// Vercel function: POST /api/extract starts reading a statement, GET /api/extract?job=... collects it.
import { handleExtract } from '../lib/extract.js';
import { ownKey } from '../lib/savey.js';
import { limiter, otherSite } from '../lib/limit.js';

const limited = limiter(5); // statements per visitor per 10 minutes

export async function POST(request) {
  if (otherSite(request)) return Response.json({ error: 'Open Savey to use this.' }, { status: 403 });
  if (!ownKey(request) && limited(request)) return Response.json({ error: 'Too many statements. Try again in a few minutes.' }, { status: 429 });
  return handleExtract(request);
}
export const GET = request => handleExtract(request);
