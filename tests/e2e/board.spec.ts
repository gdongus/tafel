import { expect, test } from '@playwright/test';
import { byType, center, createNote, drag, lineEnds, mod, objects, open, toScreen, type Obj } from './helpers';

test.describe('Board_When_working_with_notes', () => {
  test('then_double_click_creates_a_note_and_typing_fills_it', async ({ page }) => {
    await open(page);
    await createNote(page, 500, 400, 'Erste Idee');
    const [note] = await byType(page, 'note');
    expect(note.text).toBe('Erste Idee');
    // Die Notiz liegt mittig unter dem Doppelklick
    const c = await center(page, note);
    expect(Math.abs(c.x - 500)).toBeLessThan(2);
    expect(Math.abs(c.y - 400)).toBeLessThan(2);
  });

  test('then_tab_while_typing_adds_the_next_note_to_the_right', async ({ page }) => {
    await open(page);
    await page.mouse.dblclick(400, 400);
    await page.keyboard.type('Eins');
    await page.keyboard.press('Tab');
    await page.keyboard.type('Zwei');
    await page.keyboard.press('Escape');
    const notes = (await byType(page, 'note')).sort((a, b) => a.x - b.x);
    expect(notes.map(n => n.text)).toEqual(['Eins', 'Zwei']);
    expect(notes[1].y).toBe(notes[0].y);
    expect(notes[1].x).toBeGreaterThan(notes[0].x + notes[0].w);
  });

  test('then_dragging_moves_the_note_and_snaps_to_a_neighbour', async ({ page }) => {
    await open(page);
    await createNote(page, 400, 300, 'A');
    await createNote(page, 700, 520, 'B');
    const [a, b] = (await byType(page, 'note')).sort((p, q) => p.x - q.x);
    // B fast auf die Höhe von A ziehen: rastet an der Oberkante ein
    const from = await center(page, b);
    await page.mouse.click(from.x, from.y);
    await drag(page, from, { x: from.x + 40, y: from.y - (b.y - a.y) + 3 });
    const moved = (await objects(page)).find(o => o.id === b.id)!;
    expect(moved.y).toBe(a.y);
    expect(moved.x).toBeGreaterThan(b.x + 30);
  });

  test('then_undo_and_redo_restore_the_previous_state', async ({ page }) => {
    await open(page);
    await createNote(page, 500, 400, 'Weg damit');
    await page.keyboard.press(`${mod}+z`);
    await page.keyboard.press(`${mod}+z`);
    await expect.poll(async () => (await byType(page, 'note')).length).toBe(0);
    await page.keyboard.press(`${mod}+Shift+z`);
    await page.keyboard.press(`${mod}+Shift+z`);
    await expect.poll(async () => (await byType(page, 'note')).map(n => n.text)).toEqual(['Weg damit']);
  });

  test('then_delete_removes_and_duplicate_copies_the_selection', async ({ page }) => {
    await open(page);
    await createNote(page, 500, 400, 'Kopie');
    const [n] = await byType(page, 'note');
    const c = await center(page, n);
    await page.mouse.click(c.x, c.y);
    await page.keyboard.press(`${mod}+d`);
    await expect.poll(async () => (await byType(page, 'note')).length).toBe(2);
    await page.keyboard.press('Delete');
    await expect.poll(async () => (await byType(page, 'note')).length).toBe(1);
  });

  test('then_the_plus_handle_adds_an_equal_note_ready_for_typing', async ({ page }) => {
    await open(page);
    await createNote(page, 400, 400, 'Erste');
    const [n] = await byType(page, 'note');
    const c = await center(page, n);
    await page.mouse.click(c.x, c.y);
    await page.locator('.plus-handle[aria-label$="rechts"]').click();
    await page.keyboard.type('Zweite');
    await page.keyboard.press('Escape');
    const notes = (await byType(page, 'note')).sort((a, b) => a.x - b.x);
    expect(notes.map(x => x.text)).toEqual(['Erste', 'Zweite']);
    expect(notes[1].w).toBe(notes[0].w);
    expect(notes[1].y).toBe(notes[0].y);
  });

  test('then_alt_drag_leaves_the_original_and_moves_a_copy', async ({ page }) => {
    await open(page);
    await createNote(page, 400, 400, 'Original');
    const [n] = await byType(page, 'note');
    const c = await center(page, n);
    await page.mouse.click(c.x, c.y);
    await page.keyboard.down('Alt');
    await drag(page, c, { x: c.x + 250, y: c.y + 30 });
    await page.keyboard.up('Alt');
    const notes = (await byType(page, 'note')).sort((a, b) => a.x - b.x);
    expect(notes.length).toBe(2);
    expect(notes[0].x).toBe(n.x);
    expect(notes[1].text).toBe('Original');
    expect(notes[1].x).toBeGreaterThan(n.x + 200);
  });

  test('then_the_context_bar_stays_out_of_sight_while_an_element_is_dragged', async ({ page }) => {
    await open(page);
    await createNote(page, 400, 400, 'Zieh mich');
    await createNote(page, 800, 400, 'Mich auch');
    const ctxOpacity = () => page.evaluate(() => {
      const el = document.querySelector<HTMLElement>('.ctx');
      return !el || el.hidden ? 0 : Number(getComputedStyle(el).opacity);
    });
    const [a, b] = (await byType(page, 'note')).sort((p, q) => p.x - q.x);
    // 1. Ausgewähltes Element ziehen
    const ca = await center(page, a);
    await page.mouse.click(ca.x, ca.y);
    await expect.poll(ctxOpacity).toBe(1);
    await page.mouse.move(ca.x, ca.y);
    await page.mouse.down();
    await page.mouse.move(ca.x + 40, ca.y + 80, { steps: 6 });
    expect(await ctxOpacity()).toBe(0);
    await page.mouse.up();
    await expect.poll(ctxOpacity).toBe(1);
    // 2. Nicht ausgewähltes Element direkt ziehen: schon beim Drücken keine Leiste
    const cb = await center(page, b);
    await page.mouse.move(cb.x, cb.y);
    await page.mouse.down();
    await page.waitForTimeout(100);
    expect(await ctxOpacity()).toBe(0);
    await page.mouse.move(cb.x + 40, cb.y + 80, { steps: 6 });
    expect(await ctxOpacity()).toBe(0);
    await page.mouse.up();
    await expect.poll(ctxOpacity).toBe(1);
  });

  test('then_the_context_bar_changes_the_note_colour', async ({ page }) => {
    // The swatch name „Blau“ belongs to the classic palette.
    await page.addInitScript(() => localStorage.setItem('tafel.scheme', 'Klassisch'));
    await open(page);
    await createNote(page, 500, 400, 'Farbe');
    const [n] = await byType(page, 'note');
    const c = await center(page, n);
    await page.mouse.click(c.x, c.y);
    await page.locator('.ctx .swatch').first().click();
    await page.locator('.ctx-pop .swatch[aria-label="Blau"]').click();
    await expect.poll(async () => (await byType(page, 'note'))[0].color).toBe('blue');
  });

  test('then_the_board_survives_a_reload', async ({ page }) => {
    const hash = '#b=persisttest1&k=abcdefghijkl';
    await open(page, { local: false, hash });
    await createNote(page, 500, 400, 'Bleibt');
    await page.waitForTimeout(300);
    await page.reload();
    await page.waitForFunction(() => (window as unknown as { tafel?: unknown }).tafel);
    await expect.poll(async () => (await byType(page, 'note')).map(n => n.text)).toEqual(['Bleibt']);
  });
});

