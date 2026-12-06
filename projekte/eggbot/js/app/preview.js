// Zeichenfläche: "abgerollte Eierschale" mit Gradlineal.
// Im Bearbeitungsmodus: Objekte auswählen, verschieben, skalieren (Eckgriff), drehen (runder Griff),
// Freihand zeichnen. Im Plotmodus: geplottete Segmente kräftig, offene blass, Stiftposition als Punkt.
// Das Ei ist rundum geschlossen: Was rechts über 360° hinausragt, erscheint links wieder.

import { CANVAS } from '../plot/svg.js';
import { MIN_LIFT_DISTANCE } from '../plot/planner.js';
import { objectMatrix, invert, bbox, worldPaths } from '../design/document.js';
import { simplify } from '../plot/optimize.js';
import { normalizeEgg, surfacePoint, radiusAt, axialAt, densify } from '../design/egg.js';
import { shapePaths } from './shapes.js';

const STROKE_TOOLS = new Set(['draw', 'brush']);
const SHAPE_TOOLS = new Set(['line', 'rect', 'ellipse']);

const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const RULER = '#55616A'; const SEL = '#2C4BD6';
const applyM = (m, p) => ({ x: m[0] * p.x + m[2] * p.y + m[4], y: m[1] * p.x + m[3] * p.y + m[5] });
function segDist(p, a, b) {
  const dx = b.x - a.x; const dy = b.y - a.y; const l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0;
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

export class Preview {
  /** @param {HTMLCanvasElement} canvas @param {import('./controller.js').AppController} app */
  constructor(canvas, app) {
    this.canvas = canvas; this.app = app;
    this.ctx = canvas.getContext('2d');
    this.view = { zoom: 1, panX: 0, panY: 0 };
    this.data = null; this.geo = null; this.drag = null; this.stroke = null;
    this._raf = 0;
    new ResizeObserver(() => this.request()).observe(canvas);
    this._bind();
  }

  get zoomed() { return this.view.zoom !== 1 || this.view.panX !== 0 || this.view.panY !== 0; }
  resetView() { this.view = { zoom: 1, panX: 0, panY: 0 }; this.request(); this.onView?.(); }
  set(data) { this.data = data; this.request(); }
  request() { if (!this._raf) this._raf = requestAnimationFrame(() => { this._raf = 0; this.draw(); }); }

  toWorld(e) {
    const r = this.canvas.getBoundingClientRect(); const g = this.geo;
    return { x: (e.clientX - r.left - g.ox) / g.s, y: (e.clientY - r.top - g.oy) / g.s };
  }

  // ---------- Eingabe ----------

  _bind() {
    const c = this.canvas;
    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      const f = e.deltaY < 0 ? 1.15 : 1 / 1.15;
      this.view.zoom = Math.min(16, Math.max(1, this.view.zoom * f));
      if (this.view.zoom === 1) { this.view.panX = 0; this.view.panY = 0; }
      this.request(); this.onView?.();
    }, { passive: false });
    c.addEventListener('pointerdown', (e) => this._down(e));
    c.addEventListener('pointermove', (e) => this._move(e));
    c.addEventListener('pointerup', (e) => this._up(e));
    c.addEventListener('pointercancel', (e) => this._up(e));
    c.addEventListener('pointerleave', () => { this.hover = null; this.request(); });
    c.addEventListener('dblclick', () => this.resetView());
  }

  _down(e) {
    if (!this.geo || e.button > 0) return;
    const d = this.data; const p = this.toWorld(e);
    c: {
      if (d?.mode !== 'edit') break c;
      this.canvas.setPointerCapture(e.pointerId);
      if (STROKE_TOOLS.has(d.tool)) { this.stroke = [p]; return; }
      if (SHAPE_TOOLS.has(d.tool)) { this.shape = { kind: d.tool, a: p, b: p, shift: e.shiftKey }; return; }
      if (d.tool === 'erase') { this.erasing = [p]; this.request(); return; }
      if (d.tool === 'text') { this.app.addText(p); return; }
      const sel = this.app.selected;
      const h = sel && this._handleAt(sel, e);
      if (h) { this.drag = { kind: h, id: sel.id, start: p, t0: { ...sel.t }, began: false }; return; }
      const hit = this.hitTest(p);
      if (hit) {
        if (hit.id !== this.app.state.selection) this.app.select(hit.id);
        this.drag = { kind: 'move', id: hit.id, start: p, t0: { ...hit.t }, began: false };
        return;
      }
      if (this.app.state.selection) this.app.select(null);
    }
    if (this.view.zoom > 1) {
      this.canvas.setPointerCapture(e.pointerId);
      this.drag = { kind: 'pan', x: e.clientX, y: e.clientY, px: this.view.panX, py: this.view.panY };
    }
  }

  _move(e) {
    if (this.geo && this.data?.mode === 'edit' && this.data.tool === 'erase') { this.hover = this.toWorld(e); this.request(); }
    if (this.stroke) { this.stroke.push(this.toWorld(e)); this.request(); return; }
    if (this.shape) { this.shape.b = this.toWorld(e); this.shape.shift = e.shiftKey; this.request(); return; }
    if (this.erasing) { this.erasing.push(this.toWorld(e)); this.request(); return; }
    const dr = this.drag; if (!dr) return;
    if (dr.kind === 'pan') { this.view.panX = dr.px + (e.clientX - dr.x); this.view.panY = dr.py + (e.clientY - dr.y); this.request(); return; }
    const p = this.toWorld(e);
    if (!dr.began) {
      if (Math.hypot(p.x - dr.start.x, p.y - dr.start.y) * this.geo.s < 3) return;
      if (!this.app.beginEdit()) { this.drag = null; return; }
      dr.began = true;
    }
    const t0 = dr.t0; let t;
    if (dr.kind === 'move') {
      let x = t0.x + p.x - dr.start.x; let y = t0.y + p.y - dr.start.y;
      if (e.shiftKey) { if (Math.abs(x - t0.x) > Math.abs(y - t0.y)) y = t0.y; else x = t0.x; }
      t = { x, y };
    } else if (dr.kind === 'scale') {
      const d0 = Math.hypot(dr.start.x - t0.x, dr.start.y - t0.y) || 1; const d1 = Math.hypot(p.x - t0.x, p.y - t0.y);
      t = { s: Math.max(0.05, Math.min(40, t0.s * (d1 / d0))) };
    } else if (dr.kind === 'rotate') {
      const a0 = Math.atan2(dr.start.y - t0.y, dr.start.x - t0.x); const a1 = Math.atan2(p.y - t0.y, p.x - t0.x);
      let r = t0.r + ((a1 - a0) * 180) / Math.PI;
      if (e.shiftKey) r = Math.round(r / 15) * 15;
      t = { r: ((r % 360) + 540) % 360 - 180 };
    }
    this.app.updateObject(dr.id, { t }, { live: true });
  }

  _up() {
    if (this.stroke) {
      const pts = simplify(this.stroke, 0.8 / Math.max(0.2, this.view.zoom));
      this.stroke = null;
      if (pts.length > 1) {
        if (this.data?.tool === 'brush') this.app.addBrushStroke(pts); else this.app.addDrawing([pts]);
      }
      this.request(); return;
    }
    if (this.shape) {
      const sh = this.shape; this.shape = null;
      if (Math.hypot(sh.b.x - sh.a.x, sh.b.y - sh.a.y) * this.geo.s >= 4) this.app.addShape(sh.kind, sh.a, sh.b, sh.shift);
      this.request(); return;
    }
    if (this.erasing) {
      const pts = this.erasing; this.erasing = null;
      this.app.erase(pts, this.app.state.toolOpts.eraser);
      this.request(); return;
    }
    const dr = this.drag; this.drag = null;
    if (dr?.began) this.app.endEdit();
  }

  // ---------- Treffer ----------

  /** Oberstes Objekt unter dem Punkt: zuerst Linientreffer, sonst kleinster umschliessender Rahmen. */
  hitTest(p) {
    const objs = this.app.state.doc.objects; const tolPx = 7;
    for (let i = objs.length - 1; i >= 0; i--) {
      const o = objs[i]; if (o.hidden) continue;
      const inv = invert(objectMatrix(o.t)); const tol = tolPx / (this.geo.s * (o.t.s || 1));
      for (const dx of [0, -CANVAS.width, CANVAS.width]) {
        const q = applyM(inv, { x: p.x + dx, y: p.y });
        for (const path of o.paths) for (let k = 1; k < path.length; k++) if (segDist(q, path[k - 1], path[k]) <= tol) return o;
      }
    }
    let best = null; let area = Infinity;
    for (const o of objs) {
      if (o.hidden) continue;
      const inv = invert(objectMatrix(o.t)); const b = bbox(o.paths);
      for (const dx of [0, -CANVAS.width, CANVAS.width]) {
        const q = applyM(inv, { x: p.x + dx, y: p.y });
        if (q.x >= b.x && q.x <= b.x + b.w && q.y >= b.y && q.y <= b.y + b.h && b.w * b.h * o.t.s ** 2 < area) { best = o; area = b.w * b.h * o.t.s ** 2; }
      }
    }
    return best;
  }

  _frame(o) {
    const m = objectMatrix(o.t); const b = bbox(o.paths); const pad = 6 / (this.geo.s * (o.t.s || 1));
    const x0 = b.x - pad; const y0 = b.y - pad; const x1 = b.x + b.w + pad; const y1 = b.y + b.h + pad;
    const corners = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => applyM(m, { x, y }));
    const top = applyM(m, { x: (x0 + x1) / 2, y: y0 });
    const up = { x: top.x - o.t.x, y: top.y - o.t.y }; const ul = Math.hypot(up.x, up.y) || 1;
    const rot = { x: top.x + (up.x / ul) * (26 / this.geo.s), y: top.y + (up.y / ul) * (26 / this.geo.s) };
    return { corners, top, rot, scale: corners[2] };
  }

  _handleAt(o, e) {
    const p = this.toWorld(e); const f = this._frame(o); const r = 9 / this.geo.s;
    if (Math.hypot(p.x - f.rot.x, p.y - f.rot.y) <= r) return 'rotate';
    if (Math.hypot(p.x - f.scale.x, p.y - f.scale.y) <= r) return 'scale';
    return null;
  }

  // ---------- Zeichnen ----------

  draw() {
    const c = this.canvas; const dpr = window.devicePixelRatio || 1;
    const w = c.clientWidth; const h = c.clientHeight;
    if (!w || !h) return;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const g = this.ctx;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const box = { x: w * 0.07, y: h * 0.2, w: w * 0.86, h: h * 0.7 };

    g.font = `${Math.max(10, Math.round(h * 0.045))}px ${css('--font')}`;
    g.fillStyle = RULER; g.strokeStyle = RULER; g.lineWidth = 1; g.textAlign = 'center'; g.textBaseline = 'bottom';
    for (let d = 0; d <= 360; d += 15) {
      const x = box.x + (d / 360) * box.w; const major = d % 90 === 0;
      g.beginPath(); g.moveTo(x, box.y - 4); g.lineTo(x, box.y - (major ? 14 : 8)); g.stroke();
      if (major) g.fillText(`${d}°`, x, box.y - 16);
    }
    g.strokeStyle = '#D3D9D2'; g.setLineDash([3, 5]); g.strokeRect(box.x, box.y, box.w, box.h); g.setLineDash([]);

    const s = Math.min(box.w / CANVAS.width, box.h / CANVAS.height) * this.view.zoom;
    const ox = box.x + (box.w - CANVAS.width * s) / 2 + this.view.panX;
    const oy = box.y + (box.h - CANVAS.height * s) / 2 + this.view.panY;
    this.geo = { s, ox, oy, box };
    const X = (x) => ox + x * s; const Y = (y) => oy + y * s;
    const d = this.data; if (!d) return;

    g.save();
    g.beginPath(); g.rect(box.x - 2, box.y - 2, box.w + 4, box.h + 4); g.clip();
    g.lineCap = 'round'; g.lineJoin = 'round';
    const lw = Math.max(1.2, 1.4 * Math.sqrt(this.view.zoom));
    const strokePaths = (paths, color, alpha, width = lw) => {
      g.strokeStyle = color; g.globalAlpha = alpha; g.lineWidth = width;
      for (const dx of [0, -CANVAS.width, CANVAS.width]) {
        g.beginPath();
        for (const p of paths) { g.moveTo(X(p[0].x + dx), Y(p[0].y)); for (let i = 1; i < p.length; i++) g.lineTo(X(p[i].x + dx), Y(p[i].y)); }
        g.stroke();
      }
      g.globalAlpha = 1;
    };

    if (d.mode === 'edit') {
      const colors = new Map(d.doc.colors.map((cc) => [cc.id, cc.hex]));
      for (const o of d.doc.objects) if (!o.hidden) strokePaths(worldPaths(o), colors.get(o.color) || '#1f2a2e', 0.95);
      const sel = this.app.selected;
      if (sel && !sel.hidden) {
        const f = this._frame(sel);
        g.strokeStyle = SEL; g.lineWidth = 1; g.setLineDash([5, 4]);
        g.beginPath(); f.corners.forEach((q, i) => (i ? g.lineTo(X(q.x), Y(q.y)) : g.moveTo(X(q.x), Y(q.y)))); g.closePath(); g.stroke();
        g.setLineDash([]);
        g.beginPath(); g.moveTo(X(f.top.x), Y(f.top.y)); g.lineTo(X(f.rot.x), Y(f.rot.y)); g.stroke();
        g.fillStyle = '#fff'; g.lineWidth = 1.5;
        g.beginPath(); g.arc(X(f.rot.x), Y(f.rot.y), 6, 0, Math.PI * 2); g.fill(); g.stroke();
        g.beginPath(); g.rect(X(f.scale.x) - 6, Y(f.scale.y) - 6, 12, 12); g.fill(); g.stroke();
      }
      const active = colors.get(this.app.activeColor) || '#1f2a2e';
      if (this.stroke) {
        if (d.tool === 'brush') strokePaths([this.stroke], active, 0.35, Math.max(2, this.app.brushUnits() * s));
        strokePaths([this.stroke], active, 0.9);
      }
      if (this.shape) strokePaths(shapePaths(this.shape.kind, this.shape.a, this.shape.b, this.shape.shift), active, 0.9);
      const er = this.app.state.toolOpts.eraser;
      if (this.erasing) strokePaths([this.erasing], '#c62828', 0.25, Math.max(2, 2 * er * s));
      if (d.tool === 'erase' && this.hover) {
        g.strokeStyle = '#c62828'; g.lineWidth = 1.2; g.setLineDash([3, 3]);
        g.beginPath(); g.arc(X(this.hover.x), Y(this.hover.y), er * s, 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
      }
    } else if (d.groups?.length) {
      const done = d.doneUnit || 0; let unit = 0; let prev = d.start || null;
      for (const grp of d.groups) {
        const todo = []; const drawn = [];
        for (const p of grp.paths) {
          const travel = prev ? Math.hypot(p[0].x - prev.x, p[0].y - prev.y) : Infinity;
          unit++;
          if (prev && travel <= MIN_LIFT_DISTANCE && travel > 0.5) (unit <= done ? drawn : todo).push([prev, p[0]]);
          let run = [p[0]]; let runDone = null;
          for (let i = 1; i < p.length; i++) {
            unit++; const isDone = unit <= done;
            if (runDone !== null && isDone !== runDone) { (runDone ? drawn : todo).push(run); run = [p[i - 1]]; }
            runDone = isDone; run.push(p[i]);
          }
          (runDone ? drawn : todo).push(run);
          prev = p[p.length - 1];
        }
        strokePaths(todo, grp.color?.hex || '#1f2a2e', 0.3);
        strokePaths(drawn, grp.color?.hex || '#1f2a2e', 1, lw + 0.6);
      }
      if (d.dot) {
        g.fillStyle = SEL; g.strokeStyle = '#fff'; g.lineWidth = 2;
        g.beginPath(); g.arc(X(d.dot.x), Y(d.dot.y), 5, 0, Math.PI * 2); g.fill(); g.stroke();
      }
    }
    g.restore();
  }
}

