// Projekt 1: Musik-Rhythmus-Lampe
// Der Buzzer spielt eine Tonleiter, die LED blinkt im Takt.

int buzzerPin = 5;
int ledPin = 4;

// Arrays: Listen von Zahlen. melodie[0] ist die erste Zahl (262), melodie[7] die letzte (523).
int melodie[] = {262, 294, 330, 349, 392, 440, 494, 523};  // Tonhöhen in Hertz: C D E F G A H C
int dauer[]   = {250, 250, 250, 250, 250, 250, 250, 500};  // Länge jedes Tons in Millisekunden

void setup() {
  pinMode(buzzerPin, OUTPUT);
  pinMode(ledPin, OUTPUT);
}

void loop() {
  // for-Schleife: i zählt von 0 bis 7 – einmal für jeden Ton
  for (int i = 0; i < 8; i++) {
    digitalWrite(ledPin, HIGH);             // LED an
    tone(buzzerPin, melodie[i], dauer[i]);  // Ton Nummer i spielen (Tonhöhe, Länge)
    delay(dauer[i] / 2);                    // halbe Tonlänge warten
    digitalWrite(ledPin, LOW);              // LED aus
    delay(dauer[i] / 2 + 50);               // Rest des Tons + 50 ms Pause
  }
  noTone(buzzerPin);   // Buzzer sicher ausschalten
  delay(1000);         // 1 Sekunde Pause, dann von vorne
}
