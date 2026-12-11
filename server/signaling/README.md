# tafel-signaling: eigener Vermittlungsdienst

Ein Cloudflare Worker, der das Protokoll des öffentlichen
[y-webrtc](https://github.com/yjs/y-webrtc)-Vermittlungsdienstes spricht
(`subscribe`/`unsubscribe`/`publish`/`ping` per JSON über WebSocket).
Er läuft unter `wss://tafel-signaling.tafel.workers.dev` und ist in tafel
voreingestellt (`DEFAULT_SIGNALING` in `src/collab/collab.ts`); er
ersetzt den öffentlichen Dienst `wss://y-webrtc-eu.fly.dev`.

## Was der Dienst tut — und was nicht

- Er leitet Signaling-Nachrichten zwischen den Browsern weiter, die am
  selben Thema (Raumkennung) abonniert sind — als WebRTC-Brücken, damit
  sich die Boards verbinden können.
- Er sieht **keine Board-Inhalte**: Die eigentlichen Board-Daten laufen
  danach direkt von Browser zu Browser (WebRTC). Zu sehen sind nur die
  Raumkennungen und — wie bei jedem Webserver — die IP-Adressen der
  Verbindenden.
- Er **speichert nichts**: keine Nachrichten, keine Protokolle mit
  Inhalten oder IP-Adressen. Die Themen einer Verbindung und ihre
  IP-Adresse (für die Begrenzung pro IP-Adresse) liegen nur im
  Arbeitsspeicher des einen Durable Objects und sind nach dem
  Schließen der Verbindung weg.
- Alles läuft in einem einzigen Durable Object mit Standort-Hinweis Westeuropa
  (`locationHint: 'weur'`); gespeichert wird nichts.
- WebSocket-Upgrades werden nur von erlaubten Herkünften angenommen
  (siehe `ALLOWED_ORIGINS` unten), sonst `403`.

## Kosten und Grenzen (kostenloser Tarif)

Der Dienst ist darauf ausgelegt, im kostenlosen Tarif zu bleiben:
WebSocket-Hibernation weckt das Durable Object nur bei echten
Nachrichten, und Pings werden gar nicht erst zugestellt.
Maßgeblich sind die Preise und Grenzen in der Cloudflare-Doku
(Stand bei der Einrichtung prüfen):

- Workers: <https://developers.cloudflare.com/workers/platform/pricing/>
- Durable Objects: <https://developers.cloudflare.com/durable-objects/platform/pricing/>

Im Gratis-Tarif ist das Durable Object an die SQLite-Klasse gebunden
(darum `new_sqlite_classes` in der `wrangler.toml`) und die Zahl der
Anfragen pro Tag ist begrenzt (laut Doku 100.000/Tag für Workers,
bei Durable Objects kommen WebSocket-Nachrichten hinzu). Für normale
tafel-Nutzung reicht das erfahrungsgemäß; bei Überschreitung lehnt
Cloudflare neue Anfragen ab, statt dass Kosten entstehen.

Zusätzlich gelten die harten Grenzen in `hub.ts`:

- höchstens 64 KiB pro Nachricht,
- höchstens 32 Themen pro Verbindung,
- Themen höchstens 200 Zeichen,
- höchstens 400 Nachrichten am Stück und 20 pro Sekunde pro
  Verbindung — darüber wird die Verbindung mit Code 1008 getrennt,
- höchstens 32 Verbindungen pro IP-Adresse (sonst 429) und
- 2000 Verbindungen insgesamt (sonst 503).

Die IP-Adresse einer Verbindung liegt für die Begrenzung pro IP nur
so lange am Socket, wie die Verbindung besteht; gespeichert oder
protokolliert wird sie nicht.
Die Grenzen bremsen Missbrauch von einzelnen Verbindungen und
Adressen; gegen einen verteilten Angriff aus vielen Adressen
schützen sie nicht, dann greift nur das Tageskontingent von
Cloudflare.

## Einrichten (ohne Cloudflare-Erfahrung)

1. Kostenloses Konto anlegen: <https://dash.cloudflare.com/sign-up>
2. In dieses Verzeichnis wechseln: `cd server/signaling`
3. Anmelden: `npx wrangler login` (Browser öffnet sich)
4. Bereitstellen: `npx wrangler deploy --config wrangler.toml`
   (`--config` ist nötig: Ohne die Angabe folgt Wrangler der
   Umleitung aus dem Wurzelverzeichnis (`.wrangler/deploy/config.json`)
   und stellt statt dieses Dienstes die App `tafel` bereit.)
   Die Ausgabe muss `Uploaded tafel-signaling` und die Bindung
   `env.ROOM (SignalingRoom)` zeigen.
5. Die angezeigte URL notieren, etwa
   `https://tafel-signaling.<konto>.workers.dev`. Bei einem anderen
   Konto als dem voreingestellten die Adresse
   `wss://tafel-signaling.<konto>.workers.dev` in `DEFAULT_SIGNALING`
   (`src/collab/collab.ts`) eintragen oder im Board unter Teilen →
   Erweitert → Vermittlungsdienste übernehmen (lokaler Speicher
   `tafel.signaling`).
6. Herkunftsliste anpassen: Unter `[vars] ALLOWED_ORIGINS` in der
   `wrangler.toml` stehen die Origins, von denen WebSocket-Verbindungen
   erlaubt sind (kommagetrennt; `null` steht für lokal geöffnete
   HTML-Dateien). Nach einer Änderung erneut
   `npx wrangler deploy --config wrangler.toml` ausführen.

## Prüfen

- Die Worker-URL im Browser öffnen: Antwort muss `okay` sein
  (normaler HTTP-Zugriff ohne WebSocket-Upgrade).
- Im Board zu zweit verbinden: Signaling-Anzeige muss „verbunden“
  zeigen und Änderungen des einen Boards kommen im anderen an.

## Entwicklung lokal

- `npx wrangler dev --config wrangler.toml` startet den Worker lokal
  (kein Konto nötig).
- Logik-Tests: `pnpm exec vitest run tests/unit/signaling.test.ts`
  (gegen `hub.ts`, ohne Worker-Laufzeit).
