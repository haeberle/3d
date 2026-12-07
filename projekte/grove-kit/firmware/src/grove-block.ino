// Grove-Block-Firmware für das Grove Beginner Kit for Arduino (Seeeduino Lotus, ATmega328P)
// https://3d.eberle.cc/projekte/grove-kit/
//
// Ein kleiner Interpreter: Die Website übersetzt ein Block-Programm in Bytecode und schickt es
// über USB (115200 Baud). Die Firmware speichert es im EEPROM und führt es aus – auch nach dem
// Aus- und Einstecken. Ein neues Programm kann jederzeit übertragen werden.
//
// Rahmen vom Computer:  0xA5 <Befehl> <Länge lo> <Länge hi> <Nutzdaten …> <CRC-8 über Nutzdaten>
//   'I'  Info         → "#GBK <Version> dht=<11|20|-> baro=<bmp280|spa06|-> acc=<18|19|->"
//   'W'  Programm     → speichern, "#OK <Länge>", dann neu starten
//   'S'  Stopp        → "#STOP"      'R' Start → "#RUN"
// Ausgaben des Programms (Block „schreibe …“) sind normale Textzeilen ohne '#'.

#include <Wire.h>
#include <EEPROM.h>
#include <U8x8lib.h>
#include "DHT.h"
#include "Seeed_BMP280.h"
#include "SPL07-003.h"
#include "LIS3DHTR.h"

#define GBK_VERSION "1.0"
#define PROG_MAX 512            // EEPROM: 6 Byte Kopf + Programm (RAM ist mit 2 KB knapp)
#define STACK_N 16
#define VARS_N 26

// ---------- Opcodes (identisch mit js/blocks.js) ----------
enum : uint8_t {
  OP_HALT = 0x00, OP_PUSH = 0x01, OP_PUSHB = 0x02, OP_LOAD = 0x03, OP_STORE = 0x04, OP_JMP = 0x05, OP_JZ = 0x06, OP_POP = 0x07,
  OP_ADD = 0x10, OP_SUB, OP_MUL, OP_DIV, OP_MOD, OP_NEG,
  OP_LT = 0x18, OP_GT, OP_LE, OP_GE, OP_EQ, OP_NE, OP_AND, OP_OR, OP_NOT,
  OP_MAP = 0x21, OP_RANDOM, OP_MILLIS, OP_ABS, OP_CONSTRAIN, OP_ROUND,
  OP_DWRITE = 0x30, OP_AWRITE, OP_DREAD, OP_AREAD, OP_DELAY, OP_TONE, OP_NOTONE,
  OP_PRINTN = 0x40, OP_PRINTS,
  OP_OCLEAR = 0x48, OP_OCURSOR, OP_OPRINTN, OP_OPRINTS,
  OP_TEMP = 0x50, OP_HUMI, OP_PRESS, OP_ALT, OP_ACCX, OP_ACCY, OP_ACCZ
};

U8X8_SSD1306_128X64_NONAME_HW_I2C u8x8(U8X8_PIN_NONE);
DHT dht11(3, DHT11);
DHT dht20(DHT20);
BMP280 bmp280;
SPL07_003 spa06;
LIS3DHTR<TwoWire> lis;

uint8_t prog[PROG_MAX];
uint16_t progLen = 0;
uint16_t pc = 0;
float st[STACK_N];
uint8_t sp = 0;
float vars[VARS_N];
bool running = false;

// Sensoren werden beim ersten Gebrauch erkannt (alte und neue Kit-Version).
int8_t dhtType = 0;    // 0 unbekannt, 11, 20, -1 keiner
int8_t baroType = 0;   // 0 unbekannt, 1 BMP280, 2 SPA06, -1 keiner
int8_t accAddr = 0;    // 0 unbekannt, 0x18/0x19, -1 keiner
bool oledOn = false;
uint8_t outMask = 0;   // benutzte Ausgänge, zum Abschalten bei Stopp

// ---------- Hilfen ----------
uint8_t crc8(const uint8_t *d, uint16_t n) {
  uint8_t c = 0;
  while (n--) { c ^= *d++; for (uint8_t i = 0; i < 8; i++) c = (c & 0x80) ? (c << 1) ^ 0x07 : c << 1; }
  return c;
}
bool i2cPresent(uint8_t a) { Wire.beginTransmission(a); return Wire.endTransmission() == 0; }
uint8_t i2cReg(uint8_t a, uint8_t r) {
  Wire.beginTransmission(a); Wire.write(r); if (Wire.endTransmission(false)) return 0xFF;
  Wire.requestFrom(a, (uint8_t)1); return Wire.available() ? Wire.read() : 0xFF;
}

