# Grove Beginner Kit – Firmware bauen und testen

Werkzeuge für `projekte/grove-kit/firmware/`. Der Ordner beginnt mit `_` und wird von GitHub Pages nicht veröffentlicht.

## Was gebaut wird

- `sketches/lektion-*.ino` (im Projektordner) → `firmware/lektion-*.hex` – je eine fertige Firmware pro Lektion, für Lektion 8 und 9 in den Varianten `alt` (DHT11, BMP280) und `neu` (DHT20, SPA06-003).
- `firmware/src/grove-block.ino` → `firmware/grove-block.hex` – die Grove-Block-Firmware (Interpreter für Block-Programme).
- `firmware/src/original/*.ino` → Original-Demo von Seeed, falls vorhanden.
- `firmware/manifest.json` – Grösse, RAM und SHA-256 jeder Datei.

## Einrichten (Linux oder WSL)

```sh
sudo apt install gcc-avr avr-libc binutils-avr
cd _quellen/grove-kit
git clone --depth 1 https://github.com/arduino/ArduinoCore-avr core
mkdir libs && cd libs
git clone --depth 1 https://github.com/olikraus/U8g2_Arduino
git clone --depth 1 https://github.com/Seeed-Studio/Grove_Temperature_And_Humidity_Sensor
git clone --depth 1 https://github.com/Seeed-Studio/Grove_BMP280
git clone --depth 1 https://github.com/Seeed-Studio/Seeed_Arduino_SPA06
git clone --depth 1 https://github.com/Seeed-Studio/Seeed_Arduino_LIS3DHTR
cd ..
python3 build_all.py          # schreibt nach ../../projekte/grove-kit/firmware/
```

`core/`, `libs/` und `cache/` gehören nicht ins Repository.

`build.py` macht, was die Arduino IDE mit Board „Arduino Uno“ tut: Sketch zu C++ (Arduino.h und Prototypen), Kern und Bibliotheken als Archiv, `-Os -flto`, `--gc-sections`, Intel-HEX ohne EEPROM. Die Bibliotheken werden aus den `#include`-Zeilen erkannt.

## Testen ohne Board (simavr)

```sh
sudo apt install simavr libsimavr-dev libelf-dev
gcc -O2 -o sim/harness sim/harness.c -lsimavr -lelf
mkdir -p /tmp/elf && KEEP_ELF=/tmp/elf python3 build_all.py
cd sim && node all.mjs        # übersetzt alle Block-Lektionen zu l<N>.bin
./harness /tmp/elf/grove-block.elf l6.bin 1.5 300 2500 1500   # ELF, Eingabe, Sekunden, Sendezeitpunkt ms, A0/A2/A6 in mV
./harness /tmp/elf/lektion-01.elf /dev/null 3                 # zeigt die Wechsel an D4 mit Zeitstempel
```

Der Simulator rechnet mit 3,3 V Referenz – 1000 mV ergeben dort 310, auf dem Board (5 V) 205.

## Protokoll der Block-Firmware (115200 Baud)

Rahmen vom Computer: `0xA5 <Befehl> <Länge lo> <Länge hi> <Nutzdaten> <CRC-8, Polynom 0x07>`

| Befehl | Wirkung | Antwort |
|---|---|---|
| `I` | Info und Sensorerkennung | `#GBK 1.0 dht=<11/20> baro=<bmp280/spa06/-> acc=<18/19/->`, `#PROG <Länge>` |
| `W` | Programm speichern und starten | `#OK <Länge>` oder `#ERR crc/size/timeout` |
| `S` / `R` | Stopp / Neustart | `#STOP` / `#RUN` |

Nach dem Reset meldet sich die Firmware mit `#GBK 1.0 bereit`. Zeilen ohne `#` sind Ausgaben des Block-Programms. Die Opcodes stehen in `projekte/grove-kit/js/compiler.js` (`OP`) und in der Firmware (`enum`) – beide müssen gleich bleiben.

## Original-Demo von Seeed

`GroveBeginnerKitFirmwareFINAL.zip` von Seeed entpacken, dann:

```sh
python3 build_original.py /pfad/zu/Grove_Starter_Kit   # schreibt original-alt.hex und original-neu.hex, ergänzt manifest.json
```

Die Sensorwahl steht im Sketch als `#define` (`TEMP_HUMID_SENSOR_TYPE`, `PRESSURE_SENSOR_TYPE`); gebaut werden beide Fassungen. Bibliotheken kommen aus dem ZIP – ausser DHT: Die Fassung im ZIP (1.0.0) kennt `DHT20` nicht, die Sketch-Variante für das neue Kit kompiliert damit auch in der Arduino IDE nicht. Deshalb die aktuelle Seeed-Bibliothek aus `libs/` (2.0.2).

## Kompilieren über den Codecraft Assistant

`projekte/grove-kit/js/codecraft.js` spricht mit dem Codecraft Assistant von Seeed auf dem PC des Nutzers: socket.io 2.x an `http://localhost:62377`, Pfad `/codecraft/scoketio/main`, Nachrichten `scan` → `device-scan` und `compile` (`compiler: 'arduino'`, `type: 'arduino-uno'`) → `compile-resp`. Abgeleitet aus dem quelloffenen Codecraft (github.com/Seeed-Studio/CodeCraft, `vm/src/io/communicate/`); nicht offiziell dokumentiert. Getestet gegen eine Nachbildung des Servers, nicht gegen den echten Assistant.
