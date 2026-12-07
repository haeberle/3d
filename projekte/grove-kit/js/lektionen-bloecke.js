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
/** Hängt einem Block einen Erklär-Kommentar an (Fragezeichen-Symbol am Block). */
const why = (b, text) => ({ ...b, icons: { comment: { text, pinned: false, height: 90, width: 260 } } });
function prog({ setup, loop, vars = [], note }) {
  const blocks = [];
  let y = note ? 230 : 20;   // Platz für die Notiz oben
  if (setup) { blocks.push({ ...blk('gk_setup', {}, { DO: v(seq(setup)) }), x: 20, y }); y += 40 + setup.flat().length * 48; }
  if (loop) blocks.push({ ...blk('gk_loop', loop.length ? { } : {}, loop.length ? { DO: v(seq(loop)) } : {}), x: 20, y });
  const out = { blocks: { languageVersion: 0, blocks }, variables: vars.map((name) => ({ name, id: 'v-' + name })) };
  if (note) out.workspaceComments = [{ id: 'notiz', text: note, x: 20, y: 10, width: 430, height: 200 }];
  return out;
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
  0: prog({
    note: 'So liest du das Programm:\n• „dauerhaft“ wiederholt alles darin endlos – wie loop() im Code.\n• „Monitor“ schickt eine Zeile Text über USB an den Computer.\n• „warte 1000 ms“ = 1 Sekunde Pause.\n\nKlick auf das ? an einem Block zeigt eine Erklärung.',
    loop: [why(print('hello, world'), 'Schickt den Text an den seriellen Monitor. Unter den Blöcken auf „Monitor öffnen“ klicken, um ihn zu sehen.'), why(wait(1000), '1000 Millisekunden = 1 Sekunde. Ohne Pause käme der Text tausende Male pro Sekunde.')],
  }),
  1: prog({
    note: 'Blinken in vier Schritten:\n1. LED an\n2. 1 Sekunde warten\n3. LED aus\n4. 1 Sekunde warten\n…und dann wieder von vorne, weil alles in „dauerhaft“ steckt.\n\nProbier: Ändere die Zahlen bei „warte“ – kleiner = schneller.',
    loop: [why(led(true), 'Schaltet Pin D4 auf HIGH (5 Volt): Die LED leuchtet.'), wait(1000), why(led(false), 'Schaltet Pin D4 auf LOW (0 Volt): Die LED ist aus.'), wait(1000)],
  }),
  2: prog({
    note: '„falls … mache … sonst“ ist eine Entscheidung:\nDas Board fragt immer wieder den Taster ab.\n• gedrückt → LED an\n• nicht gedrückt → LED aus\n\nProbier: Tausche „an“ und „aus“ – dann leuchtet die LED, solange du NICHT drückst.',
    loop: [why(ifElse(blk('gk_button'), [led(true)], [led(false)]), 'Falls die Bedingung stimmt (Taster gedrückt), laufen die Blöcke bei „mache“, sonst die bei „sonst“.')],
  }),
  3: prog({
    vars: ['wert'],
    note: 'Eine Variable ist eine Box mit Namen, in die man eine Zahl legt.\nHier: Die Box „wert“ bekommt die Stellung des Drehreglers (0–1023).\nDann wartet das Programm so viele Millisekunden, wie in der Box steht.\n\nDreh am Regler: links = schnelles Blinken, rechts = langsames.',
    loop: [why(set('wert', ana(0)), 'Liest den Drehregler an A0 (0 bis 1023) und legt die Zahl in die Variable „wert“.'), led(true), why(wait(get('wert')), 'Wartet so viele Millisekunden, wie gerade in „wert“ steht.'), led(false), wait(get('wert'))],
  }),
  4: prog({
    note: 'PWM = Pulsweitenmodulation: Der Pin schaltet sehr schnell an und aus.\nJe länger er pro Durchgang an ist, desto lauter summt der Buzzer.\n\n„bilde … ab“ (map) rechnet den Bereich 0–1023 des Drehreglers in den Bereich 0–255 für PWM um.',
    loop: [why(blk('gk_analog_write', { PIN: '5' }, { VALUE: v(why(map(ana(0)), 'Rechnet um: 0 → 0, 512 → 127, 1023 → 255. Wie ein Dreisatz.')) }), 'PWM-Wert 0 = aus, 255 = voll an, dazwischen teilweise an.')],
  }),
  5: prog({
    vars: ['licht'],
    note: 'Der Lichtsensor misst die Helligkeit (0 = dunkel, 1023 = sehr hell).\nDer Wert landet in der Variable „licht“, wird im Monitor angezeigt und – umgerechnet – an die LED gegeben.\n\nHinweis: D4 kann kein echtes PWM; die LED schaltet bei 128 um.',
    loop: [why(set('licht', ana(6)), 'Lichtsensor an A6 lesen und in „licht“ merken.'), why(print('', get('licht')), 'Zeigt den Messwert im seriellen Monitor – so siehst du, was der Sensor misst.'), blk('gk_analog_write', { PIN: '4' }, { VALUE: v(map(get('licht'))) }), wait(30)],
  }),
  6: prog({
    vars: ['laut'],
    note: 'Ein Schwellwert entscheidet:\nIst der Messwert grösser als 200, gilt es als „laut“ und die LED geht an.\n\nProbier: Mach die 200 grösser – dann musst du lauter klatschen.',
    loop: [set('laut', ana(2)), print('', get('laut')), why(ifElse(cmp('GT', get('laut'), 200), [led(true), wait(100)], [led(false)]), 'Vergleich: Ist „laut“ grösser als 200? Dann LED an und 0,1 s warten, sonst LED aus.')],
  }),
  7: prog({
    note: 'Das Display hat 16 Spalten (0–15) und 8 Zeilen (0–7).\nSpalte und Zeile sagen, wo der Text beginnt – wie Koordinaten.\n\nProbier: Ändere den Text oder schreib in Zeile 7 (ganz unten).',
    loop: [why(oled(0, 0, 'Hallo Welt!'), 'Schreibt den Text ab Spalte 0, Zeile 0 – also oben links.'), oled(0, 2, 'Grove Kit'), wait(1000)],
  }),
  8: prog({
    note: 'Der Sensor misst Temperatur (°C) und Luftfeuchte (%).\nDer OLED-Block schreibt: Text davor – Messwert – Text danach.\n„Stellen 2“ = zwei Nachkommastellen, z. B. 22.40.\n\nDie Block-Firmware erkennt alte (DHT11) und neue Sensoren (DHT20) selbst.',
    loop: [why(oled(0, 0, 'Temp: ', blk('gk_temp'), 'C', 2), 'Zeile 0: „Temp: “, dann die gemessene Temperatur, dann „C“.'), oled(0, 2, 'Feuchte: ', blk('gk_humi'), '%', 2), why(wait(1000), 'Der Sensor liefert höchstens einmal pro Sekunde neue Werte.')],
  }),
  9: prog({
    note: 'Luftdruck in Hektopascal (hPa) – wie im Wetterbericht.\nWeil der Druck mit der Höhe sinkt, kann man daraus die Höhe über Meer schätzen.\nDas Wetter verschiebt den Druck, darum ist die Höhe nur ungefähr.',
    loop: [why(print('Druck: ', blk('gk_pressure'), ' hPa', 2), 'Schreibt eine Zeile in den Monitor, z. B. „Druck: 965.32 hPa“.'), print('Hoehe: ', blk('gk_altitude'), ' m', 1), wait(1000)],
  }),
  10: prog({
    note: 'Beschleunigung in g (1 g = Erdanziehung).\nFlach auf dem Tisch: z ≈ 1, x und y ≈ 0.\nKippst du das Board, wandert das 1 g zu x oder y.\n\nProbier: Monitor öffnen und das Board langsam kippen.',
    loop: [why(print('x: ', blk('gk_accel', { AXIS: 'X' }), '', 2), 'Beschleunigung nach links/rechts.'), print('y: ', blk('gk_accel', { AXIS: 'Y' }), '', 2), print('z: ', blk('gk_accel', { AXIS: 'Z' }), '', 2), wait(500)],
  }),
  11: prog({
    note: 'Eine Tonleiter: C D E F G A H C.\nPro Note: LED an – Ton spielen – halbe Tonlänge warten – LED aus – Rest warten.\nDie letzte Note ist doppelt so lang.\n\nProbier: Ändere die Noten in den Buzzer-Blöcken und komponiere deine eigene Melodie.',
    loop: [
      ...NOTES.flatMap((f, i) => [led(true), i === 0 ? why(blk('gk_note', { NOTE: String(f) }, { DUR: n(DUR[i]) }), 'Spielt den Ton C (262 Hertz) für 250 Millisekunden. Hertz = Schwingungen pro Sekunde; mehr Hertz = höherer Ton.') : blk('gk_note', { NOTE: String(f) }, { DUR: n(DUR[i]) }), wait(DUR[i] / 2), led(false), wait(DUR[i] / 2 + 50)]),
      why(blk('gk_notone'), 'Schaltet den Buzzer sicher aus.'), wait(1000)],
  }),
  12: prog({
    note: '„oder“ verbindet zwei Bedingungen: Es reicht, wenn EINE stimmt.\n• laut (Sound über 50) → Licht an\n• dunkel (Licht unter 10) → Licht an\n• sonst → Licht aus\n\nProbier: Ersetze „oder“ durch „und“ – dann muss es laut UND dunkel sein.',
    loop: [why(ifElse(blk('logic_operation', { OP: 'OR' }, { A: v(cmp('GT', ana(2), 50)), B: v(cmp('LT', ana(6), 10)) }), [led(true)], [led(false)]), 'Falls (Sound > 50) oder (Licht < 10): LED an, sonst aus.')],
  }),
};
