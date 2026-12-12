# tafel project plan

This plan dates from December 10, 2026, before implementation. Section 9 records what shipped locally that day.

## 1. Goal

Build a whiteboard as easy and responsive as leading commercial whiteboards. It should ship as **one HTML file**, require **no dedicated server**, database, backend or account, and support **live collaboration** for small groups of up to about ten people.

Use familiar interaction patterns. Give tafel its own name, logo, colors, icons and layout.

## 2. Decisions

| Area | Decision | Rationale |
|---|---|---|
| Distribution | Build one `index.html` with Vite and `vite-plugin-singlefile`. Use Vite only for bundling, with minimal configuration and no framework plugin. | Develop and test separate modules while delivering a single file that works offline. |
| Language and UI | Use TypeScript modules and direct DOM controls for the toolbar, context bar and participant list. No UI framework (December 10, 2026). | There are few controls. This keeps the file small, reduces load on older computers and limits dependencies. |
| Styling | Define colors, fonts, spacing and radii as CSS variables in `src/styles/theme.css`. Keep controls in `src/styles/ui.css`. The December 10 design used a readable `<style id="theme">` block. On December 11 the build began compressing the theme with the app to reduce file size. | Edit the theme and rebuild without changing application code. |
| Canvas | Use **WebGL with PixiJS v8** (December 10, 2026). Overlay a DOM input on the object while editing text. | WebGL uses the GPU even on older machines with integrated graphics. Major whiteboards also use it. PixiJS handles batching, text and hit testing. If WebGL is unavailable, show an explanation. |
| Data and conflicts | **Yjs** (CRDT) | Merge changes without a central server. MIT licensed. |
| Live connections | **y-webrtc** with the encryption key in the room link | Peers exchange data directly. The signaling server cannot read board content. |
| Alternative connection | Exchange connection details by copy and paste or QR code | Works without a signaling server. |
| Storage | **y-indexeddb** in the browser, plus import and export | No storage server. Exports serve as backups. |
| Asynchronous sharing | Save the app and board state together in HTML. Merge states using the CRDT on open. | Share by email or shared folder without losing changes. |
| Hosting | Open the file locally or use GitHub Pages | No server to operate. Pages is the reliable option for live collaboration. |

## 3. Minimum viable product

1. An infinite canvas with pan and zoom. Each person controls their own viewport.
2. Sticky notes, text, rectangles, ellipses, freehand pen strokes and connectors attached to objects.
3. Selection, multi-selection by marquee or Shift, moving, resizing, deleting, duplicating, copying and pasting.
4. A context bar at the selection for color, font size and layer order.
5. Undo and redo **per person**.
6. A shareable room link, live cursors with names and colors, and a participant list.
7. Browser storage, JSON import and export, PNG export and a self-contained HTML copy of the board.

Later work includes images, frames, templates, comments, voting, presentation mode and mobile features beyond basic touch support.

## 4. Interaction guidelines

1. **Keep the canvas clear.** Use a narrow toolbar. Show options when the user selects an object.
2. **Make frequent actions immediate.** Type as soon as a note appears, add its neighbor with the plus handle, drag with Alt to duplicate and draw connectors from handles.
3. **Choose useful defaults.** Give new objects appropriate sizes, colors and fonts. Shrink note text automatically until it fits.
4. **Help users align objects.** Show guides and equal spacing during a drag.
5. **Make navigation predictable.** Pan with two fingers or Space and drag. Pinch to zoom. Zoom toward the pointer with the wheel.
6. **Keep work moving.** Show changes immediately, save in the background and avoid modal dialogs on the board.
7. **Use single-letter shortcuts.** V selects, N creates a note, T adds text, R draws a rectangle, O an ellipse, L a line, P a pen stroke and H activates the hand tool.
8. **Keep interactions consistent.** Use the same handles, selection behavior and context bar across objects.

### Visual design

