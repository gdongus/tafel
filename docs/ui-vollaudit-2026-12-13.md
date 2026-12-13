# Tafel: vollständiges UI-Audit

**Status: geplante Matrix- und Browserläufe abgeschlossen; nicht alle Browserprüfungen sind grün.** [Prüfplan](ui-vollaudit-2026-12-13-plan.md) · [Status je Browserfall](ui-vollaudit-2026-12-13-cases.md) · [Ausführbare Prüfraster](ui-audit-2026-12-13/README.md) · [Separater Text-Audit](ui-audit-2026-12-13.md)

Getestet auf dem Anwendungsstand [adacfe8](https://github.com/gdongus/tafel/commit/adacfe881088b847dd1eee59cf5f30c5905f43cc). Die Befunde wurden abschnittsweise auf `main` dokumentiert. Die Anwendungsdateien wurden nicht geändert.

## A · Bestätigter kritischer Fehler: Vorlage „Ablauf“ hängt

**Repro:** Auf einem leeren Testboard das Hauptmenü öffnen, „Vorlage einfügen“ wählen und „Ablauf“ aktivieren. In zwei unabhängigen Chromium-Sitzungen reagierte der Tab darauf nicht mehr und der Renderer brach anschließend ab. Retrospektive, Kanban, Brainstorming und SWOT wurden in Browserproben eingefügt und erzeugten Objekte.

**Ursache:** Die [Schleife in `insertTemplate`](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/src/io/templates.ts#L119-L127) verwendet `ids.length` als Obergrenze und hängt in jedem Durchlauf eine weitere Linien-ID an dasselbe Array. In einer begrenzten Modellprobe wurden vier Formen und bereits 20 Linien erzeugt, bevor die eingebaute Prüfbremse stoppte. Erwartet wären vier Formen und genau drei Verbindungen. Bis zum Fix „Ablauf“ nicht auf einem wichtigen Board öffnen.

## M2 · Kombinatorische Geometrieprüfung abgeschlossen

**1.758.276 Pfadberechnungen** = 13 gerichtete Start- × 13 Zielvarianten × 17 × 17 Ankerpositionen × 3 Linienarten × 12 Layoutzustände. Enthalten sind Richtungswechsel, enger Abstand, Überlappung, simuliertes Höhenwachstum von Textboxen und Resize. Geprüft wurde der tatsächlich vom Modell an den Renderer gelieferte Pfad, nicht eine Million Mausgesten.

- Kein nicht-endlicher Pfad und kein vom Auflösungsergebnis abweichender geometrischer Endpunkt. Das bedeutet noch nicht, dass die Ankerauflösung in jedem Fall richtig ist.
- Bei synthetischen Randankern für konkave Formen, etwa einem Stern zwischen Seitenmitte und Ecke, konnten Endpunkte ins Innere zeigen. **Modellbefund, noch kein normaler Pointer-Repro.** Die Zusatzprobe mit 1.080 über die Kontur-Hitfunktion gewonnenen Ankern fand diesen Effekt nicht.
- Bei engen oder überlappenden Objekten und einzelnen Kurvenvarianten wurden Durchquerungen markiert. Geometrisch unvermeidbare Überlappungen, Diagnosefälle und mögliche Regressionen werden separat bewertet. Keine Feldfehlerquote.

## M1 · Andockmatrix abgeschlossen

**48.600 von 48.600 Eingabefällen** entsprachen dem erwarteten Andockverhalten: 324 gerichtete Objektpaare, jeweils 150 Fälle mit Standardgriffen, Linienarten sowie Ziehen/Zweiklick. Nicht andockbare Objekte blieben wie erwartet ungebunden. Keine fehlende Linie, kein abweichender Start- oder Zielanker und keine falsche Linienart. Die Pointer-Ereignisse waren synthetisch, die App-Bindungslogik selbst lief im Browser. [Ergebnisse je Objektpaar](ui-audit-2026-12-13/docking-results.csv).

## M4 · Pfeildarstellung abgeschlossen

**10.530 Kombinationen**, je 3.510 an festen Ankern, an zwei automatischen Mittelpunkten und zwischen Stern und mehrzeiligem Textfeld. Je Gruppe: 3 Linienarten, je 3 Marker je Ende, 5 Strichstärken, gestrichelt/durchgezogen und 13 Farbbeispiele. Das Renderer-Objekt war in jedem Fall vorhanden, die gewählten Werte blieben gespeichert, und reine Stilwechsel änderten die jeweilige Route nicht. Dies ist kein Pixelvergleich für jede Variante.

## C · Zusatzrepro zum bekannten Text-Resize-Fehler

Einen Pfeil unten an ein Textfeld hängen, dann Text hinzufügen: Die Box wächst von 29 auf 174 px und der Pfeil folgt korrekt nach unten. Anschließend das Textfeld mit dem Seitengriff von 260 auf 110 px Breite ziehen: Der Text braucht jetzt 464 px, die Box bleibt 174 px hoch. Der Pfeil bleibt an der alten Unterkante und startet mitten im sichtbaren Text. Das ist eine weitere Auswirkung von [F05 im Text-Audit](ui-audit-2026-12-13.md#f05--schmaler-gezogenes-textfeld-hat-eine-zu-kurze-auswahlfläche--hoch), kein unabhängiger zweiter Resize-Fehler.

## C · Zwei neue, direkt reproduzierte Pfeilfehler

### C3 · Frame verschiebt die Notizen, aber nicht Knick und Label
Zwei Notizen in einem Frame verbinden, die Linie zu einem U ziehen und den unteren Abschnitt beschriften. Dann den **Frame am Titel** verschieben. Im Browser wanderte der Frame um `+110, +126`; die Anker folgten den verschobenen Objekten, die manuellen Knicke `[450,435,690,435]` und das Label `[570,435]` blieben an ihren alten Weltpositionen. Die Verbindung verzog sich. Für das Verschieben eines einzelnen Endobjekts sind ortsfeste Knicke zulässig; beim gemeinsamen Frame-Transport ist das Verhalten inkonsistent. [Frame-Inhaltsauswahl und Linien-Ausschluss](https://github.com/gdongus/tafel/blob/adacfe8/src/board/interaction.ts#L353-L365).

Kontrollprobe: Manuell geformte Linie mit Label, dann beide Endobjekte **einzeln** ziehen und neu laden. Bindungen, Knicke und Labelposition wurden im Browser wiederhergestellt. Der Fehler ist damit vom grundlegenden Speichern oder Mitführen der Bindungen zu unterscheiden.

### C6 · Kurve schneidet eine Ellipse beim Andocken schräg oben
Auf 100 % eine Notiz und eine gleich große Ellipse (beide 140 × 120) in gleicher Höhe mit 150 Welteinheiten Abstand platzieren. `Kurve` wählen. Vom oberen rechten Eck der Notiz (im Prüfraster `440,310`) auf die sichtbare obere rechte Ellipsenkante (etwa `709.5,327.6`) klicken. Beide Objekt-IDs werden korrekt gespeichert. Trotzdem läuft die Kurve vor der Spitze **durch das Ellipseninnere**. Bei echter Zeigereingabe und Kubikabtastung lag ein Pfadpunkt bei `664.44,315.60`, innerhalb der Ellipse (normierter Radius ca. 0,909 statt ≥1). Das ist kein bloß synthetischer Bounding-Box-Anker. [Kurven-Schnellpfad](https://github.com/gdongus/tafel/blob/adacfe8/src/model/geom.ts#L405-L421).

## Einzelne Matrixfälle zum Nachspielen

Die CSV für M2 ist **nach Lage und Stil aggregiert**. Die folgenden drei Fälle wurden einzeln erneut gerechnet. Der genaue Pfad, beide Endkoordinaten und die Prüfwerte stehen in [case-replays.ndjson](ui-audit-2026-12-13/case-replays.ndjson); jeder andere Tupel lässt sich mit dem CLI-Filter nachspielen.

| Fall-ID (Quelle, Anker, Ziel, Anker, Stil, Lage) | Nachweis | Ergebnis |
| --- | --- | --- |
| `note,E,rect,W,straight,E` | M2-Einzelwiederholung | Enden bei (446,370) und (584,370), endliche Werte, kein Schnitt. |
| `note,N,star,E75,elbow,SE` | M2-Einzelwiederholung mit synthetischem historischem Box-Anker | Ziel (810,22; 608,95) liegt innerhalb des Sterns; Modellwarnung, kein normaler Pointer-Repro dieses Ankers. |
| `text,S,ellipse,N,curve,Textwachstum` | M2-Einzelwiederholung nach modelliertem Textwachstum | Enden bei (370,521) und (650,524), keine Durchquerung oder Abweichung vom aufgelösten Anker. |
| `C6` | Echte Chromium-Zeigereingabe, danach Auslesen des gerenderten Kubikpfads | Das Ellipseninnere wurde tatsächlich geschnitten. Andere Evidenz als der synthetische Stern-Fall. |

## B–F · Produktumfang und Abschluss

- **Arbeitsfläche und Vorlagen:** Maus-Pan, Zoom zum Zeiger, Browser-Kamera, Minimap, Fokusmodus, Themes und fünf Vorlagen abgedeckt. Vier Vorlagen wurden eingefügt; „Ablauf“ stürzt ab.
- **Objekte/Bearbeiten:** Alle acht Formen tatsächlich angelegt und beschriftet. Bild über Dateiauswahl, Drag-Daten und echtes Clipboard; Bewegen/Duplizieren/Löschen, Sticker, Stift/Marker/Radierer, mehrzeiliger Kommentar samt Erledigung und Undo, gemischte Gruppe und Sperre. Bewegt wurden auch einzeln Quelle und Ziel einer manuell geformten, beschrifteten Verbindung; die Linie wurde nach Reload wiederhergestellt.
- **Dateien/Privatsphäre:** Reguläre Szenarien für Speichern, Boardwechsel, Trennung, Import, PNG/PDF/JSON/HTML und Privatsphäre liefen. JPG separat dekodiert (384 × 384); eine exportierte HTML-Datei wurde in frischem Browser-Kontext mit Notiz wieder geöffnet.
- **Zusammenarbeit:** Zwei lokale Tabs haben Inhalt/Presence und den Timer synchronisiert (inklusive Start, Pause, Verlängerung und Ende). Das Szenario mit getrennten Browser-Kontexten über den lokalen WebRTC-Vermittler replizierte die Notiz auch bei Wiederholung nicht; kein belegter neuer App-Fehler, aber **keine Freigabe für diese Kombination**.
- **Bedienbarkeit:** Tastatur/Fokus sowie Touch-Gesten in Android- und iPhone-Chromium-Profilen. Pinch auf freier Boardfläche, Doppeltipp für eine Notiz und gezielt geformter Pfeil mit Label-Doppeltipp gelangen in direkten Zusatzproben. Echtes iOS-Safari/Android-Gerät, Screenreader, System-IME und reale getrennte Endgeräte waren nicht verfügbar.

### Reguläre Browser-Suite und Zusatzproben

| Lauf | Gesamt | Bestanden nach Wiederholungen | Nicht grün |
| --- | ---: | ---: | ---: |
| Chromium Desktop | 188 | 180 | 6 Assertions, 2 Timeouts |
| Chromium-Profil iPhone | 19 | 18 | 1 Assertion |
| Chromium-Profil Android | 19 | 18 | 1 Assertion |
| **Reguläre Chromium-Suite gesamt** | **226** | **216** | **10** |
| Regulärer Linux-WebKit-Smoke | 1 | 0 | Timeout an der Menüprüfung |
| Eigene gezielte Browserproben | 36 | 32 | 4 bestätigte Repros: Ablauf, Frame-Knick/Label, Ellipsenkurve und bekannte Textbox-Höhe/Pfeilposition |

Beim regulären Chromium-Erstlauf waren **213/226** grün. Die Wiederholungen liefen separat und wurden nicht als weitere unabhängige Fälle gezählt. Der [Status je Fall](ui-vollaudit-2026-12-13-cases.md) unterscheidet reguläre Prüfungen, Wiederholungen und eigene Proben.

### Einordnung der verbliebenen nicht grünen regulären Fälle

- **Fokusmodus (Timeout):** Das Menü war nach dem Idle-Timer ausgeblendet. In der direkten Probe erschien es am Fensterrand wieder; der erste Escape schloss nur den Dialog, der zweite den Fokusmodus.
- **Führungslinien (vier Assertions):** Die festen Pixel-Proben blieben in Chromiums Software-WebGL-Lauf rot. In einer direkten Probe waren die blaue Linie in den Zwischenräumen, das Freilassen des Notizzentrums und das Einrasten der Notiz bestätigt. Nicht alle visuellen Detailfälle sind damit geklärt.
- **Papiertypografie (eine Assertion):** Chromium lieferte `flow-start` statt der erwarteten Zeichenfolge `flex-start`. Das ist ein Befund zur CSS-Abfrage; kein zusätzlicher sichtbarer Positionierungsfehler belegt.
- **Retrospektive/Hover (Timeout):** Der reguläre Bewegungsablauf ist nicht grün. Das erfolgreiche M1-Standard-Andocken ersetzt diese konkrete Hover-/Pixel-Sequenz nicht.
- **Touch (zwei Assertions):** Android-Doppeltipp auf leerer Fläche und iPhone-Doppeltipp auf umgeformten Pfeil waren im regulären Test nicht stabil; beide funktionierten in direkten, instrumentierten Browserproben. Keine Aussage über echte Geräte.
- **Getrennte WebRTC-Kontexte (eine Assertion):** Nicht erfolgreich verifiziert. Lokale Zwei-Tab-Synchronisation ist davon zu unterscheiden.
- **Linux-WebKit:** Nach dem Timeout im regulären Test bestanden Start, Notiz, Lizenzen, HTML-Download und Wiederöffnen in einer separaten WebKit-Probe. Dabei wurden Menü-/Export-Handler per DOM aktiviert; das ersetzt keinen regulären Safari-Gesamtlauf.

## Reihenfolge für eine Korrekturrunde

1. **„Ablauf“**: Anzahl der ursprünglichen Formen vor dem Anlegen der Verbindungen festhalten. Browser-Regressionsfall mit vier Formen und genau drei Linien.
2. **Ellipsenkurve**: Kurven-Schnellpfad auch dann auf Schnitte prüfen, wenn beide lokalen Ausgänge zugewandt sind. C6 und die Marker-/Ellipsenfälle als Regression.
3. **Frame verschieben**: Versatz auf manuelle Knicke und Labels anwenden, wenn beide gebundenen Endobjekte mit dem Frame wandern; unverändertes Verhalten beim Ziehen nur eines Objekts absichern.
4. **Textbox-Breite**: F05 aus dem Text-Audit um den C4-Connector-Repro ergänzen.

Getestet wurde der dokumentierte Stand, mit den oben aufgeführten Grenzen. Kein App-Fix, kein echtes Nutzerboard verändert.
