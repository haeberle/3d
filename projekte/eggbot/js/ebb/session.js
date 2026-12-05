// Eine Steuerverbindung zur EggDuino-Firmware. Jede Verbindung ist eine eigene Sitzung:
// Nach Trennung, Zeitüberschreitung oder Schliessen ist sie tot und sendet nichts mehr.
// Eine neue Verbindung erzeugt eine neue Sitzung (neue Generation) – alte Plot-Aufträge
// halten ihre Sitzung fest und scheitern daher, statt nach dem Wiederverbinden weiterzulaufen.

import { SerialLink, CONTROL_BAUD } from '../serial/link.js';
import { EbbChannel } from './channel.js';
import { parseFirmwareVersion, checkCompatibility } from './firmware.js';
import { DeviceError, ErrorCode, sleep } from '../serial/errors.js';

const MOTION_COMMANDS = new Set(['SM', 'SP', 'TP', 'EM', 'GH', 'HM', 'SC', 'PL', 'TL']);
export const MAX_SM_DURATION_MS = 30000; // Firmware liest die Dauer mit atoi() in int16 → sicher unter 32767
export const MAX_SM_STEPS = 32000;       // Schritte sind int16 auf dem AVR
export const GO_HOME_SPEED = 400;        // src/main.cpp goHome(): setSpeed(400)
export const DEFAULT_PEN_LIMITS = { neg: -400, pos: 200 }; // src/main.cpp DEFAULT_PEN_LIMIT_*
const BASE_TIMEOUT_MS = 2500;

let generationCounter = 0;

export class EbbSession {
  /**
   * @param {SerialPort} port
   * @param {{log?: Function, bootWaitMs?: number, versionTimeoutMs?: number, versionAttempts?: number, resetLowMs?: number}} [opts]
   */
  constructor(port, opts = {}) {
    this.port = port;
    this.opts = { bootWaitMs: 2200, versionTimeoutMs: 1500, versionAttempts: 3, resetLowMs: 250, ...opts };
    this.log = opts.log || (() => {});
    this.generation = ++generationCounter;
    this.link = new SerialLink(port);
    this.channel = null;
    this.firmware = null;
    this.compat = null;
    this.motionAllowed = false;
    this.limits = { ...DEFAULT_PEN_LIMITS };
    this.pos = { rot: 0, pen: 0 };
    this.limitsEnabled = true;
    this.busyUntil = 0;
    this.closed = false;
    this._lostListeners = new Set();
    this.link.onLost((err) => { this._dispose(err); for (const fn of this._lostListeners) fn(err); });
  }

  get alive() { return !this.closed && !this.channel?.dead && !this.link.lost; }
  onLost(fn) { this._lostListeners.add(fn); return () => this._lostListeners.delete(fn); }

  /**
   * Port öffnen, Arduino per DTR zurücksetzen, Bootmeldungen verwerfen, Version lesen,
   * Kompatibilität prüfen. Erst danach sind Motorbefehle erlaubt.
   * @param {{build?: string|null}} [bundled]
   */
  async connect(bundled = {}) {
    try {
      await this.link.open(CONTROL_BAUD);
    } catch (err) {
      throw new DeviceError(ErrorCode.CLOSED, `Der USB-Port konnte nicht geöffnet werden (${err?.message || err}). Ist er in einem anderen Programm geöffnet?`);
    }
    this.channel = new EbbChannel(this.link, { log: this.log });
    try {
      await this.link.pulseReset({ lowMs: this.opts.resetLowMs });
      await sleep(this.opts.bootWaitMs); // Optiboot wartet ca. 1 s, danach setup()
      let line = null;
      for (let i = 0; i < this.opts.versionAttempts && !line; i++) {
        try {
          [line] = await this._raw('v', { kind: 'version', timeoutMs: this.opts.versionTimeoutMs });
        } catch (err) {
          if (err.code !== ErrorCode.TIMEOUT || i === this.opts.versionAttempts - 1) throw err;
          this.channel = new EbbChannel(this.link, { log: this.log }); // Kanal nach Timeout neu
        }
      }
      this.firmware = parseFirmwareVersion(line);
      this.compat = checkCompatibility(this.firmware, bundled);
      if (this.compat.ok) {
        // Funktionsprobe ohne Bewegung: QT gibt es erst ab der modernen Firmware.
        try {
          await this.queryLimits();
        } catch (err) {
          if (err.code !== ErrorCode.FIRMWARE_REJECTED) throw err;
          this.compat = { ok: false, level: 'incompatible', message: 'Die Firmware kennt den Befehl QT nicht. Bitte die mitgelieferte Firmware installieren.' };
        }
      }
      this.motionAllowed = this.compat.ok;
      return { firmware: this.firmware, compat: this.compat };
    } catch (err) {
      await this.close();
      if (err.code === ErrorCode.TIMEOUT) {
        throw new DeviceError(ErrorCode.NO_RESPONSE, 'Der Arduino antwortet nicht auf die Versionsabfrage. Ist die EggDuino-Firmware installiert und die Baudrate 115200 richtig? Über „Einrichtung“ lässt sich die Firmware installieren.');
      }
      throw err;
    }
  }

