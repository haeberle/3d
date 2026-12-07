// USB-Verbindung zum Grove Beginner Kit über Web Serial (Chrome/Edge).
// Flashen einer HEX-Datei nutzt den geprüften STK500-Flasher der EggBot-Steuerung (Optiboot, 115200 Baud).

import { flashUno } from '/projekte/eggbot/js/flash/flasher.js';
import { parseIntelHex } from '/projekte/eggbot/js/flash/intelhex.js';
import { identifyUsb } from '/projekte/eggbot/js/flash/boards.js';
import { SerialLink } from '/projekte/eggbot/js/serial/link.js';
import { sleep } from '/projekte/eggbot/js/serial/errors.js';
import { frame } from './compiler.js';

export const supported = () => 'serial' in navigator;
const BASE = new URL('../firmware/', import.meta.url);

export class NeedsBlockFirmware extends Error {}

/** Hält den gewählten Port und eine offene Monitor-Verbindung. */
export class Board {
  constructor({ onLine = () => {}, onStatus = () => {} } = {}) {
    this.port = null; this.link = null; this.baud = 0;
    this.onLine = onLine; this.onStatus = onStatus;
    this._buf = ''; this._waiters = [];
    this._dec = new TextDecoder();
    if (supported()) navigator.serial.addEventListener('disconnect', (e) => { if (e.target === this.port) { this.link = null; this.onStatus('getrennt'); } });
  }

  /** Port wählen (ein bereits erlaubter wird ohne Dialog wiederverwendet). */
  async choose(force = false) {
    if (!supported()) throw new Error('Dieser Browser kann nicht mit USB-Geräten sprechen. Bitte Chrome oder Edge am Computer verwenden.');
    if (this.port && !force) return this.port;
    if (!force) { const ports = await navigator.serial.getPorts(); if (ports.length === 1) { this.port = ports[0]; return this.port; } }
    this.port = await navigator.serial.requestPort();
    return this.port;
  }
  usbInfo() { try { return identifyUsb(this.port?.getInfo?.() || {}); } catch { return null; } }

  async close() {
    const l = this.link; this.link = null; this.baud = 0;
    if (l) await l.close();
    this._buf = '';
  }

  /** Öffnet den Monitor (setzt das Board über DTR zurück, wie die Arduino IDE). */
  async monitor(baud) {
    await this.choose();
    if (this.link && this.baud === baud) return;
    await this.close();
    const link = new SerialLink(this.port);
    await link.open(baud);
    this.link = link; this.baud = baud;
    link.onData((bytes) => this._feed(bytes));
    link.onLost(() => { if (this.link === link) { this.link = null; this.onStatus('getrennt'); } });
    await link.pulseReset({ lowMs: 100, settleMs: 20 });
    this.onStatus('verbunden', baud);
  }

  _feed(bytes) {
    this._buf += this._dec.decode(bytes, { stream: true });
    let i;
    while ((i = this._buf.indexOf('\n')) >= 0) {
      const line = this._buf.slice(0, i).replace(/\r$/, ''); this._buf = this._buf.slice(i + 1);
      this._waiters = this._waiters.filter((w) => !(w.re.test(line) && (w.resolve(line), true)));
      this.onLine(line);
    }
    if (this._buf.length > 400) { this.onLine(this._buf); this._buf = ''; }
  }

  waitLine(re, ms) {
    return new Promise((resolve) => {
      const w = { re, resolve };
      this._waiters.push(w);
      setTimeout(() => { this._waiters = this._waiters.filter((x) => x !== w); resolve(null); }, ms);
    });
  }

  /** HEX-Datei aus firmware/ laden und aufs Board schreiben. */
  async flash(file, onProgress) {
    await this.choose();
    await this.close();
    const res = await fetch(new URL(file, BASE));
    if (!res.ok) throw new Error(`Firmware „${file}“ konnte nicht geladen werden (HTTP ${res.status}).`);
    const { data } = parseIntelHex(await res.text(), 32768);
    this.onStatus('flashen');
    const r = await flashUno(this.port, data, { onProgress });
    this.onStatus('bereit');
    return r;
  }

  /** Block-Programm übertragen. Wirft NeedsBlockFirmware, wenn das Board nicht antwortet. */
  async sendProgram(bytes) {
    await this.choose();
    if (!(this.link && this.baud === 115200 && this.hasBlockFirmware)) {
      let hello;
      if (this.link && this.baud === 115200) hello = await this.info();   // Monitor schon offen: nachfragen
      else {
        const waiting = this.waitLine(/^#GBK /, 3500);                   // Öffnen setzt das Board zurück
        await this.monitor(115200);
        hello = await waiting;
      }
      this.hasBlockFirmware = !!hello;
      if (!hello) throw new NeedsBlockFirmware('Auf dem Board läuft noch keine Grove-Block-Firmware.');
      await sleep(100);
    }
    const ok = this.waitLine(/^#(OK|ERR)/, 3000);
    await this.link.write(frame('W', bytes));
    const ans = await ok;
    if (!ans) { this.hasBlockFirmware = false; throw new NeedsBlockFirmware('Das Board hat nicht geantwortet.'); }
    if (ans.startsWith('#ERR')) throw new Error(`Übertragung fehlgeschlagen (${ans.slice(5)}). Bitte noch einmal versuchen.`);
    return Number(ans.slice(4)) || bytes.length;
  }

  async info() {
    if (!this.link) return null;
    const p = this.waitLine(/^#GBK /, 1500);
    await this.link.write(frame('I'));
    return p;
  }
  async stopProgram() { if (this.link) await this.link.write(frame('S')); }
}
