# Abgleich mit Miro (Bedienung)

Stand: 2026-12-11. Ziel aus [`plan.md`](plan.md): Elemente und Bedienung stark an Miro orientieren.

## Vorgehen

- Referenz ist das Miro-Verhalten nach unserem Wissen. Miro selbst war in dieser Umgebung nicht erreichbar. Wo das Miro-Verhalten nicht gesichert ist, steht **unklar**; diese Punkte bleiben unverändert, bis sie am echten Miro geprüft sind.
- tafel wurde zweifach geprüft: per Code-Durchsicht mit Belegstellen und per Live-Durchgang mit Maus sowie mit Touch auf einem iPhone- und einem Android-Profil (Chromium-Emulation).
- Jeder behobene Punkt hat einen Abnahmetest: `tests/e2e/miro.spec.ts` (Desktop), `tests/e2e/mobile.spec.ts` (Projekte `iphone` und `android`); ältere Befunde in `tests/e2e/board.spec.ts`.

Status: **behoben** · **gleich** (entsprach schon Miro) · **offen** (mit Aufwand S/M/L) · **bewusst anders** · **unklar**.

## Gemeldete Fehler (Projektinhaber, iPhone)

| # | Befund | Status |
|---|---|---|
| M1 | Rechtecke auf dem iPhone nur mit zwei Seiten | behoben: Kantenglättung immer an |
| M2 | Pfeile rutschen an der Form entlang, wenn eine Form bewegt wird | behoben: feste Anker; ältere Linien werden beim Laden verankert |
| M3 | Kontextleiste verdeckt beim Ziehen die Sicht (Safari) | behoben: Leiste wird beim Ziehen ausgeblendet und erscheint erst nach dem Loslassen |

## A Navigation

| # | Miro | tafel vorher | Status |
|---|---|---|---|
| A1 | Mausrad zoomt, Trackpad verschiebt, Pinch zoomt | gleich (Erkennung per Heuristik; Mäuse mit feinem Scrollen verschieben eher) | gleich |
| A2 | Rechte Maustaste ziehen verschiebt, bei jedem Werkzeug | nur beim Auswahlwerkzeug | behoben |
| A3 | Zoom 1 – 400 %, Menü mit Stufen | 5 – 800 %, Stufen 50/100/200 %; Strg/Cmd+= ging über die Grenze | behoben: 1 – 400 % für jeden Weg, Stufen 25/50/100/150/200/400 % |
| A4 | Touch: ein Finger verschiebt die Ansicht (mit Schwung), zwei Finger zoomen | ein Finger zog ein Auswahlrechteck auf; zwei Finger wählten das Objekt unter dem ersten Finger aus | behoben (Schwung nach einem Pinch: offen, S) |
| A5 | Touch: Antippen wählt, Ziehen verschiebt | gleich | gleich |
| A6 | Touch: langes Drücken öffnet ein Menü; Mehrfachauswahl möglich | fehlte | behoben: langes Drücken auf ein Objekt öffnet das Menü, auf leerer Fläche startet es ein Auswahlrechteck |

## B Auswahl

| # | Miro | tafel vorher | Status |
|---|---|---|---|
| B1 | Umschalt-/Strg-Klick ergänzt | gleich | gleich |
| B2 | Auswahlrechteck: berühren oder vollständig? | berühren genügt | unklar |
| B3 | Doppelklick in einer Gruppe wählt das Einzelelement | wählte es und startete sofort die Textbearbeitung | behoben: erst wählen, nächster Doppelklick bearbeitet |
| B4 | Esc hebt auf, Strg/Cmd+A wählt alles | gleich | gleich |
| B5 | Hover zeigt Umriss | gleich | gleich |
| B6 | Seitengriffe zum Strecken, Drehgriff | nur Ecken (Seiten nur bei Text), keine Drehung | Seitengriffe für Formen und Rahmen: behoben · Drehen: offen (L) |
| B7 | Rechtsklick öffnet ein Kontextmenü | fehlte | behoben: Menü für Objekt (Kopieren, Ausschneiden, Einfügen, Duplizieren, Ebenen, Gruppieren, Sperren, Zoomen, Löschen) und für leere Fläche (Notiz hier, Einfügen, Alles auswählen, Alles zeigen) |

## C Haftnotizen

| # | Miro | tafel vorher | Status |
|---|---|---|---|
| C1 | Notiz aus der Werkzeugleiste auf die Fläche ziehen | nur Werkzeug + Klick | offen (M) |
| C2 | Doppelklick auf leere Fläche legt Notiz an | gleich | gleich |
| C3 | Schriftgröße automatisch, Umbruch an Wortgrenzen | gleich | gleich |
| C4 | Plus-Griffe; Ziehen vom Plus-Griff legt frei ab | Klick ja, Ziehen nein | offen (M) |
| C5 | Tab legt die nächste Notiz an; Umschalt+Tab? | Tab ja | unklar (Umschalt+Tab) |
| C6 | Alt+Ziehen kopiert, Strg/Cmd+D dupliziert | gleich | gleich |
| C7 | Mehr Farben, rechteckige Notiz, Textformate, Tags, Link | 8 Farben, Größe, Ausrichtung, Abstimmen, Sperren | offen (M – L) |
| C8 | Tippen bei ausgewählter Notiz beginnt Bearbeitung | Enter oder Doppelklick | bewusst anders: kollidiert mit den Ein-Buchstaben-Kürzeln (N, T, L, F …); „Notiz anlegen, dann L für eine Linie“ würde sonst Buchstaben in die Notiz schreiben |
| C9 | Autor optional anzeigen | gespeichert, nicht angezeigt | offen (S) |
| X6 | Tab-Notiz wie Plus-Griff | übernahm Gruppe und Autor, Abstand 24 statt 32 | behoben |

