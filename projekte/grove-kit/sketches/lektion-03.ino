// Lektion 3: Blinktempo mit dem Potentiometer
// Der Drehregler bestimmt, wie schnell die LED blinkt.

int rotaryPin = A0;    // Der Drehregler hängt am Analog-Eingang A0
int ledPin = 4;
int rotaryValue = 0;   // Hier landet der gemessene Wert (0 bis 1023)

void setup() {
  pinMode(ledPin, OUTPUT);
}

void loop() {
  rotaryValue = analogRead(rotaryPin); // Spannung am Drehregler messen: 0 (links) bis 1023 (rechts)
  digitalWrite(ledPin, HIGH);          // LED an
  delay(rotaryValue);                  // so viele Millisekunden warten, wie der Regler anzeigt
  digitalWrite(ledPin, LOW);           // LED aus
  delay(rotaryValue);                  // gleich lange warten → kleiner Wert = schnelles Blinken
}
