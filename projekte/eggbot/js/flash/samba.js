// Flashen von SAMD21-Boards mit Arduino-SAM-BA-Bootloader (Arduino Zero, JJRobots DEVIA) über Web Serial.
// Ablauf wie bossac (Arduino-Erweiterungen X/Y/Z):
//   1. Laufende Firmware per "1200-Baud-Touch" in den Bootloader schicken (Port mit 1200 Baud
//      öffnen und mit DTR aus schliessen). Der Bootloader meldet sich als neues USB-Gerät.
//   2. Im Bootloader: Binärmodus (N#), Version (V#) mit Erweiterungen prüfen,
//      Chip-Kennung (DSU DID) und Flashgrösse (NVMCTRL PARAM) prüfen.
//   3. Ab 0x2000 löschen (X), in Blöcken über RAM-Puffer schreiben (S + Y), mit CRC16 prüfen (Z).
// Bekannte Fehler der Arduino-SAMD-Bootloader (siehe bossac, Samba.cpp), die hier umgangen werden:
//   - Lesen (R) von 64 Byte oder mehr am Stück über USB liefert verfälschte Daten → höchstens 63 Byte je R.
//   - Kommen S-Befehl und Daten im selben USB-Paket an, landen die Daten falsch → kurze Pause dazwischen.
//   - Im Sicherheitsmodus leitet der Bootloader R-Zugriffe auf den Flash nach 0x20005000 um → Prüfung über Z.
//   4. Neustart über AIRCR; die neue Firmware meldet sich wieder als normales USB-Gerät.

import { SerialLink } from '../serial/link.js';
import { ByteQueue } from './stk500.js';
import { DeviceError, ErrorCode, sleep } from '../serial/errors.js';

export const SAMD_TARGET = Object.freeze({
  name: 'JJRobots DEVIA (ATSAMD21G18, SAM-BA)',
  mcu: 'atsamd21g18',
  appOffset: 0x2000,          // Arduino-Bootloader belegt die ersten 8 KB
  flashSize: 0x40000,         // 256 KB
  maxAppSize: 0x40000 - 0x2000,
  ramBuffer: 0x20004000,      // wie bossac (ATSAMD21x18: User-RAM ab 0x20004000)
  chunk: 4096,                // Vielfaches der Seitengrösse (64 Byte)
  dsuDid: 0x41002018,
  nvmParam: 0x41004008,
  aircr: 0xe000ed0c,
});

const hex8 = (n) => (n >>> 0).toString(16).toUpperCase().padStart(8, '0');

/** Löst den Arduino-Bootloader über den 1200-Baud-Reset aus. Der Port verschwindet danach. */
export async function touch1200(port) {
  try {
    await port.open({ baudRate: 1200 });
    try { await port.setSignals({ dataTerminalReady: false }); } catch { /* manche Treiber */ }
    await sleep(50);
    await port.close();
  } catch (err) {
    throw new DeviceError(ErrorCode.CLOSED, `Der USB-Port konnte für den Bootloader-Start nicht geöffnet werden (${err?.message || err}). Ist er noch in einem anderen Programm geöffnet?`);
  }
}

export class SamBa {
  /** @param {SerialLink} link */
  constructor(link, { timeoutMs = 1500 } = {}) { this.link = link; this.q = new ByteQueue(link); this.timeoutMs = timeoutMs; }

  async _cmd(text) { await this.link.write(text); }
  async _read(n, what, timeoutMs = this.timeoutMs) {
    const r = await this.q.read(n, timeoutMs);
    if (!r) throw new DeviceError(ErrorCode.FLASH_PROTOCOL, `Der Bootloader antwortet nicht (${what}).`);
    return r;
  }
  async _readLine(what, timeoutMs = this.timeoutMs) {
    let s = ''; const end = Date.now() + timeoutMs;
    while (!s.endsWith('\n\r')) {
      const left = end - Date.now(); if (left <= 0) throw new DeviceError(ErrorCode.FLASH_PROTOCOL, `Der Bootloader antwortet nicht (${what}).`);
      const b = await this.q.read(1, left); if (!b) continue;
      s += String.fromCharCode(b[0]);
      if (s.length > 200) break;
    }
    return s.replace(/\n\r$/, '');
  }

  /** Prüft, ob am Port ein SAM-BA-Bootloader antwortet (Binärmodus aktivieren). */
  async hello(timeoutMs = 400) {
    this.q.clear();
    await this._cmd('N#');
    const r = await this.q.read(2, timeoutMs);
    return !!r && r[0] === 0x0a && r[1] === 0x0d;
  }

