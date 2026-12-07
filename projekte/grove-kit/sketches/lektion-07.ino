// Lektion 7: Text auf dem OLED-Display
// Das Display hat 16 Spalten und 8 Zeilen für Buchstaben.

#include <U8x8lib.h>   // Bibliothek einbinden: fertiger Code, der das Display ansteuert

// Display-Objekt anlegen: Typ SSD1306 mit 128 × 64 Pixeln, angeschlossen über I²C
U8X8_SSD1306_128X64_NONAME_HW_I2C u8x8(U8X8_PIN_NONE);

void setup() {
  u8x8.begin();          // Display einschalten
  u8x8.setFlipMode(1);   // Bild um 180° drehen (0 = normal), passend zur Platine
  u8x8.setFont(u8x8_font_chroma48medium8_r);  // Schriftart wählen
}

void loop() {
  u8x8.setCursor(0, 0);       // Schreibposition: Spalte 0, Zeile 0 (oben links)
  u8x8.print("Hallo Welt!");  // Text schreiben
  u8x8.setCursor(0, 2);       // Spalte 0, Zeile 2
  u8x8.print("Grove Kit");
  delay(1000);
}