  /** Nur für den Verbindungsaufbau: ein Timeout tötet nur den Kanal, nicht den Port. */
  async _raw(cmd, { kind = 'command', timeoutMs } = {}) {
    if (this.closed) throw new DeviceError(ErrorCode.CLOSED, 'Die Verbindung ist geschlossen.');
    return this.channel.send(cmd, { timeoutMs: timeoutMs ?? this._timeout(), kind });
  }

  _timeout(extraMs = 0) {
    return Math.max(0, this.busyUntil - Date.now()) + extraMs + BASE_TIMEOUT_MS;
  }

  async _cmd(cmd, { extraMs = 0, kind = 'command' } = {}) {
    const op = cmd.split(',')[0];
    if (MOTION_COMMANDS.has(op) && !this.motionAllowed) {
      throw new DeviceError(ErrorCode.NOT_VERIFIED, 'Motorbefehle sind gesperrt, bis eine kompatible Firmware erkannt wurde.');
    }
    if (!this.alive) throw this.channel?.dead || this.link.lost || new DeviceError(ErrorCode.CLOSED, 'Die Verbindung ist geschlossen.');
    try {
      return await this.channel.send(cmd, { timeoutMs: this._timeout(extraMs), kind });
    } catch (err) {
      if (err.code === ErrorCode.TIMEOUT) await this.close(); // keine alten Befehle mehr senden
      throw err;
    }
  }

  // ---------- Abfragen (ohne Bewegung) ----------

  async queryLimits() {
    const lines = await this._cmd('QT');
    const m = lines.map((l) => /^(-?\d+),(-?\d+)$/.exec(l)).find(Boolean);
    if (!m) throw new DeviceError(ErrorCode.FIRMWARE_REJECTED, 'Unerwartete Antwort auf QT.');
    const a = Number(m[1]); const b = Number(m[2]);
    this.limits = { neg: Math.min(a, b), pos: Math.max(a, b) };
    return this.limits;
  }

  async queryDebug() {
    const lines = await this._cmd('QD', { kind: 'debug' });
    const line = lines.find((l) => /DBG motors=.*penUp=/.test(l)) || '';
    const field = (k) => { const m = new RegExp(`\\b${k}=(-?\\d+)`).exec(line); return m ? Number(m[1]) : null; };
    return { raw: line, penUp: field('penUp'), penDown: field('penDown'), rotPos: field('rotPos'), penPos: field('penPos') };
  }

  // ---------- Steuerbefehle (nur nach Kompatibilitätsprüfung) ----------

  async motors(on) { await this._cmd(on ? 'EM,1' : 'EM,0'); }

  async pen(up, delayMs) {
    const d = Math.max(0, Math.round(delayMs));
    await this._cmd(`SP,${up ? 0 : 1},${d}`);
    this.busyUntil = Date.now() + d; // Firmware wartet nach dem OK mit delay()
  }

  /** Servo-Positionen in Grad; Umrechnung wie in der Firmware (SC,4/5: (wert-6000)/133.3). */
  async configureServo(upDeg, downDeg) {
    await this._cmd(`SC,5,${Math.round(upDeg * 133.3 + 6000)}`);
    await this._cmd(`SC,4,${Math.round(downDeg * 133.3 + 6000)}`);
  }

