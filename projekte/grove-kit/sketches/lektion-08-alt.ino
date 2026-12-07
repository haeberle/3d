// Lektion 8: Temperatur und Luftfeuchte (Kit bis Oktober 2025: Sensor DHT11 an D3)
// Misst jede Sekunde und zeigt beide Werte auf dem Display.

#include "DHT.h"        // Bibliothek für den Temperatur- und Feuchtesensor
#include <U8x8lib.h>    // Bibliothek für das Display

#define DHTPIN 3        // #define gibt einer Zahl einen Namen: Der Sensor hängt an D3
#define DHTTYPE DHT11   // Sensortyp
DHT dht(DHTPIN, DHTTYPE);                                // Sensor-Objekt anlegen
U8X8_SSD1306_128X64_NONAME_HW_I2C u8x8(U8X8_PIN_NONE);   // Display-Objekt anlegen

void setup() {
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
  delay(1000);                         // der Sensor misst höchstens einmal pro Sekunde
}