  async version() { this.q.clear(); await this._cmd('V#'); return this._readLine('Version'); }
  async readWord(addr) {
    await this._cmd(`w${hex8(addr)},4#`);
    const b = await this._read(4, 'Register lesen');
    return (b[0] | (b[1] << 8) | (b[2] << 16) | (b[3] << 24)) >>> 0;
  }
  async writeWord(addr, value) { await this._cmd(`W${hex8(addr)},${hex8(value)}#`); }
  async writeRam(addr, bytes) {
    await this._cmd(`S${hex8(addr)},${hex8(bytes.length)}#`);
    await sleep(20); // Befehl und Daten nicht im selben USB-Paket (Bootloader-Fehler)
    await this.link.write(bytes);
  }
  /** Lesen in Blöcken zu höchstens 63 Byte (Bootloader-Fehler ab 64 Byte über USB). */
  async read(addr, size) {
    const out = new Uint8Array(size);
    for (let off = 0; off < size; off += 63) {
      const n = Math.min(63, size - off);
      this.q.clear();
      await this._cmd(`R${hex8(addr + off)},${hex8(n)}#`);
      out.set(await this._read(n, 'Flash lesen', 3000), off);
    }
    return out;
  }
  /** CRC16 (CCITT/XModem), vom Bootloader direkt über den Flash berechnet. */
  async checksum(addr, size) {
    this.q.clear();
    await this._cmd(`Z${hex8(addr)},${hex8(size)}#`);
    const r = await this._readLine('Prüfsumme', 5000);
    const m = /^Z([0-9A-Fa-f]{8})#$/.exec(r);
    if (!m) throw new DeviceError(ErrorCode.FLASH_PROTOCOL, `Unerwartete Antwort auf die Prüfsummenabfrage: ${JSON.stringify(r)}`);
    return parseInt(m[1], 16) & 0xffff;
  }
  async eraseFrom(addr) {
    await this._cmd(`X${hex8(addr)}#`);
    const r = await this._readLine('Löschen', 15000);
    if (r !== 'X') throw new DeviceError(ErrorCode.FLASH_PROTOCOL, `Unerwartete Antwort beim Löschen: ${JSON.stringify(r)}`);
  }
  async copyBuffer(src, dst, size) {
    await this._cmd(`Y${hex8(src)},0#`);
    if ((await this._readLine('Puffer setzen')) !== 'Y') throw new DeviceError(ErrorCode.FLASH_PROTOCOL, 'Unerwartete Antwort auf Y (Puffer).');
    await this._cmd(`Y${hex8(dst)},${hex8(size)}#`);
    if ((await this._readLine('Seiten schreiben', 5000)) !== 'Y') throw new DeviceError(ErrorCode.FLASH_PROTOCOL, 'Unerwartete Antwort auf Y (Schreiben).');
  }
  async reset() { await this._cmd(`W${hex8(SAMD_TARGET.aircr)},05FA0004#`); }
  dispose() { this.q.dispose(); }
}

