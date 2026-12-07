// Lektion 2: Taster schaltet LED
// Solange der Taster gedrückt ist, leuchtet die LED.

const int buttonPin = 6;   // const = Konstante: Dieser Wert ändert sich nie
const int ledPin = 4;
int buttonState = 0;       // Hier speichern wir, ob der Taster gerade gedrückt ist

void setup() {
  pinMode(ledPin, OUTPUT);   // LED: Ausgang
  pinMode(buttonPin, INPUT); // Taster: Eingang – das Board misst hier, statt Strom auszugeben
}

void loop() {
  buttonState = digitalRead(buttonPin);  // Taster abfragen: HIGH = gedrückt, LOW = losgelassen
  if (buttonState == HIGH) {             // if = "falls": Ist der Taster gedrückt?
    digitalWrite(ledPin, HIGH);          //   ja   → LED an
  } else {                               // else = "sonst"
    digitalWrite(ledPin, LOW);           //   nein → LED aus
  }
}
