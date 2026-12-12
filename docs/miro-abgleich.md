# Interaction comparison with Miro

Status as of 2026-12-11. The goal from [`plan.md`](plan.md) is to follow familiar Miro interaction patterns.

## Procedure

- Miro was unavailable in this environment. The comparison uses our prior experience. Items marked **unclear** need verification in Miro before any changes.
- We reviewed the code and tested tafel with a mouse and with touch in the Chromium iPhone and Android profiles.
- Each fix has an acceptance test in `tests/e2e/miro.spec.ts` (desktop) and `tests/e2e/mobile.spec.ts` (projects `iphone` and `android`). Older findings are in `tests/e2e/board.spec.ts`.

Status **fixed** · **same** (already matched Miro) · **open** (with effort S/M/L) · **intentionally different** · **unclear**.

## Reported errors (project owner, iPhone)

| # | Finding | Status |
|---|---|---|
| M1 | Only two sides of each rectangle appeared on iPhone | fixed. Antialiasing is always on |
| M2 | Arrows slide along the shape when a shape moves | fixed. Anchors stay in place. Older lines are anchored when loaded |
| M3 | The context bar hides the view while dragging (Safari) | fixed. The bar is hidden while dragging and appears only after release |

## A Navigation

| # | Miro | tafel before | Status |
|---|---|---|---|
| A1 | Mouse wheel zooms, trackpad pans, pinch zooms | same (detection by heuristic. Mice with fine scrolling tend to pan) | same |
| A2 | Dragging with the right mouse button pans, with every tool | only with the selection tool | fixed |
| A3 | Zoom 1 – 400 %, menu with steps | 5 – 800 %, steps 50/100/200 %. Ctrl/Cmd+= went beyond the limit | fixed. 1 – 400 % for every path, steps 25/50/100/150/200/400 % |
| A4 | Touch. One finger pans the view (with momentum), two fingers zoom | one finger dragged a selection rectangle. Two fingers selected the object under the first finger | fixed (momentum after a pinch remains open, S) |
| A5 | Touch. Tapping selects, dragging moves | same | same |
| A6 | Touch. Long pressing opens a menu. Multiple selection is possible | was missing | fixed. Long pressing an object opens the menu. Long pressing an empty area starts a selection rectangle there |

## B Selection

| # | Miro | tafel before | Status |
|---|---|---|---|
| B1 | Shift/Ctrl click adds to the selection | same | same |
| B2 | Selection rectangle. Touching or fully enclosed? | touching is enough | unclear |
| B3 | Double-click inside a group selects the single element | selected it and immediately started text editing | fixed. Select first. The next double-click edits |
| B4 | Esc cancels, Ctrl/Cmd+A selects all | same | same |
| B5 | Hover shows an outline | same | same |
| B6 | Side handles for stretching, rotation handle | corners only (sides only for text), no rotation | Side handles for shapes and frames fixed · Rotating open (L) |
| B7 | Right-click opens a context menu | was missing | fixed. Menu for an object (Copy, Cut, Paste, Duplicate, Layers, Group, Lock, Zoom, Delete) and for an empty area (Note here, Paste, Select all, Show all) |

## C Notes

| # | Miro | tafel before | Status |
|---|---|---|---|
| C1 | Drag a note from the toolbar onto the board | tool plus click only | open (M) |
| C2 | Double-clicking an empty area creates a note | same | same |
| C3 | Font size automatic, wrapping at word boundaries | same | same |
| C4 | Plus handles. Dragging from a plus handle places freely | click yes, dragging no | open (M) |
| C5 | Tab creates the next note. Shift+Tab? | Tab yes | unclear (Shift+Tab) |
| C6 | Alt+dragging copies, Ctrl/Cmd+D duplicates | same | same |
| C7 | More colors, rectangular note, text formats, tags, link | 8 colors, size, alignment, voting, locking | open (M – L) |
| C8 | Tapping a selected note starts editing | Enter or double-click | intentionally different. It collides with the one-letter shortcuts (N, T, L, F …). “Create a note, then L for a line” would otherwise write letters into the note |
| C9 | Author optionally shown | stored, not shown | open (S) |
| X6 | Tab note like a plus handle | took over group and author, spacing 24 instead of 32 | fixed |

