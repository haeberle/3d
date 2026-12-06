// Profile: Maschinen-, Ei- und Stifteinstellungen unter einem Namen, speicherbar im Browser
// und als Datei (.eggbot-profil.json) zum Mitnehmen auf einen anderen Rechner.

import { SETTINGS_DEFAULTS } from '../plot/planner.js';
import { normalizeEgg } from '../design/egg.js';

export const PROFILE_FORMAT = 'eggduino-profil';
export const PROFILE_VERSION = 1;

export function makeProfile(state, name) {
  const settings = {};
  for (const k of Object.keys(SETTINGS_DEFAULTS)) settings[k] = state.settings[k];
  return {
    format: PROFILE_FORMAT, version: PROFILE_VERSION, name: String(name).slice(0, 60), savedAt: new Date().toISOString(),
    settings,
    limits: state.conn?.status === 'connected' ? { neg: state.limits.neg, pos: state.limits.pos } : null,
    egg: normalizeEgg(state.doc.egg),
    pens: state.doc.colors.map((c) => ({ name: c.name, hex: c.hex, ...(c.off ? { off: true } : {}) })),
    plotOpts: { marks: !!state.plotOpts?.marks },
    toolOpts: { ...state.toolOpts },
  };
}

/** Prüft und bereinigt ein Profil; null, wenn es keins ist. */
export function parseProfile(raw) {
  if (!raw || raw.format !== PROFILE_FORMAT || !raw.name) return null;
  const settings = {};
  for (const [k, d] of Object.entries(SETTINGS_DEFAULTS)) {
    const v = raw.settings?.[k];
    if (typeof d === 'boolean') settings[k] = v === undefined ? d : !!v;
    else settings[k] = Number.isFinite(Number(v)) ? Number(v) : d;
  }
  const pens = Array.isArray(raw.pens) ? raw.pens.filter((p) => p && /^#[0-9a-f]{6}$/i.test(p.hex)).slice(0, 24)
    .map((p) => ({ name: String(p.name || 'Farbe').slice(0, 40), hex: p.hex.toLowerCase(), ...(p.off ? { off: true } : {}) })) : [];
  const lim = raw.limits && Number.isFinite(Number(raw.limits.neg)) && Number.isFinite(Number(raw.limits.pos)) && Number(raw.limits.pos) > Number(raw.limits.neg)
    ? { neg: Math.round(Number(raw.limits.neg)), pos: Math.round(Number(raw.limits.pos)) } : null;
  const tool = raw.toolOpts || {};
  return {
    format: PROFILE_FORMAT, version: PROFILE_VERSION, name: String(raw.name).slice(0, 60), savedAt: raw.savedAt || null,
    settings, limits: lim, egg: normalizeEgg(raw.egg || {}), pens,
    plotOpts: { marks: !!raw.plotOpts?.marks },
    toolOpts: { eraser: Number(tool.eraser) || 30, brush: Number(tool.brush) || 3 },
  };
}