- The interactive [design reference](../design/vorlage.html) covers tokens, states, motion and light and dark themes. Its `<style id="theme">` block serves as the draft for `src/styles/theme.css`. The reference takes effect once the project owner approves it.
- Use a four-unit spacing grid, a fixed type scale with system fonts, OKLCH colors with one accent, a few corner radii, soft layered shadows and a consistent icon set. Avoid glass and blur effects to support older computers.
- Provide hover, pressed, active, keyboard focus and disabled states for every button. Use appropriate cursors.
- Animate only position and opacity over 120–260 ms with ease-out. Respect the operating system's reduced motion setting.
- Regenerate text at the resolution appropriate for the zoom level and pixel density.
- Include the design system in slice 0. Each slice needs functional and visual criteria covering states, motion and sharpness, plus screenshot tests. Deliver screenshots and a short video for each slice.

## 5. Acceptance criteria

Automate each criterion with Vitest for logic and Playwright for interaction and performance.

### Interaction

- Pressing `N` and clicking the canvas creates a note with the caret ready for typing.
- Clicking a selected note's plus handle creates an adjacent note of the same size in edit mode.
- Alt-dragging an object leaves the original in place and moves a copy with the pointer.
- The context bar appears only at the selection. No dialog opens.
- Moving an object near another shows guides and snaps edges and centers into alignment.
- The toolbar has at most eight tools, each with a single-letter shortcut.
- Undo affects only the current user's changes.

### Responsiveness

- With 1,000 objects, panning and zooming average 60 fps in the Playwright benchmark on the reference machine. Mean frame time must be at most 16.7 ms and the 95th percentile at most 25 ms.
- The next frame reflects dragging and typing.
- The built `index.html` starts offline. Check the 310 KiB (317440 byte) limit for `dist/index.html` locally. PixiJS is substantially larger than Konva, so import only the parts needed.

### Appearance

- Changing a variable such as `--note-yellow` or `--font-ui` in `theme.css` updates the relevant controls and canvas objects after a rebuild.
- Under the original plan, editing the same variable in the built file's `<style id="theme">` block and reloading should work without a rebuild. Section 2 records the subsequent compression decision.
- A test checks that TypeScript contains no hardcoded colors, fonts or spacing.

### Performance testing

- Support machines up to seven years old with a current browser (December 10, 2026 decision). The reference profile is a circa-2019 laptop with an eighth-generation Intel Core i5, integrated Intel UHD 620 graphics, 8 GB of RAM, Windows 10 or 11 and current Chrome.
- Approximate the profile on the project owner's MacBook with 4× CPU throttling. Apply the strict 60 fps criterion there. Manually run the Playwright benchmark in slice 1 and every subsequent slice affecting rendering. CPU throttling cannot simulate a slow GPU. If matching hardware becomes available, benchmark it too and calibrate the slowdown factor. Record model, browser version, throttling and results in [performance.md](performance.md).
- From the start, draw only visible objects, batch similar objects into a few draw calls, cache text textures until content changes, update only the camera matrix for pan and zoom, and batch changes per frame.
- For manual local runs, use the same test with 4× throttling via the Chrome DevTools Protocol and generous thresholds. This detects regressions. Confirming 60 fps requires the reference run.

### Collaboration

- Two browsers in the same room on a local network see each other's changes in under 500 ms.
- Concurrent moves of the same object converge to the same state in both browsers.
- Live cursors show the other participants' names and colors.
- The signaling server sees only encrypted payloads. The room key stays in the URL fragment (`#…`) and never goes to the server.
- Copy and paste can establish a connection without signaling infrastructure.

### Persistence

- Reloading restores the board.
- Opening an HTML export on another computer restores the same state. Opening divergent copies merges them without losing changes.
- A JSON export and import round trip preserves the board state.

## 6. Architecture

```mermaid
flowchart LR
  UI["UI (DOM)<br/>Toolbar, context bar, participants"] --> Tools
  Tools["Tools<br/>Select, note, shape, line, pen"] --> Model
  Canvas["Canvas (PixiJS, WebGL)<br/>Rendering, camera, hit testing"] --> Tools
  Model["Board model (Yjs document)"] --> Canvas
  Model --> IDB["y-indexeddb<br/>(browser storage)"]
  Model --> RTC["y-webrtc<br/>(encrypted peer connections)"]
  Model --> IO["Export and import<br/>JSON, PNG, HTML"]
  RTC -. Connection setup .-> Sig["Signaling server<br/>or copy and paste"]
```