const CRC_TABLE = (() => {
  const tab = new Uint16Array(256);
  for (let i = 0; i < 256; i++) { let c = i << 8; for (let k = 0; k < 8; k++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xffff : (c << 1) & 0xffff; tab[i] = c; }
  return tab;
})();
/** CRC16 wie im Bootloader (serial_add_crc) und in bossac (checksumCalc). */
export function crc16(bytes, crc = 0) {
  for (const b of bytes) crc = ((crc << 8) ^ CRC_TABLE[((crc >> 8) ^ b) & 0xff]) & 0xffff;
  return crc;
}

/** SAMD21 mit 256 KB Flash? (DSU DID: Prozessor Cortex-M0+, Familie D, Serie 21; NVMCTRL PARAM: Seiten) */
export function checkSamd21(did, param) {
  const processor = (did >>> 28) & 0xf; const family = (did >>> 23) & 0x1f; const series = (did >>> 16) & 0x3f;
  const pages = param & 0xffff; const psz = 8 << ((param >>> 16) & 0x7);
  return { ok: processor === 1 && family === 0 && series === 1 && pages * psz === SAMD_TARGET.flashSize, flash: pages * psz, did };
}

/**
 * Schreibt die Firmware über einen Port, an dem bereits der SAM-BA-Bootloader antwortet.
 * @param {SerialPort} bootPort
 * @param {Uint8Array} image Firmware ab SAMD_TARGET.appOffset (firmware.bin)
 */
export async function flashSamd(bootPort, image, { onProgress = () => {}, log = () => {} } = {}) {
  const T = SAMD_TARGET;
  if (image.length > T.maxAppSize) throw new DeviceError(ErrorCode.FLASH_TOO_LARGE, `Die Firmware ist ${image.length} Byte gross, erlaubt sind ${T.maxAppSize} Byte.`);
  const link = new SerialLink(bootPort);
  try { await link.open(115200); } catch (err) {
    throw new DeviceError(ErrorCode.CLOSED, `Der Bootloader-Port konnte nicht geöffnet werden (${err?.message || err}).`);
  }
  const sb = new SamBa(link);
  try {
    onProgress('sync', 0);
    let ok = false;
    for (let i = 0; i < 5 && !ok; i++) { ok = await sb.hello(); if (!ok) await sleep(150); }
    if (!ok) throw new DeviceError(ErrorCode.FLASH_NO_SYNC, 'An diesem Port antwortet kein SAM-BA-Bootloader. Reset-Taste zweimal schnell drücken (die LED pulsiert) und den neu erscheinenden Port wählen.');
    const ver = await sb.version();
    log('info', `Bootloader: ${ver.trim()}`);
    const ext = /\[Arduino:([A-Z]+)\]/.exec(ver)?.[1] || '';
    if (!ext.includes('X') || !ext.includes('Y')) {
      throw new DeviceError(ErrorCode.FLASH_PROTOCOL, `Dieser Bootloader („${ver.trim()}“) kennt die Arduino-Erweiterungen zum Löschen und Schreiben nicht. Bitte mit bossac installieren (siehe README).`);
    }
    const did = await sb.readWord(T.dsuDid); const param = await sb.readWord(T.nvmParam);
    const chip = checkSamd21(did, param);
    log('info', `Chip-Kennung 0x${hex8(did)}, Flash ${chip.flash / 1024} KB`);
    if (!chip.ok) throw new DeviceError(ErrorCode.FLASH_SIGNATURE, `Falscher Mikrocontroller (Kennung 0x${hex8(did)}, ${chip.flash / 1024} KB Flash). Erwartet: SAMD21 mit 256 KB (ATSAMD21G18). Es wurde nichts geschrieben.`);

    const padded = new Uint8Array(Math.ceil(image.length / 64) * 64).fill(0xff); padded.set(image);
    log('info', `Lösche Flash ab 0x${T.appOffset.toString(16)} (Bootloader bleibt erhalten) …`);
    await sb.eraseFrom(T.appOffset);
    for (let off = 0; off < padded.length; off += T.chunk) {
      const part = padded.subarray(off, Math.min(off + T.chunk, padded.length));
      await sb.writeRam(T.ramBuffer, part);
      await sb.copyBuffer(T.ramBuffer, T.appOffset + off, part.length);
      onProgress('write', Math.min(100, ((off + part.length) / padded.length) * 100));
    }
    const hasZ = ext.includes('Z');
    for (let off = 0; off < padded.length; off += T.chunk) {
      const len = Math.min(T.chunk, padded.length - off);
      const want = padded.subarray(off, off + len);
      let bad = false;
      if (hasZ) bad = (await sb.checksum(T.appOffset + off, len)) !== crc16(want);
      if (bad || !hasZ) {
        // Abweichung genau finden (bzw. ohne Z vollständig vergleichen): Lesen in 63-Byte-Blöcken
        const got = await sb.read(T.appOffset + off, len);
        for (let k = 0; k < len; k++) {
          if (got[k] !== want[k]) {
            throw new DeviceError(ErrorCode.FLASH_VERIFY,
              `Verifikation fehlgeschlagen an Adresse 0x${(T.appOffset + off + k).toString(16)} (gelesen 0x${got[k].toString(16).padStart(2, '0')}, erwartet 0x${want[k].toString(16).padStart(2, '0')}). Die Firmware ist nicht korrekt installiert – bitte erneut flashen.`);
          }
        }
        if (bad) throw new DeviceError(ErrorCode.FLASH_VERIFY, `Prüfsumme des Blocks ab 0x${(T.appOffset + off).toString(16)} stimmt nicht. Bitte erneut flashen.`);
      }
      onProgress('verify', Math.min(100, ((off + len) / padded.length) * 100));
    }
    log('info', `${image.length} Byte geschrieben und verifiziert. Starte neu …`);
    await sb.reset();
    await sleep(100);
    return { did, bytes: image.length, bootloader: ver.trim() };
  } catch (err) {
    if (link.lost) throw link.lost;
    throw err;
  } finally {
    sb.dispose();
    await link.close();
  }
}
