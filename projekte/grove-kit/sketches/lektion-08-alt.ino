#include "DHT.h"
#include <U8x8lib.h>

#define DHTPIN 3
#define DHTTYPE DHT11
DHT dht(DHTPIN, DHTTYPE);
U8X8_SSD1306_128X64_NONAME_HW_I2C u8x8(U8X8_PIN_NONE);

void setup() {
  dht.begin();
  u8x8.begin();
  u8x8.setFlipMode(1);
  u8x8.setFont(u8x8_font_chroma48medium8_r);
}

void loop() {
  float temp = dht.readTemperature();
  float humi = dht.readHumidity();
  u8x8.setCursor(0, 0);
  u8x8.print("Temp: ");
  u8x8.print(temp);
  u8x8.print("C");
  u8x8.setCursor(0, 2);
  u8x8.print("Feuchte: ");
  u8x8.print(humi);
  u8x8.print("%");
  delay(1000);
}
