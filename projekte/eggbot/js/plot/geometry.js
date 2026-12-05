// 2D-Affinmatrizen und Kurvenzerlegung. Matrix-Notation wie in SVG: [a b c d e f]
//   x' = a*x + c*y + e,  y' = b*x + d*y + f

export const IDENTITY = Object.freeze([1, 0, 0, 1, 0, 0]);

export function multiply(m, n) {
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}

export function apply(m, x, y) {
  return { x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] };
}

/** Mittlerer Skalierungsfaktor (für Toleranzen in lokalen Koordinaten). */
export function scaleOf(m) {
  return Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) || 1;
}

const DEG = Math.PI / 180;

/** Parst das SVG-Attribut transform="...". Unbekanntes wird ignoriert. */
export function parseTransform(str) {
  let m = [...IDENTITY];
  if (!str) return m;
  const re = /(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/g;
  let hit;
  while ((hit = re.exec(str))) {
    const v = (hit[2].match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g) || []).map(Number);
    let t = IDENTITY;
    switch (hit[1]) {
      case 'matrix': if (v.length === 6) t = v; break;
      case 'translate': t = [1, 0, 0, 1, v[0] || 0, v[1] || 0]; break;
      case 'scale': t = [v[0] ?? 1, 0, 0, v.length > 1 ? v[1] : (v[0] ?? 1), 0, 0]; break;
      case 'rotate': {
        const a = (v[0] || 0) * DEG; const cos = Math.cos(a); const sin = Math.sin(a);
        const r = [cos, sin, -sin, cos, 0, 0];
        if (v.length >= 3) t = multiply(multiply([1, 0, 0, 1, v[1], v[2]], r), [1, 0, 0, 1, -v[1], -v[2]]);
        else t = r;
        break;
      }
      case 'skewX': t = [1, 0, Math.tan((v[0] || 0) * DEG), 1, 0, 0]; break;
      case 'skewY': t = [1, Math.tan((v[0] || 0) * DEG), 0, 1, 0, 0]; break;
    }
    m = multiply(m, t);
  }
  return m;
}

/**
 * Kubische Bézierkurve adaptiv zerlegen (de Casteljau), Endpunkt wird angehängt, Startpunkt nicht.
 * @param {number} tol maximale Abweichung in denselben Einheiten wie die Punkte
 */
export function flattenCubic(p0, p1, p2, p3, tol, out, depth = 0) {
  const dx = p3.x - p0.x; const dy = p3.y - p0.y;
  const len = Math.hypot(dx, dy);
  let d1; let d2;
  if (len < 1e-9) {
    d1 = Math.hypot(p1.x - p0.x, p1.y - p0.y);
    d2 = Math.hypot(p2.x - p0.x, p2.y - p0.y);
  } else {
    d1 = Math.abs((p1.x - p0.x) * dy - (p1.y - p0.y) * dx) / len;
    d2 = Math.abs((p2.x - p0.x) * dy - (p2.y - p0.y) * dx) / len;
  }
  // Abstand der Kontrollpunkte von der Sehne begrenzt die Abweichung der Kurve (Faktor 3/4).
  if (depth >= 18 || 0.75 * Math.max(d1, d2) <= tol) { out.push({ x: p3.x, y: p3.y }); return; }
  const m = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const a = m(p0, p1); const b = m(p1, p2); const c = m(p2, p3);
  const ab = m(a, b); const bc = m(b, c); const mid = m(ab, bc);
  flattenCubic(p0, a, ab, mid, tol, out, depth + 1);
  flattenCubic(mid, bc, c, p3, tol, out, depth + 1);
}

export function flattenQuadratic(p0, p1, p2, tol, out) {
  const c1 = { x: p0.x + (2 / 3) * (p1.x - p0.x), y: p0.y + (2 / 3) * (p1.y - p0.y) };
  const c2 = { x: p2.x + (2 / 3) * (p1.x - p2.x), y: p2.y + (2 / 3) * (p1.y - p2.y) };
  flattenCubic(p0, c1, c2, p2, tol, out);
}

/**
 * Elliptischer Bogen nach SVG 1.1, Anhang F.6.5/F.6.6 (Endpunkt- → Mittelpunktparametrisierung).
 * Hängt Punkte bis einschliesslich Endpunkt an.
 */
export function flattenArc(x1, y1, rx, ry, angleDeg, largeArc, sweep, x2, y2, tol, out) {
  if (x1 === x2 && y1 === y2) return;
  rx = Math.abs(rx); ry = Math.abs(ry);
  if (rx < 1e-12 || ry < 1e-12) { out.push({ x: x2, y: y2 }); return; }
  const phi = angleDeg * DEG; const cos = Math.cos(phi); const sin = Math.sin(phi);
  const hx = (x1 - x2) / 2; const hy = (y1 - y2) / 2;
  const xp = cos * hx + sin * hy; const yp = -sin * hx + cos * hy;
  const lambda = (xp * xp) / (rx * rx) + (yp * yp) / (ry * ry);
  if (lambda > 1) { const s = Math.sqrt(lambda); rx *= s; ry *= s; }
  const num = rx * rx * ry * ry - rx * rx * yp * yp - ry * ry * xp * xp;
  const den = rx * rx * yp * yp + ry * ry * xp * xp;
  let coef = den === 0 ? 0 : Math.sqrt(Math.max(0, num / den));
  if (!!largeArc === !!sweep) coef = -coef;
  const cxp = (coef * rx * yp) / ry; const cyp = (-coef * ry * xp) / rx;
  const cx = cos * cxp - sin * cyp + (x1 + x2) / 2;
  const cy = sin * cxp + cos * cyp + (y1 + y2) / 2;
  const angle = (ux, uy, vx, vy) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
  const t1 = angle(1, 0, (xp - cxp) / rx, (yp - cyp) / ry);
  let dt = angle((xp - cxp) / rx, (yp - cyp) / ry, (-xp - cxp) / rx, (-yp - cyp) / ry);
  if (!sweep && dt > 0) dt -= 2 * Math.PI;
  else if (sweep && dt < 0) dt += 2 * Math.PI;
  const r = Math.max(rx, ry);
  const stepAngle = r > tol ? 2 * Math.acos(Math.max(-1, 1 - tol / r)) : Math.PI / 2;
  const n = Math.min(2048, Math.max(2, Math.ceil(Math.abs(dt) / Math.max(stepAngle, 1e-3))));
  for (let i = 1; i <= n; i++) {
    const t = t1 + (dt * i) / n;
    const ex = rx * Math.cos(t); const ey = ry * Math.sin(t);
    out.push(i === n ? { x: x2, y: y2 } : { x: cos * ex - sin * ey + cx, y: sin * ex + cos * ey + cy });
  }
}
