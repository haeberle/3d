// Eigene Mustergeneratoren für den EggBot (keine fremden Vorlagen).
// Angelehnt an traditionelle Ostereier-Motive: Wolfszähne, Wellen, Bienenwaben, Rosetten,
// Sterne, aufgehende Sonne, Ranken, Lebensbaum. Bänder laufen nahtlos einmal rund ums Ei
// (volle Zeichenflächenbreite 3200). Alle Pfade sind lokal um (0,0) zentriert.

export const BAND_WIDTH = 3200;
const TAU = Math.PI * 2;

const P = (x, y) => ({ x, y });
function circle(cx, cy, r, n = Math.max(24, Math.round(r / 3))) {
  const pts = [];
  for (let i = 0; i <= n; i++) { const a = (i / n) * TAU; pts.push(P(cx + r * Math.cos(a), cy + r * Math.sin(a))); }
  return pts;
}
const line = (x0, y0, x1, y1) => [P(x0, y0), P(x1, y1)];

// ---------- Bänder (umlaufend) ----------

function wolfszaehne({ repeats = 24, height = 120, border = true }) {
  const W = BAND_WIDTH; const h = height / 2; const pts = [];
  for (let i = 0; i <= repeats * 2; i++) pts.push(P(-W / 2 + (i * W) / (repeats * 2), i % 2 ? -h : h));
  const out = [pts];
  if (border) out.push(line(-W / 2, -h, W / 2, -h), line(-W / 2, h, W / 2, h));
  return out;
}

function welle({ repeats = 12, height = 100, lines = 1, gap = 30 }) {
  const W = BAND_WIDTH; const out = [];
  for (let l = 0; l < lines; l++) {
    const off = (l - (lines - 1) / 2) * gap; const pts = [];
    const n = repeats * 24;
    for (let i = 0; i <= n; i++) { const t = i / n; pts.push(P(-W / 2 + t * W, off + (height / 2) * Math.sin(t * repeats * TAU))); }
    out.push(pts);
  }
  return out;
}

function kordel({ repeats = 16, height = 80 }) {
  const W = BAND_WIDTH; const n = repeats * 24; const a = []; const b = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n; const s = Math.sin(t * repeats * TAU) * (height / 2);
    a.push(P(-W / 2 + t * W, s)); b.push(P(-W / 2 + t * W, -s));
  }
  return [a, b];
}

function waben({ cols = 24, rows = 2 }) {
  const W = BAND_WIDTH; const w = W / cols; const r = w / Math.sqrt(3); const out = [];
  const totalH = (rows - 1) * 1.5 * r;
  for (let row = 0; row < rows; row++) {
    const y = row * 1.5 * r - totalH / 2; const shift = row % 2 ? w / 2 : 0;
    for (let c = 0; c < cols; c++) {
      const cx = -W / 2 + c * w + w / 2 + shift; const hex = [];
      for (let k = 0; k <= 6; k++) { const a = TAU * (k / 6) + Math.PI / 6; hex.push(P(cx + r * Math.cos(a), y + r * Math.sin(a))); }
      out.push(hex);
    }
  }
  return out;
}

function maeander({ repeats = 16, height = 110 }) {
  const W = BAND_WIDTH; const w = W / repeats; const h = height; const out = [];
  // Schlüsselform im Einheitsquadrat (y nach unten), beginnt auf der Grundlinie
  const key = [[0, 1], [0, 0], [0.8, 0], [0.8, 0.7], [0.3, 0.7], [0.3, 0.35], [0.55, 0.35]];
  for (let i = 0; i < repeats; i++) out.push(key.map(([u, v]) => P(-W / 2 + i * w + u * w * 0.9 + w * 0.05, -h / 2 + v * h)));
  out.push(line(-W / 2, h / 2, W / 2, h / 2));
  return out;
}

