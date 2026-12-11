# Leistung

Ziel (aus [`plan.md`](plan.md)): flüssig auf 7 Jahre alten Rechnern. Referenz ist ein MacBook mit **4-facher CPU-Drosselung** in den Chrome-Entwicklerwerkzeugen; gemessen wird automatisch mit `pnpm perf`.

## Messverfahren

```bash
pnpm build
```

```bash
pnpm preview
```

```bash
pnpm perf 1000 3000
```

`scripts/perf.mjs` öffnet `?perf=N` (ein deterministisch erzeugtes Board: 60 % Notizen, 20 % Formen, 10 % Texte, 10 % Verbindungslinien), drosselt die CPU per Chrome DevTools Protocol auf ¼ und spielt drei Szenarien ab, jeweils dreimal (Median):

| Szenario | Was passiert |
|---|---|
| Verschieben | Ansicht bei 100 % über das Board bewegen (120 Bilder) |
| Ziehen | 20 Notizen gleichzeitig verschieben, mit Linien (90 Bilder) – wie Ziehen einer Auswahl |
| Zoom | von 15 % auf 160 % und zurück, aus der Übersicht (120 Bilder) |

Gemessen wird die **Hauptthread-Zeit pro Bild** (JavaScript + Layout + Style aus `Performance.getMetrics`) und die Renderzeit von tafel pro Bild (p50/p95). Für 60 Bilder pro Sekunde stehen 16,7 ms je Bild zur Verfügung, davon braucht der Browser selbst einen Teil.

**Grenze dieser Umgebung:** Die Messungen laufen in einem Container ohne Grafikkarte. WebGL wird dort in Software (SwiftShader) berechnet und jedes Bild zurückgelesen; die Bildabstände (FPS) sind deshalb nicht aussagekräftig und werden nicht als Ergebnis berichtet. Die Hauptthread-Zeit hängt davon kaum ab. Eine Messung auf echter Hardware (MacBook, 4× Drosselung im Performance-Panel) steht noch aus.

## Ergebnisse

Hauptthread-Zeit in ms pro Bild bei 4× Drosselung (Median aus drei Läufen), Speicher als JS-Heap nach dem Laden. Gemessen am 2026-12-10 in dieser Container-Umgebung.

| Stand | Objekte | Laden | Verschieben | Ziehen | Zoom | Heap |
|---|---|---|---|---|---|---|
| Ausgangsstand | 1000 | 3,5 s | 9,6 | 5,5 | 20,7 | 25,8 MB |
| Ausgangsstand | 3000 | 4,8 s | 19,9 | 9,7 | 31,6 | 54,7 MB |
| Runde 1: Kamera als Render-Gruppe, Text-Nachschärfen in Raten | 1000 | – | 5,3 | 5,8 | 16,0 | 25,8 MB |
| Runde 1 | 3000 | – | 7,5 | 9,0 | 22,9 | 56,3 MB |
| Runde 2: kein Neu-Ausblenden pro Änderung, Rückwärtsindex für Linien | 1000 | – | 5,5 | 4,9 | 17,1 | 25,8 MB |
| Runde 2 | 3000 | – | 8,2 | 7,2 | 25,7 | 56,9 MB |
| **Runde 3: geteilte Geometrie und Stile, gestaffelte Text-Erstrasterung** | 1000 | 3,2 s | 5,0 | 4,8 | 23,5 | 23,6 MB |
| **Runde 3** | 3000 | 4,9 s | 8,9 | 7,4 | 22,9 | 49,6 MB |
| Runde 4 (verworfen): Text-Budgets 12 statt 32/24 | 1000 | 3,2 s | 5,2 | 4,7 | 22,0 | 23,5 MB |
| Runde 4 (verworfen) | 3000 | 5,1 s | 9,5 | 8,8 | 28,1 | 48,6 MB |

