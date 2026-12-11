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
| Gestaltung | Eigene CSS-Dateien, getrennt vom Code: `src/styles/theme.css` (alle Farben, Schriften, Abstände, Radien als CSS-Variablen) und `src/styles/ui.css` (Bedienelemente). In der gebauten `index.html` steht das Theme seit 2026-12-11 komprimiert in der Nutzlast (vorher lesbarer `<style id="theme">`-Block, Entscheidung 2026-12-10; geändert zugunsten der Dateigröße) | Aussehen anpassen, ohne Code anzufassen (in `theme.css`, dann neu bauen) |
| Fläche | **WebGL mit PixiJS v8** (Entscheidung 2026-12-10); Texteingabe über ein DOM-Eingabefeld, das während des Bearbeitens über dem Objekt liegt | Grafikkarte übernimmt das Zeichnen, auch auf alten Rechnern mit integrierter Grafik; große Anbieter setzen ebenfalls auf WebGL; PixiJS spart die eigene Engine (Batching, Texte, Hit-Test). Ohne WebGL zeigt tafel einen Hinweis statt eines leeren Boards |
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

### Gestaltung

- **Design-Vorlage:** [`design/vorlage.html`](../design/vorlage.html) legt Aussehen und Gefühl fest (bedienbares Board, Tokens, Zustände, Bewegung, Hell/Dunkel). Ihr `<style id="theme">`-Block ist der Entwurf für `src/styles/theme.css`. Nach Abnahme durch den Projektinhaber gilt sie als Referenz.
- **Designsystem:** Abstände im 4er-Raster, feste Schriftstufen mit Systemschrift, OKLCH-Farben mit einem Akzent, wenige Radien, weiche mehrlagige Schatten, ein einheitliches Icon-Set; keine Glas- oder Unschärfe-Effekte (Leistung auf alten Rechnern).
- **Rückmeldung:** jeder Knopf mit Zuständen für Überfahren, Drücken, Aktiv, Tastaturfokus, Deaktiviert; passende Mauszeiger.
- **Bewegung:** 120–260 ms, nur Position und Transparenz, weiches Auslaufen; „weniger Bewegung“ im Betriebssystem wird respektiert.
- **Scharfe Darstellung:** Texte werden je nach Zoomstufe und Pixeldichte in passender Auflösung neu erzeugt.
- **Ab dem Durchstich:** Das Designsystem ist Teil von Slice 0. Jeder Slice hat neben Funktions- auch Gestaltungskriterien (Zustände, Bewegung, Schärfe) und Screenshot-Tests; Screenshots und ein kurzes Video gehören zum Ergebnis jedes Slices.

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
- Die gebaute `index.html` startet ohne Netzwerkzugriff. Größenbudget: höchstens 310 kB (317440 Byte) für die gebaute `dist/index.html`, lokal geprüft (PixiJS ist deutlich größer als Konva; nur benötigte Teile importieren).

**Gestaltung**
- Ändere ich eine Variable in `theme.css` (z. B. `--note-yellow` oder `--font-ui`), dann ändern sich nach dem Build Bedienelemente **und** Objekte auf der Fläche entsprechend.
- Ändere ich dieselbe Variable im `<style id="theme">`-Block der gebauten `index.html` und lade neu, dann wirkt die Änderung ebenso, ohne neu zu bauen.
- Im TypeScript-Code stehen keine festen Farben, Schriften oder Abstände; ein Test prüft das.

**Leistungsmessung**
- **Zielgeräte:** Rechner, die bis zu 7 Jahre alt sind (Entscheidung 2026-12-10), mit aktuellem Browser. Referenzprofil: Notebook von etwa 2019, Intel Core i5 der 8. Generation, integrierte Intel-UHD-620-Grafik, 8 GB RAM, Windows 10/11, aktueller Chrome.
- **Referenzmessung:** auf dem MacBook des Projektinhabers mit 4× gedrosselter CPU als Annäherung an das Referenzprofil; dort gilt das harte 60-fps-Kriterium. Gemessen wird in Slice 1 und danach bei jedem Slice, der das Zeichnen ändert, von Hand mit dem Playwright-Leistungstest. Die Drosselung simuliert keine schwache Grafik; ist ein echtes Gerät nach Referenzprofil verfügbar, wird zusätzlich dort gemessen und der Faktor danach kalibriert. Modell, Browser-Version, Drosselung und Ergebnis werden in `docs/performance.md` protokolliert.
- **Leistungstechniken von Anfang an:** nur sichtbare Objekte zeichnen, gleichartige Objekte in wenigen Zeichenaufrufen bündeln, Texte als Texturen zwischenspeichern und nur bei Änderung neu erzeugen, beim Verschieben/Zoomen nur die Kamera-Matrix ändern, Änderungen pro Frame bündeln.
- **Lokal (von Hand gemessen):** derselbe Test mit 4× gedrosselter CPU (Chrome DevTools Protocol) und großzügigen Grenzwerten. Er erkennt Verschlechterungen gegenüber dem letzten Stand, beweist aber keine 60 fps.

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
  Canvas["Fläche (PixiJS, WebGL):<br/>Rendering, Kamera, Hit-Test"] --> Tools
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
- Die Fläche (PixiJS) zeichnet per WebGL und kennt kein CSS: Farben und Schriften liest sie beim Start und bei Theme-Änderungen aus den CSS-Variablen (`getComputedStyle`). So steuert `theme.css` auch die Objekte.

