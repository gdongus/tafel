# PowerPoint export plan

Deliver a local, offline PPTX download in the existing export dialog. Keep the single-file build within 360 KiB. No external resources, new runtime dependencies or account required.

1. Write acceptance tests for export of a template as slides, an isolated selection, and a vector slide. Verify slide sizes, native text, embedded media, and exclusion of unrelated data.
2. Add PPTX to the German dialog with whole board, selection and one slide per frame in reading order. Offer 16:9 (default), 4:3 and original aspect ratio. PowerPoint uses one size per deck, so use the first frame for original and fit other frames proportionally. Center content without distortion. Disable unavailable scopes.
3. Build a minimal Office Open XML presentation with ZIP, relationships, master, layout and theme. Use editable text and shapes by default. Preserve stacking, colors, sticky notes, images, vector connectors with arrowheads, and freehand paths. Use local media only and escape all user content.
4. Offer an SVG per slide for visual fidelity with a PNG fallback for older viewers. Reuse board geometry and typography. Never include unrelated objects or session data.
5. Review the diff, run type checking, build, unit and browser tests, inspect downloaded archives and render sample decks independently before publishing. Document font and compatibility limits.

## Using the export

Choose **Exportieren → PPTX**. Use **Ganzes Board** for an overview or **Auswahl** for selected items. **Frames als Folien** creates slides in reading order. Place objects fully inside each frame, including connector bounds. Items that cross a frame edge are excluded in this mode. For an overview that includes cross-frame connections, use the whole board.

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
