# Tafel – Übergabe an Codex

Stand vom 11. Dezember 2026 auf main, Designstand 324fb3b. Projektregeln und Zuständigkeiten stehen in AGENTS.md.

## Nächster Schritt

Der Unterschied zwischen dem alten und dem neuen Design war dem Nutzer zu gering. Besprochen sind drei deutlich verschiedene visuelle Entwürfe vor der nächsten Implementierung. Eine Richtung ist noch nicht ausgewählt.

- Minimal Premium mit reduzierten Werkzeugen und präziser Typografie
- Creative Studio mit lebendigen Farben und markanten Frames
- Modern Professional mit klarer Hierarchie und gruppierten Werkzeugen

Für den Vergleich dasselbe Retro-Board mit drei Spalten, mehreren Notizen und einer Auswahl verwenden. Toolbar, Notizen, Frame-Titel und Kontextleiste sollen sich sichtbar unterscheiden. Miro dient als Referenz für die Bedienung. Die durchgehenden Mittellinien über Objekten sind gewünscht.

## Aktueller Stand

D1 bis D9 umfassen Farben, Typografie, Icons, Papierkanten, Auswahl, Übergänge, Raster und Frames, dunkles Design und optionalen Fokusmodus im Board-Menü. Der letzte lokale Build ergab 304.056 Byte als einzelne HTML-Datei. Ziel unter 300 KiB, Obergrenze 310 KiB. Keine neuen Laufzeitabhängigkeiten. Tests und Leistungsmessungen lokal halten, GitHub Pages beibehalten.

128 Unit-Tests bestanden. In Chromium einschließlich iPhone- und Android-Profilen gab es sporadische Fehler beim Erstellen einer zweiten Notiz, die Nachtests bestanden. Live-Synchronisation gelang nur im Diagnoselauf mit lokalem STUN-Server. WebKit war nicht verfügbar. Bei 1.000 Objekten und vierfacher CPU-Drosselung stieg die CPU-Zeit beim Ziehen von 4,55 auf 6,98 ms pro Bild. 60 fps auf echter Hardware sind ungeprüft.

## Muse in einer neuen Umgebung

Codex koordiniert. Der externe Worker scripts/worker/run-muse.sh nutzt standardmäßig muse-ember-1.1 mit Aufwand max über das Muse-Abo. Details stehen in scripts/worker/README.md. Die CLI, ihre Anmeldung und der Netzwerkzugang zu Muse sind umgebungsspezifisch. Bei fehlender Anmeldung ist muse login in der Zielumgebung vorgesehen. Keine Anmeldedaten aus anderen Umgebungen kopieren. Der Wrapper setzt einen isolierten Container voraus, da die eigene Muse-Sandbox und Rückfragen deaktiviert sind.
