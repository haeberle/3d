// Entwurfsdokument: Objekte (Muster, Formen, Zeichnungen, importierte SVGs) mit Farbe und
// Transformation auf der Zeichenfläche 3200 × 800 (eine Eiumdrehung × Stiftbereich).
// Speicherbar als Projektdatei (JSON) und exportierbar als SVG mit einer Ebene je Farbe.

import { generatePattern, PATTERNS } from './patterns.js';
import { CANVAS } from '../plot/svg.js';
import { textPaths, fillVars, TEXT_DEFAULTS } from './text.js';
import { FONTS } from './fonts.js';
import { EGG_DEFAULT, normalizeEgg, compensatePaths } from './egg.js';

export const PROJECT_FORMAT = 'eggduino-projekt';
export const PROJECT_VERSION = 1;
export const PROJECT_EXT = '.eggbot.json';

export const DEFAULT_COLORS = [
  { id: 'c1', name: 'Schwarz', hex: '#1f2a2e' },
  { id: 'c2', name: 'Rot', hex: '#c62828' },
  { id: 'c3', name: 'Blau', hex: '#1e5bd8' },
  { id: 'c4', name: 'Grün', hex: '#2e7d32' },
];

let idCounter = 0;
export const newId = (prefix = 'o') => `${prefix}${Date.now().toString(36)}${(idCounter++).toString(36)}`;

export function emptyDoc(name = 'Neues Ei') {
  return { format: PROJECT_FORMAT, version: PROJECT_VERSION, name, canvas: { ...CANVAS }, colors: DEFAULT_COLORS.map((c) => ({ ...c })), objects: [], egg: { ...EGG_DEFAULT } };
}

// ---------- Geometrie ----------

