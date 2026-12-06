// Text als Einstrich-Linien: jeder Buchstabe wird mit einem einzigen Stiftzug gezeichnet
// (keine Umrisse), so wie Gravur- und Plotterschriften.

import { FONTS } from './fonts.js';

export const FONT_LIST = Object.entries(FONTS).map(([id, f]) => ({ id, name: f.name }));
export const TEXT_DEFAULTS = Object.freeze({ text: 'Frohe Ostern', font: 'klar', size: 120, spacing: 0, line: 1.25, align: 'mitte', arc: 0 });

/** Platzhalter wie {name} durch Werte ersetzen (für die Namensliste). */
export function fillVars(text, vars = {}) {
  return String(text ?? '').replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined && vars[k] !== '' ? String(vars[k]) : m));
}

/**
 * @param {object} p  {text, font, size (Höhe der Grossbuchstaben in Zeichenflächen-Einheiten), spacing, line, align}
 * @returns {{x:number,y:number}[][]} Pfade, um (0,0) zentriert
 */
export function textPaths(p) {
  const o = { ...TEXT_DEFAULTS, ...p };
  const font = FONTS[o.font] || FONTS.klar;
  const scale = o.size / (font.cap || font.units * 0.7);
  const lines = String(o.text).split(/\r?\n/);
  const lineH = font.cap * o.line * 1.45;
  const rendered = lines.map((line) => {
    let x = 0; const strokes = [];
    for (const ch of line) {
      const g = font.glyphs[ch] || font.glyphs[ch.normalize('NFD')[0]] || font.glyphs['?'];
      if (!g) continue;
      for (const s of g[1]) {
        const pts = [];
        for (let i = 0; i < s.length; i += 2) pts.push({ x: x + s[i], y: -s[i + 1] });
        strokes.push(pts);
      }
      x += g[0] + o.spacing * font.units * 0.01;
    }
    return { strokes, width: Math.max(0, x - o.spacing * font.units * 0.01) };
  });
  const maxW = Math.max(0, ...rendered.map((r) => r.width));
  const out = [];
  rendered.forEach((r, i) => {
    const dx = o.align === 'links' ? 0 : o.align === 'rechts' ? maxW - r.width : (maxW - r.width) / 2;
    const dy = i * lineH;
    for (const s of r.strokes) out.push(s.map((q) => ({ x: (q.x + dx) * scale, y: (q.y + dy) * scale })));
  });
  // zentrieren: horizontal über die Breite, vertikal über Grossbuchstabenhöhe der Zeilen
  const cx = (maxW * scale) / 2; const cy = ((lines.length - 1) * lineH * scale) / 2 - (font.cap * scale) / 2;
  let res = out.map((s) => s.map((q) => ({ x: q.x - cx, y: q.y - cy })));
  if (o.arc) res = bendArc(res, o.arc);
  return res;
}

/** Text auf einen Bogen legen: arc in Grad (positiv = Bogen nach oben gewölbt). */
function bendArc(paths, arcDeg) {
  let x0 = Infinity; let x1 = -Infinity;
  for (const p of paths) for (const q of p) { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); }
  const w = x1 - x0 || 1; const a = (arcDeg * Math.PI) / 180; const R = w / Math.abs(a);
  const sgn = Math.sign(a);
  return paths.map((p) => p.map((q) => {
    const t = ((q.x - x0) / w - 0.5) * Math.abs(a); // Winkel ab der Mitte
    const r = R - sgn * q.y; // Abstand vom Kreismittelpunkt (unter bzw. über dem Text)
    return { x: r * Math.sin(t), y: sgn * (R - r * Math.cos(t)) };
  }));
}
