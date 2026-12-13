# Tafel: Testergebnisse pro Prüfsession

**Basis:** [`adacfe8`](https://github.com/gdongus/tafel/commit/adacfe881088b847dd1eee59cf5f30c5905f43cc), enthält gegenüber `30142e2` nur die vorherige Markdown-Dokumentation. Die Fälle stammen aus Playwright und zusätzlichen isolierten Browserabläufen. Einzelne bestehende Tests nutzen Fixtures, simulierte Events oder Modellprüfungen. Nicht jedes Ergebnis ist ein vollständig manuell durchgespielter Ablauf. [Prüfplan](ui-vollaudit-2026-12-13-plan.md) · [Befunde](ui-vollaudit-2026-12-13.md)

Ein fehlgeschlagener Test ist nicht automatisch ein Produktfehler. Timeouts, bestätigte Einschränkungen und nicht ausgeführte Fälle werden separat geführt. Wiederholungen ersetzen den Status des Falls, zählen aber nicht als zusätzlicher unabhängiger Fall.


| Gruppe | Vorhandene Browserfälle | Zusatzfälle | Bestanden | Nicht bestanden / blockiert / offen |
| --- | ---: | ---: | ---: | ---: |
| A · Arbeitsfläche und Navigation | 45 | 6 | 48 | 3 |
| B · Elemente und deren Bearbeitung | 60 | 14 | 74 | 0 |
| C · Auswahl, Gruppen und Bearbeiten | 22 | 6 | 20 | 8 |
| D · Dateien, Speicher und Datenschutz | 44 | 2 | 46 | 0 |
| E · Zusammenarbeit | 7 | 1 | 7 | 1 |
| F · Mobile, Tastatur und Bedienbarkeit | 49 | 7 | 53 | 3 |

## A · Arbeitsfläche und Navigation

| Quelle / Profil | Fall | Ergebnis | Hinweis |
| --- | --- | --- | --- |
| [design.spec.ts:19](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/design.spec.ts#L19) / chromium | three floating islands sit at the top without overlap | Bestanden |  |
| [design.spec.ts:47](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/design.spec.ts#L47) / chromium | logo wordmark and share button match the design | Bestanden |  |
| [design.spec.ts:68](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/design.spec.ts#L68) / chromium | startup templates have visible button edges and keyboard focus | Bestanden |  |
| [design.spec.ts:85](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/design.spec.ts#L85) / chromium | empty board shows distinct template previews without the shortcut row | Bestanden |  |
| [design.spec.ts:113](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/design.spec.ts#L113) / chromium | toolbar connector glyphs are distinct with a straight terminal curve | Bestanden |  |
| [design.spec.ts:140](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/design.spec.ts#L140) / chromium | all tools are reachable and the active tool has a soft tint | Bestanden |  |
| [design.spec.ts:167](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/design.spec.ts#L167) / chromium | a long board name does not overlap the toolbar | Bestanden |  |
| [design.spec.ts:177](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/design.spec.ts#L177) / chromium | intermediate widths keep the islands apart | Bestanden |  |
| [design.spec.ts:192](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/design.spec.ts#L192) / chromium | the theme tokens match the design | Bestanden |  |
| [design.spec.ts:227](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/design.spec.ts#L227) / chromium | the context bar sits centred near the bottom | Bestanden |  |
| [design.spec.ts:252](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/design.spec.ts#L252) / chromium | the context bar stays in view after resizing | Bestanden |  |
| [design.spec.ts:269](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/design.spec.ts#L269) / chromium | a short desktop keeps the canvas above the bottom controls clickable | Bestanden |  |
| [design.spec.ts:279](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/design.spec.ts#L279) / chromium | the context bar moves when it would cover the selection | Bestanden |  |
| [design.spec.ts:297](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/design.spec.ts#L297) / chromium | Tooltip When moving across a tool icon then the hint stays visible | Bestanden |  |
| [focus-mode.spec.ts:29](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/focus-mode.spec.ts#L29) / chromium | it is off by default and the chrome stays visible when idle | Bestanden |  |
| [focus-mode.spec.ts:42](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/focus-mode.spec.ts#L42) / chromium | the menu item is checked and the exit button shows and hides | Bestanden |  |
| [focus-mode.spec.ts:55](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/focus-mode.spec.ts#L55) / chromium | the floating chrome hides but the exit button stays and exits | Bestanden |  |
| [focus-mode.spec.ts:71](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/focus-mode.spec.ts#L71) / chromium | pointer movement near an edge reveals it again | Bestanden |  |
| [focus-mode.spec.ts:82](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/focus-mode.spec.ts#L82) / chromium | keyboard use reveals it again | Bestanden |  |
| [focus-mode.spec.ts:91](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/focus-mode.spec.ts#L91) / chromium | touch reveals it again | Bestanden |  |
| [focus-mode.spec.ts:106](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/focus-mode.spec.ts#L106) / chromium | escape exits without clearing the selection | Bestanden |  |
| [focus-mode.spec.ts:120](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/focus-mode.spec.ts#L120) / chromium | escape while editing ends editing but keeps focus mode | Bestanden |  |
| [focus-mode.spec.ts:134](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/focus-mode.spec.ts#L134) / chromium | escape with an open menu closes it but keeps focus mode | Bestanden |  |
| [focus-mode.spec.ts:146](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/focus-mode.spec.ts#L146) / chromium | escape with an open dialog closes it but keeps focus mode | Timeout | Test timeout of 45000ms exceeded. |
| [focus-mode.spec.ts:166](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/focus-mode.spec.ts#L166) / chromium | they are never hidden past the idle time | Bestanden |  |
| [minimap.spec.ts:24](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/minimap.spec.ts#L24) / chromium | camera movement does not walk all objects | Bestanden | Wiederholung bestanden; Erstlauf: Fehlgeschlagene Assertion |
| [minimap.spec.ts:76](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/minimap.spec.ts#L76) / chromium | the minimap shows the objects and the view frame | Bestanden |  |
| [miro.spec.ts:11](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/miro.spec.ts#L11) / chromium | B7 then right click opens a context menu for the object or the canvas | Bestanden |  |
| [miro.spec.ts:34](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/miro.spec.ts#L34) / chromium | A2 then right drag pans with any tool | Bestanden |  |
| [miro.spec.ts:48](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/miro.spec.ts#L48) / chromium | B3 then double click inside a group selects the single element | Bestanden |  |
| [miro.spec.ts:63](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/miro.spec.ts#L63) / chromium | E1 then shift while drawing a shape keeps equal sides | Bestanden |  |
| [miro.spec.ts:76](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/miro.spec.ts#L76) / chromium | B6 then a side handle stretches a shape in one direction | Bestanden |  |
| [miro.spec.ts:91](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/miro.spec.ts#L91) / chromium | F1 then hovering a note shows connection points to draw a line from | Bestanden |  |
| [miro.spec.ts:108](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/miro.spec.ts#L108) / chromium | X6 then tab creates the next note like the plus handle | Bestanden |  |
| [miro.spec.ts:127](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/miro.spec.ts#L127) / chromium | I1 then paste puts the copy centred under the pointer | Bestanden |  |
| [miro.spec.ts:144](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/miro.spec.ts#L144) / chromium | H1 then a frame gets a preset format | Bestanden |  |
| [miro.spec.ts:157](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/miro.spec.ts#L157) / chromium | A3 then the zoom menu offers steps up to 400 percent | Bestanden |  |
| [paper.spec.ts:5](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/paper.spec.ts#L5) / chromium | new notes start at the top left | Fehlgeschlagene Assertion | Error: expect(locator).toHaveCSS(expected) failed |
| [paper.spec.ts:16](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/paper.spec.ts#L16) / chromium | retro headers count only notes fully inside each frame | Bestanden |  |
| [paper.spec.ts:37](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/paper.spec.ts#L37) / chromium | Retro When opening a column menu then only that frame is selected | Bestanden |  |
| [paper.spec.ts:47](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/paper.spec.ts#L47) / chromium | the frame outline and note shadow are visible | Bestanden |  |
| [schemes.spec.ts:4](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/schemes.spec.ts#L4) / chromium | Schemes When switching then twenty paper colors follow the saved choice | Bestanden | Wiederholung bestanden; Erstlauf: Timeout |
| [schemes.spec.ts:25](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/schemes.spec.ts#L25) / chromium | Schemes When editing a deep shade then the editor uses light text | Bestanden |  |
| [schemes.spec.ts:44](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/schemes.spec.ts#L44) / chromium | Schemes When browsing then each name has four preview colors before selection | Bestanden |  |
| [schemes.spec.ts:61](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/schemes.spec.ts#L61) / chromium | Schemes When custom select is unavailable then the menu still previews every scheme | Bestanden |  |
| A1 / Zusatz | Space-Pan und Zoom am Mauszeiger | Bestanden |  |
| A2-Brainstorming / Zusatz | Vorlage einfügen: Brainstorming | Bestanden | Wiederholung bestanden; Erstlauf: Blockiert |
| A2-Flussdiagramm / Zusatz | Vorlage einfügen: Flussdiagramm | Fehlgeschlagene Assertion | Produktfehler: reproduzierbarer Hänger, bestätigt mit begrenzter Allokationsprobe. |
| A2-Kanban / Zusatz | Vorlage einfügen: Kanban | Bestanden |  |
| A2-Retrospektive / Zusatz | Vorlage einfügen: Retrospektive | Bestanden |  |
| A2-SWOT / Zusatz | Vorlage einfügen: SWOT | Bestanden |  |

## B · Elemente und deren Bearbeitung

| Quelle / Profil | Fall | Ergebnis | Hinweis |
| --- | --- | --- | --- |
| [board.spec.ts:5](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/board.spec.ts#L5) / chromium | double click creates a note and typing fills it | Bestanden |  |
| [board.spec.ts:16](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/board.spec.ts#L16) / chromium | tab while typing adds the next note to the right | Bestanden |  |
| [board.spec.ts:29](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/board.spec.ts#L29) / chromium | dragging moves the note and snaps to a neighbour | Bestanden |  |
| [board.spec.ts:43](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/board.spec.ts#L43) / chromium | undo and redo restore the previous state | Bestanden |  |
| [board.spec.ts:54](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/board.spec.ts#L54) / chromium | delete removes and duplicate copies the selection | Bestanden |  |
| [board.spec.ts:66](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/board.spec.ts#L66) / chromium | the plus handle adds an equal note ready for typing | Bestanden |  |
| [board.spec.ts:81](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/board.spec.ts#L81) / chromium | alt drag leaves the original and moves a copy | Bestanden |  |
| [board.spec.ts:97](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/board.spec.ts#L97) / chromium | the context bar stays out of sight while an element is dragged | Bestanden |  |
| [board.spec.ts:128](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/board.spec.ts#L128) / chromium | the context bar changes the note colour | Bestanden |  |
| [board.spec.ts:139](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/board.spec.ts#L139) / chromium | the board survives a reload | Bestanden |  |
| [board.spec.ts:154](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/board.spec.ts#L154) / chromium | edges are antialiased | Bestanden |  |
| [board.spec.ts:165](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/board.spec.ts#L165) / chromium | the menu shows the notices of all bundled libraries | Bestanden |  |
| [board.spec.ts:178](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/board.spec.ts#L178) / chromium | the last view of the board is restored | Bestanden |  |
| [board.spec.ts:193](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/board.spec.ts#L193) / chromium | a shape is drawn by dragging and gets its text | Bestanden |  |
| [board.spec.ts:207](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/board.spec.ts#L207) / chromium | a line binds to notes and follows them | Bestanden |  |
| [board.spec.ts:226](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/board.spec.ts#L226) / chromium | a line keeps its anchor points when a shape moves | Bestanden |  |
| [board.spec.ts:254](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/board.spec.ts#L254) / chromium | an older line without anchors keeps its look and its anchors | Bestanden |  |
| [board.spec.ts:285](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/board.spec.ts#L285) / chromium | the pen creates a smoothed stroke | Bestanden |  |
| [board.spec.ts:296](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/board.spec.ts#L296) / chromium | a frame carries its contents when moved | Bestanden |  |
| [board.spec.ts:312](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/board.spec.ts#L312) / chromium | a comment keeps the written entry | Bestanden |  |
| [board.spec.ts:323](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/board.spec.ts#L323) / chromium | notes are 128 units and template notes stay inside their frames | Bestanden |  |
| [board.spec.ts:350](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/board.spec.ts#L350) / chromium | one undo reverts a whole editing session after a pause | Bestanden |  |
| [board.spec.ts:363](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/board.spec.ts#L363) / chromium | two quick commands are two undo steps | Bestanden |  |
| [board.spec.ts:387](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/board.spec.ts#L387) / chromium | one undo reverts a slow drag | Bestanden |  |
| [board.spec.ts:406](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/board.spec.ts#L406) / chromium | a series of arrow keys is one undo step | Bestanden |  |
| [board.spec.ts:420](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/board.spec.ts#L420) / chromium | a template from the empty board inserts frames and notes | Bestanden |  |
| [board.spec.ts:428](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/board.spec.ts#L428) / chromium | search finds text and selects the note | Bestanden |  |
| [board.spec.ts:440](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/board.spec.ts#L440) / chromium | tool shortcuts switch the active tool | Bestanden |  |
| [board.spec.ts:449](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/board.spec.ts#L449) / chromium | Frame When editing multiline titles then the field grows upward and shrinks again | Bestanden |  |
| [colors.spec.ts:10](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/colors.spec.ts#L10) / chromium | Colors When previewing then escape discards and one undo restores the original | Bestanden |  |
| [colors.spec.ts:31](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/colors.spec.ts#L31) / chromium | Colors When choosing shape fill then custom hex survives scheme changes | Bestanden |  |
| [colors.spec.ts:44](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/colors.spec.ts#L44) / chromium | Colors When sampling then the dropper reads the board and the live preview | Bestanden |  |
| [colors.spec.ts:61](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/colors.spec.ts#L61) / chromium | Colors When drawing then pen and outline accept custom values | Bestanden |  |
| [colors.spec.ts:80](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/colors.spec.ts#L80) / chromium | Colors When exporting then a translucent value round trips exactly | Bestanden |  |
| [colors.spec.ts:102](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/colors.spec.ts#L102) / chromium | Colors When opening picker then crosshair is centered and full hex fits | Bestanden |  |
| [colors.spec.ts:121](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/colors.spec.ts#L121) / chromium | Colors When opening fill then named custom action and large tiles are visible | Bestanden |  |
| [colors.spec.ts:134](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/colors.spec.ts#L134) / chromium | Colors When adjusting alpha then percentage tracks hex and slider | Bestanden |  |
| [connector-routing.spec.ts:30](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/connector-routing.spec.ts#L30) / chromium | Connector When dragging from rect then both handles follow | Bestanden |  |
| [connector-routing.spec.ts:30](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/connector-routing.spec.ts#L30) / chromium | Connector When dragging from star then both handles follow | Bestanden |  |
| [connector-routing.spec.ts:79](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/connector-routing.spec.ts#L79) / chromium | Retrospective When hovering before two clicks at 0.7 then handles bind and rebind | Bestanden |  |
| [connector-routing.spec.ts:79](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/connector-routing.spec.ts#L79) / chromium | Retrospective When hovering before two clicks at 1 then handles bind and rebind | Bestanden |  |
| [connector-routing.spec.ts:108](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/connector-routing.spec.ts#L108) / chromium | Star When approaching from inside then two clicks bind and a free click stays free | Bestanden |  |
| [connectors.spec.ts:67](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/connectors.spec.ts#L67) / chromium | a movable orthogonal u with longer legs keeps both bindings | Bestanden |  |
| [connectors.spec.ts:67](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/connectors.spec.ts#L67) / chromium | a movable orthogonal u with longer legs keeps both bindings | Bestanden |  |
| [connectors.spec.ts:99](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/connectors.spec.ts#L99) / chromium | the u moves and a second detour adds more bends without crossing notes | Bestanden |  |
| [connectors.spec.ts:124](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/connectors.spec.ts#L124) / chromium | the curve is reshaped and the bindings stay | Bestanden |  |
| [connectors.spec.ts:145](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/connectors.spec.ts#L145) / chromium | it stays attached and a deliberate drop on another note reconnects | Bestanden |  |
| [connectors.spec.ts:170](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/connectors.spec.ts#L170) / chromium | a movable label can be added moved and cleared | Bestanden |  |
| [connectors.spec.ts:203](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/connectors.spec.ts#L203) / chromium | the line returns to automatic routing and keeps its bindings | Bestanden |  |
| [connectors.spec.ts:224](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/connectors.spec.ts#L224) / chromium | the ends follow the notes and the bends persist after reload | Bestanden |  |
| [connectors.spec.ts:252](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/connectors.spec.ts#L252) / chromium | Connectors When swapping sides then the detour stays visibly curved | Bestanden |  |
| [contextbar.spec.ts:10](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/contextbar.spec.ts#L10) / chromium | plus handles stay quiet until the pointer is near | Bestanden |  |
| [contextbar.spec.ts:28](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/contextbar.spec.ts#L28) / chromium | keyboard use shows the plus handles | Bestanden |  |
| [contextbar.spec.ts:40](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/contextbar.spec.ts#L40) / chromium | the context bar avoids the selection at the top edge | Bestanden |  |
| [stickers.spec.ts:4](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/stickers.spec.ts#L4) / chromium | Sticker When using a keyboard emoji then it can be placed and changed | Bestanden |  |
| [stickers.spec.ts:22](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/stickers.spec.ts#L22) / chromium | Sticker When opening the picker then more emojis are available to click | Bestanden |  |
| B4c / Zusatz | Bild per System-Clipboard und Strg+V | Bestanden | Wiederholung bestanden; Erstlauf: Blockiert |
| B4a / Zusatz | Bild über Dateiauswahl laden, verschieben, duplizieren, löschen | Bestanden |  |
| B4b / Zusatz | Bild-Drop-Daten an Board und Position auslösen | Bestanden | Wiederholung bestanden; Erstlauf: Blockiert |
| B1-arrow / Zusatz | Form anlegen und beschriften: arrow | Bestanden |  |
| B1-diamond / Zusatz | Form anlegen und beschriften: diamond | Bestanden |  |
| B1-ellipse / Zusatz | Form anlegen und beschriften: ellipse | Bestanden |  |
| B1-hexagon / Zusatz | Form anlegen und beschriften: hexagon | Bestanden |  |
| B1-rect / Zusatz | Form anlegen und beschriften: rect | Bestanden |  |
| B1-round / Zusatz | Form anlegen und beschriften: round | Bestanden |  |
| B1-star / Zusatz | Form anlegen und beschriften: star | Bestanden |  |
| B1-triangle / Zusatz | Form anlegen und beschriften: triangle | Bestanden |  |
| B3 / Zusatz | Kommentar anlegen, mehrzeilig antworten, erledigen, löschen und rückgängig | Bestanden |  |
| B5 / Zusatz | Sticker setzen, bewegen und löschen | Bestanden |  |
| B2 / Zusatz | Stift, Textmarker, Radierer und Undo | Bestanden |  |
| [typography.spec.ts:25](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/typography.spec.ts#L25) / chromium | Tafel Roboto 350 is loaded and font note prefers it | Bestanden |  |
| [typography.spec.ts:33](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/typography.spec.ts#L33) / chromium | a note uses 350 and minus 0 4 in editor canvas layout and zoom | Bestanden |  |
| [typography.spec.ts:67](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/typography.spec.ts#L67) / chromium | a shape uses 350 and minus 0 4 in editor and canvas | Bestanden |  |
| [typography.spec.ts:81](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/typography.spec.ts#L81) / chromium | plain text after a note keeps its typography without leak | Bestanden |  |

## C · Auswahl, Gruppen und Bearbeiten

| Quelle / Profil | Fall | Ergebnis | Hinweis |
| --- | --- | --- | --- |
| [cut.spec.ts:5](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/cut.spec.ts#L5) / chromium | only the cut object disappears the new selection stays and undo restores it | Bestanden |  |
| [guides.spec.ts:32](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/guides.spec.ts#L32) / chromium | the guide only appears in free space and fades after release | Fehlgeschlagene Assertion | Error: Timeout 5000ms exceeded while waiting on the predicate |
| [guides.spec.ts:46](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/guides.spec.ts#L46) / chromium | only the common axis crosses both notes | Fehlgeschlagene Assertion | Error: Timeout 5000ms exceeded while waiting on the predicate |
| [guides.spec.ts:63](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/guides.spec.ts#L63) / chromium | the middle note snaps to equal gaps with ticks on both sides | Fehlgeschlagene Assertion | Error: Timeout 5000ms exceeded while waiting on the predicate |
| [guides.spec.ts:76](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/guides.spec.ts#L76) / chromium | vertical spacing marks both gaps on the common axis | Fehlgeschlagene Assertion | Error: Timeout 5000ms exceeded while waiting on the predicate |
| [relationships.spec.ts:84](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/relationships.spec.ts#L84) / chromium | lines follow the new targets even when the line comes first | Bestanden |  |
| [relationships.spec.ts:123](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/relationships.spec.ts#L123) / chromium | a missing target stays a free endpoint | Bestanden |  |
| [relationships.spec.ts:134](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/relationships.spec.ts#L134) / chromium | a second import forms its own groups and targets | Bestanden |  |
| [repeat.spec.ts:4](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/repeat.spec.ts#L4) / chromium | Tools When locking shapes then multiple clicks place shapes until escape | Bestanden |  |
| [repeat.spec.ts:18](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/repeat.spec.ts#L18) / chromium | Lines When clicking then only the second click commits and binds both ends | Bestanden |  |
| [repeat.spec.ts:33](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/repeat.spec.ts#L33) / chromium | Lines When locked then escape discards only the unfinished arrow | Bestanden |  |
| [repeat.spec.ts:42](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/repeat.spec.ts#L42) / chromium | Lines When clicking side points then anchors follow the chosen edges after moving | Bestanden |  |
| [repeat.spec.ts:63](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/repeat.spec.ts#L63) / chromium | Tools When locking stickers then two copies can be placed | Bestanden |  |
| [repeat.spec.ts:73](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/repeat.spec.ts#L73) / chromium | Tools When locking note then typing and escape work across two items | Bestanden |  |
| [repeat.spec.ts:73](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/repeat.spec.ts#L73) / chromium | Tools When locking text then typing and escape work across two items | Bestanden |  |
| [repeat.spec.ts:86](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/repeat.spec.ts#L86) / chromium | Lines When dragging between dots then releasing outside the target keeps the anchor | Bestanden |  |
| [repeat.spec.ts:105](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/repeat.spec.ts#L105) / chromium | Lines When moving a shape then connection points only appear for a connector | Bestanden |  |
| [repeat.spec.ts:160](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/repeat.spec.ts#L160) / chromium | Lines When approaching notes from outside then both edges bind before crossing | Bestanden |  |
| [repeat.spec.ts:178](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/repeat.spec.ts#L178) / chromium | Lines When approaching retro notes then dynamic dot tracks the edge before contact | Timeout | Test timeout of 45000ms exceeded. |
| [repeat.spec.ts:211](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/repeat.spec.ts#L211) / chromium | Lines When clicking inside a retro edge then the start ring stays outside | Bestanden |  |
| C3 / Zusatz | Frame samt zwei Notizen, manuellem Pfeil und Label gemeinsam verschieben | Fehlgeschlagene Assertion | Bestätigt: manuelle Knicke und Label bleiben an der alten Position. |
| C1 / Zusatz | Gemischte Gruppe verschieben, sperren, entsperren und entgruppieren | Bestanden |  |
| C6 / Zusatz | Kurve von Notiz-Ecke zum sichtbaren Ellipsenrand | Fehlgeschlagene Assertion | Bestätigt: Kurve schneidet die Ellipse trotz korrekter gespeicherter Bindung. |
| C2 / Zusatz | Manuell umgeformten Pfeil an beiden Enden nacheinander ziehen; Label und Reload | Bestanden | Wiederholung bestanden; Erstlauf: Blockiert |
| C4 / Zusatz | Pfeil an Textbox: Umbruch durch Eingabe und anschließenden Breiten-Resize | Fehlgeschlagene Assertion | Bestätigt: Modellhöhe bleibt 174 px, Text wächst auf 464 px. |
| C5 / Zusatz | Sichtbare Snapping-Guides und Modellposition direkt prüfen | Bestanden |  |
| [undo.spec.ts:5](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/undo.spec.ts#L5) / chromium | later changes still become separate undo steps | Bestanden |  |
| [undo.spec.ts:25](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/undo.spec.ts#L25) / chromium | each send is a separate undo step | Bestanden |  |

## D · Dateien, Speicher und Datenschutz

| Quelle / Profil | Fall | Ergebnis | Hinweis |
| --- | --- | --- | --- |
| [delete-error.spec.ts:67](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/delete-error.spec.ts#L67) / chromium | the board stays open and the dialog allows a retry | Bestanden |  |
| [delete-error.spec.ts:96](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/delete-error.spec.ts#L96) / chromium | edits after cancelling stay saved | Bestanden |  |
| [delete-error.spec.ts:115](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/delete-error.spec.ts#L115) / chromium | missing indexeddb after opening never claims deletion | Bestanden |  |
| [export.spec.ts:15](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/export.spec.ts#L15) / chromium | png export downloads an image | Bestanden |  |
| [export.spec.ts:25](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/export.spec.ts#L25) / chromium | pdf export has one page per frame | Bestanden |  |
| [export.spec.ts:39](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/export.spec.ts#L39) / chromium | the html file reopens with the board inside | Bestanden |  |
| [export.spec.ts:81](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/export.spec.ts#L81) / chromium | a browser without decompression shows an explanation | Bestanden |  |
| [export.spec.ts:87](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/export.spec.ts#L87) / chromium | the app code is compressed and the page still starts | Bestanden |  |
| [export.spec.ts:99](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/export.spec.ts#L99) / chromium | styles and code travel compressed and the charset comes first | Bestanden |  |
| [export.spec.ts:112](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/export.spec.ts#L112) / chromium | the html file stays small | Bestanden |  |
| [export.spec.ts:123](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/export.spec.ts#L123) / chromium | the export carries styles and code only once | Bestanden |  |
| [export.spec.ts:161](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/export.spec.ts#L161) / chromium | only the selected objects are in the image | Bestanden |  |
| [export.spec.ts:193](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/export.spec.ts#L193) / chromium | a selected frames contents are in the image | Bestanden |  |
| [font-export.spec.ts:5](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/font-export.spec.ts#L5) / chromium | Typography When reopening an export then Roboto and its license are available offline | Bestanden |  |
| [import.spec.ts:60](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/import.spec.ts#L60) / chromium | the file carries no key unless asked and file save never carries one | Bestanden |  |
| [import.spec.ts:87](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/import.spec.ts#L87) / chromium | the file carries the key when the checkbox is checked | Bestanden |  |
| [import.spec.ts:99](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/import.spec.ts#L99) / chromium | a fresh context gets a new key but keeps the board id | Bestanden |  |
| [import.spec.ts:115](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/import.spec.ts#L115) / chromium | the same browser reuses its known key | Bestanden |  |
| [import.spec.ts:130](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/import.spec.ts#L130) / chromium | a file with a key opens with that key | Bestanden |  |
| [import.spec.ts:145](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/import.spec.ts#L145) / chromium | opening as own board keeps both boards apart | Bestanden |  |
| [import.spec.ts:177](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/import.spec.ts#L177) / chromium | inserting it merges into the open board | Bestanden |  |
| [import.spec.ts:199](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/import.spec.ts#L199) / chromium | a json objects file opens as its own board | Bestanden |  |
| [import.spec.ts:217](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/import.spec.ts#L217) / chromium | a changed note merges without asking and is counted | Bestanden |  |
| [import.spec.ts:248](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/import.spec.ts#L248) / chromium | the import is rejected and the board stays unchanged | Bestanden |  |
| [import.spec.ts:272](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/import.spec.ts#L272) / chromium | the file carries the board id | Bestanden |  |
| [own-board.spec.ts:65](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/own-board.spec.ts#L65) / chromium | the open board stays unchanged in both tabs and an error is shown | Bestanden |  |
| [own-board.spec.ts:102](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/own-board.spec.ts#L102) / chromium | the open board stays unchanged and no navigation happens | Bestanden |  |
| [privacy.spec.ts:18](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/privacy.spec.ts#L18) / chromium | no connection to a signaling server is opened | Bestanden |  |
| [privacy.spec.ts:29](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/privacy.spec.ts#L29) / chromium | live starts only after consent and is remembered | Bestanden |  |
| [privacy.spec.ts:57](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/privacy.spec.ts#L57) / chromium | copying the link also switches live on | Bestanden |  |
| [privacy.spec.ts:66](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/privacy.spec.ts#L66) / chromium | a failed copy does not switch live on | Bestanden |  |
| [privacy.spec.ts:87](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/privacy.spec.ts#L87) / chromium | it asks before connecting | Bestanden |  |
| [privacy.spec.ts:97](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/privacy.spec.ts#L97) / chromium | only local keeps it offline | Bestanden |  |
| [privacy.spec.ts:113](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/privacy.spec.ts#L113) / chromium | the menu lists all services that see the ip address | Bestanden |  |
| [privacy.spec.ts:137](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/privacy.spec.ts#L137) / chromium | no new signaling attempts happen and live can start again | Bestanden |  |
| [privacy.spec.ts:161](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/privacy.spec.ts#L161) / chromium | tabs still sync via broadcastchannel with live off | Bestanden |  |
| [privacy.spec.ts:195](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/privacy.spec.ts#L195) / chromium | a nonempty sig value is ignored | Bestanden |  |
| [privacy.spec.ts:207](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/privacy.spec.ts#L207) / chromium | a nonempty sig does not skip the shared board question | Bestanden |  |
| [privacy.spec.ts:225](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/privacy.spec.ts#L225) / chromium | no csp violation or console error happens | Bestanden |  |
| [privacy.spec.ts:281](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/privacy.spec.ts#L281) / chromium | the image is not loaded from the network | Bestanden |  |
| [storage.spec.ts:26](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/storage.spec.ts#L26) / chromium | the chip shows not saved and the toast action starts a download | Bestanden |  |
| [storage.spec.ts:41](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/storage.spec.ts#L41) / chromium | clicking the chip starts a download | Bestanden |  |
| [storage.spec.ts:51](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/storage.spec.ts#L51) / chromium | the board is gone and other boards stay | Bestanden |  |
| [storage.spec.ts:89](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/storage.spec.ts#L89) / chromium | cancelling keeps the board | Bestanden |  |
| D2 / Zusatz | HTML-Datei exportieren und isoliert im Browser öffnen | Bestanden |  |
| D1 / Zusatz | JPG-Export liefert eine dekodierbare Datei | Bestanden | Wiederholung bestanden; Erstlauf: Blockiert |

## E · Zusammenarbeit

| Quelle / Profil | Fall | Ergebnis | Hinweis |
| --- | --- | --- | --- |
| [collab.spec.ts:6](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/collab.spec.ts#L6) / chromium | changes and presence appear on the other side | Bestanden |  |
| [collab.spec.ts:22](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/collab.spec.ts#L22) / chromium | undo only reverts own changes | Bestanden |  |
| [collab.spec.ts:39](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/collab.spec.ts#L39) / chromium | concurrent text edits in the same note merge and keep the caret | Bestanden |  |
| [live.spec.ts:31](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/live.spec.ts#L31) / chromium | both see each others notes | Fehlgeschlagene Assertion | Error: expect(received).toContain(expected) // indexOf |
| [signaling.spec.ts:7](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/signaling.spec.ts#L7) / chromium | the chip and the share panel show the error after ten seconds | Bestanden |  |
| [signaling.spec.ts:23](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/signaling.spec.ts#L23) / chromium | the own cloudflare service is the default | Bestanden |  |
| [signaling.spec.ts:36](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/signaling.spec.ts#L36) / chromium | the panel stays inside the window and its last button is reachable | Bestanden |  |
| E1 / Zusatz | Timer über zwei Tabs: Start, Pause, +1 min, Weiter, Beenden | Bestanden |  |

## F · Mobile, Tastatur und Bedienbarkeit

| Quelle / Profil | Fall | Ergebnis | Hinweis |
| --- | --- | --- | --- |
| [accessibility.spec.ts:26](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/accessibility.spec.ts#L26) / chromium | space on a tab focused share button opens sharing | Bestanden |  |
| [accessibility.spec.ts:36](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/accessibility.spec.ts#L36) / chromium | enter on a tab focused share button opens sharing | Bestanden |  |
| [accessibility.spec.ts:43](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/accessibility.spec.ts#L43) / chromium | space and letters still work on the board after clicking a tool button with the mouse | Bestanden |  |
| [accessibility.spec.ts:62](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/accessibility.spec.ts#L62) / chromium | tab cycles inside the privacy dialog and escape returns focus to the trigger | Bestanden |  |
| [accessibility.spec.ts:82](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/accessibility.spec.ts#L82) / chromium | shift tab ends editing without creating a note and keeps the text and selection | Bestanden |  |
| [accessibility.spec.ts:94](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/accessibility.spec.ts#L94) / chromium | enter on the board starts editing the single selected note | Bestanden |  |
| [accessibility.spec.ts:109](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/accessibility.spec.ts#L109) / chromium | find with an empty query lists labelled objects and arrow down plus enter selects | Bestanden |  |
| [accessibility.spec.ts:133](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/accessibility.spec.ts#L133) / chromium | the live region announces the selection | Bestanden |  |
| [accessibility.spec.ts:148](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/accessibility.spec.ts#L148) / chromium | the command notiz einfuegen creates a note in the centre and starts editing | Bestanden |  |
| [accessibility.spec.ts:167](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/accessibility.spec.ts#L167) / chromium | alt arrow right grows the selection width by one | Bestanden |  |
| [mobile.spec.ts:48](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/mobile.spec.ts#L48) / android | one finger on the empty canvas moves the view | Bestanden |  |
| [mobile.spec.ts:48](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/mobile.spec.ts#L48) / iphone | one finger on the empty canvas moves the view | Bestanden |  |
| [mobile.spec.ts:60](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/mobile.spec.ts#L60) / android | tapping selects and tapping the empty canvas deselects | Bestanden |  |
| [mobile.spec.ts:60](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/mobile.spec.ts#L60) / iphone | tapping selects and tapping the empty canvas deselects | Bestanden |  |
| [mobile.spec.ts:72](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/mobile.spec.ts#L72) / android | long press and drag selects with a frame | Bestanden |  |
| [mobile.spec.ts:72](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/mobile.spec.ts#L72) / iphone | long press and drag selects with a frame | Bestanden |  |
| [mobile.spec.ts:85](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/mobile.spec.ts#L85) / android | a two finger gesture zooms without selecting | Bestanden |  |
| [mobile.spec.ts:85](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/mobile.spec.ts#L85) / iphone | a two finger gesture zooms without selecting | Bestanden |  |
| [mobile.spec.ts:97](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/mobile.spec.ts#L97) / android | dragging a note moves it and the context bar waits until release | Bestanden |  |
| [mobile.spec.ts:97](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/mobile.spec.ts#L97) / iphone | dragging a note moves it and the context bar waits until release | Bestanden |  |
| [mobile.spec.ts:121](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/mobile.spec.ts#L121) / android | all tools fit on screen and undo is reachable | Bestanden |  |
| [mobile.spec.ts:121](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/mobile.spec.ts#L121) / iphone | all tools fit on screen and undo is reachable | Bestanden |  |
| [mobile.spec.ts:143](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/mobile.spec.ts#L143) / android | the top bars do not overlap | Bestanden |  |
| [mobile.spec.ts:143](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/mobile.spec.ts#L143) / iphone | the top bars do not overlap | Bestanden |  |
| [mobile.spec.ts:154](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/mobile.spec.ts#L154) / android | a long press on a note opens its menu | Bestanden |  |
| [mobile.spec.ts:154](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/mobile.spec.ts#L154) / iphone | a long press on a note opens its menu | Bestanden |  |
| [mobile.spec.ts:170](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/mobile.spec.ts#L170) / android | a double tap on the empty canvas creates a note | Fehlgeschlagene Assertion | Error: expect(received).toBe(expected) // Object.is equality |
| [mobile.spec.ts:170](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/mobile.spec.ts#L170) / iphone | a double tap on the empty canvas creates a note | Bestanden | Wiederholung bestanden; Erstlauf: Fehlgeschlagene Assertion |
| [mobile.spec.ts:181](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/mobile.spec.ts#L181) / android | the heading does not cover the frame titles | Bestanden |  |
| [mobile.spec.ts:181](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/mobile.spec.ts#L181) / iphone | the heading does not cover the frame titles | Bestanden |  |
| [mobile.spec.ts:201](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/mobile.spec.ts#L201) / android | FocusMode When using touch then the exit and menu stay reachable | Bestanden |  |
| [mobile.spec.ts:201](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/mobile.spec.ts#L201) / iphone | FocusMode When using touch then the exit and menu stay reachable | Bestanden |  |
| [mobile.spec.ts:219](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/mobile.spec.ts#L219) / android | all template buttons fit at 320px | Bestanden |  |
| [mobile.spec.ts:219](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/mobile.spec.ts#L219) / android | all template buttons fit at 360px | Bestanden |  |
| [mobile.spec.ts:219](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/mobile.spec.ts#L219) / android | all template buttons fit at 412px | Bestanden |  |
| [mobile.spec.ts:219](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/mobile.spec.ts#L219) / iphone | all template buttons fit at 320px | Bestanden |  |
| [mobile.spec.ts:219](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/mobile.spec.ts#L219) / iphone | all template buttons fit at 360px | Bestanden |  |
| [mobile.spec.ts:219](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/mobile.spec.ts#L219) / iphone | all template buttons fit at 412px | Bestanden |  |
| [mobile.spec.ts:239](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/mobile.spec.ts#L239) / android | Mobile When placing a custom sticker then the emoji stays intact | Bestanden |  |
| [mobile.spec.ts:239](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/mobile.spec.ts#L239) / iphone | Mobile When placing a custom sticker then the emoji stays intact | Bestanden |  |
| [mobile.spec.ts:250](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/mobile.spec.ts#L250) / android | Mobile When tapping arrow ends then only the second tap creates a line | Bestanden |  |
| [mobile.spec.ts:250](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/mobile.spec.ts#L250) / iphone | Mobile When tapping arrow ends then only the second tap creates a line | Bestanden |  |
| [mobile.spec.ts:261](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/mobile.spec.ts#L261) / android | Mobile When choosing a custom color then tapping the square and sliders updates the note | Bestanden |  |
| [mobile.spec.ts:261](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/mobile.spec.ts#L261) / iphone | Mobile When choosing a custom color then tapping the square and sliders updates the note | Bestanden |  |
| [mobile.spec.ts:276](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/mobile.spec.ts#L276) / android | dragging the middle keeps both notes attached and double tap edits the label | Bestanden |  |
| [mobile.spec.ts:276](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/mobile.spec.ts#L276) / iphone | dragging the middle keeps both notes attached and double tap edits the label | Fehlgeschlagene Assertion | Error: expect(locator).toBeVisible() failed |
| [mobile.spec.ts:304](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/mobile.spec.ts#L304) / android | Mobile When reopening a bent arrow then it avoids both offset notes | Bestanden |  |
| [mobile.spec.ts:304](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/mobile.spec.ts#L304) / iphone | Mobile When reopening a bent arrow then it avoids both offset notes | Bestanden |  |
| F3-android / Zusatz | Doppeltipp auf leerer Boardfläche: android | Bestanden |  |
| F3-iphone / Zusatz | Doppeltipp auf leerer Boardfläche: iphone | Bestanden |  |
| F2 / Zusatz | Fokusmodus: Menü am Rand wieder öffnen, Dialog und dann Modus schließen | Bestanden |  |
| F4-webkit / Zusatz | Linux-WebKit: Notiz, Lizenzen und HTML-Export/Reopen | Bestanden |  |
| F1-android / Zusatz | Zwei-Finger-Zoom per Chromium-Touch: android | Bestanden |  |
| F1-iphone / Zusatz | Zwei-Finger-Zoom per Chromium-Touch: iphone | Bestanden | Wiederholung bestanden; Erstlauf: Fehlgeschlagene Assertion |
| F5-iphone / Zusatz | iPhone-Profil: Doppel-Tipp auf manuell umgeformten Pfeil | Bestanden |  |
| [webkit.spec.ts:14](https://github.com/gdongus/tafel/blob/adacfe881088b847dd1eee59cf5f30c5905f43cc/tests/e2e/webkit.spec.ts#L14) / webkit | start note html export and licenses work without console errors | Timeout | Test timeout of 40000ms exceeded. |
