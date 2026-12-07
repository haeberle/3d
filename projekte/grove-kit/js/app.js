// Interaktive Anleitung Grove Beginner Kit – Seitenlogik.
import { compile, PROG_MAX } from './compiler.js';
import { TOOLBOX, defineBlocks, makeTheme } from './blocks.js';
import { BLOCKS } from './lektionen-bloecke.js';
import { Board, NeedsBlockFirmware, supported } from './upload.js';
import { compileAndUpload, AssistantError } from './codecraft.js';
import { befehleIn } from './befehle.js';

const store = { get(k, d) { try { const v = localStorage.getItem('grovekit-' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('grovekit-' + k, JSON.stringify(v)); } catch (e) {} } };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------- Module ---------- */
const M = {
  led:    { n: 'LED', t: 'Digital', p: 'D4', x: 20, y: 20, w: 135, h: 130, l: 1, d: 'Eine rote Status-LED. Mit digitalWrite() schaltest du sie ein und aus; an einem PWM-Pin lässt sie sich mit analogWrite() auch dimmen.' },
  buzzer: { n: 'Buzzer', t: 'Digital / PWM', p: 'D5', x: 165, y: 20, w: 135, h: 130, l: 4, d: 'Piezo-Summer für Töne und Signale. tone() spielt eine Frequenz, analogWrite() regelt per PWM die Lautstärke.' },
  oled:   { n: 'OLED-Display 0,96″', t: 'I²C', p: '0x78', x: 20, y: 160, w: 280, h: 140, l: 7, d: '128 × 64 Pixel, selbstleuchtend und sehr kontrastreich (Controller SSD1315). Angesteuert mit der Bibliothek U8g2 bzw. U8x8.' },
  button: { n: 'Taster', t: 'Digital', p: 'D6', x: 20, y: 310, w: 135, h: 130, l: 2, d: 'Liefert HIGH, solange er gedrückt ist, sonst LOW. Ideal für Eingaben.' },
  rotary: { n: 'Drehpotentiometer', s: 'Drehpoti', t: 'Analog', p: 'A0', x: 165, y: 310, w: 135, h: 130, l: 3, d: 'Ein Drehregler: analogRead() liefert je nach Stellung 0 bis 1023.' },
  light:  { n: 'Lichtsensor', t: 'Analog', p: 'A6', x: 600, y: 20, w: 135, h: 130, l: 5, d: 'Misst die Umgebungshelligkeit. Je heller, desto grösser der Wert (0–1023).' },
  sound:  { n: 'Soundsensor', t: 'Analog', p: 'A2', x: 745, y: 20, w: 135, h: 130, l: 6, d: 'Misst die Lautstärke. Klatschen oder Sprechen ergibt deutliche Ausschläge.' },
  temp:   { n: 'Temperatur & Feuchte', t: 'Digital / I²C', p: 'D3', x: 600, y: 160, w: 280, h: 140, l: 8, d: 'Misst Temperatur und relative Luftfeuchtigkeit. Kits bis Oktober 2025: DHT11 an D3. Neuere Kits: DHT20 am I²C-Bus (0x38).' },
  air:    { n: 'Luftdrucksensor', s: 'Luftdruck', t: 'I²C', p: '0x77', x: 600, y: 310, w: 135, h: 130, l: 9, d: 'Misst Luftdruck und Temperatur, daraus lässt sich die ungefähre Höhe über Meer berechnen. Kits bis Oktober 2025: BMP280, neuere Kits: SPA06-003 – beide an I²C-Adresse 0x77.' },
  accel:  { n: '3-Achsen-Beschleunigung', s: 'Beschleunig.', t: 'I²C', p: '0x19', x: 745, y: 310, w: 135, h: 130, l: 10, d: 'LIS3DHTR: misst Beschleunigung in X, Y und Z – also Neigung, Erschütterung und Bewegung. Die Kit-Tabelle nennt 0x63, die Bibliothek verwendet 0x19.' }
};
const ICON = {
  led: (x, y) => `<circle cx="${x}" cy="${y}" r="17" fill="#d9302a" stroke="#1F2A2E" stroke-width="1.2"/><circle cx="${x - 5}" cy="${y - 6}" r="5" fill="#ffb0a8"/>`,
  buzzer: (x, y) => `<circle cx="${x}" cy="${y}" r="24" fill="#16191d"/><circle cx="${x}" cy="${y}" r="4" fill="#555"/>`,
  oled: (x, y) => `<rect x="${x - 70}" y="${y - 28}" width="140" height="56" rx="3" fill="#050505"/><text x="${x}" y="${y + 6}" text-anchor="middle" font-size="16" style="fill:#8fd8ff;font-family:Consolas,monospace">Hallo!</text>`,
  button: (x, y) => `<rect x="${x - 20}" y="${y - 20}" width="40" height="40" rx="4" fill="#d9dde6"/><circle cx="${x}" cy="${y}" r="12" fill="#222"/>`,
  rotary: (x, y) => `<circle cx="${x}" cy="${y}" r="22" fill="#d9dde6"/><circle cx="${x}" cy="${y}" r="15" fill="#2b2b2b"/><rect x="${x - 2}" y="${y - 15}" width="4" height="12" fill="#fff"/>`,
  light: (x, y) => `<rect x="${x - 10}" y="${y - 10}" width="20" height="20" rx="3" fill="#F2C14E"/><path d="M${x - 6} ${y}h12" stroke="#8a5a00" stroke-width="2"/>`,
  sound: (x, y) => `<circle cx="${x}" cy="${y}" r="15" fill="#c9ced8"/><circle cx="${x}" cy="${y}" r="9" fill="#333"/>`,
  temp: (x, y) => `<rect x="${x - 18}" y="${y - 24}" width="36" height="48" rx="3" fill="#5aa8e2"/><g fill="#2b78b8">${[0, 1, 2, 3].map((i) => `<rect x="${x - 12}" y="${y - 18 + i * 11}" width="24" height="6"/>`).join('')}</g>`,
  air: (x, y) => `<rect x="${x - 10}" y="${y - 10}" width="20" height="20" rx="2" fill="#c0c4cc"/><circle cx="${x + 4}" cy="${y - 4}" r="2.5" fill="#333"/>`,
  accel: (x, y) => `<rect x="${x - 10}" y="${y - 10}" width="20" height="20" rx="2" fill="#222"/><circle cx="${x - 5}" cy="${y - 5}" r="1.6" fill="#aaa"/>`
};
const grove = (x, y) => `<rect x="${x}" y="${y}" width="34" height="22" rx="2" fill="#f4f4f4"/><rect x="${x + 5}" y="${y + 5}" width="24" height="10" fill="#d6d6d6"/>`;
function boardSVG(hl = [], live = true) {
  const holes = (x1, y1, x2, y2) => { let s = ''; const n = Math.floor(Math.hypot(x2 - x1, y2 - y1) / 11); for (let i = 1; i < n; i++) s += `<circle cx="${x1 + (x2 - x1) * i / n}" cy="${y1 + (y2 - y1) * i / n}" r="2.6"/>`; return s; };
  let s = `<svg class="board${live ? ' live' : ''}" viewBox="0 0 900 460" role="${live ? 'group' : 'img'}" aria-label="Grove Beginner Kit: Platine mit 10 Modulen und Seeeduino Lotus">`;
  s += `<rect x="4" y="4" width="892" height="452" rx="22" class="base"/>`;
  s += `<g class="holes">${holes(160, 20, 160, 450)}${holes(20, 155, 300, 155)}${holes(20, 305, 300, 305)}${holes(740, 20, 740, 450)}${holes(600, 155, 880, 155)}${holes(600, 305, 880, 305)}${holes(306, 20, 306, 450)}${holes(594, 20, 594, 450)}</g>`;
  s += `<rect x="318" y="20" width="264" height="420" rx="10" fill="#1d4a8c" stroke="#ffffff30"/>`;
  s += `<text x="450" y="52" text-anchor="middle" font-size="22">Grove Beginner Kit</text><text x="450" y="74" text-anchor="middle" font-size="14" opacity=".8">Seeeduino Lotus</text>`;
  for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) s += grove(352 + c * 68, 96 + r * 58);
  s += `<g fill="#E2B04A">${Array.from({ length: 14 }, (_, i) => `<rect x="330" y="${100 + i * 17}" width="8" height="8"/><rect x="562" y="${100 + i * 17}" width="8" height="8"/>`).join('')}</g>`;
  s += `<rect x="402" y="332" width="96" height="44" rx="3" fill="#111"/><text x="450" y="359" text-anchor="middle" font-size="12" opacity=".75">ATmega328P</text>`;
  s += `<text x="450" y="396" text-anchor="middle" font-size="12" opacity=".8">Micro-USB</text><rect x="420" y="402" width="60" height="30" rx="4" fill="#c0c4cc"/>`;
  for (const k in M) {
    const m = M[k], cx = m.x + m.w / 2, cy = m.y + m.h / 2 - 10;
    s += `<g class="m${hl.includes(k) ? ' hl' : ''}" data-m="${k}"${live ? ` tabindex="0" role="button" aria-label="${esc(m.n)}, ${m.p}"` : ''}>`;
    s += `<rect class="f" x="${m.x}" y="${m.y}" width="${m.w}" height="${m.h}" rx="10"/>${ICON[k](cx, cy)}`;
    s += `<text x="${m.x + 10}" y="${m.y + m.h - 12}" font-size="${m.w > 200 ? 17 : 15}">${esc(m.w < 200 && m.s ? m.s : m.n)}</text><text class="pin" x="${m.x + m.w - 10}" y="${m.y + 22}" text-anchor="end">${m.p}</text></g>`;
  }
  return s + '</svg>';
}