function rauten({ repeats = 16, height = 120, dots = true }) {
  const W = BAND_WIDTH; const h = height / 2; const a = []; const b = [];
  for (let i = 0; i <= repeats * 2; i++) { const x = -W / 2 + (i * W) / (repeats * 2); a.push(P(x, i % 2 ? -h : 0)); b.push(P(x, i % 2 ? h : 0)); }
  const out = [a, b];
  if (dots) for (let i = 0; i < repeats; i++) out.push(circle(-W / 2 + ((i + 0.5) * W) / repeats, 0, h * 0.18, 16));
  return out;
}

function punkte({ count = 24, size = 40, rows = 1 }) {
  const W = BAND_WIDTH; const out = [];
  for (let r = 0; r < rows; r++) {
    const y = (r - (rows - 1) / 2) * size * 1.6; const shift = r % 2 ? W / count / 2 : 0;
    for (let i = 0; i < count; i++) out.push(circle(-W / 2 + ((i + 0.5) * W) / count + shift, y, size / 2, 20));
  }
  return out;
}

function ranke({ repeats = 8, height = 120, leaf = 60 }) {
  const W = BAND_WIDTH; const n = repeats * 32; const stem = [];
  for (let i = 0; i <= n; i++) { const t = i / n; stem.push(P(-W / 2 + t * W, (height / 4) * Math.sin(t * repeats * TAU))); }
  const out = [stem];
  for (let i = 0; i < repeats * 2; i++) {
    const t = (i + 0.25) / (repeats * 2); const x = -W / 2 + t * W; const up = i % 2 === 0;
    const y0 = (height / 4) * Math.sin(t * repeats * TAU); const dir = up ? -1 : 1;
    const tip = P(x + leaf * 0.35, y0 + dir * leaf); const pts = [];
    for (let k = 0; k <= 12; k++) { const s = k / 12; const bulge = Math.sin(s * Math.PI) * leaf * 0.28; pts.push(P(x + (tip.x - x) * s + bulge, y0 + (tip.y - y0) * s)); }
    for (let k = 12; k >= 0; k--) { const s = k / 12; const bulge = Math.sin(s * Math.PI) * leaf * 0.28; pts.push(P(x + (tip.x - x) * s - bulge, y0 + (tip.y - y0) * s)); }
    out.push(pts);
  }
  return out;
}

function schuppen({ cols = 20, rows = 3, size = 80 }) {
  const W = BAND_WIDTH; const w = W / cols; const r = w / 2; const out = [];
  const totalH = (rows - 1) * size * 0.6;
  for (let row = 0; row < rows; row++) {
    const y = row * size * 0.6 - totalH / 2; const shift = row % 2 ? r : 0;
    const pts = [];
    for (let c = 0; c < cols; c++) {
      const cx = -W / 2 + c * w + r + shift;
      for (let k = 0; k <= 16; k++) { const a = Math.PI + (k / 16) * Math.PI; pts.push(P(cx + r * Math.cos(a), y - (size * 0.6) * Math.sin(a))); }
    }
    out.push(pts);
  }
  return out;
}

// ---------- Motive (einzeln platzierbar) ----------

function rosette({ petals = 8, size = 300, center = true }) {
  const R = size / 2; const k = petals % 2 === 0 ? petals / 2 : petals; const span = petals % 2 === 0 ? TAU : Math.PI;
  const n = petals * 48; const pts = [];
  for (let i = 0; i <= n; i++) { const t = (i / n) * span; const r = R * Math.cos(k * t); pts.push(P(r * Math.cos(t), r * Math.sin(t))); }
  const out = [pts];
  if (center) out.push(circle(0, 0, R * 0.14, 20));
  return out;
}

function stern({ points = 8, size = 300, inner = 0.45 }) {
  const R = size / 2; const pts = [];
  for (let i = 0; i <= points * 2; i++) { const a = -Math.PI / 2 + (i * Math.PI) / points; const r = i % 2 ? R * inner : R; pts.push(P(r * Math.cos(a), r * Math.sin(a))); }
  return [pts];
}

