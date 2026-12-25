// Guesses a payment from past ones using only time of day and place. No AI, runs on the phone.

const AUTO_STREAK = 5;   // confirmed this many times in a row before logging by itself

// Minutes between two times of day, wrapping around midnight
function clockGap(a, b) {
  const mins = d => { const x = new Date(d); return x.getHours() * 60 + x.getMinutes(); };
  const diff = Math.abs(mins(a) - mins(b));
  return Math.min(diff, 1440 - diff);
}

// Distance in metres between two points
export function metres(a, b) {
  const rad = v => v * Math.PI / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(h));
}

const hasPlace = p => Number.isFinite(p?.lat) && Number.isFinite(p?.lng);

// How alike a past payment's moment is to this one, from 0 to 1
function similarity(past, now) {
  const time = Math.exp(-((clockGap(past.ts, now.ts) / 60) ** 2));
  const place = hasPlace(past) && hasPlace(now)
    ? Math.exp(-((metres(past, now) / 150) ** 2))
    : 0.4;                       // unknown place counts for less
  return time * place;
}

export function guess(history, now) {
  const near = history
    .map(e => ({ e, w: similarity(e, now) }))
    .filter(x => x.w > 0.05)
    .sort((a, b) => new Date(b.e.ts) - new Date(a.e.ts));
  const total = near.reduce((s, x) => s + x.w, 0);
  if (!total) return { level: 'ask' };

  // Add up the weight behind each item + amount pair
  const scores = new Map();
  for (const { e, w } of near) {
    const key = `${e.item}|${e.amount}`;
    const row = scores.get(key) || { item: e.item, amount: e.amount, score: 0, count: 0 };
    row.score += w;
    row.count += 1;
    scores.set(key, row);
  }
  const best = [...scores.values()].sort((a, b) => b.score - a.score)[0];
  const share = best.score / total;
  if (best.score < 1.2 || share < 0.5) return { level: 'ask' };

  const recent = near.slice(0, AUTO_STREAK);
  const sure = recent.length === AUTO_STREAK && recent.every(({ e }) =>
    e.item === best.item && e.amount === best.amount && (e.source === 'yes' || e.source === 'auto'));

  return { level: sure ? 'auto' : 'confirm', item: best.item, amount: best.amount, count: best.count, share };
}