/* ---------- Platine ---------- */
const hb = document.getElementById('heroBoard'), info = document.getElementById('info');
hb.innerHTML = boardSVG([], true);
function showMod(k, scroll) {
  hb.querySelectorAll('.m').forEach((g) => g.classList.toggle('sel', g.dataset.m === k));
  if (!k) { info.innerHTML = `<p class="muted">Klicke oder tippe auf ein Modul. Mit der Tab-Taste und Enter geht es auch per Tastatur.</p>`; return; }
  const m = M[k];
  info.innerHTML = `<h3>${esc(m.n)}</h3><p><span class="tag">${esc(m.p)}</span><span class="muted">${esc(m.t)}</span></p><p style="margin-top:6px">${esc(m.d)}</p><div class="actions"><a class="btn" href="#lektion-${m.l}">Zur Lektion ${m.l}</a></div>`;
  if (scroll) document.getElementById('platine').scrollIntoView();
}
hb.addEventListener('click', (e) => { const g = e.target.closest('.m'); if (g) showMod(g.dataset.m); });
hb.addEventListener('keydown', (e) => { const g = e.target.closest('.m'); if (g && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); showMod(g.dataset.m); } });
showMod(null);

/* ---------- Einrichten ---------- */
const checks = store.get('steps', {});
document.querySelectorAll('ol.steps li[data-k]').forEach((li) => {
  const cb = li.querySelector('input'); cb.checked = !!checks[li.dataset.k]; li.classList.toggle('done', cb.checked);
  cb.addEventListener('change', () => { checks[li.dataset.k] = cb.checked; li.classList.toggle('done', cb.checked); store.set('steps', checks); });
});
const tabs = document.querySelectorAll('.variant-tabs button[data-p]');
function selTab(t) { tabs.forEach((x) => { const on = x === t; x.setAttribute('aria-selected', on); document.getElementById(x.dataset.p).hidden = !on; }); store.set('tab', t.id); }
tabs.forEach((t) => t.addEventListener('click', () => selTab(t)));
const st = document.getElementById(store.get('tab', 'tab-ide')); if (st) selTab(st);

/* ---------- Pins ---------- */
const PINS = [['led', 'Digital', 'D4'], ['buzzer', 'Digital', 'D5'], ['oled', 'I²C', '0x78 (Standard)'], ['button', 'Digital', 'D6'], ['rotary', 'Analog', 'A0'], ['light', 'Analog', 'A6'], ['sound', 'Analog', 'A2'], ['temp', 'Digital / I²C', 'D3 (DHT11) · 0x38 (DHT20)'], ['air', 'I²C', '0x77 (BMP280 oder SPA06-003), alternativ 0x76'], ['accel', 'I²C', '0x63 (Kit-Tabelle) · 0x19 (Bibliothek)']];
const pb = document.getElementById('pinBody');
pb.innerHTML = PINS.map(([k, t, p]) => `<tr data-m="${k}" tabindex="0"><td>${esc(M[k].n)}</td><td>${t}</td><td><code>${esc(p)}</code></td></tr>`).join('');
pb.addEventListener('click', (e) => { const r = e.target.closest('tr'); if (r) showMod(r.dataset.m, true); });
pb.addEventListener('keydown', (e) => { const r = e.target.closest('tr'); if (r && e.key === 'Enter') showMod(r.dataset.m, true); });
document.getElementById('holes').innerHTML = Array.from({ length: 7 }, (_, i) => `<circle cx="130" cy="${33 + i * 11}" r="3"/>`).join('');

