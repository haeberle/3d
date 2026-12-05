// Anwendungslogik ohne DOM: Verbindung, Firmware-Prüfung, SVG, Plot, manuelle Steuerung, Einrichtung.
// Die Oberfläche (ui.js) liest nur `state` und ruft Methoden auf.

import { EbbSession } from '../ebb/session.js';
import { DeviceError, ErrorCode } from '../serial/errors.js';
import { optimizePaths } from '../plot/optimize.js';
import { planPlot, makeMapper, SETTINGS_DEFAULTS } from '../plot/planner.js';
import { PlotRunner, PlotState } from '../plot/runner.js';
import { CANVAS } from '../plot/svg.js';
import {
  emptyDoc, compileDoc, patternObject, regeneratePattern, pathsObject, cloneObject, matchColor,
  serializeProject, parseProject, exportSvg, fileBase, newId,
} from '../design/document.js';
import { identifyUsb, TARGET, MANUAL_INSTALL_HINT } from '../flash/boards.js';
import { flashUno, sha256Hex } from '../flash/flasher.js';
import { parseIntelHex, toIntelHex } from '../flash/intelhex.js';
import { SimulatedEggBot, makeFirmwareImage } from '../sim/device.js';
import { SimulatedSerialPort } from '../sim/port.js';

const SETTINGS_KEY = 'eggduino.settings.v1';
const DOC_KEY = 'eggduino.entwurf.v1';
const UNDO_LIMIT = 60;
const PEN_STEPS_PER_REV = 6400; // Stiftachse: 200 Vollschritte × 32 Mikroschritte (README)
const FATAL = new Set([ErrorCode.TIMEOUT, ErrorCode.DISCONNECTED, ErrorCode.CLOSED]);

export class AppController extends EventTarget {
  /**
   * @param {object} deps
   * @param {Serial|undefined} deps.serial navigator.serial (fehlt in Firefox/Safari)
   * @param {(text:string, opts:object)=>{paths:any[], notes:string[]}} deps.parseSvg
   * @param {(url:string)=>Promise<string>} deps.fetchText
   * @param {Storage} [deps.storage]
   * @param {object} [deps.timing] Zeitwerte für Sitzungen (Tests)
   * @param {object} [deps.demo] Optionen für den simulierten EggBot
   */
  constructor(deps) {
    super();
    this.deps = deps;
    this.session = null;
    this.runner = null;
    this.demoDevice = null;
    this._setupPort = null;
    this.state = {
      mode: 'real',
      webSerial: !!deps.serial,
      conn: { status: 'disconnected', message: '', firmware: null, compat: null, usb: null },
      limits: { neg: -400, pos: 200 },
      pos: { rot: 0, pen: 0 },
      settings: { ...SETTINGS_DEFAULTS, ...this._loadSettings() },
      doc: this._loadDoc(),
      selection: null,
      tool: 'select',
      plotData: { groups: [], segments: 0, paths: 0, clipped: false },
      canUndo: false, canRedo: false,
      plot: { state: PlotState.IDLE, progress: 0, unit: 0, x: null, y: null, message: '' },
      jog: { unit: 'deg', steps: 100, deg: 5, ignoreLimits: false },
      setup: { open: false },
      log: [],
      busy: false,
    };
    this._undo = []; this._redo = [];
    this._recompile();
    if (deps.serial?.addEventListener) {
      deps.serial.addEventListener('disconnect', (e) => {
        if (this.session && e.target === this.session.port) this.session.link.markLost('navigator.serial disconnect');
      });
    }
  }

  // ---------- Hilfen ----------

  _changed() { this.dispatchEvent(new Event('change')); }
  log(type, text) {
    this.state.log.push({ t: Date.now(), type, text });
    if (this.state.log.length > 600) this.state.log.splice(0, this.state.log.length - 500);
    this._changed();
  }
  _loadSettings() { try { return JSON.parse(this.deps.storage?.getItem(SETTINGS_KEY) || '{}') || {}; } catch { return {}; } }
  _saveSettings() { try { this.deps.storage?.setItem(SETTINGS_KEY, JSON.stringify(this.state.settings)); } catch { /* privat */ } }

