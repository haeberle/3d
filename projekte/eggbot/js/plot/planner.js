// Polylinien (Zeichenflächen-Koordinaten) → Liste von Plot-Schritten mit absoluten Schrittzielen.
// Reihenfolge wie im bisherigen Go-Plotter: Servo prüfen/konfigurieren, Motoren an, Stift hoch,
// je Pfad: Anfahrt (Stift hoch, oder bei kurzer Strecke mit Stift unten), Stift runter, Linien,
// am Ende Stift hoch, zum Nullpunkt, Motoren aus.
// Unterschied zum Go-Code: Ziele werden absolut gerundet (keine Rundungsdrift) und die
// Stiftachse wird in den Bereich zwischen den Stiftgrenzen abgebildet, damit die Firmware nie abschneiden muss.

import { CANVAS } from './svg.js';

export const SETTINGS_DEFAULTS = Object.freeze({
  penUpDeg: 5, penDownDeg: 20,           // src/main.cpp DEFAULT_PEN_UP_POS / DEFAULT_PEN_DOWN_POS
  penUpDelay: 200, penDownDelay: 400,    // ms
  drawSpeed: 300, travelSpeed: 400,      // Schritte/s
  smoothness: 0.5,
  reversePen: false, reverseRot: false,
  rotStepsPerRev: 3200,                  // Schritte für die volle Zeichenflächenbreite (README "Preparing SVGs")
});

// Zeichenflächen-Einheiten (1 Einheit ≈ 1 Schritt): nur winzige Lücken (Rundung, aneinanderstossende
// Linien) werden mit gesenktem Stift überbrückt. Der Go-Code nahm 50; das verband z. B. die Strahlen
// einer Sonne oder Blätter mit dem Ast durch sichtbare Striche.
export const MIN_LIFT_DISTANCE = 2;
const SKIP_DISTANCE = 0.5;

export function makeMapper({ limits, settings, canvas = CANVAS }) {
  const span = limits.pos - limits.neg;
  if (!(span > 0)) throw new Error('Ungültige Stiftgrenzen: Der obere Wert muss grösser als der untere sein.');
  const rotScale = settings.rotStepsPerRev / canvas.width;
  return {
    toSteps(x, y) {
      const fy = Math.min(1, Math.max(0, y / canvas.height));
      const pen = Math.round(limits.neg + (settings.reversePen ? 1 - fy : fy) * span);
      const rot = Math.round(x * rotScale * (settings.reverseRot ? -1 : 1));
      return { pen: Math.min(limits.pos, Math.max(limits.neg, pen)), rot };
    },
    /** Zeichenflächen-Punkt, der der Stiftposition 0 (Nullpunkt) entspricht. */
    zeroPoint() {
      const f = (0 - limits.neg) / span;
      return { x: 0, y: (settings.reversePen ? 1 - f : f) * canvas.height };
    },
  };
}

/**
 * @param {{x:number,y:number}[][] | {color: {name:string,hex:string}, paths: {x:number,y:number}[][]}[]} input
 *   bereits optimierte Pfade, oder Gruppen je Farbe in Plotreihenfolge
 * @returns {{ops: object[], totalUnits: number, stats: object}}
 */