test.describe('Board_When_shown_on_a_high_density_display', () => {
  test.use({ deviceScaleFactor: 3 });

  // Regression: ohne Kantenglättung zeichnete Safari auf dem iPhone Rechtecke nur mit zwei Seiten.
  test('then_edges_are_antialiased', async ({ page }) => {
    await open(page);
    const aa = await page.evaluate(() => {
      const t = (window as unknown as { tafel: { renderer: { app: { renderer: { gl: WebGL2RenderingContext } } } } }).tafel;
      return t.renderer.app.renderer.gl.getContextAttributes()?.antialias;
    });
    expect(aa).toBe(true);
  });
});

test.describe('Board_When_reading_the_licenses', () => {
  test('then_the_menu_shows_the_notices_of_all_bundled_libraries', async ({ page }) => {
    await open(page);
    await page.locator('.topleft [data-menu]').click();
    await page.locator('.popover.menu .menu-item', { hasText: 'Licenses' }).click();
    const text = await page.locator('.dialog.licenses pre').innerText();
    for (const lib of ['pixi.js', 'yjs', 'y-webrtc', 'y-indexeddb', 'lib0']) expect(text).toContain(lib);
    expect(text).toContain('Permission is hereby granted');
    // tafel selbst steht unter MIT
    expect(text).toContain('Copyright (c) 2026 tafel authors');
  });
});

