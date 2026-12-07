// Die Lektionen als Block-Programme (Blockly-JSON). Sie tun dasselbe wie die Sketches in sketches/.
// Unterschied: Die Block-Firmware erkennt DHT11/DHT20 und BMP280/SPA06 selbst – ein Programm für beide Kit-Versionen.

const n = (v) => ({ shadow: { type: 'math_number', fields: { NUM: v } } });
const blk = (type, fields = {}, inputs = {}, extra) => ({ type, ...(Object.keys(fields).length ? { fields } : {}), ...(Object.keys(inputs).length ? { inputs } : {}), ...(extra ? { extraState: extra } : {}) });
const v = (b) => ({ block: b });
/** Verkettet Anweisungen über „next“. */
function seq(...list) {
  const items = list.flat().filter(Boolean).map((b) => JSON.parse(JSON.stringify(b)));
  for (let i = items.length - 2; i >= 0; i--) items[i].next = { block: items[i + 1] };
  return items[0];
}
function prog({ setup, loop, vars = [] }) {
  const blocks = [];
  let y = 20;
  if (setup) { blocks.push({ ...blk('gk_setup', {}, { DO: v(seq(setup)) }), x: 20, y }); y += 40 + setup.flat().length * 48; }
  if (loop) blocks.push({ ...blk('gk_loop', loop.length ? { } : {}, loop.length ? { DO: v(seq(loop)) } : {}), x: 20, y });
  return { blocks: { languageVersion: 0, blocks }, variables: vars.map((name) => ({ name, id: 'v-' + name })) };
}
const get = (name) => blk('variables_get', { VAR: { id: 'v-' + name } });
const set = (name, value) => blk('variables_set', { VAR: { id: 'v-' + name } }, { VALUE: v(value) });
const led = (on) => blk('gk_led', { STATE: on ? 'HIGH' : 'LOW' });
const wait = (x) => blk('gk_wait', {}, { MS: typeof x === 'number' ? n(x) : { ...n(1000), block: x } });
const ana = (pin) => blk('gk_analog_read', { PIN: String(pin) });
const print = (text, value, suffix = '', dec = 0) => blk('gk_print', { TEXT: text, SUFFIX: suffix, DEC: String(dec) }, value ? { VALUE: v(value) } : {});
const oled = (col, row, text, value, suffix = '', dec = 0) => blk('gk_oled_print', { COL: col, ROW: row, TEXT: text, SUFFIX: suffix, DEC: String(dec) }, value ? { VALUE: v(value) } : {});
const ifElse = (cond, then, otherwise) => blk('controls_if', {}, { IF0: v(cond), DO0: v(seq(then)), ...(otherwise ? { ELSE: v(seq(otherwise)) } : {}) }, otherwise ? { hasElse: true } : undefined);
const cmp = (op, a, b) => blk('logic_compare', { OP: op }, { A: v(a), B: typeof b === 'number' ? n(b) : v(b) });
const map = (x) => blk('gk_map', {}, { X: v(x), FL: n(0), FH: n(1023), TL: n(0), TH: n(255) });

const NOTES = [262, 294, 330, 349, 392, 440, 494, 523];
const DUR = [250, 250, 250, 250, 250, 250, 250, 500];

export const BLOCKS = {
  0: prog({ loop: [print('hello, world'), wait(1000)] }),
  1: prog({ loop: [led(true), wait(1000), led(false), wait(1000)] }),
  2: prog({ loop: [ifElse(blk('gk_button'), [led(true)], [led(false)])] }),
  3: prog({ vars: ['wert'], loop: [set('wert', ana(0)), led(true), wait(get('wert')), led(false), wait(get('wert'))] }),
  4: prog({ loop: [blk('gk_analog_write', { PIN: '5' }, { VALUE: v(map(ana(0))) })] }),
  5: prog({ vars: ['licht'], loop: [set('licht', ana(6)), print('', get('licht')), blk('gk_analog_write', { PIN: '4' }, { VALUE: v(map(get('licht'))) }), wait(30)] }),
  6: prog({ vars: ['laut'], loop: [set('laut', ana(2)), print('', get('laut')), ifElse(cmp('GT', get('laut'), 200), [led(true), wait(100)], [led(false)])] }),
  7: prog({ loop: [oled(0, 0, 'Hallo Welt!'), oled(0, 2, 'Grove Kit'), wait(1000)] }),
  8: prog({ loop: [oled(0, 0, 'Temp: ', blk('gk_temp'), 'C', 2), oled(0, 2, 'Feuchte: ', blk('gk_humi'), '%', 2), wait(1000)] }),
  9: prog({ loop: [print('Druck: ', blk('gk_pressure'), ' hPa', 2), print('Hoehe: ', blk('gk_altitude'), ' m', 1), wait(1000)] }),
  10: prog({ loop: [print('x: ', blk('gk_accel', { AXIS: 'X' }), '', 2), print('y: ', blk('gk_accel', { AXIS: 'Y' }), '', 2), print('z: ', blk('gk_accel', { AXIS: 'Z' }), '', 2), wait(500)] }),
  11: prog({ loop: [
    ...NOTES.flatMap((f, i) => [led(true), blk('gk_note', { NOTE: String(f) }, { DUR: n(DUR[i]) }), wait(DUR[i] / 2), led(false), wait(DUR[i] / 2 + 50)]),
    blk('gk_notone'), wait(1000)] }),
  12: prog({ loop: [ifElse(blk('logic_operation', { OP: 'OR' }, { A: v(cmp('GT', ana(2), 50)), B: v(cmp('LT', ana(6), 10)) }), [led(true)], [led(false)])] }),
};
