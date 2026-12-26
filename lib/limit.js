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
