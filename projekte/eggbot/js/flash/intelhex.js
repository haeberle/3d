// Intel-HEX-Parser mit Prüfsummenkontrolle (Satztypen 00, 01, 02, 04; 03/05 werden ignoriert).

import { DeviceError, ErrorCode } from '../serial/errors.js';

/**
 * @param {string} text
 * @param {number} [maxSize] grösste zulässige Adresse+1
 * @returns {{data: Uint8Array, size: number}} data ist bis `size` gefüllt, Lücken mit 0xFF
 */
export function parseIntelHex(text, maxSize = 0x10000) {
  const mem = new Uint8Array(maxSize).fill(0xff);
  let base = 0; let size = 0; let sawEof = false;
  const lines = String(text).split(/\r?\n/);
  for (let n = 0; n < lines.length; n++) {
    const line = lines[n].trim();
    if (!line) continue;
    if (line[0] !== ':' || line.length < 11 || (line.length - 1) % 2) throw new DeviceError(ErrorCode.FLASH_HEX, `HEX-Datei Zeile ${n + 1}: ungültiges Format.`);
    const bytes = new Uint8Array((line.length - 1) / 2);
    for (let i = 0; i < bytes.length; i++) {
      const b = parseInt(line.substr(1 + i * 2, 2), 16);
      if (Number.isNaN(b)) throw new DeviceError(ErrorCode.FLASH_HEX, `HEX-Datei Zeile ${n + 1}: ungültiges Zeichen.`);
      bytes[i] = b;
    }
    const len = bytes[0];
    if (bytes.length !== len + 5) throw new DeviceError(ErrorCode.FLASH_HEX, `HEX-Datei Zeile ${n + 1}: falsche Länge.`);
    let sum = 0; for (const b of bytes) sum = (sum + b) & 0xff;
    if (sum !== 0) throw new DeviceError(ErrorCode.FLASH_HEX, `HEX-Datei Zeile ${n + 1}: Prüfsumme falsch.`);
    const addr = (bytes[1] << 8) | bytes[2]; const type = bytes[3];
    if (type === 0x00) {
      const start = base + addr;
      if (start + len > maxSize) throw new DeviceError(ErrorCode.FLASH_TOO_LARGE, `Die Firmware passt nicht in den Flash-Speicher (Adresse 0x${(start + len).toString(16)} > 0x${maxSize.toString(16)}).`);
      mem.set(bytes.subarray(4, 4 + len), start);
      size = Math.max(size, start + len);
    } else if (type === 0x01) { sawEof = true; break; }
    else if (type === 0x02) base = ((bytes[4] << 8) | bytes[5]) << 4;
    else if (type === 0x04) base = ((bytes[4] << 8) | bytes[5]) << 16;
  }
  if (!sawEof) throw new DeviceError(ErrorCode.FLASH_HEX, 'HEX-Datei unvollständig (kein Endsatz).');
  if (size === 0) throw new DeviceError(ErrorCode.FLASH_HEX, 'HEX-Datei enthält keine Daten.');
  return { data: mem.slice(0, size), size };
}

/** Erzeugt Intel-HEX (für Tests und den Simulator). */
export function toIntelHex(data, start = 0) {
  const hx = (v, w = 2) => v.toString(16).toUpperCase().padStart(w, '0');
  const out = [];
  for (let off = 0; off < data.length; off += 16) {
    const chunk = data.subarray(off, Math.min(off + 16, data.length));
    const addr = start + off;
    let sum = chunk.length + ((addr >> 8) & 0xff) + (addr & 0xff);
    let s = ':' + hx(chunk.length) + hx(addr & 0xffff, 4) + '00';
    for (const b of chunk) { s += hx(b); sum += b; }
    out.push(s + hx((0x100 - (sum & 0xff)) & 0xff));
  }
  out.push(':00000001FF');
  return out.join('\n') + '\n';
}
