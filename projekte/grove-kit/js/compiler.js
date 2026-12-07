// Übersetzt ein Block-Programm (Blockly-Arbeitsfläche als JSON, workspace.save()) in
//  1. Bytecode für die Grove-Block-Firmware (firmware/src/grove-block.ino) und
//  2. lesbaren Arduino-Code zum Anschauen und Kopieren.
// Kein Blockly nötig: läuft auch in Node (Tests).

export const OP = Object.freeze({
  HALT: 0x00, PUSH: 0x01, PUSHB: 0x02, LOAD: 0x03, STORE: 0x04, JMP: 0x05, JZ: 0x06, POP: 0x07,
  ADD: 0x10, SUB: 0x11, MUL: 0x12, DIV: 0x13, MOD: 0x14, NEG: 0x15,
  LT: 0x18, GT: 0x19, LE: 0x1a, GE: 0x1b, EQ: 0x1c, NE: 0x1d, AND: 0x1e, OR: 0x1f, NOT: 0x20,
  MAP: 0x21, RANDOM: 0x22, MILLIS: 0x23, ABS: 0x24, CONSTRAIN: 0x25, ROUND: 0x26,
  DWRITE: 0x30, AWRITE: 0x31, DREAD: 0x32, AREAD: 0x33, DELAY: 0x34, TONE: 0x35, NOTONE: 0x36,
  PRINTN: 0x40, PRINTS: 0x41,
  OCLEAR: 0x48, OCURSOR: 0x49, OPRINTN: 0x4a, OPRINTS: 0x4b,
  TEMP: 0x50, HUMI: 0x51, PRESS: 0x52, ALT: 0x53, ACCX: 0x54, ACCY: 0x55, ACCZ: 0x56,
});
export const PROG_MAX = 512;   // wie PROG_MAX in der Firmware
const VARS_N = 26;

export class CompileError extends Error {}

const BUZZER = 5;
const LED = 4;

/** Zeichen, die das OLED und der serielle Monitor sicher darstellen (ASCII). */
function ascii(s) {
  return String(s ?? '').replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/Ä/g, 'Ae').replace(/Ö/g, 'Oe').replace(/Ü/g, 'Ue')
    .replace(/ß/g, 'ss').replace(/°/g, '').replace(/[^\x20-\x7e]/g, '?').slice(0, 60);
}
const cstr = (s) => '"' + ascii(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';

function fmtNum(n) {
  if (!Number.isFinite(n)) return '0';
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 1e6) / 1e6);
}

/**
 * @param {object} state  workspace.save() von Blockly
 * @param {{kit?: 'alt'|'neu'}} [opt]  Kit-Version für den erzeugten Arduino-Code (der Bytecode erkennt die Sensoren selbst)
 * @returns {{bytes: Uint8Array, code: string, warnings: string[]}}
 */
