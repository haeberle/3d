// Verbindet die HTML-Oberfläche mit dem AppController.

import { Preview } from './preview.js';
import { PlotState } from '../plot/runner.js';
import { makeMapper } from '../plot/planner.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const fmtNum = (n) => String(n).replace('-', '−');
const STEP_ORDER = ['intro', 'confirm', 'flashing', 'verifying'];

export function bindUi(app) {
  const st = () => app.state;
  const preview = new Preview($('#preview'));
  preview.onView = () => { $('#btnZoomReset').hidden = !preview.zoomed; };
  $('#btnZoomReset').onclick = () => preview.resetView();

  // ---- Kopfzeile ----
  $$('.mode button').forEach((b) => { b.onclick = () => app.setMode(b.dataset.mode); });
  $('#btnConnect').onclick = () => (app.session ? app.disconnect() : app.connect());
  $('#btnSetup').onclick = async () => { $('#setup').showModal(); await app.openSetup(); };

  // ---- Datei ----
  const fileInput = $('#fileInput');
  const openFile = () => fileInput.click();
  $('#drop').onclick = openFile; $('#btnLoad').onclick = openFile;
  const readFile = async (f) => {
    if (!f) return;
    if (!/\.svg$/i.test(f.name) && f.type !== 'image/svg+xml') { app.log('err', `„${f.name}“ ist keine SVG-Datei.`); return; }
    app.loadSvg(await f.text(), f.name);
    preview.resetView();
  };
  fileInput.onchange = () => { readFile(fileInput.files[0]); fileInput.value = ''; };
  const shell = $('#shell');
  shell.addEventListener('dragover', (e) => { e.preventDefault(); shell.classList.add('dragover'); });
  shell.addEventListener('dragleave', () => shell.classList.remove('dragover'));
  shell.addEventListener('drop', (e) => { e.preventDefault(); shell.classList.remove('dragover'); readFile(e.dataTransfer?.files?.[0]); });

  // ---- Plot ----
  $('#btnPlot').onclick = () => app.startPlot();
  $('#btnPause').onclick = () => app.pausePlot();
  $('#btnResume').onclick = () => app.resumePlot();
  $('#btnAbort').onclick = () => app.abortPlot();

  // ---- Reiter ----
  $$('.tabs button').forEach((b) => {
    b.onclick = () => {
      $$('.tabs button').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
      $$('.tab').forEach((p) => { p.hidden = p.dataset.pane !== b.dataset.tab; });
    };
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
  $$('[data-set]').forEach((el) => {
    const k = el.dataset.set;
    const read = () => (el.type === 'checkbox' ? el.checked : Number(el.value));
    el.addEventListener(el.type === 'range' ? 'input' : 'change', () => app.setSetting(k, read()));
  });

  // ---- Einrichtungsdialog ----
  const dlg = $('#setup');
  dlg.addEventListener('cancel', (e) => { if (['flashing', 'verifying'].includes(st().setup.step)) e.preventDefault(); else app.closeSetup(); });
  dlg.addEventListener('close', () => app.closeSetup());
  $('#setupPort').onclick = () => app.setupChoosePort();
  $('#setupGo').onclick = () => app.setupFlash();
  $('#setupManual').onclick = () => app.setupFlash({ manualReset: true });
  $('#setupDone').onclick = () => dlg.close();

  let lastLogLen = -1;
  const render = () => {
    const s = st();
    const plotting = app.plotting;
    const c = s.conn;
    // Kopfzeile
    $$('.mode button').forEach((b) => { b.setAttribute('aria-checked', String(b.dataset.mode === s.mode)); b.disabled = !!app.session || plotting; });
    const dot = $('#connDot');
    dot.dataset.s = c.status === 'connected' ? (c.compat?.ok ? (c.compat.level === 'update' ? 'warn' : 'connected') : 'error') : c.status;
    const usb = c.usb ? `${c.usb.board}` : '';
    $('#connText').textContent = c.status === 'connected'
      ? `${s.mode === 'demo' ? 'Demo-Plotter' : usb} · Firmware ${c.firmware?.version || '?'}${c.firmware?.build ? ' (' + c.firmware.build + ')' : ''}`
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

    // Steuerung
    const motion = app.motionReady && !plotting && !s.busy;
    $$('fieldset[data-needs="motion"]').forEach((f) => { f.disabled = !motion; });
    $$('[data-jogunit]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.jogunit === s.jog.unit)));
    const ja = $('#jogAmount');
    if (s.jog.unit === 'deg') { ja.min = 1; ja.max = 90; ja.step = 1; ja.value = s.jog.deg; $('#jogVal').textContent = `${s.jog.deg}°`; }
    else { ja.min = 10; ja.max = 1000; ja.step = 10; ja.value = s.jog.steps; $('#jogVal').textContent = `${s.jog.steps} Schritte`; }
    $('#ignoreLimits').checked = s.jog.ignoreLimits;
    $('#posRot').textContent = fmtNum(s.pos.rot); $('#posPen').textContent = fmtNum(s.pos.pen);
    $('#limNeg').textContent = fmtNum(s.limits.neg); $('#limPos').textContent = fmtNum(s.limits.pos);

    // Einstellungen
    $$('[data-set]').forEach((el) => {
      const v = s.settings[el.dataset.set];
      if (document.activeElement === el && el.type !== 'range') return;
      if (el.type === 'checkbox') el.checked = !!v; else el.value = String(v);
      el.disabled = plotting;
    });
    $$('[data-out]').forEach((o) => { const k = o.dataset.out; o.textContent = s.settings[k] + (k.endsWith('Deg') ? '°' : ''); });

    // Datei und Vorschau
    const svg = s.svg;
    $('#drop').hidden = !!svg;
    $('#fileInfo').textContent = svg ? `${svg.name} · ${svg.paths.length} Pfade · ${svg.segments} Segmente` : 'Keine Datei geladen';
    $('#posInfo').textContent = c.status === 'connected' ? `Stiftgrenzen ${fmtNum(s.limits.neg)} bis ${fmtNum(s.limits.pos)}` : '';
    let start = null;
    try { start = makeMapper({ limits: s.limits, settings: s.settings }).zeroPoint(); } catch { /* ungültige Grenzen */ }
    preview.set({ paths: svg?.paths, doneUnit: s.plot.state === PlotState.DONE ? Infinity : s.plot.unit, dot: plotting && s.plot.x != null ? { x: s.plot.x, y: s.plot.y } : null, start });

    // Aktionsleiste
    const ps = s.plot.state;
    $('#btnPlot').hidden = plotting; $('#btnPlot').disabled = !app.canPlot;
    $('#btnPause').hidden = !(ps === PlotState.RUNNING);
    $('#btnResume').hidden = !(ps === PlotState.PAUSED || ps === PlotState.PAUSING);
    $('#btnResume').disabled = ps === PlotState.PAUSING;
    $('#btnAbort').hidden = !plotting; $('#btnAbort').disabled = ps === PlotState.ABORTING;
    $('#btnLoad').disabled = plotting;
    const pct = Math.round(s.plot.progress || 0);
    $('#progress i').style.width = `${pct}%`; $('#progress').setAttribute('aria-valuenow', String(pct));
    $('#plotStatus').textContent = {
      running: `${pct} %`, pausing: 'Pausiert nach dem aktuellen Befehl …', paused: `Pausiert bei ${pct} %`, aborting: 'Breche ab …',
    }[ps] || s.plot.message || (svg && !app.motionReady ? 'Zum Plotten verbinden' : '');

    // Protokoll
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

    renderSetup(s.setup);
  };

  const renderSetup = (su) => {
    if (!su.open) return;
    const idx = STEP_ORDER.indexOf(su.step === 'done' ? 'verifying' : su.step === 'error' ? (su.prevStep || 'intro') : su.step);
    $$('.steps li').forEach((li, i) => { li.dataset.state = su.step === 'done' || i < idx ? 'done' : i === idx ? 'now' : ''; });
    const m = su.manifest; const facts = [];
    if (m) {
      facts.push(['Zielplatine', m.board], ['Firmware', `EggDuino V${m.version}, Build ${m.build}${m.demo ? ' (Demo)' : ''}`]);
      if (m.size) facts.push(['Grösse', `${m.size} Byte von 32 256 Byte`]);
      facts.push(['SHA-256', m.sha256]);
    }
    if (su.usb) facts.push(['Gewählter Port', `${su.usb.board} · ${su.usb.chip} · USB ${su.usb.ids}`]);
    $('#setupFacts').replaceChildren(...facts.flatMap(([k, v]) => { const dt = document.createElement('dt'); dt.textContent = k; const dd = document.createElement('dd'); dd.textContent = v; return [dt, dd]; }));
    const msg = $('#setupMsg');
    msg.dataset.kind = su.step === 'error' ? 'error' : su.step === 'done' ? 'done' : '';
    msg.textContent = su.message || (su.step === 'intro' ? 'Arduino per USB anschliessen und den Port wählen. Eine laufende Steuerverbindung wird vorher geschlossen.'
      : su.step === 'confirm' ? (su.usb?.status === 'unknown' ? 'Unbekannter USB-Wandler: Ob es ein Uno ist, prüft die Installation vor dem Schreiben anhand der Chip-Signatur.' : 'Bereit. Die bisherige Firmware auf dem Arduino wird überschrieben.') : '');
    const busy = ['flashing', 'verifying'].includes(su.step);
    $('#setupProgress').hidden = !busy && su.step !== 'done';
    $('#setupProgress i').style.width = `${Math.round(su.progress || 0)}%`;
    $('#setupHint').hidden = !su.hint; $('#setupHint').textContent = su.hint || '';
    $('#setupPort').hidden = busy || su.step === 'done';
    $('#setupPort').textContent = su.usb ? 'Anderen Port wählen' : 'USB-Port wählen';
    $('#setupPort').disabled = !m;
    $('#setupGo').hidden = su.step !== 'confirm';
    $('#setupManual').hidden = !(su.step === 'error' && su.canRetryManual);
    $('#setupDone').hidden = su.step !== 'done';
    $('#setupClose').disabled = busy;
  };

  app.addEventListener('change', render);
  render();
}
