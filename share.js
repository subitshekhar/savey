// Draws the share picture. Amounts are off unless the person turns them on; payees never appear.
const COLOURS = { Food: '#DB6189', Groceries: '#6F9F42', Travel: '#6A84E6', Shopping: '#BF8400', Fun: '#A276DA', Health: '#159E98', Other: '#A9AEC2' };
const rs = n => '₹' + Math.round(n).toLocaleString('en-IN');

export function drawCard(canvas, gaps, amounts, now, isSample) {
  const c = canvas.getContext('2d'), W = 1080, H = 1350, ink = '#F4F5FB', indigo = '#A3AEFF', font = (w, s) => `${w} ${s}px "Anek Latin", system-ui, sans-serif`;
  const sun = c.createRadialGradient(W / 2, -160, 0, W / 2, -160, 1250);
  [['#B64F12', 0], ['#8A4632', .36], ['#3A3D85', .7], ['#12131C', 1]].forEach(([col, at]) => sun.addColorStop(at, col));
  c.fillStyle = sun; c.fillRect(0, 0, W, H);
  c.fillStyle = ink; c.textBaseline = 'alphabetic';
  c.font = font(800, 122);
  const total = gaps.reduce((s, g) => s + g.amount, 0);
  const lines = ['My bank', 'ghosted me', amounts ? `on ${rs(total)}` : gaps.length === 1 ? 'once' : `${gaps.length} times`];
  lines.forEach((t, i) => c.fillText(t, 72, 180 + i * 118));

  // Bubbles fill the space between the words and the bottom strip, row by row
  const top = 490, bottom = 1090, gap = 14, inner = W - 144;
  const shown = gaps.slice(0, 40), perRow = Math.max(2, Math.ceil(Math.sqrt(shown.length * 1.5)));
  const rows = []; for (let i = 0; i < shown.length; i += perRow) rows.push(shown.slice(i, i + perRow));
  const rh = Math.min(130, (bottom - top - gap * (rows.length - 1)) / Math.max(1, rows.length));
  rows.forEach((row, r) => {
    const weight = g => 1 + g.amount / 220, all = row.reduce((s, g) => s + weight(g), 0), room = inner - gap * (row.length - 1);
    let x = 72; const y = top + r * (rh + gap);
    row.forEach(g => {
      const w = room * weight(g) / all, done = g.status === 'done';
      c.beginPath(); c.roundRect(x, y, w, rh, [30, 30, 30, 7]);
      c.lineWidth = 5; c.strokeStyle = done ? 'transparent' : indigo; c.setLineDash(done ? [] : [13, 10]);
      if (done) { c.fillStyle = COLOURS[g.cat] || COLOURS.Other; c.fill(); }
      c.stroke();
      if (amounts) { c.fillStyle = done ? '#1F1F1F' : ink; c.font = font(700, 36); c.textAlign = 'center'; c.fillText(rs(g.amount), x + w / 2, y + rh / 2 + 13); c.textAlign = 'left'; }
      x += w + gap;
    });
  });
  c.setLineDash([]);
  c.fillStyle = '#1D1F2D'; c.fillRect(0, 1140, W, 210);
  c.fillStyle = '#fff'; c.font = font(800, 66); c.fillText('Savey', 72, 1240);
  c.fillStyle = '#DDE7FF'; c.font = font(500, 34);
  c.fillText(`Small UPI spends found, ${now.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}${isSample ? ' (sample data)' : ''}`, 72, 1296);
}