function sonne({ rays = 11, size = 320 }) {
  const R = size * 0.28; const L = size / 2; const base = size * 0.1; const arc = [];
  for (let i = 0; i <= 32; i++) { const a = Math.PI + (i / 32) * Math.PI; arc.push(P(R * Math.cos(a), base + R * Math.sin(a))); }
  const out = [arc, line(-L, base, L, base)];
  for (let i = 0; i < rays; i++) {
    const a = Math.PI + ((i + 0.5) / rays) * Math.PI;
    out.push(line(R * 1.2 * Math.cos(a), base + R * 1.2 * Math.sin(a), L * Math.cos(a), base + L * 0.9 * Math.sin(a)));
  }
  return out;
}

function spirale({ turns = 5, size = 300 }) {
  const R = size / 2; const n = turns * 64; const pts = [];
  for (let i = 0; i <= n; i++) { const t = i / n; const a = t * turns * TAU; pts.push(P(R * t * Math.cos(a), R * t * Math.sin(a))); }
  return [pts];
}

function herz({ size = 260 }) {
  const pts = []; const s = size / 34;
  for (let i = 0; i <= 120; i++) {
    const t = (i / 120) * TAU;
    pts.push(P(s * 16 * Math.sin(t) ** 3, -s * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t))));
  }
  return [pts];
}

function lebensbaum({ size = 360, levels = 4 }) {
  const H = size; const out = [line(0, H / 2, 0, -H / 2)];
  for (let l = 0; l < levels; l++) {
    const y = H / 2 - ((l + 1) * H) / (levels + 1); const len = (H / 2) * (1 - l / (levels + 1)) * 0.75;
    for (const d of [-1, 1]) {
      const br = [];
      for (let k = 0; k <= 16; k++) { const s = k / 16; br.push(P(d * len * s, y - len * 0.5 * s * s)); }
      out.push(br);
      const tip = br[br.length - 1]; out.push(circle(tip.x, tip.y - len * 0.12, len * 0.12, 16));
    }
  }
  out.push(circle(0, -H / 2 - H * 0.06, H * 0.06, 16));
  return out;
}

function mandala({ petals = 12, size = 360, rings = 3 }) {
  const out = []; const R = size / 2;
  for (let r = 1; r <= rings; r++) out.push(circle(0, 0, (R * r) / rings * 0.92, 48));
  const inner = rosette({ petals, size: size * 0.6, center: false })[0]; out.push(inner);
  for (let i = 0; i < petals; i++) {
    const a = (i / petals) * TAU; const c = P(R * 0.8 * Math.cos(a), R * 0.8 * Math.sin(a));
    out.push(circle(c.x, c.y, R * 0.08, 16));
  }
  return out;
}

// ---------- Formen ----------

function ring() { return [line(-BAND_WIDTH / 2, 0, BAND_WIDTH / 2, 0)]; }
function kreis({ size = 200 }) { return [circle(0, 0, size / 2, 64)]; }
function rechteck({ width = 300, height = 160 }) {
  const w = width / 2; const h = height / 2;
  return [[P(-w, -h), P(w, -h), P(w, h), P(-w, h), P(-w, -h)]];
}

