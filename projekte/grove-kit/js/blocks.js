// Grove-Blöcke für Blockly: Definitionen, Werkzeugkasten und Aussehen.
// Übersetzt werden die Blöcke von compiler.js (Bytecode + Arduino-Code).
/* global Blockly */

const C = { ablauf: '#C48A1C', aus: '#C9342A', ein: '#2A5DA8', anzeige: '#3B4A52', monitor: '#2F7D4F', rechnen: '#5B6CC2', logik: '#7A5BA8', var: '#A0569A' };

const PINS_D = [['D2', '2'], ['D3', '3'], ['D4 (LED)', '4'], ['D5 (Buzzer)', '5'], ['D6 (Taster)', '6'], ['D7', '7'], ['D8', '8']];
const PINS_PWM = [['D5 (Buzzer)', '5'], ['D4 (LED, nur an/aus)', '4'], ['D3', '3'], ['D6', '6'], ['D9', '9'], ['D10', '10'], ['D11', '11']];
const NOTES = [['C4', '262'], ['D4', '294'], ['E4', '330'], ['F4', '349'], ['G4', '392'], ['A4', '440'], ['H4', '494'], ['C5', '523']];
const DEC = [['0', '0'], ['1', '1'], ['2', '2']];

const stmt = (o) => ({ previousStatement: null, nextStatement: null, ...o });

