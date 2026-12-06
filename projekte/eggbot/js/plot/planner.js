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
export function planPlot(input, { limits, settings, canvas = CANVAS }) {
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
    if (used.length > 1) {
      if (!penUp) { ops.push({ op: 'pen', up: true, delay: s.penUpDelay }); penUp = true; }
      ops.push({ op: 'penChange', color: g.color, index: gi + 1, of: used.length });
    }
    for (const path of g.paths) {
      if (path.length < 2) continue;
      pathCount++;
      const start = path[0];
      const travel = Math.hypot(start.x - cur.x, start.y - cur.y);
      if (travel > MIN_LIFT_DISTANCE) {
        if (!penUp) { ops.push({ op: 'pen', up: true, delay: s.penUpDelay }); penUp = true; lifts++; }
        ops.push({ op: 'move', ...map.toSteps(start.x, start.y), speed: s.travelSpeed, x: start.x, y: start.y, unit: ++units });
      } else if (travel > SKIP_DISTANCE) {
        ops.push({ op: 'move', ...map.toSteps(start.x, start.y), speed: s.drawSpeed, x: start.x, y: start.y, unit: ++units });
      } else {
        ++units; // Fortschritt zählt die Anfahrt mit, auch wenn sie entfällt
      }
      if (penUp) { ops.push({ op: 'pen', up: false, delay: s.penDownDelay }); penUp = false; }
      for (let i = 1; i < path.length; i++) {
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
