int soundPin = A2;
int lightPin = A6;
int ledPin = 4;

void setup() {
  pinMode(ledPin, OUTPUT);
}

void loop() {
  int soundState = analogRead(soundPin);
  int lightState = analogRead(lightPin);
  if (soundState > 50 || lightState < 10) {
    digitalWrite(ledPin, HIGH);
  } else {
    digitalWrite(ledPin, LOW);
  }
}
