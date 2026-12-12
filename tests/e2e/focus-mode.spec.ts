import { expect, test, type Page } from '@playwright/test';
import { byType, center, createNote, open } from './helpers';

const toolbar = (page: Page) => page.locator('.toolbar');
const exitBtn = (page: Page) => page.getByRole('button', { name: 'Fokusmodus beenden' });
const focusItem = (page: Page) => page.locator('.popover.menu .menu-item', { hasText: 'Fokusmodus' });
const editingId = (page: Page) =>
  page.evaluate(() => (window as unknown as { tafel: { app: { editingId: string | null } } }).tafel.app.editingId);
const selection = (page: Page) =>
  page.evaluate(() => [...(window as unknown as { tafel: { app: { state: { selection: Set<string> } } } }).tafel.app.state.selection]);
const hasClass = (page: Page, cls: string) =>
  page.evaluate(c => document.getElementById('app')!.classList.contains(c), cls);

/** Aktiviert den Fokusmodus über das Board-Menü. */
async function enable(page: Page): Promise<void> {
  await page.locator('[data-menu]').click();
  await expect(focusItem(page)).toBeVisible();
  await focusItem(page).click();
  await expect.poll(() => hasClass(page, 'focus-mode')).toBe(true);
  await expect(exitBtn(page)).toBeVisible();
}

/** Wartet, bis die Ruhe-Ausblendung die Leisten versteckt hat. */
async function waitHidden(page: Page): Promise<void> {
  await expect.poll(() => hasClass(page, 'focus-hidden'), { timeout: 9000 }).toBe(true);
}

test.describe('FocusMode_When_opening_the_board', () => {
  test('then_it_is_off_by_default_and_the_chrome_stays_visible_when_idle', async ({ page }) => {
    await open(page);
    await expect.poll(() => hasClass(page, 'focus-mode')).toBe(false);
    await expect(exitBtn(page)).toBeHidden();
    await page.mouse.move(640, 400);
    await page.waitForTimeout(2000);
    await expect(toolbar(page)).toBeVisible();
    await page.locator('[data-menu]').click();
    await expect(focusItem(page)).toHaveAttribute('aria-checked', 'false');
  });
});

test.describe('FocusMode_When_toggling_it_in_the_board_menu', () => {
  test('then_the_menu_item_is_checked_and_the_exit_button_shows_and_hides', async ({ page }) => {
    await open(page);
    await enable(page);
    await page.locator('[data-menu]').click();
    await expect(focusItem(page)).toHaveAttribute('aria-checked', 'true');
    await focusItem(page).click();
    await expect.poll(() => hasClass(page, 'focus-mode')).toBe(false);
    await expect(exitBtn(page)).toBeHidden();
    await expect(toolbar(page)).toBeVisible();
  });
});

test.describe('FocusMode_When_idle', () => {
  test('then_the_floating_chrome_hides_but_the_exit_button_stays_and_exits', async ({ page }) => {
    await open(page);
    await enable(page);
    await page.mouse.click(640, 400);
    await waitHidden(page);
    await expect(toolbar(page)).toBeHidden();
    await expect(page.locator('.zoombar')).toBeHidden();
    await expect(page.locator('.topleft')).toBeHidden();
    await expect(exitBtn(page)).toBeVisible();
    await exitBtn(page).click();
    await expect.poll(() => hasClass(page, 'focus-mode')).toBe(false);
    await expect(toolbar(page)).toBeVisible();
  });
});

test.describe('FocusMode_When_the_chrome_is_hidden', () => {
  test('then_pointer_movement_near_an_edge_reveals_it_again', async ({ page }) => {
    await open(page);
    await enable(page);
    await page.mouse.click(640, 400);
    await waitHidden(page);
    await page.mouse.move(640, 400);
    await expect.poll(() => hasClass(page, 'focus-hidden')).toBe(true);
    await page.mouse.move(6, 400);
    await expect(toolbar(page)).toBeVisible();
  });

  test('then_keyboard_use_reveals_it_again', async ({ page }) => {
    await open(page);
    await enable(page);
    await page.mouse.click(640, 400);
    await waitHidden(page);
    await page.keyboard.press('Tab');
    await expect(toolbar(page)).toBeVisible();
  });

  test('then_touch_reveals_it_again', async ({ page }) => {
    await open(page);
    await enable(page);
    await page.mouse.click(640, 400);
    await waitHidden(page);
    await page.evaluate(() => {
      document.querySelector('.board')!.dispatchEvent(
        new PointerEvent('pointerdown', { pointerType: 'touch', bubbles: true, cancelable: true, clientX: 640, clientY: 400 }),
      );
    });
    await expect(toolbar(page)).toBeVisible();
  });
});

