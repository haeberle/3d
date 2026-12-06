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