void detectDht() {
  if (dhtType) return;
  if (i2cPresent(0x38)) { dht20.begin(); dhtType = 20; }
  else { dht11.begin(); dhtType = 11; }
}
void detectBaro() {
  if (baroType) return;
  baroType = -1;
  for (uint8_t a = 0x77; a >= 0x76; a--) {
    if (!i2cPresent(a)) continue;
    if (i2cReg(a, 0xD0) == 0x58 && bmp280.init(a)) { baroType = 1; return; }
    if (spa06.begin(a, &Wire)) {
      spa06.setPressureConfig(SPL07_4HZ, SPL07_32SAMPLES);
      spa06.setTemperatureConfig(SPL07_4HZ, SPL07_1SAMPLE);
      spa06.setMode(SPL07_CONT_PRES_TEMP);
      baroType = 2; return;
    }
  }
}
void detectAcc() {
  if (accAddr) return;
  accAddr = -1;
  for (uint8_t a = 0x19; a >= 0x18; a--) if (i2cPresent(a)) { lis.begin(Wire, a); delay(50); lis.setOutputDataRate(LIS3DHTR_DATARATE_50HZ); accAddr = a; return; }
}
void oled() {
  if (oledOn) return;
  u8x8.begin(); u8x8.setFlipMode(1); u8x8.setFont(u8x8_font_chroma48medium8_r); u8x8.clear();
  oledOn = true;
}

float readTemp() { detectDht(); return dhtType == 20 ? dht20.readTemperature() : dht11.readTemperature(); }
float readHumi() { detectDht(); return dhtType == 20 ? dht20.readHumidity() : dht11.readHumidity(); }
float readPress() {  // hPa
  detectBaro();
  if (baroType == 1) return bmp280.getPressure() / 100.0;
  if (baroType == 2) return spa06.readPressure() / 100.0;
  return NAN;
}
float readAcc(uint8_t axis) {
  detectAcc();
  if (accAddr < 0) return NAN;
  return axis == 0 ? lis.getAccelerationX() : axis == 1 ? lis.getAccelerationY() : lis.getAccelerationZ();
}

// ---------- Programm laden und speichern ----------
bool loadEeprom() {
  if (EEPROM.read(0) != 'G' || EEPROM.read(1) != 'B') return false;
  uint16_t n = EEPROM.read(2) | (EEPROM.read(3) << 8);
  if (n == 0 || n > PROG_MAX) return false;
  for (uint16_t i = 0; i < n; i++) prog[i] = EEPROM.read(6 + i);
  if (crc8(prog, n) != EEPROM.read(4)) return false;
  progLen = n;
  return true;
}
void saveEeprom() {
  EEPROM.update(0, 'G'); EEPROM.update(1, 'B');
  EEPROM.update(2, progLen & 0xFF); EEPROM.update(3, progLen >> 8);
  EEPROM.update(4, crc8(prog, progLen)); EEPROM.update(5, 0);
  for (uint16_t i = 0; i < progLen; i++) EEPROM.update(6 + i, prog[i]);
}

void stopOutputs() {
  noTone(5);
  for (uint8_t p = 2; p < 8; p++) if (outMask & (1 << p)) { analogWrite(p, 0); digitalWrite(p, LOW); }
}
void restart() {
  stopOutputs();
  pc = 0; sp = 0; outMask = 0;
  for (uint8_t i = 0; i < VARS_N; i++) vars[i] = 0;
  if (oledOn) u8x8.clear();
  running = progLen > 0;
}

