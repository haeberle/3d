// Zeichnet die aufbereiteten Pfade auf die "abgerollte Eierschale".
// Bereits geplottete Segmente werden in Tintenblau, offene Segmente grau dargestellt.

import { CANVAS } from '../plot/svg.js';
import { MIN_LIFT_DISTANCE } from '../plot/planner.js';

const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

export class Preview {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.view = { zoom: 1, panX: 0, panY: 0 };
    this.data = null;
    this._raf = 0;
    new ResizeObserver(() => this.request()).observe(canvas);
    matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => this.request());
    this._bindPanZoom();
  }

  get zoomed() { return this.view.zoom !== 1 || this.view.panX !== 0 || this.view.panY !== 0; }
  resetView() { this.view = { zoom: 1, panX: 0, panY: 0 }; this.request(); this.onView?.(); }

  _bindPanZoom() {
    const c = this.canvas; let drag = null;
    c.addEventListener('wheel', (e) => {
      if (!this.data?.paths) return;
      e.preventDefault();
      const f = e.deltaY < 0 ? 1.15 : 1 / 1.15;
      this.view.zoom = Math.min(12, Math.max(1, this.view.zoom * f));
      if (this.view.zoom === 1) { this.view.panX = 0; this.view.panY = 0; }
      this.request(); this.onView?.();
    }, { passive: false });
    c.addEventListener('pointerdown', (e) => { if (this.view.zoom > 1) { drag = { x: e.clientX, y: e.clientY, px: this.view.panX, py: this.view.panY }; c.setPointerCapture(e.pointerId); } });
    c.addEventListener('pointermove', (e) => {
      if (!drag) return;
      this.view.panX = drag.px + (e.clientX - drag.x); this.view.panY = drag.py + (e.clientY - drag.y);
      this.request();
    });
    c.addEventListener('pointerup', () => { drag = null; this.onView?.(); });
    c.addEventListener('dblclick', () => this.resetView());
  }

  /** @param {{paths?: any[], doneUnit?: number, dot?: {x:number,y:number}|null, rotStepsPerRev?: number}} data */
  set(data) { this.data = data; this.request(); }
  request() { if (!this._raf) this._raf = requestAnimationFrame(() => { this._raf = 0; this.draw(); }); }

  draw() {
    const c = this.canvas; const dpr = window.devicePixelRatio || 1;
    const w = c.clientWidth; const h = c.clientHeight;
    if (!w || !h) return;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const g = this.ctx;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const ink = css('--ink'); const ink2 = css('--ink-2'); const blue = css('--blue'); const rule = css('--rule');

    // Zeichenfläche (3200 × 800) innerhalb der Schale, oben Platz für das Gradlineal
    const box = { x: w * 0.07, y: h * 0.2, w: w * 0.86, h: h * 0.7 };

    // Gradlineal: 0° bis 360° entspricht einer Eiumdrehung
    g.font = `${Math.max(10, Math.round(h * 0.045))}px ${css('--font')}`;
    g.fillStyle = ink2; g.strokeStyle = ink2; g.lineWidth = 1; g.textAlign = 'center'; g.textBaseline = 'bottom';
    for (let d = 0; d <= 360; d += 15) {
      const x = box.x + (d / 360) * box.w; const major = d % 90 === 0;
      g.beginPath(); g.moveTo(x, box.y - 4); g.lineTo(x, box.y - (major ? 14 : 8)); g.stroke();
      if (major) g.fillText(`${d}°`, x, box.y - 16);
    }
    g.strokeStyle = rule; g.setLineDash([3, 5]);
    g.strokeRect(box.x, box.y, box.w, box.h);
    g.setLineDash([]);

    const d = this.data;
    if (!d?.paths?.length) return;
    const s = Math.min(box.w / CANVAS.width, box.h / CANVAS.height) * this.view.zoom;
    const ox = box.x + (box.w - CANVAS.width * s) / 2 + this.view.panX;
    const oy = box.y + (box.h - CANVAS.height * s) / 2 + this.view.panY;
    const X = (x) => ox + x * s; const Y = (y) => oy + y * s;

    g.save();
    g.beginPath(); g.rect(box.x - 2, box.y - 2, box.w + 4, box.h + 4); g.clip();
    g.lineCap = 'round'; g.lineJoin = 'round';
    const done = d.doneUnit || 0;
    let unit = 0; let prev = d.start || null;
    const todo = new Path2D(); const drawn = new Path2D();
    for (const p of d.paths) {
      const travel = prev ? Math.hypot(p[0].x - prev.x, p[0].y - prev.y) : Infinity;
      unit++; // Anfahrt
      if (travel <= MIN_LIFT_DISTANCE && travel > 0.5 && prev) {
        // kurze Anfahrt mit Stift unten zeichnet ebenfalls
        const tgt = unit <= done ? drawn : todo; tgt.moveTo(X(prev.x), Y(prev.y)); tgt.lineTo(X(p[0].x), Y(p[0].y));
      }
      for (let i = 1; i < p.length; i++) {
        unit++;
        const tgt = unit <= done ? drawn : todo;
        tgt.moveTo(X(p[i - 1].x), Y(p[i - 1].y)); tgt.lineTo(X(p[i].x), Y(p[i].y));
      }
      prev = p[p.length - 1];
    }
    g.lineWidth = Math.max(1, 1.2 * Math.sqrt(this.view.zoom));
    g.strokeStyle = done ? ink2 : ink; g.globalAlpha = done ? 0.45 : 0.9; g.stroke(todo);
    g.globalAlpha = 1; g.strokeStyle = blue; g.lineWidth += 0.6; g.stroke(drawn);
    if (d.dot) {
      g.fillStyle = blue; g.strokeStyle = css('--shell'); g.lineWidth = 2;
      g.beginPath(); g.arc(X(d.dot.x), Y(d.dot.y), 5, 0, Math.PI * 2); g.fill(); g.stroke();
    }
    g.restore();
    void ink;
  }
}