  get connected() { return this.state.conn.status === 'connected' && !!this.session?.alive; }
  get motionReady() { return this.connected && !!this.session.motionAllowed; }
  get plotting() { return [PlotState.RUNNING, PlotState.PAUSING, PlotState.PAUSED, PlotState.ABORTING].includes(this.state.plot.state); }
  get canPlot() { return this.motionReady && !this.plotting && this.state.plotData.segments > 0; }
  get editable() { return !this.plotting; }

  // ---------- Modus ----------

  setMode(mode) {
    if (this.session || this.plotting) { this.log('err', 'Bitte zuerst die Verbindung trennen, dann den Modus wechseln.'); return; }
    this.state.mode = mode === 'demo' ? 'demo' : 'real';
    if (this.state.mode === 'demo' && !this.demoDevice) {
      this.demoDevice = new SimulatedEggBot({ timeScale: 0.05, bootWindowMs: 300, ...(this.deps.demo || {}) });
    }
    this.log('info', this.state.mode === 'demo' ? 'Demo-Modus: Es wird ein simulierter EggBot verwendet, keine Daten gehen an USB-Geräte.' : 'Hardware-Modus: Verbindung über Web Serial.');
  }

  async _choosePort() {
    if (this.state.mode === 'demo') return new SimulatedSerialPort(this.demoDevice);
    if (!this.deps.serial) throw new DeviceError(ErrorCode.CLOSED, 'Dieser Browser unterstützt Web Serial nicht. Bitte Chrome oder Edge am Windows-PC verwenden.');
    try {
      return await this.deps.serial.requestPort();
    } catch (err) {
      if (err?.name === 'NotFoundError') throw new DeviceError(ErrorCode.ABORTED, 'Kein USB-Port ausgewählt.');
      if (err?.name === 'SecurityError') throw new DeviceError(ErrorCode.ABORTED, 'Der Zugriff auf serielle Ports ist auf dieser Seite gesperrt (HTTPS und Browser-Berechtigung prüfen).');
      throw err;
    }
  }

  // ---------- Verbindung ----------

  async connect(port = null) {
    if (this.session || this.state.conn.status === 'connecting') return;
    this.state.conn = { status: 'connecting', message: 'Verbinde …', firmware: null, compat: null, usb: null };
    this._changed();
    try {
      const p = port || await this._choosePort();
      await this._openSession(p);
    } catch (err) {
      this.state.conn = { status: err.code === ErrorCode.ABORTED ? 'disconnected' : 'error', message: err.message, firmware: null, compat: null, usb: null };
      this.log(err.code === ErrorCode.ABORTED ? 'info' : 'err', err.message);
    }
    this._changed();
  }

  async _openSession(port) {
    const usb = identifyUsb(port.getInfo?.() || {});
    const session = new EbbSession(port, { log: (t, x) => this.log(t, x), ...(this.deps.timing || {}) });
    const manifest = this.state.setup.manifest || await this._loadManifest().catch(() => null);
    const { firmware, compat } = await session.connect({ build: manifest?.build || null });
    this.session = session;
    session.onLost((err) => this._sessionDied(session, err));
    this.state.limits = { ...session.limits };
    this.state.pos = { ...session.pos };
    this.state.conn = {
      status: 'connected', usb, firmware, compat,
      message: compat.ok ? compat.message : `${compat.message} Motorbefehle sind gesperrt.`,
    };
    this.log(compat.ok ? 'info' : 'err', `Firmware: ${firmware.raw}`);
    this.log(compat.ok ? 'info' : 'err', this.state.conn.message);
    if (port.addEventListener && !port.isSimulated) {
      port.addEventListener('disconnect', () => session.link.markLost('port disconnect'), { once: true });
    }
    this._changed();
    return session;
  }

  _sessionDied(session, err) {
    if (this.session !== session) return;
    this.session = null;
    const msg = err?.code === ErrorCode.TIMEOUT ? err.message : 'USB-Verbindung getrennt. Laufende Befehle wurden verworfen; nach dem Wiederverbinden startet nichts automatisch.';
    this.state.conn = { status: 'error', message: msg, firmware: null, compat: null, usb: null };
    this.log('err', msg);
    this._changed();
  }