const DEFS = [
  { type: 'gk_setup', message0: 'beim Start %1 %2', args0: [{ type: 'input_dummy' }, { type: 'input_statement', name: 'DO' }], colour: C.ablauf, tooltip: 'Läuft einmal, wenn das Board startet (setup).' },
  { type: 'gk_loop', message0: 'dauerhaft %1 %2', args0: [{ type: 'input_dummy' }, { type: 'input_statement', name: 'DO' }], colour: C.ablauf, tooltip: 'Läuft danach immer wieder (loop).' },
  stmt({ type: 'gk_wait', message0: 'warte %1 ms', args0: [{ type: 'input_value', name: 'MS', check: 'Number' }], inputsInline: true, colour: C.ablauf, tooltip: 'delay(): Pause in Millisekunden.' }),

  stmt({ type: 'gk_led', message0: 'LED (D4) %1', args0: [{ type: 'field_dropdown', name: 'STATE', options: [['an', 'HIGH'], ['aus', 'LOW']] }], colour: C.aus }),
  stmt({ type: 'gk_digital_write', message0: 'setze Pin %1 auf %2', args0: [{ type: 'field_dropdown', name: 'PIN', options: PINS_D }, { type: 'field_dropdown', name: 'STATE', options: [['HIGH', 'HIGH'], ['LOW', 'LOW']] }], colour: C.aus, tooltip: 'digitalWrite()' }),
  stmt({ type: 'gk_analog_write', message0: 'PWM an Pin %1 Wert %2', args0: [{ type: 'field_dropdown', name: 'PIN', options: PINS_PWM }, { type: 'input_value', name: 'VALUE', check: 'Number' }], inputsInline: true, colour: C.aus, tooltip: 'analogWrite(): 0 bis 255' }),
  stmt({ type: 'gk_tone', message0: 'Buzzer: Ton %1 Hz für %2 ms', args0: [{ type: 'input_value', name: 'FREQ', check: 'Number' }, { type: 'input_value', name: 'DUR', check: 'Number' }], inputsInline: true, colour: C.aus, tooltip: 'tone() an D5' }),
  stmt({ type: 'gk_note', message0: 'Buzzer: Note %1 für %2 ms', args0: [{ type: 'field_dropdown', name: 'NOTE', options: NOTES }, { type: 'input_value', name: 'DUR', check: 'Number' }], inputsInline: true, colour: C.aus }),
  stmt({ type: 'gk_notone', message0: 'Buzzer aus', colour: C.aus, tooltip: 'noTone(5)' }),

  { type: 'gk_button', message0: 'Taster (D6) gedrückt?', output: 'Boolean', colour: C.ein },
  { type: 'gk_analog_read', message0: '%1', args0: [{ type: 'field_dropdown', name: 'PIN', options: [['Drehpoti (A0)', '0'], ['Lichtsensor (A6)', '6'], ['Soundsensor (A2)', '2'], ['Analogpin A1', '1'], ['Analogpin A3', '3']] }], output: 'Number', colour: C.ein, tooltip: 'analogRead(): 0 bis 1023' },
  { type: 'gk_digital_read', message0: 'Pin %1 lesen', args0: [{ type: 'field_dropdown', name: 'PIN', options: PINS_D }], output: 'Number', colour: C.ein, tooltip: 'digitalRead(): 0 oder 1' },
  { type: 'gk_temp', message0: 'Temperatur (°C)', output: 'Number', colour: C.ein, tooltip: 'DHT11 oder DHT20 – wird automatisch erkannt' },
  { type: 'gk_humi', message0: 'Luftfeuchte (%)', output: 'Number', colour: C.ein },
  { type: 'gk_pressure', message0: 'Luftdruck (hPa)', output: 'Number', colour: C.ein, tooltip: 'BMP280 oder SPA06-003 – wird automatisch erkannt' },
  { type: 'gk_altitude', message0: 'Höhe über Meer (m)', output: 'Number', colour: C.ein },
  { type: 'gk_accel', message0: 'Beschleunigung %1 (g)', args0: [{ type: 'field_dropdown', name: 'AXIS', options: [['X', 'X'], ['Y', 'Y'], ['Z', 'Z']] }], output: 'Number', colour: C.ein },

  stmt({ type: 'gk_oled_clear', message0: 'OLED löschen', colour: C.anzeige }),
  stmt({ type: 'gk_oled_print', message0: 'OLED Spalte %1 Zeile %2 : %3 %4 %5 Stellen %6',
    args0: [{ type: 'field_number', name: 'COL', value: 0, min: 0, max: 15, precision: 1 }, { type: 'field_number', name: 'ROW', value: 0, min: 0, max: 7, precision: 1 },
      { type: 'field_input', name: 'TEXT', text: 'Hallo' }, { type: 'input_value', name: 'VALUE', check: 'Number' }, { type: 'field_input', name: 'SUFFIX', text: '' }, { type: 'field_dropdown', name: 'DEC', options: DEC }],
    inputsInline: true, colour: C.anzeige, tooltip: 'Text, optional ein Wert und ein Text danach. 16 Spalten × 8 Zeilen.' }),
  stmt({ type: 'gk_print', message0: 'Monitor: %1 %2 %3 Stellen %4',
    args0: [{ type: 'field_input', name: 'TEXT', text: '' }, { type: 'input_value', name: 'VALUE', check: 'Number' }, { type: 'field_input', name: 'SUFFIX', text: '' }, { type: 'field_dropdown', name: 'DEC', options: DEC }],
    inputsInline: true, colour: C.monitor, tooltip: 'Serial.println(): eine Zeile im seriellen Monitor' }),

  { type: 'gk_map', message0: 'bilde %1 von %2 – %3 auf %4 – %5 ab', args0: ['X', 'FL', 'FH', 'TL', 'TH'].map((n) => ({ type: 'input_value', name: n, check: 'Number' })), inputsInline: true, output: 'Number', colour: C.rechnen, tooltip: 'map()' },
  { type: 'gk_constrain', message0: 'begrenze %1 auf %2 – %3', args0: ['X', 'LO', 'HI'].map((n) => ({ type: 'input_value', name: n, check: 'Number' })), inputsInline: true, output: 'Number', colour: C.rechnen, tooltip: 'constrain()' },
  { type: 'gk_millis', message0: 'Millisekunden seit Start', output: 'Number', colour: C.rechnen, tooltip: 'millis()' },
];

const num = (n) => ({ shadow: { type: 'math_number', fields: { NUM: n } } });

