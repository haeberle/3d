// Zeilenprotokoll der EggDuino-Firmware (src/main.cpp, lib/SerialCommand):
//  - Befehle enden mit "\r", Argumente sind durch "," getrennt (SerialCommand: term '\r', delim ",").
//  - Antworten enden mit "\r\n". Erfolgreiche Befehle enden mit "OK", Fehler mit "unknown CMD".
//  - "v" antwortet nur mit der Versionszeile, ohne "OK".
//  - "DBG ..."-Zeilen können jederzeit kommen, auch NACH dem "OK" (SM, EM), und gehören
//    deshalb nie zur Antwort des aktuellen Befehls – ausser bei "QD", dessen Antwort selbst mit "DBG" beginnt.
// Es läuft immer höchstens ein Befehl; jeder Befehl hat eine Zeitüberschreitung.
// Nach einer Zeitüberschreitung oder Trennung ist der Kanal dauerhaft tot: Es wird nichts mehr gesendet.

import { DeviceError, ErrorCode } from '../serial/errors.js';

export class EbbChannel {
  /**
   * @param {import('../serial/link.js').SerialLink} link
   * @param {{log?: (type:string, text:string)=>void}} [opts]
   */
  constructor(link, { log = () => {} } = {}) {
    this.link = link;
    this.log = log;
    this.dead = null;
    this._text = '';
    this._current = null;
    this._queue = [];
    this._decoder = new TextDecoder();
    this._unsubData = link.onData((bytes) => this._onBytes(bytes));
    this._unsubLost = link.onLost((err) => this.kill(err));
  }

  _onBytes(bytes) {
    this._text += this._decoder.decode(bytes, { stream: true });
    let idx;
    while ((idx = this._text.search(/\r?\n/)) >= 0) {
      const line = this._text.slice(0, idx).replace(/\r$/, '');
      this._text = this._text.slice(idx + (this._text[idx] === '\r' ? 2 : 1));
      if (line.trim() !== '') this._onLine(line.trim());
    }
    if (this._text.length > 4096) this._text = this._text.slice(-1024); // Schutz vor Endlos-Müll
  }

  _onLine(line) {
    const cur = this._current;
    const isDbg = line.startsWith('DBG');
    this.log(isDbg ? 'dbg' : 'rx', line);
    if (!cur) return; // unaufgeforderte Zeile, z. B. Boot-Ausgabe
    if (cur.kind === 'version') {
      if (/EBB|Eggduino/i.test(line)) this._finish(null, [line]);
      return;
    }
    if (isDbg && cur.kind !== 'debug') return;
    if (line === 'OK') { this._finish(null, cur.lines); return; }
    if (line.startsWith('unknown CMD')) {
      this._finish(new DeviceError(ErrorCode.FIRMWARE_REJECTED, `Die Firmware hat den Befehl „${cur.cmd}“ abgelehnt.`, { cmd: cur.cmd }));
      return;
    }
    cur.lines.push(line);
  }

  _finish(err, lines) {
    const cur = this._current;
    if (!cur) return;
    clearTimeout(cur.timer);
    this._current = null;
    if (err) cur.reject(err); else cur.resolve(lines);
    this._pump();
  }

  /**
   * @param {string} cmd  ohne Abschlusszeichen
   * @param {{timeoutMs?: number, kind?: 'command'|'version'|'debug'}} [opts]
   * @returns {Promise<string[]>} Antwortzeilen ohne "OK"
   */
  send(cmd, { timeoutMs = 3000, kind = 'command' } = {}) {
    if (this.dead) return Promise.reject(this.dead);
    if (cmd.length > 60) return Promise.reject(new Error('Befehl zu lang für den Firmware-Puffer (63 Zeichen).'));
    return new Promise((resolve, reject) => {
      this._queue.push({ cmd, timeoutMs, kind, resolve, reject, lines: [] });
      this._pump();
    });
  }

  _pump() {
    if (this._current || this.dead || this._queue.length === 0) return;
    const cur = this._queue.shift();
    this._current = cur;
    cur.timer = setTimeout(() => {
      const err = new DeviceError(ErrorCode.TIMEOUT,
        `Keine Antwort der Firmware auf „${cur.cmd}“ innerhalb von ${(cur.timeoutMs / 1000).toFixed(1)} s. Die Verbindung wurde aus Sicherheitsgründen getrennt.`,
        { cmd: cur.cmd });
      this.kill(err);
    }, cur.timeoutMs);
    this.log('tx', cur.cmd);
    this.link.write(cur.cmd + '\r').catch((err) => this.kill(err));
  }

  /** Beendet den Kanal endgültig; alle offenen und wartenden Befehle schlagen fehl. */
  kill(err) {
    if (this.dead) return;
    this.dead = err instanceof DeviceError ? err : new DeviceError(ErrorCode.CLOSED, 'Die serielle Verbindung ist geschlossen.', { cause: String(err?.message || err) });
    const pending = [];
    if (this._current) { clearTimeout(this._current.timer); pending.push(this._current); this._current = null; }
    pending.push(...this._queue.splice(0));
    for (const p of pending) p.reject(this.dead);
    this._unsubData();
    this._unsubLost();
  }

  /** Wartende (noch nicht gesendete) Befehle verwerfen, z. B. beim Abbrechen. */
  dropQueued(err) {
    for (const p of this._queue.splice(0)) p.reject(err);
  }
}