test.describe('Board_When_reopening', () => {
  test('then_the_last_view_of_the_board_is_restored', async ({ page }) => {
    const hash = '#b=camtest1&k=abcdefghijkl';
    await open(page, { local: false, hash });
    await createNote(page, 500, 400, 'Hier');
    type Cam = { x: number; y: number; z: number };
    const cam = () => page.evaluate(() => (window as unknown as { tafel: { app: { cam: Cam } } }).tafel.app.cam);
    await page.evaluate(() => (window as unknown as { tafel: { app: { setCam(c: Cam): void } } }).tafel.app.setCam({ x: 120, y: -80, z: 1.5 }));
    await page.waitForTimeout(700);
    await page.reload();
    await page.waitForFunction(() => (window as unknown as { tafel?: unknown }).tafel);
    expect(await cam()).toEqual({ x: 120, y: -80, z: 1.5 });
  });
});

test.describe('Board_When_drawing_shapes_lines_and_frames', () => {
  test('then_a_shape_is_drawn_by_dragging_and_gets_its_text', async ({ page }) => {
    await open(page);
    await page.keyboard.press('r');
    await drag(page, { x: 400, y: 300 }, { x: 600, y: 420 });
    await page.keyboard.type('Start');
    await page.keyboard.press('Escape');
    const [s] = await byType(page, 'shape');
    expect(s.kind).toBe('rect');
    expect(s.fill).toBe('green');
    expect(s.strokeWidth).toBe(0);
    expect(s.text).toBe('Start');
    expect(Math.round(s.w)).toBe(200);
  });

  test('then_a_line_binds_to_notes_and_follows_them', async ({ page }) => {
    await open(page);
    await createNote(page, 350, 400, 'Von');
    await createNote(page, 850, 400, 'Nach');
    const [a, b] = (await byType(page, 'note')).sort((p, q) => p.x - q.x);
    await page.keyboard.press('l');
    await drag(page, await center(page, a), await center(page, b));
    const [line] = await byType(page, 'line');
    expect((line.from as { id?: string }).id).toBe(a.id);
    expect((line.to as { id?: string }).id).toBe(b.id);
    // Notiz verschieben: die Linie bleibt gebunden
    await page.keyboard.press('v');
    const cb = await center(page, b);
    await page.mouse.click(cb.x, cb.y);
    await drag(page, cb, { x: cb.x, y: cb.y + 150 });
    const after = (await byType(page, 'line'))[0];
    expect((after.to as { id?: string }).id).toBe(b.id);
  });

  test('then_a_line_keeps_its_anchor_points_when_a_shape_moves', async ({ page }) => {
    await open(page);
    for (const x of [350, 850]) {
      await page.keyboard.press('r');
      await page.mouse.click(x, 400);
      await page.keyboard.press('Escape');
    }
    const [a, b] = (await byType(page, 'shape')).sort((p, q) => p.x - q.x);
    await page.keyboard.press('l');
    await drag(page, await center(page, a), await center(page, b));
    const [line] = await byType(page, 'line');
    const before = await lineEnds(page, line.id);
    await page.keyboard.press('v');
    const cb = await center(page, b);
    await page.mouse.click(cb.x, cb.y);
    await drag(page, cb, { x: cb.x, y: cb.y + 150 });
    const moved = (await byType(page, 'shape')).find(o => o.id === b.id)!;
    const dy = moved.y - b.y;
    expect(dy).toBeGreaterThan(50);
    const after = await lineEnds(page, line.id);
    // Ende an der stehenden Form bleibt, wo es war
    expect(after.a.x).toBeCloseTo(before.a.x, 1);
    expect(after.a.y).toBeCloseTo(before.a.y, 1);
    // Ende an der bewegten Form wandert mit ihr, am selben Punkt der Form
    expect(after.b.x).toBeCloseTo(before.b.x, 1);
    expect(after.b.y).toBeCloseTo(before.b.y + dy, 1);
  });

  test('then_an_older_line_without_anchors_keeps_its_look_and_its_anchors', async ({ page }) => {
    await open(page);
    const ids = await page.evaluate(() => {
      type T = { board: { create(o: object): string; update(id: string, p: object): void }; linePoints(id: string): number[] };
      const t = (window as unknown as { tafel: T }).tafel;
      const shape = { type: 'shape', kind: 'rect', w: 200, h: 120, fill: 'white', stroke: 'dark', strokeWidth: 2, text: '', fontSize: 16 };
      const a = t.board.create({ ...shape, x: 0, y: 0 });
      const b = t.board.create({ ...shape, x: 500, y: 80 });
      const l = t.board.create({ type: 'line', x: 0, y: 0, w: 0, h: 0, from: { id: a, x: 0, y: 0 }, to: { id: b, x: 0, y: 0 }, style: 'straight', startCap: 'none', endCap: 'arrow', color: 'dark', width: 2 });
      // Stand vor den festen Ankern: Endpunkte ohne ax/ay, wie aus einer älteren Datei
      t.board.update(l, { from: { id: a, x: 0, y: 0 }, to: { id: b, x: 0, y: 0 } });
      return { a, b, l, floating: t.linePoints(l) };
    });
    // Die Linie bekommt Anker dort, wo sie andockt: Sie sieht aus wie vorher
    await expect.poll(async () => ((await byType(page, 'line'))[0] as Obj & { from: { ax?: number } }).from.ax).toBeDefined();
    const before = await lineEnds(page, ids.l);
    expect(before.a.x).toBeCloseTo(ids.floating[0], 1);
    expect(before.a.y).toBeCloseTo(ids.floating[1], 1);
    expect(before.b.x).toBeCloseTo(ids.floating[ids.floating.length - 2], 1);
    expect(before.b.y).toBeCloseTo(ids.floating[ids.floating.length - 1], 1);
    // Verschieben per Pfeiltaste: das Ende an der stehenden Form bleibt
    const b = (await objects(page)).find(o => o.id === ids.b)!;
    const cb = await center(page, b);
    await page.mouse.click(cb.x, cb.y);
    for (let i = 0; i < 5; i++) await page.keyboard.press('Shift+ArrowDown');
    await expect.poll(async () => (await objects(page)).find(o => o.id === ids.b)!.y).toBe(b.y + 50);
    const after = await lineEnds(page, ids.l);
    expect(after.a.x).toBeCloseTo(before.a.x, 1);
    expect(after.a.y).toBeCloseTo(before.a.y, 1);
  });

  test('then_the_pen_creates_a_smoothed_stroke', async ({ page }) => {
    await open(page);
    await page.keyboard.press('p');
    await page.mouse.move(300, 300);
    await page.mouse.down();
    for (let i = 0; i < 40; i++) await page.mouse.move(300 + i * 8, 300 + Math.sin(i / 4) * 40);
    await page.mouse.up();
    const [pen] = await byType(page, 'pen');
    expect((pen.points as number[]).length).toBeGreaterThan(6);
  });

  test('then_a_frame_carries_its_contents_when_moved', async ({ page }) => {
    await open(page);
    await createNote(page, 500, 400, 'Drin');
    await page.keyboard.press('f');
    await drag(page, { x: 300, y: 250 }, { x: 750, y: 600 });
    await page.keyboard.press('Escape');
    const [frame] = await byType(page, 'frame');
    const [note] = await byType(page, 'note');
    // Am Titel ziehen
    const title = await toScreen(page, frame.x + 20, frame.y - 12);
    await drag(page, title, { x: title.x + 100, y: title.y + 50 });
    const movedNote = (await byType(page, 'note'))[0];
    expect(Math.round(movedNote.x - note.x)).toBe(100);
    expect(Math.round(movedNote.y - note.y)).toBe(50);
  });

  test('then_a_comment_keeps_the_written_entry', async ({ page }) => {
    await open(page);
    await page.keyboard.press('c');
    await page.mouse.click(600, 400);
    await page.locator('.comment-pop textarea').fill('Bitte prüfen');
    await page.locator('.comment-pop textarea').press('Enter');
    await expect.poll(async () => ((await byType(page, 'comment'))[0]?.entries as Array<{ text: string }> | undefined)?.map(e => e.text)).toEqual(['Bitte prüfen']);
  });
});

