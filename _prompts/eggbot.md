# Prompt: EggBot im Browser (EggDuino Modern)

Dieser Prompt beschreibt das gesamte Projekt: Firmware, Web-App mit Steuerung und Motiv-Editor sowie die Einbindung in die Website eberle.cc. Er fasst die Aufträge zusammen, aus denen die heutige Version entstanden ist, und hält die dabei getroffenen Entscheidungen fest.

---

## 1. Web-App mit Steuerung und Firmware-Installation

Setze EggDuino Modern (https://github.com/mlaustin44/eggduino-modern) als deutschsprachige Web-App um, die ich auf GitHub Pages hosten kann. Ich möchte unter Windows in Chrome oder Edge den Arduino per USB verbinden, beim ersten Start die Firmware direkt im Browser installieren und anschliessend SVG-Dateien auf meinem selbst gebauten EggBot plotten. Auf dem Rechner, der den Plotter bedient, sollen keine EXE, kein Go, kein Node.js und kein PlatformIO installiert werden müssen.

Arbeite im bereitgestellten Repository. Lies zuerst README, Go-Backend, Browser-Oberfläche, Firmware, platformio.ini und vorhandene GitHub-Workflows. Prüfe ausserdem die Lizenzbedingungen. Erhalte die dokumentierte Zielhardware und übernimm keine Annahmen zu anderen Platinen oder Bootloadern.

### Steuerung im Browser
- Portiere die für den Betrieb benötigte Go-Logik nach JavaScript oder TypeScript. Dazu gehören die serielle Kommunikation, die Aufbereitung und Reihenfolge der Plotbefehle, die Fortschrittsanzeige und die vorhandenen Bewegungsgrenzen. Verwende die vorhandene Oberfläche und SVG-Verarbeitung weiter, soweit die Lizenz das erlaubt.
- Ersetze die lokale WebSocket-Verbindung durch Web Serial. Lass den Nutzer den USB-Port ausdrücklich auswählen, lies die Firmware-Version aus und prüfe die Kompatibilität, bevor Motorbefehle gesendet werden. Verwende die im Projekt dokumentierte Baudrate und das tatsächliche Antwortverhalten der Firmware.
- Erhalte SVG-Import und Vorschau, manuelles Verfahren, Nullpunkt, Stiftsteuerung, Kalibrierung, Plotfortschritt sowie Pause, Fortsetzen und Abbrechen. Behandle Zeitüberschreitungen und USB-Trennungen so, dass keine alten Befehle nach einem Wiederverbinden weiterlaufen.
- Übersetze die sichtbare Bedienoberfläche, Statusmeldungen und Fehlertexte ins Deutsche. Verwende Umlaute und ss. Lass SVG-Dateien lokal im Browser verarbeiten.

### Firmware aus dem Browser installieren
- Prüfe anhand der projektinternen Hardwaredokumentation und der Bootloader-Dokumentation, wie sich der unterstützte Arduino Uno über USB flashen lässt. Wähle eine geeignete Browser-Implementierung für das tatsächlich verwendete Protokoll. Prüfe insbesondere Reset, Bootloader-Baudrate und Rücklesen zur Verifikation. Weise unterstützte Uno-Varianten und USB-Seriell-Chips konkret aus.
- Baue die vorhandene Firmware in GitHub Actions mit PlatformIO. Stelle die erzeugte HEX-Datei zusammen mit Versionsangabe, Zielplatine und SHA-256-Prüfsumme als Teil der Website bereit.
- Ergänze in der Web-App einen Einrichtungsdialog. Er zeigt Zielplatine und Firmware-Version an, lässt den Nutzer den USB-Port auswählen und startet das Flashen erst nach Bestätigung. Schliesse vor dem Flashen eine laufende serielle Steuerverbindung. Zeige den Fortschritt und verständliche Fehler an. Prüfe nach dem Flashen die Firmware-Version über die normale Steuerverbindung.
- Wenn sich eine Platine oder Bootloader-Variante nicht zuverlässig identifizieren oder flashen lässt, dokumentiere die Einschränkung und gib den passenden manuellen Installationsweg an. Zeige Erfolg erst nach erfolgreicher Verifikation an.

### GitHub Pages und Prüfung
- Liefere eine statische Website mit relativen Asset-Pfaden, die auch unter https://BENUTZER.github.io/REPOSITORY/ funktioniert. Node.js darf für Entwicklung, Build und Tests in GitHub Actions verwendet werden.
- Richte einen GitHub-Actions-Workflow ein, der Firmware und Website baut, die Tests ausführt und das Ergebnis für GitHub Pages bereitstellt. Dokumentiere, wie ich im Fork die Veröffentlichung über GitHub Actions aktiviere.
- Prüfe den Ablauf ohne Hardware mit einem simulierten seriellen Gerät. Decke mindestens Verbindungsaufbau, Firmware-Erkennung, SVG-Plot, Abbruch, USB-Trennung und Flash-Fehler ab. Prüfe, dass die Demo keine Motorbefehle an echte Hardware sendet.
- Liefere eine kurze deutsche README mit Inbetriebnahme, unterstützter Hardware und einem Testablauf für den echten Plotter. Halte fest, welche Schritte tatsächlich getestet wurden und welche einen Arduino am USB-Port erfordern.

Gestalte die Oberfläche mit einem eigenständigen, GitHub-Pages-tauglichen Design (statisch, ohne externe Schriften oder CDNs).

Implementiere die Änderungen im Repository und führe die verfügbaren Tests aus. Gib mir am Ende die geänderten Dateien, die Testergebnisse und die Schritte bis zur veröffentlichten GitHub-Pages-URL an.

## 2. Einbindung in die bestehende Website

Baue die EggBot-App in meine bestehende GitHub-Pages-Website ein (Repository `haeberle/3d`, lokal `C:\VS_Repos\3d_webseite\3d`, Domain aus `CNAME`). Strukturiere die Inhalte sauber:

- 3D-Druck-Themen (STL→3MF, Gehäuse-Konfiguratoren), Minecraft-Themen und Projekte wie der EggBot kommen in getrennte Bereiche bzw. Unterseiten.
- Die Startseite enthält nur Links auf die Themen mit einer kurzen Beschreibung.
- Die Startseite erscheint auf jeder Seite in der Navigation.
- Die Bereiche dürfen unterschiedliche Themes haben.
- Bestehende Adressen bleiben erreichbar.

## 3. Motiv-Editor

Erweitere die EggBot-App um einen einfachen SVG-Editor:

- Pfade bzw. Objekte mit verschiedenen Farben belegen, damit das Ei mehrfarbig bemalt werden kann. Der Plot läuft Farbe für Farbe und hält zum Stiftwechsel an.
- Suche im Web nach Standardmustern für EggBots und Ostereier, aus denen der Nutzer auswählen kann. Er soll auch eigene SVG-Dateien hochladen können.
- Export als SVG. Wo SVG nicht reicht, zusätzlich eine Projektdatei, die sich wieder hochladen und weiterbearbeiten lässt.

## 4. Zweite Zielplatine: JJRobots DEVIA

Mache die Firmware und die Installation im Browser zusätzlich für das JJRobots DEVIA Robotics Control Board v1.0 (ATSAMD21G18, wie Arduino Zero) verfügbar. Suche den Schaltplan bzw. die Pinbelegung und erstelle den Code.

---

## Getroffene Entscheidungen (Stand Dezember 2026)

- **Lizenz:** Das Repository eggduino-modern hat keine Lizenzdatei. Go-Backend und alte Oberfläche wurden deshalb nicht übernommen. Die Web-App ist neu geschrieben, übernommen ist nur das Verhalten (Protokoll, Befehlsfolge, Standardwerte, Grenzen). Die Firmware stammt von cocktailyogi/EggDuino (MIT laut GitHub). Die mitgelieferten Bibliotheken stehen unter GPL v2 (AccelStepper) und LGPL v3+ (SerialCommand).
- **Zielhardware:** Arduino Uno (ATmega328P) mit Optiboot, STK500v1 mit 115200 Baud, 128-Byte-Seiten. Vor dem Schreiben wird die Signatur `1E 95 0F` geprüft. Unterstützt sind Uno R3 und R1/R2 (16U2/8U2) sowie Nachbauten mit CH340, FTDI oder CP210x. Uno R4 wird abgelehnt.
- **Firmware:** Einzige Änderung ist eine Build-ID im Versionsstring (`… V1.7 build g<commit>`). Damit lässt sich die installierte Version eindeutig prüfen.
- **Protokoll:** Befehle enden mit `\r`, Antworten mit `OK` oder `unknown CMD`. `v` antwortet ohne `OK`, `DBG`-Zeilen können nach dem `OK` kommen. Nach einer Zeitüberschreitung oder Trennung wird die Verbindung verworfen, und jede neue Verbindung ist eine neue Sitzung.
- **Muster:** Fremde EggBot-Sammlungen gehören einzelnen Autoren und dürfen nicht mitgeliefert werden. Deshalb sind alle Muster selbst erzeugt und an sorbische Ostereier-Motive angelehnt (Wolfszähne, Bienenwaben, Rosetten, Sterne, aufgehende Sonne, Ranken, Lebensbaum). Die Bänder laufen nahtlos rund ums Ei.
- **Formate:** Die Zeichenfläche hat 3200 × 800 (EggBot-Standard). Der SVG-Export hat eine nummerierte Inkscape-Ebene je Farbe. Projektdateien heissen `.eggbot.json`.
- **Website:** Gemeinsame Navigation über `assets/site.css`. Bereiche: `/3d/`, `/minecraft/` und `/projekte/`. Die App liegt unter `/projekte/eggbot/`, die Demo ist über `?demo` erreichbar.
- **DEVIA:** Einen veröffentlichten Schaltplan gibt es nicht. Die Pinbelegung stammt aus dem JJRobots-Code (Kameraschlitten, Board-Test): MOTOR1 = Ei (STEP D5, DIR D6), MOTOR2 = Stift (STEP D7, DIR D8), ENABLE D11 (LOW = an), SERVO1 D3, Mikroschritt A4 = HIGH (1/16). Die Firmware nutzt eine Board-Schicht (`include/board.h`), SerialUSB und FlashStorage statt EEPROM. Der Versionsstring endet auf „board devia“. Installiert wird über den Arduino-SAM-BA-Bootloader: 1200-Baud-Reset, neuer Bootloader-Port, Chip-Prüfung (SAMD21, 256 KB), Löschen und Schreiben ab 0x2000, Rücklesen, Neustart.
