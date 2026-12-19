import { expect, test, type Page } from '@playwright/test';
import { byType, center, createNote, drag, mod, open } from './helpers';

const selection = (page: Page) =>
  page.evaluate(() => [...(window as unknown as { tafel: { app: { state: { selection: Set<string> } } } }).tafel.app.state.selection]);
const cam = (page: Page) =>
  page.evaluate(() => (window as unknown as { tafel: { app: { cam: { x: number; y: number; z: number } } } }).tafel.app.cam);
const editingId = (page: Page) =>
  page.evaluate(() => (window as unknown as { tafel: { app: { editingId: string | null } } }).tafel.app.editingId);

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

test.describe('Accessibility_When_using_the_keyboard_on_controls', () => {
  test('then_space_on_a_tab_focused_share_button_opens_sharing', async ({ page }) => {
    await open(page);
    await tabTo(page, '[data-share]');
    await page.keyboard.press('Space');
    await expect(page.locator('.popover.panel.share')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.popover.panel.share')).toBeHidden();
    await expect(page.locator('[data-share]')).toBeFocused();
  });

  test('then_enter_on_a_tab_focused_share_button_opens_sharing', async ({ page }) => {
    await open(page);
    await tabTo(page, '[data-share]');
    await page.keyboard.press('Enter');
    await expect(page.locator('.popover.panel.share')).toBeVisible();
  });

  test('then_space_and_letters_still_work_on_the_board_after_clicking_a_tool_button_with_the_mouse', async ({ page }) => {
    await open(page);
    await page.locator('.toolbar [data-tool="select"]').click();
    // Buchstaben-Kürzel wirken weiter auf dem Board, auch nach einem Mausklick.
    await page.keyboard.press('n');
    await expect(page.locator('.toolbar [data-tool="note"]')).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('v');
    await expect(page.locator('.toolbar [data-tool="select"]')).toHaveAttribute('aria-pressed', 'true');
    // Leertaste schwenkt die Ansicht wie bisher.
    const before = await cam(page);
    await page.keyboard.down('Space');
    await drag(page, { x: 600, y: 400 }, { x: 720, y: 460 });
    await page.keyboard.up('Space');
    const after = await cam(page);
    expect(after.x - before.x).toBeGreaterThan(90);
  });
});

test.describe('Accessibility_When_a_dialog_is_open', () => {
  test('then_tab_cycles_inside_the_privacy_dialog_and_escape_returns_focus_to_the_trigger', async ({ page }) => {
    await open(page);
    await page.locator('[data-menu]').click();
    await page.locator('.popover.menu .menu-item', { hasText: 'Privacy' }).click();
    const dialog = page.locator('.dialog-backdrop .dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAttribute('aria-modal', 'true');
    // Anfänglicher Fokus liegt im Dialog.
    expect(await page.evaluate(() => !!document.querySelector('.dialog')?.contains(document.activeElement))).toBe(true);
    for (let i = 0; i < 20; i++) await page.keyboard.press('Tab');
    expect(await page.evaluate(() => !!document.querySelector('.dialog')?.contains(document.activeElement))).toBe(true);
    for (let i = 0; i < 3; i++) await page.keyboard.press('Shift+Tab');
    expect(await page.evaluate(() => !!document.querySelector('.dialog')?.contains(document.activeElement))).toBe(true);
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(page.locator('[data-menu]')).toBeFocused();
  });
});

test.describe('Accessibility_When_editing_a_note', () => {
  test('then_shift_tab_ends_editing_without_creating_a_note_and_keeps_the_text_and_selection', async ({ page }) => {
    await open(page);
    await page.mouse.dblclick(400, 400);
    await page.keyboard.type('Eins');
    await page.keyboard.press('Shift+Tab');
    await expect.poll(() => editingId(page)).toBeNull();
    const notes = await byType(page, 'note');
    expect(notes).toHaveLength(1);
    expect(notes[0].text).toBe('Eins');
    expect(await selection(page)).toEqual([notes[0].id]);
  });

  test('then_enter_on_the_board_starts_editing_the_single_selected_note', async ({ page }) => {
    await open(page);
    await createNote(page, 500, 400, 'Apfel');
    const [n] = await byType(page, 'note');
    const c = await center(page, n);
    await page.mouse.click(c.x, c.y);
    await page.keyboard.press('Enter');
    await expect.poll(() => editingId(page)).toBe(n.id);
    await page.keyboard.type('X');
    await page.keyboard.press('Escape');
    await expect.poll(async () => (await byType(page, 'note'))[0].text).toBe('ApfelX');
  });
});

test.describe('Accessibility_When_searching_and_selecting_by_keyboard', () => {
  test('then_find_with_an_empty_query_lists_labelled_objects_and_arrow_down_plus_enter_selects', async ({ page }) => {
    await open(page);
    await createNote(page, 300, 300, 'Apfel');
    await createNote(page, 700, 300, 'Birne');
    await page.keyboard.press(`${mod}+f`);
    const input = page.locator('.palette input');
    const options = page.locator('.palette .results [role="option"]');
    await expect(options).toHaveCount(2);
    await expect(options.first()).toHaveAttribute('aria-label', 'Notiz: Apfel');
    await expect(options.nth(1)).toHaveAttribute('aria-label', 'Notiz: Birne');
    const listId = await page.locator('.palette .results').getAttribute('id');
    expect(listId).toBeTruthy();
    await expect(input).toHaveAttribute('aria-controls', listId!);
    const firstId = await options.first().getAttribute('id');
    expect(firstId).toBeTruthy();
    await expect(input).toHaveAttribute('aria-activedescendant', firstId!);
    await page.keyboard.press('ArrowDown');
    const secondId = await options.nth(1).getAttribute('id');
    await expect(input).toHaveAttribute('aria-activedescendant', secondId!);
    await page.keyboard.press('Enter');
    const birne = (await byType(page, 'note')).find(x => x.text === 'Birne')!;
    expect(await selection(page)).toEqual([birne.id]);
  });

  test('then_the_live_region_announces_the_selection', async ({ page }) => {
    await open(page);
    await createNote(page, 400, 300, 'Apfel');
    await createNote(page, 750, 300, 'Birne');
    const [a] = (await byType(page, 'note')).sort((p, q) => p.x - q.x);
    const live = () => page.evaluate(() => document.querySelector('.sr-only[aria-live]')?.textContent ?? '');
    const ca = await center(page, a);
    await page.mouse.click(ca.x, ca.y);
    await expect.poll(live).toContain('Notiz ausgewählt: Apfel');
    await page.keyboard.press(`${mod}+a`);
    await expect.poll(live).toBe('2 Objekte ausgewählt');
    await page.mouse.click(1000, 650);
    await expect.poll(live).toBe('');
  });

  test('then_the_command_notiz_einfuegen_creates_a_note_in_the_centre_and_starts_editing', async ({ page }) => {
    await open(page);
    await page.keyboard.press(`${mod}+k`);
    await page.keyboard.type('Notiz einfügen');
    await expect(page.locator('.palette .results [role="option"]', { hasText: 'Notiz einfügen' }).first()).toBeVisible();
    await page.keyboard.press('Enter');
    const [n] = await byType(page, 'note');
    expect(n).toBeTruthy();
    expect([n.w, n.h]).toEqual([128, 128]);
    await expect.poll(() => editingId(page)).toBe(n.id);
    const c = await center(page, n);
    expect(Math.abs(c.x - 640)).toBeLessThan(2);
    expect(Math.abs(c.y - 400)).toBeLessThan(2);
    await page.keyboard.type('Mitte');
    await page.keyboard.press('Escape');
    await expect.poll(async () => (await byType(page, 'note'))[0].text).toBe('Mitte');
    expect(await selection(page)).toEqual([n.id]);
  });

  test('then_alt_arrow_right_grows_the_selection_width_by_one', async ({ page }) => {
    await open(page);
    await createNote(page, 500, 400, 'Größe');
    const [n] = await byType(page, 'note');
    const c = await center(page, n);
    await page.mouse.click(c.x, c.y);
    await page.keyboard.press('Alt+ArrowRight');
    await expect.poll(async () => (await byType(page, 'note'))[0].w).toBe(n.w + 1);
    await page.keyboard.press('Alt+Shift+ArrowDown');
    await expect.poll(async () => (await byType(page, 'note'))[0].h).toBe(n.h + 10);
    // Eine schnelle Tastendruck-Serie ist ein Undo-Schritt.
    await page.keyboard.press(`${mod}+z`);
    await expect.poll(async () => {
      const [o] = await byType(page, 'note');
      return [o.w, o.h];
    }).toEqual([n.w, n.h]);
  });
});
