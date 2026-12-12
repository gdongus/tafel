import { expect, test, type Page } from '@playwright/test';
import { byType, createNote, open } from './helpers';

async function picker(page: Page) {
  await page.locator('.ctx .swatch').first().click();
  await page.getByRole('button', { name: 'Freie Farbe' }).click();
  return page.getByLabel('HEX', { exact: true });
}

test('Colors_When_previewing_then_escape_discards_and_one_undo_restores_the_original', async ({ page }) => {
  await open(page);
  await createNote(page, 400, 300, 'Text');
  const color = async () => (await byType(page, 'note'))[0].color;
  const original = await color();
  const hex = await picker(page);
  await hex.fill('#103050');
  expect(await color()).toBe(original);
  await page.keyboard.press('Escape');
  expect(await color()).toBe(original);
  await picker(page);
  await hex.fill('#FF0033');
  await hex.fill('#11223380');
  await page.mouse.click(100, 550);
  expect(await color()).toBe('#11223380');
  await page.keyboard.press('Control+z');
  await expect.poll(color).toBe(original);
  await page.locator('[data-tool="note"]').click();
  await expect(page.getByRole('button', { name: '#11223380' })).toBeVisible();
});

test('Colors_When_choosing_shape_fill_then_custom_hex_survives_scheme_changes', async ({ page }) => {
  await open(page);
  await page.keyboard.press('r');
  await page.mouse.click(400, 300);
  await page.keyboard.press('Escape');
  const hex = await picker(page);
  await hex.fill('123456');
  await hex.press('Enter');
  await page.locator('[data-menu]').click();
  await page.getByLabel('Farbschema', { exact: true }).selectOption('Herbst');
  expect((await byType(page, 'shape'))[0].fill).toBe('#123456');
});

test('Colors_When_sampling_then_the_dropper_reads_the_board_and_the_live_preview', async ({ page }) => {
  await open(page);
  await createNote(page, 400, 300, 'A');
  const hex = await picker(page);
  const drop = page.getByRole('button', { name: 'Pipette' });
  await drop.click();
  await page.mouse.click(100, 550);
  await expect(hex).toHaveValue('#F0F8FD');
  await hex.fill('#993366');
  await drop.click();
  await page.mouse.click(410, 320);
  await expect(hex).toHaveValue('#993366');
  await page.keyboard.press('Escape');
  await picker(page);
  await expect(hex).toHaveValue('#F6EE8C');
});

test('Colors_When_drawing_then_pen_and_outline_accept_custom_values', async ({ page }) => {
  await open(page);
  await page.locator('[data-tool="pen"]').click();
  await page.locator('.rainbow').click();
  await page.getByLabel('HEX', { exact: true }).fill('#137A6480');
  await page.getByRole('button', { name: 'Übernehmen' }).click();
  await page.mouse.move(350, 300);
  await page.mouse.down();
  await page.mouse.move(520, 300, { steps: 6 });
  await page.mouse.up();
  expect((await byType(page, 'pen'))[0].color).toBe('#137A6480');
  await page.keyboard.press('r');
  await page.mouse.click(720, 280);
  await page.keyboard.press('Escape');
  await page.locator('.ctx .ring').click();
  await page.getByRole('button', { name: '#137A6480' }).click();
  expect((await byType(page, 'shape'))[0].stroke).toBe('#137A6480');
});

test('Colors_When_exporting_then_a_translucent_value_round_trips_exactly', async ({ page, browser }) => {
  await open(page);
  await createNote(page, 400, 300, 'A');
  const hex = await picker(page);
  await hex.fill('#13579B03');
  await hex.press('Enter');
  await picker(page);
  await expect(hex).toHaveValue('#13579B03');
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.tafel.ctx.run('file.export'));
  await page.locator('.dialog.export [data-format] button', { hasText: 'HTML' }).click();
  const dl = page.waitForEvent('download');
  await page.locator('.dialog.export [data-go]').click();
  const path = test.info().outputPath('color.html');
  await (await dl).saveAs(path);
  const reopened = await browser.newPage();
  await reopened.goto('file://' + path + '?sig=');
  await reopened.waitForFunction(() => window.tafel);
  expect((await byType(reopened, 'note'))[0].color).toBe('#13579B03');
  await reopened.close();
});

test('Colors_When_opening_picker_then_crosshair_is_centered_and_full_hex_fits', async ({ page }) => {
  await open(page);
  await createNote(page, 400, 300, 'A');
  const hex = await picker(page);
  await hex.fill('#99336680');
  const dialog = page.locator('.color-picker');
  await dialog.evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)));
  const button = dialog.getByRole('button', { name: 'Pipette' });
  const offset = await button.evaluate(el => {
    const icon = el.querySelector('svg')!.getBoundingClientRect();
    const b = el.getBoundingClientRect();
    return Math.hypot(icon.x + icon.width / 2 - b.x - b.width / 2, icon.y + icon.height / 2 - b.y - b.height / 2);
  });
  expect(offset).toBeLessThan(1);
  expect(await hex.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await dialog.getByRole('button', { name: 'Ausgangsfarbe' }).click();
  await expect(hex).toHaveValue('#F6EE8C');
});

test('Colors_When_opening_fill_then_named_custom_action_and_large_tiles_are_visible', async ({ page }) => {
  await open(page);
  await page.keyboard.press('r');
  await page.mouse.click(400, 300);
  await page.keyboard.press('Escape');
  await page.locator('.ctx .swatch').first().click();
  const grid = page.locator('.swatch-grid');
  await expect(grid.locator('.rainbow')).toHaveText('Freie Farbe');
  await expect(grid.locator('.swatch i').first()).toHaveCSS('width', '26px');
  await grid.locator('.rainbow').click();
  await expect(page.getByLabel('HEX', { exact: true })).toBeVisible();
});

test('Colors_When_adjusting_alpha_then_percentage_tracks_hex_and_slider', async ({ page }) => {
  await open(page);
  await createNote(page, 400, 300, 'A');
  const hex = await picker(page);
  const percent = page.locator('.tones output');
  await expect(percent).toHaveText('100%');
  await hex.fill('#99336680');
  await expect(percent).toHaveText('50%');
  await page.getByLabel('Deckkraft', { exact: true }).press('Home');
  await expect(percent).toHaveText('0%');
  await expect(hex).toHaveValue('#99336600');
});
