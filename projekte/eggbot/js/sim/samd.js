// Simulierter DEVIA / Arduino Zero: SAMD21 mit nativem USB und Arduino-SAM-BA-Bootloader.
// - Firmware-Modus: EggDuino-Protokoll wie beim Uno (geerbt), aber DTR löst keinen Reset aus.
// - 1200-Baud-Touch: Das USB-Gerät verschwindet und meldet sich als Bootloader neu (andere PID).
// - Bootloader: SAM-BA-Textprotokoll (N, V, w, W, S, R, X, Y, Z, G) wie bossac es nutzt.
// - Neustart über AIRCR: Bootloader verschwindet, die Firmware meldet sich als neues Port-Objekt.

import { SimulatedEggBot, makeFirmwareImage } from './device.js';
import { SimulatedSerialPort } from './port.js';

import { crc16 } from '../flash/samba.js';

const enc = new TextEncoder();
const crc16step = (b, crc) => crc16([b], crc);
export const SAMD_APP_USB = { usbVendorId: 0x2341, usbProductId: 0x804d };
export const SAMD_BOOT_USB = { usbVendorId: 0x2341, usbProductId: 0x004d };
const DID_SAMD21G18A = 0x10010305;
const PARAM_256K = (3 << 16) | 4096; // PSZ=3 (64 Byte), 4096 Seiten

/** Web-Serial-Attrappe, die USB-Geräte kommen und gehen lässt (Rechte bleiben erhalten wie in Chrome). */
export class SimulatedSerialApi extends EventTarget {
  constructor() { super(); this.present = new Set(); this.granted = new Set(); this.requests = 0; this.chooser = null; }
  attachPort(p) { this.present.add(p); this.dispatchEvent(Object.assign(new Event('connect'), { port: p })); }
  detachPort(p) { if (!this.present.delete(p)) return; p.dispatchEvent(new Event('disconnect')); }
  async getPorts() { return [...this.present].filter((p) => [...this.granted].some((g) => g === p || (g._usbKey && g._usbKey === p._usbKey))); }
  /** chooser(present) wählt wie der Nutzer im Chrome-Dialog einen Port aus. */
  async requestPort() {
    this.requests++;
    const p = this.chooser ? this.chooser([...this.present]) : [...this.present][0];
    if (!p) { const e = new Error('Kein Port gewählt'); e.name = 'NotFoundError'; throw e; }
    this.granted.add(p); return p;
  }
}

export class SimulatedSamdBoard extends SimulatedEggBot {
  /**
   * @param {object} o wie SimulatedEggBot, zusätzlich:
   * @param {SimulatedSerialApi} o.serialApi
   * @param {object} [o.faults] { noTouch, noExtensions, did, corruptWriteAt, ignoreResetCmd }
   */
  constructor(o = {}) {
    super({ ...o, firmwareVersion: null, usbInfo: SAMD_APP_USB });
    this.serialApi = o.serialApi || new SimulatedSerialApi();
    this.flash = new Uint8Array(0x40000).fill(0xff);
    for (let i = 0; i < 0x2000; i++) this.flash[i] = (i * 7 + 3) & 0xff; // Bootloader
    const v = o.firmwareVersion === undefined ? 'EBBv13_and_above Protocol emulated by Eggduino-Firmware V1.7 build local board devia' : o.firmwareVersion;
    if (v) this.flash.set(makeFirmwareImage(v, 4000), 0x2000);
    this.ram = new Uint8Array(0x8000);
    this.mode = 'app';
    this.dtr = false;
    this._sb = { buf: '', pending: null, ySrc: 0 };
    this._newAppPort();
  }

  get firmwareVersion() {
    const needle = enc.encode('EBBv13');
    for (let i = 0x2000; i < this.flash.length - needle.length; i++) {
      let ok = true; for (let k = 0; k < needle.length; k++) if (this.flash[i + k] !== needle[k]) { ok = false; break; }
      if (!ok) continue;
      let e = i; while (e < this.flash.length && this.flash[e] !== 0 && e - i < 140) e++;
      return new TextDecoder().decode(this.flash.subarray(i, e));
    }
    return null;
  }

  _newAppPort() {
    this.mode = 'app'; this.usbInfo = { ...SAMD_APP_USB };
    const p = new SimulatedSerialPort(this); p._usbKey = 'samd-app'; p.getInfo = () => ({ ...SAMD_APP_USB });
    this.appPort = p; this.serialApi.attachPort(p);
    this._resetState();
  }
  _newBootPort() {
    this.mode = 'bootloader'; this.usbInfo = { ...SAMD_BOOT_USB };
    const p = new SimulatedSerialPort(this); p._usbKey = 'samd-boot'; p.getInfo = () => ({ ...SAMD_BOOT_USB });
    this.bootPort = p; this.serialApi.attachPort(p);
    this._sb = { buf: '', pending: null, ySrc: 0 };
  }

