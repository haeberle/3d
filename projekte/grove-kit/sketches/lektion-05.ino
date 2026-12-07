// Lektion 5: Lichtsensor steuert die LED
// Je heller es ist, desto grösser der Messwert. Der Wert erscheint auch im Seriellen Monitor.

int sensorpin = A6;   // Lichtsensor an A6
int ledPin = 4;
int sensorValue = 0;  // gemessene Helligkeit (0 bis 1023)
int outputValue = 0;  // umgerechneter Wert für die LED (0 bis 255)

void setup() {
  pinMode(ledPin, OUTPUT);
  Serial.begin(9600);  // Verbindung zum Computer, damit wir die Messwerte sehen
}

void loop() {
  sensorValue = analogRead(sensorpin);              // Helligkeit messen
  outputValue = map(sensorValue, 0, 1023, 0, 255);  // auf 0–255 umrechnen
  Serial.println(sensorValue);                      // Messwert an den Computer schicken
  analogWrite(ledPin, outputValue);                 // D4 kann kein PWM: unter 128 aus, ab 128 an
  delay(30);                                        // kurz warten, damit der Monitor nicht überläuft
}
