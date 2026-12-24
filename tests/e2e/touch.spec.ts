import { expect, test, type Page } from '@playwright/test';
import { byType, center, createNote, mod, open } from './helpers';

const selection = (page: Page) =>
  page.evaluate(() => [...(window as unknown as { tafel: { app: { state: { selection: Set<string> } } } }).tafel.app.state.selection]);
const cam = (page: Page) =>
  page.evaluate(() => (window as unknown as { tafel: { app: { cam: { x: number; y: number; z: number } } } }).tafel.app.cam);
const editingId = (page: Page) =>
  page.evaluate(() => (window as unknown as { tafel: { app: { editingId: string | null } } }).tafel.app.editingId);
const focusedText = (page: Page) =>
  page.evaluate(() => {
    const a = document.activeElement as HTMLElement | null;
    return a ? (a.getAttribute('aria-label') || a.textContent || '').trim().replace(/\s+/g, ' ') : '';
  });

/** Fokussiert ein Element per echter Tab-Navigation (`:focus-visible`). */
async function tabTo(page: Page, selector: string): Promise<void> {
  const focused = (sel: string) =>
    page.evaluate(s => {
      const el = document.querySelector(s);
      return !!el && document.activeElement === el;
    }, selector);
  for (let i = 0; i < 60; i++) {
    if (await focused(selector)) return;
    await page.keyboard.press('Tab');
  }
  expect(await focused(selector)).toBe(true);
}

async function palettePick(page: Page, query: string): Promise<void> {
  await page.keyboard.press(`${mod}+k`);
  await page.keyboard.type(query);
  await expect(page.locator('.palette .results [role="option"]', { hasText: query }).first()).toBeVisible();
  await page.keyboard.press('Enter');
}

async function clearBoard(page: Page): Promise<void> {
  await page.evaluate(() => {
    const t = (window as unknown as { tafel: any }).tafel;
    t.board.remove(t.board.all().map((o: any) => o.id));
  });
}

function makeObjects(page: Page) {
  return page.evaluate(() => {
    const t = (window as unknown as { tafel: any }).tafel;
    t.app.setCam({ x: 640, y: 400, z: 1 });
    const a = t.board.create({ type: 'note', x: 0, y: 0, w: 120, h: 120, color: 'yellow', text: 'Apfel', fontSize: 0, align: 'left' });
    const b = t.board.create({ type: 'note', x: 400, y: 0, w: 120, h: 120, color: 'yellow', text: 'Birne', fontSize: 0, align: 'left' });
    const s = t.board.create({ type: 'shape', x: 0, y: 300, w: 200, h: 120, kind: 'rect', fill: 'green', stroke: 'dark', strokeWidth: 0, text: '', fontSize: 16 });
    t.board.undo.clear();
    return { a, b, s };
  });
}