/* ---------- Lektionen ---------- */
const L = [
  { n: 0, t: 'Hello, world', m: [], serial: true, goal: 'Prüfen, ob Board, Treiber und Port funktionieren.', txt: 'Das Programm schickt jede Sekunde den Text „hello, world“ über USB an den Computer. Im Seriellen Monitor siehst du die Ausgabe mit 9600 Baud. setup() läuft einmal beim Start, loop() danach endlos.', sim: 'hello' },
  { n: 1, t: 'Blinken mit der LED', m: ['led'], goal: 'Einen digitalen Ausgang schalten.', txt: 'Pin D4 wird als Ausgang eingestellt und abwechselnd auf HIGH (5 V, LED an) und LOW (0 V, LED aus) gesetzt. delay(1000) wartet jeweils eine Sekunde – die LED blinkt im Sekundentakt.', sim: 'blink' },
  { n: 2, t: 'Taster schaltet LED', m: ['button', 'led'], goal: 'Einen digitalen Eingang lesen.', txt: 'Der Taster an D6 liefert HIGH, solange er gedrückt ist. Das Programm liest den Zustand mit digitalRead() und schaltet die LED an D4 entsprechend ein oder aus.', sim: 'button' },
  { n: 3, t: 'Blinktempo mit dem Potentiometer', m: ['rotary', 'led'], goal: 'Einen analogen Eingang lesen.', txt: 'analogRead(A0) liefert je nach Stellung des Drehreglers 0 bis 1023. Der Wert dient direkt als Wartezeit in Millisekunden: nach links gedreht blinkt die LED hektisch, nach rechts gemächlich.', sim: 'pot' },
  { n: 4, t: 'Buzzer-Lautstärke mit PWM', m: ['rotary', 'buzzer'], goal: 'PWM verstehen und map() nutzen.', txt: 'PWM schaltet einen Pin sehr schnell ein und aus. Der Anteil der Einschaltzeit, der Tastgrad, bestimmt, wie viel Energie ankommt. analogWrite() nimmt 0–255; map() rechnet den Poti-Wert 0–1023 in diesen Bereich um. Drehen heisst lauter oder leiser.', sim: 'pwm' },
  { n: 5, t: 'Lichtsensor dimmt die LED', m: ['light', 'led'], serial: true, goal: 'Sensorwerte auf einen Ausgang abbilden.', txt: 'Der Lichtsensor an A6 liefert einen Wert proportional zur Helligkeit. map() rechnet ihn auf 0–255 um, und analogWrite() gibt ihn an die LED. D4 ist auf dem Uno kein PWM-Pin: Die echte LED schaltet deshalb nur um, sobald der Wert über 127 steigt – die Simulation zeigt das Dimmen, wie es an einem PWM-Pin aussähe. Jeder Messwert erscheint zusätzlich im Seriellen Monitor.', sim: 'light' },
  { n: 6, t: 'Geräuschgesteuertes Licht', m: ['sound', 'led'], serial: true, goal: 'Mit einem Schwellwert entscheiden.', txt: 'Der Soundsensor an A2 misst den Schallpegel. Liegt der Wert über 200, geht die LED kurz an. Unter Werkzeuge → Serieller Plotter siehst du den Verlauf als Kurve – so wie in der Simulation.', sim: 'sound' },
  { n: 7, t: 'Text auf dem OLED-Display', m: ['oled'], goal: 'Ein I²C-Display mit einer Bibliothek ansteuern.', txt: 'Die U8x8-Bibliothek (Teil von U8g2) teilt das Display in 16 Spalten und 8 Zeilen zu je 8 × 8 Pixeln. setCursor(spalte, zeile) setzt die Position, print() schreibt den Text.', sim: 'oled', libs: 'U8g2' },
  { n: 8, t: 'Temperatur und Luftfeuchte', m: ['temp', 'oled'], kit: true, goal: 'Einen Umweltsensor auslesen und anzeigen.', txt: { alt: 'Der DHT11 an D3 liefert Temperatur in °C und relative Luftfeuchte in Prozent. Das Programm liest beide Werte einmal pro Sekunde und zeigt sie auf dem OLED.', neu: 'Der DHT20 hängt am I²C-Bus (Adresse 0x38) und liefert Temperatur in °C und relative Luftfeuchte in Prozent. Das Programm liest beide Werte einmal pro Sekunde und zeigt sie auf dem OLED.' }, sim: 'temp', libs: 'Grove Temperature And Humidity Sensor, U8g2' },
  { n: 9, t: 'Luftdruck und Höhe', m: ['air'], kit: true, serial: true, goal: 'Aus Messwerten etwas berechnen.', txt: { alt: 'Der BMP280 misst den Luftdruck. Weil der Druck mit der Höhe abnimmt, lässt sich die ungefähre Höhe über Meer berechnen – gerechnet mit der Standardatmosphäre, 1013,25 hPa auf Meereshöhe. Das Wetter verschiebt den Druck, die Höhe bleibt darum eine Schätzung.', neu: 'Der SPA06-003 misst den Luftdruck. Weil der Druck mit der Höhe abnimmt, lässt sich die ungefähre Höhe über Meer berechnen – gerechnet mit der Standardatmosphäre, 1013,25 hPa auf Meereshöhe. Das Wetter verschiebt den Druck, die Höhe bleibt darum eine Schätzung.' }, sim: 'air', libs: { alt: 'Grove - Barometer Sensor BMP280', neu: 'Seeed Arduino SPA06' } },
  { n: 10, t: 'Bewegung mit dem Beschleunigungssensor', m: ['accel'], serial: true, goal: 'Lage und Bewegung im Raum erkennen.', txt: 'Der LIS3DHTR misst die Beschleunigung in X, Y und Z, angegeben in g. Liegt das Board flach, zeigt Z etwa 1 g – das ist die Erdanziehung. Kippst du es, verteilt sich dieses 1 g auf X und Y.', sim: 'accel', libs: 'Grove-3-Axis-Digital-Accelerometer-2g-to-16g-LIS3DHTR' },
  { n: 11, t: 'Musik-Rhythmus-Lampe', m: ['buzzer', 'led'], goal: 'Arrays und Schleifen kombinieren.', txt: 'Der Buzzer spielt eine Tonleiter, die LED blinkt im Takt. Im Code liegen Frequenzen in Hz und Notenlängen in Millisekunden in zwei Arrays, eine for-Schleife geht sie der Reihe nach durch. In den Blöcken steht jede Note als eigener Block – ändere sie und komponiere deine eigene Melodie.', sim: 'melody' },
  { n: 12, t: 'Sound-Light-Schreibtischlampe', m: ['sound', 'light', 'led'], goal: 'Zwei Sensoren mit ODER verknüpfen.', txt: 'Die Lampe geht an, wenn es laut genug ist (Sound über 50) oder wenn es sehr dunkel ist (Licht unter 10). Der Operator || bedeutet „oder“.', sim: 'lamp' }
];
const label = (n) => (n > 10 ? 'Projekt ' + (n - 10) : 'Lektion ' + n);

