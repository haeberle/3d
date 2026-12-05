// SVG → Polylinien in Zeichenflächen-Koordinaten (Standard 3200 × 800).
// Läuft vollständig lokal im Browser; die Datei verlässt den Rechner nicht.
// Unterstützt: path, rect, circle, ellipse, line, polyline, polygon, g, svg, transform, viewBox.
// Ignoriert (mit Hinweis): text, image, use; nicht gezeichnet werden defs, clipPath, mask, symbol, marker, pattern.

import { IDENTITY, multiply, apply, scaleOf, parseTransform, flattenCubic, flattenQuadratic, flattenArc } from './geometry.js';

export const CANVAS = Object.freeze({ width: 3200, height: 800 });

const SKIP = new Set(['defs', 'clipPath', 'mask', 'symbol', 'marker', 'pattern', 'title', 'desc', 'metadata', 'style', 'script', 'linearGradient', 'radialGradient', 'filter', 'foreignObject']);
const IGNORED_WITH_NOTE = { text: 'Text', image: 'Rastergrafiken', use: '<use>-Verweise' };

const num = (v, d = 0) => { const n = parseFloat(v); return Number.isFinite(n) ? n : d; };
const nameOf = (el) => el.localName || String(el.tagName || '').replace(/^.*:/, '');
const childElements = (el) => Array.from(el.childNodes || el.children || []).filter((n) => n.nodeType === 1);

function isHidden(el) {
  const style = el.getAttribute('style') || '';
  return el.getAttribute('display') === 'none' || el.getAttribute('visibility') === 'hidden'
    || /(^|;)\s*display\s*:\s*none/.test(style) || /(^|;)\s*visibility\s*:\s*hidden/.test(style);
}

// ---------- Pfaddaten ----------

const ARGS = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 };
const NUM_RE = /^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/;

/** Zerlegt path@d in Befehle mit absoluten Argumenten. Bricht bei Syntaxfehlern ab (wie Browser). */
export function parsePathData(d) {
  const cmds = [];
  let i = 0; const s = String(d || '');
  const skipSep = () => { while (i < s.length && /[\s,]/.test(s[i])) i++; };
  const readNum = () => {
    skipSep();
    const m = NUM_RE.exec(s.slice(i, i + 64));
    if (!m) return null;
    i += m[0].length; return Number(m[0]);
  };
  const readFlag = () => { skipSep(); if (s[i] === '0' || s[i] === '1') return Number(s[i++]); return null; };
  let cmd = null;
  for (;;) {
    skipSep();
    if (i >= s.length) break;
    if (/[MmLlHhVvCcSsQqTtAaZz]/.test(s[i])) cmd = s[i++];
    else if (!cmd) break; // Zahl ohne Befehl → ungültig
    const up = cmd.toUpperCase();
    if (up === 'Z') { cmds.push({ cmd, args: [] }); cmd = null; continue; }
    const args = [];
    for (let k = 0; k < ARGS[up]; k++) {
      const v = up === 'A' && (k === 3 || k === 4) ? readFlag() : readNum();
      if (v === null) return cmds;
      args.push(v);
    }
    cmds.push({ cmd, args });
    if (cmd === 'M') cmd = 'L'; else if (cmd === 'm') cmd = 'l';
  }
  return cmds;
}

/**
 * Pfad zu Polylinien zerlegen.
 * @param {number[]} m Matrix lokal → Zeichenfläche
 * @param {number} tol Toleranz in Zeichenflächen-Einheiten
 */
