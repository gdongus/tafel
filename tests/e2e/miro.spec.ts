import { expect, test, type Page } from '@playwright/test';
import { byType, center, createNote, drag, mod, open, toScreen } from './helpers';

// Abnahmetests zum Miro-Abgleich (docs/miro-abgleich.md). Je Test steht die Befund-Nummer im Namen.

const cam = (page: Page) => page.evaluate(() => (window as unknown as { tafel: { app: { cam: { x: number; y: number; z: number } } } }).tafel.app.cam);
const selection = (page: Page) => page.evaluate(() => [...(window as unknown as { tafel: { app: { state: { selection: Set<string> } } } }).tafel.app.state.selection]);
const menuItems = (page: Page) => page.locator('.popover.menu .menu-item').allInnerTexts();

test.describe('Miro_When_using_the_mouse', () => {
  test('B7_then_right_click_opens_a_context_menu_for_the_object_or_the_canvas', async ({ page }) => {
    await open(page);
    await createNote(page, 400, 400, 'Ziel');
    await page.keyboard.press('Escape');
    const [n] = await byType(page, 'note');
    const c = await center(page, n);
    await page.mouse.click(c.x, c.y, { button: 'right' });
    expect(await selection(page)).toEqual([n.id]);
    const items = (await menuItems(page)).join('|');
    expect(items).toContain('Kopieren');
    expect(items).toContain('Löschen');
    await page.keyboard.press('Escape');
    await page.mouse.click(900, 600, { button: 'right' });
    expect(await selection(page)).toEqual([]);
    await page.locator('.popover.menu .menu-item', { hasText: 'Notiz hier einfügen' }).click();
    await page.keyboard.type('Neu');
    await page.keyboard.press('Escape');
    const created = (await byType(page, 'note')).find(o => o.text === 'Neu')!;
    const cc = await center(page, created);
    expect(Math.abs(cc.x - 900)).toBeLessThan(2);
    expect(Math.abs(cc.y - 600)).toBeLessThan(2);
  });

  test('A2_then_right_drag_pans_with_any_tool', async ({ page }) => {
    await open(page);
    await page.keyboard.press('l');
    const before = await cam(page);
    await page.mouse.move(600, 400);
    await page.mouse.down({ button: 'right' });
    await page.mouse.move(700, 450, { steps: 6 });
    await page.mouse.up({ button: 'right' });
    const after = await cam(page);
    expect(after.x - before.x).toBeGreaterThan(90);
    expect(await page.locator('.popover.menu').count()).toBe(0);
    expect(await byType(page, 'line')).toEqual([]);
  });

  test('B3_then_double_click_inside_a_group_selects_the_single_element', async ({ page }) => {
    await open(page);
    await createNote(page, 400, 400, 'A');
    await createNote(page, 700, 400, 'B');
    await page.keyboard.press(`${mod}+a`);
    await page.keyboard.press(`${mod}+g`);
    const [a, b] = (await byType(page, 'note')).sort((p, q) => p.x - q.x);
    const ca = await center(page, a);
    await page.mouse.click(900, 650);
    await page.mouse.click(ca.x, ca.y);
    expect((await selection(page)).sort()).toEqual([a.id, b.id].sort());
    await page.mouse.dblclick(ca.x, ca.y);
    expect(await selection(page)).toEqual([a.id]);
  });

  test('E1_then_shift_while_drawing_a_shape_keeps_equal_sides', async ({ page }) => {
    await open(page);
    await page.keyboard.press('r');
    await page.mouse.move(300, 300);
    await page.mouse.down();
    await page.keyboard.down('Shift');
    await page.mouse.move(500, 380, { steps: 6 });
    await page.mouse.up();
    await page.keyboard.up('Shift');
    const [s] = await byType(page, 'shape');
    expect(s.w).toBeCloseTo(s.h, 0);
  });

  test('B6_then_a_side_handle_stretches_a_shape_in_one_direction', async ({ page }) => {
    await open(page);
    await page.keyboard.press('r');
    await page.mouse.click(500, 400);
    await page.keyboard.press('Escape');
    const [s] = await byType(page, 'shape');
    const c = await center(page, s);
    await page.mouse.click(c.x, c.y);
    const e = await toScreen(page, s.x + s.w, s.y + s.h / 2);
    await drag(page, { x: e.x + 4, y: e.y }, { x: e.x + 104, y: e.y + 40 });
    const [after] = await byType(page, 'shape');
    expect(after.h).toBeCloseTo(s.h, 5);
    expect(after.w).toBeGreaterThan(s.w + 60);
  });

  test('F1_then_hovering_a_note_shows_connection_points_to_draw_a_line_from', async ({ page }) => {
    await open(page);
    await createNote(page, 400, 400, 'Von');
    await createNote(page, 800, 400, 'Nach');
    await page.mouse.click(1000, 700);
    const [a, b] = (await byType(page, 'note')).sort((p, q) => p.x - q.x);
    const ca = await center(page, a);
    await page.mouse.move(ca.x, ca.y, { steps: 3 });
    // rechter Verbindungspunkt: 14 px rechts neben der Kante
    const dot = await toScreen(page, a.x + a.w, a.y + a.h / 2);
    await page.mouse.move(dot.x + 8, dot.y, { steps: 4 });
    await drag(page, { x: dot.x + 14, y: dot.y }, await center(page, b));
    const [line] = await byType(page, 'line');
    expect((line.from as { id?: string }).id).toBe(a.id);
    expect((line.to as { id?: string }).id).toBe(b.id);
  });

  test('X6_then_tab_creates_the_next_note_like_the_plus_handle', async ({ page }) => {
    await open(page);
    await createNote(page, 400, 400, 'A');
    await createNote(page, 700, 400, 'B');
    await page.keyboard.press(`${mod}+a`);
    await page.keyboard.press(`${mod}+g`);
    const [a] = (await byType(page, 'note')).sort((p, q) => p.x - q.x);
    await page.mouse.click(900, 650);
    const ca = await center(page, a);
    await page.mouse.dblclick(ca.x, ca.y);
    await page.mouse.dblclick(ca.x, ca.y);
    await page.keyboard.press('Tab');
    await page.keyboard.type('C');
    await page.keyboard.press('Escape');
    const c = (await byType(page, 'note')).find(o => o.text === 'C')!;
    expect(c.group).toBeUndefined();
    expect(c.x - (a.x + a.w)).toBe(32);
  });

  test('I1_then_paste_puts_the_copy_centred_under_the_pointer', async ({ page }) => {
    await open(page);
    await createNote(page, 400, 400, 'Kopie');
    await page.keyboard.press('Escape');
    const [n] = await byType(page, 'note');
    const c = await center(page, n);
    await page.mouse.click(c.x, c.y);
    await page.keyboard.press(`${mod}+c`);
    await page.mouse.move(900, 500);
    await page.keyboard.press(`${mod}+v`);
    await expect.poll(async () => (await byType(page, 'note')).length).toBe(2);
    const copy = (await byType(page, 'note')).find(o => o.id !== n.id)!;
    const cc = await center(page, copy);
    expect(Math.abs(cc.x - 900)).toBeLessThan(2);
    expect(Math.abs(cc.y - 500)).toBeLessThan(2);
  });

  test('H1_then_a_frame_gets_a_preset_format', async ({ page }) => {
    await open(page);
    await page.keyboard.press('f');
    await page.mouse.click(600, 400);
    await page.keyboard.press('Escape');
    const [f] = await byType(page, 'frame');
    await page.evaluate(id => (window as unknown as { tafel: { app: { state: { select(ids: string[]): void } } } }).tafel.app.state.select([id]), f.id);
    await page.locator('.ctx button', { hasText: 'Format' }).click();
    await page.locator('.popover.menu .menu-item', { hasText: '16:9' }).click();
    const [after] = await byType(page, 'frame');
    expect([after.w, after.h, after.x, after.y]).toEqual([1600, 900, f.x, f.y]);
  });

  test('A3_then_the_zoom_menu_offers_steps_up_to_400_percent', async ({ page }) => {
    await open(page);
    await page.locator('.zoombar .zoom-label').click();
    const items = (await menuItems(page)).join('|');
    for (const p of ['25 %', '50 %', '100 %', '150 %', '200 %', '400 %']) expect(items).toContain(p);
    await page.locator('.popover.menu .menu-item', { hasText: '400 %' }).click();
    await expect.poll(async () => (await cam(page)).z).toBe(4);
    await page.keyboard.press(`${mod}+=`);
    await page.waitForTimeout(300);
    expect((await cam(page)).z).toBeLessThanOrEqual(4);
  });
});


