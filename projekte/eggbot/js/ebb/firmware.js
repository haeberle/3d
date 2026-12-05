// Auswertung der Versionszeile ("v") und Kompatibilitätsprüfung.
// Erwartetes Format (src/main.cpp, INIT_STRING):
//   "EBBv13_and_above Protocol emulated by Eggduino-Firmware V1.7 build <id>"
// Ältere EggDuino-Firmwares (bis V1.6a) kennen QT/PL/HM/GH/TL nicht und werden abgelehnt.

export const MIN_VERSION = { major: 1, minor: 7 };

/** @param {string} line */
export function parseFirmwareVersion(line) {
  const raw = String(line || '').trim();
  const ebb = /EBBv(\d+)/i.exec(raw);
  const egg = /Eggduino-Firmware\s+V(\d+)\.(\d+)([a-z]?)/i.exec(raw);
  const build = /\bbuild\s+([A-Za-z0-9._-]+)/.exec(raw);
  const board = /\bboard\s+([a-z0-9_-]+)/i.exec(raw);
  return {
    raw,
    ebbProtocol: ebb ? Number(ebb[1]) : null,
    isEggduino: !!egg,
    major: egg ? Number(egg[1]) : null,
    minor: egg ? Number(egg[2]) : null,
    version: egg ? `${egg[1]}.${egg[2]}${egg[3] || ''}` : null,
    build: build ? build[1] : null,
    board: board ? board[1].toLowerCase() : (egg ? 'uno' : null),
  };
}

/**
 * @param {ReturnType<typeof parseFirmwareVersion>} info
 * @param {{build?: string|null}} [bundled]  Angaben aus firmware/manifest.json
 * @returns {{ok: boolean, level: 'ok'|'update'|'incompatible', message: string}}
 */
export function checkCompatibility(info, bundled = {}) {
  if (!info.ebbProtocol || !info.isEggduino) {
    return { ok: false, level: 'incompatible', message: 'Das Gerät meldet keine EggDuino-Firmware. Bitte die Firmware über „Einrichtung“ installieren.' };
  }
  if (info.ebbProtocol < 13) {
    return { ok: false, level: 'incompatible', message: `EBB-Protokoll v${info.ebbProtocol} wird nicht unterstützt (benötigt v13).` };
  }
  const tooOld = info.major < MIN_VERSION.major || (info.major === MIN_VERSION.major && info.minor < MIN_VERSION.minor);
  if (tooOld) {
    return { ok: false, level: 'incompatible', message: `EggDuino-Firmware V${info.version} ist zu alt (mindestens V${MIN_VERSION.major}.${MIN_VERSION.minor}). Bitte über „Einrichtung“ aktualisieren.` };
  }
  if (bundled.build && info.build !== bundled.build) {
    return { ok: true, level: 'update', message: `Firmware V${info.version}${info.build ? ' (' + info.build + ')' : ''} ist kompatibel, entspricht aber nicht der mitgelieferten Version ${bundled.build}. Aktualisierung empfohlen.` };
  }
  return { ok: true, level: 'ok', message: `Firmware V${info.version}${info.build ? ' (' + info.build + ')' : ''} ist kompatibel.` };
}
