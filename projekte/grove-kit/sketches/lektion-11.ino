int buzzerPin = 5;
int ledPin = 4;

int melodie[] = {262, 294, 330, 349, 392, 440, 494, 523};
int dauer[]   = {250, 250, 250, 250, 250, 250, 250, 500};

void setup() {
  pinMode(buzzerPin, OUTPUT);
  pinMode(ledPin, OUTPUT);
}

void loop() {
  for (int i = 0; i < 8; i++) {
    digitalWrite(ledPin, HIGH);
    tone(buzzerPin, melodie[i], dauer[i]);
    delay(dauer[i] / 2);
    digitalWrite(ledPin, LOW);
    delay(dauer[i] / 2 + 50);
  }
  noTone(buzzerPin);
  delay(1000);
}
