// Kompilieren und Hochladen über den Codecraft Assistant von Seeed (läuft lokal auf dem PC).
// Schnittstelle wie im quelloffenen Codecraft (github.com/Seeed-Studio/CodeCraft, vm/src/io/communicate):
// socket.io 2.x an http://localhost:62377, Pfad /codecraft/scoketio/main, nur WebSocket.
//   Server → 'server-connect' {errCode}   (errCode -1: Assistant ist schon mit einem anderen Fenster verbunden)
//   → send {method:'scan'}                  ← message {method:'device-scan', data:[{comName, vendorId, productId, …}]}
//   → send {method:'compile', data:{comName, compiler:'arduino', data:{code, type:'arduino-uno'}}}
//                                           ← message {method:'compile-resp', data:{compileSucc, compileType, content}}
// Die Schnittstelle ist nicht offiziell dokumentiert; Seeed kann sie ändern.

const ASSISTANT = 'http://localhost:62377';
const PATH = '/codecraft/scoketio/main';

export class AssistantError extends Error {
  constructor(code, message, log) { super(message); this.code = code; this.log = log || ''; }
}

let ioLoaded = null;
function loadIo() {
  if (window.io) return Promise.resolve();
  if (!ioLoaded) {
    ioLoaded = new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = new URL('../vendor/socket.io/socket.io.js', import.meta.url).href;
      s.onload = res; s.onerror = () => { ioLoaded = null; rej(new Error('socket.io')); };
      document.head.appendChild(s);
    });
  }
  return ioLoaded;
}

/** Bevorzugte Anschlüsse: Grove Kit (CP210x), CH340, Arduino. */
const RANK = { '10c4': 0, '1a86': 1, '2341': 2, '2a03': 2 };
function pickPort(list, wanted) {
  const ports = (list || []).filter((p) => p && p.comName);
  if (wanted) { const w = ports.find((p) => p.comName === wanted); if (w) return w; }
  return ports.sort((a, b) => (RANK[(a.vendorId || '').toLowerCase()] ?? 9) - (RANK[(b.vendorId || '').toLowerCase()] ?? 9))[0] || null;
}

/**
 * @param {string} code  Arduino-Sketch
 * @param {{onStatus?: (text:string)=>void, comName?: string}} [opt]
 * @returns {Promise<{comName: string, log: string}>}
 */
export async function compileAndUpload(code, { onStatus = () => {}, comName } = {}) {
  try { await loadIo(); } catch { throw new AssistantError('load', 'Die Verbindungsbibliothek konnte nicht geladen werden.'); }
  onStatus('Suche den Codecraft Assistant …');
  const socket = window.io(ASSISTANT, { path: PATH, transports: ['websocket'], upgrade: false, reconnection: false, timeout: 2500, autoConnect: false });
  const waitFor = (pred, ms, timeoutErr) => new Promise((resolve, reject) => {
    const t = setTimeout(() => { off(); reject(timeoutErr); }, ms);
    const onMsg = (m) => { if (pred(m)) { off(); resolve(m); } };
    const onDisc = () => { off(); reject(new AssistantError('disconnect', 'Die Verbindung zum Codecraft Assistant wurde getrennt.')); };
    const off = () => { clearTimeout(t); socket.off('message', onMsg); socket.off('disconnect', onDisc); };
    socket.on('message', onMsg); socket.on('disconnect', onDisc);
  });
  try {
    await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new AssistantError('not-running', 'Der Codecraft Assistant antwortet nicht. Läuft er? (Symbol im Infobereich der Taskleiste)')), 3000);
      socket.on('connect_error', () => { clearTimeout(t); reject(new AssistantError('not-running', 'Der Codecraft Assistant ist nicht erreichbar. Bitte starten – oder installieren über ide.tinkergen.com.')); });
      socket.on('server-connect', (resp) => {
        clearTimeout(t);
        if (resp && resp.errCode === -1) reject(new AssistantError('busy', 'Der Codecraft Assistant ist schon mit einem anderen Fenster verbunden (z. B. Codecraft). Dort trennen und erneut versuchen.'));
        else resolve();
      });
      socket.open();
    });
    onStatus('Codecraft Assistant gefunden, suche das Board …');
    const scanP = waitFor((m) => m && m.method === 'device-scan', 5000, new AssistantError('scan', 'Der Assistant hat keine Anschlüsse gemeldet.'));
    socket.send({ method: 'scan' });
    const scan = await scanP;
    const port = pickPort(scan.data, comName);
    if (!port) throw new AssistantError('no-board', 'Der Assistant findet kein Board. Ist es per USB angeschlossen und der Treiber installiert?');
    onStatus(`Kompiliere und lade auf ${port.comName} … (das dauert beim ersten Mal bis zu einer Minute)`);
    const resP = waitFor((m) => m && m.method === 'compile-resp', 180000, new AssistantError('timeout', 'Kompilieren dauert zu lange – Abbruch nach 3 Minuten.'));
    socket.send({ method: 'compile', data: { comName: port.comName, compiler: 'arduino', data: { code, type: 'arduino-uno' } } });
    const res = (await resP).data || {};
    const log = typeof res.content === 'object' ? JSON.stringify(res.content, null, 1) : String(res.content ?? '');
    if (!res.compileSucc) {
      throw new AssistantError(res.compileType === 'upload' || /upload|avrdude/i.test(log) ? 'upload' : 'compile',
        res.compileType === 'upload' || /avrdude/i.test(log) ? 'Kompiliert, aber das Hochladen ist fehlgeschlagen.' : 'Der Code liess sich nicht kompilieren.', log);
    }
    return { comName: port.comName, log };
  } finally {
    try { socket.close(); } catch { /* schon zu */ }
  }
}