test.describe('Touch_When_creating_without_a_pointer', () => {
  test('then_enter_with_the_note_tool_creates_at_the_centre_and_a_repeat_shifts_by_24', async ({ page }) => {
    await open(page);
    await page.keyboard.press('n');
    await page.keyboard.press('Enter');
    const [n1] = await byType(page, 'note');
    expect(n1).toBeTruthy();
    expect([n1.x, n1.y]).toEqual([-64, -64]);
    await expect.poll(() => editingId(page)).toBe(n1.id);
    await page.keyboard.type('Eins');
    await page.keyboard.press('Escape');
    await expect.poll(() => editingId(page)).toBeNull();
    await page.keyboard.press('n');
    await page.keyboard.press('Enter');
    const notes = await byType(page, 'note');
    expect(notes).toHaveLength(2);
    const n2 = notes.find(o => o.id !== n1.id)!;
    expect([n2.x - n1.x, n2.y - n1.y]).toEqual([24, 24]);
    await expect.poll(() => editingId(page)).toBe(n2.id);
  });

  test('then_enter_with_shape_text_frame_stamp_and_comment_tools_places_like_a_click', async ({ page }) => {
    await open(page);
    await page.keyboard.press('s');
    await page.keyboard.press('Enter');
    const [shape] = await byType(page, 'shape');
    expect([shape.x, shape.y, shape.w, shape.h]).toEqual([-100, -60, 200, 120]);
    await expect.poll(() => editingId(page)).toBe(shape.id);
    await page.keyboard.press('Escape');
    await page.keyboard.press('t');
    await page.keyboard.press('Enter');
    const [text] = await byType(page, 'text');
    expect([text.x, text.y]).toEqual([0, -15]);
    await expect.poll(() => editingId(page)).toBe(text.id);
    await page.keyboard.press('Escape');
    await page.keyboard.press('f');
    await page.keyboard.press('Enter');
    const [frame] = await byType(page, 'frame');
    expect([frame.x, frame.y, frame.w, frame.h]).toEqual([-480, -300, 960, 600]);
    expect(await selection(page)).toEqual([frame.id]);
    await page.keyboard.press('k');
    await page.keyboard.press('Enter');
    const [stamp] = await byType(page, 'stamp');
    expect([stamp.x, stamp.y]).toEqual([-32, -32]);
    expect(await selection(page)).toEqual([stamp.id]);
    await page.keyboard.press('c');
    await page.keyboard.press('Enter');
    const [comment] = await byType(page, 'comment');
    expect([comment.x, comment.y]).toEqual([0, 0]);
    await expect(page.locator('.comment-pop')).toBeVisible();
  });

  test('then_enter_without_a_creation_tool_starts_editing_and_enter_on_a_control_does_not_create', async ({ page }) => {
    await open(page);
    await createNote(page, 500, 400, 'Apfel');
    const [n] = await byType(page, 'note');
    const c = await center(page, n);
    await page.mouse.click(c.x, c.y);
    await page.keyboard.press('Enter');
    await expect.poll(() => editingId(page)).toBe(n.id);
    await page.keyboard.press('Escape');
    // Fokus auf einem Werkzeugknopf: Enter aktiviert ihn, legt aber nichts an.
    await tabTo(page, '.toolbar [data-tool="note"]');
    await page.keyboard.press('Enter');
    // Das Flyout des Notiz-Werkzeugs ist offen; Enter auf einem Farbfeld wählt nur die Farbe.
    await expect(page.locator('.flyout[aria-label="Notizfarbe"]')).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(page.locator('.flyout[aria-label="Notizfarbe"]')).toBeHidden();
    expect(await byType(page, 'note')).toHaveLength(1);
  });
});

test.describe('Touch_When_inserting_from_the_palette', () => {
  test('then_form_einfuegen_inserts_a_shape_at_the_centre_and_starts_editing', async ({ page }) => {
    await open(page);
    await palettePick(page, 'Form einfügen');
    const [shape] = await byType(page, 'shape');
    expect([shape.x, shape.y]).toEqual([-100, -60]);
    await expect.poll(() => editingId(page)).toBe(shape.id);
  });

  test('then_text_frame_sticker_and_comment_einfuegen_insert_at_the_centre', async ({ page }) => {
    await open(page);
    await palettePick(page, 'Text einfügen');
    const [text] = await byType(page, 'text');
    expect([text.x, text.y]).toEqual([0, -15]);
    await expect.poll(() => editingId(page)).toBe(text.id);
    await page.keyboard.press('Escape');
    await clearBoard(page);
    await palettePick(page, 'Frame einfügen');
    const [frame] = await byType(page, 'frame');
    expect([frame.x, frame.y, frame.w, frame.h]).toEqual([-480, -300, 960, 600]);
    await clearBoard(page);
    await palettePick(page, 'Sticker einfügen');
    const [stamp] = await byType(page, 'stamp');
    expect([stamp.x, stamp.y]).toEqual([-32, -32]);
    await clearBoard(page);
    await palettePick(page, 'Kommentar einfügen');
    const [comment] = await byType(page, 'comment');
    expect([comment.x, comment.y]).toEqual([0, 0]);
    await expect(page.locator('.comment-pop')).toBeVisible();
  });
});