const done = new Set(store.get('done', []));
const lnav = document.getElementById('lnav'), lessonEl = document.getElementById('lesson');
function renderNav(cur) {
  lnav.innerHTML = L.map((l) => `<button role="tab" data-n="${l.n}" class="${l.n === cur ? 'on ' : ''}${done.has(l.n) ? 'ok' : ''}" aria-selected="${l.n === cur}" title="${esc(l.t)}">${label(l.n)}</button>`).join('');
  document.getElementById('progBar').style.width = Math.round(done.size / L.length * 100) + '%';
  document.getElementById('progTxt').textContent = `${done.size} von ${L.length} Lektionen erledigt`;
}
lnav.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) location.hash = 'lektion-' + b.dataset.n; });

function hl(code) {
  const re = /(\/\/.*$)|("(?:[^"\\]|\\.)*")|(#include|#define)|\b(void|int|float|const|if|else|for|return)\b|\b(HIGH|LOW|OUTPUT|INPUT|A\d)\b|\b(\d+(?:\.\d+)?)\b|\b([a-zA-Z_]\w*)(?=\s*\()/gm;
  let out = '', last = 0, m;
  while ((m = re.exec(code))) { out += esc(code.slice(last, m.index)); const c = m[1] ? 'c' : m[2] ? 's' : (m[3] || m[4]) ? 'k' : m[5] ? 't' : m[6] ? 'n' : 'f'; out += `<span class="c-${c}">${esc(m[0])}</span>`; last = re.lastIndex; }
  return out + esc(code.slice(last));
}

/* ---------- Kit-Version ---------- */
let kit = store.get('kit', 'alt');
const sketchId = (n) => (n === 8 || n === 9 ? `lektion-0${n}-${kit}` : `lektion-${String(n).padStart(2, '0')}`);
const pick = (x) => (x && typeof x === 'object' ? x[kit] : x);
function setKit(k) {
  kit = k; store.set('kit', k);
  document.querySelectorAll('[data-kit]').forEach((b) => b.setAttribute('aria-selected', b.dataset.kit === k));
  if (cur) openLesson(cur.n, false, true);
}
document.querySelectorAll('[data-kit]').forEach((b) => b.addEventListener('click', () => setKit(b.dataset.kit)));

/* ---------- Werkbank: Code | Blöcke, USB ---------- */
const $ = (id) => document.getElementById(id);
let cur = null, mode = store.get('mode', 'code'), codeText = '', ws = null, wsLoading = false, genText = '', genBytes = null, genErr = '';
const sketchCache = new Map();
async function loadSketch(id) {
  if (!sketchCache.has(id)) {
    sketchCache.set(id, fetch(`sketches/${id}.ino`).then((r) => (r.ok ? r.text() : Promise.reject(new Error(r.status)))).catch(() => { sketchCache.delete(id); return '// Sketch konnte nicht geladen werden.'; }));
  }
  return sketchCache.get(id);
}

let stopSim = () => {};
function openLesson(n, scroll, keepSim) {
  const l = L.find((x) => x.n === n) || L[0];
  cur = l;
  if (!keepSim) stopSim();
  renderNav(l.n); store.set('last', l.n);
  if (!keepSim) {
    lessonEl.innerHTML = `
    <h3><small>${label(l.n)}</small>${esc(l.t)}</h3>
    <div class="lgrid">
      <div>
        <p><b>Ziel:</b> ${esc(l.goal)}</p>
        ${l.m.length ? `<div class="mods">${l.m.map((k) => `<span>${esc(M[k].n)} · ${esc(M[k].p)}</span>`).join('')}</div>` : ''}
        <p id="ltxt"></p>
        ${l.m.length ? `<div class="mini">${boardSVG(l.m, false)}</div>` : ''}
      </div>
      <div><div class="sim" id="sim"></div></div>
    </div>`;
    stopSim = SIM[l.sim](document.getElementById('sim')) || (() => {});
  }
  $('ltxt').textContent = pick(l.txt);
  $('kitpick').hidden = !l.kit;
  const id = sketchId(l.n);
  $('codeTitle').textContent = `${id}.ino`;
  $('dl').href = `sketches/${id}.ino`; $('dl').setAttribute('download', `${id}.ino`);
  const libs = pick(l.libs);
  $('libs').innerHTML = libs ? `Bibliotheken (Sketch → Bibliothek einbinden → Bibliotheken verwalten): <b>${esc(libs)}</b>` : 'Keine zusätzlichen Bibliotheken nötig.';
  $('codeEl').textContent = '…';
  loadSketch(id).then((t) => { if (cur === l) { codeText = t; $('codeEl').innerHTML = hl(t.replace(/\n$/, '')); renderBefehle($('befehle'), t, 'Befehle in diesem Sketch'); } });
  $('prev').disabled = l.n === 0; $('next').disabled = l.n === L.length - 1;
  markBtn();
  if (ws) loadBlocks();
  updateUploadLabel();
  if (scroll) lessonEl.scrollIntoView({ block: 'start' });
}
function renderBefehle(el, code, title) {
  const list = befehleIn(code || '');
  el.hidden = !list.length;
  el.innerHTML = `<summary>${esc(title)} – kurz erklärt (${list.length})</summary><dl>${list.map((b) => `<dt>${esc(b.name)}</dt><dd>${esc(b.text)}</dd>`).join('')}</dl>`;
}
function markBtn() { const b = $('mark'), d = done.has(cur.n); b.className = 'btn ' + (d ? 'ok' : 'primary'); b.textContent = d ? '✓ Erledigt' : 'Als erledigt markieren'; }
$('prev').onclick = () => { location.hash = 'lektion-' + (cur.n - 1); };
$('next').onclick = () => { location.hash = 'lektion-' + (cur.n + 1); };
$('mark').onclick = () => { done.has(cur.n) ? done.delete(cur.n) : done.add(cur.n); store.set('done', [...done]); markBtn(); renderNav(cur.n); };

function copyText(btn, text, el) {
  const label0 = btn.textContent;
  const fallback = () => { const r = document.createRange(); r.selectNodeContents(el); const s = getSelection(); s.removeAllRanges(); s.addRange(r); btn.textContent = 'Markiert – Strg+C'; };
  try { navigator.clipboard.writeText(text).then(() => { btn.textContent = 'Kopiert ✓'; }, fallback); } catch (e) { fallback(); }
  setTimeout(() => { btn.textContent = label0; }, 2500);
}
$('copy').onclick = (e) => copyText(e.target, codeText, $('codeEl'));
$('copyGen').onclick = (e) => copyText(e.target, genText, $('genCode'));