export function planPlot(input, { limits, settings, canvas = CANVAS, startUnit = 0 }) {
  const groups = input.length && input[0] && !Array.isArray(input[0]) && input[0].paths ? input : [{ color: null, paths: input }];
  const s = { ...SETTINGS_DEFAULTS, ...settings };
  const map = makeMapper({ limits, settings: s, canvas });
  const ops = [];
  let units = 0;
  ops.push({ op: 'limits', on: true }); // Stiftgrenzen der Firmware während des Plots immer aktiv
  ops.push({ op: 'servo', up: s.penUpDeg, down: s.penDownDeg });
  ops.push({ op: 'motors', on: true });
  ops.push({ op: 'pen', up: true, delay: s.penUpDelay, force: true });
  let penUp = true;
  let cur = map.zeroPoint();
  let drawSegs = 0; let lifts = 0; let pathCount = 0;
  const used = groups.filter((g) => g.paths.some((p) => p.length > 1));
  used.forEach((g, gi) => {
    // Bei mehreren Farben vor jeder Farbe anhalten: Stift hoch, Nutzer setzt den Stift ein, dann weiter.
    const groupUnits = g.paths.reduce((n, p) => n + (p.length > 1 ? p.length : 0), 0);
    if (used.length > 1 && units + groupUnits > startUnit) {
      if (!penUp) { ops.push({ op: 'pen', up: true, delay: s.penUpDelay }); penUp = true; }
      ops.push({ op: 'penChange', color: g.color, index: gi + 1, of: used.length });
    }
    for (const path of g.paths) {
      if (path.length < 2) continue;
      pathCount++;
      const start = path[0];
      const travelUnit = ++units;
      // Weiterzeichnen: alles bis einschliesslich startUnit wurde schon geplottet und entfällt
      let i0 = 1;
      while (i0 < path.length && units + (i0 - 1) + 1 <= startUnit) i0++;
      if (travelUnit <= startUnit && i0 >= path.length) { units += path.length - 1; cur = path[path.length - 1]; continue; }
      const from = travelUnit <= startUnit ? path[i0 - 1] : start;
      const travel = Math.hypot(from.x - cur.x, from.y - cur.y);
      if (travel > MIN_LIFT_DISTANCE || (travelUnit <= startUnit && travel > SKIP_DISTANCE)) {
        if (!penUp) { ops.push({ op: 'pen', up: true, delay: s.penUpDelay }); penUp = true; lifts++; }
        ops.push({ op: 'move', ...map.toSteps(from.x, from.y), speed: s.travelSpeed, x: from.x, y: from.y, unit: travelUnit });
      } else if (travel > SKIP_DISTANCE) {
        ops.push({ op: 'move', ...map.toSteps(from.x, from.y), speed: s.drawSpeed, x: from.x, y: from.y, unit: travelUnit });
      }
      units += i0 - 1; // übersprungene Segmente zählen mit
      if (penUp) { ops.push({ op: 'pen', up: false, delay: s.penDownDelay }); penUp = false; }
      for (let i = i0; i < path.length; i++) {
        const p = path[i];
        ops.push({ op: 'move', ...map.toSteps(p.x, p.y), speed: s.drawSpeed, x: p.x, y: p.y, draw: true, unit: ++units });
        drawSegs++;
      }
      cur = path[path.length - 1];
    }
  });
  ops.push({ op: 'pen', up: true, delay: s.penUpDelay });
  ops.push({ op: 'home', unit: ++units });
  ops.push({ op: 'motors', on: false });
  return { ops, totalUnits: units, stats: { paths: pathCount, drawSegments: drawSegs, lifts, colors: used.length } };
}

/**
 * Dauer eines Plans in Sekunden (ohne Wartezeit beim Stiftwechsel) und Zeitpunkt jedes Schritts.
 * @returns {{total:number, times:number[]}} times[i] = Ende von ops[i] in s
 */
export function estimatePlot(plan, settings) {
  const s = { ...SETTINGS_DEFAULTS, ...settings };
  let pos = { pen: 0, rot: 0 }; let t = 0; const times = [];
  for (const op of plan.ops) {
    if (op.op === 'move') {
      const d = Math.max(Math.abs(op.pen - pos.pen), Math.abs(op.rot - pos.rot));
      t += d / Math.max(1, op.speed || s.drawSpeed); pos = { pen: op.pen, rot: op.rot };
    } else if (op.op === 'pen') t += (op.delay ?? (op.up ? s.penUpDelay : s.penDownDelay)) / 1000;
    else if (op.op === 'home') { t += Math.max(Math.abs(pos.pen), Math.abs(pos.rot)) / Math.max(1, s.travelSpeed); pos = { pen: 0, rot: 0 }; }
    else t += 0.05; // Konfigurationsbefehle
    times.push(t);
  }
  return { total: t, times };
}

/** Testlauf: Stift bleibt oben, der Plotter fährt die Ecken des Zeichenbereichs ab. */
export function planFrame(box, { limits, settings, canvas = CANVAS }) {
  const s = { ...SETTINGS_DEFAULTS, ...settings };
  const map = makeMapper({ limits, settings: s, canvas });
  const pts = [[box.x, box.y], [box.x + box.w, box.y], [box.x + box.w, box.y + box.h], [box.x, box.y + box.h], [box.x, box.y]];
  const ops = [
    { op: 'limits', on: true }, { op: 'servo', up: s.penUpDeg, down: s.penDownDeg }, { op: 'motors', on: true },
    { op: 'pen', up: true, delay: s.penUpDelay, force: true },
  ];
  let unit = 0;
  for (const [x, y] of pts) ops.push({ op: 'move', ...map.toSteps(x, y), speed: s.travelSpeed, x, y, unit: ++unit });
  ops.push({ op: 'home', unit: ++unit }, { op: 'motors', on: false });
  return { ops, totalUnits: unit, stats: { paths: 0, drawSegments: 0, lifts: 0, colors: 0 } };
}

/**
 * Kalibrier-Testband: Strich am Anfang, eine volle Umdrehung als Linie, Strich am Ende.
 * Schliesst sich das Band genau, liegen Anfangs- und Endstrich übereinander.
 */
export function bandPaths(y = CANVAS.height / 2, canvas = CANVAS) {
  return [
    [{ x: 0, y: y - 50 }, { x: 0, y: y + 50 }],
    [{ x: 0, y }, { x: canvas.width, y }],
    [{ x: canvas.width, y: y - 25 }, { x: canvas.width, y: y + 25 }],
  ];
}
