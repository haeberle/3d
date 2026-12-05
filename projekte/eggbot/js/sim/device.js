// Simulierter EggBot: Arduino Uno mit Optiboot-Bootloader und EggDuino-Firmware.
// Bildet das Antwortverhalten von src/main.cpp nach (inkl. DBG-Zeilen nach "OK", "v" ohne "OK",
// "unknown CMD", Stiftgrenzen, blockierende Bewegungen) und das STK500v1-Verhalten von Optiboot.
// Wird für Tests und für den Demo-Modus verwendet. Er spricht nie mit echter Hardware.

const enc = new TextEncoder();

export const DEFAULT_SIM_VERSION = 'EBBv13_and_above Protocol emulated by Eggduino-Firmware V1.7 build local';

/** Erzeugt ein Flash-Abbild, in dem eine Versionszeile steht (so "liest" der Simulator die Firmware). */
export function makeFirmwareImage(version = DEFAULT_SIM_VERSION, size = 2048) {
  const img = new Uint8Array(Math.max(size, version.length + 64));
  for (let i = 0; i < img.length; i++) img[i] = (i * 31 + 7) & 0xff; // Füllmuster ohne 0xFF-Seiten
  img.set(enc.encode(version + '\0'), 256);
  return img;
}

function versionFromFlash(flash) {
  const needle = enc.encode('EBBv13');
  outer: for (let i = 0; i < flash.length - needle.length; i++) {
    for (let k = 0; k < needle.length; k++) if (flash[i + k] !== needle[k]) continue outer;
    let end = i; while (end < flash.length && flash[end] !== 0 && end - i < 120) end++;
    return new TextDecoder().decode(flash.subarray(i, end));
  }
  return null;
}

export class SimulatedEggBot {
  /**
   * @param {object} [o]
   * @param {string|null} [o.firmwareVersion] Versionszeile der installierten Firmware; null = leerer Flash
   * @param {number} [o.timeScale] Faktor für Bewegungs- und Wartezeiten (0 = sofort)
   * @param {number} [o.bootWindowMs] Optiboot-Fenster nach Reset
   * @param {object} [o.faults] { noBootloader, corruptWriteAt, signature, hangAfterCommands, ignoreCommands }
   * @param {object} [o.usbInfo]
   */
  constructor(o = {}) {
    this.timeScale = o.timeScale ?? 0;
    this.bootWindowMs = o.bootWindowMs ?? 1000;
    this.appStartMs = o.appStartMs ?? 30;
    this.faults = { ...(o.faults || {}) };
    this.usbInfo = o.usbInfo || { usbVendorId: 0x2341, usbProductId: 0x0043 };
    this.flash = new Uint8Array(32768).fill(0xff);
    const v = o.firmwareVersion === undefined ? DEFAULT_SIM_VERSION : o.firmwareVersion;
    if (v) this.flash.set(makeFirmwareImage(v));
    this.eeprom = { penUp: 5, penDown: 20, limNeg: -400, limPos: 200 };
    this.mode = 'off';
    this.port = null;
    this.baud = 0;
    this.dtr = false;
    this.received = [];      // alle empfangenen Firmware-Befehle (für Tests)
    this.segments = [];      // gezeichnete Linien {rot0,pen0,rot1,pen1}
    this.listeners = new Set();
    this.plugged = true;
    this._resetState();
  }

  get firmwareVersion() { return versionFromFlash(this.flash); }
  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  _emitEvent(e) { for (const fn of this.listeners) fn(e); }

  _resetState() {
    this.pos = { rot: 0, pen: 0 };
    this.penIsUp = true;
    this.motorsOn = false;
    this.limitsOn = true;
    this.busyUntil = 0;
    this._line = '';
    this._chain = Promise.resolve();
    this._boot = { buf: [], addr: 0, prog: false };
    this._epoch = (this._epoch || 0) + 1;
  }

  // ---------- Anbindung an den simulierten Port ----------

  attach(port, baud) { this.port = port; this.baud = baud; }
  detach() { this.port = null; this.mode = 'off'; clearTimeout(this._bootTimer); this._epoch++; }

  setDtr(on) {
    const falling = on && !this.dtr; // DTR aktiv → DTR#-Leitung fällt → Reset über 100-nF-Kondensator
    this.dtr = on;
    if (falling) this.reset();
  }

  reset() {
    clearTimeout(this._bootTimer);
    this._resetState();
    this.mode = 'bootloader';
    this._emitEvent({ type: 'reset' });
    this._armBootTimeout();
  }

  _armBootTimeout() {
    clearTimeout(this._bootTimer);
    this._bootTimer = setTimeout(() => this._startApp(), this.bootWindowMs);
  }

