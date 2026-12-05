import { AppController } from './app/controller.js';
import { bindUi } from './app/ui.js';
import { parseSvgText } from './plot/svg.js';

const fetchText = async (url) => {
  const r = await fetch(new URL(url, document.baseURI), { cache: 'no-cache' });
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return r.text();
};

const fetchBytes = async (url) => {
  const r = await fetch(new URL(url, document.baseURI), { cache: 'no-cache' });
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return new Uint8Array(await r.arrayBuffer());
};

let storage = null;
try { storage = window.localStorage; } catch { /* gesperrt */ }

const app = new AppController({
  serial: 'serial' in navigator ? navigator.serial : undefined,
  parseSvg: parseSvgText,
  fetchText,
  fetchBytes,
  storage,
});
if (new URLSearchParams(location.search).has('demo') || !('serial' in navigator)) app.setMode('demo');
bindUi(app);
window.eggduino = app; // für Fehlersuche in der Konsole