test.describe('FocusMode_When_leaving_with_Escape', () => {
  test('then_escape_exits_without_clearing_the_selection', async ({ page }) => {
    await open(page);
    await createNote(page, 500, 400, 'Apfel');
    const [n] = await byType(page, 'note');
    await enable(page);
    const c = await center(page, n);
    await page.mouse.click(c.x, c.y);
    await page.keyboard.press('Escape');
    await expect.poll(() => hasClass(page, 'focus-mode')).toBe(false);
    await expect(exitBtn(page)).toBeHidden();
    await expect(toolbar(page)).toBeVisible();
    expect(await selection(page)).toEqual([n.id]);
  });

  test('then_escape_while_editing_ends_editing_but_keeps_focus_mode', async ({ page }) => {
    await open(page);
    await enable(page);
    await page.mouse.dblclick(500, 400);
    await page.keyboard.type('Text');
    await expect.poll(() => editingId(page)).not.toBeNull();
    await page.keyboard.press('Escape');
    await expect.poll(() => editingId(page)).toBeNull();
    expect((await byType(page, 'note'))[0].text).toBe('Text');
    await expect.poll(() => hasClass(page, 'focus-mode')).toBe(true);
    await page.keyboard.press('Escape');
    await expect.poll(() => hasClass(page, 'focus-mode')).toBe(false);
  });

  test('then_escape_with_an_open_menu_closes_it_but_keeps_focus_mode', async ({ page }) => {
    await open(page);
    await enable(page);
    await page.locator('[data-menu]').click();
    await expect(page.locator('.popover.menu')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.popover.menu')).toBeHidden();
    await expect.poll(() => hasClass(page, 'focus-mode')).toBe(true);
    await page.keyboard.press('Escape');
    await expect.poll(() => hasClass(page, 'focus-mode')).toBe(false);
  });

  test('then_escape_with_an_open_dialog_closes_it_but_keeps_focus_mode', async ({ page }) => {
    await open(page);
    await enable(page);
    await page.locator('[data-menu]').click();
    await page.locator('.popover.menu .menu-item', { hasText: 'Keyboard shortcuts' }).click();
    await expect(page.locator('.dialog-backdrop .dialog')).toBeVisible();
    const shortcuts = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
    await expect(shortcuts).toHaveAttribute('lang', 'en');
    await expect(shortcuts).toContainText('Undo');
    await expect(shortcuts).toContainText('Pan the canvas');
    await expect(shortcuts).not.toContainText(/Strg|Umschalt|Werkzeuge/);
    await page.keyboard.press('Escape');
    await expect(page.locator('.dialog-backdrop .dialog')).toBeHidden();
    await expect.poll(() => hasClass(page, 'focus-mode')).toBe(true);
    await page.keyboard.press('Escape');
    await expect.poll(() => hasClass(page, 'focus-mode')).toBe(false);
  });
});

test.describe('FocusMode_When_selection_or_context_menu_is_active', () => {
  test('then_they_are_never_hidden_past_the_idle_time', async ({ page }) => {
    await open(page);
    await createNote(page, 500, 400, 'Fokus');
    const [n] = await byType(page, 'note');
    await enable(page);
    await expect(page.locator('.ctx')).toBeVisible();
    await page.mouse.move(640, 400);
    await page.waitForTimeout(2200);
    await expect(toolbar(page)).toBeVisible();
    await expect(page.locator('.ctx')).toBeVisible();
    const c = await center(page, n);
    await page.mouse.click(c.x, c.y, { button: 'right' });
    await expect(page.locator('.popover.menu')).toBeVisible();
    await page.waitForTimeout(2200);
    await expect(page.locator('.popover.menu')).toBeVisible();
    await expect(toolbar(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.popover.menu')).toBeHidden();
    await expect.poll(() => hasClass(page, 'focus-mode')).toBe(true);
    await page.keyboard.press('Escape');
    await expect.poll(() => hasClass(page, 'focus-mode')).toBe(false);
  });
});