  _startApp() {
    clearTimeout(this._bootTimer);
    this.mode = 'app';
    const epoch = this._epoch;
    if (!this.firmwareVersion) return; // leerer Flash: Optiboot springt ins Leere, keine Ausgabe
    setTimeout(() => { if (epoch === this._epoch) this._send('DBG motors OFF\r\n'); }, this.appStartMs);
  }

  _send(text) {
    if (!this.port || !this.plugged) return;
    const bytes = typeof text === 'string' ? enc.encode(text) : text;
    if (this.baud !== 115200) { this.port._deliver(bytes.map((b) => b ^ 0x5a)); return; } // falsche Baudrate → Datenmüll
    this.port._deliver(bytes);
  }

  receive(bytes) {
    if (!this.plugged || this.baud !== 115200) return;
    if (this.mode === 'bootloader') { if (!this.faults.noBootloader) this._bootBytes(bytes); return; }
    if (this.mode !== 'app' || !this.firmwareVersion) return;
    for (const b of bytes) {
      const c = String.fromCharCode(b);
      if (c === '\r') { const line = this._line; this._line = ''; this._queueLine(line); }
      else if (b >= 0x20 && b < 0x7f && this._line.length < 63) this._line += c;
    }
  }

  unplug() {
    this.plugged = false;
    clearTimeout(this._bootTimer);
    this._epoch++;
    this.port?._lost();
    this._emitEvent({ type: 'unplug' });
  }

  // ---------- Optiboot (STK500v1) ----------

  _bootBytes(bytes) {
    const st = this._boot;
    st.buf.push(...bytes);
    this._armBootTimeout(); // Optiboot setzt den Watchdog bei jedem Zeichen zurück
    const need = (cmd) => ({ 0x30: 2, 0x41: 3, 0x42: 22, 0x45: 7, 0x50: 2, 0x51: 2, 0x55: 4, 0x75: 2, 0x74: 5 }[cmd]);
    for (;;) {
      if (!st.buf.length) return;
      const cmd = st.buf[0];
      let len = need(cmd);
      if (cmd === 0x64) {
        if (st.buf.length < 4) return;
        len = 4 + ((st.buf[1] << 8) | st.buf[2]) + 1;
      }
      if (len === undefined) len = 2;
      if (st.buf.length < len) return;
      const pkt = st.buf.splice(0, len);
      if (pkt[len - 1] !== 0x20) { this._startApp(); return; } // verifySpace() schlägt fehl → Watchdog-Reset → App
      const ok = (data = []) => this._send(Uint8Array.from([0x14, ...data, 0x10]));
      switch (cmd) {
        case 0x30: ok(); break;
        case 0x41: ok([pkt[1] === 0x81 ? 4 : pkt[1] === 0x82 ? 4 : 0x03]); break;
        case 0x75: ok(this.faults.signature || [0x1e, 0x95, 0x0f]); break;
        case 0x55: st.addr = ((pkt[2] << 8) | pkt[1]) * 2; ok(); break;
        case 0x64: {
          const data = pkt.slice(4, len - 1);
          for (let i = 0; i < data.length; i++) {
            const a = st.addr + i;
            let v = data[i];
            if (this.faults.corruptWriteAt === a) v ^= 0x01;
            if (a < this.flash.length) this.flash[a] = v;
          }
          ok(); break;
        }
        case 0x74: {
          const n = (pkt[1] << 8) | pkt[2];
          ok([...this.flash.subarray(st.addr, st.addr + n)]); break;
        }
        case 0x51: ok(); setTimeout(() => this._startApp(), 5); break;
        default: ok(); break;
      }
    }
  }

  // ---------- EggDuino-Firmware ----------

  _queueLine(line) {
    const epoch = this._epoch;
    this._chain = this._chain.then(() => (epoch === this._epoch ? this._handle(line, epoch) : null)).catch(() => {});
  }

  _wait(ms) { return ms > 0 ? new Promise((r) => setTimeout(r, ms)) : Promise.resolve(); }
  async _waitMove() { await this._wait(this.busyUntil - Date.now()); }

