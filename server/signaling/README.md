# Running the tafel signaling server

A Cloudflare Worker that speaks the protocol of the public [y-webrtc](https://github.com/yjs/y-webrtc) signaling server (`subscribe`/`unsubscribe`/`publish`/`ping` as JSON over WebSocket). It runs at `wss://tafel-signaling.tafel.workers.dev` and is preset in tafel (`DEFAULT_SIGNALING` in `src/collab/collab.ts`). It replaces the public server `wss://y-webrtc-eu.fly.dev`.

## How signaling works

- It forwards signaling messages between browsers subscribed to the same topic (room identifier) so they can establish a WebRTC connection.
- It sees **no board content**. The actual board data then travels directly from browser to browser (WebRTC). Only the room identifiers are visible, and the IP addresses of the connecting users, as with any web server.
- It **stores nothing**. The server does not log messages or IP addresses. A single Durable Object keeps topics and the IP address in memory for the lifetime of the connection to enforce connection limits.
- The Durable Object uses the Western Europe location hint (`locationHint: 'weur'`).
- WebSocket upgrades are accepted only from permitted origins (see `ALLOWED_ORIGINS` below), otherwise `403`.

## Costs and limits (free plan)

The server is designed to stay within the free plan. WebSocket hibernation wakes the Durable Object only for real messages, and pings are not delivered at all. The prices and limits in the Cloudflare documentation are authoritative (check the status when setting it up).

- Workers. <https://developers.cloudflare.com/workers/platform/pricing/>
- Durable Objects. <https://developers.cloudflare.com/durable-objects/platform/pricing/>

On the free plan the Durable Object is bound to the SQLite class (hence `new_sqlite_classes` in the `wrangler.toml`) and the number of requests per day is limited (according to the documentation 100,000/day for Workers, with WebSocket messages added for Durable Objects). Experience shows that this is enough for normal tafel use. If the limit is exceeded, Cloudflare rejects new requests without additional charges.

The hard limits in `hub.ts` also apply.

- at most 64 KiB per message,
- at most 32 topics per connection,
- topics at most 200 characters,
- at most 400 messages in a row and 20 per second per connection. Above that the connection is dropped with code 1008,
- at most 32 connections per IP address (otherwise 429) and
- 2000 connections in total (otherwise 503).

The IP address of a connection is held at the socket for the per IP limit only for as long as the connection exists. It is neither stored nor logged. The limits slow down abuse from individual connections and addresses. They do not protect against a distributed attack from many addresses. In that case only the Cloudflare daily quota applies.

## Setup

1. Create a free account at <https://dash.cloudflare.com/sign-up>
2. From the repository root, run `cd server/signaling`
3. Sign in with `npx wrangler login` (a browser opens)
4. Deploy with `npx wrangler deploy --config wrangler.toml` (`--config` is needed. Without it Wrangler follows the redirect from the root directory (`.wrangler/deploy/config.json`) and deploys the app `tafel` instead of this server.) The output must show `Uploaded tafel-signaling` and the binding `env.ROOM (SignalingRoom)`.
5. Note the displayed URL, for example `https://tafel-signaling.<account>.workers.dev`. With an account other than the preset one, enter the address `wss://tafel-signaling.<account>.workers.dev` in `DEFAULT_SIGNALING` (`src/collab/collab.ts`) or adopt it in the board under Share → Advanced → Signaling servers (local storage `tafel.signaling`).
6. Adjust the origin list. Under `[vars] ALLOWED_ORIGINS` in the `wrangler.toml` are the origins from which WebSocket connections are allowed (comma separated. `null` stands for locally opened HTML files). After a change run `npx wrangler deploy --config wrangler.toml` again.

## Checking

- Open the Worker URL in the browser. The response must be `okay` (normal HTTP access without a WebSocket upgrade).
- Connect two people in the board. Check that the signaling indicator shows a connection and that each participant sees the other’s changes.

## Local development

- `npx wrangler dev --config wrangler.toml` starts the Worker locally (no account needed).
- Logic tests with `pnpm exec vitest run tests/unit/signaling.test.ts` (against `hub.ts`, without a Worker runtime).