test.describe('Board_When_placing_notes_and_templates', () => {
  test('then_notes_are_128_units_and_template_notes_stay_inside_their_frames', async ({ page }) => {
    await open(page);
    await createNote(page, 400, 300, 'Einzeln');
    const [single] = await byType(page, 'note');
    expect([single.w, single.h]).toEqual([128, 128]);
    for (let i = 0; i < 4; i++) {
      await page.evaluate(() => {
        const t = (window as unknown as { tafel: { board: { all(): Array<{ id: string }>; remove(ids: string[]): void } } }).tafel;
        t.board.remove(t.board.all().map(o => o.id));
      });
      await expect(page.locator('.empty-hint .templates button').nth(i)).toBeVisible();
      await page.locator('.empty-hint .templates button').nth(i).click();
      const objs = await objects(page);
      const frames = objs.filter(o => o.type === 'frame');
      const notes = objs.filter(o => o.type === 'note');
      expect(notes.length).toBeGreaterThan(0);
      // Retrospektive und Kanban: jede Spalte fasst mindestens 3 × 5 Notizen (mit 16er Abstand)
      if (i < 2) for (const f of frames) expect(Math.floor((f.w - 16) / 144) * Math.floor((f.h - 16) / 144)).toBeGreaterThanOrEqual(15);
      for (const f of frames) {
        const inside = notes.filter(n => n.x >= f.x && n.x < f.x + f.w && n.y >= f.y && n.y < f.y + f.h);
        const rows = i === 3 ? 3 : 5;
        expect(f.w).toBeGreaterThanOrEqual(3 * single.w + 4 * 32);
        expect(f.h).toBeGreaterThanOrEqual(rows * single.h + (rows + 1) * 32);
        for (const [j, n] of inside.sort((a, b) => a.x - b.x).entries()) {
          expect(n.x - f.x).toBe(32 + j * (single.w + 32));
          expect(n.y - f.y).toBe(32);
        }
      }
      for (const n of notes) {
        expect([n.w, n.h]).toEqual([128, 128]);
        if (frames.length) expect(frames.some(f => n.x >= f.x && n.y >= f.y && n.x + n.w <= f.x + f.w && n.y + n.h <= f.y + f.h)).toBe(true);
      }
    }
  });
});

