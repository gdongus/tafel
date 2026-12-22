# PowerPoint export plan

Deliver a local, offline PPTX download in the existing export dialog. Keep the single-file build within 380 KiB. No external resources, new runtime dependencies or account required.

1. Write acceptance tests for export of a template as slides, an isolated selection, and a vector slide. Verify slide sizes, native text, embedded media, and exclusion of unrelated data.
2. Add PPTX to the German dialog with whole board, selection and one slide per frame in reading order. Offer 16:9 (default), 4:3 and original aspect ratio. PowerPoint uses one size per deck, so use the first frame for original and fit other frames proportionally. Center content without distortion. Disable unavailable scopes.
3. Build a minimal Office Open XML presentation with ZIP, relationships, master, layout and theme. Use editable text and shapes by default. Preserve stacking, colors, sticky notes, images, vector connectors with arrowheads, and freehand paths. Use local media only and escape all user content.
4. Offer an SVG per slide for visual fidelity with a PNG fallback for older viewers. Reuse board geometry and typography. Never include unrelated objects or session data.
5. Review the diff, run type checking, build, unit and browser tests, inspect downloaded archives and render sample decks independently before publishing. Document font and compatibility limits.

## Using the export

Choose **Exportieren → PPTX**. Use **Ganzes Board** for an overview or **Auswahl** for selected items. **Frames als Folien** creates slides in reading order. Items that cross a frame edge are included: the picture (vector) export clips them at the edge, while the editable export adds them whole to the slide whose frame holds their center. An editable connector is included when it lies inside the frame or joins two objects of that slide. For an overview that includes cross-frame connections, use the whole board. In a selection that contains a frame, objects overlapping the frame are included instead: the picture (vector) export clips them at the frame edge, while the editable export includes them whole, because editable shapes cannot be clipped.

- **Bearbeitbar** exports native PowerPoint text, shapes, images and paths. Notes and labeled shapes are grouped so you can move them together. Select the text within the group to edit it. Connector paths retain their geometry and do not automatically follow moved shapes.
- **Vektorgrafik** creates one SVG picture per slide with a PNG fallback. Photos remain raster images. Some viewers use the fallback or substitute fonts. The slides are static and contain no live collaboration link.
- **Original** fits the first exported area, including its heading or margins, within PowerPoint's size limits. Mixed frame sizes are centered on the same slide size.

The presentation references system fonts including Calibri and Georgia. Font availability, emoji rendering, line spacing and decorative details can differ from the board. The editable mode preserves line breaks from the export. For long edits you may need to resize the text box.

## Adapting an editable layout

Choose **Bearbeitbar**, select **16:9** or **4:3**, then enable **Layout an Folie anpassen**. The option starts off so existing exports keep their original spacing. **Original** and **Vektorgrafik** always use proportional fitting.

| Proportional fit | Adapted layout |
| --- | --- |
| ![A portrait frame centered on a wide slide](powerpoint/fit.png) | ![The same notes and arrow redistributed across the slide](powerpoint/adapt.png) |

These examples show the same editable 16:9 export rendered in LibreOffice. In **Frames als Folien**, Tafel first removes unused space below the contents of tall frames when possible. It keeps the title above the frame. For all three scopes, frames expand along the short axis and object centers move proportionally. Ordinary grouped items move together. Images, notes and text retain their proportions. Bound connectors are calculated against the new positions before writing the file.

The board stays unchanged. A single narrow image or a column of notes can still leave space on either side. Use proportional fitting for drawings where separate strokes, overlapping items or manually positioned labels must stay precisely aligned.

## Sizing on 16:9 and 4:3 slides

These limits apply only with **Layout an Folie anpassen** enabled. When a limit is reached, the layout adds space between elements instead of enlarging them further. Frames still fill the slide.

- A board unit maps to at most 1.5 pt. A 200 × 160 note with size-16 text then takes up at most 44% of the slide height, with 24 pt text.
- Notes and shapes normally occupy at most 60% of each slide dimension. A label that would fall below 18 pt can raise this limit just enough to help, up to 75%. Photos can use 90%. Frames are containers, not cards.
- The largest text targets 48 pt, unless that would shrink smaller text below 18 pt. These are targets, not guarantees: the entire area must still fit. For dense boards, use **Frames als Folien** to split the content.

### Measurements

Font sizes in pt from the downloaded editable slide XML, before (e62530e) → after. Each row is a separate adapted whole-board export with the usual 32-unit padding. Notes use “Solo”, 200 × 160 and size 16 unless noted.

| Board | 16:9 | 4:3 |
| --- | ---: | ---: |
| One note | 38.57 → 24 | 38.57 → 24 |
| Two notes, 40 gap | 30.48 → 24 | 22.86 → 22.86 |
| 240 × 240, automatic | 85.26 → 48 | 85.26 → 48 |
| 500 × 400, automatic | 96.59 → 48 | 96.59 → 48 |
| 500 × 400, size 16 | 18.62 → 16.20 | 18.62 → 16.20 |
| 700 × 160, size 20 | 25.13 → 18 | 18.85 → 15.43 |
| Title alone, 300 × 90, size 64 | 168.79 → 48 | 126.59 → 48 |
| Same title 10 above note | 106.67/26.67 → 72/18 | 106.67/26.67 → 72/18 |
| 32 × 32 stamp “A” | 146.25 → 39 | 146.25 → 39 |
| Six notes across, 20 gaps | 11.26 → 11.26 | 8.45 → 8.45 |
| Four notes down, 20 gaps | 11.31 → 11.31 | 11.31 → 11.31 |

A flat 60% limit yielded only 12.96 pt for the 500 × 400 fixed-size note and 12.34 pt for the wide note on 4:3. This motivated the extra room for small labels.