- The Yjs document is authoritative for board content. Viewport, zoom, selection and tool are local.
- The renderer reads the model and redraws only visible changes.
- A `Y.Map` keyed by ID contains one `Y.Map` per object with ID, type, x, y, width, height, rotation, color, text and z-order. Connectors reference objects by ID.
- PixiJS draws with WebGL. It reads CSS variables for colors and fonts through `getComputedStyle` at startup and on theme changes. This lets `theme.css` control canvas objects too.

## 7. Delivery plan

Begin with an end-to-end prototype connecting all layers. Each subsequent slice delivers a small visible feature from user interaction through persistence.

1. Write acceptance criteria and tests first.
2. Implement until all tests pass, then push to `main` with approval.
3. The `Pages` workflow in `.github/workflows/ci.yml` runs only on pushes to `main`. It builds `index.html` with `pnpm exec vite build` and publishes it on GitHub Pages.
4. The owner checks the result in a browser using a short checklist.
5. Incorporate feedback in the next slice or a small corrective slice.

| # | Slice | What to try |
|---|---|---|
| 0 | **End-to-end prototype** | One tested HTML file with theme CSS on GitHub Pages. Pan and zoom by trackpad or mouse. Press `N`, click, type immediately and drag the note. Reload to restore state. Two browsers in a room see notes, moves and cursors live. |
| 1 | **Responsiveness** | Benchmark 1,000 objects on the reference machine, zoom toward the pointer, pan with Space and drag, set a size budget |
| 2 | **Notes** | Automatic font sizing, context bar colors, plus handle, Alt-drag |
| 3 | **Selection and editing** | Multi-select, resize, delete, copy, paste and reorder layers |
| 4 | **Per-user undo** | Ctrl/Cmd+Z undoes only your own changes |
| 5 | **Text and shapes** | Use `T`, `R` and `O` with the same interactions as notes |
| 6 | **Pen** | Draw smooth freehand strokes with `P` |
| 7 | **Connectors** | Use `L` or drag from a handle. Lines follow their objects. |
| 8 | **Alignment** | Guides and snapping |
| 9 | **Collaboration** | Participant list, names, colors and connection by copy and paste |
| 10 | **Saving and sharing** | JSON import and export, PNG, self-contained HTML and lossless merging |
| 11 | **Polish** | Final visual adjustments and benchmark. The design system starts in slice 0. |

Only the owner can enable GitHub Pages for the repository. Under Settings → Pages, select GitHub Actions as the source once.

## 8. Open questions

- Should signaling use public y-webrtc servers or a custom server on a free hosting service?
- Which browsers should we support? The proposal covers current Chrome, Firefox, Safari and Edge.
- How large will `index.html` be with PixiJS? Measure the prototype.
- Does WebRTC work in every target browser over `file://`? Test the prototype in each browser. GitHub Pages is the reliable option.

## 9. Status on December 10, 2026

The team built slices 0–11 locally in one pass without individual owner reviews. Additional features inspired by Miro included frames and presentations, comments, stickers, templates, a timer, voting, search, a command palette, a minimap, follow mode, light and dark themes, and PNG, JPG, PDF, HTML and JSON exports.

The implementation differed from the plan in several ways.

- At the owner's request, the toolbar contained more than eight tools, with less frequent variants in flyouts.
- Some colors remained hardcoded in TypeScript, including participant colors and cursor outlines.
- [Performance testing](performance.md) covered only a container without a GPU. The MacBook run with 4× CPU throttling was still pending.
- Automatic publishing required GitHub Actions as the source under Settings → Pages.

The local build measured about 294 kB against a 310 KiB (317440 byte) limit. Tabs in the same browser synchronized through BroadcastChannel without a signaling server. Networked WebRTC using public y-webrtc servers remained untested.
