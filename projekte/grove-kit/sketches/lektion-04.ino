// Lektion 4: Buzzer-Lautstärke mit PWM
// Der Drehregler stellt ein, wie laut der Buzzer summt.

int BuzzerPin = 5;       // Buzzer an D5 – ein PWM-fähiger Pin (auf der Platine mit ~ markiert)
int Potentiometer = A0;  // Drehregler an A0

void setup() {
  pinMode(BuzzerPin, OUTPUT);
}

void loop() {
  int potentioValue = analogRead(Potentiometer);    // Drehregler lesen: 0 bis 1023
  int value = map(potentioValue, 0, 1023, 0, 255);  // map() rechnet um: aus 0–1023 wird 0–255
  analogWrite(BuzzerPin, value);                    // PWM: 0 = immer aus, 255 = immer an, dazwischen schnelles Ein/Aus
}