  /** Sendet SC nur, wenn die Firmware andere Werte gespeichert hat (EEPROM-Schreiben stört das Servo-PWM). */
  async ensureServo(upDeg, downDeg) {
    const expect = (deg) => Math.trunc((Math.round(deg * 133.3 + 6000) - 6000) / 133.3);
    try {
      const dbg = await this.queryDebug();
      if (dbg.penUp === expect(upDeg) && dbg.penDown === expect(downDeg)) return false;
    } catch (err) {
      if (err.code !== ErrorCode.FIRMWARE_REJECTED) throw err;
    }
    await this.configureServo(upDeg, downDeg);
    return true;
  }

  async setLimitsEnabled(on) { await this._cmd(`TL,${on ? 1 : 0}`); this.limitsEnabled = on; }

  async setPenLimits(a, b) {
    const neg = Math.round(Math.min(a, b)); const pos = Math.round(Math.max(a, b));
    if (pos - neg < 100 || pos - neg > 20000 || neg <= -10000 || pos >= 10000) {
      // Gleiche Gültigkeitsprüfung wie loadPenLimitsFromEE(): sonst setzt die Firmware beim nächsten Start Standardwerte.
      throw new DeviceError(ErrorCode.LIMIT, `Ungültige Stiftgrenzen ${neg} bis ${pos}: Der Bereich muss 100 bis 20000 Schritte umfassen und zwischen −10000 und 10000 liegen.`);
    }
    await this._cmd(`PL,${neg},${pos}`);
    this.limits = { neg, pos };
    return this.limits;
  }

  async setHome() { await this._cmd('HM'); this.pos = { rot: 0, pen: 0 }; this.busyUntil = 0; }

  async goHome() {
    const travelMs = (Math.max(Math.abs(this.pos.rot), Math.abs(this.pos.pen)) / GO_HOME_SPEED) * 1000;
    await this._cmd('GH', { extraMs: travelMs * 1.5 + 1000 });
    this.pos = { rot: 0, pen: 0 };
    this.busyUntil = 0;
  }

  /**
   * Relative Bewegung. Lange Bewegungen werden in mehrere SM-Befehle geteilt.
   * Prüft die Stiftgrenzen, solange sie aktiv sind – die Firmware würde sonst still abschneiden.
   */
  async moveRelative(durationMs, penSteps, rotSteps) {
    penSteps = Math.round(penSteps); rotSteps = Math.round(rotSteps);
    if (penSteps === 0 && rotSteps === 0) return;
    const target = this.pos.pen + penSteps;
    if (this.limitsEnabled && (target < this.limits.neg || target > this.limits.pos)) {
      throw new DeviceError(ErrorCode.LIMIT, `Bewegung ausserhalb der Stiftgrenzen (${target} liegt nicht zwischen ${this.limits.neg} und ${this.limits.pos}).`);
    }
    const parts = Math.max(1,
      Math.ceil(durationMs / MAX_SM_DURATION_MS),
      Math.ceil(Math.abs(penSteps) / MAX_SM_STEPS),
      Math.ceil(Math.abs(rotSteps) / MAX_SM_STEPS));
    let donePen = 0; let doneRot = 0;
    for (let i = 1; i <= parts; i++) {
      const p = Math.round((penSteps * i) / parts) - donePen;
      const r = Math.round((rotSteps * i) / parts) - doneRot;
      const d = Math.max(1, Math.round(durationMs / parts));
      await this._cmd(`SM,${d},${p},${r}`);
      donePen += p; doneRot += r;
      this.pos = { pen: this.pos.pen + p, rot: this.pos.rot + r };
      this.busyUntil = Date.now() + d; // Firmware fährt nach dem OK; der nächste Befehl wartet darauf
    }
  }

  async moveTo(pen, rot, speedStepsPerSec) {
    const dp = Math.round(pen) - this.pos.pen; const dr = Math.round(rot) - this.pos.rot;
    if (dp === 0 && dr === 0) return 0;
    const dur = Math.max(1, Math.ceil((1000 * Math.hypot(dp, dr)) / Math.max(1, speedStepsPerSec)));
    await this.moveRelative(dur, dp, dr);
    return dur;
  }

  _dispose(err) {
    if (this.closed) return;
    this.closed = true;
    this.motionAllowed = false;
    this.channel?.kill(err || new DeviceError(ErrorCode.CLOSED, 'Die Verbindung wurde geschlossen.'));
  }

  async close() {
    this._dispose();
    await this.link.close();
  }
}
