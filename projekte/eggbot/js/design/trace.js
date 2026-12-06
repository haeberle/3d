// Bilder in Stiftlinien umwandeln (ohne DOM, damit auch in Tests nutzbar).
// Modi:
//  – logo:   Umriss der dunklen Flächen (Marching Squares), wahlweise mit Schraffur gefüllt
//  – linien: Mittellinie von Strichzeichnungen (Ausdünnen nach Zhang-Suen, dann Linien verfolgen)
//  – foto:   Schraffur in Tonstufen; dunkle Stellen bekommen mehr, sich kreuzende Linien
// Farberkennung: k-Means über die Bildfarben, je Farbe eine Maske und ein Stift.

import { simplify } from '../plot/optimize.js';

export const TRACE_DEFAULTS = Object.freeze({
  mode: 'logo', fill: 'umriss', threshold: 0.5, brightness: 0, invert: false,
  tones: 4, hatch: 4, despeckle: 6, smooth: 1, colors: 0,
});

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Helligkeit 0 (schwarz) … 1 (weiss), Transparenz gilt als weiss. */
export function grayOf(img, brightness = 0) {
  const { width: w, height: h, data } = img; const out = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const a = data[i * 4 + 3] / 255;
    const v = (0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2]) / 255;
    out[i] = clamp01(v * a + (1 - a) + brightness);
  }
  return out;
}

// ---------- Masken ----------

/** Zusammenhängende Flecken (4er-Nachbarschaft) kleiner als minArea entfernen, ebenso kleine Löcher füllen. */
export function despeckle(mask, w, h, minArea) {
  if (minArea <= 1) return mask;
  const out = mask.slice();
  const seen = new Uint8Array(w * h); const stack = new Int32Array(w * h);
  for (const target of [1, 0]) {
    seen.fill(0);
    for (let s = 0; s < w * h; s++) {
      if (seen[s] || out[s] !== target) continue;
      let n = 0; let sp = 0; const comp = []; let border = false;
      stack[sp++] = s; seen[s] = 1;
      while (sp) {
        const p = stack[--sp]; comp.push(p); n++;
        const x = p % w; const y = (p / w) | 0;
        if (x === 0 || y === 0 || x === w - 1 || y === h - 1) border = true;
        const nb = [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1];
        for (const q of nb) if (q >= 0 && !seen[q] && out[q] === target) { seen[q] = 1; stack[sp++] = q; }
      }
      // Flecken entfernen; Löcher nur füllen, wenn sie nicht am Rand liegen (Hintergrund)
      if (n < minArea && (target === 1 || !border)) for (const p of comp) out[p] = 1 - target;
    }
  }
  return out;
}

// ---------- Umrisse (Marching Squares) ----------

/** Geschlossene Umrisse der Maske in Pixelkoordinaten (Pixelmitte = ganzzahlig). */
export function contours(mask, w, h) {
  const at = (x, y) => (x >= 0 && y >= 0 && x < w && y < h ? mask[y * w + x] : 0);
  const segs = [];
  for (let y = -1; y < h; y++) {
    for (let x = -1; x < w; x++) {
      const c = (at(x, y) << 3) | (at(x + 1, y) << 2) | (at(x + 1, y + 1) << 1) | at(x, y + 1);
      if (c === 0 || c === 15) continue;
      const T = [x + 0.5, y]; const R = [x + 1, y + 0.5]; const B = [x + 0.5, y + 1]; const L = [x, y + 0.5];
      const table = {
        1: [[L, B]], 2: [[B, R]], 3: [[L, R]], 4: [[T, R]], 5: [[L, T], [B, R]], 6: [[T, B]], 7: [[L, T]],
        8: [[L, T]], 9: [[T, B]], 10: [[T, R], [L, B]], 11: [[T, R]], 12: [[L, R]], 13: [[B, R]], 14: [[L, B]],
      };
      for (const s of table[c]) segs.push(s);
    }
  }
  return joinSegments(segs);
}

