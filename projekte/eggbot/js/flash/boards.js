// Zielplatine laut README/platformio.ini: Arduino Uno (board = uno) → ATmega328P mit Optiboot,
// Bootloader-Protokoll STK500v1 mit 115200 Baud, Seitengrösse 128 Byte, Bootloader 512 Byte.
// Die USB-Kennung dient nur der Anzeige und dem Ausschluss bekannter Fremdplatinen; massgeblich
// ist die Signatur, die der Bootloader meldet (0x1E 0x95 0x0F = ATmega328P).

export const TARGET = Object.freeze({
  name: 'Arduino Uno (ATmega328P, Optiboot)',
  mcu: 'atmega328p',
  signature: [0x1e, 0x95, 0x0f],
  bootloaderBaud: 115200,
  pageSize: 128,
  flashSize: 32768,
  maxSketchSize: 32256, // 32 KiB − 512 Byte Optiboot (boards.txt: uno.upload.maximum_size)
});

const hex4 = (n) => (n ?? 0).toString(16).toUpperCase().padStart(4, '0');

/** Bekannte USB-Kennungen. status: 'supported' | 'clone' | 'unsupported' */
export const USB_IDS = [
  { vid: 0x2341, pid: 0x0043, status: 'supported', board: 'Arduino Uno R3', chip: 'ATmega16U2 (USB-Seriell)' },
  { vid: 0x2341, pid: 0x0243, status: 'supported', board: 'Arduino Uno R3', chip: 'ATmega16U2 (USB-Seriell)' },
  { vid: 0x2a03, pid: 0x0043, status: 'supported', board: 'Arduino Uno R3 (arduino.org)', chip: 'ATmega16U2 (USB-Seriell)' },
  { vid: 0x2341, pid: 0x0001, status: 'supported', board: 'Arduino Uno R1/R2', chip: 'ATmega8U2 (USB-Seriell)' },
  { vid: 0x1a86, pid: 0x7523, status: 'clone', board: 'Uno-kompatible Platine', chip: 'WCH CH340' },
  { vid: 0x0403, pid: 0x6001, status: 'clone', board: 'Uno-kompatible Platine', chip: 'FTDI FT232R' },
  { vid: 0x10c4, pid: 0xea60, status: 'clone', board: 'Uno-kompatible Platine', chip: 'Silicon Labs CP210x' },
  { vid: 0x2341, pid: 0x0069, status: 'unsupported', board: 'Arduino Uno R4 Minima', chip: 'Renesas RA4M1 (kein AVR)' },
  { vid: 0x2341, pid: 0x1002, status: 'unsupported', board: 'Arduino Uno R4 WiFi', chip: 'Renesas RA4M1 + ESP32-S3 (kein AVR)' },
];

/** @param {{usbVendorId?: number, usbProductId?: number}} info */
export function identifyUsb(info = {}) {
  const vid = info.usbVendorId; const pid = info.usbProductId;
  const hit = USB_IDS.find((e) => e.vid === vid && e.pid === pid);
  const ids = vid === undefined ? 'unbekannt' : `${hex4(vid)}:${hex4(pid)}`;
  if (hit) return { ...hit, ids };
  if (vid === 0x2341 || vid === 0x2a03) return { status: 'unknown', board: 'Unbekanntes Arduino-Board', chip: 'unbekannt', ids };
  return { status: 'unknown', board: 'Unbekanntes Gerät', chip: vid === undefined ? 'keine USB-Angaben (z. B. Bluetooth oder nativer Port)' : 'unbekannter USB-Seriell-Wandler', ids };
}

export const MANUAL_INSTALL_HINT = 'Manueller Weg: Repository herunterladen und mit PlatformIO „pio run -t upload“ ausführen, '
  + 'oder die HEX-Datei mit avrdude übertragen: avrdude -p atmega328p -c arduino -b 115200 -P COM3 -U flash:w:eggduino-uno.hex:i '
  + '(COM-Port anpassen). Details im README unter „Firmware manuell installieren“.';
