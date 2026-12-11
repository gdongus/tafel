# Review-Slices für Tafel

Ausgangsstand ist `732d95c`. Alle Prüfungen laufen lokal. Jeder Slice enthält einen reproduzierbaren Fehlerfall und ein Abnahmekriterium.

## S1 · Fremde Datei getrennt öffnen

Wenn „Als eigenes Board öffnen“ am Browserspeicher scheitert, bleibt das bisherige Board unverändert. Auch ein verbundener Tab erhält keine importierten Daten. Tafel meldet den Fehler. Erst die ausdrückliche Wahl „In dieses Board einfügen“ darf die Daten übernehmen. Bei erfolgreichem Speichern öffnet Tafel das Zielboard.

## S2 · Ausschneiden bei verzögerter Zwischenablage

Eine Person schneidet A über das Menü aus und markiert B, während der Browser die Zwischenablage freigibt. Nur A darf verschwinden. B bleibt ausgewählt. Rückgängig stellt A wieder her. Gesperrte Objekte bleiben erhalten.

## S3 · Fehler beim Löschen eines Boards

Bei einem Fehler von IndexedDB bleibt das Board geöffnet und in „Zuletzt geöffnet“. Der Dialog erlaubt einen weiteren Versuch und zeigt den Fehler. Es erscheint keine Erfolgsmeldung. Nach Abbruch bleiben weitere Änderungen speicherbar. Nach erfolgreicher Löschung öffnet Tafel ein leeres Board.

## S4 · Verbindungen beim JSON-Import

Beim Import einer Objektliste ohne Yjs-Zustand erhalten Objekte und Gruppen neue Kennungen. Linien folgen den neu importierten Zielen, auch wenn sie in der Datei vor den Zielen stehen. Fehlende Ziele bleiben freie Endpunkte. Zwei Importe bilden getrennte Gruppen. Vollständige Yjs-Exporte behalten ihre Zusammenführungslogik.

## S5 · Live-Synchronisation zwischen Browser-Kontexten

Zwei getrennte Browser-Kontexte öffnen denselben Freigabelink über den lokalen Signaling-Dienst. Beide sehen jeweils die Notiz der anderen Seite. Der Test verwendet echtes WebRTC, ohne gemeinsamen Speicher. Bei einem Umgebungsfehler werden Ursache und lokaler Prüfweg dokumentiert. Bei einem Anwendungsfehler wird die Ursache mit Regressionstest behoben.

### Lokale Prüfung von S5

`pnpm exec playwright test tests/e2e/live.spec.ts --project chromium --reporter=line` prüft den vollständigen Ablauf mit einem lokalen Signaling-Dienst auf Port 4455. Der Test nutzt zwei getrennte Browser-Kontexte.

In der isolierten Cloud-Umgebung steht nur Loopback zur Verfügung. Beide Seiten tauschen Angebote und Antworten über den Signaling-Dienst aus. Chromium kann die öffentlichen STUN-Server nicht auflösen und stellt keinen nutzbaren ICE-Kandidaten bereit. Das lässt sich mit einer einzelnen `RTCPeerConnection` samt Datenkanal und lokalem Angebot auch ohne Tafel beobachten.

Für die Gegenprobe lief ein lokaler STUN-Dienst auf `127.0.0.1:19302`. In einer temporären Kopie des Tests setzte ein Init-Skript in beiden Kontexten ausschließlich die ICE-Server der echten `RTCPeerConnection` auf `[{ urls: 'stun:127.0.0.1:19302' }]`. Chromium lief dafür mit `--allow-loopback-in-peer-connection` und `--disable-features=WebRtcHideLocalIpsWithMdns`. Beide Verbindungen erreichten `connected`, beide Notizen kamen an. Für den regulären Test und die veröffentlichte App gelten weiterhin die normalen Einstellungen.
