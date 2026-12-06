// Form des bemalten Objekts (Ei, Ball) und was daraus folgt:
// – Umfang an jeder Bildhöhe (zum Ausgleich der Verzerrung zu den Spitzen hin),
// – Millimeter je Zeichenflächen-Einheit (Stiftbreite, Kalibrier-Testband),
// – Punkte auf der Oberfläche für die 3D-Ansicht.
// Zeichenfläche: x 0…3200 = eine Umdrehung, y 0…800 = Stiftbereich zwischen den Bildrändern.

import { CANVAS } from '../plot/svg.js';

export const EGG_PRESETS = Object.freeze({
  'huhn-m': { name: 'Hühnerei M', length: 57, width: 43, point: 0.18 },
  'huhn-l': { name: 'Hühnerei L', length: 61, width: 45, point: 0.18 },
  'huhn-xl': { name: 'Hühnerei XL', length: 64, width: 47, point: 0.18 },
  wachtel: { name: 'Wachtelei', length: 34, width: 26, point: 0.14 },
  ente: { name: 'Entenei', length: 65, width: 47, point: 0.16 },
  gans: { name: 'Gänseei', length: 85, width: 58, point: 0.15 },
  'styropor-60': { name: 'Styroporei 6 cm', length: 60, width: 44, point: 0.2 },
  'styropor-80': { name: 'Styroporei 8 cm', length: 80, width: 58, point: 0.2 },
  pingpong: { name: 'Tischtennisball', length: 40, width: 40, point: 0 },
});

export const EGG_DEFAULT = Object.freeze({
  preset: 'huhn-m', length: 57, width: 43, point: 0.18,
  pointTop: true,       // spitze Seite oben im Bild
  coverage: 0.75,       // Anteil der Eilänge zwischen oberem und unterem Bildrand
  compensate: false,    // Verzerrung zu den Spitzen hin ausgleichen
  penWidth: 0.5,        // Strichbreite des Stifts in mm
});

/** Gültige Ei-Angaben aus beliebiger Eingabe (Projektdatei, Profil). */
export function normalizeEgg(e = {}) {
  const n = (v, d, lo, hi) => (Number.isFinite(Number(v)) ? Math.min(hi, Math.max(lo, Number(v))) : d);
  return {
    preset: EGG_PRESETS[e.preset] ? e.preset : 'eigen',
    length: n(e.length, EGG_DEFAULT.length, 10, 200),
    width: n(e.width, EGG_DEFAULT.width, 10, 200),
    point: n(e.point, EGG_DEFAULT.point, 0, 0.45),
    pointTop: e.pointTop === undefined ? EGG_DEFAULT.pointTop : !!e.pointTop,
    coverage: n(e.coverage, EGG_DEFAULT.coverage, 0.2, 0.98),
    compensate: !!e.compensate,
    penWidth: n(e.penWidth, EGG_DEFAULT.penWidth, 0.1, 3),
  };
}

/**
 * Halber Durchmesser bei der Achsposition u (−1 = obere Spitze, +1 = untere Spitze), in mm.
 * Eiform: Ellipse, zur spitzen Seite hin verjüngt (point = 0: symmetrisch, z. B. Ball).
 */
export function radiusAt(egg, u) {
  const e = normalizeEgg(egg);
  const s = e.pointTop ? -1 : 1; // spitze Seite: u = −1 (oben) oder +1 (unten)
  const base = Math.sqrt(Math.max(0, 1 - u * u));
  const taper = 1 + e.point * s * u * -1; // kleiner auf der spitzen Seite
  // Maximum der Kurve auf width/2 normieren
  let m = 0; for (let i = -50; i <= 50; i++) { const v = i / 50; m = Math.max(m, Math.sqrt(1 - v * v) * (1 - e.point * s * v)); }
  return ((e.width / 2) * base * taper) / (m || 1);
}

/** Achsposition u (−1…1) für eine Bildhöhe y der Zeichenfläche. */
export function axialAt(egg, y, H = CANVAS.height) {
  const e = normalizeEgg(egg);
  return ((Math.min(H, Math.max(0, y)) / H) * 2 - 1) * e.coverage;
}

/** Grösster Radius (mm) – an dieser Höhe ist eine Zeichenflächen-Einheit am breitesten. */
export function maxRadius(egg) {
  let m = 0; for (let i = -60; i <= 60; i++) m = Math.max(m, radiusAt(egg, i / 60));
  return m;
}

/** Verhältnis Umfang an Höhe y zum grössten Umfang (1 = Äquator, < 1 Richtung Spitzen). */
export function girthRatio(egg, y, H = CANVAS.height) {
  return radiusAt(egg, axialAt(egg, y, H)) / maxRadius(egg);
}

/** Millimeter je Zeichenflächen-Einheit in x-Richtung an der dicksten Stelle. */
export function mmPerUnit(egg, W = CANVAS.width) {
  return (2 * Math.PI * maxRadius(egg)) / W;
}

/** Umfang (mm) an einer Bildhöhe y. */
export function girthAt(egg, y, H = CANVAS.height) {
  return 2 * Math.PI * radiusAt(egg, axialAt(egg, y, H));
}

/**
 * Pfade so verbreitern, dass sie auf dem Ei die entworfenen Proportionen behalten:
 * Zu den Spitzen hin ist der Umfang kleiner, also müssen dort mehr Schritte je mm gefahren werden.
 * Gestreckt wird um die waagrechte Mitte des Objekts (cx), höchstens auf das Dreifache.
 */
export function compensatePaths(paths, egg, cx, H = CANVAS.height) {
  return paths.map((p) => densify(p, 12).map((q) => {
    const f = Math.min(3, 1 / Math.max(0.2, girthRatio(egg, q.y, H)));
    return { x: cx + (q.x - cx) * f, y: q.y };
  }));
}

/** Lange Segmente unterteilen, damit eine nichtlineare Abbildung sie richtig biegt. */
export function densify(path, step) {
  const out = [path[0]];
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]; const b = path[i]; const d = Math.hypot(b.x - a.x, b.y - a.y);
    const n = Math.ceil(d / step);
    for (let k = 1; k < n; k++) out.push({ x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n });
    out.push(b);
  }
  return out;
}

/**
 * Punkt der Zeichenfläche → 3D-Punkt auf der Eioberfläche (mm), Achse senkrecht (z nach oben).
 * @param {number} turn Drehung des Eis in Grad (für die Ansicht)
 */
export function surfacePoint(egg, x, y, turn = 0, W = CANVAS.width, H = CANVAS.height) {
  const e = normalizeEgg(egg);
  const u = axialAt(e, y, H); const r = radiusAt(e, u);
  const a = (x / W) * 2 * Math.PI + (turn * Math.PI) / 180;
  return { x: r * Math.sin(a), y: r * Math.cos(a), z: -u * (e.length / 2) };
}
