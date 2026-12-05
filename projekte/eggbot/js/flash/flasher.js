// Firmware auf einen Arduino Uno (Optiboot) übertragen und durch Rücklesen verifizieren.
// Ablauf wie avrdude -c arduino: Port mit 115200 Baud öffnen, Reset über DTR/RTS,
// GET_SYNC, Signatur prüfen, Seiten à 128 Byte schreiben, alles zurücklesen und vergleichen,
// Programmiermodus verlassen (Optiboot startet dann die Firmware).

import { SerialLink } from '../serial/link.js';
import { Stk500, STK } from './stk500.js';
import { TARGET } from './boards.js';
import { DeviceError, ErrorCode, sleep } from '../serial/errors.js';

const hex2 = (b) => b.toString(16).padStart(2, '0');

/**
 * @param {SerialPort} port  vom Nutzer gewählt; darf nicht geöffnet sein
 * @param {Uint8Array} image  Firmware ab Adresse 0
 * @param {{onProgress?: (phase:string, pct:number)=>void, log?: Function, manualReset?: boolean, resetAttempts?: number}} [opts]
 */
export async function flashUno(port, image, opts = {}) {
  const { onProgress = () => {}, log = () => {}, manualReset = false, resetAttempts = 3 } = opts;
  if (image.length > TARGET.maxSketchSize) {
    throw new DeviceError(ErrorCode.FLASH_TOO_LARGE, `Die Firmware ist ${image.length} Byte gross, erlaubt sind ${TARGET.maxSketchSize} Byte.`);
  }
  const link = new SerialLink(port);
  try {
    await link.open(TARGET.bootloaderBaud);
  } catch (err) {
    throw new DeviceError(ErrorCode.CLOSED, `Der USB-Port konnte nicht geöffnet werden (${err?.message || err}). Ist er noch in einem anderen Programm oder Tab geöffnet?`);
  }
  const stk = new Stk500(link);
  try {
    onProgress('sync', 0);
    let synced = false;
    if (manualReset) {
      log('info', 'Warte bis zu 10 s auf den Bootloader – jetzt die Reset-Taste am Arduino kurz drücken.');
      synced = await stk.sync({ attempts: 100, intervalMs: 50 });
    } else {
      for (let i = 0; i < resetAttempts && !synced; i++) {
        log('info', `Reset über DTR/RTS (Versuch ${i + 1}/${resetAttempts})`);
        await link.pulseReset();
        synced = await stk.sync({ attempts: 8, intervalMs: 30 });
      }
    }
    if (!synced) {
      throw new DeviceError(ErrorCode.FLASH_NO_SYNC,
        'Der Bootloader antwortet nicht. Mögliche Ursachen: Auto-Reset ist deaktiviert (Kondensator/Brücke), die Platine ist kein Uno mit Optiboot (115200 Baud), oder ein anderes Programm nutzt den Port. '
        + 'Versuch mit manuellem Reset möglich; sonst siehe „Firmware manuell installieren“ im README.');
    }
    const sig = await stk.signature();
    log('info', `Signatur: ${[...sig].map(hex2).join(' ')}`);
    if (sig.length !== 3 || sig.some((b, i) => b !== TARGET.signature[i])) {
      throw new DeviceError(ErrorCode.FLASH_SIGNATURE,
        `Falscher Mikrocontroller: Signatur ${[...sig].map(hex2).join(' ')}, erwartet ${TARGET.signature.map(hex2).join(' ')} (ATmega328P). Es wurde nichts geschrieben.`);
    }
    let bootloader = null;
    try {
      const maj = await stk.getParameter(STK.PARAM_SW_MAJOR); const min = await stk.getParameter(STK.PARAM_SW_MINOR);
      bootloader = `${maj}.${min}`;
      log('info', `Bootloader-Version ${bootloader}`);
    } catch { /* optional */ }
    await stk.enterProgMode();

    const page = TARGET.pageSize;
    const padded = new Uint8Array(Math.ceil(image.length / page) * page).fill(0xff);
    padded.set(image);
    const pages = padded.length / page;
    for (let i = 0; i < pages; i++) {
      await stk.loadAddress(i * page);
      await stk.progPage(padded.subarray(i * page, (i + 1) * page));
      onProgress('write', ((i + 1) / pages) * 100);
    }
    for (let i = 0; i < pages; i++) {
      await stk.loadAddress(i * page);
      const got = await stk.readPage(page);
      const want = padded.subarray(i * page, (i + 1) * page);
      for (let k = 0; k < page; k++) {
        if (got[k] !== want[k]) {
          throw new DeviceError(ErrorCode.FLASH_VERIFY,
            `Verifikation fehlgeschlagen an Adresse 0x${(i * page + k).toString(16)} (gelesen 0x${hex2(got[k])}, erwartet 0x${hex2(want[k])}). Die Firmware ist nicht korrekt installiert – bitte erneut flashen.`);
        }
      }
      onProgress('verify', ((i + 1) / pages) * 100);
    }
    await stk.leaveProgMode();
    log('info', `${image.length} Byte geschrieben und verifiziert.`);
    return { signature: [...sig], bootloader, bytes: image.length };
  } catch (err) {
    if (link.lost) throw link.lost;
    throw err;
  } finally {
    stk.dispose();
    await link.close();
    await sleep(100);
  }
}

/** SHA-256 als Hex-Text (WebCrypto, auch in Node ≥ 20 verfügbar). */
export async function sha256Hex(bytes) {
  const buf = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(buf)].map(hex2).join('');
}
