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
  { type: 'gk_setup', message0: 'beim Start %1 %2', args0: [{ type: 'input_dummy' }, { type: 'input_statement', name: 'DO' }], colour: C.ablauf, tooltip: 'Alles in diesem Block läuft genau einmal, gleich nach dem Einschalten. Im Code heisst das setup().' },
  { type: 'gk_loop', message0: 'dauerhaft %1 %2', args0: [{ type: 'input_dummy' }, { type: 'input_statement', name: 'DO' }], colour: C.ablauf, tooltip: 'Alles in diesem Block läuft immer wieder von vorne, solange das Board Strom hat. Im Code heisst das loop().' },
  stmt({ type: 'gk_wait', message0: 'warte %1 ms', args0: [{ type: 'input_value', name: 'MS', check: 'Number' }], inputsInline: true, colour: C.ablauf, tooltip: 'Pause. 1000 Millisekunden = 1 Sekunde. Im Code: delay().' }),

  stmt({ type: 'gk_led', message0: 'LED (D4) %1', args0: [{ type: 'field_dropdown', name: 'STATE', options: [['an', 'HIGH'], ['aus', 'LOW']] }], colour: C.aus, tooltip: 'Schaltet die rote LED an Pin D4 ein oder aus. Im Code: digitalWrite(4, HIGH) oder LOW.' }),
  stmt({ type: 'gk_digital_write', message0: 'setze Pin %1 auf %2', args0: [{ type: 'field_dropdown', name: 'PIN', options: PINS_D }, { type: 'field_dropdown', name: 'STATE', options: [['HIGH', 'HIGH'], ['LOW', 'LOW']] }], colour: C.aus, tooltip: 'Setzt einen Pin auf HIGH (5 Volt, an) oder LOW (0 Volt, aus). Im Code: digitalWrite().' }),
  stmt({ type: 'gk_analog_write', message0: 'PWM an Pin %1 Wert %2', args0: [{ type: 'field_dropdown', name: 'PIN', options: PINS_PWM }, { type: 'input_value', name: 'VALUE', check: 'Number' }], inputsInline: true, colour: C.aus, tooltip: 'PWM: Der Pin schaltet sehr schnell an und aus. 0 = aus, 255 = voll an, 128 = halb. So lassen sich Lautstärke oder Helligkeit regeln. Im Code: analogWrite().' }),
  stmt({ type: 'gk_tone', message0: 'Buzzer: Ton %1 Hz für %2 ms', args0: [{ type: 'input_value', name: 'FREQ', check: 'Number' }, { type: 'input_value', name: 'DUR', check: 'Number' }], inputsInline: true, colour: C.aus, tooltip: 'Spielt einen Ton auf dem Buzzer: Tonhöhe in Hertz (mehr = höher, 440 = Kammerton A) und Länge in Millisekunden. Im Code: tone().' }),
  stmt({ type: 'gk_note', message0: 'Buzzer: Note %1 für %2 ms', args0: [{ type: 'field_dropdown', name: 'NOTE', options: NOTES }, { type: 'input_value', name: 'DUR', check: 'Number' }], inputsInline: true, colour: C.aus, tooltip: 'Spielt eine Note der Tonleiter (C4 bis C5) für die angegebene Zeit. Im Code: tone() mit der passenden Hertz-Zahl.' }),
  stmt({ type: 'gk_notone', message0: 'Buzzer aus', colour: C.aus, tooltip: 'Schaltet den Buzzer aus. Im Code: noTone(5).' }),

  { type: 'gk_button', message0: 'Taster (D6) gedrückt?', output: 'Boolean', colour: C.ein, tooltip: 'Wahr, solange der Taster gedrückt ist, sonst falsch. Passt in „falls“-Blöcke. Im Code: digitalRead(6) == HIGH.' },
  { type: 'gk_analog_read', message0: '%1', args0: [{ type: 'field_dropdown', name: 'PIN', options: [['Drehpoti (A0)', '0'], ['Lichtsensor (A6)', '6'], ['Soundsensor (A2)', '2'], ['Analogpin A1', '1'], ['Analogpin A3', '3']] }], output: 'Number', colour: C.ein, tooltip: 'Misst eine Spannung und liefert eine Zahl von 0 bis 1023. Drehregler: Stellung, Lichtsensor: Helligkeit, Soundsensor: Lautstärke. Im Code: analogRead().' },
  { type: 'gk_digital_read', message0: 'Pin %1 lesen', args0: [{ type: 'field_dropdown', name: 'PIN', options: PINS_D }], output: 'Number', colour: C.ein, tooltip: 'Liest einen Pin: 1 (HIGH, Spannung da) oder 0 (LOW). Im Code: digitalRead().' },
  { type: 'gk_temp', message0: 'Temperatur (°C)', output: 'Number', colour: C.ein, tooltip: 'Temperatur in Grad Celsius, gemessen vom DHT-Sensor. Die Block-Firmware erkennt DHT11 und DHT20 selbst.' },
  { type: 'gk_humi', message0: 'Luftfeuchte (%)', output: 'Number', colour: C.ein, tooltip: 'Relative Luftfeuchte in Prozent: wie viel Wasserdampf die Luft enthält, verglichen mit dem Maximum.' },
  { type: 'gk_pressure', message0: 'Luftdruck (hPa)', output: 'Number', colour: C.ein, tooltip: 'Luftdruck in Hektopascal, wie im Wetterbericht (auf Meereshöhe etwa 1013). Erkennt BMP280 und SPA06-003 selbst.' },
  { type: 'gk_altitude', message0: 'Höhe über Meer (m)', output: 'Number', colour: C.ein, tooltip: 'Aus dem Luftdruck geschätzte Höhe in Metern. Das Wetter verschiebt den Wert um einige Meter.' },
  { type: 'gk_accel', message0: 'Beschleunigung %1 (g)', args0: [{ type: 'field_dropdown', name: 'AXIS', options: [['X', 'X'], ['Y', 'Y'], ['Z', 'Z']] }], output: 'Number', colour: C.ein, tooltip: 'Beschleunigung in g entlang einer Achse. Flach liegend: Z ≈ 1 (Erdanziehung), X und Y ≈ 0.' },

  stmt({ type: 'gk_oled_clear', message0: 'OLED löschen', colour: C.anzeige, tooltip: 'Macht das Display ganz schwarz. Im Code: u8x8.clear().' }),
  stmt({ type: 'gk_oled_print', message0: 'OLED Spalte %1 Zeile %2 : %3 %4 %5 Stellen %6',
    args0: [{ type: 'field_number', name: 'COL', value: 0, min: 0, max: 15, precision: 1 }, { type: 'field_number', name: 'ROW', value: 0, min: 0, max: 7, precision: 1 },
      { type: 'field_input', name: 'TEXT', text: 'Hallo' }, { type: 'input_value', name: 'VALUE', check: 'Number' }, { type: 'field_input', name: 'SUFFIX', text: '' }, { type: 'field_dropdown', name: 'DEC', options: DEC }],
    inputsInline: true, colour: C.anzeige, tooltip: 'Schreibt aufs Display: Spalte 0–15 und Zeile 0–7 legen fest, wo. Dann Text davor, optional ein Messwert und Text danach. „Stellen“ = Nachkommastellen. Im Code: u8x8.setCursor() und u8x8.print().' }),
  stmt({ type: 'gk_print', message0: 'Monitor: %1 %2 %3 Stellen %4',
    args0: [{ type: 'field_input', name: 'TEXT', text: '' }, { type: 'input_value', name: 'VALUE', check: 'Number' }, { type: 'field_input', name: 'SUFFIX', text: '' }, { type: 'field_dropdown', name: 'DEC', options: DEC }],
    inputsInline: true, colour: C.monitor, tooltip: 'Schickt eine Zeile über USB an den Computer: Text davor, optional ein Wert, Text danach. Zu sehen mit „Monitor öffnen“. Im Code: Serial.print() und Serial.println().' }),

  { type: 'gk_map', message0: 'bilde %1 von %2 – %3 auf %4 – %5 ab', args0: ['X', 'FL', 'FH', 'TL', 'TH'].map((n) => ({ type: 'input_value', name: n, check: 'Number' })), inputsInline: true, output: 'Number', colour: C.rechnen, tooltip: 'Rechnet einen Wert von einem Bereich in einen anderen um, wie ein Dreisatz. Beispiel: 512 von 0–1023 auf 0–255 ergibt 127. Im Code: map().' },
  { type: 'gk_constrain', message0: 'begrenze %1 auf %2 – %3', args0: ['X', 'LO', 'HI'].map((n) => ({ type: 'input_value', name: n, check: 'Number' })), inputsInline: true, output: 'Number', colour: C.rechnen, tooltip: 'Hält einen Wert in Grenzen: kleiner als das Minimum wird zum Minimum, grösser als das Maximum zum Maximum. Im Code: constrain().' },
  { type: 'gk_millis', message0: 'Millisekunden seit Start', output: 'Number', colour: C.rechnen, tooltip: 'Wie viele Millisekunden seit dem Einschalten vergangen sind. Nützlich zum Messen von Zeit. Im Code: millis().' },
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