/** Kleines Vorschaubild eines Musters (für die Musterauswahl). */
export function drawThumb(canvas, paths, kind) {
  const dpr = window.devicePixelRatio || 1; const w = canvas.clientWidth || 88; const h = canvas.clientHeight || 48;
  canvas.width = w * dpr; canvas.height = h * dpr;
  const g = canvas.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
  let b = bbox(paths);
  if (kind === 'band' && b.w > 900) b = { x: -450, y: b.y, w: 900, h: b.h }; // Ausschnitt eines Bandes
  const s = Math.min((w - 8) / (b.w || 1), (h - 8) / (b.h || 1));
  const ox = (w - b.w * s) / 2 - b.x * s; const oy = (h - b.h * s) / 2 - b.y * s;
  g.strokeStyle = '#1F2A2E'; g.lineWidth = 1.2; g.lineJoin = 'round'; g.lineCap = 'round';
  g.beginPath(); g.rect(0, 0, w, h); g.clip(); g.beginPath();
  for (const p of paths) { g.moveTo(ox + p[0].x * s, oy + p[0].y * s); for (let i = 1; i < p.length; i++) g.lineTo(ox + p[i].x * s, oy + p[i].y * s); }
  g.stroke();
}

/**
 * 3D-Ansicht: das Ei aufrecht, die Linien so, wie sie auf der Schale liegen.
 * @param {{x:number,y:number}[][][]} groups Pfade je Farbe in Maschinenkoordinaten
 * @param {string[]} colors Farbe je Gruppe
 */