export function pathToPolylines(d, m, tol) {
  const polys = []; let cur = null;
  let x = 0; let y = 0; let sx = 0; let sy = 0; let lcx = 0; let lcy = 0; let prev = '';
  const T = (px, py) => apply(m, px, py);
  const localTol = tol / scaleOf(m);
  const flush = () => { if (cur && cur.length > 1) polys.push(cur); cur = null; };
  const ensure = () => { if (!cur) cur = [T(x, y)]; };
  for (const { cmd, args: a } of parsePathData(d)) {
    const rel = cmd === cmd.toLowerCase(); const up = cmd.toUpperCase();
    const ox = rel ? x : 0; const oy = rel ? y : 0;
    switch (up) {
      case 'M': flush(); x = ox + a[0]; y = oy + a[1]; sx = x; sy = y; cur = [T(x, y)]; break;
      case 'L': ensure(); x = ox + a[0]; y = oy + a[1]; cur.push(T(x, y)); break;
      case 'H': ensure(); x = (rel ? x : 0) + a[0]; cur.push(T(x, y)); break;
      case 'V': ensure(); y = (rel ? y : 0) + a[0]; cur.push(T(x, y)); break;
      case 'C': case 'S': {
        ensure();
        let c1x; let c1y; let k = 0;
        if (up === 'C') { c1x = ox + a[0]; c1y = oy + a[1]; k = 2; } else if ('CS'.includes(prev)) { c1x = 2 * x - lcx; c1y = 2 * y - lcy; } else { c1x = x; c1y = y; }
        const c2x = ox + a[k]; const c2y = oy + a[k + 1]; const ex = ox + a[k + 2]; const ey = oy + a[k + 3];
        flattenCubic(T(x, y), T(c1x, c1y), T(c2x, c2y), T(ex, ey), tol, cur);
        lcx = c2x; lcy = c2y; x = ex; y = ey; break;
      }
      case 'Q': case 'T': {
        ensure();
        let cx; let cy; let k = 0;
        if (up === 'Q') { cx = ox + a[0]; cy = oy + a[1]; k = 2; } else if ('QT'.includes(prev)) { cx = 2 * x - lcx; cy = 2 * y - lcy; } else { cx = x; cy = y; }
        const ex = ox + a[k]; const ey = oy + a[k + 1];
        flattenQuadratic(T(x, y), T(cx, cy), T(ex, ey), tol, cur);
        lcx = cx; lcy = cy; x = ex; y = ey; break;
      }
      case 'A': {
        ensure();
        const ex = ox + a[5]; const ey = oy + a[6];
        const local = [];
        flattenArc(x, y, a[0], a[1], a[2], a[3], a[4], ex, ey, localTol, local);
        for (const p of local) cur.push(T(p.x, p.y));
        x = ex; y = ey; break;
      }
      case 'Z':
        if (cur) { const s0 = T(sx, sy); const last = cur[cur.length - 1]; if (Math.hypot(last.x - s0.x, last.y - s0.y) > 1e-9) cur.push(s0); }
        flush(); x = sx; y = sy; break;
    }
    prev = up;
  }
  flush();
  return polys;
}

function shapeToPath(el, tag) {
  const g = (k, dft = 0) => num(el.getAttribute(k), dft);
  switch (tag) {
    case 'path': return el.getAttribute('d');
    case 'rect': {
      const x = g('x'); const y = g('y'); const w = g('width'); const h = g('height');
      if (!(w > 0 && h > 0)) return null;
      let rx = el.hasAttribute('rx') ? g('rx') : null; let ry = el.hasAttribute('ry') ? g('ry') : null;
      if (rx === null) rx = ry ?? 0; if (ry === null) ry = rx;
      rx = Math.min(Math.max(rx, 0), w / 2); ry = Math.min(Math.max(ry, 0), h / 2);
      if (!rx || !ry) return `M${x},${y}H${x + w}V${y + h}H${x}Z`;
      return `M${x + rx},${y}H${x + w - rx}A${rx},${ry} 0 0 1 ${x + w},${y + ry}V${y + h - ry}A${rx},${ry} 0 0 1 ${x + w - rx},${y + h}`
        + `H${x + rx}A${rx},${ry} 0 0 1 ${x},${y + h - ry}V${y + ry}A${rx},${ry} 0 0 1 ${x + rx},${y}Z`;
    }
    case 'circle': case 'ellipse': {
      const cx = g('cx'); const cy = g('cy');
      const rx = tag === 'circle' ? g('r') : g('rx'); const ry = tag === 'circle' ? g('r') : g('ry');
      if (!(rx > 0 && ry > 0)) return null;
      return `M${cx + rx},${cy}A${rx},${ry} 0 1 1 ${cx - rx},${cy}A${rx},${ry} 0 1 1 ${cx + rx},${cy}Z`;
    }
    case 'line': return `M${g('x1')},${g('y1')}L${g('x2')},${g('y2')}`;
    case 'polyline': case 'polygon': {
      const n = (el.getAttribute('points') || '').match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g)?.map(Number) || [];
      if (n.length < 4) return null;
      let d = `M${n[0]},${n[1]}`;
      for (let i = 2; i + 1 < n.length; i += 2) d += `L${n[i]},${n[i + 1]}`;
      return tag === 'polygon' ? d + 'Z' : d;
    }
    default: return null;
  }
}

/** Uniforme Einpassung des viewBox in die Zeichenfläche, zentriert (wie im README dokumentiert). */
export function fitMatrix(view, canvas = CANVAS) {
  const s = Math.min(canvas.width / view.width, canvas.height / view.height);
  const ox = (canvas.width - view.width * s) / 2 - view.x * s;
  const oy = (canvas.height - view.height * s) / 2 - view.y * s;
  return [s, 0, 0, s, ox, oy];
}