test.describe('Board_When_undoing_user_actions', () => {
  test('then_one_undo_reverts_a_whole_editing_session_after_a_pause', async ({ page }) => {
    await open(page);
    await page.mouse.dblclick(500, 400);
    await page.keyboard.type('Hallo');
    // Länger als Yjs' Zusammenfassungsfenster (500 ms) pausieren: die Sitzung bleibt ein Schritt.
    await page.waitForTimeout(700);
    await page.keyboard.type(' Welt');
    await page.keyboard.press('Escape');
    await expect.poll(async () => (await byType(page, 'note'))[0]?.text).toBe('Hallo Welt');
    await page.keyboard.press(`${mod}+z`);
    await expect.poll(async () => (await byType(page, 'note'))[0]?.text).toBe('');
  });

  test('then_two_quick_commands_are_two_undo_steps', async ({ page }) => {
    await open(page);
    const id = await page.evaluate(() => {
      type T = {
        board: { create(o: object): string; undo: { clear(): void } };
        app: { state: { select(ids: string[]): void } };
      };
      const t = (window as unknown as { tafel: T }).tafel;
      const nid = t.board.create({ type: 'text', x: 200, y: 200, w: 260, h: 30, text: 'Fett', fontSize: 22, bold: false, color: 'dark', align: 'left' });
      t.board.undo.clear();
      t.app.state.select([nid]);
      return nid;
    });
    const bold = async () => ((await objects(page)).find(o => o.id === id)?.bold as boolean | undefined);
    await page.keyboard.press(`${mod}+b`);
    await expect.poll(bold).toBe(true);
    await page.keyboard.press(`${mod}+b`);
    await expect.poll(bold).toBe(false);
    await page.keyboard.press(`${mod}+z`);
    await expect.poll(bold).toBe(true);
    await page.keyboard.press(`${mod}+z`);
    await expect.poll(bold).toBe(false);
  });

  test('then_one_undo_reverts_a_slow_drag', async ({ page }) => {
    await open(page);
    await createNote(page, 500, 400, 'Langsam');
    const [n] = await byType(page, 'note');
    const c = await center(page, n);
    await page.mouse.move(c.x, c.y);
    await page.mouse.down();
    await page.mouse.move(c.x + 60, c.y + 30);
    await page.waitForTimeout(650);
    await page.mouse.move(c.x + 140, c.y + 70);
    await page.waitForTimeout(650);
    await page.mouse.move(c.x + 220, c.y + 110);
    await page.mouse.up();
    await expect.poll(async () => (await byType(page, 'note'))[0]?.x).not.toBe(n.x);
    await page.keyboard.press(`${mod}+z`);
    await expect.poll(async () => (await byType(page, 'note'))[0]?.x).toBe(n.x);
    await expect.poll(async () => (await byType(page, 'note'))[0]?.y).toBe(n.y);
  });

  test('then_a_series_of_arrow_keys_is_one_undo_step', async ({ page }) => {
    await open(page);
    await createNote(page, 500, 400, 'Pfeile');
    const [n] = await byType(page, 'note');
    const c = await center(page, n);
    await page.mouse.click(c.x, c.y);
    for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight');
    await expect.poll(async () => (await byType(page, 'note'))[0]?.x).toBe(n.x + 3);
    await page.keyboard.press(`${mod}+z`);
    await expect.poll(async () => (await byType(page, 'note'))[0]?.x).toBe(n.x);
  });
});

