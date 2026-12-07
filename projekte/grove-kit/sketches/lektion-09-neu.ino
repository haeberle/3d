#include <Wire.h>
#include "SPL07-003.h"

SPL07_003 spa06;   // SPA06-003 (Kit ab Oktober 2025)

void setup() {
  Serial.begin(9600);
  Wire.begin();
  if (!spa06.begin(SPL07_ADDR_DEF, &Wire)) {
    Serial.println("Sensor nicht gefunden!");
  }
  spa06.setPressureConfig(SPL07_4HZ, SPL07_32SAMPLES);
  spa06.setTemperatureConfig(SPL07_4HZ, SPL07_1SAMPLE);
  spa06.setMode(SPL07_CONT_PRES_TEMP);
}

void loop() {
  float pressure = spa06.readPressure();     // in Pascal
  Serial.print("Temp: ");
  Serial.print(spa06.readTemperature());
  Serial.println(" C");
  Serial.print("Druck: ");
  Serial.print(pressure / 100.0);
  Serial.println(" hPa");
  Serial.print("Hoehe: ");
  Serial.print(spa06.calcAltitude());
  Serial.println(" m");
  delay(1000);
}
