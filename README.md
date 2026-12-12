# tafel

Ein Whiteboard für kleine Teams: unendliche Fläche, Notizen, Formen, Linien, Stift, Frames, Kommentare – live gemeinsam bearbeiten, ohne eigenen Server.

- Die ganze App ist **eine einzige HTML-Datei** (`dist/index.html`, rund 294 kB). Öffnen genügt, auch ohne Internet.
- Zusammenarbeit **Peer-to-Peer** (WebRTC) mit Ende-zu-Ende-Verschlüsselung; der Schlüssel steht nur im Link (`#…`) und geht nie an einen Server.
- Das Board wird im Browser gespeichert (IndexedDB) und lässt sich **als HTML-Datei mit Inhalt** weitergeben; beim Öffnen werden Stände verlustfrei zusammengeführt.
- Export als **PNG, JPG, PDF** (eine Seite pro Frame), HTML und JSON.
- Aussehen anpassen ohne Code: alle Farben, Schriften und Abstände stehen in `src/styles/theme.css`; nach einer Änderung dort neu bauen (`pnpm build`). In der fertigen Datei steht das Theme komprimiert in der Nutzlast.

## Funktionen

| Bereich | Was es gibt |
|---|---|
| Fläche | Verschieben (Trackpad, Leertaste, mittlere Maustaste, Touch), Zoom zum Zeiger, Minikarte, letzte Ansicht pro Board |
| Objekte | Notizen (Schriftgröße passt sich an, 8 Farben, Abstimmen), Text, 8 Formen mit Text, Verbindungslinien (gerade, rechtwinklig, Kurve; an Objekte gebunden), Stift und Textmarker, Radierer, Frames, Bilder (Einfügen, Ziehen, Kopieren), Kommentare, Sticker |
| Bearbeiten | Kontextleiste je Auswahl, Plus-Griffe für die nächste Notiz oder verbundene Form, Hilfslinien und Einrasten, Mehrfachauswahl, Gruppieren, Ausrichten/Verteilen, Sperren, Ebenen, Duplizieren, Kopieren/Einfügen, Rückgängig nur für eigene Schritte |
| Zusammenarbeit | Live-Cursor, Auswahl der anderen, „schreibt …“-Hinweis, Folgen-Modus, gemeinsamer Timer, Verbindung auch per Copy-Paste ohne Vermittlungsdienst |
| Ordnung | Vorlagen (Retro, Kanban, Brainstorming, SWOT, Ablauf), Frames-Liste, Präsentationsmodus (Frame für Frame), Befehlspalette (`Strg/⌘+K`), Textsuche (`Strg/⌘+F`), Tastenkürzel (`?`) |
| Darstellung | Hell und dunkel (oder wie System), WebGL (PixiJS) mit Ausblenden außerhalb der Ansicht und Detailstufen |

## Entwicklung

```bash
pnpm install
```

```bash
pnpm dev
```

```bash
pnpm build
```

```bash
pnpm test
```

`pnpm test` führt Typprüfung, Unit-Tests (Vitest) und Browser-Tests (Playwright) aus. Das Playwright-Projekt `webkit` (WebKit-Kurzlauf) braucht ein installiertes WebKit (`pnpm exec playwright install webkit`); ohne WebKit schlägt `pnpm test` im `webkit`-Lauf fehl – dann die Projekte `chromium`, `iphone` und `android` ausführen. Leistungsmessung: [`docs/performance.md`](docs/performance.md).

## Dokumente

- Plan, Entscheidungen, UX-Leitlinien: [`docs/plan.md`](docs/plan.md)
- Leistung und Messverfahren: [`docs/performance.md`](docs/performance.md)
- Abgleich mit Miro (Bedienung, Befunde, offene Punkte): [`docs/miro-abgleich.md`](docs/miro-abgleich.md)
- Design-Vorlage: [`design/vorlage.html`](design/vorlage.html)
- Regeln für Agenten und delegierte Worker: [`AGENTS.md`](AGENTS.md), [`scripts/worker/README.md`](scripts/worker/README.md)

## Datenschutz

Boards liegen nur im Browser (IndexedDB) und in Dateien, die man selbst exportiert. Live-Zusammenarbeit ist pro Board aus, bis man sie im Teilen-Fenster einschaltet (oder beim Öffnen eines fremden Links zustimmt); erst dann verbindet sich der Browser mit dem Vermittlungsdienst und den STUN-Servern. Der Inhalt ist zwischen den Browsern Ende-zu-Ende verschlüsselt, und der Zugangsschlüssel steht nur im Link hinter dem # – er geht nie an einen Server. Der Vermittlungsdienst sieht die IP-Adresse und eine Raumkennung, die aus der Board-ID abgeleitet ist, die STUN-Server sehen die IP-Adresse, und GitHub Pages protokolliert die IP-Adresse beim Laden der Seite. Tabs desselben Browsers synchronisieren sich ohne Server. Die App zeigt das unter Menü → Datenschutz. Eine vollständige Datenschutzerklärung mit Verantwortlichem fehlt noch.

## Lizenz

tafel steht unter der [MIT-Lizenz](LICENSE) (Copyright (c) 2026 tafel authors). Wer ein Board als HTML-Datei weitergibt, gibt damit auch die App weiter; der nötige Lizenzhinweis steht schon in jeder Datei.

## Lizenzen von Drittbibliotheken

Alle eingebundenen Bibliotheken stehen unter freizügigen Lizenzen (MIT, BSD-3-Clause, ISC). Ihre Copyright-Hinweise und Lizenztexte stehen beim Bauen als kompakter Block (jeder Lizenztext nur einmal, rund 10 kB) als Kommentar im Kopf von `dist/index.html` (direkt nach der Zeichensatzangabe), einschließlich der Bibliotheken, die `simple-peer` fertig eingebündelt mitbringt, gehen damit in jedes exportierte Board mit und sind in der App unter Menü → Lizenzen lesbar. Notizen und Formen nutzen einen eingebetteten Zeichensatz von Roboto 350 (SIL Open Font License 1.1, [Lizenz](src/fonts/OFL.txt) auch unter Menü → Lizenzen). Er enthält druckbare ASCII-Zeichen, deutsche Umlaute, ß, das Eurozeichen und ausgewählte Satzzeichen. Für weitere Zeichen und die übrige Oberfläche nutzt tafel Systemschriften. Die Symbole sind eigene Zeichnungen.
