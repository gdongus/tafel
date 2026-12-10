# tafel – Plan

Stand: 2026-12-10, Planung (noch kein Code).

## 1. Ziel

Ein Whiteboard, das sich so leicht und flüssig bedienen lässt wie die besten kommerziellen Whiteboards, aber:

- als **eine einzige HTML-Datei** ausgeliefert wird,
- **ohne eigenen Server** auskommt (keine Datenbank, kein Backend, kein Konto),
- **live zusammen** bearbeitet werden kann (kleine Gruppen, bis etwa 10 Personen gleichzeitig).

Wir übernehmen bewährte Bedienprinzipien, **nicht** Namen, Logo, Farben, Icons oder Layout anderer Produkte. tafel bekommt ein eigenes Aussehen.

## 2. Entscheidungen

| Thema | Entscheidung | Begründung |
|---|---|---|
| Auslieferung | Eine `index.html`, gebaut mit Vite + `vite-plugin-singlefile`; Vite dient **nur als Packer** (minimale Konfiguration, kein Framework-Plugin) | Entwicklung in Modulen mit Tests, Ergebnis trotzdem eine Datei, die ohne Internet lädt |
| Sprache, UI | TypeScript-Module, Bedienelemente (Werkzeugleiste, Kontextleiste, Anwesende) mit direktem DOM, **kein UI-Framework** (Entscheidung 2026-12-10) | Wenige Bedienelemente; kleinere Datei, weniger Last auf alten Rechnern, weniger Abhängigkeiten |
| Gestaltung | Eigene CSS-Dateien, getrennt vom Code: `src/styles/theme.css` (alle Farben, Schriften, Abstände, Radien als CSS-Variablen) und `src/styles/ui.css` (Bedienelemente). In der gebauten `index.html` steht das Theme als lesbarer, nicht minifizierter `<style id="theme">`-Block ganz oben (Entscheidung 2026-12-10) | Aussehen anpassen, ohne Code anzufassen; auch in der fertigen Datei mit einem Texteditor änderbar |
| Fläche | Canvas mit **Konva** | 60 fps auch bei vielen Objekten; DOM/SVG wird ab ~1.000 Objekten zäh |
| Datenmodell, Konflikte | **Yjs** (CRDT) | Konfliktfreies Zusammenführen ohne zentralen Server, MIT-Lizenz |
| Live-Verbindung | **y-webrtc**, verschlüsselt mit Schlüssel aus dem Raum-Link | Peer-to-Peer; Signaling-Dienst sieht keine Inhalte |
| Ausweichweg Verbindung | Verbindungsaufbau per Copy-Paste/QR-Code | Funktioniert ganz ohne Signaling-Dienst |
| Speicherung | **y-indexeddb** im Browser + Export/Import | Kein Server; Export als Sicherung |
| Asynchrones Teilen | Board als HTML-Datei speichern (App + Board-Stand in einer Datei); beim Öffnen per CRDT zusammenführen | Weitergeben per Mail oder geteiltem Ordner, ohne Verlust |
| Bereitstellung | Datei lokal öffnen oder über GitHub Pages | Kein Betrieb; Pages ist der zuverlässige Weg für Live-Zusammenarbeit |

## 3. Umfang des ersten Wurfs (MVP)

1. Unendliche Fläche: verschieben, zoomen, Ausschnitt bleibt lokal (nicht für alle mitbewegt).
2. Objekte: Haftnotiz, Text, Rechteck, Ellipse, Freihand-Stift, Verbindungslinie (haftet an Objekten).
3. Bearbeiten: auswählen, Mehrfachauswahl (Rahmen ziehen, Shift), verschieben, Größe ändern, löschen, duplizieren, kopieren/einfügen.
4. Kontextleiste an der Auswahl: Farbe, Schriftgröße, Ebene nach vorn/hinten.
5. Rückgängig/Wiederholen **pro Person**.
6. Zusammenarbeit: Raum-Link teilen, Live-Cursor mit Namen und Farbe, Liste der Anwesenden.
7. Speichern im Browser, Export/Import als JSON, Export als PNG, Speichern als HTML-Datei mit Board-Stand.

Nicht im MVP: Bilder einfügen, Rahmen/Frames, Vorlagen, Kommentare, Abstimmungen, Präsentationsmodus, Mobilbedienung über Touch hinaus.

## 4. UX-Leitlinien

Warum sich gute Whiteboards leicht anfühlen, und was das für tafel heißt:

