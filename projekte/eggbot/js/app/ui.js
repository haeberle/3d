// Verbindet die HTML-Oberfläche mit dem AppController.

import { Preview, drawThumb } from './preview.js';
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
    $('#preview').classList.toggle('tool-draw', s.tool === 'draw' && editable);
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
      const pick = el('input', { type: 'color', value: c.hex, title: 'Farbe wählen' });
      pick.onchange = () => app.updateColor(c.id, { hex: pick.value });
      const name = el('input', { type: 'text', value: c.name, maxLength: 40, ariaLabel: 'Name der Farbe' });
      name.onchange = () => app.updateColor(c.id, { name: name.value });
      const up = el('button', { type: 'button', className: 'mini', textContent: '↑', title: 'Früher plotten', disabled: i === 0 }); up.onclick = () => app.moveColor(c.id, -1);
      const dn = el('button', { type: 'button', className: 'mini', textContent: '↓', title: 'Später plotten', disabled: i === doc.colors.length - 1 }); dn.onclick = () => app.moveColor(c.id, 1);
      const rm = el('button', { type: 'button', className: 'mini', textContent: '×', title: 'Farbe entfernen', disabled: doc.colors.length <= 1 }); rm.onclick = () => app.removeColor(c.id);
      up.dataset.key = c.id + ':up'; dn.dataset.key = c.id + ':down'; rm.dataset.key = c.id + ':rm';
      return el('li', {}, pick, name, el('span', { className: 'count', textContent: counts.get(c.id) ? `${counts.get(c.id)}×` : '–' }), up, dn, rm);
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
    $('#drop').hidden = doc.objects.length > 0;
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
    preview.set(plotView
      ? { mode: 'plot', groups: pd.groups, doneUnit: ps === PlotState.DONE ? Infinity : s.plot.unit, dot: plotting && s.plot.x != null ? { x: s.plot.x, y: s.plot.y } : null, start }
      : { mode: 'edit', doc, tool: s.tool });

    // Aktionsleiste
    $('#btnPlot').hidden = plotting; $('#btnPlot').disabled = !app.canPlot;
    $('#btnPause').hidden = !(ps === PlotState.RUNNING);
    $('#btnResume').hidden = !(ps === PlotState.PAUSED || ps === PlotState.PAUSING);
    $('#btnResume').disabled = ps === PlotState.PAUSING;
    $('#btnAbort').hidden = !plotting; $('#btnAbort').disabled = ps === PlotState.ABORTING;
    $('#btnLoad').disabled = plotting;
    const pct = Math.round(s.plot.progress || 0);
    $('#progress i').style.width = `${pct}%`; $('#progress').setAttribute('aria-valuenow', String(pct));
    $('#plotStatus').textContent = (pr ? `Stiftwechsel bei ${pct} %` : null) || {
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
