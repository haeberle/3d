#include "LIS3DHTR.h"
#include <Wire.h>

LIS3DHTR<TwoWire> LIS;

void setup() {
  Serial.begin(9600);
  LIS.begin(Wire, 0x19);
  delay(100);
  LIS.setOutputDataRate(LIS3DHTR_DATARATE_50HZ);
}

void loop() {
  Serial.print("x: ");
  Serial.print(LIS.getAccelerationX());
  Serial.print("  y: ");
  Serial.print(LIS.getAccelerationY());
  Serial.print("  z: ");
  Serial.println(LIS.getAccelerationZ());
  delay(500);
}