let via = store.get('via', 'codecraft');
const VIA_HINT = {
  codecraft: 'Die Seite schickt den Arduino-Code aus den Blöcken an den Codecraft Assistant auf deinem PC. Er kompiliert ihn wie die Arduino IDE und lädt ihn hoch – auf dem Board läuft danach genau dieser Code. Der Assistant muss installiert sein und laufen.',
  vm: 'Die Blöcke laufen auf der Grove-Block-Firmware, ohne Compiler. Sie wird einmal installiert; danach ist jede Änderung in einer Sekunde auf dem Board. Ideal ohne Codecraft Assistant oder für schnelles Ausprobieren.',
};
function setVia(v) {
  via = v; store.set('via', v);
  document.querySelectorAll('[data-via]').forEach((b) => b.setAttribute('aria-selected', b.dataset.via === v));
  $('viaHint').textContent = VIA_HINT[v];
  if (typeof updateUploadLabel === 'function' && cur) updateUploadLabel();
  $('fwAsk').hidden = true; $('ccAsk').hidden = true;
}
document.querySelectorAll('[data-via]').forEach((b) => b.addEventListener('click', () => setVia(b.dataset.via)));
setVia(via);

function setMode(m) {
  mode = m; store.set('mode', m);
  $('tab-code').setAttribute('aria-selected', m === 'code'); $('tab-blocks').setAttribute('aria-selected', m === 'blocks');
  $('pane-code').hidden = m !== 'code'; $('pane-blocks').hidden = m !== 'blocks'; $('viaRow').hidden = m !== 'blocks';
  $('fwAsk').hidden = true; $('ccAsk').hidden = true;
  if (m === 'blocks') initBlockly(); else updateUploadLabel();
}
$('tab-code').onclick = () => setMode('code');
$('tab-blocks').onclick = () => setMode('blocks');

/* Blockly erst laden, wenn die Blöcke gebraucht werden (rund 1 MB) */
function loadScript(src) { return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error(src)); document.head.appendChild(s); }); }
async function initBlockly() {
  if (ws) { Blockly.svgResize(ws); updateUploadLabel(); return; }
  if (wsLoading) return; wsLoading = true;
  $('blockly').innerHTML = '<p class="small" style="padding:16px">Block-Editor wird geladen …</p>';
  try {
    await loadScript('vendor/blockly/blockly_compressed.js');
    await loadScript('vendor/blockly/blocks_compressed.js');
    await loadScript('vendor/blockly/msg/de.js');
  } catch (e) { $('blockly').innerHTML = '<p class="small" style="padding:16px">Der Block-Editor konnte nicht geladen werden.</p>'; wsLoading = false; return; }
  defineBlocks();
  $('blockly').innerHTML = '';
  const dark = matchMedia('(prefers-color-scheme: dark)').matches;
  ws = Blockly.inject('blockly', {
    toolbox: TOOLBOX, renderer: 'zelos', theme: makeTheme(dark), media: 'vendor/blockly/media/', sounds: false,
    trashcan: true, zoom: { controls: true, wheel: false, startScale: 0.8, maxScale: 2, minScale: 0.4 }, move: { scrollbars: true, drag: true, wheel: true },
  });
  ws.addChangeListener((e) => { if (!e.isUiEvent && !loadingBlocks) { saveBlocks(); regen(); } });
  loadBlocks();
  wsLoading = false;
}
let loadingBlocks = false;
function loadBlocks() {
  loadingBlocks = true;
  const saved = store.get('blocks-' + cur.n, null);
  Blockly.Events.disable();   // Laden ist keine Änderung durch den Nutzer
  try { Blockly.serialization.workspaces.load(saved || BLOCKS[cur.n], ws); } catch (e) { Blockly.serialization.workspaces.load(BLOCKS[cur.n], ws); }
  finally { Blockly.Events.enable(); }
  $('blockState').textContent = saved ? 'Deine geänderte Fassung dieser Lektion' : 'Originalfassung der Lektion';
  $('resetBlocks').hidden = !saved;
  ws.scrollCenter();
  loadingBlocks = false;
  regen();
}
function saveBlocks() { store.set('blocks-' + cur.n, Blockly.serialization.workspaces.save(ws)); $('blockState').textContent = 'Deine geänderte Fassung dieser Lektion'; $('resetBlocks').hidden = false; }
$('resetBlocks').onclick = () => { try { localStorage.removeItem('grovekit-blocks-' + cur.n); } catch (e) {} loadBlocks(); };
function regen() {
  try {
    const r = compile(Blockly.serialization.workspaces.save(ws), { kit });
    genText = r.code; genBytes = r.bytes; genErr = '';
    $('genCode').innerHTML = hl(r.code.replace(/\n$/, ''));
    renderBefehle($('befehleGen'), r.code, 'Befehle im Code deiner Blöcke');
    $('genInfo').textContent = `${r.bytes.length} von ${PROG_MAX} Byte Bytecode` + (r.warnings.length ? ' · ' + r.warnings.join(' ') : '');
  } catch (e) {
    genBytes = null; genErr = e.message; $('genInfo').textContent = e.message; $('genCode').textContent = '';
  }
  updateUploadLabel();
}