  async disconnect() {
    if (this.runner && this.plotting) { this.runner.abort(); await this._plotDone; }
    const s = this.session;
    this.session = null;
    if (s) {
      if (s.alive && s.motionAllowed) { try { await s.motors(false); } catch { /* egal */ } }
      await s.close();
    }
    this.state.conn = { status: 'disconnected', message: '', firmware: null, compat: null, usb: null };
    this.log('info', 'Verbindung getrennt.');
    this._changed();
  }

  /** Fehler einer Aktion behandeln; tote Sitzung → Verbindung als getrennt markieren. */
  _fail(err) {
    this.log('err', err.message);
    if (FATAL.has(err.code) && this.session && !this.session.alive) this._sessionDied(this.session, err);
  }

  async _manual(fn) {
    if (!this.connected) { this.log('err', 'Nicht verbunden.'); return; }
    if (this.plotting) { this.log('err', 'Während eines Plots ist die manuelle Steuerung gesperrt.'); return; }
    if (!this.session.motionAllowed) { this.log('err', 'Motorbefehle sind gesperrt: Die Firmware ist nicht kompatibel. Bitte über „Einrichtung“ installieren.'); return; }
    if (this.state.busy) return;
    this.state.busy = true; this._changed();
    try { await fn(this.session); } catch (err) { this._fail(err); }
    finally {
      this.state.busy = false;
      if (this.session) { this.state.pos = { ...this.session.pos }; this.state.limits = { ...this.session.limits }; }
      this._changed();
    }
  }

  // ---------- Einstellungen ----------

  setSetting(key, value) {
    if (!(key in SETTINGS_DEFAULTS)) return;
    this.state.settings[key] = value;
    this._saveSettings();
    if (['reversePen', 'reverseRot', 'rotStepsPerRev'].includes(key)) this._recompile();
    this._changed();
  }

  setJog(key, value) { this.state.jog[key] = value; this._changed(); }

  // ---------- Entwurf ----------

  _loadDoc() {
    try {
      const raw = this.deps.storage?.getItem(DOC_KEY);
      if (raw) return parseProject(raw);
    } catch { /* ungültig → neu */ }
    return emptyDoc();
  }
  _saveDoc() {
    clearTimeout(this._saveTimer);
    this._saveTimer = setTimeout(() => { try { this.deps.storage?.setItem(DOC_KEY, serializeProject(this.state.doc)); } catch { /* voll/privat */ } }, 300);
  }

  /** Pfade je Farbe für Vorschau und Plot: beschneiden, verbinden, vereinfachen, Reihenfolge optimieren. */
  _recompile() {
    const { groups, clipped } = compileDoc(this.state.doc);
    let start;
    try { start = makeMapper({ limits: this.state.limits, settings: this.state.settings }).zeroPoint(); } catch { start = { x: 0, y: CANVAS.height / 2 }; }
    const out = [];
    for (const g of groups) {
      const paths = optimizePaths(g.paths, {}, start);
      if (!paths.length) continue;
      out.push({ color: g.color, paths });
      start = paths[paths.length - 1].at(-1);
    }
    this.state.plotData = {
      groups: out, clipped,
      paths: out.reduce((s, g) => s + g.paths.length, 0),
      segments: out.reduce((s, g) => s + g.paths.reduce((a, p) => a + p.length - 1, 0), 0),
    };
  }

  /** Vor jeder Änderung aufrufen (legt einen Rückgängig-Schritt an). */
  beginEdit() {
    if (!this.editable) return false;
    this._undo.push(JSON.stringify(this.state.doc));
    if (this._undo.length > UNDO_LIMIT) this._undo.shift();
    this._redo = [];
    return true;
  }
  /** Nach einer Änderung: neu berechnen, speichern, Plotstatus zurücksetzen. */
  endEdit() {
    this._recompile();
    this._saveDoc();
    if (!this.plotting) this.state.plot = { state: PlotState.IDLE, progress: 0, unit: 0, x: null, y: null, message: '' };
    this.state.canUndo = this._undo.length > 0; this.state.canRedo = this._redo.length > 0;
    if (this.state.selection && !this.selected) this.state.selection = null;
    this._changed();
  }
  _edit(fn) {
    if (!this.beginEdit()) { this.log('err', 'Während eines Plots kann der Entwurf nicht geändert werden.'); return null; }
    let r;
    try { r = fn(this.state.doc); } finally { this.endEdit(); }
    return r;
  }
  undo() { this._step(this._undo, this._redo); }
  redo() { this._step(this._redo, this._undo); }
  _step(from, to) {
    if (!this.editable || !from.length) return;
    to.push(JSON.stringify(this.state.doc));
    this.state.doc = JSON.parse(from.pop());
    this.endEdit();
  }