test.describe('Board_When_using_helpers', () => {
  test('then_a_template_from_the_empty_board_inserts_frames_and_notes', async ({ page }) => {
    await open(page);
    await page.locator('.empty-hint .templates button').first().click();
    const objs = await objects(page);
    expect(objs.filter(o => o.type === 'frame').length).toBeGreaterThan(0);
    await expect(page.locator('.empty-hint')).toBeHidden();
  });

  test('then_search_finds_text_and_selects_the_note', async ({ page }) => {
    await open(page);
    await createNote(page, 300, 300, 'Apfel');
    await createNote(page, 700, 300, 'Birne');
    await page.keyboard.press(`${mod}+f`);
    await page.keyboard.type('birne');
    await page.keyboard.press('Enter');
    const birne = (await byType(page, 'note')).find(n => n.text === 'Birne')!;
    const sel = await page.evaluate(() => [...(window as unknown as { tafel: { app: { state: { selection: Set<string> } } } }).tafel.app.state.selection]);
    expect(sel).toEqual([birne.id]);
  });

  test('then_tool_shortcuts_switch_the_active_tool', async ({ page }) => {
    await open(page);
    for (const [key, tool] of [['n', 'note'], ['t', 'text'], ['s', 'shape'], ['l', 'line'], ['p', 'pen'], ['e', 'eraser'], ['f', 'frame'], ['v', 'select']]) {
      await page.keyboard.press(key);
      await expect(page.locator(`.toolbar [data-tool="${tool === 'eraser' ? 'pen' : tool}"]`)).toHaveAttribute('aria-pressed', 'true');
    }
  });
});

test('Frame_When_editing_multiline_titles_then_the_field_grows_upward_and_shrinks_again', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const t = (window as unknown as { tafel: { board: { create(o: object): string }; app: { setCam(c: object): void } } }).tafel;
    t.app.setCam({ x: 0, y: 0, z: 1 });
    t.board.create({ type: 'frame', x: 400, y: 350, w: 300, h: 220, title: 'Eins', fill: 'white' });
  });
  const field = page.locator('.text-editor[data-type="frame"]');
  await page.mouse.dblclick(420, 332);
  await expect(field).toBeVisible();
  const first = (await field.boundingBox())!;
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Zwei');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Drei');
  const box = (await field.boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(first.height + 44);
  expect(box.y + box.height).toBeCloseTo(first.y + first.height);
  await page.keyboard.press('Escape');
  expect((await byType(page, 'frame'))[0].title).toBe('Eins\nZwei\nDrei');
  await page.mouse.dblclick(420, 290);
  await expect(field).toBeVisible();
  await page.keyboard.press(mod + '+a');
  await page.keyboard.type('Kurz');
  expect((await field.boundingBox())!.height).toBe(first.height);
  await page.keyboard.insertText(' langer Text für automatische Umbrüche im schmalen Rahmen');
  expect((await field.boundingBox())!.height).toBeGreaterThan(first.height);
});

test('Retro_When_adding_notes_with_plus_and_tab_then_three_fit_across_and_five_down', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Retrospektive' }).click();
  await page.waitForTimeout(500); // Zoom zur Vorlage abschließen.
  const [frame] = (await byType(page, 'frame')).sort((a, b) => a.x - b.x);
  const [first] = (await byType(page, 'note')).sort((a, b) => a.x - b.x);
  const p = await center(page, first);
  await page.mouse.click(p.x, p.y);
  await page.getByRole('button', { name: 'Neues Element rechts' }).click();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Escape');
  const row = (await byType(page, 'note')).sort((a, b) => a.x - b.x).slice(0, 3);
  expect(row[2].x + row[2].w).toBeLessThanOrEqual(frame.x + frame.w - 16);
  const third = await center(page, row[2]);
  await page.mouse.move(third.x, third.y);
  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'Neues Element unten' }).click();
  const column = (await byType(page, 'note')).filter(n => n.x === row[2].x);
  expect(column).toHaveLength(5);
  expect(Math.max(...column.map(n => n.y + n.h))).toBeLessThanOrEqual(frame.y + frame.h - 16);
});
