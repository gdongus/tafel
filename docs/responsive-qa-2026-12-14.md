# Design and usability QA · 14 December 2026

Baseline [c2f9eff](https://github.com/gdongus/tafel/commit/c2f9eff). Local production HTML in Chromium with local-only test boards. No shared boards were changed.

## Findings before fixes

1. **High — template buttons obscured in landscape.** Open a blank board at 568 × 320. The tool strip covers both lower choices. At 640 × 360 the strip also intersects the chooser. From 641 × 360 to 844 × 390 in the tested sample, the toolbar moves up and obscures the heading instead. Reproduced at five sizes in both themes and both input modes (20 of 52 layouts). The chooser is centered on the entire viewport, ignoring occupied space.
2. **High — floating panels extend off screen after rotation.** Open the timer at 839 × 437 then change to 437 × 839. The panel retains the old horizontal position. The menu and share panel also fail in other rotations. In 13 of 24 seeded sequences at least one edge left the viewport. The initial position and height limit are only calculated on open.
3. **Medium — selection actions hidden without a scroll cue.** Select an elbow connector on a 320 px wide phone. The row exceeds its container by 74 px, hiding actions on the right. At 360 and 390 px the overflow is 34 and 4 px. Notes, shapes and text also overflow at 320 px. Horizontal scrolling works but its scrollbar is hidden. The frame fix alone does not cover these tools.
4. **Low — reduced motion briefly animates layout coordinates.** Follow-up frame sampling isolated the transient readings. The global reduced-motion rule sets a nonzero transition duration even on elements without an explicit transition. With the default property list this animates positions. At 320 × 568 the note bar briefly measured near (2, 4) before reaching (12, 96). This also explains a transient toolbar intersection at the 640/641 breakpoint.

5. **Medium — small notes capture off-center connector anchors.** The full browser run exposed a 7.15 px preview error in the retrospective at 360 × 780. The note renders about 29 px wide. The 8 px midpoint hit radius includes both quarter positions. A second test clicked at 25% and 75% of the top edges and verified that both stored positions were incorrectly 50%.

## Changes and visual comparison

| Before at 568 × 320 | After at 568 × 320 |
| --- | --- |
| ![Toolbar obscuring two template buttons](responsive-qa-2026-12-14/before.png) | ![Four template buttons clear of the toolbar](responsive-qa-2026-12-14/after.png) |

- Short screens use the available gap between toolbars. Secondary instructions and the empty-board heading are hidden when space is limited. The four previews stay available.
- Open panels recalculate their bounds on resize, keeping their contents and focus. Measurement uses layout dimensions so entrance animations cannot shrink the measured size.
- Selection tools wrap when needed. Copy, delete, lock and more stay together. This trades one extra row for visible controls on narrow phones.
- Reduced motion disables CSS transitions, including unintended transitions of position properties.
- With a mouse, the connector midpoint capture radius now scales down to one fifth of the smaller on-screen dimension for small objects. Touch hit areas stay unchanged. Both the preview and stored endpoints have regression coverage.

## Method and limits

The exploratory matrix crossed mouse and touch emulation with light and dark themes at 320 × 568, 360 × 640, 390 × 844, 568 × 320, 640 × 360, 641 × 360, 667 × 375, 844 × 390, 768 × 1024, 1024 × 768, 1159 × 720, 1160 × 720 and 1440 × 900. Each combination exercised the empty board and six programmatically selected states (note, shape, text, frame, elbow line and mixed selection). Checks covered intersections with fixed controls and horizontal overflow. These are layout observations, not independent user sessions. The temporary position issue was verified separately by sampling consecutive frames.

Run the [matrix](../scripts/layout-qa.mjs) with `node scripts/layout-qa.mjs` while `pnpm preview` serves the production build on port 4173. Set `CHROMIUM_PATH` to use a local Chromium executable.

The [regression suite](../tests/e2e/responsive-qa.spec.ts) includes a deterministic randomized sequence (seed 1214). Each iteration chooses dimensions and a panel, clicks its trigger, swaps width and height, checks bounds and dismisses with Escape. Reproduce with `pnpm exec playwright test responsive-qa.spec.ts --project=chromium`. These checks do not simulate native keyboards, hardware safe areas or real Safari rendering.

## Verification

- All 52 matrix layouts passed after the layout fixes (364 board states). All 24 seeded rotations kept the tested panels in view.
- The final run passed 221 unit tests and 275 Playwright tests across desktop Chromium and Chromium's Android and iPhone profiles, including the [connector tests](../tests/e2e/repeat.spec.ts). WebKit installation was blocked by HTTP 403, so the separate WebKit smoke suite was not run.
- Type checking and the production build passed. The single HTML file measured 368,038 bytes against a limit of 368,640.