## 7. Vorgehen: Durchstich, dann Slices

Zuerst ein **Durchstich**, der alle Schichten einmal echt verbindet, danach **Slices**: jeder eine kleine, sichtbare Funktion, von der Bedienung bis zur Speicherung fertig.

Ablauf pro Slice:
1. Abnahmekriterien schreiben, Tests zuerst.
2. Bauen, bis alle Tests grün sind; Push auf `main`.
3. Die Pages-Bereitstellung (`.github/workflows/ci.yml`, Name `Pages`, nur Push auf `main`) baut die `index.html` mit `pnpm exec vite build` und veröffentlicht sie auf GitHub Pages.
4. Der Projektinhaber prüft anhand einer kurzen Prüfliste im Browser.
5. Feedback fließt in den nächsten Slice oder einen kleinen Korrektur-Slice.

| # | Slice | Ergebnis zum Ausprobieren |
|---|---|---|
| 0 | **Durchstich** | Eine `index.html` mit Theme-CSS, gebaut, getestet, auf GitHub Pages; Fläche verschieben/zoomen (Trackpad, Maus); `N` + Klick legt Notiz an, sofort tippen, Notiz verschieben; Stand bleibt nach Neuladen; zwei Browser im selben Raum sehen Notizen, Bewegungen und Cursor live |
| 1 | **Flüssigkeit** | Leistungstest mit 1.000 Objekten (Referenzmessung), Zoom zum Zeiger, Leertaste+Ziehen, Größenbudget fest |
| 2 | **Notizen komfortabel** | Automatische Schriftgröße, Farbwahl in der Kontextleiste, Plus-Griff, Alt+Ziehen |
| 3 | **Auswahl und Bearbeiten** | Mehrfachauswahl, Größe ändern, Löschen, Kopieren/Einfügen, Ebenen |
| 4 | **Rückgängig pro Person** | Strg/Cmd+Z nimmt nur eigene Schritte zurück |
| 5 | **Text und Formen** | `T`, `R`, `O` mit gleicher Bedienung wie Notizen |
| 6 | **Stift** | `P`: freihand zeichnen, geglättete Linien |
| 7 | **Verbindungslinien** | `L` oder Ziehen aus Griff; Linien folgen den Objekten |
| 8 | **Ordnung von selbst** | Hilfslinien und Einrasten |
| 9 | **Zusammenarbeit komplett** | Anwesende, Namen und Farben, Verbindung per Copy-Paste |
| 10 | **Speichern und Teilen** | JSON-Export/-Import, PNG, Board als HTML-Datei, verlustfreies Zusammenführen |
| 11 | **Feinschliff** | Letzte Details am Aussehen, letzte Leistungsmessung (das Designsystem selbst kommt schon mit Slice 0) |

Einmalig nötig: GitHub Pages im Repo einschalten (Settings → Pages → Source: GitHub Actions); das kann nur der Projektinhaber.

## 8. Offene Fragen

- Welcher Signaling-Dienst? Öffentliche Server von y-webrtc oder ein eigener auf einem kostenlosen Dienst.
- Welche Browser müssen unterstützt werden? Vorschlag: aktuelle Chrome, Firefox, Safari, Edge.
- Wie groß wird die `index.html` mit PixiJS tatsächlich? Wird im Durchstich gemessen.
- Funktioniert WebRTC beim direkten Öffnen per `file://` in allen Zielbrowsern? Wird im Durchstich per Browser-Test geklärt; GitHub Pages ist der zuverlässige Weg.

## 9. Stand (2026-12-10)

Slices 0–11 sind in einem Zug gebaut (lokal, ohne die Prüfung pro Slice durch den Projektinhaber), über den MVP hinaus nach Miro-Vorbild: Rahmen mit Präsentation, Kommentare, Sticker, Vorlagen, Timer, Abstimmen, Suche, Befehlspalette, Minimap, Folgen-Modus, Hell/Dunkel, Export als PNG, JPG, PDF, HTML und JSON.

Abweichungen vom Plan:
- Die Werkzeugleiste hat mehr als 8 Werkzeuge (Miro-nah, auf Wunsch des Projektinhabers); seltene Varianten liegen in Ausklappmenüs.
- Einige Farben stehen noch fest im TypeScript (Farben der Anwesenden, Cursor-Kontur) statt im Theme.
- Die Leistung ist nur in einer Container-Umgebung ohne Grafikkarte gemessen ([`performance.md`](performance.md)); die Messung auf dem MacBook mit 4× Drosselung steht aus.
- Für automatische Veröffentlichungen muss unter Settings → Pages als Quelle GitHub Actions ausgewählt sein.

Geklärt aus den offenen Fragen: Die `index.html` ist rund 294 kB groß (Budget 310 kB = 317440 Byte, lokal geprüft). Zwischen Tabs desselben Browsers synchronisiert tafel ohne Signaling-Server (BroadcastChannel); über das Netz ist WebRTC mit den öffentlichen y-webrtc-Servern noch nicht getestet.
