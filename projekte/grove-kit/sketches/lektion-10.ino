// Lektion 10: Bewegung mit dem Beschleunigungssensor
// Zeigt im Seriellen Monitor (9600 Baud), wie stark das Board in X-, Y- und Z-Richtung beschleunigt wird.
// Flach auf dem Tisch: Z ≈ 1 g (die Erdanziehung), X und Y ≈ 0.

#include "LIS3DHTR.h"   // Bibliothek für den Beschleunigungssensor
#include <Wire.h>       // I²C-Bus

LIS3DHTR<TwoWire> LIS;  // Sensor-Objekt, das über den I²C-Bus (TwoWire) spricht

void setup() {
  Serial.begin(9600);
  LIS.begin(Wire, 0x19);  // Sensor starten; 0x19 ist seine Adresse am I²C-Bus
  delay(100);             // dem Sensor kurz Zeit zum Aufwachen geben
  LIS.setOutputDataRate(LIS3DHTR_DATARATE_50HZ);  // 50 Messungen pro Sekunde
}

void loop() {
  Serial.print("x: ");
  Serial.print(LIS.getAccelerationX());   // Beschleunigung nach links/rechts, in g
  Serial.print("  y: ");
  Serial.print(LIS.getAccelerationY());   // nach vorne/hinten
  Serial.print("  z: ");
  Serial.println(LIS.getAccelerationZ()); // nach oben/unten
  delay(500);
}
