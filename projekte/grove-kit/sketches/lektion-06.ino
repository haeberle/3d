// Lektion 6: Geräuschgesteuertes Licht
// Wird es laut (z. B. Klatschen), leuchtet die LED kurz auf.
// Tipp: Werkzeuge → Serieller Plotter zeigt die Lautstärke als Kurve.

int soundPin = A2;   // Soundsensor an A2
int ledPin = 4;

void setup() {
  pinMode(ledPin, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  int soundState = analogRead(soundPin);  // Lautstärke messen: 0 (still) bis 1023 (sehr laut)
  Serial.println(soundState);             // Wert an den Computer schicken
  if (soundState > 200) {                 // Schwellwert: Ist es lauter als 200?
    digitalWrite(ledPin, HIGH);           //   ja → LED an …
    delay(100);                           //   … für mindestens 0,1 Sekunden
  } else {
    digitalWrite(ledPin, LOW);            //   nein → LED aus
  }
}