1. **Fast keine feste Oberfläche.** Schmale Werkzeugleiste, sonst freie Fläche. Optionen erscheinen erst an der Auswahl.
2. **Ein Schritt statt drei.** Notiz anlegen und sofort tippen; Nachbarnotiz per Plus-Griff; Duplizieren per Alt+Ziehen; Linien direkt aus Griffen ziehen.
3. **Gute Voreinstellungen.** Neue Objekte haben sofort passende Größe, Farbe, Schrift. Text in Notizen verkleinert sich automatisch, bis er passt.
4. **Ordnung von selbst.** Hilfslinien und gleiche Abstände beim Verschieben.
5. **Navigation, die sich physisch anfühlt.** Zwei Finger verschieben, Spreizen zoomt, Leertaste+Ziehen verschiebt, Mausrad zoomt zum Zeiger hin.
6. **Keine Wartezeiten, keine Unterbrechungen.** Jede Änderung sofort sichtbar, Speichern unsichtbar, keine modalen Dialoge auf dem Board.
7. **Kürzel mit einem Buchstaben.** V Auswahl, N Notiz, T Text, R Rechteck, O Ellipse, L Linie, P Stift, H Hand.
8. **Alles verhält sich gleich.** Gleiche Griffe, gleiche Auswahl, gleiche Kontextleiste für alle Objekte.

## 5. Abnahmekriterien

Jedes Kriterium bekommt einen automatischen Test (Vitest für Logik, Playwright für Bedienung und Leistung).

**Bedienung**
- Gegeben die Fläche, wenn ich `N` drücke und klicke, dann entsteht eine Notiz und der Cursor steht darin; Tippen schreibt sofort Text.
- Gegeben eine ausgewählte Notiz, wenn ich auf ihren Plus-Griff klicke, dann entsteht daneben eine gleich große Notiz im Bearbeitungsmodus.
- Gegeben ein Objekt, wenn ich es mit Alt ziehe, dann bleibt das Original stehen und eine Kopie folgt dem Zeiger.
- Gegeben eine Auswahl, dann erscheint die Kontextleiste an der Auswahl und nirgends sonst; es öffnet sich kein Dialog.
- Gegeben ein Objekt nahe an einem anderen, wenn ich es verschiebe, dann erscheinen Hilfslinien und es rastet an Kanten und Mitten ein.
- Die Werkzeugleiste hat höchstens 8 Werkzeuge, jedes mit Ein-Buchstaben-Kürzel.
- Rückgängig nimmt nur meine eigenen Änderungen zurück, nie die anderer.

**Flüssigkeit**
- Verschieben und Zoomen mit 1.000 Objekten hält im Playwright-Leistungstest im Mittel 60 fps (Frame-Zeit ≤ 16,7 ms, 95. Perzentil ≤ 25 ms) auf der Referenzmaschine (siehe unten).
- Eine Eingabe (Ziehen, Tippen) ist im nächsten Frame sichtbar.
- Die gebaute `index.html` ist kleiner als 600 KB und startet ohne Netzwerkzugriff.

**Gestaltung**
- Ändere ich eine Variable in `theme.css` (z. B. `--note-yellow` oder `--font-ui`), dann ändern sich nach dem Build Bedienelemente **und** Objekte auf der Fläche entsprechend.
- Ändere ich dieselbe Variable im `<style id="theme">`-Block der gebauten `index.html` und lade neu, dann wirkt die Änderung ebenso, ohne neu zu bauen.
- Im TypeScript-Code stehen keine festen Farben, Schriften oder Abstände; ein Test prüft das.

**Leistungsmessung**
- **Zielgeräte:** Rechner, die bis zu 7 Jahre alt sind (Entscheidung 2026-12-10), mit aktuellem Browser. Referenzprofil: Notebook von etwa 2019, Intel Core i5 der 8. Generation, integrierte Intel-UHD-620-Grafik, 8 GB RAM, Windows 10/11, aktueller Chrome.
- **Referenzmessung:** auf dem MacBook des Projektinhabers mit 4× gedrosselter CPU als Annäherung an das Referenzprofil; dort gilt das harte 60-fps-Kriterium. Gemessen wird vor jedem Meilenstein von Hand mit dem Playwright-Leistungstest. Die Drosselung simuliert keine schwache Grafik; ist ein echtes Gerät nach Referenzprofil verfügbar, wird zusätzlich dort gemessen und der Faktor danach kalibriert. Modell, Browser-Version, Drosselung und Ergebnis werden in `docs/performance.md` protokolliert.
- **Leistungstechniken von Anfang an:** nur sichtbare Objekte zeichnen, statische Ebenen als Bitmap zwischenspeichern, während Verschieben/Zoomen nur das zwischengespeicherte Bild bewegen, Änderungen pro Frame bündeln.
- **CI (jeder Push):** derselbe Test mit 4× gedrosselter CPU (Chrome DevTools Protocol) und großzügigen Grenzwerten. Er erkennt Verschlechterungen gegenüber dem letzten Stand, beweist aber keine 60 fps.

