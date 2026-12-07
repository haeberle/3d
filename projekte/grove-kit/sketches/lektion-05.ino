int sensorpin = A6;
int ledPin = 4;
int sensorValue = 0;
int outputValue = 0;

void setup() {
  pinMode(ledPin, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  sensorValue = analogRead(sensorpin);
  outputValue = map(sensorValue, 0, 1023, 0, 255);
  Serial.println(sensorValue);
  analogWrite(ledPin, outputValue);
  delay(30);
}
