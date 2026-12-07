#include "Seeed_BMP280.h"
#include <Wire.h>

BMP280 bmp280;

void setup() {
  Serial.begin(9600);
  if (!bmp280.init()) {
    Serial.println("Sensor nicht gefunden!");
  }
}

void loop() {
  float pressure = bmp280.getPressure();     // in Pascal
  Serial.print("Temp: ");
  Serial.print(bmp280.getTemperature());
  Serial.println(" C");
  Serial.print("Druck: ");
  Serial.print(pressure / 100.0);
  Serial.println(" hPa");
  Serial.print("Hoehe: ");
  Serial.print(bmp280.calcAltitude(pressure));
  Serial.println(" m");
  delay(1000);
}
