// A simple per-visitor limit so a public link cannot drain the shared key (per server instance)
export function limiter(limit, windowMs = 10 * 60 * 1000) {
  const hits = new Map();
  return request => {
    const ip = (request.headers.get('x-forwarded-for') || 'local').split(',')[0].trim();
    const now = Date.now();
    // Forget visitors whose window has passed, so the list cannot grow for as long as the server lives
    if (hits.size >= 1000) for (const [who, times] of hits) if (now - times.at(-1) >= windowMs) hits.delete(who);
    const recent = (hits.get(ip) || []).filter(t => now - t < windowMs);
    recent.push(now);
    hits.set(ip, recent.slice(-limit - 1));
    return recent.length > limit;
  };
}

// Other websites must not spend the shared key through a visitor's browser. Browsers always send Origin on their POSTs.
export function otherSite(request) {
  const origin = request.headers.get('origin');
  if (!origin) return false;
  try { return new URL(origin).host !== (request.headers.get('host') || new URL(request.url).host); } catch { return true; }
}
