# Tafel: Prüfliste für das vollständige UI-Audit

Der [Text-Audit](ui-audit-2026-12-13.md) ist eine abgeschlossene Teilprüfung. Dieses Audit ergänzt ihn um die restlichen UI-Module. Ziel ist eine nachvollziehbare Abdeckung der dokumentierten Funktionen und wichtigen Kombinationen, nicht die Behauptung, unendlich viele Daten, Positionen und Geräte geprüft zu haben.

| Session | Fälle und Kombinationen |
| --- | --- |
| A · Arbeitsfläche | Neues/leeres Board, Vorlagen (Retrospektive/Kanban/Brainstorming/SWOT/Flowchart), Pan (Maus/Trackpad/Touch), Zoom zum Zeiger, Minimap, Kamera nach Reload/Boardwechsel, Frame-Liste und Präsentation, Such- und Befehlspalette, Fokusmodus, High-DPI, dunkles/helles System. |
| B · Elemente | Anlegen, auswählen, bearbeiten, bewegen, skalieren, duplizieren, löschen und rückgängig machen, soweit je Typ unterstützt: Notiz/Voting, Text/Überschrift, acht Formen, drei Pfeilstile/Enden/Labels, Frame/Markierung, Freihand/Highlighter/Radierer, Bild (Datei/Drop/Paste), Sticker (Picker/Paste/Emoji), Kommentare (Thread/Antwort/Erledigen). Textumbruch aus dem früheren Audit nur als Smoke wiederholen. |
| C · Bearbeiten | Einzel-, Mehrfach- und gemischte Auswahl, Auswahlrahmen, Gruppe/Entgruppieren, gemeinsames Verschieben/Resize, Ausrichten und Verteilen, Guides/Snapping/Mod-Taste, Ebenen, Sperren/Entsperren, Copy/Paste und Cut, Wiederholmodus, Undo/Redo nach zusammengesetzten Aktionen, Connectoren und Labels nach Bewegungen beider Endobjekte. |
| D · Daten und Dateien | Autosave/reload, neues/anderes Board, Datenschutzdialoge, Datei öffnen und zusammenführen, JSON import/export, PNG/JPG/PDF/HTML, Auswahl bzw. Frames als Exportscope, Umlaute/Emoji und Bilder, beschädigte Eingaben, Offline-Öffnen; nichts in fremde Boards schreiben. |
| E · Zusammenarbeit | Lokale Tabs, Beitritt und Teilen, privates/freigegebenes Board, manueller Verbindungsweg, Text- und Objektsync, gleichzeitige Änderungen, Undo nur eigener Änderungen, Presence/Cursor/Follow/Timer wo testbar, simulierte Verbindungstrennung, Löschen. Testboards und kontrollierte Peers; keine echten Dritten kontaktieren. |
| F · Mobile & Bedienbarkeit | Touch-Auswahl und -Ziehgesten, Zwei-Finger-Zoom/Pan, Werkzeugwechsel und Long-Press, Auflösung/Viewport/Desktop-HiDPI, Touch-Connectoren, Tastatur/Fokus/Bedienlabels, Onscreen-Tastatur und Screenreader nur auf tatsächlich verfügbarem Client. |

## Kombinatorische Fallmatrix (Prüfplan, noch keine Ergebnisse)

**Die 226 vorhandenen Chromium-Tests sind ein Regressionssatz.** Die folgenden Zeilen definieren davon unabhängig die geplanten Kombinationen.

