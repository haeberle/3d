// Grundformen für die Zeichenwerkzeuge (ohne DOM, auch in Tests nutzbar).

/** Linie, Rechteck oder Ellipse aus zwei Ecken (Umschalt: Quadrat/Kreis, Linie in 15°-Schritten). */
export function shapePaths(kind, a, b, shift = false) {
  let w = b.x - a.x; let h = b.y - a.y;
  if (kind === 'line') {
    if (shift) {
      const len = Math.hypot(w, h); const ang = Math.round(Math.atan2(h, w) / (Math.PI / 12)) * (Math.PI / 12);
      return [[a, { x: a.x + len * Math.cos(ang), y: a.y + len * Math.sin(ang) }]];
    }
    return [[a, b]];
  }
  if (shift) { const m = Math.max(Math.abs(w), Math.abs(h)); w = Math.sign(w || 1) * m; h = Math.sign(h || 1) * m; }
  const x0 = Math.min(a.x, a.x + w); const y0 = Math.min(a.y, a.y + h); const ww = Math.abs(w); const hh = Math.abs(h);
  if (kind === 'rect') return [[{ x: x0, y: y0 }, { x: x0 + ww, y: y0 }, { x: x0 + ww, y: y0 + hh }, { x: x0, y: y0 + hh }, { x: x0, y: y0 }]];
  const n = Math.max(24, Math.min(180, Math.round((ww + hh) / 6)));
  const pts = [];
  for (let i = 0; i <= n; i++) { const t = (i / n) * Math.PI * 2; pts.push({ x: x0 + ww / 2 + (ww / 2) * Math.cos(t), y: y0 + hh / 2 + (hh / 2) * Math.sin(t) }); }
  return [pts];
}

