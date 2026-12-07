// Lektion 9: Luftdruck und Höhe (Kit bis Oktober 2025: Sensor BMP280)
// Misst den Luftdruck und schätzt daraus die Höhe über Meer. Ausgabe im Seriellen Monitor (9600 Baud).

#include "Seeed_BMP280.h"  // Bibliothek für den Luftdrucksensor
#include <Wire.h>          // I²C-Bus

BMP280 bmp280;             // Sensor-Objekt anlegen

void setup() {
  Serial.begin(9600);
  if (!bmp280.init()) {    // init() startet den Sensor; das ! bedeutet "nicht" → falls das Starten scheitert …
    Serial.println("Sensor nicht gefunden!");
  }
}

void loop() {
  float pressure = bmp280.getPressure();     // Luftdruck in Pascal (100 Pascal = 1 Hektopascal)
  Serial.print("Temp: ");                    // print() ohne "ln": kein Zeilenumbruch, es geht in derselben Zeile weiter
  Serial.print(bmp280.getTemperature());     // der Sensor misst nebenbei auch die Temperatur
  Serial.println(" C");
  Serial.print("Druck: ");
  Serial.print(pressure / 100.0);            // in Hektopascal umrechnen (Wetterbericht-Einheit)
  Serial.println(" hPa");
  Serial.print("Hoehe: ");
  Serial.print(bmp280.calcAltitude(pressure)); // Höhe aus dem Druck berechnen (Schätzung)
  Serial.println(" m");
  delay(1000);
}