/** Katalog: id → Generator, Name, Art (band|motiv|form) und einstellbare Parameter. */
export const PATTERNS = {
  wolfszaehne: { name: 'Wolfszähne', kind: 'band', gen: wolfszaehne, params: { repeats: [24, 6, 80, 1, 'Zacken'], height: [120, 30, 400, 5, 'Höhe'], border: [true, null, null, null, 'Randlinien'] } },
  welle: { name: 'Wellenband', kind: 'band', gen: welle, params: { repeats: [12, 2, 60, 1, 'Wellen'], height: [100, 10, 400, 5, 'Höhe'], lines: [1, 1, 6, 1, 'Linien'], gap: [30, 8, 120, 2, 'Abstand'] } },
  kordel: { name: 'Kordel', kind: 'band', gen: kordel, params: { repeats: [16, 4, 60, 1, 'Schlingen'], height: [80, 10, 300, 5, 'Höhe'] } },
  waben: { name: 'Bienenwaben', kind: 'band', gen: waben, params: { cols: [24, 8, 60, 1, 'Waben'], rows: [2, 1, 6, 1, 'Reihen'] } },
  maeander: { name: 'Mäander', kind: 'band', gen: maeander, params: { repeats: [16, 6, 48, 1, 'Haken'], height: [110, 40, 400, 5, 'Höhe'] } },
  rauten: { name: 'Rautenband', kind: 'band', gen: rauten, params: { repeats: [16, 4, 60, 1, 'Rauten'], height: [120, 30, 400, 5, 'Höhe'], dots: [true, null, null, null, 'Punkte'] } },
  punkte: { name: 'Punktreihe', kind: 'band', gen: punkte, params: { count: [24, 4, 96, 1, 'Punkte'], size: [40, 8, 200, 2, 'Grösse'], rows: [1, 1, 4, 1, 'Reihen'] } },
  ranke: { name: 'Ranke', kind: 'band', gen: ranke, params: { repeats: [8, 2, 24, 1, 'Bögen'], height: [120, 30, 400, 5, 'Höhe'], leaf: [60, 15, 200, 5, 'Blatt'] } },
  schuppen: { name: 'Schuppen', kind: 'band', gen: schuppen, params: { cols: [20, 6, 60, 1, 'Bögen'], rows: [3, 1, 8, 1, 'Reihen'], size: [80, 20, 200, 5, 'Höhe'] } },
  rosette: { name: 'Rosette', kind: 'motiv', gen: rosette, params: { petals: [8, 3, 24, 1, 'Blätter'], size: [300, 40, 780, 10, 'Grösse'], center: [true, null, null, null, 'Mitte'] } },
  stern: { name: 'Stern', kind: 'motiv', gen: stern, params: { points: [8, 3, 24, 1, 'Zacken'], size: [300, 40, 780, 10, 'Grösse'], inner: [0.45, 0.15, 0.9, 0.05, 'Tiefe'] } },
  sonne: { name: 'Aufgehende Sonne', kind: 'motiv', gen: sonne, params: { rays: [11, 3, 31, 1, 'Strahlen'], size: [320, 60, 780, 10, 'Grösse'] } },
  spirale: { name: 'Spirale', kind: 'motiv', gen: spirale, params: { turns: [5, 1, 20, 1, 'Windungen'], size: [300, 40, 780, 10, 'Grösse'] } },
  herz: { name: 'Herz', kind: 'motiv', gen: herz, params: { size: [260, 40, 780, 10, 'Grösse'] } },
  lebensbaum: { name: 'Lebensbaum', kind: 'motiv', gen: lebensbaum, params: { size: [360, 80, 780, 10, 'Grösse'], levels: [4, 2, 8, 1, 'Äste'] } },
  mandala: { name: 'Mandala', kind: 'motiv', gen: mandala, params: { petals: [12, 4, 32, 1, 'Blätter'], size: [360, 80, 780, 10, 'Grösse'], rings: [3, 1, 6, 1, 'Ringe'] } },
  ring: { name: 'Ring rundum', kind: 'form', gen: ring, params: {} },
  kreis: { name: 'Kreis', kind: 'form', gen: kreis, params: { size: [200, 10, 780, 5, 'Durchmesser'] } },
  rechteck: { name: 'Rechteck', kind: 'form', gen: rechteck, params: { width: [300, 10, 3200, 5, 'Breite'], height: [160, 10, 780, 5, 'Höhe'] } },
};

export function defaultParams(id) {
  const def = PATTERNS[id]; if (!def) throw new Error(`Unbekanntes Muster ${id}`);
  return Object.fromEntries(Object.entries(def.params).map(([k, v]) => [k, v[0]]));
}

/** Erzeugt die Pfade; ungültige oder fehlende Parameter werden auf den zulässigen Bereich begrenzt. */
export function generatePattern(id, params = {}) {
  const def = PATTERNS[id]; if (!def) throw new Error(`Unbekanntes Muster ${id}`);
  const p = defaultParams(id);
  for (const [k, spec] of Object.entries(def.params)) {
    if (!(k in params)) continue;
    const v = params[k];
    if (typeof spec[0] === 'boolean') p[k] = !!v;
    else if (Number.isFinite(Number(v))) p[k] = Math.min(spec[2], Math.max(spec[1], Number(v)));
  }
  return { params: p, paths: def.gen(p).filter((q) => q.length > 1) };
}
