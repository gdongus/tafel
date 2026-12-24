# tafel

tafel is an infinite whiteboard for small teams. Draw, take notes, connect shapes and work together live. You can use it without running a server or creating an account.

[Open tafel on GitHub Pages](https://gdongus.github.io/tafel/) or open a built `dist/index.html` in your browser. The **entire app fits in one HTML file** and works offline.

## Using a board

- Use the left toolbar to create objects. Open **Menü** at the top of the toolbar to rename the board or browse **Frames**. Click the zoom percentage for zoom levels, **Alles zeigen** and **Minikarte**.
- Select an object to show its controls above it. Near an edge the controls move below or beside the selection. **Mehr → Sperren** locks the selection.
- Press `N`, click the canvas and start typing. Use the plus handle to add a nearby note. Press `?` for **Keyboard shortcuts**.
- Double-click a tool to keep placing shapes, notes, text, stickers or arrows. A lock marks the active tool. Press `Esc` to return to selection. Hold Space and drag to pan outside text editing.
- Press `L` and click the start and end of an arrow, or drag between them. Press `Esc` to cancel the preview. The four edge dots keep a fixed anchor. The center dot automatically chooses the side facing the other end. Straight arrows keep their fixed anchors when objects move, so the segment can cross either object.
- **Porzellan** is the default color scheme. Open **Menü → Farbschema** to choose Porzellan, Lagune, Aprikose, Dämmerung, Sonne, Plakat, Herbst or Sorbet. Each has four families of five shades. **Klassisch** restores the original ten colors. The browser remembers this setting locally, so collaborators can use different schemes on the same board.
- Choose the rainbow **+** in a palette to set a custom color. Enter six HEX digits or eight including opacity, or use the eyedropper on the board. Click outside or confirm to apply the preview in one undo step. Press `Esc` to cancel. Custom colors stay fixed across schemes. The browser remembers the last ten.
- In the selection tool, click or tap an object to select it. Use the mouse wheel to zoom toward the pointer, and Shift + wheel to pan horizontally. Pan freely with Space + drag, a right-button drag, or two-finger scrolling on a trackpad. Pinch to zoom on a trackpad or touchscreen; drag the empty canvas to pan on touchscreens.
- Select a connector and drag the middle to move a segment or reshape a curve. Drag an outer segment to add bends, or slide an endpoint along the edge of an object. Choose **Automatische Linienführung** to reset the route.
- Double-click or double-tap a connector to add a label. Drag the label to reposition it. Edit it again and clear the text to remove it.
- Browse the scrollable emoji grid in the sticker picker. For variants such as skin tones or flags, enter one emoji using your device's emoji keyboard or paste it into the field.
- The browser saves your board in IndexedDB. To keep a backup or share a copy, save the board as **HTML**. The file includes the app and board content. Opening copies of the same board merges their changes.
- For live collaboration, share the board link. Browsers connect directly over WebRTC with end-to-end encryption. The access key stays in the link fragment (`#…`). Anyone with the full link has the key.
- Export to PNG, JPG, vector PDF (embedded Roboto, selectable text and optional per-frame pages), HTML or JSON.
- Export to [PowerPoint](docs/powerpoint.md) as editable elements or one SVG per slide, with a PNG fallback.

## Features

| Area | Features |
|---|---|
| Canvas | Pan with a trackpad, Space and drag, the middle mouse button or touch. Zoom toward the pointer, navigate with the minimap and resume each board at its last viewport. |
| Objects | Notes with automatic text sizing, up to twenty colors and voting. Text, eight shapes with labels, straight, elbow and curved connectors that attach to objects, pen, highlighter, eraser, frames, images, comments and stickers. Add images by inserting, dragging or pasting. |
| Editing | Context bar for the selection, plus handles for adjacent notes and connected shapes, guides, snapping, multi-selection, grouping, alignment, distribution, locking, layer order, duplication, copy and paste. Undo affects only your own changes. |
| Collaboration | Live cursors, other people's selections, typing indicators, follow mode, shared timer and manual connection by copy and paste without a signaling server. |
| Organization | Retrospective, Kanban, brainstorming, SWOT and flowchart templates, frame list, frame-by-frame presentations, command palette (`Ctrl/⌘+K`) and text search (`Ctrl/⌘+F`). |
| Display | Light, dark or system theme. PixiJS renders with WebGL, skips offscreen objects and adjusts detail to the zoom level. |

Most controls are in German. The board menu includes **Keyboard shortcuts**, **Privacy** and **Licenses** in English.

## Development

```bash
pnpm install
pnpm dev
```

Build and test locally.

```bash
pnpm build
pnpm test
```

`pnpm test` runs TypeScript checks, Vitest unit tests and Playwright browser tests. Install WebKit with `pnpm exec playwright install webkit` for the `webkit` smoke tests. If WebKit is unavailable, the full command fails at that project. Run the available checks separately.

```bash
pnpm exec tsc --noEmit
pnpm exec vitest run
pnpm exec playwright test --project=chromium --project=iphone --project=android
```

To customize the appearance, edit the colors, fonts and spacing in `src/styles/theme.css` and run `pnpm build`. The built file contains the compressed theme. The size limit for `dist/index.html` is 320 KiB (327,680 bytes).

## Documentation

- [Project plan, decisions and interaction guidelines](docs/plan.md)
- [Performance and benchmarking](docs/performance.md)
- [Miro interaction comparison and open questions](docs/miro-abgleich.md)
- [Interactive design reference](design/vorlage.html)
- [Project review](docs/review-2026-12-11.md) and [follow-up work](docs/slices-review.md)
- [Signaling server setup](server/signaling/README.md)
- [Agent guidelines](AGENTS.md), [delegated workers](scripts/worker/README.md) and [handoff](HANDOFF.md)
- [Embedded Roboto font](src/fonts/README.md)

## Privacy

Boards live in browser storage and files you export. Tabs in the same browser synchronize without a server. Live collaboration starts only when you enable it for a board or accept the invitation when opening a shared link. Large live updates are split into ordered messages when both participants use a version supporting this format. Older files can still exchange small updates, but may be unable to transfer large boards; tafel warns when an older peer connects or a transfer fails.

When live collaboration starts, the browser contacts the signaling and STUN servers. Board content is end-to-end encrypted between browsers. The link fragment containing the access key never goes to a server. The signaling server sees your IP address and a room identifier derived from the board ID. STUN servers and peers also see your IP address. GitHub Pages logs your IP address when you load the hosted page.

The board menu includes a **Privacy** notice. A complete privacy policy identifying the data controller is still pending.

## License

tafel is available under the [MIT License](LICENSE), copyright (c) 2026 tafel authors. Sharing an HTML board also distributes the application. Each file already contains the required notice.

## Third-party licenses

The build collects the MIT, BSD-3-Clause and ISC notices of the bundled libraries. They travel compressed with the app code in every HTML export, and a comment at the top of the file says where to read them. Libraries with identical license text share a single copy of that text.

Notes and shapes use an embedded subset of Roboto 350 under the [SIL Open Font License 1.1](src/fonts/OFL.txt). It includes printable ASCII, German umlauts, ß, the euro sign and selected punctuation. System fonts cover other characters and the rest of the interface. The icons are original artwork.

Open **Licenses** in the board menu to read the project, library and font notices offline.
