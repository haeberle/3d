// Verbindet die HTML-Oberfläche mit dem AppController.

import { Preview, drawThumb, drawEgg3D } from './preview.js';
import { FONT_LIST } from '../design/text.js';
import { EGG_PRESETS, normalizeEgg } from '../design/egg.js';
import { traceImage, TRACE_DEFAULTS } from '../design/trace.js';
import { PlotState } from '../plot/runner.js';
import { makeMapper } from '../plot/planner.js';
import { PATTERNS, generatePattern } from '../design/patterns.js';
import { manifestTargets } from '../flash/boards.js';
import { eggTopView, penSideView } from './calart.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const fmtNum = (n) => String(Math.round(n)).replace('-', '−');
const STEP_ORDER = ['intro', 'confirm', 'flashing', 'verifying'];
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); for (const k of kids) if (k != null) e.append(k); return e; };

function download({ name, text, type }) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = el('a', { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

// Bereiche (Fieldsets) ein- und ausklappbar; der Zustand bleibt im Browser gespeichert.
const FOLD_KEY = 'eggduino.folded';
const FOLD_DEFAULT = ['Kalibrierung'];
function makeFoldable(root) {
  let folded;
  try { folded = new Set(JSON.parse(localStorage.getItem(FOLD_KEY) || 'null') || FOLD_DEFAULT); } catch { folded = new Set(FOLD_DEFAULT); }
  const save = () => { try { localStorage.setItem(FOLD_KEY, JSON.stringify([...folded])); } catch { /* ohne Speicher */ } };
  root.querySelectorAll('.tab fieldset.group > legend').forEach((lg) => {
    const fs = lg.parentElement; const name = lg.textContent.trim();
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'fold'; btn.textContent = name;
    lg.textContent = ''; lg.append(btn);
    const apply = () => { const f = folded.has(name); fs.classList.toggle('folded', f); btn.setAttribute('aria-expanded', String(!f)); };
    btn.onclick = () => { if (folded.has(name)) folded.delete(name); else folded.add(name); save(); apply(); };
    apply();
  });
}

export function bindUi(app) {
  makeFoldable(document);
  const st = () => app.state;
  const preview = new Preview($('#preview'), app);
  window.__preview = preview; // für Fehlersuche und Browser-Tests
  preview.onView = () => { $('#btnZoomReset').hidden = !preview.zoomed; };
  $('#btnZoomReset').onclick = () => preview.resetView();

  // ---- Kopfzeile ----
  $$('.mode button').forEach((b) => { b.onclick = () => app.setMode(b.dataset.mode); });
  $('#btnConnect').onclick = () => (app.session ? app.disconnect() : app.connect());
  $('#btnSetup').onclick = async () => { $('#setup').showModal(); await app.openSetup(); };

  // ---- Dateien (SVG und Projekt) ----
  const fileInput = $('#fileInput'); const projectInput = $('#projectInput');
  const openFile = () => fileInput.click();
  $('#drop').onclick = openFile; $('#btnLoad').onclick = openFile; $('#btnAddSvg').onclick = openFile;
  const readFiles = async (files) => {
    for (const f of files || []) {
      if (/\.json$/i.test(f.name)) { app.loadProject(await f.text(), f.name); continue; }
      if (!/\.svg$/i.test(f.name) && f.type !== 'image/svg+xml') { app.log('err', `„${f.name}“ ist weder SVG noch Projektdatei.`); continue; }
      app.loadSvg(await f.text(), f.name);
    }
  };
  fileInput.onchange = () => { readFiles([...fileInput.files]); fileInput.value = ''; };
  projectInput.onchange = async () => { const f = projectInput.files[0]; projectInput.value = ''; if (f) app.loadProject(await f.text(), f.name); };
  const shell = $('#shell');
  shell.addEventListener('dragover', (e) => { e.preventDefault(); shell.classList.add('dragover'); });
  shell.addEventListener('dragleave', () => shell.classList.remove('dragover'));
  shell.addEventListener('drop', (e) => { e.preventDefault(); shell.classList.remove('dragover'); if (app.editable) readFiles([...(e.dataTransfer?.files || [])]); });
  $('#btnSaveProject').onclick = () => download(app.projectFile());
  $('#btnExportSvg').onclick = () => download(app.svgFile());
  $('#btnOpenProject').onclick = () => projectInput.click();
  $('#btnNew').onclick = () => { if (!st().doc.objects.length || confirmNew()) app.newDoc(); };
  const confirmNew = () => window.confirm('Den aktuellen Entwurf verwerfen? Mit „Rückgängig“ lässt er sich wiederherstellen.');
  $('#docName').onchange = (e) => app.renameDoc(e.target.value);

  // ---- Plot ----
  $('#btnPlot').onclick = () => app.startPlot();
  $('#btnPause').onclick = () => app.pausePlot();
  $('#btnResume').onclick = () => app.resumePlot();
  $('#btnPenDone').onclick = () => app.resumePlot();
  $('#btnAbort').onclick = () => app.abortPlot();

  // ---- Reiter ----
  $$('.tabs button').forEach((b) => {
    b.onclick = () => {
      $$('.tabs button').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
      $$('.tab').forEach((p) => { p.hidden = p.dataset.pane !== b.dataset.tab; });
    };
  });

  // ---- Editor ----
  $$('[data-tool]').forEach((b) => { b.onclick = () => app.setTool(b.dataset.tool); });
  $('#btnUndo').onclick = () => app.undo();
  $('#btnRedo').onclick = () => app.redo();
  $('#btnDup').onclick = () => app.duplicateSelected();
  $('#btnDel').onclick = () => app.deleteSelected();
  $('#btnRepeat').onclick = () => app.repeatAround(Number($('#repN').value));
  $('#btnAddColor').onclick = () => app.addColor();
  const selField = (id, fn) => { $(id).onchange = (e) => { const o = app.selected; if (o) fn(o, e.target); }; };
  selField('#selName', (o, t) => app.updateObject(o.id, { name: t.value }));
  selField('#selX', (o, t) => app.updateObject(o.id, { t: { x: Number(t.value) } }));
  selField('#selY', (o, t) => app.updateObject(o.id, { t: { y: Number(t.value) } }));
  selField('#selS', (o, t) => app.updateObject(o.id, { t: { s: Math.max(0.05, Number(t.value) / 100) } }));
  selField('#selR', (o, t) => app.updateObject(o.id, { t: { r: Number(t.value) } }));
  selField('#selFx', (o, t) => app.updateObject(o.id, { t: { fx: t.checked } }));

  // Werkzeug-Optionen
  $('#brushWidth').oninput = (e) => app.setToolOpt('brush', e.target.value);
  $('#eraserSize').oninput = (e) => app.setToolOpt('eraser', e.target.value);

  // Text des ausgewählten Objekts
  $('#txtFont').replaceChildren(...FONT_LIST.map((f) => el('option', { value: f.id, textContent: f.name })));
  const txtParam = (sel, key, num, live) => {
    const i = $(sel);
    let editing = false;
    const set = (isLive) => { const o = app.selected; if (!o || o.type !== 'text') return; const v = num ? Number(i.value) : i.value; app.updateObject(o.id, { params: { [key]: v } }, { live: isLive }); };
    if (live) {
      i.oninput = () => { if (!editing) editing = app.beginEdit(); set(true); };
      i.onchange = () => { if (editing) { editing = false; app.endEdit(); } };
    } else i.onchange = () => set(false);
  };
  txtParam('#txtText', 'text', false, true);
  txtParam('#txtFont', 'font', false, false);
  txtParam('#txtAlign', 'align', false, false);
  txtParam('#txtSize', 'size', true, true);
  txtParam('#txtSpacing', 'spacing', true, true);
  txtParam('#txtArc', 'arc', true, true);

  // Ei-Form
  $('#eggPreset').replaceChildren(...Object.entries(EGG_PRESETS).map(([id, e]) => el('option', { value: id, textContent: `${e.name} (${e.length} × ${e.width} mm)` })), el('option', { value: 'eigen', textContent: 'Eigene Form' }));
  $('#eggPreset').onchange = (e) => { if (e.target.value !== 'eigen') app.setEgg({ preset: e.target.value }); };
  const eggNum = (sel, key) => { $(sel).onchange = (e) => app.setEgg({ [key]: Number(e.target.value) }); };
  eggNum('#eggLength', 'length'); eggNum('#eggWidth', 'width'); eggNum('#eggPoint', 'point'); eggNum('#eggCoverage', 'coverage'); eggNum('#eggPen', 'penWidth');
  $('#eggPoint').oninput = (e) => { $('#outEggPoint').textContent = Math.round(Number(e.target.value) * 100) + ' %'; };
  $('#eggCoverage').oninput = (e) => { $('#outEggCoverage').textContent = Math.round(Number(e.target.value) * 100) + ' %'; };
  $('#eggPointTop').onchange = (e) => app.setEgg({ pointTop: e.target.checked });
  $('#eggCompensate').onchange = (e) => app.setEgg({ compensate: e.target.checked });

  // 3D-Ansicht
  let show3d = false; let turn3d = 180; // 180° vorne = Mitte der Zeichenfläche
  $('#btn3d').onclick = () => { show3d = !show3d; $('#btn3d').setAttribute('aria-pressed', String(show3d)); render(); };
  $('#egg3dTurn').oninput = (e) => { turn3d = Number(e.target.value); draw3d(); };
  const c3 = $('#egg3d'); let drag3 = null;
  c3.addEventListener('pointerdown', (e) => { drag3 = { x: e.clientX, t: turn3d }; c3.setPointerCapture(e.pointerId); });
  c3.addEventListener('pointermove', (e) => { if (!drag3) return; turn3d = ((drag3.t - (e.clientX - drag3.x) * 0.8 + 540) % 360) - 180; $('#egg3dTurn').value = turn3d; draw3d(); });
  c3.addEventListener('pointerup', () => { drag3 = null; });
  const draw3d = () => {
    if (!show3d) return;
    const s = st(); const gs = s.plotData.groups;
    drawEgg3D(c3, s.doc.egg, gs.map((g) => g.paths), gs.map((g) => g.color.hex), turn3d);
  };

  // ---- Plotten ----
  $('#btnSim').onclick = () => (st().sim.active && st().sim.running ? app.stopSimulation() : app.simulate(Number($('#simSpeed').value)));
  $('#simSpeed').onchange = (e) => app.setSimSpeed(Number(e.target.value));
  $('#btnFrame').onclick = () => app.testFrame();
  $('#optMarks').onchange = (e) => app.setPlotOpt('marks', e.target.checked);
  $('#optStartAt').oninput = (e) => app.setPlotOpt('startAt', Number(e.target.value));
  $('#btnResumeLast').onclick = () => app.resumeFromLast();
  $('#btnStartZero').onclick = () => app.setPlotOpt('startAt', 0);
  $('#nameList').oninput = (e) => app.setNames(e.target.value);
  $('#btnAddNameText').onclick = () => { if (!app.nameList.length) app.setNames('Name'); app.addText({ x: 1600, y: 400 }); };
  $('#btnSeries').onclick = () => app.plotSeries();
  $('#btnSeriesNext').onclick = () => app.seriesNext();
  $('#btnSeriesStop').onclick = () => app.seriesCancel();
  $('#btnBand').onclick = () => app.plotBand();
  $('#btnBandApply').onclick = () => { const v = Number(String($('#bandMm').value).replace(',', '.')); if (app.applyBandCorrection(v)) $('#bandMm').value = ''; };

  // ---- Profile ----
  $('#btnProfileSave').onclick = () => { const n = $('#profileName').value || $('#profileSel').value; if (app.saveProfile(n)) { $('#profileName').value = ''; } };
  $('#btnProfileLoad').onclick = () => { const n = $('#profileSel').value; if (n) app.loadProfile(n); };
  $('#btnProfileDel').onclick = () => { const n = $('#profileSel').value; if (n && window.confirm(`Profil „${n}“ löschen?`)) app.deleteProfile(n); };
  $('#btnProfileExport').onclick = () => download(app.profileFile($('#profileSel').value || $('#profileName').value || 'Profil'));
  $('#btnProfileImport').onclick = () => $('#profileInput').click();
  $('#profileInput').onchange = async (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) app.importProfile(await f.text(), f.name); };

  // ---- Bild umwandeln ----
  const imgDlg = $('#imgDlg'); const imgIn = $('#imageInput');
  const io = { ...TRACE_DEFAULTS, detail: 220, height: 0.6 };
  let srcBitmap = null; let srcName = 'Bild'; let traced = null; let work = null; let timer = 0;
  const MODE_HINT = {
    logo: 'Für Logos, Scherenschnitte und Silhouetten: zeichnet die Umrisse dunkler Flächen, auf Wunsch mit Schraffur gefüllt.',
    linien: 'Für Strichzeichnungen und Ausmalbilder: folgt der Mitte jeder Linie, damit sie nur einmal gezeichnet wird.',
    foto: 'Für Fotos: Schraffur, die in dunklen Bereichen dichter wird. Gut für kontrastreiche Bilder.',
  };
  $('#btnImage').onclick = () => { imgDlg.showModal(); if (!srcBitmap) imgIn.click(); renderImg(); };
  $('#imgPick').onclick = () => imgIn.click();
  $('#imgClose').onclick = () => imgDlg.close();
  imgIn.onchange = async () => {
    const f = imgIn.files[0]; imgIn.value = ''; if (!f) return;
    try { srcBitmap = await createImageBitmap(f); srcName = f.name.replace(/\.[^.]+$/, '') || 'Bild'; $('#imgMsg').textContent = ''; }
    catch { srcBitmap = null; $('#imgMsg').textContent = `„${f.name}“ konnte nicht gelesen werden.`; }
    prepare(); schedule();
  };
  const prepare = () => {
    if (!srcBitmap) { work = null; return; }
    const k = Math.min(1, io.detail / Math.max(srcBitmap.width, srcBitmap.height));
    const w = Math.max(8, Math.round(srcBitmap.width * k)); const h = Math.max(8, Math.round(srcBitmap.height * k));
    const c = new OffscreenCanvas(w, h); const g = c.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(srcBitmap, 0, 0, w, h);
    work = g.getImageData(0, 0, w, h);
  };
  const schedule = () => { clearTimeout(timer); timer = setTimeout(runTrace, 120); renderImg(); };
  const runTrace = () => {
    if (!work) { traced = null; renderImg(); return; }
    const t0 = performance.now();
    traced = traceImage(work, io);
    const segs = traced.groups.reduce((s, g) => s + g.paths.reduce((a, p) => a + p.length - 1, 0), 0);
    $('#imgInfo').textContent = `${work.width} × ${work.height} Pixel · ${traced.groups.length} Farbe(n) · ${segs} Segmente · ${Math.round(performance.now() - t0)} ms`;
    $('#imgMsg').textContent = segs > 40000 ? 'Sehr viele Linien – das dauert lange. Weniger Details oder grösseren Schraffur-Abstand wählen.' : (segs ? '' : 'Keine Linien gefunden. Empfindlichkeit oder Helligkeit ändern.');
    renderImg();
  };
  const renderImg = () => {
    $$('[data-imgmode]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.imgmode === io.mode)));
    $$('#imgDlg [data-for]').forEach((l) => { l.hidden = !l.dataset.for.split(' ').includes(io.mode); });
    $('#imgModeHint').textContent = MODE_HINT[io.mode];
    $('#imgApply').disabled = !traced?.groups.length;
    const outs = { Thr: Math.round(io.threshold * 100) + ' %', Bright: (io.brightness > 0 ? '+' : '') + Math.round(io.brightness * 100) + ' %', Tones: io.tones, Hatch: io.hatch + ' px', Detail: io.detail + ' px', Speck: io.despeckle + ' px', Smooth: io.smooth, Height: Math.round(io.height * 100) + ' %' };
    for (const [k, v] of Object.entries(outs)) $('#outImg' + k).textContent = v;
    const c = $('#imgCanvas'); const dpr = window.devicePixelRatio || 1;
    const w = c.clientWidth || 360; const h = c.clientHeight || 300;
    c.width = w * dpr; c.height = h * dpr;
    const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
    if (!work) return;
    const s = Math.min(w / work.width, h / work.height); const ox = (w - work.width * s) / 2; const oy = (h - work.height * s) / 2;
    if (srcBitmap) { g.globalAlpha = 0.18; g.drawImage(srcBitmap, ox, oy, work.width * s, work.height * s); g.globalAlpha = 1; }
    if (!traced) return;
    g.lineWidth = 1; g.lineJoin = 'round'; g.lineCap = 'round';
    for (const grp of traced.groups) {
      g.strokeStyle = grp.hex; g.beginPath();
      for (const p of grp.paths) { g.moveTo(ox + p[0].x * s, oy + p[0].y * s); for (let i = 1; i < p.length; i++) g.lineTo(ox + p[i].x * s, oy + p[i].y * s); }
      g.stroke();
    }
  };
  $$('[data-imgmode]').forEach((b) => { b.onclick = () => { io.mode = b.dataset.imgmode; schedule(); }; });
  const imgOpt = (sel, key, conv = Number, reprep = false) => { $(sel).oninput = (e) => { io[key] = e.target.type === 'checkbox' ? e.target.checked : conv(e.target.value); if (reprep) prepare(); schedule(); }; $(sel).onchange = $(sel).oninput; };
  imgOpt('#imgFill', 'fill', String); imgOpt('#imgThr', 'threshold'); imgOpt('#imgBright', 'brightness'); imgOpt('#imgTones', 'tones');
  imgOpt('#imgHatch', 'hatch'); imgOpt('#imgDetail', 'detail', Number, true); imgOpt('#imgSpeck', 'despeckle'); imgOpt('#imgSmooth', 'smooth');
  imgOpt('#imgColors', 'colors'); imgOpt('#imgInvert', 'invert');
  $('#imgHeight').oninput = (e) => { io.height = Number(e.target.value); renderImg(); };
  $('#imgApply').onclick = () => { if (traced) { app.addTraced(traced, io.height, srcName); imgDlg.close(); } };

  // Musterauswahl mit Vorschaubildern
  const groups = { band: $('#pgBand'), motiv: $('#pgMotiv'), form: $('#pgForm') };
  for (const [id, def] of Object.entries(PATTERNS)) {
    const c = el('canvas', { width: 88, height: 42 });
    const b = el('button', { type: 'button', className: 'pbtn', title: `${def.name} hinzufügen` }, c, el('span', { textContent: def.name }));
    b.onclick = () => {
      // Motive in die Mitte der sichtbaren Fläche, leicht versetzt, damit sie nicht exakt übereinander liegen
      const n = st().doc.objects.length;
      app.addPattern(id, { x: 1600 + ((n % 5) - 2) * 160, y: 400 });
    };
    groups[def.kind].append(b);
    requestAnimationFrame(() => drawThumb(c, generatePattern(id).paths, def.kind));
  }

  // Tastatur
  document.addEventListener('keydown', (e) => {
    if (e.target.closest('input, select, textarea, dialog')) return;
    const ctrl = e.ctrlKey || e.metaKey; const o = app.selected;
    if (ctrl && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) app.redo(); else app.undo(); return; }
    if (ctrl && e.key.toLowerCase() === 'y') { e.preventDefault(); app.redo(); return; }
    if (ctrl && e.key.toLowerCase() === 'd') { e.preventDefault(); app.duplicateSelected(); return; }
    if (e.key === 'Escape') { app.select(null); app.setTool('select'); return; }
    const toolKey = { v: 'select', p: 'draw', b: 'brush', l: 'line', r: 'rect', c: 'ellipse', t: 'text', e: 'erase' }[e.key.toLowerCase()];
    if (toolKey && !ctrl && !e.altKey) { app.setTool(toolKey); return; }
    if (!o) return;
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); app.deleteSelected(); return; }
    const step = e.shiftKey ? 50 : 10;
    const mv = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (mv) { e.preventDefault(); app.updateObject(o.id, { t: { x: o.t.x + mv[0], y: o.t.y + mv[1] } }); }
  });

  // ---- Manuelle Steuerung ----
  const acts = {
    penUp: () => app.penUp(), penDown: () => app.penDown(), setHome: () => app.setHome(), goHome: () => app.goHome(),
    limitNeg: () => app.setPenLimit('neg'), limitPos: () => app.setPenLimit('pos'), sendServo: () => app.sendServo(),
    queryDebug: () => app.queryDebug(), motorsOn: () => app.setMotors(true), motorsOff: () => app.setMotors(false),
  };
  $$('[data-act]').forEach((b) => { b.onclick = () => acts[b.dataset.act](); });
  $$('[data-jog]').forEach((b) => { b.onclick = () => { const [r, p] = b.dataset.jog.split(',').map(Number); app.jog(r, p); }; });
  $$('[data-jogunit]').forEach((b) => { b.onclick = () => app.setJog('unit', b.dataset.jogunit); });
  $('#jogAmount').oninput = (e) => app.setJog(st().jog.unit === 'deg' ? 'deg' : 'steps', Number(e.target.value));
  $('#ignoreLimits').onchange = (e) => app.setJog('ignoreLimits', e.target.checked);

  // ---- Einstellungen ----
  $$('[data-set]').forEach((input) => {
    const k = input.dataset.set;
    const read = () => (input.type === 'checkbox' ? input.checked : Number(input.value));
    input.addEventListener(input.type === 'range' ? 'input' : 'change', () => app.setSetting(k, read()));
  });

  // ---- Einrichtungsdialog ----
  const dlg = $('#setup');
  dlg.addEventListener('cancel', (e) => { if (['flashing', 'verifying', 'bootport', 'appport'].includes(st().setup.step)) e.preventDefault(); else app.closeSetup(); });
  dlg.addEventListener('close', () => app.closeSetup());
  $('#setupPort').onclick = () => app.setupChoosePort();
  $('#setupGo').onclick = () => app.setupFlash();
  $('#setupManual').onclick = () => app.setupFlash({ manualReset: true });
  $('#setupDone').onclick = () => dlg.close();
  $('#setupBootPort').onclick = () => app.setupChooseBootPort();
  $('#setupAppPort').onclick = () => app.setupChooseAppPort();
  $$('#setupTargets [data-target]').forEach((b) => { b.onclick = () => app.setSetupTarget(b.dataset.target); });

  // ---- Assistent „Stift ausrichten“ ----
  const cal = $('#calib');
  $('#btnCalib').onclick = () => { app.calOpen(); cal.showModal(); };
  const closeCal = () => { app.calClose(); if (cal.open) cal.close(); };
  $('#calClose').onclick = closeCal;
  cal.addEventListener('cancel', (e) => { e.preventDefault(); closeCal(); });
  $$('[data-caljog]').forEach((b) => { b.onclick = () => { const [axis, n] = b.dataset.caljog.split(','); app.calJog(axis, Number(n)); }; });
  $$('[data-calnudge]').forEach((b) => { b.onclick = () => app.calNudge(Number(b.dataset.calnudge)); });
  $('#calSwap').onclick = () => app.calSwapDir();
  $('#calBack').onclick = () => app.calJog('pen', -(app.session?.pos.pen || 0));
  $('#calNext').onclick = () => {
    const c = st().cal;
    if (c.step === 'intro') app.calStart();
    else if (c.step === 'middle') app.calSetMiddle();
    else if (c.step === 'top') app.calMark('top');
    else if (c.step === 'bottom') app.calMark('bottom');
    else if (c.step === 'penUp') app.calAcceptUp();
    else if (c.step === 'penDown') app.calFinish();
    else closeCal();
  };

  const CAL_TEXT = {
    intro: 'Ei einspannen und Stift einsetzen, Netzteil anschliessen. Der Assistent hebt den Stift an, schaltet die Motoren ein und führt dich in vier Schritten durch das Ausrichten.',
    middle: 'Fahre den Stift genau über die Mitte des Eis, also über die dickste Stelle (Bild). Drehe das Ei so, dass die Stelle, an der die Zeichnung beginnen soll, unter dem Stift liegt.',
    top: 'Fahre den Stift Richtung einer Spitze – so weit, wie er noch sauber auf das Ei zeichnen kann. Diese Seite wird der obere Bildrand. Welche Spitze du nimmst, entscheidest du.',
    bottom: 'Der Stift ist zurück in der Mitte. Fahre ihn jetzt zur anderen Spitze, ebenso weit. Das wird der untere Bildrand.',
    penUp: 'Jetzt die Stifthöhe. Stelle den Stift so ein, dass er 2–3 mm über dem Ei schwebt. Er fährt bei jedem Klick sofort dorthin.',
    penDown: 'Jetzt senken: Stelle den Stift so ein, dass er das Ei leicht berührt. Nicht fest aufdrücken.',
    done: 'Fertig. Der Stift steht wieder in der Mitte. Mitte, Bildränder und Stifthöhe sind gespeichert; die Vorschau richtet die Zeichnung danach aus.',
  };
  const CAL_NEXT = { intro: 'Start', middle: 'Der Stift steht in der Mitte', top: 'Hier ist der obere Bildrand', bottom: 'Hier ist der untere Bildrand', penUp: 'Das ist oben', penDown: 'Das ist unten – speichern', done: 'Schliessen' };
  const CAL_ORDER = ['middle', 'top', 'bottom', 'penUp', 'penDown'];
  let lastCalArt = '';
  const renderCal = (c) => {
    if (!c.open) { if (cal.open) cal.close(); return; }
    const s = st(); const ready = app.motionReady;
    const penStep = c.step === 'penUp' || c.step === 'penDown';
    const art = penStep ? penSideView(c.step === 'penDown')
      : c.step === 'done' ? eggTopView('middle', { marked: { top: true, bottom: true } })
      : eggTopView(c.step === 'intro' ? 'middle' : c.step, { marked: { top: c.top !== null, bottom: c.bottom !== null } });
    if (art !== lastCalArt) { $('#calArt').innerHTML = art; lastCalArt = art; }
    $('#calArt').hidden = !art;
    $('#calText').textContent = !ready && c.step === 'intro' ? 'Bitte zuerst mit dem Plotter verbinden (oben „Verbinden“). Die Firmware muss kompatibel sein.' : CAL_TEXT[c.step];
    const idx = CAL_ORDER.indexOf(c.step);
    $$('.cal-steps li').forEach((li, i) => { li.dataset.state = c.step === 'done' || i < idx ? 'done' : i === idx ? 'now' : ''; });
    const jog = ['middle', 'top', 'bottom'].includes(c.step);
    $('#calJog').hidden = !jog;
    $('#calRotRow').hidden = c.step !== 'middle';
    const pos = s.pos.pen;
    $('#calPos').textContent = c.step === 'middle' ? `${fmtNum(pos)}` : `${pos > 0 ? '+' : ''}${fmtNum(pos)} ab Mitte`;
    $('#calPenCtrl').hidden = !penStep;
    if (penStep) $('#calDeg').textContent = `${c.step === 'penDown' ? s.settings.penDownDeg : s.settings.penUpDeg}°`;
    $('#calBack').hidden = !(c.step === 'top' || c.step === 'bottom') || Math.abs(pos) < 1;
    const msg = $('#calMsg'); msg.textContent = c.step === 'done' && c.result ? `Bildränder bei ${c.result.neg} und ${c.result.pos} Schritten${c.result.reversed ? ' (Bild gedreht, damit oben oben ist)' : ''}.` : (c.message || '');
    msg.dataset.kind = c.step === 'done' ? 'done' : c.message ? 'error' : '';
    const next = $('#calNext'); next.textContent = CAL_NEXT[c.step];
    const busy = s.busy || !ready;
    next.disabled = c.step !== 'done' && busy;
    $$('#calib [data-caljog], #calib [data-calnudge], #calSwap, #calBack').forEach((b) => { b.disabled = busy; });
  };

  // ---------- Darstellung ----------

  const setVal = (sel, v) => { const i = $(sel); if (document.activeElement !== i) { if (i.type === 'checkbox') i.checked = !!v; else i.value = v; } };

  const renderDesign = () => {
    const s = st(); const doc = s.doc; const sel = app.selected; const editable = app.editable;
    $$('fieldset[data-needs="edit"]').forEach((f) => { f.disabled = !editable; });
    $$('[data-tool]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.tool === s.tool)));
    $('#preview').dataset.tool = editable ? s.tool : 'none';
    $('#optBrush').hidden = s.tool !== 'brush'; $('#optEraser').hidden = s.tool !== 'erase';
    setVal('#brushWidth', s.toolOpts.brush); $('#outBrush').textContent = `${s.toolOpts.brush} mm`;
    setVal('#eraserSize', s.toolOpts.eraser); $('#outEraser').textContent = `${s.toolOpts.eraser}`;
    // Ei
    const egg = normalizeEgg(doc.egg);
    setVal('#eggPreset', egg.preset); setVal('#eggLength', egg.length); setVal('#eggWidth', egg.width);
    setVal('#eggPoint', egg.point); $('#outEggPoint').textContent = Math.round(egg.point * 100) + ' %';
    setVal('#eggPointTop', egg.pointTop); setVal('#eggCoverage', egg.coverage); $('#outEggCoverage').textContent = Math.round(egg.coverage * 100) + ' %';
    setVal('#eggPen', egg.penWidth); setVal('#eggCompensate', egg.compensate);
    $('#btnUndo').disabled = !s.canUndo; $('#btnRedo').disabled = !s.canRedo;
    setVal('#docName', doc.name || '');

    // Farb-Chips: oben für neue Objekte, unter „Ausgewählt“ für die Auswahl
    const chips = (current, title, onPick) => doc.colors.map((c) => {
      const b = el('button', { type: 'button', className: 'chip', role: 'radio', title: title(c) }, el('i', { style: `background:${c.hex}` }), c.name);
      b.setAttribute('aria-checked', String(c.id === current));
      b.dataset.color = c.id;
      b.onclick = () => onPick(c.id);
      return b;
    });
    $('#activeColors').replaceChildren(...chips(app.activeColor, (c) => `Neue Objekte in ${c.name}`, (id) => app.setActiveColor(id)));
    if (sel) $('#selColors').replaceChildren(...chips(sel.color, (c) => `„${sel.name}“ in ${c.name} plotten`, (id) => app.setSelectedColor(id)));

    // Auswahl
    $('#selPanel').hidden = !sel;
    if (sel) {
      setVal('#selName', sel.name); setVal('#selX', Math.round(sel.t.x)); setVal('#selY', Math.round(sel.t.y));
      setVal('#selS', Math.round(sel.t.s * 100)); setVal('#selR', Math.round(sel.t.r)); setVal('#selFx', sel.t.fx);
      $('#selText').hidden = sel.type !== 'text';
      if (sel.type === 'text') {
        const p = sel.params;
        setVal('#txtText', p.text); setVal('#txtFont', p.font); setVal('#txtAlign', p.align);
        setVal('#txtSize', p.size); $('#outTxtSize').textContent = p.size;
        setVal('#txtSpacing', p.spacing); $('#outTxtSpacing').textContent = p.spacing;
        setVal('#txtArc', p.arc); $('#outTxtArc').textContent = `${p.arc}°`;
        if (s.focusText === sel.id) { s.focusText = null; requestAnimationFrame(() => { const ta = $('#txtText'); ta.focus(); ta.select(); }); }
      }
      const box = $('#selParams');
      const key = sel.id + ':' + (sel.pattern || '');
      if (box.dataset.key !== key) {
        box.dataset.key = key;
        const def = sel.type === 'pattern' ? PATTERNS[sel.pattern] : null;
        box.replaceChildren(...Object.entries(def?.params || {}).map(([k, spec]) => {
          const [, min, max, step, label] = spec;
          if (typeof spec[0] === 'boolean') {
            const cb = el('input', { type: 'checkbox', checked: !!sel.params[k] });
            cb.onchange = () => app.updateObject(sel.id, { params: { [k]: cb.checked } });
            cb.dataset.param = k;
            return el('label', { className: 'check' }, cb, ' ' + label);
          }
          const out = el('output', { textContent: sel.params[k] });
          const r = el('input', { type: 'range', min, max, step, value: sel.params[k] });
          r.dataset.param = k;
          let editing = false;
          r.oninput = () => { if (!editing) { editing = app.beginEdit(); } out.textContent = r.value; app.updateObject(sel.id, { params: { [k]: Number(r.value) } }, { live: true }); };
          r.onchange = () => { if (editing) { editing = false; app.endEdit(); } };
          return el('label', { className: 'field' }, el('span', {}, label + ' ', out), r);
        }));
      } else {
        $$('[data-param]', box).forEach((i) => { const v = sel.params[i.dataset.param]; if (i.type === 'checkbox') i.checked = !!v; else if (document.activeElement !== i) { i.value = v; i.previousElementSibling?.querySelector?.('output') && (i.previousElementSibling.querySelector('output').textContent = v); } });
      }
    } else { $('#selParams').dataset.key = ''; }

    // Farbenliste
    const counts = new Map(); for (const o of doc.objects) counts.set(o.color, (counts.get(o.color) || 0) + 1);
    const list = $('#colorList'); const ae = document.activeElement;
    const typing = list.contains(ae) && ae.tagName === 'INPUT';
    const focusKey = list.contains(ae) ? ae.dataset.key : null;
    if (!typing) list.replaceChildren(...doc.colors.map((c, i) => {
      const on = el('input', { type: 'checkbox', checked: !c.off, title: c.off ? 'Stift ist aus: wird nicht geplottet' : 'Stift wird geplottet' });
      on.onchange = () => app.updateColor(c.id, { off: !on.checked });
      const pick = el('input', { type: 'color', value: c.hex, title: 'Farbe wählen' });
      pick.onchange = () => app.updateColor(c.id, { hex: pick.value });
      const name = el('input', { type: 'text', value: c.name, maxLength: 40, ariaLabel: 'Name der Farbe' });
      name.onchange = () => app.updateColor(c.id, { name: name.value });
      const up = el('button', { type: 'button', className: 'mini', textContent: '↑', title: 'Früher plotten', disabled: i === 0 }); up.onclick = () => app.moveColor(c.id, -1);
      const dn = el('button', { type: 'button', className: 'mini', textContent: '↓', title: 'Später plotten', disabled: i === doc.colors.length - 1 }); dn.onclick = () => app.moveColor(c.id, 1);
      const rm = el('button', { type: 'button', className: 'mini', textContent: '×', title: 'Farbe entfernen', disabled: doc.colors.length <= 1 }); rm.onclick = () => app.removeColor(c.id);
      up.dataset.key = c.id + ':up'; dn.dataset.key = c.id + ':down'; rm.dataset.key = c.id + ':rm';
      return el('li', { className: c.off ? 'off' : '' }, on, pick, name, el('span', { className: 'count', textContent: counts.get(c.id) ? `${counts.get(c.id)}×` : '–' }), up, dn, rm);
    }));
    if (!typing && focusKey) { const b = list.querySelector(`[data-key="${focusKey}"]`); if (b && !b.disabled) b.focus(); }

    // Objektliste (oben = zuletzt hinzugefügt)
    const colorOf = new Map(doc.colors.map((c) => [c.id, c.hex]));
    const items = [...doc.objects].reverse().map((o) => {
      const b = el('button', { type: 'button', className: 'obj' + (o.hidden ? ' hidden-obj' : '') }, el('i', { className: 'dot', style: `background:${colorOf.get(o.color)}` }), el('span', { textContent: o.name }));
      b.setAttribute('aria-current', String(o.id === s.selection));
      b.onclick = () => app.select(o.id);
      const eye = el('button', { type: 'button', className: 'mini', textContent: o.hidden ? '○' : '●', title: o.hidden ? 'Einblenden (wird geplottet)' : 'Ausblenden (wird nicht geplottet)' });
      eye.onclick = () => app.updateObject(o.id, { hidden: !o.hidden });
      return el('li', {}, b, eye);
    });
    $('#objectList').replaceChildren(...(items.length ? items : [el('li', { className: 'empty', textContent: 'Noch nichts auf dem Ei. Wähle ein Muster oder füge eine SVG hinzu.' })]));
  };

  let lastLogLen = -1;
  const render = () => {
    const s = st();
    const plotting = app.plotting;
    const c = s.conn;
    $$('.mode button').forEach((b) => { b.setAttribute('aria-checked', String(b.dataset.mode === s.mode)); b.disabled = !!app.session || plotting; });
    const dot = $('#connDot');
    dot.dataset.s = c.status === 'connected' ? (c.compat?.ok ? (c.compat.level === 'update' ? 'warn' : 'connected') : 'error') : c.status;
    const usb = c.usb ? `${c.usb.board}` : '';
    $('#connText').textContent = c.status === 'connected'
      ? `${s.mode === 'demo' ? 'Demo-Plotter' : usb}, Firmware ${c.firmware?.version || '?'}${c.firmware?.build ? ' (' + c.firmware.build + ')' : ''}`
      : c.status === 'connecting' ? 'Verbinde und lese Firmware-Version …' : (c.message || 'Nicht verbunden');
    const btnC = $('#btnConnect');
    btnC.textContent = app.session ? 'Trennen' : 'Verbinden';
    btnC.classList.toggle('primary', !app.session);
    btnC.disabled = c.status === 'connecting' || (s.mode === 'real' && !s.webSerial);
    $('#noticeSerial').hidden = s.webSerial;
    $('#noticeDemo').hidden = s.mode !== 'demo';
    const warn = $('#noticeCompat');
    warn.hidden = !(c.status === 'connected' && c.compat && c.compat.level !== 'ok');
    if (!warn.hidden) warn.textContent = c.message;
    const pr = s.plot.penRequest;
    $('#noticePen').hidden = !pr;
    if (pr) {
      $('#penSwatch').style.background = pr.color?.hex || '#1f2a2e';
      $('#penText').textContent = `Stift wechseln (${pr.index} von ${pr.of}): ${pr.color?.name || 'nächste Farbe'} einsetzen.`;
    }

    const motion = app.motionReady && !plotting && !s.busy;
    $$('fieldset[data-needs="motion"]').forEach((f) => { f.disabled = !motion; });
    $$('[data-jogunit]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.jogunit === s.jog.unit)));
    const ja = $('#jogAmount');
    if (s.jog.unit === 'deg') { ja.min = 1; ja.max = 90; ja.step = 1; ja.value = s.jog.deg; $('#jogVal').textContent = `${s.jog.deg}°`; }
    else { ja.min = 10; ja.max = 1000; ja.step = 10; ja.value = s.jog.steps; $('#jogVal').textContent = `${s.jog.steps} Schritte`; }
    $('#ignoreLimits').checked = s.jog.ignoreLimits;
    $('#posRot').textContent = fmtNum(s.pos.rot); $('#posPen').textContent = fmtNum(s.pos.pen);
    $('#limNeg').textContent = fmtNum(s.limits.neg); $('#limPos').textContent = fmtNum(s.limits.pos);

    $$('[data-set]').forEach((input) => {
      const v = s.settings[input.dataset.set];
      if (document.activeElement === input && input.type !== 'range') return;
      if (input.type === 'checkbox') input.checked = !!v; else input.value = String(v);
      input.disabled = plotting;
    });
    $$('[data-out]').forEach((o) => { const k = o.dataset.out; o.textContent = s.settings[k] + (k.endsWith('Deg') ? '°' : ''); });

    // Zeichenfläche
    const pd = s.plotData; const doc = s.doc;
    $('#drop').hidden = doc.objects.length > 0 || s.tool !== 'select';
    const info = $('#fileInfo');
    info.textContent = doc.objects.length
      ? `${doc.name}: ${doc.objects.length} Objekte, ${pd.groups.length} Farbe(n), ${pd.segments} Segmente${pd.clipped ? '. Teile ausserhalb des Stiftbereichs werden abgeschnitten' : ''}`
      : 'Leerer Entwurf';
    info.classList.toggle('warn', pd.clipped);
    $('#posInfo').textContent = c.status === 'connected' ? `Stiftgrenzen ${fmtNum(s.limits.neg)} bis ${fmtNum(s.limits.pos)}` : '';
    let start = null;
    try { start = makeMapper({ limits: s.limits, settings: s.settings }).zeroPoint(); } catch { /* ungültige Grenzen */ }
    const ps = s.plot.state;
    const plotView = plotting || ps === PlotState.DONE || ps === PlotState.ABORTED || ps === PlotState.FAILED;
    const sim = s.sim;
    const view = s.plot.view; const ownUnits = !view || s.plot.kind === 'band';
    preview.set(sim.active
      ? { mode: 'plot', groups: pd.groups, doneUnit: sim.unit, dot: sim.x != null ? { x: sim.x, y: sim.y } : null, start }
      : plotView
        ? { mode: 'plot', groups: view || pd.groups, doneUnit: ps === PlotState.DONE ? Infinity : ownUnits ? s.plot.unit : 0, dot: plotting && s.plot.x != null ? { x: s.plot.x, y: s.plot.y } : null, start }
        : { mode: 'edit', doc, tool: s.tool });
    $('#egg3dBox').hidden = !show3d;
    if (show3d) requestAnimationFrame(draw3d);

    // Reiter „Plotten“
    const fmtDur = (sec) => (sec >= 3600 ? `${Math.floor(sec / 3600)} h ${Math.round((sec % 3600) / 60)} min` : sec >= 60 ? `${Math.round(sec / 60)} min` : `${Math.max(1, Math.round(sec))} s`);
    $('#plotEstimate').textContent = pd.segments ? `Geschätzte Dauer: ${fmtDur(pd.estimate)} plus Stiftwechsel · ${pd.groups.length} Stift(e) · ${pd.segments} Segmente` : 'Noch nichts zu plotten.';
    $('#btnSim').textContent = sim.active && sim.running ? 'Simulation stoppen' : 'Simulation starten';
    $('#btnSim').disabled = plotting || !pd.segments;
    setVal('#optMarks', s.plotOpts.marks);
    setVal('#optStartAt', s.plotOpts.startAt); $('#outStartAt').textContent = s.plotOpts.startAt ? `${s.plotOpts.startAt} %` : 'Anfang';
    $('#btnResumeLast').disabled = !(s.plot.totalUnits && s.plot.unit && (ps === PlotState.ABORTED || ps === PlotState.FAILED));
    const names = app.nameList;
    if (document.activeElement !== $('#nameList')) $('#nameList').value = s.names.list;
    const hasNameText = doc.objects.some((o) => o.type === 'text' && /\{name\}/.test(o.params.text));
    $('#nameInfo').textContent = !names.length ? '' : hasNameText ? `${names.length} Namen · Vorschau zeigt „${app.vars.name}“` : `${names.length} Namen – es fehlt noch ein Text mit {name}.`;
    $('#btnSeries').disabled = !names.length || !hasNameText || !app.canPlot || s.series.active;
    const se = s.series;
    $('#noticeSeries').hidden = !(se.active && se.waiting);
    if (se.active && se.waiting) $('#seriesText').textContent = `Ei ${se.index} von ${se.of} ist fertig. Nächstes Ei einsetzen: ${se.waiting}.`;
    // Profile
    const ps2 = $('#profileSel'); const keep = ps2.value;
    const names2 = s.profiles.map((p) => p.name);
    if (ps2.dataset.list !== names2.join('\n')) {
      ps2.dataset.list = names2.join('\n');
      ps2.replaceChildren(...(names2.length ? names2.map((n) => el('option', { value: n, textContent: n })) : [el('option', { value: '', textContent: '– noch keine –' })]));
      if (names2.includes(keep)) ps2.value = keep;
    }
    $('#btnProfileLoad').disabled = !names2.length; $('#btnProfileDel').disabled = !names2.length;

    // Aktionsleiste
    $('#btnPlot').hidden = plotting; $('#btnPlot').disabled = !app.canPlot;
    $('#btnPause').hidden = !(ps === PlotState.RUNNING);
    $('#btnResume').hidden = !(ps === PlotState.PAUSED || ps === PlotState.PAUSING);
    $('#btnResume').disabled = ps === PlotState.PAUSING;
    $('#btnAbort').hidden = !plotting; $('#btnAbort').disabled = ps === PlotState.ABORTING;
    $('#btnLoad').disabled = plotting;
    const pct = Math.round(s.plot.progress || 0);
    $('#progress i').style.width = `${pct}%`; $('#progress').setAttribute('aria-valuenow', String(pct));
    $('#plotStatus').textContent = (sim.active ? (sim.running ? `Simulation: ${fmtDur(sim.t)} von ${fmtDur(sim.total)}${sim.pen ? ` · Stift ${sim.pen.name}` : ''}` : `Simulation fertig: ${fmtDur(sim.total)}`) : null) || (pr ? `Stiftwechsel bei ${pct} %` : null) || {
      running: `${pct} %`, pausing: 'Pausiert nach dem aktuellen Befehl …', paused: `Pausiert bei ${pct} %`, aborting: 'Breche ab …',
    }[ps] || s.plot.message || (doc.objects.length && !app.motionReady ? 'Zum Plotten verbinden' : '');

    if (s.log.length !== lastLogLen) {
      lastLogLen = s.log.length;
      const box = $('#log');
      const atBottom = box.parentElement.scrollTop + box.parentElement.clientHeight >= box.parentElement.scrollHeight - 30;
      box.replaceChildren(...s.log.slice(-300).map((l) => {
        const d = document.createElement('div'); d.className = l.type;
        d.textContent = (l.type === 'tx' ? '→ ' : l.type === 'rx' || l.type === 'dbg' ? '← ' : '') + l.text; return d;
      }));
      if (atBottom) box.parentElement.scrollTop = box.parentElement.scrollHeight;
    }

    renderDesign();
    renderSetup(s.setup);
    renderCal(s.cal);
  };

  const renderSetup = (su) => {
    if (!su.open) return;
    const stepKey = { done: 'verifying', error: su.prevStep || 'intro', bootport: 'flashing', appport: 'verifying' }[su.step] || su.step;
    const idx = STEP_ORDER.indexOf(stepKey);
    const busySteps = ['flashing', 'verifying', 'bootport', 'appport'];
    $$('#setupTargets [data-target]').forEach((b) => { b.setAttribute('aria-checked', String(b.dataset.target === su.target)); b.disabled = busySteps.includes(su.step) || !(manifestTargets(su.manifest).some((x) => x.id === b.dataset.target)); });
    $$('.steps li').forEach((li, i) => { li.dataset.state = su.step === 'done' || i < idx ? 'done' : i === idx ? 'now' : ''; });
    const m = su.manifest; const facts = []; const tg = app.setupTarget;
    if (m && tg) {
      facts.push(['Zielplatine', tg.board || m.board], ['Firmware', `EggDuino V${m.version}, Build ${m.build}${m.demo ? ' (Demo)' : ''}`]);
      if (tg.size) facts.push(['Grösse', tg.id === 'devia' ? `${tg.size} Byte, ab Adresse 0x2000` : `${tg.size} Byte von 32 256 Byte`]);
      facts.push(['SHA-256', tg.sha256]);
    }
    if (su.usb) facts.push(['Gewählter Port', `${su.usb.board}, ${su.usb.chip}, USB ${su.usb.ids}`]);
    $('#setupFacts').replaceChildren(...facts.flatMap(([k, v]) => [el('dt', { textContent: k }), el('dd', { textContent: v })]));
    const msg = $('#setupMsg');
    msg.dataset.kind = su.step === 'error' ? 'error' : su.step === 'done' ? 'done' : '';
    msg.textContent = su.message || (su.step === 'intro' ? 'Arduino per USB anschliessen und den Port wählen. Eine laufende Steuerverbindung wird vorher geschlossen.'
      : su.step === 'confirm' ? (su.usb?.status === 'unknown' ? 'Unbekannter USB-Wandler: Ob es ein Uno ist, prüft die Installation vor dem Schreiben anhand der Chip-Signatur.' : 'Bereit. Die bisherige Firmware auf dem Arduino wird überschrieben.') : '');
    const busy = ['flashing', 'verifying'].includes(su.step);
    $('#setupBootPort').hidden = su.step !== 'bootport';
    $('#setupAppPort').hidden = su.step !== 'appport';
    $('#setupProgress').hidden = !busy && su.step !== 'done';
    $('#setupProgress i').style.width = `${Math.round(su.progress || 0)}%`;
    $('#setupHint').hidden = !su.hint; $('#setupHint').textContent = su.hint || '';
    $('#setupPort').hidden = busySteps.includes(su.step) || su.step === 'done';
    $('#setupPort').textContent = su.usb ? 'Anderen Port wählen' : 'USB-Port wählen';
    $('#setupPort').disabled = !m;
    $('#setupGo').hidden = su.step !== 'confirm';
    $('#setupManual').hidden = !(su.step === 'error' && su.canRetryManual);
    $('#setupDone').hidden = su.step !== 'done';
    $('#setupClose').disabled = busySteps.includes(su.step);
  };

  app.addEventListener('change', render);
  render();
}