export function drawEgg3D(canvas, egg, groups, colors, turn = 0) {
  const dpr = window.devicePixelRatio || 1; const w = canvas.clientWidth; const h = canvas.clientHeight;
  if (!w || !h) return;
  if (canvas.width !== Math.round(w * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
  const g = canvas.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
  const e = normalizeEgg(egg);
  const sc = Math.min((w * 0.86) / e.width, (h * 0.9) / e.length);
  const cx = w / 2; const cy = h / 2;
  // Umriss
  const prof = [];
  for (let i = -60; i <= 60; i++) { const u = i / 60; prof.push({ r: radiusAt(e, u), z: -u * (e.length / 2) }); }
  const grad = g.createRadialGradient(cx - e.width * sc * 0.18, cy - e.length * sc * 0.18, 4, cx, cy, e.length * sc * 0.6);
  grad.addColorStop(0, '#fffdf8'); grad.addColorStop(1, '#e7e0d2');
  g.beginPath();
  prof.forEach((q, i) => (i ? g.lineTo(cx + q.r * sc, cy - q.z * sc) : g.moveTo(cx + q.r * sc, cy - q.z * sc)));
  for (let i = prof.length - 1; i >= 0; i--) g.lineTo(cx - prof[i].r * sc, cy - prof[i].z * sc);
  g.closePath(); g.fillStyle = grad; g.fill(); g.strokeStyle = 'rgba(31,42,46,.45)'; g.lineWidth = 1; g.stroke();
  // Bildbereich (oberer/unterer Rand) als feine Ellipsen
  g.strokeStyle = 'rgba(85,97,106,.35)'; g.setLineDash([3, 4]);
  for (const y of [0, 800]) {
    const u = axialAt(e, y); const r = radiusAt(e, u) * sc; const z = -u * (e.length / 2);
    g.beginPath(); g.ellipse(cx, cy - z * sc, r, r * 0.12, 0, 0, Math.PI); g.stroke();
  }
  g.setLineDash([]);
  // Linien: nur die Vorderseite (y > 0 zeigt zum Betrachter)
  g.lineCap = 'round'; g.lineJoin = 'round';
  const lw = Math.max(1, e.penWidth * sc);
  groups.forEach((paths, gi) => {
    g.strokeStyle = colors[gi] || '#1f2a2e'; g.lineWidth = lw; g.beginPath();
    for (const raw of paths) {
      const p = densify(raw, 20); let pen = false;
      for (let i = 0; i < p.length; i++) {
        const a = surfacePoint(e, p[i].x, p[i].y, turn);
        if (a.y < 0) { pen = false; continue; }
        const X = cx + a.x * sc; const Y = cy - a.z * sc;
        if (pen) g.lineTo(X, Y); else g.moveTo(X, Y);
        pen = true;
      }
    }
    g.stroke();
  });
}