test.describe('Touch_When_connecting_without_a_pointer', () => {
  test('then_auswahl_verbinden_connects_two_selected_objects_with_centre_anchors', async ({ page }) => {
    await open(page);
    const { a, b } = await makeObjects(page);
    await page.evaluate(([x, y]: [string, string]) => {
      const t = (window as unknown as { tafel: any }).tafel;
      t.app.state.lineStyle = 'straight';
      t.app.state.select([x, y]);
    }, [a, b] as [string, string]);
    await palettePick(page, 'Auswahl verbinden');
    const [line] = await byType(page, 'line');
    expect(line).toBeTruthy();
    expect(line).toMatchObject({ style: 'straight', from: { id: a, ax: 0.5, ay: 0.5 }, to: { id: b, ax: 0.5, ay: 0.5 } });
    expect(await selection(page)).toEqual([line.id]);
    await page.keyboard.press(`${mod}+z`);
    await expect.poll(async () => (await byType(page, 'line')).length).toBe(0);
  });

  test('then_verbinden_mit_lists_other_objects_in_search_mode_and_connects_the_chosen_one', async ({ page }) => {
    await open(page);
    const { a, b, s } = await makeObjects(page);
    await page.evaluate(id => (window as unknown as { tafel: any }).tafel.app.state.select([id]), a);
    await page.keyboard.press(`${mod}+k`);
    await page.keyboard.type('Verbinden mit');
    await page.keyboard.press('Enter');
    const options = page.locator('.palette .results [role="option"]');
    await expect(options).toHaveCount(2);
    await expect(options.first()).toHaveAttribute('aria-label', 'Notiz: Birne');
    await expect(options.nth(1)).toHaveAttribute('aria-label', 'Form');
    await page.keyboard.type('Form');
    await expect(options).toHaveCount(1);
    await page.keyboard.press('Enter');
    const [line] = await byType(page, 'line');
    expect(line).toMatchObject({ from: { id: a, ax: 0.5, ay: 0.5 }, to: { id: s, ax: 0.5, ay: 0.5 } });
    expect(await selection(page)).toEqual([line.id]);
    expect(b).toBeTruthy();
  });

  test('then_connect_commands_are_absent_without_a_valid_selection', async ({ page }) => {
    await open(page);
    await makeObjects(page);
    await page.keyboard.press(`${mod}+k`);
    await page.keyboard.type('Verbinden mit');
    await expect(page.locator('.palette .results [role="option"]', { hasText: 'Verbinden mit …' })).toHaveCount(0);
    await page.keyboard.press('Escape');
    const { a } = await page.evaluate(() => {
      const t = (window as unknown as { tafel: any }).tafel;
      const [o] = t.board.all();
      t.app.state.select([o.id]);
      return { a: o.id };
    });
    expect(a).toBeTruthy();
    await page.keyboard.press(`${mod}+k`);
    await page.keyboard.type('Auswahl verbinden');
    await expect(page.locator('.palette .results [role="option"]', { hasText: 'Auswahl verbinden' })).toHaveCount(0);
  });
});

