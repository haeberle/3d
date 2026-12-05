// STK500v1 (Atmel AVR061), soweit Optiboot es implementiert. Jeder Befehl endet mit CRC_EOP (0x20);
// jede Antwort beginnt mit STK_INSYNC (0x14) und endet mit STK_OK (0x10).

import { DeviceError, ErrorCode, sleep } from '../serial/errors.js';

export const STK = Object.freeze({
  OK: 0x10, INSYNC: 0x14, NOSYNC: 0x15, CRC_EOP: 0x20,
  GET_SYNC: 0x30, GET_PARAMETER: 0x41, ENTER_PROGMODE: 0x50, LEAVE_PROGMODE: 0x51,
  LOAD_ADDRESS: 0x55, PROG_PAGE: 0x64, READ_PAGE: 0x74, READ_SIGN: 0x75,
  PARAM_SW_MAJOR: 0x81, PARAM_SW_MINOR: 0x82,
});

/** Sammelt eingehende Bytes und liefert sie mit Zeitlimit aus. */
export class ByteQueue {
  constructor(link) {
    this.buf = []; this.waiter = null; this.error = null;
    this._unsub = link.onData((bytes) => { for (const b of bytes) this.buf.push(b); this._wake(); });
    this._unsubLost = link.onLost((err) => { this.error = err; this._wake(); });
  }
  _wake() { if (this.waiter) { const w = this.waiter; this.waiter = null; w(); } }
  clear() { this.buf.length = 0; }
  async read(n, timeoutMs) {
    const deadline = Date.now() + timeoutMs;
    while (this.buf.length < n) {
      if (this.error) throw this.error;
      const left = deadline - Date.now();
      if (left <= 0) return null;
      await new Promise((r) => { this.waiter = r; setTimeout(r, left); });
    }
    return Uint8Array.from(this.buf.splice(0, n));
  }
  dispose() { this._unsub(); this._unsubLost(); }
}

export class Stk500 {
  /** @param {import('../serial/link.js').SerialLink} link */
  constructor(link, { timeoutMs = 400 } = {}) {
    this.link = link; this.q = new ByteQueue(link); this.timeoutMs = timeoutMs;
  }

  async _cmd(bytes, replyLen = 0, what = 'Befehl', timeoutMs = this.timeoutMs) {
    await this.link.write(Uint8Array.from([...bytes, STK.CRC_EOP]));
    const head = await this.q.read(1, timeoutMs);
    if (!head) throw new DeviceError(ErrorCode.FLASH_PROTOCOL, `Bootloader antwortet nicht (${what}).`);
    if (head[0] !== STK.INSYNC) throw new DeviceError(ErrorCode.FLASH_PROTOCOL, `Bootloader nicht synchron bei ${what} (0x${head[0].toString(16)}).`);
    const data = replyLen ? await this.q.read(replyLen, timeoutMs) : new Uint8Array(0);
    if (!data) throw new DeviceError(ErrorCode.FLASH_PROTOCOL, `Unvollständige Antwort bei ${what}.`);
    const tail = await this.q.read(1, timeoutMs);
    if (!tail || tail[0] !== STK.OK) throw new DeviceError(ErrorCode.FLASH_PROTOCOL, `Bootloader meldet Fehler bei ${what}.`);
    return data;
  }

  /** Versucht mehrfach GET_SYNC, solange das Bootloader-Fenster nach dem Reset offen ist. */
  async sync({ attempts = 10, intervalMs = 50 } = {}) {
    for (let i = 0; i < attempts; i++) {
      this.q.clear();
      await this.link.write(Uint8Array.from([STK.GET_SYNC, STK.CRC_EOP]));
      const r = await this.q.read(2, 200);
      if (r && r[0] === STK.INSYNC && r[1] === STK.OK) {
        await sleep(20); this.q.clear(); // doppelte Antworten verwerfen
        return true;
      }
      await sleep(intervalMs);
    }
    return false;
  }

  async signature() { return this._cmd([STK.READ_SIGN], 3, 'Signatur lesen'); }
  async getParameter(p) { return (await this._cmd([STK.GET_PARAMETER, p], 1, 'Parameter lesen'))[0]; }
  async enterProgMode() { await this._cmd([STK.ENTER_PROGMODE], 0, 'Programmiermodus'); }
  async leaveProgMode() { await this._cmd([STK.LEAVE_PROGMODE], 0, 'Programmiermodus verlassen'); }

  /** @param {number} byteAddr Byte-Adresse; STK500 erwartet Wortadressen (little endian) */
  async loadAddress(byteAddr) {
    const w = byteAddr >> 1;
    await this._cmd([STK.LOAD_ADDRESS, w & 0xff, (w >> 8) & 0xff], 0, 'Adresse setzen');
  }

  async progPage(bytes) {
    await this._cmd([STK.PROG_PAGE, (bytes.length >> 8) & 0xff, bytes.length & 0xff, 0x46, ...bytes], 0, 'Seite schreiben', 1000);
  }

  async readPage(len) {
    return this._cmd([STK.READ_PAGE, (len >> 8) & 0xff, len & 0xff, 0x46], len, 'Seite lesen', 1000);
  }

  dispose() { this.q.dispose(); }
}