Ausgeliefert ist **Runde 3**. Gegenüber dem Ausgangsstand bei 3000 Objekten: Verschieben −55 %, Ziehen −24 %, Zoom −28 %, Speicher −9 %. Verschieben und Ziehen liegen damit auch bei 3000 Objekten unter 16,7 ms pro Bild. Zoom ist der teuerste Fall, weil Texte nach dem Zoomen in neuer Auflösung gerastert werden; dieses Nachschärfen ist über mehrere Bilder verteilt, sodass die Bewegung selbst flüssig bleibt und Texte kurz unscharf sind. Die Zoom-Werte schwanken zwischen Läufen um etwa ±3 ms (bei 1000 Objekten in Runde 3 höher als in Runde 2, bei 3000 niedriger). Runde 4 wurde verworfen: kein klarer Gewinn, aber Texte erscheinen sichtbar langsamer.

Profil (Runde 3): Den größten Anteil hat in dieser Umgebung das Zurücklesen der Software-GPU; im JavaScript dominieren Text-Rasterung (`fillText`, Textmaße, Textur-Upload) und Pixis Sammeln der sichtbaren Objekte.

## Was die Leistung trägt

- **Zeichnen nur bei Bedarf:** kein Dauer-Ticker; ein Bild entsteht nur nach einer Änderung (Kamera, Board, Auswahl).
- **Kamera als eigene Render-Gruppe:** Verschieben und Zoomen ändern eine Matrix auf der GPU, nicht die Transformation jedes Objekts.
- **Ausblenden außerhalb der Ansicht** (mit Rand), **Detailstufen**: Texte unter 3,5 px Bildschirmgröße werden nicht gezeichnet.
- **Textauflösung passend zum Zoom**, nach dem Zoomen schrittweise nachgeschärft (höchstens 24 Texte pro Bild); neue Texte werden gestaffelt erstmals gerastert (höchstens 32 pro Bild).
- **Schneller Weg beim Verschieben:** Ändert sich nur die Position, wird nichts neu gezeichnet; Linien werden über einen Rückwärtsindex nur dann neu berechnet, wenn ihre Endpunkte sich bewegen.
- **Geteilte Ressourcen:** Notizen gleicher Größe und Farbe teilen sich eine Geometrie, gleiche Schriftstile ein Stilobjekt; Schatten sind eine 9-Slice-Textur.
- **Kantenglättung (MSAA) ist immer an.** Anfangs war sie auf Displays ab 2× Pixeldichte abgeschaltet, um Füllrate zu sparen; Safari auf dem iPhone ließ dann dünne Konturen weg (2026-12-11). `?aa=0` schaltet sie für Vergleichsmessungen ab.
- **Modelländerungen höchstens einmal pro Bild** beim Ziehen und Zeichnen; Cursor-Updates an andere höchstens 25-mal pro Sekunde.
- **Letzte Ansicht pro Board** wird beim Öffnen wiederhergestellt.

## Größe

Die gebaute `dist/index.html` ist rund 294 kB groß (Budget 310 kB, in der CI geprüft), davon gut die Hälfte PixiJS. Pixi läuft nur mit WebGL: Die Ausweich-Renderer (WebGPU, Canvas) und Pixis Ereignis-, Filter-, Barrierefreiheits- und DOM-Erweiterungen ersetzt der Build durch leere Module (`vite.config.ts`, `pixiWebglOnly`); das spart rund 140 kB. Ohne WebGL startet tafel nicht und sagt das. CSS und App-Code liegen zusammen in einer Nutzlast in der Datei: vor dem Code die `<style>`-Elemente, dann ein NUL-Trenner. Drei Schritte haben sie von 374 kB auf 294 kB geschrumpft (gemessen): Base122 statt Base64 rund −46 kB, das CSS in der Nutzlast statt als Klartext rund −23 kB und Zopfli (15 Iterationen, `@gfx/zopfli` nur im Build) statt zlib Stufe 9 rund −11 kB; der Build dauert für Zopfli rund 3,5 s länger (gesamt 1,4 s → 4,9 s). Beim Start entpackt der Browser die Nutzlast (`DecompressionStream`), setzt die Styles in den `<head>` ein und führt den Code aus; GitHub Pages komprimiert die Übertragung ohnehin, sodass sich an der Ladezeit kaum etwas ändert – gemessen bei 4-facher CPU-Drosselung über je fünf Läufe: Median bis `window.tafel` existiert 1,33 s statt 1,47 s vorher (Container ohne Grafikkarte, Durchlaufzeiten schwanken stärker als diese Differenz).