  get selected() { return this.state.doc.objects.find((o) => o.id === this.state.selection) || null; }
  select(id) { this.state.selection = id || null; this._changed(); }
  setTool(tool) { this.state.tool = tool === 'draw' ? 'draw' : 'select'; this._changed(); }
  /** Farbe für neue Objekte (Muster, Freihand). Die Farbe der Auswahl ändert setSelectedColor(). */
  get activeColor() {
    const ids = this.state.doc.colors.map((c) => c.id);
    return ids.includes(this._lastColor) ? this._lastColor : ids[0];
  }
  setActiveColor(id) { this._lastColor = id; this._changed(); }
  setSelectedColor(id) { const s = this.selected; if (s && s.color !== id) this.updateObject(s.id, { color: id }); }

  addPattern(id, at) {
    const obj = this._edit((doc) => { const o = patternObject(id, {}, this.activeColor, at); doc.objects.push(o); return o; });
    if (obj) this.select(obj.id);
    return obj;
  }

  addDrawing(paths) {
    if (!paths.length) return null;
    const obj = this._edit((doc) => { const o = pathsObject(paths, { name: 'Zeichnung', color: this.activeColor, type: 'drawing' }); doc.objects.push(o); return o; });
    if (obj) this.select(obj.id);
    return obj;
  }

  /** Eigenschaften ändern. Mit {live:true} ohne Rückgängig-Schritt (für Ziehen; vorher beginEdit()). */
  updateObject(id, patch, { live = false } = {}) {
    const apply = (doc) => {
      const o = doc.objects.find((x) => x.id === id); if (!o) return;
      if (patch.t) o.t = { ...o.t, ...patch.t };
      if (patch.color) o.color = patch.color;
      if (patch.name !== undefined) o.name = String(patch.name).slice(0, 80);
      if (patch.hidden !== undefined) o.hidden = !!patch.hidden;
      if (patch.params && o.type === 'pattern') regeneratePattern(o, patch.params);
    };
    if (live) { apply(this.state.doc); this._changed(); return; }
    this._edit(apply);
  }

  deleteSelected() {
    const id = this.state.selection; if (!id) return;
    this._edit((doc) => { doc.objects = doc.objects.filter((o) => o.id !== id); });
    this.state.selection = null; this._changed();
  }

  duplicateSelected() {
    const s = this.selected; if (!s) return;
    const o = this._edit((doc) => { const c = cloneObject(s, 40, 40); c.name = `${s.name} (Kopie)`; doc.objects.push(c); return c; });
    if (o) this.select(o.id);
  }

  /** Ausgewähltes Objekt gleichmässig rund ums Ei wiederholen (n Exemplare insgesamt). */
  repeatAround(n) {
    const s = this.selected; n = Math.round(n);
    if (!s || n < 2 || n > 64) return;
    this._edit((doc) => {
      for (let i = 1; i < n; i++) {
        const c = cloneObject(s, (i * CANVAS.width) / n, 0);
        c.t.x = ((c.t.x % CANVAS.width) + CANVAS.width) % CANVAS.width;
        c.name = `${s.name} ${i + 1}/${n}`;
        doc.objects.push(c);
      }
    });
  }

  moveObject(id, dir) {
    this._edit((doc) => {
      const i = doc.objects.findIndex((o) => o.id === id); const j = i + dir;
      if (i < 0 || j < 0 || j >= doc.objects.length) return;
      [doc.objects[i], doc.objects[j]] = [doc.objects[j], doc.objects[i]];
    });
  }

