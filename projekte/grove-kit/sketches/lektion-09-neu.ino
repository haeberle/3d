// Lektion 9: Luftdruck und Höhe (Kit ab Oktober 2025: Sensor SPA06-003)
// Misst den Luftdruck und schätzt daraus die Höhe über Meer. Ausgabe im Seriellen Monitor (9600 Baud).

#include <Wire.h>          // I²C-Bus
#include "SPL07-003.h"     // Bibliothek für den Luftdrucksensor

SPL07_003 spa06;           // Sensor-Objekt anlegen

void setup() {
  Serial.begin(9600);
  Wire.begin();
  if (!spa06.begin(SPL07_ADDR_DEF, &Wire)) {   // Sensor an seiner Standard-Adresse starten; ! = "nicht"
    Serial.println("Sensor nicht gefunden!");
  }
  spa06.setPressureConfig(SPL07_4HZ, SPL07_32SAMPLES);   // Druck 4× pro Sekunde, Mittelwert aus 32 Messungen
  spa06.setTemperatureConfig(SPL07_4HZ, SPL07_1SAMPLE);  // Temperatur 4× pro Sekunde
  spa06.setMode(SPL07_CONT_PRES_TEMP);                   // dauernd messen
}

void loop() {
  float pressure = spa06.readPressure();     // Luftdruck in Pascal (100 Pascal = 1 Hektopascal)
  Serial.print("Temp: ");                    // print() ohne "ln": es geht in derselben Zeile weiter
  Serial.print(spa06.readTemperature());
  Serial.println(" C");
  Serial.print("Druck: ");
  Serial.print(pressure / 100.0);            // in Hektopascal umrechnen (Wetterbericht-Einheit)
  Serial.println(" hPa");
  Serial.print("Hoehe: ");
  Serial.print(spa06.calcAltitude());        // Höhe aus dem Druck berechnen (Schätzung)
  Serial.println(" m");
  delay(1000);
}
