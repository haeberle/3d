// Lektion 0: Hello, world
// Das Board schickt jede Sekunde einen Text über das USB-Kabel an den Computer.
// Anschauen: Werkzeuge → Serieller Monitor, unten rechts 9600 Baud einstellen.

// setup() läuft genau einmal, direkt nach dem Einschalten oder Hochladen.
void setup() {
  Serial.begin(9600);             // Verbindung zum Computer starten: 9600 Zeichen-Bits pro Sekunde
}

// loop() läuft danach immer wieder von vorne – so lange das Board Strom hat.
void loop() {
  Serial.println("hello, world"); // Text senden; "println" hängt einen Zeilenumbruch an
  delay(1000);                    // 1000 Millisekunden = 1 Sekunde warten
}