export function bbox(paths) {
  let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
  for (const p of paths) for (const q of p) { if (q.x < x0) x0 = q.x; if (q.y < y0) y0 = q.y; if (q.x > x1) x1 = q.x; if (q.y > y1) y1 = q.y; }
  if (x0 === Infinity) return { x: 0, y: 0, w: 0, h: 0 };
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** Matrix lokal → Zeichenfläche: verschieben · drehen · skalieren (Spiegeln über fx). */
export function objectMatrix(t) {
  const r = ((t.r || 0) * Math.PI) / 180; const s = t.s ?? 1; const sx = s * (t.fx ? -1 : 1);
  const c = Math.cos(r); const n = Math.sin(r);
  return [c * sx, n * sx, -n * s, c * s, t.x || 0, t.y || 0];
}
const apply = (m, p) => ({ x: m[0] * p.x + m[2] * p.y + m[4], y: m[1] * p.x + m[3] * p.y + m[5] });
export function invert(m) {
  const det = m[0] * m[3] - m[1] * m[2];
  return [m[3] / det, -m[1] / det, -m[2] / det, m[0] / det, (m[2] * m[5] - m[3] * m[4]) / det, (m[1] * m[4] - m[0] * m[5]) / det];
}

export function worldPaths(obj) {
  const m = objectMatrix(obj.t);
  return obj.paths.map((p) => p.map((q) => apply(m, q)));
}

/** Zentriert Pfade um (0,0) und liefert die Mitte (für die Transformation). */
export function centerPaths(paths) {
  const b = bbox(paths); const cx = b.x + b.w / 2; const cy = b.y + b.h / 2;
  return { paths: paths.map((p) => p.map((q) => ({ x: q.x - cx, y: q.y - cy }))), cx, cy };
}

/** Polylinie auf den Bereich 0 ≤ y ≤ H beschneiden (der Stift kann nicht darüber hinaus). */
export function clipY(path, H) {
  const out = []; let cur = [];
  const inside = (p) => p.y >= 0 && p.y <= H;
  const cut = (a, b, yc) => { const t = (yc - a.y) / (b.y - a.y); return { x: a.x + (b.x - a.x) * t, y: yc }; };
  for (let i = 0; i < path.length; i++) {
    const p = path[i];
    if (i === 0) { if (inside(p)) cur.push(p); continue; }
    const a = path[i - 1]; const ina = inside(a); const inb = inside(p);
    if (ina && inb) { cur.push(p); continue; }
    if (ina && !inb) { cur.push(cut(a, p, p.y < 0 ? 0 : H)); out.push(cur); cur = []; continue; }
    if (!ina && inb) { cur = [cut(a, p, a.y < 0 ? 0 : H), p]; continue; }
    // beide aussen: Segment kann den Bereich durchqueren
    if ((a.y < 0 && p.y > H) || (a.y > H && p.y < 0)) {
      const e1 = cut(a, p, a.y < 0 ? 0 : H); const e2 = cut(a, p, a.y < 0 ? H : 0); out.push([e1, e2]);
    }
  }
  if (cur.length) out.push(cur);
  return out.filter((q) => q.length > 1);
}

/** Bänder laufen einmal ganz ums Ei; sie werden beim Verzerrungsausgleich nicht gestreckt. */
export function isBand(obj) {
  return obj.type === 'pattern' && (PATTERNS[obj.pattern]?.kind === 'band' || obj.pattern === 'ring');
}

/**
 * Für den Plot: Pfade je Farbe in Palettenreihenfolge, auf den Stiftbereich beschnitten.
 * Mit eingeschaltetem Verzerrungsausgleich werden Motive zu den Spitzen hin breiter gefahren,
 * damit sie auf dem Ei so aussehen wie entworfen.
 * @param {object} [opts] {vars} Platzhalter für Texte (Namensliste)
 * @returns {{groups: {color: object, paths: {x:number,y:number}[][]}[], clipped: boolean}}
 */
export function compileDoc(doc, opts = {}) {
  const H = doc.canvas?.height || CANVAS.height;
  const egg = doc.egg ? normalizeEgg(doc.egg) : null;
  let clipped = false;
  const groups = doc.colors.map((color) => ({ color, paths: [] }));
  const byId = new Map(groups.map((g) => [g.color.id, g]));
  for (const obj of doc.objects) {
    if (obj.hidden) continue;
    const g = byId.get(obj.color) || groups[0];
    if (!g) continue;
    const src = opts.vars && obj.type === 'text' ? { ...obj, paths: textPaths({ ...obj.params, text: fillVars(obj.params.text, opts.vars) }) } : obj;
    let world = worldPaths(src);
    if (egg?.compensate && !isBand(obj)) world = compensatePaths(world, egg, obj.t.x, H);
    for (const p of world) {
      const parts = clipY(p, H);
      if (parts.length !== 1 || parts[0].length !== p.length) clipped = true;
      g.paths.push(...parts);
    }
  }
  return { groups: groups.filter((g) => g.paths.length), clipped };
}

// ---------- Objekte erzeugen ----------

export function patternObject(id, params, color, at = {}) {
  const def = PATTERNS[id];
  const { params: p, paths } = generatePattern(id, params);
  const band = def.kind === 'band' || id === 'ring';
  return {
    id: newId(), type: 'pattern', pattern: id, params: p, name: def.name, color,
    paths, t: { x: band ? CANVAS.width / 2 : (at.x ?? CANVAS.width / 2), y: at.y ?? CANVAS.height / 2, s: 1, r: 0, fx: false },
  };
}

export function regeneratePattern(obj, params) {
  const { params: p, paths } = generatePattern(obj.pattern, { ...obj.params, ...params });
  obj.params = p; obj.paths = paths;
  return obj;
}

export function normalizeTextParams(p = {}) {
  const n = (v, d, lo, hi) => (Number.isFinite(Number(v)) ? Math.min(hi, Math.max(lo, Number(v))) : d);
  return {
    text: String(p.text ?? TEXT_DEFAULTS.text).slice(0, 400),
    font: FONTS[p.font] ? p.font : TEXT_DEFAULTS.font,
    size: n(p.size, TEXT_DEFAULTS.size, 10, 800),
    spacing: n(p.spacing, TEXT_DEFAULTS.spacing, -20, 100),
    line: n(p.line, TEXT_DEFAULTS.line, 0.6, 3),
    align: ['links', 'mitte', 'rechts'].includes(p.align) ? p.align : TEXT_DEFAULTS.align,
    arc: n(p.arc, TEXT_DEFAULTS.arc, -300, 300),
  };
}

/** Textobjekt; Platzhalter wie {name} werden für die Anzeige mit `vars` gefüllt. */
export function textObject(params, color, at = {}, vars = {}) {
  const p = normalizeTextParams(params);
  return {
    id: newId(), type: 'text', name: p.text.split('\n')[0].slice(0, 40) || 'Text', params: p, color,
    paths: textPaths({ ...p, text: fillVars(p.text, vars) }), t: { x: at.x ?? CANVAS.width / 2, y: at.y ?? CANVAS.height / 2, s: 1, r: 0, fx: false },
  };
}

export function regenerateText(obj, params, vars = {}) {
  obj.params = normalizeTextParams({ ...obj.params, ...params });
  obj.paths = textPaths({ ...obj.params, text: fillVars(obj.params.text, vars) });
  return obj;
}

/** Freihand- oder importierte Pfade (in Zeichenflächen-Koordinaten) als Objekt. */
export function pathsObject(paths, { name, color, type = 'drawing' }) {
  const c = centerPaths(paths);
  return { id: newId(), type, name, color, paths: c.paths, t: { x: c.cx, y: c.cy, s: 1, r: 0, fx: false } };
}

export function cloneObject(obj, dx = 0, dy = 0) {
  const o = JSON.parse(JSON.stringify(obj));
  o.id = newId(); o.t.x += dx; o.t.y += dy;
  return o;
}

/** Ordnet importierte Farben der Palette zu (gleicher Wert oder sehr ähnlich), sonst neue Farbe. */
export function matchColor(doc, hex, name) {
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [r, g, b] = rgb(hex);
  let best = null; let bd = Infinity;
  for (const c of doc.colors) {
    const [r2, g2, b2] = rgb(c.hex); const d = Math.hypot(r - r2, g - g2, b - b2);
    if (d < bd) { bd = d; best = c; }
  }
  // Grosszügig zuordnen: Reines Schwarz, Rot, Blau, Grün sollen die vorhandenen Stifte treffen
  if (best && (bd < 110 || (name && best.name === name))) return best.id;
  const id = newId('c');
  doc.colors.push({ id, name: name || `Farbe ${doc.colors.length + 1}`, hex });
  return id;
}

// ---------- Projektdatei ----------

export function serializeProject(doc) {
  const round = (v) => Math.round(v * 100) / 100;
  const clean = {
    format: PROJECT_FORMAT, version: PROJECT_VERSION, name: doc.name || 'Ei', canvas: doc.canvas,
    colors: doc.colors, egg: doc.egg ? normalizeEgg(doc.egg) : undefined,
    objects: doc.objects.map((o) => ({
      ...o,
      // Muster und Texte werden aus den Parametern neu erzeugt; nur die übrigen Objekte brauchen Pfade
      paths: o.type === 'pattern' || o.type === 'text' ? undefined : o.paths.map((p) => p.map((q) => [round(q.x), round(q.y)])),
    })),
    savedAt: new Date().toISOString(),
  };
  return JSON.stringify(clean, null, 1);
}

export function parseProject(text) {
  let raw;
  try { raw = JSON.parse(text); } catch { throw new Error('Die Projektdatei ist kein gültiges JSON.'); }
  if (raw?.format !== PROJECT_FORMAT) throw new Error('Das ist keine EggBot-Projektdatei (Format fehlt).');
  if (raw.version > PROJECT_VERSION) throw new Error(`Die Projektdatei hat Version ${raw.version}; diese Seite kennt nur Version ${PROJECT_VERSION}. Bitte Seite neu laden.`);
  const colors = Array.isArray(raw.colors) && raw.colors.length ? raw.colors.filter((c) => c && c.id && /^#[0-9a-f]{6}$/i.test(c.hex)).map((c) => ({ id: String(c.id), name: String(c.name || 'Farbe').slice(0, 40), hex: c.hex.toLowerCase(), ...(c.off ? { off: true } : {}) })) : DEFAULT_COLORS.map((c) => ({ ...c }));
  const ids = new Set(colors.map((c) => c.id));
  const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
  const objects = [];
  for (const o of raw.objects || []) {
    const t = { x: num(o.t?.x, 1600), y: num(o.t?.y, 400), s: Math.max(0.01, num(o.t?.s, 1)), r: num(o.t?.r, 0), fx: !!o.t?.fx };
    const base = { id: newId(), name: String(o.name || 'Objekt').slice(0, 80), color: ids.has(o.color) ? o.color : colors[0].id, t, hidden: !!o.hidden };
    if (o.type === 'pattern') {
      if (!PATTERNS[o.pattern]) continue;
      const { params, paths } = generatePattern(o.pattern, o.params || {});
      objects.push({ ...base, type: 'pattern', pattern: o.pattern, params, paths });
    } else if (o.type === 'text') {
      const params = normalizeTextParams(o.params);
      objects.push({ ...base, type: 'text', params, paths: textPaths(params) });
    } else if (Array.isArray(o.paths)) {
      const paths = o.paths.map((p) => (Array.isArray(p) ? p : []).map((q) => (Array.isArray(q) ? { x: num(q[0], 0), y: num(q[1], 0) } : { x: num(q?.x, 0), y: num(q?.y, 0) }))).filter((p) => p.length > 1);
      if (paths.length) objects.push({ ...base, type: o.type === 'svg' ? 'svg' : 'drawing', paths });
    }
  }
  return { format: PROJECT_FORMAT, version: PROJECT_VERSION, name: String(raw.name || 'Ei').slice(0, 80), canvas: { ...CANVAS }, colors, objects, egg: normalizeEgg(raw.egg || EGG_DEFAULT) };
}

// ---------- SVG-Export ----------

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const f = (v) => (Math.round(v * 100) / 100).toString();

/** SVG im EggBot-Format (3200 × 800), eine Inkscape-Ebene je Farbe, nummeriert in Plotreihenfolge. */
export function exportSvg(doc) {
  const { width, height } = doc.canvas || CANVAS;
  const layers = [];
  let n = 0;
  for (const color of doc.colors) {
    const objs = doc.objects.filter((o) => o.color === color.id && !o.hidden);
    if (!objs.length) continue;
    n++;
    const paths = objs.flatMap((o) => worldPaths(o).map((p) => `    <path d="M${p.map((q) => `${f(q.x)},${f(q.y)}`).join('L')}"/>`));
    layers.push(`  <g inkscape:groupmode="layer" inkscape:label="${n} ${esc(color.name)}" id="ebene-${n}" fill="none" stroke="${color.hex}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">\n${paths.join('\n')}\n  </g>`);
  }
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <title>${esc(doc.name || 'EggBot-Entwurf')}</title>
${layers.join('\n')}
</svg>
`;
}

/** Sicherer Dateiname aus dem Projektnamen. */
export function fileBase(name) {
  return (String(name || 'ei').normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-').toLowerCase() || 'ei').slice(0, 60);
}
