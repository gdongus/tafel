# Follow-up tasks from the Tafel review

The starting point is `732d95c`. All checks run locally. Every slice contains a reproducible error case and an acceptance criterion.

## S1 · Open an external file separately

When “Open as a separate board” fails because the browser cannot save the file, the previous board remains unchanged. Connected tabs receive no imported data. Tafel reports the error. Only the explicit choice “Insert into this board” may import data into the current board. When saving succeeds, Tafel opens the target board.

## S2 · Cut with a delayed clipboard

A user cuts A from the menu and selects B while the browser is still writing to the clipboard. Only A may disappear. B remains selected. Undo restores A. Locked objects stay in place.

## S3 · Error when deleting a board

In the event of an IndexedDB error, the board remains open and in “Recently opened”. The dialog allows another attempt and shows the error. No success message appears. After canceling, the user can still save changes. After a successful deletion, Tafel opens an empty board.

## S4 · Connections on JSON import

When importing an object list without a Yjs state, objects and groups receive new identifiers. Connectors follow the imported targets even when the connectors appear first in the file. Missing targets remain free endpoints. Two imports form separate groups. Complete Yjs exports keep their merging logic.

## S5 · Live synchronization between browser contexts

Two separate browser contexts open the same sharing link via the local signaling server. Each participant sees the other's note. The test uses real WebRTC, without shared storage. Document any environmental failure and how to reproduce it locally. Fix application errors and add regression tests.

### Local check of S5

`pnpm exec playwright test tests/e2e/live.spec.ts --project chromium --reporter=line` checks the complete flow with a local signaling server on port 4455. The test uses two separate browser contexts.

In the isolated cloud environment, only loopback is available. Both sides exchange offers and answers via the signaling server. Chromium cannot resolve the public STUN servers and provides no usable ICE candidate. A single `RTCPeerConnection` with a data channel and a local offer reproduces this behavior independently of Tafel.

For comparison, a local STUN service ran on `127.0.0.1:19302`. In a temporary copy of the test, an init script in both contexts changed only the ICE servers of the real `RTCPeerConnection` to `[{ urls: 'stun:127.0.0.1:19302' }]`. Chromium ran with `--allow-loopback-in-peer-connection` and `--disable-features=WebRtcHideLocalIpsWithMdns`. Both connections reached `connected` and both notes arrived. For the regular test and the published app, the normal settings still apply.
