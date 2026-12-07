// Lektion 8: Temperatur und Luftfeuchte (Kit ab Oktober 2025: Sensor DHT20 am I²C-Bus)
// Misst jede Sekunde und zeigt beide Werte auf dem Display.

#include <Wire.h>       // I²C-Bus: zwei Leitungen, über die mehrere Sensoren mit dem Board sprechen
#include "DHT.h"        // Bibliothek für den Temperatur- und Feuchtesensor
#include <U8x8lib.h>    // Bibliothek für das Display

DHT dht(DHT20);         // Sensor-Objekt: DHT20 braucht keinen Pin, er hängt am I²C-Bus
U8X8_SSD1306_128X64_NONAME_HW_I2C u8x8(U8X8_PIN_NONE);   // Display-Objekt anlegen

void setup() {
  Wire.begin();         // I²C-Bus starten
  dht.begin();          // Sensor starten
  u8x8.begin();         // Display starten
  u8x8.setFlipMode(1);
  u8x8.setFont(u8x8_font_chroma48medium8_r);
}

void loop() {
  float temp = dht.readTemperature();  // float = Kommazahl, z. B. 22.40 (Grad Celsius)
  float humi = dht.readHumidity();     // relative Luftfeuchte in Prozent
  u8x8.setCursor(0, 0);
  u8x8.print("Temp: ");
  u8x8.print(temp);                    // Zahl aufs Display schreiben
  u8x8.print("C");
  u8x8.setCursor(0, 2);
  u8x8.print("Feuchte: ");
  u8x8.print(humi);
  u8x8.print("%");
  delay(1000);
}
