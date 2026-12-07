// Lektion 1: Blinken mit der LED
// Die LED an Pin D4 geht im Sekundentakt an und aus.

int ledPin = 4;                // Variable: Hier merken wir uns, an welchem Pin die LED hängt

void setup() {
  pinMode(ledPin, OUTPUT);     // Pin D4 ist ein Ausgang: Das Board gibt hier Strom aus
}

void loop() {
  digitalWrite(ledPin, HIGH);  // HIGH = 5 Volt an den Pin → LED leuchtet
  delay(1000);                 // 1 Sekunde warten
  digitalWrite(ledPin, LOW);   // LOW = 0 Volt → LED aus
  delay(1000);                 // 1 Sekunde warten, dann beginnt loop() von vorne
}