  // ---------- Farben (Stifte) ----------

  addColor() {
    const palette = ['#e65100', '#6a1b9a', '#f2b705', '#00838f', '#ad1457', '#5d4037', '#455a64'];
    const c = this._edit((doc) => { const c = { id: newId('c'), name: `Farbe ${doc.colors.length + 1}`, hex: palette[doc.colors.length % palette.length] }; doc.colors.push(c); return c; });
    if (c) { this._lastColor = c.id; this._changed(); } // Auswahl behält ihre Farbe
  }
  updateColor(id, patch) {
    this._edit((doc) => {
      const c = doc.colors.find((x) => x.id === id); if (!c) return;
      if (patch.name !== undefined) c.name = String(patch.name).slice(0, 40) || c.name;
      if (patch.hex && /^#[0-9a-f]{6}$/i.test(patch.hex)) c.hex = patch.hex.toLowerCase();
    });
  }
  removeColor(id) {
    if (this.state.doc.colors.length <= 1) { this.log('err', 'Mindestens eine Farbe wird gebraucht.'); return; }
    const used = this.state.doc.objects.filter((o) => o.color === id).length;
    this._edit((doc) => {
      const rest = doc.colors.filter((c) => c.id !== id);
      for (const o of doc.objects) if (o.color === id) o.color = rest[0].id;
      doc.colors = rest;
    });
    if (used) this.log('info', `${used} Objekt(e) auf „${this.state.doc.colors[0].name}“ umgestellt.`);
  }
  moveColor(id, dir) {
    this._edit((doc) => {
      const i = doc.colors.findIndex((c) => c.id === id); const j = i + dir;
      if (i < 0 || j < 0 || j >= doc.colors.length) return;
      [doc.colors[i], doc.colors[j]] = [doc.colors[j], doc.colors[i]];
    });
  }

  // ---------- Dateien ----------

  /** Fügt eine SVG-Datei hinzu: ein Objekt je Farbe in der Datei; Farben werden der Palette zugeordnet. */
  loadSvg(text, name) {
    if (this.plotting) { this.log('err', 'Während eines Plots kann keine neue Datei geladen werden.'); return false; }
    let parsed;
    try {
      parsed = this.deps.parseSvg(text, { tolerance: this.state.settings.smoothness, canvas: CANVAS });
    } catch (err) {
      this.log('err', `SVG konnte nicht gelesen werden: ${err.message}`); this._changed(); return false;
    }
    if (!parsed.paths.length) { this.log('err', `„${name}“ enthält keine zeichenbaren Pfade.`); this._changed(); return false; }
    const byColor = new Map();
    parsed.paths.forEach((p, i) => {
      const hex = parsed.colors?.[i] || '#000000'; const layer = parsed.layers?.[i] || null;
      const key = hex; if (!byColor.has(key)) byColor.set(key, { hex, layer, paths: [] });
      byColor.get(key).paths.push(p);
    });
    let first = null;
    this._edit((doc) => {
      for (const g of byColor.values()) {
        const layerName = g.layer ? g.layer.replace(/^\d+\s*[-–:.]?\s*/, '').trim() || null : null;
        const colorId = matchColor(doc, g.hex, layerName);
        const cname = doc.colors.find((c) => c.id === colorId)?.name;
        const o = pathsObject(g.paths, { name: byColor.size > 1 ? `${name} (${cname})` : name, color: colorId, type: 'svg' });
        doc.objects.push(o); first = first || o;
      }
    });
    if (first) this.state.selection = byColor.size === 1 ? first.id : null;
    const segs = parsed.paths.reduce((s, p) => s + p.length - 1, 0);
    this.log('info', `SVG hinzugefügt: ${name} – ${parsed.paths.length} Pfade, ${segs} Segmente, ${byColor.size} Farbe(n).`);
    for (const n of parsed.notes) this.log('info', n);
    this._changed();
    return true;
  }

  newDoc() {
    this._edit((doc) => { const e = emptyDoc(); doc.objects = e.objects; doc.colors = e.colors; doc.name = e.name; });
    this.state.selection = null; this._changed();
  }

  renameDoc(name) { this._edit((doc) => { doc.name = String(name || 'Ei').slice(0, 80); }); }

  /** @returns {{name: string, text: string, type: string}} */
  projectFile() { return { name: fileBase(this.state.doc.name) + '.eggbot.json', text: serializeProject(this.state.doc), type: 'application/json' }; }
  svgFile() { return { name: fileBase(this.state.doc.name) + '.svg', text: exportSvg(this.state.doc), type: 'image/svg+xml' }; }

  loadProject(text, name = 'Projekt') {
    if (this.plotting) { this.log('err', 'Während eines Plots kann kein Projekt geladen werden.'); return false; }
    let doc;
    try { doc = parseProject(text); } catch (err) { this.log('err', `${name}: ${err.message}`); this._changed(); return false; }
    this._edit((d) => { Object.assign(d, doc); });
    this.state.selection = null;
    this.log('info', `Projekt geladen: ${doc.name} – ${doc.objects.length} Objekte, ${doc.colors.length} Farben.`);
    this._changed();
    return true;
  }

  // ---------- Plot ----------

  async startPlot() {
    if (!this.canPlot) { this.log('err', this.motionReady ? 'Der Entwurf ist leer.' : 'Kein kompatibler Plotter verbunden.'); return; }
    const session = this.session;
    // Grenzen frisch lesen und Pfade für diese Grenzen neu ordnen (Startpunkt = Nullpunkt).
    try { this.state.limits = { ...(await session.queryLimits()) }; } catch (err) { this._fail(err); return; }
    this._recompile();
    const plan = planPlot(this.state.plotData.groups, { limits: this.state.limits, settings: this.state.settings });
    this.state.selection = null;
    const settings = { ...this.state.settings };
    this.state.plot = { state: PlotState.RUNNING, progress: 0, unit: 0, x: null, y: null, message: '', totalUnits: plan.totalUnits, startedAt: Date.now() };
    this.log('info', `Plot startet: ${plan.stats.paths} Pfade, ${plan.stats.drawSegments} Liniensegmente, ${plan.stats.colors} Farbe(n).`);
    const runner = new PlotRunner(session, plan, {
      settings,
      log: (t, x) => this.log(t, x),
      onProgress: (p) => {
        Object.assign(this.state.plot, { progress: p.progress, unit: p.op?.unit ?? this.state.plot.unit });
        if (p.x !== undefined) { this.state.plot.x = p.x; this.state.plot.y = p.y; }
        this.state.pos = { ...session.pos };
        this._changed();
      },
      onState: (st, r) => { this.state.plot.state = st; this.state.plot.penRequest = r.penRequest; this._changed(); },
    });
    this.runner = runner;
    this._changed();
    this._plotDone = runner.run().then((st) => {
      const p = this.state.plot;
      if (st === PlotState.DONE) p.message = 'Plot abgeschlossen.';
      else if (st === PlotState.ABORTED) p.message = 'Plot abgebrochen. Stift angehoben, Nullpunkt angefahren, Motoren aus.';
      else if (st === PlotState.FAILED) {
        p.message = `Plot fehlgeschlagen: ${runner.error?.message || 'unbekannter Fehler'}`;
        this._fail(runner.error || new Error(p.message));
      }
      this.log(st === PlotState.FAILED ? 'err' : 'info', p.message);
      if (this.session) this.state.pos = { ...this.session.pos };
      this.runner = null;
      this._changed();
      return st;
    });
    return this._plotDone;
  }

  pausePlot() { this.runner?.pause(); }
  resumePlot() {
    if (this.runner && this.session !== this.runner.session) { this.log('err', 'Die Verbindung wurde zwischenzeitlich neu aufgebaut – der alte Plot kann nicht fortgesetzt werden.'); return; }
    this.runner?.resume();
  }
  abortPlot() { this.runner?.abort(); }

  // ---------- Manuelle Steuerung ----------

  penUp() { return this._manual(async (s) => { await s.ensureServo(this.state.settings.penUpDeg, this.state.settings.penDownDeg); await s.pen(true, this.state.settings.penUpDelay); }); }
  penDown() { return this._manual(async (s) => { await s.ensureServo(this.state.settings.penUpDeg, this.state.settings.penDownDeg); await s.pen(false, this.state.settings.penDownDelay); }); }
  setMotors(on) { return this._manual((s) => s.motors(on)); }
  sendServo() { return this._manual(async (s) => { await s.configureServo(this.state.settings.penUpDeg, this.state.settings.penDownDeg); this.log('info', `Servo gespeichert: oben ${this.state.settings.penUpDeg}°, unten ${this.state.settings.penDownDeg}°.`); }); }
  queryDebug() { return this._manual(async (s) => { const d = await s.queryDebug(); this.log('info', d.raw || 'Keine Statuszeile erhalten.'); }); }
  setHome() { return this._manual(async (s) => { await s.setHome(); this.log('info', 'Nullpunkt gesetzt.'); }); }
  goHome() { return this._manual(async (s) => { await s.goHome(); this.log('info', 'Nullpunkt angefahren.'); }); }

  /** @param {-1|0|1} dRot Ei-Achse  @param {-1|0|1} dPen Stiftachse */
  jog(dRot, dPen) {
    return this._manual(async (s) => {
      const j = this.state.jog; const st = this.state.settings;
      const penStep = j.unit === 'deg' ? Math.round((PEN_STEPS_PER_REV * j.deg) / 360) : j.steps;
      const rotStep = j.unit === 'deg' ? Math.round((st.rotStepsPerRev * j.deg) / 360) : j.steps;
      const pen = dPen * penStep * (st.reversePen ? -1 : 1);
      const rot = dRot * rotStep * (st.reverseRot ? -1 : 1);
      await s.motors(true);
      if (s.limitsEnabled === j.ignoreLimits) await s.setLimitsEnabled(!j.ignoreLimits);
      const dur = Math.max(1, Math.ceil((1000 * Math.max(Math.abs(pen), Math.abs(rot))) / st.travelSpeed));
      await s.moveRelative(dur, pen, rot);
    });
  }

  /** Aktuelle Stiftposition als untere ('neg') oder obere ('pos') Grenze speichern. */
  setPenLimit(side) {
    return this._manual(async (s) => {
      const cur = s.pos.pen;
      const next = side === 'neg' ? [cur, s.limits.pos] : [s.limits.neg, cur];
      const lim = await s.setPenLimits(next[0], next[1]);
      this.log('info', `Stiftgrenzen gespeichert: ${lim.neg} bis ${lim.pos} (${lim.pos - lim.neg} Schritte).`);
    });
  }

  // ---------- Einrichtung / Firmware ----------

  async _loadManifest() {
    try {
      const m = JSON.parse(await this.deps.fetchText('firmware/manifest.json'));
      if (!m.file || !m.sha256 || !m.build) throw new Error('unvollständig');
      return m;
    } catch (err) {
      if (this.state.mode === 'demo') return this._demoManifest();
      throw new DeviceError(ErrorCode.FLASH_HEX, 'Das Firmware-Paket (firmware/manifest.json) fehlt. Es wird beim Veröffentlichen über GitHub Actions erzeugt; lokal bitte „npm run build“ mit vorhandener HEX-Datei ausführen.');
    }
  }

  async _demoManifest() {
    const version = 'EBBv13_and_above Protocol emulated by Eggduino-Firmware V1.7 build demo';
    const hex = toIntelHex(makeFirmwareImage(version, 15000));
    this._demoHex = hex;
    return { board: TARGET.name, mcu: TARGET.mcu, version: '1.7', build: 'demo', file: 'demo.hex', sha256: await sha256Hex(new TextEncoder().encode(hex)), size: 15000, demo: true };
  }

  async openSetup() {
    this.state.setup = { open: true, step: 'intro', manifest: null, message: 'Firmware-Angaben werden geladen …', progress: 0 };
    this._changed();
    try {
      this.state.setup.manifest = await this._loadManifest();
      this.state.setup.message = '';
    } catch (err) {
      Object.assign(this.state.setup, { step: 'error', message: err.message, hint: MANUAL_INSTALL_HINT });
    }
    this._changed();
  }

  closeSetup() {
    if (['flashing', 'verifying'].includes(this.state.setup.step)) return;
    this._setupPort = null;
    this.state.setup = { open: false, manifest: this.state.setup.manifest };
    this._changed();
  }

  async setupChoosePort() {
    const su = this.state.setup;
    if (this.plotting) { Object.assign(su, { step: 'error', message: 'Es läuft ein Plot. Bitte zuerst abbrechen.' }); this._changed(); return; }
    try {
      if (this.session) {
        su.message = 'Steuerverbindung wird geschlossen …'; this._changed();
        await this.disconnect();
      }
      const port = await this._choosePort();
      const usb = identifyUsb(port.getInfo?.() || {});
      this._setupPort = port;
      Object.assign(su, { usb, message: '' });
      if (usb.status === 'unsupported') {
        Object.assign(su, { step: 'error', message: `${usb.board} (${usb.chip}) wird nicht unterstützt. Die Firmware ist nur für den Arduino Uno mit ATmega328P gebaut.`, hint: MANUAL_INSTALL_HINT });
      } else {
        su.step = 'confirm';
      }
    } catch (err) {
      Object.assign(su, { step: err.code === ErrorCode.ABORTED ? (su.usb ? 'confirm' : 'intro') : 'error', prevStep: 'confirm', message: err.code === ErrorCode.ABORTED ? '' : err.message });
    }
    this._changed();
  }

  async setupFlash({ manualReset = false } = {}) {
    const su = this.state.setup; const port = this._setupPort; const m = su.manifest;
    if (!port || !m || !['confirm', 'error'].includes(su.step)) return;
    Object.assign(su, { step: 'flashing', phase: 'download', progress: 0, message: 'Firmware wird geladen und geprüft …', error: null, hint: null });
    this._changed();
    try {
      const hexText = m.demo ? this._demoHex : await this.deps.fetchText('firmware/' + m.file);
      const sum = await sha256Hex(new TextEncoder().encode(hexText));
      if (sum !== m.sha256) throw new DeviceError(ErrorCode.FLASH_CHECKSUM, `Prüfsumme der HEX-Datei stimmt nicht (${sum.slice(0, 12)}… statt ${m.sha256.slice(0, 12)}…). Bitte Seite neu laden.`);
      const { data } = parseIntelHex(hexText, TARGET.flashSize);
      await flashUno(port, data, {
        manualReset,
        log: (t, x) => this.log(t, x),
        onProgress: (phase, pct) => {
          su.phase = phase;
          su.progress = phase === 'write' ? pct * 0.5 : phase === 'verify' ? 50 + pct * 0.45 : su.progress;
          su.message = phase === 'sync' ? (manualReset ? 'Jetzt Reset-Taste drücken …' : 'Verbinde mit dem Bootloader …') : phase === 'write' ? 'Schreibe Firmware …' : 'Lese zurück und vergleiche …';
          this._changed();
        },
      });
      Object.assign(su, { step: 'verifying', progress: 96, message: 'Prüfe Firmware-Version über die Steuerverbindung …' });
      this._changed();
      const session = await this._openSession(port);
      if (session.firmware.build !== m.build || !session.compat.ok) {
        throw new DeviceError(ErrorCode.FLASH_VERSION, `Nach dem Flashen meldet das Gerät „${session.firmware.raw}“, erwartet war Build ${m.build}.`);
      }
      Object.assign(su, { step: 'done', progress: 100, message: `Firmware ${m.version} (Build ${m.build}) installiert, zurückgelesen und über die Steuerverbindung bestätigt.` });
      this.log('info', su.message);
    } catch (err) {
      Object.assign(su, {
        step: 'error', prevStep: su.step === 'verifying' ? 'verifying' : 'flashing', message: err.message, error: err.code || 'unknown',
        canRetryManual: err.code === ErrorCode.FLASH_NO_SYNC,
        hint: [ErrorCode.FLASH_NO_SYNC, ErrorCode.FLASH_SIGNATURE, ErrorCode.FLASH_VERIFY, ErrorCode.FLASH_VERSION].includes(err.code) ? MANUAL_INSTALL_HINT : null,
      });
      this.log('err', `Einrichtung: ${err.message}`);
    }
    this._changed();
  }
}