test.describe('Touch_When_navigating_menus_by_keyboard', () => {
  test('then_the_main_menu_focuses_items_wraps_home_end_letter_and_escape_returns_focus', async ({ page }) => {
    await open(page);
    await tabTo(page, '[data-menu]');
    await page.keyboard.press('Enter');
    const menu = page.locator('.popover.menu[aria-label="Menü"]');
    await expect(menu).toBeVisible();
    expect(await focusedText(page)).toContain('Neues Board');
    await page.keyboard.press('ArrowDown');
    expect(await focusedText(page)).toContain('Datei öffnen');
    await page.keyboard.press('ArrowUp');
    expect(await focusedText(page)).toContain('Neues Board');
    // Hoch vom ersten Eintrag erreicht das Board-Namensfeld.
    await page.keyboard.press('ArrowUp');
    const nameFocused = await page.evaluate(() => document.activeElement?.classList.contains('board-name'));
    expect(nameFocused).toBe(true);
    await page.keyboard.type('Mein Board');
    await page.keyboard.press('Home');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.type('!');
    const name = await page.locator('.board-name').inputValue();
    expect(name.startsWith('M!')).toBe(true);
    expect(name).toContain('ein Board');
    await page.keyboard.press('ArrowDown');
    expect(await focusedText(page)).toContain('Neues Board');
    await page.keyboard.press('d');
    expect(await focusedText(page)).toContain('Datei öffnen');
    await page.keyboard.press('End');
    expect(await focusedText(page)).toContain('Licenses');
    await page.keyboard.press('ArrowDown');
    expect(await page.evaluate(() => document.activeElement?.classList.contains('board-name'))).toBe(true);
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(page.locator('[data-menu]')).toBeFocused();
  });

  test('then_scheme_picker_keeps_native_arrow_keys', async ({ page }) => {
    await open(page);
    await tabTo(page, '[data-menu]');
    await page.keyboard.press('Enter');
    const select = page.locator('select.scheme-picker');
    test.skip(!await select.count(), 'Native customizable select unavailable');
    await select.focus();
    const before = await select.inputValue();
    await page.keyboard.press('ArrowDown');
    await expect(select).toHaveJSProperty('value', before);
    await expect(select.locator('option:focus')).toHaveCount(1);
    await page.keyboard.press('ArrowDown');
    await expect(select.locator('option:focus')).not.toHaveText(before);
    await page.keyboard.press('Enter');
    await expect(select).not.toHaveValue(before);
  });

  test('then_tab_closes_the_main_menu_and_moves_focus_on', async ({ page }) => {
    await open(page);
    await tabTo(page, '[data-menu]');
    await page.keyboard.press('Enter');
    await expect(page.locator('.popover.menu[aria-label="Menü"]')).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(page.locator('.popover.menu[aria-label="Menü"]')).toBeHidden();
    await expect(page.locator('.toolbar [data-tool="select"]')).toBeFocused();
  });

  test('then_arrow_keys_in_a_right_click_menu_move_focus_without_moving_objects', async ({ page }) => {
    await open(page);
    await makeObjects(page);
    const [n] = await byType(page, 'note');
    const c = await center(page, n);
    await page.mouse.click(c.x, c.y, { button: 'right' });
    const menu = page.locator('.popover.menu[aria-label="Kontextmenü"]');
    await expect(menu).toBeVisible();
    // Mit der Maus geöffnet bleibt der Fokus außerhalb; Pfeile arbeiten trotzdem.
    expect(await page.evaluate(() => !!document.querySelector('.popover.menu')?.contains(document.activeElement))).toBe(false);
    await page.keyboard.press('ArrowDown');
    expect(await focusedText(page)).toContain('Kopieren');
    await page.keyboard.press('ArrowDown');
    expect(await focusedText(page)).toContain('Ausschneiden');
    const after = (await byType(page, 'note')).find(o => o.id === n.id)!;
    expect([after.x, after.y]).toEqual([n.x, n.y]);
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
  });

  test('then_a_non_menu_popover_traps_tab_until_escape_returns_focus', async ({ page }) => {
    await open(page);
    await tabTo(page, '[data-timer]');
    await page.keyboard.press('Enter');
    const timer = page.locator('.timer-panel');
    await expect(timer).toBeVisible();
    expect(await focusedText(page)).toContain('1 min');
    for (let i = 0; i < 12; i++) await page.keyboard.press('Tab');
    expect(await page.evaluate(() => !!document.querySelector('.timer-panel')?.contains(document.activeElement))).toBe(true);
    for (let i = 0; i < 4; i++) await page.keyboard.press('Shift+Tab');
    expect(await page.evaluate(() => !!document.querySelector('.timer-panel')?.contains(document.activeElement))).toBe(true);
    await page.keyboard.press('Escape');
    await expect(timer).toBeHidden();
    await expect(page.locator('[data-timer]')).toBeFocused();
  });

  test('then_a_tool_flyout_focuses_its_first_control_and_traps_tab', async ({ page }) => {
    await open(page);
    await tabTo(page, '.toolbar [data-tool="note"]');
    await page.keyboard.press('Enter');
    const flyout = page.locator('.flyout[aria-label="Notizfarbe"]');
    await expect(flyout).toBeVisible();
    expect(await page.evaluate(() => document.activeElement?.closest('.flyout') !== null)).toBe(true);
    const first = await page.evaluate(() => document.activeElement?.getAttribute('aria-label'));
    await page.keyboard.press('ArrowDown');
    const second = await page.evaluate(() => document.activeElement?.getAttribute('aria-label'));
    expect(second).not.toBe(first);
    for (let i = 0; i < 10; i++) await page.keyboard.press('Tab');
    expect(await page.evaluate(() => !!document.querySelector('.flyout')?.contains(document.activeElement))).toBe(true);
    await page.keyboard.press('Escape');
    await expect(flyout).toBeHidden();
    await expect(page.locator('.toolbar [data-tool="note"]')).toBeFocused();
  });
});