| Matrix | Faktoren | Geplante Fälle | Prüfart |
| --- | --- | ---: | --- |
| M1 – Andocken | 18 gerichtete Start- × 18 Zielvarianten × 5 Start- × 5 Zielpunkte × 3 Linienarten × 2 Gesten. Die 18 Varianten sind Notiz, Text, Überschrift, 8 Formen, Bild, Sticker, Frame, Kommentar, Freihand, Textmarker und bestehende Linie. 5 Punkte: N/O/S/W plus Mitte. Gesten: Ziehen und Zweiklick. | 48.600 | Synthetische Pointer-Ereignisse im Browser; auch Negativfälle für nicht andockbare Objekte. |
| M2 – Route nach Änderungen | 13 × 13 andockbare Objektvarianten × 17 × 17 Ankerpositionen × 3 Linienarten × 12 Layout-/Änderungszustände. Die 17 Punkte: N/O/S/W, Mitte, vier Ecken, zwei Zwischenpunkte je Seite. | 1.758.276 | Aufgelöste Anker und gerenderte Pfadgeometrie im Modell. Nicht jeder Modellanker ist ein sichtbarer Griff. |
| M3 – Echte UI-Abläufe | Repräsentative Grenz-, Negativ- und Mischfälle aus A–F. Insbesondere Pfeil West/Ost/Oben/Unten verbinden, beide Endobjekte einzeln bewegen, Form und Text bearbeiten, Breite ändern, manuellen Knick und Label setzen, Frame samt Inhalt oder Gruppe bewegen, Undo/Redo und Reload. | Fallweise | Browser mit tatsächlicher Maus-, Tastatur- oder Touch-Eingabe. |
| M4 – Visuelle und langlebige Kombinationen | Linienstärke, Anfang/Ende (kein Marker, Pfeil, Punkt), durchgezogen/gestrichelt, Farbe/Theme, verschobene Labels und Routings; repräsentative Kombinationen in Datei- und Mehrbenutzerfällen. Lange Zeilen, Emoji, manuelle Umbrüche, Auto- und feste Schrift, schmale Boxen; vorhandene Text- und Stilmatrix als Vorbefund verlinken, nicht als neue Fälle zählen. | Fallweise | Gezielte Render-, Export- und Reload-Tests. Darstellung und Pfadgeometrie getrennt messen. |

Für M2: beide Enden geometrisch gegen den sichtbaren Umriss bzw. die definierte Trefferbox prüfen. Zustände: 8 relative Richtungen nach dem Verschieben, enger Abstand, Überlappung, gewachsene Textbox nach Eingabe und Resize beider Objekte. Geschäftsregel: feste Anker dürfen nicht still ihre gespeicherte Seite wechseln, die Mitte darf es; gerader und manueller Verlauf kann bei kreuzenden Objekten einen dokumentierten Umweg brauchen. Überlappungen separat bewerten, keine visuell unmögliche Lösung als Fehler zählen.

Nicht blind mit allen Faktoren multiplizieren: Varianten wie Farbe ändern die Route nicht; sie werden getrennt geprüft. Größen, Texte, Zoom, freie Pixelpositionen und echte Geräte sind nicht erschöpfend aufzählbar. Manuelle Pointerproben und die automatisierte Matrix bleiben getrennte Zahlen.

## Querfälle und Nachweise
- Leerer, normaler und dichter Inhalt; Standard- und Grenzgröße; überlappende, gesperrte bzw. gruppierte Objekte; Undo/Redo und Reload nach wichtigen Aktionen.
- Echte UI-Events für die wichtigsten Abläufe. Bestehende Tests weiterverwenden, neue gezielte Repros bei Umgebungsblockern oder Lücken. Modell-/Fixture-Setup ist kein UI-Nachweis.
- Pro Fall notieren: Ergebnis, Umgebung, geprüfter Commit, Sichtbarkeit im Browser, reproduzierbarer Soll-/Ist-Vergleich. Erfolgsquote nur für tatsächlich beendete Tests. Produktfehler, bekannte Vorbefunde, Timeouts und nicht verfügbare Hardware getrennt.
- Kein Schreibzugriff auf echte Nutzerboards oder Codeänderungen. Markdown-Berichte auf `main`; produktive Veröffentlichung höchstens als normaler Effekt eines Docs-only-Pushs.
