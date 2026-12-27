// A simple per-visitor limit so a public link cannot drain the shared key (per server instance)
export function limiter(limit, windowMs = 10 * 60 * 1000) {
  const hits = new Map();
  return request => {
    const ip = (request.headers.get('x-forwarded-for') || 'local').split(',')[0].trim();
    const now = Date.now();
    const recent = (hits.get(ip) || []).filter(t => now - t < windowMs);
    recent.push(now);
    hits.set(ip, recent);
    return recent.length > limit;
  };
}

// Other websites must not spend the shared key through a visitor's browser. Browsers always send Origin on their POSTs.
export function otherSite(request) {
  const origin = request.headers.get('origin');
  if (!origin) return false;
  try { return new URL(origin).host !== (request.headers.get('host') || new URL(request.url).host); } catch { return true; }
}