test('Paste_When_repeating_without_deselecting_then_each_copy_is_visible_and_undoable', async ({ page }) => {
  await open(page);
  await createNote(page, 400, 400, 'Serie');
  await page.keyboard.press('Escape');
  const [original] = await byType(page, 'note');
  const p = await center(page, original);
  await page.mouse.click(p.x, p.y);
  await page.keyboard.press(`${mod}+c`);
  await page.mouse.move(800, 400);
  const copies = [];
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press(`${mod}+v`);
    await expect.poll(async () => (await byType(page, 'note')).length).toBe(i + 2);
    const [copy] = await page.evaluate(() => window.tafel.app.selected());
    expect(copy.text).toBe('Serie');
    copies.push(copy);
  }
  expect(new Set(copies.map(o => o.id)).size).toBe(3);
  expect(new Set(copies.map(o => o.x)).size).toBe(3);
  expect(new Set(copies.map(o => o.y)).size).toBe(3);
  await page.keyboard.press(`${mod}+z`);
  await expect.poll(async () => (await byType(page, 'note')).length).toBe(3);
  await page.mouse.move(560, 250);
  await page.keyboard.press(`${mod}+v`);
  const [moved] = await page.evaluate(() => window.tafel.app.selected());
  expect(await center(page, moved)).toMatchObject({ x: 560, y: 250 });
});

test('Paste_When_copying_multiple_notes_then_offset_the_set_together_and_reuse_undone_positions', async ({ page }) => {
  await open(page);
  await createNote(page, 300, 300, 'A');
  await createNote(page, 600, 300, 'B');
  await page.keyboard.press('Escape');
  await page.keyboard.press(`${mod}+a`);
  await page.keyboard.press(`${mod}+c`);
  await page.mouse.move(900, 400);
  const paste = async () => {
    await page.keyboard.press(`${mod}+v`);
    const ids = await selection(page);
    const notes = (await byType(page, 'note')).filter(o => ids.includes(o.id)).sort((a, b) => a.x - b.x);
    expect(notes.map(o => o.text)).toEqual(['A', 'B']);
    return notes.map(o => ({ x: o.x, y: o.y }));
  };
  const first = await paste();
  const second = await paste();
  expect(second).toEqual(first.map(o => ({ x: o.x + 24, y: o.y + 24 })));
  await page.keyboard.press(`${mod}+z`);
  expect(await paste()).toEqual(second);
});