export const TOOLBOX = {
  kind: 'categoryToolbox',
  contents: [
    { kind: 'category', name: 'Ablauf', colour: C.ablauf, contents: [
      { kind: 'block', type: 'gk_setup' }, { kind: 'block', type: 'gk_loop' },
      { kind: 'block', type: 'gk_wait', inputs: { MS: num(1000) } },
      { kind: 'block', type: 'controls_if' }, { kind: 'block', type: 'controls_if', extraState: { hasElse: true } },
      { kind: 'block', type: 'controls_repeat_ext', inputs: { TIMES: num(5) } },
      { kind: 'block', type: 'controls_whileUntil' },
      { kind: 'block', type: 'controls_for', inputs: { FROM: num(1), TO: num(10), BY: num(1) } },
    ] },
    { kind: 'category', name: 'LED & Ton', colour: C.aus, contents: [
      { kind: 'block', type: 'gk_led' }, { kind: 'block', type: 'gk_digital_write' },
      { kind: 'block', type: 'gk_analog_write', inputs: { VALUE: num(128) } },
      { kind: 'block', type: 'gk_tone', inputs: { FREQ: num(440), DUR: num(250) } },
      { kind: 'block', type: 'gk_note', inputs: { DUR: num(250) } }, { kind: 'block', type: 'gk_notone' },
    ] },
    { kind: 'category', name: 'Sensoren', colour: C.ein, contents: [
      { kind: 'block', type: 'gk_button' }, { kind: 'block', type: 'gk_analog_read' },
      { kind: 'block', type: 'gk_analog_read', fields: { PIN: '6' } }, { kind: 'block', type: 'gk_analog_read', fields: { PIN: '2' } },
      { kind: 'block', type: 'gk_temp' }, { kind: 'block', type: 'gk_humi' }, { kind: 'block', type: 'gk_pressure' }, { kind: 'block', type: 'gk_altitude' },
      { kind: 'block', type: 'gk_accel' }, { kind: 'block', type: 'gk_digital_read' },
    ] },
    { kind: 'category', name: 'Anzeige', colour: C.anzeige, contents: [
      { kind: 'block', type: 'gk_oled_print' }, { kind: 'block', type: 'gk_oled_clear' },
      { kind: 'block', type: 'gk_print', fields: { TEXT: 'Wert: ' }, inputs: { VALUE: num(0) } },
    ] },
    { kind: 'category', name: 'Rechnen', colour: C.rechnen, contents: [
      { kind: 'block', type: 'math_number' },
      { kind: 'block', type: 'math_arithmetic', inputs: { A: num(1), B: num(1) } },
      { kind: 'block', type: 'gk_map', inputs: { X: num(0), FL: num(0), FH: num(1023), TL: num(0), TH: num(255) } },
      { kind: 'block', type: 'gk_constrain', inputs: { X: num(0), LO: num(0), HI: num(255) } },
      { kind: 'block', type: 'math_random_int', inputs: { FROM: num(1), TO: num(6) } },
      { kind: 'block', type: 'math_modulo', inputs: { DIVIDEND: num(10), DIVISOR: num(3) } },
      { kind: 'block', type: 'gk_millis' },
    ] },
    { kind: 'category', name: 'Logik', colour: C.logik, contents: [
      { kind: 'block', type: 'logic_compare', inputs: { B: num(100) } }, { kind: 'block', type: 'logic_operation' },
      { kind: 'block', type: 'logic_negate' }, { kind: 'block', type: 'logic_boolean' },
    ] },
    { kind: 'category', name: 'Variablen', colour: C.var, custom: 'VARIABLE' },
  ],
};

let ready = false;
export function defineBlocks() {
  if (ready) return;
  Blockly.common.defineBlocksWithJsonArray(DEFS);
  // Eingebaute Blöcke farblich einordnen
  Blockly.Msg.MATH_HUE = C.rechnen; Blockly.Msg.LOGIC_HUE = C.logik; Blockly.Msg.LOOPS_HUE = C.ablauf; Blockly.Msg.VARIABLES_HUE = C.var;
  ready = true;
}

export function makeTheme(dark) {
  return Blockly.Theme.defineTheme(dark ? 'grove-dunkel' : 'grove-hell', {
    base: Blockly.Themes.Classic,
    fontStyle: { family: 'Bahnschrift, "DIN Alternate", "Segoe UI", system-ui, sans-serif', weight: '500', size: 11 },
    componentStyles: dark
      ? { workspaceBackgroundColour: '#1B2124', toolboxBackgroundColour: '#232B2E', toolboxForegroundColour: '#E6EAE5', flyoutBackgroundColour: '#232B2E', flyoutOpacity: 0.96, scrollbarColour: '#55616A', insertionMarkerColour: '#E6EAE5' }
      : { workspaceBackgroundColour: '#FBF8F1', toolboxBackgroundColour: '#F7F8F5', toolboxForegroundColour: '#1F2A2E', flyoutBackgroundColour: '#EEF1EC', flyoutOpacity: 0.96, scrollbarColour: '#C3CAC2', insertionMarkerColour: '#1F2A2E' },
  });
}