export function compile(state, { kit = 'alt' } = {}) {
  const top = state?.blocks?.blocks || [];
  const varList = state?.variables || [];
  const varIdx = new Map();      // Variablen-ID -> Index
  const varName = new Map();     // Variablen-ID -> C-Name
  const usedNames = new Set();
  varList.forEach((v) => {
    if (varIdx.size >= VARS_N - 4) throw new CompileError('Zu viele Variablen (höchstens 22).');
    varIdx.set(v.id, varIdx.size);
    let n = ascii(v.name).replace(/[^A-Za-z0-9_]/g, '_').replace(/^(\d)/, '_$1') || 'wert';
    while (usedNames.has(n)) n += '_';
    usedNames.add(n); varName.set(v.id, n);
  });
  let hidden = VARS_N;              // Zählervariablen für „wiederhole n-mal“ von oben
  const warnings = [];
  const bytes = [];
  const fix = [];                   // [Position, Ziel-Label]
  const labels = new Map();
  let labelNo = 0;
  const newLabel = () => `L${labelNo++}`;
  const mark = (l) => labels.set(l, bytes.length);
  const emit = (...b) => bytes.push(...b);
  const jump = (op, l) => { emit(op); fix.push([bytes.length, l]); emit(0, 0); };
  const pushNum = (n) => {
    if (Number.isInteger(n) && n >= -128 && n <= 127) emit(OP.PUSHB, n & 0xff);
    else { const f = new DataView(new ArrayBuffer(4)); f.setFloat32(0, n, true); emit(OP.PUSH, ...new Uint8Array(f.buffer)); }
  };
  const emitStr = (s) => { const a = ascii(s); emit(a.length, ...[...a].map((c) => c.charCodeAt(0))); };

  const uses = { oled: false, dht: false, baro: false, acc: false, serial: false, buzzer: false };
  const pins = new Set();

  const field = (b, name, d = '') => (b.fields && b.fields[name] !== undefined ? b.fields[name] : d);
  const inputBlock = (b, name) => b.inputs?.[name]?.block || b.inputs?.[name]?.shadow || null;
  const varOf = (b) => {
    const id = typeof b.fields?.VAR === 'object' ? b.fields.VAR.id : b.fields?.VAR;
    if (!varIdx.has(id)) throw new CompileError('Unbekannte Variable – bitte die Variable neu wählen.');
    return id;
  };

  // ---------- Werte: erzeugt Bytecode und gibt den C-Ausdruck zurück ----------
  function value(b, dflt = 0) {
    if (!b) { pushNum(dflt); return fmtNum(dflt); }
    switch (b.type) {
      case 'math_number': { const n = Number(field(b, 'NUM', 0)) || 0; pushNum(n); return fmtNum(n); }
      case 'logic_boolean': { const t = field(b, 'BOOL') === 'TRUE'; pushNum(t ? 1 : 0); return t ? 'true' : 'false'; }
      case 'variables_get': { const id = varOf(b); emit(OP.LOAD, varIdx.get(id)); return varName.get(id); }
      case 'math_arithmetic': {
        const op = field(b, 'OP', 'ADD');
        const a = value(inputBlock(b, 'A')); const c = value(inputBlock(b, 'B'));
        if (op === 'POWER') throw new CompileError('Potenzieren (^) kann das Board nicht – bitte mal (×) verwenden.');
        emit({ ADD: OP.ADD, MINUS: OP.SUB, MULTIPLY: OP.MUL, DIVIDE: OP.DIV }[op]);
        return `(${a} ${{ ADD: '+', MINUS: '-', MULTIPLY: '*', DIVIDE: '/' }[op]} ${c})`;
      }
      case 'math_modulo': { const a = value(inputBlock(b, 'DIVIDEND')); const c = value(inputBlock(b, 'DIVISOR'), 1); emit(OP.MOD); return `fmod(${a}, ${c})`; }
      case 'math_random_int': { const a = value(inputBlock(b, 'FROM'), 1); const c = value(inputBlock(b, 'TO'), 100); emit(OP.RANDOM); return `random(${a}, ${c} + 1)`; }
      case 'math_round': { const a = value(inputBlock(b, 'NUM')); emit(OP.ROUND); return `round(${a})`; }
      case 'logic_compare': {
        const op = field(b, 'OP', 'EQ');
        const a = value(inputBlock(b, 'A')); const c = value(inputBlock(b, 'B'));
        emit({ EQ: OP.EQ, NEQ: OP.NE, LT: OP.LT, LTE: OP.LE, GT: OP.GT, GTE: OP.GE }[op]);
        return `${a} ${{ EQ: '==', NEQ: '!=', LT: '<', LTE: '<=', GT: '>', GTE: '>=' }[op]} ${c}`;
      }
      case 'logic_operation': {
        const op = field(b, 'OP', 'AND');
        const a = value(inputBlock(b, 'A')); const c = value(inputBlock(b, 'B'));
        emit(op === 'AND' ? OP.AND : OP.OR);
        return `(${a}) ${op === 'AND' ? '&&' : '||'} (${c})`;
      }
      case 'logic_negate': { const a = value(inputBlock(b, 'BOOL')); emit(OP.NOT); return `!(${a})`; }
      case 'gk_map': {
        const parts = ['X', 'FL', 'FH', 'TL', 'TH'].map((n, i) => value(inputBlock(b, n), [0, 0, 1023, 0, 255][i]));
        emit(OP.MAP); return `map(${parts.join(', ')})`;
      }
      case 'gk_constrain': {
        const parts = ['X', 'LO', 'HI'].map((n, i) => value(inputBlock(b, n), [0, 0, 255][i]));
        emit(OP.CONSTRAIN); return `constrain(${parts.join(', ')})`;
      }
      case 'gk_millis': emit(OP.MILLIS); return 'millis()';
      case 'gk_button': pushNum(6); emit(OP.DREAD); pins.add('in6'); return 'digitalRead(6) == HIGH';
      case 'gk_digital_read': { const p = Number(field(b, 'PIN', 6)); pushNum(p); emit(OP.DREAD); pins.add('in' + p); return `digitalRead(${p})`; }
      case 'gk_analog_read': { const ch = Number(field(b, 'PIN', 0)); pushNum(ch); emit(OP.AREAD); return `analogRead(A${ch})`; }
      case 'gk_temp': uses.dht = true; emit(OP.TEMP); return 'dht.readTemperature()';
      case 'gk_humi': uses.dht = true; emit(OP.HUMI); return 'dht.readHumidity()';
      case 'gk_pressure': uses.baro = true; emit(OP.PRESS); return 'luftdruckHpa()';
      case 'gk_altitude': uses.baro = true; emit(OP.ALT); return 'hoeheMeter()';
      case 'gk_accel': {
        uses.acc = true; const ax = field(b, 'AXIS', 'X');
        emit({ X: OP.ACCX, Y: OP.ACCY, Z: OP.ACCZ }[ax]); return `LIS.getAcceleration${ax}()`;
      }
      case 'text': throw new CompileError('Text kann hier nicht gerechnet werden – Text gehört in die Felder der Ausgabe-Blöcke.');
      default: throw new CompileError(`Der Block „${b.type}“ wird von der Block-Firmware nicht unterstützt.`);
    }
  }

  // ---------- Anweisungen: erzeugt Bytecode und C-Zeilen ----------
  function stmts(b, ind) {
    let out = '';
    for (let cur = b; cur; cur = cur.next?.block) out += stmt(cur, ind);
    return out;
  }
  function stmt(b, ind) {
    const I = '  '.repeat(ind);
    const sub = (name) => stmts(inputBlock(b, name), ind + 1);
    switch (b.type) {
      case 'gk_led': { const on = field(b, 'STATE', 'HIGH') === 'HIGH'; pushNum(LED); pushNum(on ? 1 : 0); emit(OP.DWRITE); pins.add('out' + LED); return `${I}digitalWrite(4, ${on ? 'HIGH' : 'LOW'});   // LED ${on ? 'an' : 'aus'}\n`; }
      case 'gk_digital_write': {
        const p = Number(field(b, 'PIN', 4)); const on = field(b, 'STATE', 'HIGH') === 'HIGH';
        pushNum(p); pushNum(on ? 1 : 0); emit(OP.DWRITE); pins.add('out' + p); return `${I}digitalWrite(${p}, ${on ? 'HIGH' : 'LOW'});   // Pin D${p} ${on ? 'an (5 V)' : 'aus (0 V)'}\n`;
      }
      case 'gk_analog_write': {
        const p = Number(field(b, 'PIN', 5)); pushNum(p); const v = value(inputBlock(b, 'VALUE'), 128); emit(OP.AWRITE); pins.add('out' + p);
        return `${I}analogWrite(${p}, ${v});   // PWM an D${p}: 0 = aus, 255 = voll an\n`;
      }
      case 'gk_tone': {
        uses.buzzer = true; pushNum(BUZZER); const f = value(inputBlock(b, 'FREQ'), 440); const d = value(inputBlock(b, 'DUR'), 250); emit(OP.TONE); pins.add('out5');
        return `${I}tone(5, ${f}, ${d});   // Ton: Hertz, Millisekunden\n`;
      }
      case 'gk_note': {
        uses.buzzer = true; const f = Number(field(b, 'NOTE', 262)); pushNum(BUZZER); pushNum(f); const d = value(inputBlock(b, 'DUR'), 250); emit(OP.TONE); pins.add('out5');
        return `${I}tone(5, ${f}, ${d});   // Note mit ${f} Hertz\n`;
      }
      case 'gk_notone': pushNum(BUZZER); emit(OP.NOTONE); return `${I}noTone(5);   // Buzzer aus\n`;
      case 'gk_wait': { const v = value(inputBlock(b, 'MS'), 1000); emit(OP.DELAY); return `${I}delay(${v});   // warten (Millisekunden)\n`; }
      case 'gk_print': {
        uses.serial = true;
        const pre = field(b, 'TEXT', ''); const post = field(b, 'SUFFIX', ''); const dec = Number(field(b, 'DEC', 0));
        const vb = inputBlock(b, 'VALUE');
        let c = '';
        const parts = [];
        if (pre) parts.push(['s', pre]);
        if (vb) parts.push(['v']);
        if (post) parts.push(['s', post]);
        if (!parts.length) parts.push(['s', '']);
        parts.forEach((p, i) => {
          const last = i === parts.length - 1;
          const fn = last ? 'println' : 'print';
          const note = i === 0 ? '   // an den seriellen Monitor' : '';
          if (p[0] === 's') { emit(OP.PRINTS, last ? 1 : 0); emitStr(p[1]); c += `${I}Serial.${fn}(${cstr(p[1])});${note}\n`; }
          else { const v = value(vb); emit(OP.PRINTN, (last ? 1 : 0) | (dec << 1)); c += `${I}Serial.${fn}(${v}${dec ? ', ' + dec : ''});${note}\n`; }
        });
        return c;
      }
      case 'gk_oled_clear': uses.oled = true; emit(OP.OCLEAR); return `${I}u8x8.clear();   // Display löschen\n`;
      case 'gk_oled_print': {
        uses.oled = true;
        const col = Number(field(b, 'COL', 0)); const row = Number(field(b, 'ROW', 0));
        const pre = field(b, 'TEXT', ''); const post = field(b, 'SUFFIX', ''); const dec = Number(field(b, 'DEC', 0));
        pushNum(col); pushNum(row); emit(OP.OCURSOR);
        let c = `${I}u8x8.setCursor(${col}, ${row});   // Display: Spalte ${col}, Zeile ${row}\n`;
        if (pre) { emit(OP.OPRINTS); emitStr(pre); c += `${I}u8x8.print(${cstr(pre)});\n`; }
        const vb = inputBlock(b, 'VALUE');
        if (vb) { const v = value(vb); emit(OP.OPRINTN, dec << 1); c += `${I}u8x8.print(${v}${dec ? ', ' + dec : ''});\n`; }
        if (post) { emit(OP.OPRINTS); emitStr(post); c += `${I}u8x8.print(${cstr(post)});\n`; }
        return c;
      }
      case 'variables_set': { const id = varOf(b); const v = value(inputBlock(b, 'VALUE')); emit(OP.STORE, varIdx.get(id)); return `${I}${varName.get(id)} = ${v};   // in der Variable „${varName.get(id)}“ merken\n`; }
      case 'math_change': {
        const id = varOf(b); emit(OP.LOAD, varIdx.get(id)); const v = value(inputBlock(b, 'DELTA'), 1); emit(OP.ADD, OP.STORE, varIdx.get(id));
        return `${I}${varName.get(id)} += ${v};   // Variable um ${v} ändern\n`;
      }
      case 'controls_if': {
        const n = (b.extraState?.elseIfCount || 0) + 1; const end = newLabel(); let c = '';
        for (let i = 0; i < n; i++) {
          const next = newLabel();
          const cond = value(inputBlock(b, 'IF' + i));
          jump(OP.JZ, next);
          const body = sub('DO' + i);
          jump(OP.JMP, end);
          mark(next);
          c += `${I}${i ? '} else if' : 'if'} (${cond}) {${i ? '' : '   // falls …'}\n${body}`;
        }
        if (b.extraState?.hasElse) c += `${I}} else {   // sonst …\n${sub('ELSE')}`;
        mark(end);
        return c + `${I}}\n`;
      }
      case 'controls_repeat_ext': {
        if (hidden <= varIdx.size) throw new CompileError('Zu viele verschachtelte Wiederholungen.');
        const k = --hidden; const top = newLabel(); const end = newLabel();
        const t = value(inputBlock(b, 'TIMES'), 10); emit(OP.STORE, k);
        mark(top); emit(OP.LOAD, k); pushNum(0); emit(OP.GT); jump(OP.JZ, end);
        const body = sub('DO');
        emit(OP.LOAD, k); pushNum(1); emit(OP.SUB, OP.STORE, k); jump(OP.JMP, top); mark(end);
        hidden++;
        return `${I}for (int i = 0; i < ${t}; i++) {   // ${t}-mal wiederholen\n${body}${I}}\n`;
      }
      case 'controls_whileUntil': {
        const until = field(b, 'MODE', 'WHILE') === 'UNTIL'; const top = newLabel(); const end = newLabel();
        mark(top); const cond = value(inputBlock(b, 'BOOL')); if (until) emit(OP.NOT); jump(OP.JZ, end);
        const body = sub('DO'); jump(OP.JMP, top); mark(end);
        return `${I}while (${until ? '!(' + cond + ')' : cond}) {   // wiederholen, solange die Bedingung stimmt\n${body}${I}}\n`;
      }
      case 'controls_for': {
        const id = varOf(b); const k = varIdx.get(id); const nm = varName.get(id); const top = newLabel(); const end = newLabel();
        const from = value(inputBlock(b, 'FROM'), 1); emit(OP.STORE, k);
        mark(top); emit(OP.LOAD, k); const to = value(inputBlock(b, 'TO'), 10); emit(OP.LE); jump(OP.JZ, end);
        const body = sub('DO');
        emit(OP.LOAD, k); const by = value(inputBlock(b, 'BY'), 1); emit(OP.ADD, OP.STORE, k); jump(OP.JMP, top); mark(end);
        return `${I}for (${nm} = ${from}; ${nm} <= ${to}; ${nm} += ${by}) {\n${body}${I}}\n`;
      }
      default: throw new CompileError(`Der Block „${b.type}“ wird von der Block-Firmware nicht unterstützt.`);
    }
  }

  const setupB = top.filter((b) => b.type === 'gk_setup');
  const loopB = top.filter((b) => b.type === 'gk_loop');
  if (setupB.length > 1 || loopB.length > 1) throw new CompileError('Bitte nur je einen Block „beim Start“ und „dauerhaft“ verwenden.');
  const loose = top.filter((b) => b.type !== 'gk_setup' && b.type !== 'gk_loop');
  if (loose.length) warnings.push(`${loose.length} Block-Gruppe(n) hängen nicht an „beim Start“ oder „dauerhaft“ und werden ignoriert.`);

  const setupC = setupB.length ? stmts(inputBlock(setupB[0], 'DO'), 1) : '';
  let loopC = '';
  if (loopB.length) {
    const L = newLabel(); mark(L);
    loopC = stmts(inputBlock(loopB[0], 'DO'), 1);
    jump(OP.JMP, L);
  } else emit(OP.HALT);

  for (const [pos, l] of fix) { const a = labels.get(l); bytes[pos] = a & 0xff; bytes[pos + 1] = a >> 8; }
  if (bytes.length > PROG_MAX) throw new CompileError(`Das Programm ist zu gross für die Block-Firmware (${bytes.length} von ${PROG_MAX} Byte).`);

  // ---------- Arduino-Code zusammensetzen ----------
  const inc = []; const glob = []; const init = [];
  if (uses.oled || uses.baro || uses.acc) inc.push('#include <Wire.h>');
  if (uses.oled) { inc.push('#include <U8x8lib.h>'); glob.push('U8X8_SSD1306_128X64_NONAME_HW_I2C u8x8(U8X8_PIN_NONE);'); init.push('u8x8.begin();', 'u8x8.setFlipMode(1);', 'u8x8.setFont(u8x8_font_chroma48medium8_r);'); }
  const neu = kit === 'neu';
  if (uses.dht) {
    inc.push('#include "DHT.h"');
    glob.push(neu ? 'DHT dht(DHT20);   // DHT20 am I2C-Bus (Kit ab Okt. 2025)' : 'DHT dht(3, DHT11);   // DHT11 an D3 (Kit bis Okt. 2025)');
    init.push('dht.begin();');
    if (neu && !inc.includes('#include <Wire.h>')) inc.unshift('#include <Wire.h>');
  }
  if (uses.baro) {
    if (neu) {
      inc.push('#include "SPL07-003.h"   // SPA06-003 (Kit ab Okt. 2025)');
      glob.push('SPL07_003 spa06;', 'float luftdruckHpa() { return spa06.readPressure() / 100.0; }');
      init.push('spa06.begin(SPL07_ADDR_DEF, &Wire);', 'spa06.setPressureConfig(SPL07_4HZ, SPL07_32SAMPLES);', 'spa06.setTemperatureConfig(SPL07_4HZ, SPL07_1SAMPLE);', 'spa06.setMode(SPL07_CONT_PRES_TEMP);');
    } else {
      inc.push('#include "Seeed_BMP280.h"   // BMP280 (Kit bis Okt. 2025)');
      glob.push('BMP280 bmp280;', 'float luftdruckHpa() { return bmp280.getPressure() / 100.0; }');
      init.push('bmp280.init();');
    }
    glob.push('float hoeheMeter() { return 44330.0 * (1.0 - pow(luftdruckHpa() / 1013.25, 0.1903)); }');
  }
  if (uses.acc) { inc.push('#include "LIS3DHTR.h"'); glob.push('LIS3DHTR<TwoWire> LIS;'); init.push('LIS.begin(Wire, 0x19);'); }
  if (uses.oled || uses.baro || uses.acc || (uses.dht && neu)) init.unshift('Wire.begin();');
  if (uses.serial) init.unshift('Serial.begin(115200);');
  for (const p of pins) if (p.startsWith('out')) init.push(`pinMode(${p.slice(3)}, OUTPUT);`);
  for (const p of pins) if (p.startsWith('in') && !pins.has('out' + p.slice(2))) init.push(`pinMode(${p.slice(2)}, INPUT);`);
  for (const [id, n] of varName) glob.push(`float ${n} = 0;   // Variable „${n}“ (Kommazahl)`);

  let code = '';
  if (inc.length) code += inc.join('\n') + '\n\n';
  if (glob.length) code += glob.join('\n') + '\n\n';
  code += '// setup() läuft einmal beim Start (Block „beim Start“)\nvoid setup() {\n' + init.map((l) => '  ' + l + '\n').join('') + setupC + '}\n\n';
  code += '// loop() läuft danach immer wieder (Block „dauerhaft“)\nvoid loop() {\n' + loopC + '}\n';
  return { bytes: Uint8Array.from(bytes), code, warnings };
}

/** CRC-8 (Polynom 0x07), wie crc8() in der Firmware. */
export function crc8(bytes) {
  let c = 0;
  for (const b of bytes) { c ^= b; for (let i = 0; i < 8; i++) c = (c & 0x80) ? ((c << 1) ^ 0x07) & 0xff : (c << 1) & 0xff; }
  return c;
}

/** Rahmen für die Firmware: 0xA5 Befehl Länge(lo, hi) Nutzdaten CRC-8. */
export function frame(cmd, payload = new Uint8Array(0)) {
  const out = new Uint8Array(5 + payload.length);
  out[0] = 0xa5; out[1] = cmd.charCodeAt(0); out[2] = payload.length & 0xff; out[3] = payload.length >> 8;
  out.set(payload, 4); out[4 + payload.length] = crc8(payload);
  return out;
}