/** Segmente mit gemeinsamen Endpunkten zu Polylinien verbinden. */
export function joinSegments(segs) {
  const key = (p) => `${p[0] * 2},${p[1] * 2}`;
  const adj = new Map();
  segs.forEach((s, i) => { for (const p of s) { const k = key(p); if (!adj.has(k)) adj.set(k, []); adj.get(k).push(i); } });
  const used = new Uint8Array(segs.length); const out = [];
  const walk = (i, from) => {
    const line = [from];
    let cur = i; let pt = from;
    while (cur >= 0 && !used[cur]) {
      used[cur] = 1;
      const s = segs[cur]; const next = key(s[0]) === key(pt) ? s[1] : s[0];
      line.push(next); pt = next;
      cur = (adj.get(key(next)) || []).find((j) => !used[j]) ?? -1;
    }
    return line;
  };
  // zuerst offene Enden (Grad 1), dann geschlossene Schleifen
  for (const [k, list] of adj) {
    if (list.length !== 1 || used[list[0]]) continue;
    const s = segs[list[0]]; const start = key(s[0]) === k ? s[0] : s[1];
    out.push(walk(list[0], start));
  }
  for (let i = 0; i < segs.length; i++) if (!used[i]) out.push(walk(i, segs[i][0]));
  return out.map((l) => l.map(([x, y]) => ({ x, y }))).filter((l) => l.length > 2);
}

// ---------- Schraffur ----------

/** Parallele Linien im Abstand `spacing` unter dem Winkel `angleDeg`, nur innerhalb der Maske. */
export function hatchMask(mask, w, h, angleDeg, spacing) {
  const a = (angleDeg * Math.PI) / 180; const dx = Math.cos(a); const dy = Math.sin(a);
  const nx = -dy; const ny = dx; // Normale: Abstand der Linien
  const diag = Math.hypot(w, h); const cx = w / 2; const cy = h / 2;
  const out = [];
  let row = 0;
  for (let off = -diag / 2; off <= diag / 2; off += spacing, row++) {
    const runs = []; let cur = null;
    for (let t = -diag / 2; t <= diag / 2; t += 0.5) {
      const x = cx + nx * off + dx * t; const y = cy + ny * off + dy * t;
      const ix = Math.round(x); const iy = Math.round(y);
      const inside = ix >= 0 && iy >= 0 && ix < w && iy < h && mask[iy * w + ix];
      if (inside) { if (!cur) cur = [{ x, y }, { x, y }]; else cur[1] = { x, y }; } else if (cur) { runs.push(cur); cur = null; }
    }
    if (cur) runs.push(cur);
    for (const r of runs) if (Math.hypot(r[1].x - r[0].x, r[1].y - r[0].y) >= 1) out.push(row % 2 ? [r[1], r[0]] : r);
  }
  return out;
}

// ---------- Mittellinien (Zhang-Suen) ----------

export function thin(mask, w, h) {
  const m = mask.slice(); let changed = true;
  const P = (x, y) => (x >= 0 && y >= 0 && x < w && y < h ? m[y * w + x] : 0);
  while (changed) {
    changed = false;
    for (const pass of [0, 1]) {
      const del = [];
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        if (!m[y * w + x]) continue;
        const p2 = P(x, y - 1); const p3 = P(x + 1, y - 1); const p4 = P(x + 1, y); const p5 = P(x + 1, y + 1);
        const p6 = P(x, y + 1); const p7 = P(x - 1, y + 1); const p8 = P(x - 1, y); const p9 = P(x - 1, y - 1);
        const B = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9;
        if (B < 2 || B > 6) continue;
        const seq = [p2, p3, p4, p5, p6, p7, p8, p9, p2];
        let A = 0; for (let i = 0; i < 8; i++) if (!seq[i] && seq[i + 1]) A++;
        if (A !== 1) continue;
        if (pass === 0 ? (p2 * p4 * p6 || p4 * p6 * p8) : (p2 * p4 * p8 || p2 * p6 * p8)) continue;
        del.push(y * w + x);
      }
      if (del.length) { changed = true; for (const i of del) m[i] = 0; }
    }
  }
  return m;
}

