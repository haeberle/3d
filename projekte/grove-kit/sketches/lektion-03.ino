int rotaryPin = A0;
int ledPin = 4;
int rotaryValue = 0;

void setup() {
  pinMode(ledPin, OUTPUT);
}

void loop() {
  rotaryValue = analogRead(rotaryPin);
  digitalWrite(ledPin, HIGH);
  delay(rotaryValue);
  digitalWrite(ledPin, LOW);
  delay(rotaryValue);
}