export function readViewBox(svg) {
  const vb = (svg.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
  if (vb.length === 4 && vb.every(Number.isFinite) && vb[2] > 0 && vb[3] > 0) return { x: vb[0], y: vb[1], width: vb[2], height: vb[3] };
  const w = num(svg.getAttribute('width'), 0); const h = num(svg.getAttribute('height'), 0);
  return { x: 0, y: 0, width: w > 0 ? w : CANVAS.width, height: h > 0 ? h : CANVAS.height };
}

/**
 * @param {Document} doc  geparstes SVG-Dokument (DOMParser im Browser, xmldom in Tests)
 * @param {{tolerance?: number, canvas?: {width:number,height:number}}} [opts]
 */
export function extractPolylines(doc, { tolerance = 0.5, canvas = CANVAS } = {}) {
  const root = doc.documentElement;
  if (!root || nameOf(root) !== 'svg') throw new Error('Die Datei ist kein gültiges SVG (kein <svg>-Wurzelelement).');
  if (doc.getElementsByTagName('parsererror').length) throw new Error('Die SVG-Datei enthält XML-Fehler und kann nicht gelesen werden.');
  const view = readViewBox(root);
  const base = fitMatrix(view, canvas);
  const paths = []; const colors = []; const layers = []; const notes = new Set();
  const tol = Math.max(0.01, tolerance);
  const walk = (el, m, inh) => {
    const tag = nameOf(el);
    if (SKIP.has(tag) || isHidden(el)) return;
    if (IGNORED_WITH_NOTE[tag]) { notes.add(IGNORED_WITH_NOTE[tag]); return; }
    const mm = el === root ? m : multiply(m, parseTransform(el.getAttribute('transform')));
    const style = styleOf(el);
    const cur = {
      stroke: style.stroke ?? inh.stroke,
      fill: style.fill ?? inh.fill,
      layer: (el.getAttribute('inkscape:groupmode') === 'layer' && el.getAttribute('inkscape:label')) || inh.layer,
    };
    const d = shapeToPath(el, tag);
    if (d) {
      const color = pickColor(cur);
      for (const p of pathToPolylines(d, mm, tol)) { paths.push(p); colors.push(color); layers.push(cur.layer || null); }
    }
    for (const c of childElements(el)) walk(c, mm, cur);
  };
  walk(root, base, { stroke: null, fill: null, layer: null });
  return {
    paths,
    colors,
    layers,
    viewBox: view,
    notes: [...notes].map((n) => `${n} wird nicht geplottet (vorher in Pfade umwandeln).`),
  };
}

// ---------- Farben ----------

const NAMED = { black: '#000000', white: '#ffffff', red: '#ff0000', green: '#008000', lime: '#00ff00', blue: '#0000ff', yellow: '#ffff00', orange: '#ffa500', purple: '#800080', magenta: '#ff00ff', fuchsia: '#ff00ff', cyan: '#00ffff', aqua: '#00ffff', gray: '#808080', grey: '#808080', brown: '#a52a2a', pink: '#ffc0cb', navy: '#000080', maroon: '#800000', olive: '#808000', teal: '#008080', silver: '#c0c0c0', gold: '#ffd700', darkgreen: '#006400', darkblue: '#00008b', darkred: '#8b0000' };

/** Normalisiert eine CSS-Farbe zu #rrggbb; "none" bleibt "none"; Unbekanntes → null. */
export function normalizeColor(v) {
  if (v == null) return null;
  const s = String(v).trim().toLowerCase();
  if (!s || s === 'inherit' || s === 'currentcolor') return null;
  if (s === 'none' || s === 'transparent') return 'none';
  if (s.startsWith('url(')) return '#000000';
  let m = /^#([0-9a-f]{3})$/.exec(s);
  if (m) return '#' + m[1].split('').map((c) => c + c).join('');
  m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/.exec(s);
  if (m) return '#' + m[1];
  m = /^rgba?\(\s*([\d.]+%?)\s*[, ]\s*([\d.]+%?)\s*[, ]\s*([\d.]+%?)/.exec(s);
  if (m) return '#' + m.slice(1, 4).map((c) => { const n = c.endsWith('%') ? (parseFloat(c) * 2.55) : parseFloat(c); return Math.round(Math.min(255, Math.max(0, n))).toString(16).padStart(2, '0'); }).join('');
  return NAMED[s] || null;
}

function styleOf(el) {
  const out = {};
  const attr = (k) => { const v = normalizeColor(el.getAttribute(k)); if (v) out[k] = v; };
  attr('stroke'); attr('fill');
  const st = el.getAttribute('style') || '';
  for (const part of st.split(';')) {
    const [k, ...rest] = part.split(':'); const key = (k || '').trim();
    if (key === 'stroke' || key === 'fill') { const v = normalizeColor(rest.join(':')); if (v) out[key] = v; }
  }
  return out;
}

/** Plotfarbe eines Elements: Strich, sonst Füllung, sonst Schwarz (SVG-Standard für fill). */
function pickColor({ stroke, fill }) {
  if (stroke && stroke !== 'none') return stroke;
  if (fill && fill !== 'none') return fill;
  if (fill === 'none' && (!stroke || stroke === 'none')) return '#000000';
  return '#000000';
}

/** Bequeme Variante für den Browser. */
export function parseSvgText(text, opts) {
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
  return extractPolylines(doc, opts);
}

export { IDENTITY };
