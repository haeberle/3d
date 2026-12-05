// Aufbereitung der Polylinien vor dem Plotten – gleiche Schritte und Standardwerte wie bisher
// im Go-Backend: (1) Pfade mit nahen Endpunkten verbinden (Toleranz 1.0), (2) Punkte reduzieren
// (Ramer-Douglas-Peucker, 0.5), (3) sehr kurze Pfade verwerfen (< 1.0), (4) Reihenfolge per
// nächstem Nachbarn wählen, um Leerfahrten mit angehobenem Stift zu verkürzen.

export const OPTIMIZE_DEFAULTS = Object.freeze({ mergeTolerance: 1.0, simplifyEpsilon: 0.5, minLength: 1.0 });

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const first = (p) => p[0];
const last = (p) => p[p.length - 1];

export function polylineLength(p) {
  let s = 0; for (let i = 1; i < p.length; i++) s += dist(p[i - 1], p[i]); return s;
}

/** Endpunkt-Index mit Raster, damit auch grosse Dateien schnell bleiben. */
class EndpointGrid {
  constructor(cell) { this.cell = Math.max(cell, 1e-6); this.map = new Map(); }
  key(ix, iy) { return ix + ':' + iy; }
  add(pt, ref) {
    const k = this.key(Math.floor(pt.x / this.cell), Math.floor(pt.y / this.cell));
    let a = this.map.get(k); if (!a) this.map.set(k, (a = [])); a.push(ref);
  }
  near(pt) {
    const cx = Math.floor(pt.x / this.cell); const cy = Math.floor(pt.y / this.cell); const out = [];
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) { const a = this.map.get(this.key(cx + dx, cy + dy)); if (a) out.push(...a); }
    return out;
  }
}

/** Verbindet Pfade, deren Enden näher als `tolerance` beieinander liegen (vorne und hinten, ggf. umgedreht). */
export function mergePaths(paths, tolerance) {
  if (paths.length < 2 || tolerance <= 0) return paths.map((p) => p.slice());
  const used = new Uint8Array(paths.length);
  const grid = new EndpointGrid(tolerance);
  paths.forEach((p, i) => { grid.add(first(p), { i, end: false }); grid.add(last(p), { i, end: true }); });
  const best = (pt) => {
    let b = null; let bd = tolerance;
    for (const r of grid.near(pt)) {
      if (used[r.i]) continue;
      const d = dist(pt, r.end ? last(paths[r.i]) : first(paths[r.i]));
      if (d < bd || (d === bd && b && r.i < b.i)) { bd = d; b = r; }
    }
    return b;
  };
  const result = [];
  for (let seed = 0; seed < paths.length; seed++) {
    if (used[seed]) continue;
    used[seed] = 1;
    let chain = paths[seed].slice();
    for (let grown = true; grown;) {
      grown = false;
      const a = best(last(chain));
      if (a) { used[a.i] = 1; const p = a.end ? paths[a.i].slice().reverse() : paths[a.i]; chain = chain.concat(p.slice(1)); grown = true; continue; }
      const b = best(first(chain));
      if (b) { used[b.i] = 1; const p = b.end ? paths[b.i] : paths[b.i].slice().reverse(); chain = p.concat(chain.slice(1)); grown = true; }
    }
    if (chain.length > 1) result.push(chain);
  }
  return result;
}

function segDist(p, a, b) {
  const dx = b.x - a.x; const dy = b.y - a.y; const l2 = dx * dx + dy * dy;
  if (l2 === 0) return dist(p, a);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** Ramer-Douglas-Peucker, iterativ (keine Rekursionstiefe-Probleme bei langen Pfaden). */
export function simplify(p, epsilon) {
  if (p.length <= 2 || epsilon <= 0) return p.slice();
  const keep = new Uint8Array(p.length); keep[0] = 1; keep[p.length - 1] = 1;
  const stack = [[0, p.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop();
    let max = -1; let idx = -1;
    for (let i = s + 1; i < e; i++) { const d = segDist(p[i], p[s], p[e]); if (d > max) { max = d; idx = i; } }
    if (idx >= 0 && max > epsilon) { keep[idx] = 1; stack.push([s, idx], [idx, e]); }
  }
  return p.filter((_, i) => keep[i]);
}

/** Nächster-Nachbar-Reihenfolge ab `start`; Pfade werden umgedreht, wenn ihr Ende näher liegt. */
export function reorder(paths, start = { x: 0, y: 0 }) {
  const left = paths.slice(); const out = []; let cur = start;
  while (left.length) {
    let bi = 0; let bd = Infinity; let rev = false;
    for (let i = 0; i < left.length; i++) {
      const ds = dist(cur, first(left[i])); if (ds < bd) { bd = ds; bi = i; rev = false; }
      const de = dist(cur, last(left[i])); if (de < bd) { bd = de; bi = i; rev = true; }
    }
    const [p] = left.splice(bi, 1);
    const q = rev ? p.slice().reverse() : p;
    out.push(q); cur = last(q);
  }
  return out;
}

export function optimizePaths(paths, opts = {}, start) {
  const o = { ...OPTIMIZE_DEFAULTS, ...opts };
  let ps = paths.filter((p) => p.length > 1);
  ps = mergePaths(ps, o.mergeTolerance);
  ps = ps.map((p) => simplify(p, o.simplifyEpsilon));
  ps = ps.filter((p) => polylineLength(p) >= o.minLength);
  return reorder(ps, start);
}
