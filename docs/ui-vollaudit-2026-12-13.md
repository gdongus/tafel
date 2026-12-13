# Tafel: vollständiges UI-Audit, Zwischenstand

**Status: läuft.** [Prüfplan](ui-vollaudit-2026-12-13-plan.md) · [Status je Browserfall](ui-vollaudit-2026-12-13-cases.md) · [Ausführbare Prüfraster](ui-audit-2026-12-13/README.md) · [Separater Text-Audit](ui-audit-2026-12-13.md)

Getestet auf dem Anwendungsstand [adacfe8](https://github.com/gdongus/tafel/commit/adacfe881088b847dd1eee59cf5f30c5905f43cc). Der Bericht wird abschnittsweise ergänzt; **nicht alle Browserfälle sind beendet**.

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

## B–F und übrige echte Browserabläufe · in Arbeit

Die [Fallliste](ui-vollaudit-2026-12-13-cases.md) ist eine Momentaufnahme. Bestanden sind in isolierten Zusatzproben unter anderem alle acht Formtypen, Bild über Dateiauswahl und anschließendes Bewegen/Duplizieren/Löschen, Sticker, Stift/Radierer, Kommentar-Thread und gemischte Gruppe samt Sperre. JPG-Export und Offline-Öffnen der exportierten HTML-Datei sind bestätigt, ebenso der geteilte Timer in zwei Tabs. Zwei-Finger-Zoom gelang in beiden Chromium-Touchprofilen auf freier Boardfläche. Im Fokusmodus gelang der Escape-Ablauf, nachdem das Menü am Fensterrand wieder eingeblendet wurde. Browser-Regressionslauf und gezielte Wiederholungen laufen weiter. Ein Timeout wird nicht automatisch als Produktfehler gezählt.

**Keine Anwendungsdatei geändert.**
