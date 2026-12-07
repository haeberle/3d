# Prompt: Grove Beginner Kit – interaktive Anleitung

Dieser Prompt beschreibt die Seite `projekte/grove-kit/` und hält die dabei getroffenen Entscheidungen fest.

## Auftrag

Erstelle aus dem deutschen Handbuch „Grove Beginner Kit for Arduino“ (Seeed Studio) und der Pin-Tabelle des Kits eine interaktive Bedienungsanleitung als neues Projekt auf eberle.cc (Repository `haeberle/3d`, lokal `C:\VS_Repos\3d_webseite\3d`). Berücksichtige Codecraft (https://ide.tinkergen.com/) als zweite Programmierumgebung neben der Arduino IDE. Das Design entspricht dem Bereich Projekte, insbesondere der EggBot-Bauanleitung.

## Inhalt

1. **Die Platine** – gezeichnete, klickbare Platine mit allen 10 Modulen und dem Seeeduino Lotus; Klick zeigt Pin, Schnittstelle, Beschreibung und Link zur Lektion.
2. **Einrichten** – Umschalter Arduino IDE / Codecraft, je 4 Schritte zum Abhaken (gespeichert in localStorage).
3. **Lektionen und Projekte** – Lektion 0 (Hello, world) bis 10 sowie 2 Projekte. Jede mit Ziel, markierten Modulen, Erklärung, Simulation im Browser und Sketch mit Kopier-Knopf. Fortschritt „erledigt“ in localStorage. Adresse `#lektion-N`.
4. **Pin-Belegung** – Tabelle aus der Kit-Dokumentation, Zeile führt zum Modul auf der Platine.
5. **Module heraustrennen** – zwei Schritte mit Sicherheitshinweis.
6. **Wenn etwas nicht klappt** – häufige Fehler.

## Entscheidungen

- Keine Bilder von Seeed übernommen; Platine und Abbildungen sind eigene SVG-Zeichnungen.
- Sketches für Lektion 7–10 und Projekt 1 fehlten im Handbuch und wurden ergänzt (U8x8, DHT, Seeed_BMP280, LIS3DHTR, tone()). Auf echter Hardware noch nicht getestet.
- Beschleunigungssensor: Kit-Tabelle nennt 0x63, die Seeed-Bibliothek verwendet 0x19 – beides angegeben.
- Kits ab Oktober 2025 können einen DHT20 (I²C) statt DHT11 haben – Hinweis in Pin-Tabelle und Lektion 8.
- Statisch, ohne externe Schriften oder CDNs; gemeinsame `sitenav` aus `/assets/site.css`, Farben und Bahnschrift wie im Bereich Projekte, Dunkelmodus über `prefers-color-scheme`.
- Eingebunden als Karte in `projekte/index.html` und in `sitemap.xml`.

## Erweiterung: Blöcke und Hochladen aus dem Browser

Auftrag: Jede Lektion auch als Codeblock (Blöcke) zeigen, umschaltbar zwischen Code und Blöcken, und direkt aus der Website aufs Board laden. Gibt es einen Compiler-Server, diesen verwenden, sonst eine Block-Firmware. Beide Kit-Versionen anbieten. Zuletzt die Original-Firmware von Seeed.

Entscheidungen:
- Kein öffentlicher Compiler-Server nutzbar (Arduino Cloud und Codecraft nur mit eigenem Login und eigener Oberfläche). Deshalb **Grove-Block-Firmware** (`firmware/src/grove-block.ino`): Bytecode-Interpreter, Programm bis 512 Byte im EEPROM, Protokoll 0xA5-Rahmen mit CRC-8 bei 115200 Baud. Erkennt DHT11/DHT20, BMP280/SPA06-003 und LIS3DHTR (0x18/0x19) selbst. Flash 25 262 B (78 %), RAM 1665 B.
- **Code-Ansicht** lädt `sketches/<id>.ino` und flasht die vorkompilierte `firmware/<id>.hex` (STK500/Optiboot über die vorhandenen EggBot-Module `projekte/eggbot/js/flash` und `serial`, mit Rücklesen).
- **Blöcke-Ansicht**: Blockly 12.5.1 (Apache-2.0) liegt in `vendor/blockly/`, wird erst beim Öffnen der Blöcke geladen. Eigene Grove-Blöcke (`js/blocks.js`), Lektionen als Blöcke (`js/lektionen-bloecke.js`), Übersetzer Blöcke → Bytecode + Arduino-Code (`js/compiler.js`, ohne Blockly testbar). Änderungen je Lektion in localStorage, zurücksetzbar.
- **Kit-Version** umschaltbar (bis/ab Oktober 2025): betrifft Sketch und HEX von Lektion 8 (DHT11/DHT20) und 9 (BMP280/SPA06-003).
- Build ohne arduino-cli: avr-gcc 7.3 + ArduinoCore-avr + Bibliotheken aus GitHub, wie die IDE (Archive, LTO, gc-sections). Werkzeuge und Simulator-Tests in `_quellen/grove-kit/` (README).
- Getestet: alle Lektion-HEX und alle Block-Lektionen im Simulator simavr (Timing, Schwellwerte, Schleifen, fehlende I²C-Sensoren), Upload-Ablauf mit nachgebautem Board, Seite in Chromium hell/dunkel/Handy. **Nicht** getestet: echtes Board über USB.

## Erweiterung: Kompilieren über Codecraft, Original-Firmware

Auftrag: Geänderte Blöcke sollen echten Code ergeben – wenn möglich über Codecraft (ide.tinkergen.com) kompilieren. Original-Firmware von Seeed einbinden (ZIP vom Nutzer).

Entscheidungen:
- Codecraft kompiliert über den lokalen **Codecraft Assistant** (socket.io an localhost:62377, siehe `js/codecraft.js` und `_quellen/grove-kit/README.md`). Die Seite schickt den aus den Blöcken erzeugten Arduino-Code dorthin; der Assistant kompiliert für `arduino:avr:uno` und lädt hoch. Das ist jetzt der Standardweg für Blöcke; die Grove-Block-Firmware bleibt als Weg ohne Assistant.
- Der erzeugte Arduino-Code richtet sich nach der Kit-Version (DHT11/BMP280 oder DHT20/SPA06). Alle 13 Block-Lektionen und ein Test mit jedem Blocktyp kompilieren mit avr-gcc für beide Kits.
- Original-Demo aus `GroveBeginnerKitFirmwareFINAL.zip` (Stand 15.09.2025) als `firmware/original-alt.hex` und `original-neu.hex`; DHT-Bibliothek 2.0.2 statt der im ZIP (1.0.0 kennt DHT20 nicht).
- Getestet gegen eine Nachbildung des Assistant (Verbinden, Board suchen, Kompilieren, Kompilierfehler, Assistant aus). **Nicht** getestet: echter Codecraft Assistant, echtes Board.
