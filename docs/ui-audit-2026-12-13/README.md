# Prüfraster zum Tafel-Vollaudit

[Ergebnisse](../ui-vollaudit-2026-12-13.md) · [Prüfplan](../ui-vollaudit-2026-12-13-plan.md)

- `geometry-matrix.ts` enthält die vollständigen Faktoren, die Schleifen und die Prüforakel für M2. Ein Beispiel: `note, star, E, E75, curve, Resize-beide`. Für den geometrischen Fall werden zwei modellierte Objekte und die angegebenen Anker erzeugt; geprüft werden Endpunkte, endliche Koordinaten und Durchquerung des Objektinneren. M1 verwendet daraus die korrekten sichtbaren Standardgriff-Koordinaten.
- `browser-docking.mjs` führt M1 paarweise in Chromium aus. Es verwendet synthetische Pointer-Ereignisse; Modell-Setup, Pointer-Capture-Attrappe und deaktivierte Zeichen-/Auswahllistener sind im Script sichtbar. Es prüft die gespeicherte Bindung, nicht jedes Pixel.
- Das Raster enthält nicht explizit alle Zeilen in Markdown, sondern erzeugt die Kombinationen deterministisch. M2 schreibt je Zustand aggregierte Zahlen, M1 je gerichtetem Objektpaar 150 Fälle mit Stichproben bei Abweichungen. Die manuell bzw. per echter Browser-Eingabe geprüften Fälle stehen separat im Ergebnisbericht.

## Reproduzieren (Linux oder WSL, separates Checkout)

1. `pnpm install --frozen-lockfile` und `pnpm build` im Checkout des geprüften Stands `adacfe8`.
2. `geometry-matrix.ts` temporär nach `tests/unit/full-ui-geometry-audit.test.ts` kopieren. `pnpm exec vitest run tests/unit/full-ui-geometry-audit.test.ts`. Die Ergebnisse und die Port-Fixtures landen unter `/tmp/tafel-audit-*`.
3. `browser-docking.mjs` temporär ins Repo-Hauptverzeichnis kopieren. `pnpm exec playwright install chromium` oder `CHROMIUM` als Pfad zu einem vorhandenen Chromium setzen. In einem zweiten Terminal `pnpm preview` starten. Danach `TAFEL_AUDIT_URL='http://127.0.0.1:4173/?sig=&local' node browser-docking.mjs`. Es entsteht `/tmp/tafel-audit-M1.ndjson`.
4. Temporäre Kopien wieder entfernen. Der normale Unit-/CI-Lauf startet diese großen Audit-Raster nicht.

## Ergebnisdateien und Darstellungsraster

- [M1 je Objektpaar](docking-results.csv) enthält die Ergebnisse für alle 324 Paare. Wenn `passed=n=150`, haben pro Paar alle Kombinationen bestanden.
- [M2 je Layoutzustand und Stil](geometry-results.csv) enthält die vollständige Tabelle der aggregierten Warnungen. Überlappungen und synthetische Anker sind keine direkte Feldfehlerquote.
- `visual-matrix.mjs` führt M4 in Chromium aus. Wie bei M1 im Repo-Stamm kopieren und `TAFEL_AUDIT_URL` auf die lokale Vorschau setzen. Prüft Figurenerzeugung, Stylewerte und unveränderte Pfadgeometrie; kein Vollpixelvergleich.
- M1 kann mit `AUDIT_RESUME=1` am letzten vollständig protokollierten Objektpaar fortsetzen. Werkzeuge zur Darstellung und Undo-Aufzeichnung werden im synthetischen Lauf nicht benötigt und für den Schnelllauf abgeschaltet. Das ändert die geprüfte Bindungs- und Pointerlogik nicht. Nicht auf produktiven Boards ausführen.

## Einen einzelnen M2-Fall wiederholen

Nach dem Kopieren der Geometry-Datei nach `tests/unit/full-ui-geometry-audit.test.ts`:

```bash
TAFEL_AUDIT_CASE='note,N,star,E75,elbow,SE' pnpm exec vitest run tests/unit/full-ui-geometry-audit.test.ts
cat /tmp/tafel-audit-M2-case.json
```

Format: `Quelltyp,Quellanker,Zieltyp,Zielanker,Linienart,Layoutzustand`. Die Namen entsprechen exakt den Arrays in der Datei (`E` ist rechts/Osten). Ein ungültiges oder nicht vorhandenes Tupel lässt den Replay-Test scheitern, statt 0 Fälle zu melden. Einzelreplays überschreiben nicht die Gesamtausgabe. [Drei durchgeführte Beispielreplays](case-replays.ndjson).