// ---------- Befehle vom Computer ----------
int readByteTimeout() {
  unsigned long t = millis();
  while (!Serial.available()) if (millis() - t > 500) return -1;
  return Serial.read();
}
void sendInfo() {
  detectDht(); detectBaro(); detectAcc();
  Serial.print(F("#GBK " GBK_VERSION " dht="));
  Serial.print(dhtType > 0 ? dhtType : 0);
  Serial.print(F(" baro="));
  Serial.print(baroType == 1 ? F("bmp280") : baroType == 2 ? F("spa06") : F("-"));
  Serial.print(F(" acc="));
  if (accAddr > 0) Serial.println(accAddr, HEX); else Serial.println('-');
  Serial.print(F("#PROG ")); Serial.println(progLen);
}
// Bearbeitet Befehle vom Computer. true, wenn sich der Programmzustand geändert hat.
bool pollHost() {
  while (Serial.available()) {
    if (Serial.read() != 0xA5) continue;
    int cmd = readByteTimeout(), lo = readByteTimeout(), hi = readByteTimeout();
    if (cmd < 0 || lo < 0 || hi < 0) { Serial.println(F("#ERR timeout")); return false; }
    uint16_t n = lo | (hi << 8);
    if (cmd == 'W') {
      if (n == 0 || n > PROG_MAX) { Serial.println(F("#ERR size")); return false; }
      // Direkt in den Programmspeicher lesen; bei einem Fehler das gespeicherte Programm wiederherstellen.
      running = false; stopOutputs();
      bool ok = true;
      for (uint16_t i = 0; i < n && ok; i++) { int b = readByteTimeout(); if (b < 0) ok = false; else prog[i] = b; }
      int c = ok ? readByteTimeout() : -1;
      if (!ok || c < 0 || (uint8_t)c != crc8(prog, n)) {
        Serial.println(ok ? F("#ERR crc") : F("#ERR timeout"));
        progLen = 0; if (loadEeprom()) restart();
        return true;
      }
      progLen = n; saveEeprom();
      Serial.print(F("#OK ")); Serial.println(n);
      restart();
      return true;
    }
    for (uint16_t i = 0; i <= n; i++) readByteTimeout();  // Nutzdaten + CRC überspringen
    if (cmd == 'I') sendInfo();
    else if (cmd == 'S') { running = false; stopOutputs(); Serial.println(F("#STOP")); return true; }
    else if (cmd == 'R') { restart(); Serial.println(F("#RUN")); return true; }
  }
  return false;
}

// ---------- Interpreter ----------
inline void push(float v) { if (sp < STACK_N) st[sp++] = v; }
inline float pop() { return sp ? st[--sp] : 0; }
inline uint8_t fetch() { return pc < progLen ? prog[pc++] : OP_HALT; }
uint16_t fetch16() { uint16_t a = fetch(); return a | (fetch() << 8); }

void outPin(uint8_t p) { if (p < 8) outMask |= 1 << p; pinMode(p, OUTPUT); }

// Wartet ms Millisekunden und schaut dabei nach neuen Befehlen.
bool waitMs(unsigned long ms) {
  unsigned long t = millis();
  while (millis() - t < ms) { if (pollHost()) return true; }
  return false;
}

void printNum(Print &out, float v, uint8_t dec) {
  if (isnan(v)) { out.print(F("--")); return; }
  if (dec == 0) out.print((long)lround(v)); else out.print(v, dec);
}