test.describe('Touch_When_using_the_frames_panel', () => {
  test('then_keyboard_focus_arrows_enter_zoom_and_shift_enter_presents', async ({ page }) => {
    await open(page);
    await page.evaluate(() => {
      const t = (window as unknown as { tafel: any }).tafel;
      t.board.create({ type: 'frame', x: 0, y: 0, w: 400, h: 300, title: 'Alpha', fill: 'white' });
      t.board.create({ type: 'frame', x: 600, y: 0, w: 400, h: 300, title: 'Beta', fill: 'white' });
    });
    await page.keyboard.press('Shift+F');
    const panel = page.locator('.frames-panel');
    await expect(panel).toBeVisible();
    expect(await focusedText(page)).toContain('Alpha');
    await page.keyboard.press('ArrowDown');
    expect(await focusedText(page)).toContain('Beta');
    const before = await cam(page);
    await page.keyboard.press('Enter');
    await expect.poll(async () => {
      const c = await cam(page);
      return Math.abs(c.x - before.x) + Math.abs(c.y - before.y);
    }).toBeGreaterThan(10);
    await page.keyboard.press('Shift+Enter');
    await expect(page.locator('.present-bar .title')).toContainText('2 / 2 · Beta');
    await page.keyboard.press('Escape');
    await expect(page.locator('.present-bar')).toBeHidden();
  });
});

test.describe('Touch_When_a_flyout_was_opened_with_the_mouse', () => {
  test('then_tool_shortcuts_and_undo_still_work', async ({ page }) => {
    await open(page);
    await page.evaluate(() => (window as unknown as { tafel: any }).tafel.board.create({ type: 'note', x: 0, y: 0, w: 128, h: 128, color: 'yellow', text: 'A', fontSize: 0, align: 'center' }));
    await page.click('.toolbar [data-tool="note"]');
    await expect(page.locator('.flyout')).toBeVisible();
    await page.locator('.flyout .swatch').nth(2).click();
    await page.keyboard.press('v');
    expect(await page.evaluate(() => (window as unknown as { tafel: any }).tafel.app.state.tool)).toBe('select');
    await page.keyboard.press('Control+z');
    expect(await page.evaluate(() => (window as unknown as { tafel: any }).tafel.board.all().length)).toBe(0);
  });
});