  // Natives USB: DTR setzt nichts zurück. Öffnen ändert den Modus nicht.
  setDtr(on) { this.dtr = on; }
  reset() {}
  attach(port, baud) {
    if (!this.serialApi.present.has(port)) throw new DOMException('Das Gerät ist nicht mehr verbunden.', 'NetworkError');
    this.port = port; this.baud = baud;
  }
  detach() {
    const touched = this.mode === 'app' && this.baud === 1200 && !this.dtr && !this.faults.noTouch;
    this.port = null;
    if (touched) {
      const old = this.appPort; this.appPort = null;
      this.serialApi.detachPort(old);
      setTimeout(() => this._newBootPort(), 30);
    }
  }

  receive(bytes) {
    if (this.mode === 'app') { if (this.baud === 1200) return; this.baud = 115200; super.receive(bytes); return; }
    this._samba(bytes);
  }
  _send(text) {
    if (!this.port) return;
    this.port._deliver(typeof text === 'string' ? enc.encode(text) : text);
  }

  // ---------- SAM-BA ----------
  _mem(addr) {
    if (addr < this.flash.length) return { arr: this.flash, off: addr };
    if (addr >= 0x20000000 && addr < 0x20008000) return { arr: this.ram, off: addr - 0x20000000 };
    return null;
  }
  _samba(bytes) {
    const st = this._sb;
    for (const b of bytes) {
      if (st.pending) {
        const m = this._mem(st.pending.addr + st.pending.got);
        if (m) m.arr[m.off] = b;
        if (++st.pending.got >= st.pending.size) st.pending = null;
        continue;
      }
      const c = String.fromCharCode(b);
      if (c !== '#') { st.buf += c; continue; }
      const cmd = st.buf; st.buf = '';
      this._sambaCmd(cmd);
    }
  }
  _sambaCmd(cmd) {
    const op = cmd[0]; const args = cmd.slice(1).split(',').map((x) => parseInt(x, 16));
    const reply = (s) => this._send(s);
    switch (op) {
      case 'N': reply('\n\r'); break;
      case 'V': reply(this.faults.noExtensions ? 'v1.1 Nov  1 2015\n\r' : this.faults.noChecksum ? 'v2.0 [Arduino:XY] Mar  5 2016 17:46:52\n\r' : 'v2.0 [Arduino:XYZP] Mar  5 2016 17:46:52\n\r'); break;
      case 'w': {
        let v = 0;
        if (args[0] === 0x41002018) v = this.faults.did ?? DID_SAMD21G18A;
        else if (args[0] === 0x41004008) v = PARAM_256K;
        else { const m = this._mem(args[0]); if (m) v = m.arr[m.off] | (m.arr[m.off + 1] << 8) | (m.arr[m.off + 2] << 16) | (m.arr[m.off + 3] << 24); }
        this._send(Uint8Array.from([v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff]));
        break;
      }
      case 'W':
        if (args[0] === 0xe000ed0c && (args[1] >>> 16) === 0x05fa && !this.faults.ignoreResetCmd) {
          const old = this.bootPort; this.bootPort = null;
          setTimeout(() => { this.serialApi.detachPort(old); setTimeout(() => this._newAppPort(), 40); }, 5);
        }
        break;
      case 'S': this._sb.pending = { addr: args[0], size: args[1], got: 0 }; break;
      case 'R': {
        // Wie der echte Bootloader: im Sicherheitsmodus Flash-Lesezugriffe auf RAM 0x20005000 umleiten;
        // ab 64 Byte über USB kommen die Daten verfälscht an (Fehler, den bossac mit 63-Byte-Blöcken umgeht).
        const addr = this.faults.secure && args[0] < 0x20000000 ? 0x20005000 : args[0];
        const m = this._mem(addr); const data = m ? m.arr.slice(m.off, m.off + args[1]) : new Uint8Array(args[1]);
        if (args[1] >= 64) { data.copyWithin(1, 0); data[0] = 0x00; }
        this._send(data); break;
      }
      case 'Z': {
        let crc = 0; const m = this._mem(args[0]);
        for (let i = 0; i < args[1]; i++) crc = crc16step(m ? m.arr[m.off + i] : 0, crc);
        reply(`Z${crc.toString(16).toUpperCase().padStart(8, '0')}#\n\r`); break;
      }
      case 'X': for (let a = Math.max(0x2000, args[0]); a < this.flash.length; a++) this.flash[a] = 0xff; reply('X\n\r'); break;
      case 'Y':
        if (args[1] === 0) { this._sb.ySrc = args[0]; reply('Y\n\r'); break; }
        for (let i = 0; i < args[1]; i++) {
          const dst = args[0] + i; const src = this._mem(this._sb.ySrc + i);
          if (dst < 0x2000) continue; // Bootloader ist schreibgeschützt
          let v = src.arr[src.off];
          if (this.faults.corruptWriteAt === dst) v ^= 0x01;
          this.flash[dst] = v;
        }
        reply('Y\n\r'); break;
      case 'G': break;
      default: break;
    }
  }

  unplug() {
    this.plugged = false;
    for (const p of [this.appPort, this.bootPort]) if (p) { p._lost(); this.serialApi.detachPort(p); }
  }
}
