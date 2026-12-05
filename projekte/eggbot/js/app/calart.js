// Zeichnungen für den Assistenten „Stift ausrichten“: Blick von oben auf Ei und Stiftarm,
// und Seitenansicht für die Stifthöhe. Reines SVG, keine Fotos.

const EGG = { cx: 210, cy: 104, rx: 132, ry: 66 };
const TIP_X = { middle: EGG.cx, top: EGG.cx - EGG.rx + 26, bottom: EGG.cx + EGG.rx - 26 };

/**
 * Blick von oben: Ei liegt waagrecht zwischen den Haltern und dreht sich um die Längsachse.
 * Der Stiftarm schwenkt von hinten über das Ei; seine Spitze zeigt auf `target`.
 * @param {'middle'|'top'|'bottom'} target
 * @param {{marked?: {top?: boolean, bottom?: boolean}}} [o]
 */
export function eggTopView(target, o = {}) {
  const tx = TIP_X[target];
  const mk = o.marked || {};
  const label = { middle: 'Mitte (dickste Stelle)', top: 'oberer Bildrand', bottom: 'unterer Bildrand' }[target];
  const pivot = { x: EGG.cx, y: 232 };
  const egg = `M${EGG.cx - EGG.rx},${EGG.cy} C${EGG.cx - EGG.rx},${EGG.cy - 52} ${EGG.cx - 40},${EGG.cy - EGG.ry} ${EGG.cx + 10},${EGG.cy - EGG.ry} `
    + `C${EGG.cx + 80},${EGG.cy - EGG.ry} ${EGG.cx + EGG.rx},${EGG.cy - 40} ${EGG.cx + EGG.rx},${EGG.cy} `
    + `C${EGG.cx + EGG.rx},${EGG.cy + 40} ${EGG.cx + 80},${EGG.cy + EGG.ry} ${EGG.cx + 10},${EGG.cy + EGG.ry} `
    + `C${EGG.cx - 40},${EGG.cy + EGG.ry} ${EGG.cx - EGG.rx},${EGG.cy + 52} ${EGG.cx - EGG.rx},${EGG.cy} Z`;
  const done = (x, on, txt) => on ? `<g class="ca-done"><line x1="${x}" y1="${EGG.cy - 58}" x2="${x}" y2="${EGG.cy + 58}"/><text x="${x}" y="${EGG.cy - 64}" text-anchor="middle">${txt} ✓</text></g>` : '';
  return `<svg viewBox="0 0 420 260" class="calart" role="img" aria-label="Stiftarm zeigt auf: ${label}">
  <line x1="40" y1="${EGG.cy}" x2="380" y2="${EGG.cy}" class="ca-axis"/>
  <rect x="44" y="${EGG.cy - 22}" width="30" height="44" rx="5" class="ca-holder"/>
  <rect x="346" y="${EGG.cy - 22}" width="30" height="44" rx="5" class="ca-holder"/>
  <path d="${egg}" class="ca-egg"/>
  <line x1="${EGG.cx}" y1="${EGG.cy - EGG.ry + 4}" x2="${EGG.cx}" y2="${EGG.cy + EGG.ry - 4}" class="ca-equator"/>
  <path d="M${EGG.cx + 70},${EGG.cy - 76} q24,-6 34,8" class="ca-turn"/><path d="M${EGG.cx + 104},${EGG.cy - 68} l-1,-9 m1,9 l-9,-2" class="ca-turn"/>
  <text x="${EGG.cx + 112}" y="${EGG.cy - 76}" class="ca-small">Ei dreht sich</text>
  ${done(TIP_X.top, mk.top && target !== 'top', 'oben')}
  ${done(TIP_X.bottom, mk.bottom && target !== 'bottom', 'unten')}
  <circle cx="${tx}" cy="${EGG.cy}" r="17" class="ca-target"/>
  <line x1="${pivot.x}" y1="${pivot.y}" x2="${tx}" y2="${EGG.cy + 8}" class="ca-arm"/>
  <circle cx="${pivot.x}" cy="${pivot.y}" r="9" class="ca-pivot"/>
  <circle cx="${tx}" cy="${EGG.cy}" r="5" class="ca-pen"/>
  <text x="${tx}" y="${EGG.cy + 38}" text-anchor="middle" class="ca-label">${label}</text>
  <text x="${pivot.x + 16}" y="${pivot.y + 5}" class="ca-small">Drehpunkt des Stiftarms</text>
</svg>`;
}

/** Seitenansicht quer zum Ei: Stift oben (kleiner Abstand) oder unten (berührt leicht). */
export function penSideView(down) {
  const cy = 150; const r = 70; const tipY = down ? cy - r : cy - r - 14;
  return `<svg viewBox="0 0 220 256" class="calart small" role="img" aria-label="${down ? 'Stift berührt das Ei leicht' : 'Stift wenige Millimeter über dem Ei'}">
  <circle cx="110" cy="${cy}" r="${r}" class="ca-egg"/>
  <line x1="110" y1="${tipY}" x2="110" y2="${tipY - 52}" class="ca-penbody"/>
  <circle cx="110" cy="${tipY}" r="3.5" class="ca-pen"/>
  <line x1="110" y1="${tipY - 40}" x2="186" y2="${tipY - 64}" class="ca-arm"/>
  <circle cx="186" cy="${tipY - 64}" r="7" class="ca-pivot"/>
  ${down ? `<circle cx="110" cy="${cy - r}" r="11" class="ca-target"/>` : `<line x1="88" y1="${cy - r - 7}" x2="132" y2="${cy - r - 7}" class="ca-gap"/>`}
  <text x="110" y="${cy + r + 22}" text-anchor="middle" class="ca-label">${down ? 'unten: berührt leicht' : 'oben: 2–3 mm Abstand'}</text>
</svg>`;
}
