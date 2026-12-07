int BuzzerPin = 5;
int Potentiometer = A0;

void setup() {
  pinMode(BuzzerPin, OUTPUT);
}

void loop() {
  int potentioValue = analogRead(Potentiometer);
  int value = map(potentioValue, 0, 1023, 0, 255);
  analogWrite(BuzzerPin, value);
}