// Führt einen Befehl aus. false = Programm zu Ende (HALT oder Fehler).
bool step() {
  uint8_t op = fetch();
  float a, b;
  switch (op) {
    case OP_HALT: return false;
    case OP_PUSH: { union { uint8_t b[4]; float f; } u; for (uint8_t i = 0; i < 4; i++) u.b[i] = fetch(); push(u.f); break; }
    case OP_PUSHB: push((int8_t)fetch()); break;
    case OP_LOAD: { uint8_t i = fetch(); push(i < VARS_N ? vars[i] : 0); break; }
    case OP_STORE: { uint8_t i = fetch(); a = pop(); if (i < VARS_N) vars[i] = a; break; }
    case OP_JMP: pc = fetch16(); pollHost(); break;  // ein neues Programm setzt pc selbst zurück
    case OP_JZ: { uint16_t t = fetch16(); if (pop() == 0) pc = t; break; }
    case OP_POP: pop(); break;
    case OP_ADD: b = pop(); a = pop(); push(a + b); break;
    case OP_SUB: b = pop(); a = pop(); push(a - b); break;
    case OP_MUL: b = pop(); a = pop(); push(a * b); break;
    case OP_DIV: b = pop(); a = pop(); push(b == 0 ? 0 : a / b); break;
    case OP_MOD: b = pop(); a = pop(); push(b == 0 ? 0 : fmod(a, b)); break;
    case OP_NEG: push(-pop()); break;
    case OP_LT: b = pop(); a = pop(); push(a < b); break;
    case OP_GT: b = pop(); a = pop(); push(a > b); break;
    case OP_LE: b = pop(); a = pop(); push(a <= b); break;
    case OP_GE: b = pop(); a = pop(); push(a >= b); break;
    case OP_EQ: b = pop(); a = pop(); push(a == b); break;
    case OP_NE: b = pop(); a = pop(); push(a != b); break;
    case OP_AND: b = pop(); a = pop(); push(a != 0 && b != 0); break;
    case OP_OR: b = pop(); a = pop(); push(a != 0 || b != 0); break;
    case OP_NOT: push(pop() == 0); break;
    case OP_MAP: { float oh = pop(), ol = pop(), ih = pop(), il = pop(), x = pop(); push(ih == il ? ol : (long)((x - il) * (oh - ol) / (ih - il) + ol)); break; }
    case OP_RANDOM: b = pop(); a = pop(); push(random((long)a, (long)b + 1)); break;
    case OP_MILLIS: push(millis()); break;
    case OP_ABS: push(fabs(pop())); break;
    case OP_CONSTRAIN: { float hi = pop(), lo = pop(), x = pop(); push(x < lo ? lo : x > hi ? hi : x); break; }
    case OP_ROUND: push(lround(pop())); break;
    case OP_DWRITE: b = pop(); a = pop(); outPin(a); digitalWrite(a, b != 0 ? HIGH : LOW); break;
    case OP_AWRITE: b = pop(); a = pop(); outPin(a); analogWrite(a, constrain((int)b, 0, 255)); break;
    case OP_DREAD: a = pop(); pinMode(a, INPUT); push(digitalRead(a)); break;
    case OP_AREAD: push(analogRead((uint8_t)pop())); break;
    case OP_DELAY: { float ms = pop(); waitMs(ms > 0 ? (unsigned long)ms : 0); break; }  // kein max(): Makro wertet pop() doppelt aus
    case OP_TONE: { float d = pop(), f = pop(); a = pop(); outPin(a); if (f <= 0) noTone(a); else if (d > 0) tone(a, f, d); else tone(a, f); break; }
    case OP_NOTONE: noTone(pop()); break;
    case OP_PRINTN: { uint8_t fl = fetch(); printNum(Serial, pop(), (fl >> 1) & 7); if (fl & 1) Serial.println(); break; }
    case OP_PRINTS: { uint8_t fl = fetch(), n = fetch(); for (uint8_t i = 0; i < n; i++) { char c = fetch(); if (c != '#' || i) Serial.write(c); else Serial.write(' '); } if (fl & 1) Serial.println(); break; }
    case OP_OCLEAR: oled(); u8x8.clear(); break;
    case OP_OCURSOR: b = pop(); a = pop(); oled(); u8x8.setCursor(constrain((int)a, 0, 15), constrain((int)b, 0, 7)); break;
    case OP_OPRINTN: { uint8_t fl = fetch(); oled(); printNum(u8x8, pop(), (fl >> 1) & 7); break; }
    case OP_OPRINTS: { uint8_t n = fetch(); oled(); for (uint8_t i = 0; i < n; i++) u8x8.write(fetch()); break; }
    case OP_TEMP: push(readTemp()); break;
    case OP_HUMI: push(readHumi()); break;
    case OP_PRESS: push(readPress()); break;
    case OP_ALT: { float p = readPress(); push(isnan(p) ? NAN : 44330.0 * (1.0 - pow(p / 1013.25, 0.1903))); break; }
    case OP_ACCX: push(readAcc(0)); break;
    case OP_ACCY: push(readAcc(1)); break;
    case OP_ACCZ: push(readAcc(2)); break;
    default:
      Serial.print(F("#ERR op ")); Serial.println(op, HEX);
      return false;
  }
  return true;
}

void setup() {
  Serial.begin(115200);
  Wire.begin();
  randomSeed(analogRead(7));
  Serial.println(F("#GBK " GBK_VERSION " bereit"));
  if (loadEeprom()) restart();
  else Serial.println(F("#PROG 0"));
}

void loop() {
  if (!running) { pollHost(); return; }
  if (!step()) { running = false; Serial.println(F("#END")); }
}
