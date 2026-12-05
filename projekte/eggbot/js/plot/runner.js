// Führt einen Plan auf genau einer Sitzung aus. Pause/Fortsetzen/Abbrechen greifen zwischen zwei
// Befehlen (laufende SM-Bewegungen der Firmware lassen sich nicht unterbrechen).
// Bei Pause wird der Stift angehoben und beim Fortsetzen wieder gesenkt.
// Geht die Sitzung verloren (USB-Trennung, Zeitüberschreitung), endet der Auftrag mit Fehler und
// sendet nichts mehr – auch nicht nach einem Wiederverbinden, denn die neue Verbindung ist eine neue Sitzung.

import { DeviceError, ErrorCode } from '../serial/errors.js';

export const PlotState = Object.freeze({ IDLE: 'idle', RUNNING: 'running', PAUSING: 'pausing', PAUSED: 'paused', ABORTING: 'aborting', DONE: 'done', ABORTED: 'aborted', FAILED: 'failed' });

export class PlotRunner {
  /**
   * @param {import('../ebb/session.js').EbbSession} session
   * @param {{ops: object[], totalUnits: number}} plan
   * @param {{onProgress?: Function, onState?: Function, log?: Function, settings: object}} hooks
   */
  constructor(session, plan, hooks) {
    this.session = session;
    this.generation = session.generation;
    this.plan = plan;
    this.hooks = hooks;
    this.state = PlotState.IDLE;
    this.progress = 0;
    this.error = null;
    this._pauseRequested = false;
    this._abortRequested = false;
    this._resume = null;
    this._penIsUp = true;
    this.penRequest = null;
  }

  _set(state) { this.state = state; this.hooks.onState?.(state, this); }

  pause() { if (this.state === PlotState.RUNNING) { this._pauseRequested = true; this._set(PlotState.PAUSING); } }
  resume() {
    if (this.state === PlotState.PAUSED || this.state === PlotState.PAUSING) {
      this._pauseRequested = false;
      if (this._resume) { const r = this._resume; this._resume = null; r(); } else this._set(PlotState.RUNNING);
    }
  }
  abort() {
    if ([PlotState.DONE, PlotState.ABORTED, PlotState.FAILED].includes(this.state)) return;
    this._abortRequested = true; this._set(PlotState.ABORTING);
    if (this._resume) { const r = this._resume; this._resume = null; r(); }
  }

  _checkSession() {
    if (this.session.generation !== this.generation || !this.session.alive) {
      throw this.session.link.lost || this.session.channel?.dead || new DeviceError(ErrorCode.CLOSED, 'Die Verbindung wurde während des Plots geschlossen.');
    }
  }

  async _pen(up, delay) {
    await this.session.pen(up, delay);
    this._penIsUp = up;
  }

  async _gate() {
    if (!this._pauseRequested || this._abortRequested) return;
    const wasDown = !this._penIsUp;
    if (wasDown) await this._pen(true, this.hooks.settings.penUpDelay);
    this._set(PlotState.PAUSED);
    await new Promise((r) => { this._resume = r; });
    if (this._abortRequested) return;
    this._checkSession();
    this._set(PlotState.RUNNING);
    if (wasDown) await this._pen(false, this.hooks.settings.penDownDelay);
  }

  async run() {
    const { ops, totalUnits } = this.plan;
    this._set(PlotState.RUNNING);
    try {
      for (const op of ops) {
        await this._gate();
        if (this._abortRequested) break;
        this._checkSession();
        await this._exec(op);
        if (this._abortRequested) break;
        if (op.unit) {
          this.progress = (op.unit / Math.max(1, totalUnits)) * 100;
          this.hooks.onProgress?.({ progress: this.progress, x: op.x, y: op.y, draw: !!op.draw, op });
        }
      }
      if (this._abortRequested) {
        await this._safeStop();
        this._set(PlotState.ABORTED);
      } else {
        this.progress = 100;
        this.hooks.onProgress?.({ progress: 100 });
        this._set(PlotState.DONE);
      }
    } catch (err) {
      this.error = err;
      if (this.session.alive && this.session.generation === this.generation && err.code !== ErrorCode.TIMEOUT) {
        await this._safeStop();
      }
      this._set(PlotState.FAILED);
    }
    return this.state;
  }

  /** Nach Abbruch: Stift hoch, zurück zum Nullpunkt, Motoren aus – nur auf derselben, lebenden Sitzung. */
  async _safeStop() {
    const s = this.session;
    const steps = [() => this._pen(true, this.hooks.settings.penUpDelay), () => s.goHome(), () => s.motors(false)];
    for (const step of steps) {
      if (!s.alive || s.generation !== this.generation) return;
      try { await step(); } catch (e) { this.hooks.log?.('err', `Aufräumen nach Abbruch: ${e.message}`); return; }
    }
  }

  async _exec(op) {
    const s = this.session; const st = this.hooks.settings;
    switch (op.op) {
      case 'servo': {
        const changed = await s.ensureServo(op.up, op.down);
        this.hooks.log?.('info', changed ? `Servo konfiguriert: oben ${op.up}°, unten ${op.down}°` : 'Servo-Werte unverändert, kein EEPROM-Schreiben nötig');
        break;
      }
      case 'limits': await s.setLimitsEnabled(op.on); break;
      case 'motors': await s.motors(op.on); break;
      case 'pen':
        if (op.force || this._penIsUp !== op.up) await this._pen(op.up, op.delay ?? (op.up ? st.penUpDelay : st.penDownDelay));
        break;
      case 'move': await s.moveTo(op.pen, op.rot, op.speed); break;
      case 'home': await s.goHome(); break;
      case 'penChange': {
        // Stift ist bereits oben (Planer). Anhalten, bis der Nutzer den Stift gewechselt hat.
        if (!this._penIsUp) await this._pen(true, st.penUpDelay);
        this.penRequest = op;
        this.hooks.log?.('info', `Stiftwechsel ${op.index}/${op.of}: ${op.color?.name || 'nächste Farbe'} einsetzen, dann „Fortsetzen“.`);
        this._set(PlotState.PAUSED);
        await new Promise((r) => { this._resume = r; });
        this.penRequest = null;
        if (this._abortRequested) return;
        this._checkSession();
        this._set(PlotState.RUNNING);
        break;
      }
      default: throw new Error(`Unbekannter Plot-Schritt ${op.op}`);
    }
  }
}