/** Ein Pixel breites Skelett in Polylinien zerlegen. */
export function traceSkeleton(sk, w, h) {
  const nbrs = (i) => {
    const x = i % w; const y = (i / w) | 0; const out = [];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const X = x + dx; const Y = y + dy;
      if (X >= 0 && Y >= 0 && X < w && Y < h && sk[Y * w + X]) out.push(Y * w + X);
    }
    return out;
  };
  const edge = (a, b) => (a < b ? a * w * h + b : b * w * h + a);
  const usedE = new Set(); const out = [];
  const walk = (start, next) => {
    const line = [start]; let prev = start; let cur = next;
    usedE.add(edge(prev, cur));
    while (true) {
      line.push(cur);
      const n = nbrs(cur);
      if (n.length !== 2) break; // Ende oder Verzweigung
      const nx = n[0] === prev ? n[1] : n[0];
      if (usedE.has(edge(cur, nx))) break;
      usedE.add(edge(cur, nx)); prev = cur; cur = nx;
    }
    return line;
  };
  const pts = []; for (let i = 0; i < w * h; i++) if (sk[i]) pts.push(i);
  for (const i of pts) { const n = nbrs(i); if (n.length !== 2) for (const j of n) if (!usedE.has(edge(i, j))) out.push(walk(i, j)); }
  for (const i of pts) for (const j of nbrs(i)) if (!usedE.has(edge(i, j))) out.push(walk(i, j));
  return out.map((l) => l.map((i) => ({ x: i % w, y: (i / w) | 0 }))).filter((l) => l.length >= 3);
}

// ---------- Glätten ----------

export function chaikin(path, iterations) {
  let p = path;
  const closed = p.length > 3 && Math.hypot(p[0].x - p.at(-1).x, p[0].y - p.at(-1).y) < 0.01;
  for (let k = 0; k < iterations; k++) {
    const q = closed ? [] : [p[0]];
    for (let i = 0; i < p.length - 1; i++) {
      const a = p[i]; const b = p[i + 1];
      q.push({ x: 0.75 * a.x + 0.25 * b.x, y: 0.75 * a.y + 0.25 * b.y }, { x: 0.25 * a.x + 0.75 * b.x, y: 0.25 * a.y + 0.75 * b.y });
    }
    if (closed) q.push(q[0]); else q.push(p.at(-1));
    p = q;
  }
  return p;
}

const tidy = (paths, smooth) => paths.map((p) => simplify(chaikin(p, smooth), 0.35 + smooth * 0.15)).filter((p) => p.length > 1);

// ---------- Farben ----------

/** k-Means über die nicht weissen Pixel. @returns {{centers: number[][], label: Int16Array}} (-1 = Hintergrund) */
export function clusterColors(img, k, bgLevel = 0.9) {
  const { width: w, height: h, data } = img; const n = w * h;
  const label = new Int16Array(n).fill(-1); const idx = [];
  for (let i = 0; i < n; i++) {
    const a = data[i * 4 + 3] / 255; if (a < 0.5) continue;
    const v = (0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2]) / 255;
    if (v < bgLevel) idx.push(i);
  }
  if (!idx.length) return { centers: [], label };
  // Startwerte: gleichmässig über die nach Helligkeit sortierten Pixel
  const lum = (i) => data[i * 4] * 0.299 + data[i * 4 + 1] * 0.587 + data[i * 4 + 2] * 0.114;
  const sorted = idx.slice().sort((a, b) => lum(a) - lum(b));
  let centers = Array.from({ length: k }, (_, j) => { const i = sorted[Math.floor(((j + 0.5) / k) * sorted.length)]; return [data[i * 4], data[i * 4 + 1], data[i * 4 + 2]]; });
  for (let it = 0; it < 12; it++) {
    const sum = centers.map(() => [0, 0, 0, 0]);
    for (const i of idx) {
      const r = data[i * 4]; const g = data[i * 4 + 1]; const b = data[i * 4 + 2];
      let best = 0; let bd = Infinity;
      centers.forEach((c, j) => { const d = (r - c[0]) ** 2 + (g - c[1]) ** 2 + (b - c[2]) ** 2; if (d < bd) { bd = d; best = j; } });
      label[i] = best; const s = sum[best]; s[0] += r; s[1] += g; s[2] += b; s[3]++;
    }
    centers = sum.map((s, j) => (s[3] ? [s[0] / s[3], s[1] / s[3], s[2] / s[3]] : centers[j]));
  }
  return { centers, label };
}

