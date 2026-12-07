// Projekt 2: Sound-Light-Schreibtischlampe
// Die Lampe geht an, wenn es laut ist ODER wenn es dunkel ist.

int soundPin = A2;   // Soundsensor
int lightPin = A6;   // Lichtsensor
int ledPin = 4;

void setup() {
  pinMode(ledPin, OUTPUT);
}

void loop() {
  int soundState = analogRead(soundPin);   // Lautstärke: 0 bis 1023
  int lightState = analogRead(lightPin);   // Helligkeit: 0 bis 1023
  // || bedeutet "oder": Es reicht, wenn eine der beiden Bedingungen stimmt
  if (soundState > 50 || lightState < 10) {
    digitalWrite(ledPin, HIGH);            // laut oder dunkel → Licht an
  } else {
    digitalWrite(ledPin, LOW);             // leise und hell → Licht aus
  }
}