/* ---------- USB ---------- */
const mon = $('mon');
const board = new Board({
  onLine: (line) => {
    if (line.startsWith('#')) { if (/^#(END|ERR)/.test(line)) usbMsg(line === '#END' ? 'Das Block-Programm ist zu Ende.' : 'Board meldet: ' + line.slice(1)); return; }
    mon.hidden = false;
    mon.textContent += line + '\n';
    if (mon.textContent.length > 12000) mon.textContent = mon.textContent.slice(-8000);
    mon.scrollTop = mon.scrollHeight;
  },
  onStatus: (s, baud) => { if (s === 'getrennt') usbMsg('USB getrennt.'); monLabel(); },
});
function usbMsg(t, pct) { $('usbStatus').textContent = t; $('usbProg').style.width = pct == null ? '0' : pct + '%'; $('usbProg').parentElement.hidden = pct == null; }
function monLabel() { $('monBtn').textContent = board.link ? `Monitor schliessen (${board.baud} Baud)` : 'Monitor öffnen'; }
function updateUploadLabel() {
  const blocks = mode === 'blocks';
  $('upload').textContent = blocks ? (via === 'codecraft' ? 'Kompilieren und aufs Board laden' : 'Blöcke aufs Board laden') : 'Sketch aufs Board laden';
  // Über den Codecraft Assistant geht es auch ohne Web Serial (der Assistant spricht mit dem Board)
  $('upload').disabled = blocks ? (!ws || (via === 'codecraft' ? !genText : (!genBytes || !supported()))) : !supported();
  if (blocks && genErr) usbMsg(genErr);
}
if (!supported()) {
  $('monBtn').disabled = true; $('portBtn').disabled = true;
  usbMsg('Direkt hochladen geht in Chrome oder Edge am Computer (Web Serial). Blöcke lassen sich auch über den Codecraft Assistant laden; Code kannst du in die Arduino IDE kopieren.');
}
const busy = (on) => { ['upload', 'monBtn', 'portBtn'].forEach((id) => { $(id).disabled = on || (id !== 'upload' && !supported()); }); if (!on) updateUploadLabel(); };
const errText = (e) => (e?.name === 'NotFoundError' ? 'Kein Board gewählt.' : e?.message || String(e));

async function flashFile(file, what) {
  usbMsg(`${what}: verbinde …`, 0);
  await board.flash(file, (phase, pct) => usbMsg(`${what}: ${phase === 'write' ? 'schreiben' : phase === 'verify' ? 'prüfen' : 'verbinde'} …`, phase === 'verify' ? 50 + pct / 2 : phase === 'write' ? pct / 2 : 0));
  board.hasBlockFirmware = file === 'grove-block.hex';
}
$('upload').onclick = async () => {
  busy(true); $('fwAsk').hidden = true;
  try {
    if (mode === 'code') {
      const id = sketchId(cur.n);
      await flashFile(`${id}.hex`, label(cur.n));
      usbMsg(`${label(cur.n)} läuft auf dem Board.`);
      if (cur.serial) { mon.textContent = ''; await board.monitor(9600); monLabel(); }
    } else if (via === 'codecraft') {
      await viaCodecraft();
    } else {
      usbMsg('Übertrage Blöcke …', 30);
      const n = await board.sendProgram(genBytes);
      usbMsg(`Blöcke übertragen (${n} Byte) – das Programm läuft und bleibt auch nach dem Ausstecken gespeichert.`);
      monLabel();
    }
  } catch (e) {
    if (e instanceof NeedsBlockFirmware) { usbMsg('Auf dem Board fehlt die Block-Firmware.'); $('fwAsk').hidden = false; }
    else usbMsg('Fehler: ' + errText(e));
  } finally { busy(false); monLabel(); updateUploadLabel(); }
};
async function viaCodecraft() {
  $('ccAsk').hidden = true;
  await board.close(); monLabel();   // Der Assistant braucht den Anschluss selbst
  try {
    const r = await compileAndUpload(genText, { onStatus: (t) => usbMsg(t, 50) });
    board.hasBlockFirmware = false;
    usbMsg(`Kompiliert und auf ${r.comName} geladen – auf dem Board läuft jetzt der Arduino-Code deiner Blöcke. Monitor: 115200 Baud.`);
  } catch (e) {
    if (e instanceof AssistantError && ['not-running', 'busy', 'load'].includes(e.code)) { usbMsg('Codecraft Assistant nicht erreichbar.'); $('ccWhy').textContent = e.message; $('ccAsk').hidden = false; return; }
    if (e instanceof AssistantError && e.log) { mon.hidden = false; mon.textContent = e.log; }
    throw e;
  }
}
$('ccRetry').onclick = () => $('upload').click();
$('ccVm').onclick = () => { setVia('vm'); $('upload').click(); };
$('fwYes').onclick = async () => {
  $('fwAsk').hidden = true; busy(true);
  try {
    await flashFile('grove-block.hex', 'Block-Firmware');
    usbMsg('Block-Firmware installiert. Übertrage Blöcke …', 30);
    const n = await board.sendProgram(genBytes);
    usbMsg(`Blöcke übertragen (${n} Byte) – das Programm läuft.`);
  } catch (e) { usbMsg('Fehler: ' + errText(e)); } finally { busy(false); monLabel(); updateUploadLabel(); }
};
$('fwNo').onclick = () => { $('fwAsk').hidden = true; usbMsg(''); };
$('monBtn').onclick = async () => {
  busy(true);
  try {
    if (board.link) { await board.close(); usbMsg('Monitor geschlossen.'); }
    else { mon.hidden = false; mon.textContent = ''; const b = mode === 'blocks' ? 115200 : (cur.serial ? 9600 : 115200); await board.monitor(b); usbMsg(`Monitor offen mit ${b} Baud. Das Board wurde dabei neu gestartet.`); }
  } catch (e) { usbMsg('Fehler: ' + errText(e)); } finally { busy(false); monLabel(); updateUploadLabel(); }
};
$('portBtn').onclick = async () => { try { await board.close(); await board.choose(true); board.hasBlockFirmware = false; const u = board.usbInfo(); usbMsg(`Gewählt: ${u ? u.board + ' · ' + u.chip : 'USB-Gerät'}.`); } catch (e) { usbMsg(errText(e)); } monLabel(); };
document.querySelectorAll('[data-flash]').forEach((b) => b.addEventListener('click', async () => {
  const out = document.getElementById(b.dataset.out);
  b.disabled = true;
  try {
    out.textContent = 'Verbinde …';
    await board.flash(b.dataset.flash, (phase, pct) => { out.textContent = `${phase === 'write' ? 'Schreiben' : phase === 'verify' ? 'Prüfen' : 'Verbinde'} … ${Math.round(pct)} %`; });
    board.hasBlockFirmware = b.dataset.flash === 'grove-block.hex';
    out.textContent = b.dataset.done || 'Fertig.';
  } catch (e) { out.textContent = 'Fehler: ' + errText(e); } finally { b.disabled = !supported(); monLabel(); }
}));
if (!supported()) document.querySelectorAll('[data-flash]').forEach((b) => { b.disabled = true; });


/* ---------- Simulationen ---------- */
let actx = null;
function ac() { try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === 'suspended') actx.resume(); return actx; } catch (e) { return null; } }
const rng = (id, lab, min, max, v, step = 1) => `<div class="rng"><label for="${id}">${lab}</label><input type="range" id="${id}" min="${min}" max="${max}" value="${v}" step="${step}"></div>`;
const head = (t) => `<h4>Ausprobieren: ${t}</h4>`;
function serialBox(el) { const s = el.querySelector('.serial'); return (t) => { s.textContent += t + '\n'; const ls = s.textContent.split('\n'); if (ls.length > 60) s.textContent = ls.slice(-60).join('\n'); s.scrollTop = s.scrollHeight; }; }
function plot(cv, vals, thr, max = 1023) {
  const r = cv.getBoundingClientRect(), d = devicePixelRatio || 1; if (!r.width) return;
  cv.width = r.width * d; cv.height = r.height * d; const g = cv.getContext('2d'); g.scale(d, d); const W = r.width, H = r.height, cs = getComputedStyle(document.documentElement);
  if (thr != null) { const y = H - thr / max * H; g.strokeStyle = cs.getPropertyValue('--red'); g.setLineDash([5, 5]); g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); g.setLineDash([]); g.fillStyle = g.strokeStyle; g.font = '12px ' + cs.getPropertyValue('--font'); g.fillText('Schwelle ' + thr, 6, y - 4); }
  g.strokeStyle = cs.getPropertyValue('--blue'); g.lineWidth = 2; g.beginPath(); vals.forEach((v, i) => { const x = i / (vals.length - 1) * W, y = H - v / max * H; i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.stroke();
}
function oledDraw(c, lines) { const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 256, 128); g.fillStyle = '#8fd8ff'; g.font = 'bold 15px Consolas, ui-monospace, monospace'; g.textBaseline = 'top'; lines.forEach(([col, row, s]) => [...s].forEach((ch, i) => { if (col + i < 16) g.fillText(ch, (col + i) * 16 + 2, row * 16 + 1); })); }