const hex = (c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');

// ---------- Gesamtablauf ----------

/** Pfade für eine Maske je nach Modus. */
function pathsForMask(mask, w, h, o, darkness) {
  const m = despeckle(mask, w, h, o.despeckle);
  const sp = Math.max(1.5, o.hatch);
  if (o.mode === 'linien') return tidy(traceSkeleton(thin(m, w, h), w, h), o.smooth);
  if (o.mode === 'foto' && darkness) {
    // Tonstufen: je dunkler, desto mehr Schraffurrichtungen übereinander
    const angles = [45, 135, 0, 90, 22.5, 112.5];
    const out = [];
    for (let i = 1; i < o.tones; i++) {
      const lvl = i / o.tones;
      const layer = new Uint8Array(w * h);
      for (let p = 0; p < w * h; p++) layer[p] = m[p] && darkness[p] > lvl ? 1 : 0;
      out.push(...hatchMask(despeckle(layer, w, h, o.despeckle), w, h, angles[(i - 1) % angles.length], sp));
    }
    return out;
  }
  const out = [];
  if (o.mode === 'foto' || o.fill !== 'umriss') out.push(...hatchMask(m, w, h, o.mode === 'foto' ? 45 : 0, sp));
  if (o.mode === 'logo' && o.fill !== 'flaeche') out.push(...tidy(contours(m, w, h), o.smooth));
  return out;
}

/**
 * @param {{width:number,height:number,data:Uint8ClampedArray}} img bereits auf Arbeitsgrösse verkleinert
 * @param {object} opts siehe TRACE_DEFAULTS
 * @returns {{groups: {hex:string, paths:{x:number,y:number}[][]}[], width:number, height:number}}
 */
export function traceImage(img, opts = {}) {
  const o = { ...TRACE_DEFAULTS, ...opts };
  const { width: w, height: h } = img;
  const gray = grayOf(img, o.brightness);
  const darkness = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) darkness[i] = o.invert ? gray[i] : 1 - gray[i];
  const groups = [];
  if (o.colors >= 2) {
    const { centers, label } = clusterColors(img, o.colors, 1 - (1 - o.threshold) * 0.25);
    centers.forEach((c, j) => {
      const mask = new Uint8Array(w * h);
      for (let i = 0; i < w * h; i++) mask[i] = label[i] === j ? 1 : 0;
      const paths = pathsForMask(mask, w, h, o, null);
      if (paths.length) groups.push({ hex: hex(c), paths });
    });
  } else {
    const mask = new Uint8Array(w * h);
    // Foto: alles ausser fast Weiss gehört zum Bild; die Tonstufen entscheiden über die Dichte
    const cut = o.mode === 'foto' ? Math.min(0.95, o.threshold * 0.4) : 1 - o.threshold;
    for (let i = 0; i < w * h; i++) mask[i] = darkness[i] > cut ? 1 : 0;
    const paths = pathsForMask(mask, w, h, o, darkness);
    if (paths.length) groups.push({ hex: '#1f2a2e', paths });
  }
  return { groups, width: w, height: h };
}