  async _handle(line, epoch) {
    const [op, ...args] = line.split(',');
    this.received.push(line);
    this._emitEvent({ type: 'command', line });
    if (this.faults.hangAfterCommands !== undefined && this.received.length > this.faults.hangAfterCommands) return;
    if (this.faults.ignoreCommands?.includes(op)) return;
    const out = (s) => { if (epoch === this._epoch) this._send(s + '\r\n'); };
    const ack = () => out('OK');
    const err = () => out('unknown CMD');
    const n = (i) => (args[i] === undefined ? null : parseInt(args[i], 10) || 0);
    const motorsOn = () => { if (!this.motorsOn) { this.motorsOn = true; out('DBG motors ON'); } };
    const ts = this.timeScale;
    switch (op) {
      case 'v': out(this.firmwareVersion); break;
      case 'QT': out(`${this.eeprom.limNeg},${this.eeprom.limPos}`); ack(); break;
      case 'QP': out(this.penIsUp ? '1' : '0'); ack(); break;
      case 'QD': out(`DBG motors=${this.motorsOn ? 'ON' : 'OFF'} enablePin=x penUp=${this.eeprom.penUp} penDown=${this.eeprom.penDown} penState=0 rotTarget=0 penTarget=0 rotPos=${this.pos.rot} penPos=${this.pos.pen} limits=${this.limitsOn ? 'ON' : 'OFF'} penLimNeg=${this.eeprom.limNeg} penLimPos=${this.eeprom.limPos}`); ack(); break;
      case 'EM': {
        if (n(0) === null) { err(); break; }
        const v = args.length > 1 ? n(1) : n(0);
        if (v === 1) { this.motorsOn = true; out('DBG motors ON'); ack(); } else if (v === 0) { this.motorsOn = false; out('DBG motors OFF'); ack(); } else err();
        break;
      }
      case 'SC': {
        if (args.length < 2) { err(); break; }
        const c = n(0); const v = n(1);
        if (c === 4) this.eeprom.penDown = Math.trunc((v - 6000) / 133.3);
        else if (c === 5) this.eeprom.penUp = Math.trunc((v - 6000) / 133.3);
        else if (![6, 7, 11, 12].includes(c)) { err(); break; }
        ack(); break;
      }
      case 'SP': {
        await this._waitMove();
        const c = n(0);
        if (c !== 0 && c !== 1) { err(); break; }
        this.penIsUp = c === 0;
        this._emitEvent({ type: 'pen', up: this.penIsUp });
        ack();
        this.busyUntil = Date.now() + (args.length > 1 ? n(1) : 500) * ts;
        break;
      }
      case 'SM': {
        await this._waitMove();
        if (args.length < 3) { err(); break; }
        const dur = n(0); let pen = n(1); const rot = n(2);
        ack();
        if (pen === 0 && rot === 0) { this.busyUntil = Date.now() + dur * ts; break; }
        motorsOn();
        if (this.limitsOn && this.eeprom.limNeg !== this.eeprom.limPos) {
          const t = this.pos.pen + pen;
          if (t < this.eeprom.limNeg) { pen = this.eeprom.limNeg - this.pos.pen; out('DBG PEN CLAMPED to min'); }
          else if (t > this.eeprom.limPos) { pen = this.eeprom.limPos - this.pos.pen; out('DBG PEN CLAMPED to max'); }
        }
        out(`DBG SM dur=${dur} pen=${pen} rot=${rot} penPos=${this.pos.pen}`);
        const from = { ...this.pos };
        this.pos = { rot: this.pos.rot + rot, pen: this.pos.pen + pen };
        if (!this.penIsUp) this.segments.push({ rot0: from.rot, pen0: from.pen, rot1: this.pos.rot, pen1: this.pos.pen });
        this._emitEvent({ type: 'move', from, to: { ...this.pos }, draw: !this.penIsUp, dur });
        this.busyUntil = Date.now() + dur * ts;
        break;
      }
      case 'HM': await this._waitMove(); this.pos = { rot: 0, pen: 0 }; ack(); break;
      case 'GH': {
        motorsOn();
        const from = { ...this.pos };
        const ms = (Math.max(Math.abs(this.pos.rot), Math.abs(this.pos.pen)) / 400) * 1000;
        await this._wait(ms * ts);
        this.pos = { rot: 0, pen: 0 };
        this._emitEvent({ type: 'move', from, to: { ...this.pos }, draw: !this.penIsUp, dur: ms });
        if (!this.penIsUp) this.segments.push({ rot0: from.rot, pen0: from.pen, rot1: 0, pen1: 0 });
        ack(); break;
      }
      case 'TL': if (n(0) === null) { err(); break; } this.limitsOn = n(0) !== 0; out(`DBG limits ${this.limitsOn ? 'ON' : 'OFF'}`); ack(); break;
      case 'PL': {
        if (args.length < 2) { err(); break; }
        this.eeprom.limNeg = Math.min(n(0), n(1)); this.eeprom.limPos = Math.max(n(0), n(1));
        out(`DBG limits set min=${this.eeprom.limNeg} max=${this.eeprom.limPos}`); ack(); break;
      }
      case 'TP': await this._waitMove(); this.penIsUp = !this.penIsUp; ack(); break;
      case 'SE': case 'PO': case 'NI': case 'ND': case 'SN': case 'SL': ack(); break;
      case 'QN': case 'QL': case 'QB': out('0'); ack(); break;
      default: err();
    }
  }
}
