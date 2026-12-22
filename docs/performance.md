# Performance

The [project plan](plan.md) calls for smooth interaction on computers up to seven years old. The reference setup is a MacBook with **4× CPU throttling** in Chrome DevTools. Run the automated benchmark with `pnpm perf`.

## Method

Build the app and start the preview server.

```bash
pnpm build
pnpm preview
```

In a second terminal, run the benchmark.

```bash
pnpm perf 1000 3000
```

`scripts/perf.mjs` opens `?perf=N` with a deterministic mix of 60% notes, 20% shapes, 10% text objects and 10% connectors. It uses the Chrome DevTools Protocol to throttle the CPU to one quarter speed, runs each scenario three times and reports the median.

| Scenario | Action |
|---|---|
| Pan | Move the viewport across the board at 100% zoom for 120 frames |
| Drag | Move a selection of 20 notes with their connectors for 90 frames |
| Zoom | Start in the overview, zoom from 15% to 160% and back over 120 frames |

The benchmark records **main thread time per frame** (JavaScript, layout and style from `Performance.getMetrics`) and tafel's render time per frame (p50 and p95). At 60 fps the browser and the app share a 16.7 ms frame budget.

The test container has no GPU. SwiftShader renders WebGL in software and reads back each frame. This makes frame intervals unreliable, so we omit FPS results. Main thread time is largely unaffected. A run on physical hardware with 4× CPU throttling in the MacBook's Performance panel is still pending.

## Results

These measurements come from the container on December 10, 2026. Pan, drag and zoom show median main thread time in milliseconds per frame across three runs with 4× throttling. Heap is JavaScript heap size after loading.

| Version | Objects | Load | Pan | Drag | Zoom | Heap |
|---|---|---|---|---|---|---|
| Baseline | 1000 | 3.5 s | 9.6 | 5.5 | 20.7 | 25.8 MB |
| Baseline | 3000 | 4.8 s | 19.9 | 9.7 | 31.6 | 54.7 MB |
| Round 1, camera render group and incremental text sharpening | 1000 | – | 5.3 | 5.8 | 16.0 | 25.8 MB |
| Round 1 | 3000 | – | 7.5 | 9.0 | 22.9 | 56.3 MB |
| Round 2, avoid repeating culling on each change and index connectors by endpoint | 1000 | – | 5.5 | 4.9 | 17.1 | 25.8 MB |
| Round 2 | 3000 | – | 8.2 | 7.2 | 25.7 | 56.9 MB |
| **Round 3, shared geometry and styles with staggered initial text rasterization** | 1000 | 3.2 s | 5.0 | 4.8 | 23.5 | 23.6 MB |
| **Round 3** | 3000 | 4.9 s | 8.9 | 7.4 | 22.9 | 49.6 MB |
| Round 4 (discarded), text budgets reduced from 32/24 to 12 | 1000 | 3.2 s | 5.2 | 4.7 | 22.0 | 23.5 MB |
| Round 4 (discarded) | 3000 | 5.1 s | 9.5 | 8.8 | 28.1 | 48.6 MB |

**Round 3 shipped.** With 3,000 objects it cut panning time by 55%, dragging by 24%, zooming by 28% and memory use by 9% relative to baseline. Both panning and dragging stayed below 16.7 ms per frame at 3,000 objects.

Zooming costs the most because text needs a new raster resolution after a zoom. Spreading this work over multiple frames keeps motion smooth while text briefly looks blurry. Zoom results vary by about ±3 ms between runs. Round 3 took longer than round 2 with 1,000 objects and less time with 3,000. We discarded round 4 because text appeared noticeably later without a clear performance gain.

The round 3 profile showed that software GPU readback accounted for most of the time in this environment. JavaScript spent most of its time rasterizing text (`fillText`, text measurement and texture uploads) and collecting visible objects in PixiJS.

## Rendering techniques

- **Render on demand.** Camera, board and selection changes request a frame. There is no continuous ticker.
- **Give the camera its own render group.** Panning and zooming update a single GPU matrix, avoiding per-object transforms.
- **Cull offscreen objects** with a margin and skip text smaller than 3.5 screen pixels.
- **Match text resolution to zoom.** Sharpen up to 24 labels per frame after zooming. Rasterize up to 32 new labels per frame on first display.
- **Reuse geometry during moves.** Position changes alone require no redraw of the object's geometry. A reverse index identifies connectors whose endpoints moved.
- **Share resources.** Notes of the same size and color share geometry. Identical type styles share a style object. Shadows use a nine-slice texture.
- **Keep MSAA enabled.** We initially disabled antialiasing at pixel densities of 2× and above to save fill rate. Safari on iPhone then dropped thin outlines (December 11, 2026). Use `?aa=0` for comparisons.
- **Batch model updates** to at most one per frame while dragging or drawing. Send cursor updates to peers at most 25 times per second.
- **Restore each board's last viewport** on open.

## File size

At the time of this benchmark, `dist/index.html` measured about 294 kB against a locally checked 310 KiB budget. PixiJS accounted for just over half. The build uses only WebGL. The `pixiWebglOnly` plugin in `vite.config.ts` replaces WebGPU and Canvas fallback renderers and Pixi's event, filter, accessibility and DOM extensions with empty modules. This saves about 140 kB. If WebGL is unavailable, tafel explains why it cannot start.

The file stores the style elements and application code in a single payload separated by a NUL byte, with styles first. Three changes reduced the measured size from 374 kB to 294 kB.

| Change | Approximate savings |
|---|---|
| Switch from Base64 to Base122 | 46 kB |
| Compress the CSS with the payload | 23 kB |
| Replace zlib level 9 with 15 iterations of Zopfli (`@gfx/zopfli`, build only) | 11 kB |

Zopfli added about 3.5 seconds to the build, increasing total time from 1.4 to 4.9 seconds. At startup the browser decompresses the payload with `DecompressionStream`, inserts the styles into `<head>` and executes the code. GitHub Pages already compresses transfers, so load times changed little. With 4× CPU throttling, the median time until `window.tafel` appeared across five runs per version fell from 1.47 to 1.33 seconds. Run-to-run variation in the GPU-less container exceeded that difference.

### December 22, 2026

Three changes reduced `dist/index.html` from 378 kB to 295 kB. The limit is now 320 KiB.

| Change | Approximate savings |
|---|---|
| Pack the payload with LZMA (`lzma1`, build only) instead of gzip, and the fonts as raw data within it | 45 kB |
| Replace `simple-peer` with `src/collab/rtc-peer.ts` | 30 kB |
| Move the license notices into the payload | 7 kB |

Browsers have no built-in LZMA support, so the file carries its own decoder (`src/boot/lzma.ts`). Unpacking takes about 75 ms on the test machine. With 4× CPU throttling, the median time until `window.tafel` appeared across seven runs per version rose from 1.8 to 2.0 seconds.

`rtc-peer.ts` uses the same signaling messages as `simple-peer`, so boards exported with older versions still connect. It also fixes calls that cross: when two browsers called each other at the same moment, `simple-peer` reported a connection but delivered no data.