## D Text · E Formen

| # | Miro | tafel vorher | Status |
|---|---|---|---|
| D1 | Textfeld wächst beim Tippen in der Breite | feste Breite 260 | offen (M) |
| D2 | Schriftart, Kursiv, Unterstrichen, Listen, Link … | nur Größe, Fett, Farbe, Ausrichtung | offen (L, Rich-Text) |
| X9 | Ausrichtung über ein Menü, auch senkrecht | Umschalter reihum | offen (S) |
| E1 | Umschalt beim Aufziehen hält gleiche Seiten | nicht ausgewertet | behoben |
| E2 | Tippen in ausgewählte Form beginnt Text | Enter oder Doppelklick | bewusst anders (wie C8) |
| E3 | Strichart, Deckkraft | fehlten | offen (M) |

## F Verbindungslinien · G Stift · H Rahmen

| # | Miro | tafel vorher | Status |
|---|---|---|---|
| F1 | Verbindungspunkte schon beim Überfahren | nur am ausgewählten Objekt | behoben (Maus; auf Touch am ausgewählten Objekt) |
| F2 | Linienarten, Spitzen, Farbe, Stärke, Strich | gleich | gleich |
| F3 | Doppelklick auf Linie: Beschriftung | fehlte | offen (M) |
| F4 | Mittelpunkt-Griff zum Biegen | fehlte | offen (M) |
| F5 | Loslassen auf leerer Fläche bietet verbundenes Objekt an | freies Ende | offen (M) |
| G1 | Formerkennung beim Zeichnen | fehlte | offen (L) |
| H1 | Rahmenformate (16:9, A4 …) | fehlten | behoben: 16:9, 4:3, 1:1, A4 quer/hoch, Handy, Tablet, Desktop in der Kontextleiste |
| H2 | Rahmenliste, Präsentation | gleich | gleich |

## I Allgemein

| # | Miro | tafel vorher | Status |
|---|---|---|---|
| I1 | Einfügen mittig am Zeiger | linke obere Ecke am Zeiger | behoben (Strg/Cmd+Umschalt+V: unklar) |
| I2 – I3 | Rückgängig pro Person, Sperren, Gruppieren | gleich | gleich |
| I4 | Hilfslinien auch für gleiche Abstände | nur Kanten und Mitten | offen (M) |
| I5 – I7 | Pfeiltasten, Löschen, Suche, Befehle | gleich | gleich |
| I8 | Link zu einem Objekt | nur Board-Link | offen (M) |
| I9 | Bilder zuschneiden | fehlte | offen (M – L) |
| I10 – I11 | Kommentare, Kürzelübersicht | gleich | gleich |
| X8 | Zoom-Prozent eingeben | nicht möglich | offen (S) |

## Touch und kleine Bildschirme

| # | Befund | Status |
|---|---|---|
| X1 | Trefferflächen für Finger zu klein (Griffe, Punkte, Linienenden, Objekte) | behoben: um 8 px größer bei Touch |
| X2 | Zweiter Finger: was der erste schon getan hat, blieb stehen | Auswahl: behoben · bereits angewandte Verschiebung: offen (S) |
| X3 | Doppeltippen auf leere Fläche hing am nativen `dblclick` (iOS unzuverlässig) | behoben: tafel erkennt das Doppeltippen selbst |
| T1 | Werkzeugleiste breiter als der Bildschirm; Rückgängig nur per Scrollen | behoben: passt ohne Scrollen; Hand und Vorlagen weichen (Vorlagen im Menü), Rückgängig/Wiederholen unten links |
| T2 | Obere Leisten überlappten, Menü-Knopf verdeckt | behoben: Teilen nur als Symbol, Board-Name kürzer |
| T3 | Tastenkürzel in Menüs auf Touch-Geräten | behoben: ausgeblendet |

## Unklar (am echten Miro prüfen)

B2 (Auswahlrechteck berühren/vollständig) · C5 (Umschalt+Tab) · I1 (Strg/Cmd+Umschalt+V) · X5 (Klick auf die Rahmenfläche wählt den Rahmen?) · X10 (Auswahlrechteck und gesperrte Objekte).

## Offen, nach Wirkung geordnet

1. Linien: Beschriftung (F3), Mittelpunkt-Griff (F4), Objekt am freien Ende (F5) – M
2. Text: Breite wächst mit (D1), Ausrichtungsmenü (X9) – M/S
3. Notizen: mehr Farben, rechteckig, Tags (C7), Autor (C9) – M/S
4. Ziehen aus Werkzeugleiste und Plus-Griff (C1, C4) – M
5. Hilfslinien für gleiche Abstände (I4) – M
6. Strichart und Deckkraft für Formen (E3) – M
7. Link zu einem Objekt (I8), Zoom-Eingabe (X8) – M/S
8. Groß: Drehen (B6), Rich-Text (D2), Formerkennung (G1), Bilder zuschneiden (I9) – L
