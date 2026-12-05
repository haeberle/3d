// Dünne Hülle um ein Web-Serial-SerialPort (oder den Simulator mit gleicher Schnittstelle).
// Liest fortlaufend, serialisiert Schreibzugriffe und meldet USB-Trennungen genau einmal.

import { DeviceError, ErrorCode, sleep } from './errors.js';

export const CONTROL_BAUD = 115200; // platformio.ini: monitor_speed, src/main.cpp: Serial.begin(115200)

export class SerialLink {
  /** @param {SerialPort} port */
  constructor(port) {
    this.port = port;
    this.isOpen = false;
    this.lost = null;
    this._closing = false;
    this._reader = null;
    this._readLoop = null;
    this._writeChain = Promise.resolve();
    this._dataListeners = new Set();
    this._lostListeners = new Set();
  }

  info() {
    try { return this.port.getInfo ? this.port.getInfo() : {}; } catch { return {}; }
  }

  async open(baudRate = CONTROL_BAUD) {
    await this.port.open({ baudRate, dataBits: 8, stopBits: 1, parity: 'none', flowControl: 'none', bufferSize: 4096 });
    this.isOpen = true;
    this._readLoop = this._runReadLoop();
  }

  onData(fn) { this._dataListeners.add(fn); return () => this._dataListeners.delete(fn); }
  onLost(fn) { this._lostListeners.add(fn); return () => this._lostListeners.delete(fn); }

  async _runReadLoop() {
    while (this.isOpen && this.port.readable) {
      const reader = this.port.readable.getReader();
      this._reader = reader;
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          if (value && value.length) for (const fn of this._dataListeners) fn(value);
        }
      } catch (err) {
        // Nicht-fatale Fehler (z. B. BreakError, Pufferüberlauf) liefern einen neuen readable-Stream.
        const fatal = !this.port.readable || err?.name === 'NetworkError';
        if (!this._closing && fatal) { this.markLost(err); return; }
        if (this._closing) return;
        continue;
      } finally {
        try { reader.releaseLock(); } catch { /* bereits gelöst */ }
        this._reader = null;
      }
      if (this._closing) return;
    }
    if (!this._closing) this.markLost(new Error('Lesekanal beendet'));
  }

  /** Wird bei USB-Trennung (Lesefehler oder navigator.serial "disconnect") aufgerufen. */
  markLost(cause) {
    if (this.lost || this._closing) return;
    this.lost = new DeviceError(ErrorCode.DISCONNECTED, 'Die USB-Verbindung zum Arduino wurde getrennt.', { cause: String(cause?.message || cause || '') });
    this.isOpen = false;
    for (const fn of this._lostListeners) fn(this.lost);
  }

  /** @param {Uint8Array|string} data */
  write(data) {
    const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
    const run = async () => {
      if (this.lost) throw this.lost;
      if (!this.isOpen || !this.port.writable) throw new DeviceError(ErrorCode.CLOSED, 'Die serielle Verbindung ist geschlossen.');
      const writer = this.port.writable.getWriter();
      try {
        await writer.write(bytes);
      } catch (err) {
        this.markLost(err);
        throw this.lost || err;
      } finally {
        try { writer.releaseLock(); } catch { /* ignorieren */ }
      }
    };
    const p = this._writeChain.then(run, run);
    this._writeChain = p.catch(() => {});
    return p;
  }

  async setSignals(signals) {
    if (!this.isOpen) throw new DeviceError(ErrorCode.CLOSED, 'Die serielle Verbindung ist geschlossen.');
    await this.port.setSignals(signals);
  }

  /**
   * Löst über DTR/RTS einen Reset aus (Auto-Reset-Schaltung des Uno: fallende Flanke an DTR#).
   * Entspricht dem Ablauf von avrdude ("arduino"-Programmer): Signale aus, kurz warten, Signale an.
   */
  async pulseReset({ lowMs = 250, settleMs = 50 } = {}) {
    await this.setSignals({ dataTerminalReady: false, requestToSend: false });
    await sleep(lowMs);
    await this.setSignals({ dataTerminalReady: true, requestToSend: true });
    await sleep(settleMs);
  }

  async close() {
    if (this._closing) return;
    this._closing = true;
    const wasOpen = this.isOpen;
    this.isOpen = false;
    try { if (this._reader) await this._reader.cancel(); } catch { /* ignorieren */ }
    try { await this._readLoop; } catch { /* ignorieren */ }
    try { await this._writeChain; } catch { /* ignorieren */ }
    if (wasOpen || this.lost) {
      try { await this.port.close(); } catch { /* Port evtl. schon weg */ }
    }
  }
}