## D Text · E Shapes

| # | Miro | tafel before | Status |
|---|---|---|---|
| D1 | Text field grows in width while typing | fixed width 260 | open (M) |
| D2 | Font, italic, underline, lists, link … | size, bold, color and alignment only | open (L, rich text) |
| X9 | Alignment through a menu, also vertical | cycling toggle | open (S) |
| E1 | Shift while dragging out keeps equal sides | not evaluated | fixed |
| E2 | Tapping a selected shape starts text | Enter or double-click | intentionally different (like C8) |
| E3 | Line style, opacity | were missing | open (M) |

## F Connection lines · G Pen · H Frames

| # | Miro | tafel before | Status |
|---|---|---|---|
| F1 | Connection points already on hover | only on the selected object | fixed (mouse). On touch on the selected object |
| F2 | Line types, arrowheads, color, thickness, dash | same | same |
| F3 | Double-clicking a line. A label | was missing | open (M) |
| F4 | Center handle for bending | was missing | open (M) |
| F5 | Releasing on an empty area offers a connected object | free end | open (M) |
| G1 | Shape recognition when drawing | was missing | open (L) |
| H1 | Frame formats (16:9, A4 …) | were missing | fixed. 16:9, 4:3, 1:1, A4 landscape/portrait, phone, tablet, desktop in the context bar |
| H2 | Frame list, presentation | same | same |

## I General

| # | Miro | tafel before | Status |
|---|---|---|---|
| I1 | Paste centered at the pointer | top left corner at the pointer | fixed (Ctrl/Cmd+Shift+V unclear) |
| I2 – I3 | Undo per person, locking, grouping | same | same |
| I4 | Guide lines also for equal spacing | edges and centers only | open (M) |
| I5 – I7 | Arrow keys, deleting, search, commands | same | same |
| I8 | Link to an object | board link only | open (M) |
| I9 | Cropping images | was missing | open (M – L) |
| I10 – I11 | Comments, shortcut overview | same | same |
| X8 | Enter zoom percentage | not possible | open (S) |

## Touch and small screens

| # | Finding | Status |
|---|---|---|
| X1 | Hit areas for fingers too small (handles, points, line ends, objects) | fixed. Larger by 8 px for touch |
| X2 | Second finger. What the first finger had already done stayed | Selection fixed · Movement already applied remains open (S) |
| X3 | Double-tapping an empty area relied on native `dblclick` (iOS unreliable) | fixed. tafel detects the double tap itself |
| T1 | Toolbar wider than the screen. Undo only by scrolling | fixed. Fits without scrolling. Hand and templates give way (templates in the menu), Undo/Redo bottom left |
| T2 | Top bars overlapped, menu button hidden | fixed. Share as an icon only, board name shorter |
| T3 | Keyboard shortcuts in menus on touch devices | fixed. Hidden |

## Unclear (to check on real Miro)

B2 (selection rectangle touching/fully enclosed) · C5 (Shift+Tab) · I1 (Ctrl/Cmd+Shift+V) · X5 (clicking the frame area selects the frame?) · X10 (selection rectangle and locked objects).

## Open, by impact

1. Lines. Label (F3), center handle (F4), object at the free end (F5) – M
2. Text. Width growing while typing (D1), alignment menu (X9) – M/S
3. Notes. More colors, rectangular, tags (C7), author (C9) – M/S
4. Dragging from the toolbar and the plus handle (C1, C4) – M
5. Guide lines for equal spacing (I4) – M
6. Line style and opacity for shapes (E3) – M
7. Link to an object (I8), zoom entry (X8) – M/S
8. Large. Rotating (B6), rich text (D2), shape recognition (G1), cropping images (I9) – L
