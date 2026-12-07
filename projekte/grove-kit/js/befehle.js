// Erklärungen für Einsteiger: Welche Befehle kommen im Sketch vor, und was tun sie?
// Reihenfolge = Reihenfolge der Anzeige. Erkannt wird über das Muster (re) im Code.

export const BEFEHLE = [
  { name: 'setup()', re: /void\s+setup\s*\(/, text: 'Läuft genau einmal, gleich nach dem Einschalten oder Hochladen. Hier wird alles vorbereitet: Pins einstellen, Sensoren starten.' },
  { name: 'loop()', re: /void\s+loop\s*\(/, text: 'Läuft danach endlos immer wieder von vorne. Hier steht, was das Board dauernd tun soll.' },
  { name: '#include', re: /#include/, text: 'Bindet eine Bibliothek ein: fertigen Code von anderen, z. B. für das Display oder einen Sensor. Fehlt sie, über „Bibliotheken verwalten“ installieren.' },
  { name: '#define', re: /#define/, text: 'Gibt einem Wert einen Namen, z. B. „DHTPIN“ für 3. Der Name wird vor dem Kompilieren durch den Wert ersetzt.' },
  { name: 'int', re: /\bint\s+\w/, text: 'Legt eine Variable für ganze Zahlen an (ohne Komma), z. B. eine Pin-Nummer oder einen Messwert von 0 bis 1023.' },
  { name: 'float', re: /\bfloat\s+\w/, text: 'Legt eine Variable für Kommazahlen an, z. B. 22.4 Grad. Achtung: In Arduino-Code steht ein Punkt statt Komma.' },
  { name: 'const', re: /\bconst\s+\w/, text: 'Macht aus einer Variable eine Konstante: Ihr Wert darf sich später nicht mehr ändern.' },
  { name: 'Array [ ]', re: /\w+\[\]\s*=/, text: 'Eine Liste von Werten unter einem Namen. melodie[0] ist der erste Eintrag, melodie[1] der zweite – gezählt wird ab 0.' },
  { name: 'pinMode()', re: /pinMode\s*\(/, text: 'Stellt einen Pin ein: OUTPUT = das Board gibt Strom aus (LED, Buzzer), INPUT = das Board misst (Taster).' },
  { name: 'digitalWrite()', re: /digitalWrite\s*\(/, text: 'Schaltet einen Ausgang: HIGH = 5 Volt (an), LOW = 0 Volt (aus).' },
  { name: 'digitalRead()', re: /digitalRead\s*\(/, text: 'Liest einen Eingang: HIGH, wenn Spannung anliegt (Taster gedrückt), sonst LOW.' },
  { name: 'analogRead()', re: /analogRead\s*\(/, text: 'Misst eine Spannung an einem A-Pin und liefert 0 bis 1023. Damit liest man Drehregler, Licht- und Soundsensor.' },
  { name: 'analogWrite()', re: /analogWrite\s*\(/, text: 'PWM: Schaltet einen Pin sehr schnell an und aus. 0 = aus, 255 = voll an, dazwischen „teilweise an“. Funktioniert nur an PWM-Pins (D3, D5, D6, D9, D10, D11).' },
  { name: 'delay()', re: /delay\s*\(/, text: 'Wartet die angegebene Zeit in Millisekunden. 1000 = 1 Sekunde. Währenddessen macht das Board nichts anderes.' },
  { name: 'map()', re: /\bmap\s*\(/, text: 'Rechnet einen Wert von einem Bereich in einen anderen um, wie ein Dreisatz: map(512, 0, 1023, 0, 255) ergibt 127.' },
  { name: 'constrain()', re: /constrain\s*\(/, text: 'Hält einen Wert zwischen einem Minimum und einem Maximum.' },
  { name: 'random()', re: /random\s*\(/, text: 'Liefert eine Zufallszahl. random(1, 7) ergibt 1 bis 6 – wie ein Würfel.' },
  { name: 'millis()', re: /millis\s*\(/, text: 'Zeit seit dem Einschalten in Millisekunden. Damit lässt sich messen, wie lange etwas dauert.' },
  { name: 'tone() / noTone()', re: /\btone\s*\(|noTone\s*\(/, text: 'tone(Pin, Hertz, Millisekunden) spielt einen Ton auf dem Buzzer. Mehr Hertz = höherer Ton, 440 Hz ist das Kammerton-A. noTone() schaltet ihn aus.' },
  { name: 'if … else', re: /\bif\s*\(/, text: 'Eine Entscheidung: Stimmt die Bedingung in den Klammern, läuft der erste Teil, sonst der Teil nach else.' },
  { name: 'Vergleiche', re: /==|!=|<=|>=|\s<\s|\s>\s/, text: '== gleich, != ungleich, < kleiner, > grösser, <= kleiner oder gleich, >= grösser oder gleich. Achtung: = speichert einen Wert, == vergleicht.' },
  { name: '|| und &&', re: /\|\||&&/, text: '|| bedeutet „oder“: Es reicht, wenn eine Bedingung stimmt. && bedeutet „und“: Beide müssen stimmen.' },
  { name: 'for-Schleife', re: /\bfor\s*\(/, text: 'Wiederholt etwas mehrmals. for (int i = 0; i < 8; i++) zählt i von 0 bis 7 – also achtmal. i++ heisst „i um 1 erhöhen“.' },
  { name: 'while-Schleife', re: /\bwhile\s*\(/, text: 'Wiederholt etwas, solange die Bedingung stimmt.' },
  { name: 'Serial.begin()', re: /Serial\.begin\s*\(/, text: 'Startet die Verbindung über USB zum Computer. Die Zahl (Baudrate) muss im Seriellen Monitor gleich eingestellt sein.' },
  { name: 'Serial.print() / println()', re: /Serial\.print/, text: 'Schickt Text oder Zahlen an den Seriellen Monitor. println() beginnt danach eine neue Zeile, print() schreibt in derselben Zeile weiter.' },
  { name: 'Wire.begin()', re: /Wire\.begin\s*\(/, text: 'Startet den I²C-Bus: zwei Leitungen, über die Display und Sensoren mit dem Board sprechen. Jedes Gerät hat dort eine eigene Adresse.' },
  { name: 'u8x8 (Display)', re: /u8x8\./, text: 'Das OLED-Display. begin() schaltet es ein, setCursor(Spalte, Zeile) wählt die Position (16 × 8 Felder), print() schreibt, clear() löscht.' },
  { name: 'dht (Temperatur)', re: /\bdht\./, text: 'Der Temperatur- und Feuchtesensor. begin() startet ihn, readTemperature() liefert Grad Celsius, readHumidity() die Luftfeuchte in Prozent.' },
  { name: 'Luftdrucksensor', re: /bmp280\.|spa06\./, text: 'Misst den Luftdruck in Pascal (100 Pa = 1 hPa) und nebenbei die Temperatur. calcAltitude() schätzt daraus die Höhe über Meer.' },
  { name: 'LIS (Beschleunigung)', re: /LIS\./, text: 'Der Beschleunigungssensor. getAccelerationX/Y/Z() liefern die Beschleunigung in g pro Richtung.' },
  { name: '// Kommentar', re: /\/\//, text: 'Alles nach // ist ein Kommentar: eine Notiz für Menschen. Das Board ignoriert sie.' },
];

/** Liefert die Einträge, die im Code vorkommen. */
export function befehleIn(code) {
  const ohneKommentare = code.replace(/\/\/.*$/gm, '').replace(/"(?:[^"\\]|\\.)*"/g, '""');
  return BEFEHLE.filter((b) => (b.name === '// Kommentar' ? /\/\//.test(code) : b.re.test(ohneKommentare)));
}
