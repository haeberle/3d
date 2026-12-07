#include <U8x8lib.h>

U8X8_SSD1306_128X64_NONAME_HW_I2C u8x8(U8X8_PIN_NONE);

void setup() {
  u8x8.begin();
  u8x8.setFlipMode(1);   // 0 = normal, 1 = um 180° gedreht
  u8x8.setFont(u8x8_font_chroma48medium8_r);
}

void loop() {
  u8x8.setCursor(0, 0);
  u8x8.print("Hallo Welt!");
  u8x8.setCursor(0, 2);
  u8x8.print("Grove Kit");
  delay(1000);
}