**Zusammenarbeit**
- Zwei Browser im selben Raum sehen Änderungen des anderen in unter 500 ms (lokales Netz).
- Gleichzeitiges Verschieben desselben Objekts endet in beiden Browsern im selben Zustand.
- Live-Cursor zeigen Namen und Farbe der anderen Teilnehmer.
- Der Signaling-Dienst sieht nur verschlüsselte Daten (Raum-Schlüssel steht im URL-Fragment `#…`, wird nie gesendet).
- Ohne Signaling-Dienst gelingt die Verbindung per Copy-Paste.

**Speicherung**
- Nach Neuladen ist der Board-Stand wieder da.
- Export als HTML, Öffnen der Datei auf einem anderen Rechner zeigt denselben Stand; Öffnen zweier abweichender Stände führt beide ohne Verlust zusammen.
- Export/Import als JSON ergibt denselben Board-Stand.

## 6. Aufbau

```mermaid
flowchart LR
  UI["UI (DOM):<br/>Werkzeugleiste, Kontextleiste, Anwesende"] --> Tools
  Tools["Werkzeuge:<br/>Auswahl, Notiz, Form, Linie, Stift"] --> Model
  Canvas["Fläche (Konva):<br/>Rendering, Ausschnitt, Hit-Test"] --> Tools
  Model["Board-Modell (Yjs-Dokument)"] --> Canvas
  Model --> IDB["y-indexeddb<br/>(Browser-Speicher)"]
  Model --> RTC["y-webrtc<br/>(Peers, verschlüsselt)"]
  Model --> IO["Export/Import:<br/>JSON, PNG, HTML"]
  RTC -. Verbindungsaufbau .-> Sig["Signaling-Dienst<br/>oder Copy-Paste"]
```

Regeln:
- Das Yjs-Dokument ist die einzige Quelle der Wahrheit für den Board-Inhalt. Ausschnitt, Zoom, Auswahl und Werkzeug sind lokaler Zustand.
- Rendering liest das Modell und zeichnet nur, was sich geändert hat und sichtbar ist.
- Jedes Objekt ist eine `Y.Map` (id, typ, x, y, b, h, rotation, farbe, text, z) in einer `Y.Map` nach id; Linien referenzieren Objekte per id.
- Die Fläche (Konva) zeichnet auf Canvas und kennt kein CSS: Farben und Schriften liest sie beim Start und bei Theme-Änderungen aus den CSS-Variablen (`getComputedStyle`). So steuert `theme.css` auch die Objekte.

## 7. Meilensteine

1. **Gerüst:** TypeScript-Projekt ohne Framework, Vite als Packer zu einer Datei, Vitest, Playwright, CI auf GitHub Actions.
2. **Fläche:** Verschieben, Zoomen, Leistungstest mit 1.000 Objekten.
3. **Objekte und Werkzeuge:** Notiz, Text, Formen, Stift, Auswahl, Kontextleiste, Kürzel.
4. **Komfort:** Plus-Griff, Alt-Duplizieren, Hilfslinien, automatische Schriftgröße, Verbindungslinien.
5. **Speicherung:** IndexedDB, JSON/PNG/HTML-Export und -Import.
6. **Zusammenarbeit:** y-webrtc mit Verschlüsselung, Live-Cursor, Anwesende, Copy-Paste-Verbindung, Rückgängig pro Person.
7. **Feinschliff:** eigenes visuelles Design, Leistung, GitHub Pages.

## 8. Offene Fragen

- Welcher Signaling-Dienst? Öffentliche Server von y-webrtc oder ein eigener auf einem kostenlosen Dienst.
- Welche Browser müssen unterstützt werden? Vorschlag: aktuelle Chrome, Firefox, Safari, Edge.
- Reicht Canvas 2D (Konva) auf dem Referenzprofil für 60 fps mit 1.000 Objekten? Wird in Meilenstein 2 mit dem Leistungstest geprüft; falls nicht, ist WebGL (z. B. PixiJS) der Ausweichweg.
- Funktioniert WebRTC beim direkten Öffnen per `file://` in allen Zielbrowsern? Wird im Meilenstein 6 per Browser-Test geklärt; GitHub Pages ist der zuverlässige Weg.