const SIM = {
  hello(el) { el.innerHTML = head('Serieller Monitor') + `<div class="serial"></div><p class="small">So erscheint die Ausgabe im Seriellen Monitor (9600 Baud).</p>`; const w = serialBox(el); w('hello, world'); const t = setInterval(() => w('hello, world'), 1000); return () => clearInterval(t); },
  blink(el) { el.innerHTML = head('LED an D4') + `<div class="row"><div class="led" id="sl"></div><span class="val" id="sv">LOW</span></div>`; const led = el.querySelector('#sl'), v = el.querySelector('#sv'); let on = false; const t = setInterval(() => { on = !on; led.classList.toggle('on', on); v.textContent = on ? 'HIGH' : 'LOW'; }, 1000); return () => clearInterval(t); },
  button(el) {
    el.innerHTML = head('Taster gedrückt halten') + `<div class="row"><button class="press" id="pb" type="button">D6</button><div class="led" id="sl"></div><span class="val" id="sv">LOW</span></div><p class="small">Mit Maus, Finger oder Leertaste gedrückt halten.</p>`;
    const b = el.querySelector('#pb'), led = el.querySelector('#sl'), v = el.querySelector('#sv'); const set = (on) => { led.classList.toggle('on', on); b.classList.toggle('dn', on); v.textContent = on ? 'HIGH' : 'LOW'; };
    b.addEventListener('pointerdown', (e) => { try { b.setPointerCapture(e.pointerId); } catch (er) {} set(true); }); ['pointerup', 'pointercancel'].forEach((x) => b.addEventListener(x, () => set(false)));
    b.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); set(true); } }); b.addEventListener('keyup', () => set(false));
  },
  pot(el) { el.innerHTML = head('Drehregler an A0') + `<div class="row"><div class="led" id="sl"></div>${rng('pr', 'analogRead(A0) = Wartezeit in ms', 50, 1023, 500)}<span class="val" id="sv">500</span></div>`; const led = el.querySelector('#sl'), r = el.querySelector('#pr'), v = el.querySelector('#sv'); let on = false, t; const tick = () => { on = !on; led.classList.toggle('on', on); t = setTimeout(tick, +r.value); }; tick(); r.oninput = () => { v.textContent = r.value; }; return () => clearTimeout(t); },
  pwm(el) {
    el.innerHTML = head('PWM-Signal an D5') + `<div class="row">${rng('pr', 'Poti A0 (0–1023)', 0, 1023, 512)}<span class="val" id="sv">128</span></div><svg class="plot" id="wv" viewBox="0 0 400 120" preserveAspectRatio="none"></svg><div class="row"><button class="btn" id="snd" type="button">Ton an</button><span class="small" id="dt"></span></div>`;
    const r = el.querySelector('#pr'), v = el.querySelector('#sv'), wv = el.querySelector('#wv'), dt = el.querySelector('#dt'), sb = el.querySelector('#snd'); let osc = null, gn = null;
    const draw = () => { const val = Math.round(r.value * 255 / 1023), d = val / 255; v.textContent = val; dt.textContent = `analogWrite(${val}) → Tastgrad ${Math.round(d * 100)} %`; let p = 'M0 100'; for (let i = 0; i < 6; i++) { const x = i * 400 / 6, w = 400 / 6; if (d > 0) p += ` L${x} 100 L${x} 20 L${x + w * d} 20 L${x + w * d} 100`; p += ` L${x + w} 100`; } wv.innerHTML = `<path d="${p}" fill="none" stroke="var(--blue)" stroke-width="2.5" vector-effect="non-scaling-stroke"/>`; if (gn) gn.gain.value = d * (1 - d) * 0.5; };
    r.oninput = draw; draw();
    sb.onclick = () => { const a = ac(); if (!a) return; if (osc) { osc.stop(); osc = null; gn = null; sb.textContent = 'Ton an'; return; } osc = a.createOscillator(); gn = a.createGain(); osc.type = 'square'; osc.frequency.value = 490; osc.connect(gn).connect(a.destination); draw(); osc.start(); sb.textContent = 'Ton aus'; };
    return () => { if (osc) osc.stop(); };
  },
  light(el) {
    el.innerHTML = head('Helligkeit verändern') + `<div class="row"><div class="led on" id="sl"></div>${rng('pr', 'Licht an A6 (dunkel → hell)', 0, 1023, 600)}</div><div class="row"><span class="val" id="sv"></span></div><div class="serial" style="height:90px"></div>`;
    const led = el.querySelector('#sl'), r = el.querySelector('#pr'), v = el.querySelector('#sv'), w = serialBox(el);
    const up = () => { const o = Math.round(r.value * 255 / 1023); led.style.opacity = 0.15 + 0.85 * o / 255; led.style.boxShadow = `0 0 ${o / 8}px ${o / 40}px #e0453aaa`; v.textContent = `map(${r.value}) → ${o}`; }; r.oninput = up; up();
    const t = setInterval(() => w(r.value), 300); return () => clearInterval(t);
  },
  sound(el) {
    el.innerHTML = head('Serieller Plotter') + `<canvas class="plot" id="cv"></canvas><div class="row"><button class="btn primary" id="clap" type="button">Klatschen</button><div class="led" id="sl"></div><span class="val" id="sv">0</span></div>`;
    const cv = el.querySelector('#cv'), led = el.querySelector('#sl'), v = el.querySelector('#sv'); const vals = Array(80).fill(60); let boost = 0; el.querySelector('#clap').onclick = () => { boost = 650; };
    const t = setInterval(() => { const x = Math.max(0, Math.min(1023, Math.round(50 + Math.random() * 60 + boost * (0.7 + Math.random() * 0.3)))); boost *= 0.6; vals.push(x); vals.shift(); v.textContent = x; led.classList.toggle('on', x > 200); plot(cv, vals, 200); }, 80);
    return () => clearInterval(t);
  },
  oled(el) {
    el.innerHTML = head('Display-Vorschau, 16 × 8 Zeichen') + `<div class="oled"><canvas id="oc" width="256" height="128"></canvas></div><div class="row">${rng('ox', 'Spalte', 0, 15, 0)}${rng('oy', 'Zeile', 0, 7, 0)}</div><input class="txt" id="ot" maxlength="16" value="Hallo Welt!" aria-label="Text für print()"><p class="small" style="margin-top:6px"><code id="oc2"></code></p>`;
    const c = el.querySelector('#oc'), x = el.querySelector('#ox'), y = el.querySelector('#oy'), t = el.querySelector('#ot'), o = el.querySelector('#oc2');
    const draw = () => { oledDraw(c, [[+x.value, +y.value, t.value]]); o.textContent = `u8x8.setCursor(${x.value}, ${y.value}); u8x8.print("${t.value}");`; }; [x, y, t].forEach((e) => { e.oninput = draw; }); draw();
  },
  temp(el) {
    el.innerHTML = head('Sensorwerte einstellen') + `<div class="row">${rng('tt', 'Temperatur (°C)', 0, 50, 22)}${rng('th', 'Luftfeuchte (%)', 20, 90, 45)}</div><div class="oled"><canvas id="oc" width="256" height="128"></canvas></div><p class="small" style="margin-top:6px">Messbereich DHT11: 0–50 °C (±2 °C), 20–90 % rF (±5 %).</p>`;
    const c = el.querySelector('#oc'), a = el.querySelector('#tt'), b = el.querySelector('#th');
    const draw = () => oledDraw(c, [[0, 0, `Temp: ${(+a.value).toFixed(2)}C`], [0, 2, `Feuchte: ${(+b.value).toFixed(2)}%`]]); [a, b].forEach((e) => { e.oninput = draw; }); draw();
  },
  air(el) {
    el.innerHTML = head('Luftdruck → Höhe') + `<div class="row">${rng('ap', 'Luftdruck (hPa)', 600, 1050, 965, 0.5)}</div><div class="row"><span class="val" id="av"></span></div><p class="small">Höhe = 44330 · (1 − (p / 1013,25)<sup>1/5,255</sup>). Bei Standardatmosphäre entsprechen 965 hPa etwa 410 m (Zürich), 665 hPa etwa 3500 m (Jungfraujoch).</p>`;
    const p = el.querySelector('#ap'), v = el.querySelector('#av'); const up = () => { const h = 44330 * (1 - Math.pow(p.value / 1013.25, 1 / 5.255)); v.textContent = `${(+p.value).toFixed(1)} hPa ≈ ${Math.round(h)} m ü. M.`; }; p.oninput = up; up();
  },
  accel(el) {
    el.innerHTML = head('Platine kippen') + `<div class="tilt"><div id="tb">Grove Kit</div></div><div class="row">${rng('ax', 'Kippen links/rechts', -90, 90, 0)}${rng('ay', 'Kippen vor/zurück', -90, 90, 0)}</div><div class="row"><span class="val" id="av"></span></div>`;
    const a = el.querySelector('#ax'), b = el.querySelector('#ay'), tb = el.querySelector('#tb'), v = el.querySelector('#av'); const r = (d) => d * Math.PI / 180;
    const up = () => { tb.style.transform = `rotateX(${55 - b.value * 0.5}deg) rotateY(${a.value}deg)`; const x = Math.sin(r(a.value)), y = Math.sin(r(b.value)) * Math.cos(r(a.value)), z = Math.cos(r(a.value)) * Math.cos(r(b.value)); v.textContent = `x: ${x.toFixed(2)}  y: ${y.toFixed(2)}  z: ${z.toFixed(2)}`; }; [a, b].forEach((e) => { e.oninput = up; }); up();
  },
  melody(el) {
    el.innerHTML = head('Melodie abspielen') + `<div class="row"><button class="btn primary" id="pl" type="button">▶ Abspielen</button><div class="led" id="sl"></div><span class="val" id="sv">–</span></div><p class="small">C D E F G A H C – 262 bis 523 Hz.</p>`;
    const mel = [262, 294, 330, 349, 392, 440, 494, 523], dur = [250, 250, 250, 250, 250, 250, 250, 500], names = ['C', 'D', 'E', 'F', 'G', 'A', 'H', 'C']; const led = el.querySelector('#sl'), v = el.querySelector('#sv'); let tm = [];
    el.querySelector('#pl').onclick = () => { const a = ac(); tm.forEach(clearTimeout); tm = []; let t = 0; mel.forEach((f, i) => { tm.push(setTimeout(() => { led.classList.add('on'); v.textContent = `${names[i]} · ${f} Hz`; if (a) { const o = a.createOscillator(), g = a.createGain(); o.type = 'square'; o.frequency.value = f; g.gain.value = 0.06; o.connect(g).connect(a.destination); o.start(); o.stop(a.currentTime + dur[i] / 1000); } }, t)); tm.push(setTimeout(() => led.classList.remove('on'), t + dur[i] / 2)); t += dur[i] + 50; }); tm.push(setTimeout(() => { v.textContent = '–'; }, t)); };
    return () => tm.forEach(clearTimeout);
  },
  lamp(el) {
    el.innerHTML = head('Zwei Sensoren, eine Lampe') + `<div class="row">${rng('ls', 'Sound A2', 0, 300, 20)}${rng('ll', 'Licht A6', 0, 200, 120)}</div><div class="row"><div class="led" id="sl"></div><span class="val" id="sv"></span></div>`;
    const s = el.querySelector('#ls'), l = el.querySelector('#ll'), led = el.querySelector('#sl'), v = el.querySelector('#sv');
    const up = () => { const a = s.value > 50, b = l.value < 10; led.classList.toggle('on', a || b); v.textContent = `${s.value}>50 ${a ? '✓' : '✗'}  ||  ${l.value}<10 ${b ? '✓' : '✗'}  → ${a || b ? 'HIGH' : 'LOW'}`; }; [s, l].forEach((e) => { e.oninput = up; }); up();
  }
};

/* ---------- Adresse #lektion-N ---------- */
function route(scroll) { const m = /^#lektion-(\d+)$/.exec(location.hash); if (m) openLesson(+m[1], scroll); return !!m; }
addEventListener('hashchange', () => route(true));
if (!route(true)) openLesson(store.get('last', 0) || 0, false);
setMode(mode);
document.querySelectorAll('[data-kit]').forEach((b) => b.setAttribute('aria-selected', b.dataset.kit === kit));

/* ---------- Inhaltsverzeichnis: aktuellen Teil markieren ---------- */
const links = new Map([...document.querySelectorAll('nav.toc a[href^="#"]')].map((a) => [a.hash.slice(1), a]));
const io = new IntersectionObserver((entries) => {
  entries.forEach((en) => { if (en.isIntersecting) { links.forEach((a) => a.classList.remove('is-current')); links.get(en.target.id)?.classList.add('is-current'); } });
}, { rootMargin: '-20% 0px -70% 0px' });
document.querySelectorAll('section.part').forEach((s) => io.observe(s));
