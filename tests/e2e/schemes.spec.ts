import { expect, test } from '@playwright/test';
import { open } from './helpers';

test('Schemes_When_opening_for_the_first_time_then_Porzellan_is_selected', async ({ page }) => {
  await open(page);
  await page.locator('[data-menu]').click();
  await expect(page.getByLabel('Farbschema', { exact: true })).toHaveValue('Porzellan');
  await page.keyboard.press('Escape');
  await page.locator('.toolbar [data-tool="note"]').click();
  const colors = page.locator('[aria-label="Notizfarbe"] .swatch i');
  await expect(colors).toHaveCount(20);
  await expect(colors.first()).toHaveCSS('background-color', 'rgb(231, 235, 242)');
});

test('Schemes_When_choosing_Klassisch_then_it_survives_reload', async ({ page }) => {
  await open(page);
  const menu = page.locator('[data-menu]');
  const choice = page.getByLabel('Farbschema', { exact: true });
  await menu.click();
  await choice.selectOption('Herbst');
  await choice.selectOption('Klassisch');
  await page.reload();
  await menu.click();
  await expect(choice).toHaveValue('Klassisch');
  await expect(page.locator('html')).not.toHaveAttribute('data-scheme');
});

test('Schemes_When_switching_then_twenty_paper_colors_follow_the_saved_choice', async ({ page }) => {
  await open(page);
  const menu = page.locator('[data-menu]');
  const choice = page.getByLabel('Farbschema', { exact: true });
  for (const name of ['Herbst', 'Sorbet']) {
    await menu.click();
    await choice.selectOption({ label: name });
    await page.keyboard.press('Escape');
    await page.locator('.toolbar [data-tool="note"]').click();
    const colors = page.locator('[aria-label="Notizfarbe"] .swatch i');
    await expect(colors).toHaveCount(20);
    const fills = await colors.evaluateAll(els => els.map(el => getComputedStyle(el).backgroundColor));
    expect(new Set(fills).size).toBe(20);
    expect(fills[2]).toBe(name === 'Herbst' ? 'rgb(182, 81, 21)' : 'rgb(250, 206, 157)');
    await page.reload();
    await menu.click();
    await expect(choice.locator('option:checked')).toHaveText(name);
    await page.keyboard.press('Escape');
  }
});

test('Schemes_When_editing_a_deep_shade_then_the_editor_uses_light_text', async ({ page }) => {
  await open(page);
  await page.locator('[data-menu]').click();
  await page.getByLabel('Farbschema', { exact: true }).selectOption('Herbst');
  await page.keyboard.press('Escape');
  await page.locator('.toolbar [data-tool="note"]').click();
  await page.getByRole('button', { name: 'Ton 4 · Tief' }).click();
  await page.mouse.click(400, 280);
  await expect(page.locator('.text-editor')).toHaveCSS('color', 'rgb(255, 255, 255)');
  await page.keyboard.type('Test');
  await page.keyboard.press('Escape');
  await page.locator('.ctx .swatch').first().click();
  await expect(page.locator('.ctx-pop .swatch')).toHaveCount(20);
  await page.getByRole('button', { name: 'Ton 1 · Zart' }).click();
  await page.keyboard.press('Escape');
  await page.mouse.dblclick(400, 280);
  await expect(page.locator('.text-editor')).toHaveCSS('color', 'rgb(0, 0, 0)');
});

test('Schemes_When_browsing_then_each_name_has_four_preview_colors_before_selection', async ({ page }) => {
  await open(page);
  await page.locator('[data-menu]').click();
  const picker = page.getByLabel('Farbschema', { exact: true });
  await picker.click();
  const previews = picker.locator('option .scheme-colors');
  await expect(previews).toHaveCount(9);
  for (const preview of await previews.all()) {
    await expect(preview).toBeVisible();
    await expect(preview.locator('i')).toHaveCount(4);
  }
  const autumn = picker.locator('option[value="Herbst"]');
  await expect(autumn.locator('i').first()).toHaveCSS('background-color', 'rgb(182, 81, 21)');
  await autumn.click();
  await expect(picker.locator('selectedcontent i').first()).toHaveCSS('background-color', 'rgb(182, 81, 21)');
});

test('Schemes_When_custom_select_is_unavailable_then_the_menu_still_previews_every_scheme', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.addInitScript(() => Reflect.deleteProperty(window, 'HTMLSelectedContentElement'));
  await open(page);
  await page.locator('[data-menu]').click();
  await page.locator('button.scheme-picker').click();
  await expect(page.locator('.scheme-option .scheme-colors')).toHaveCount(9);
  await page.getByRole('button', { name: 'Dämmerung' }).click();
  await page.locator('[data-menu]').click();
  const picker = page.locator('button.scheme-picker');
  await expect(picker).toContainText('Dämmerung');
  await expect(picker.locator('i').last()).toBeInViewport({ ratio: 1 });
});

for (const fallback of [false, true]) {
  test(`Schemes_When_opening_the_main_menu_at_320_px_then_every_control_fits (${fallback ? 'fallback' : 'select'})`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    if (fallback) await page.addInitScript(() => Reflect.deleteProperty(window, 'HTMLSelectedContentElement'));
    await open(page);
    await page.locator('[data-menu]').click();
    const cut = await page.locator('.popover').evaluate(pop => {
      const box = pop.getBoundingClientRect();
      return [...pop.querySelectorAll('button, select, kbd, .menu-item, .grow')]
        .filter(el => el.getClientRects().length)
        .filter(el => el.getBoundingClientRect().right > box.right || el.scrollWidth > el.clientWidth + 1)
        .map(el => el.textContent?.trim() || el.getAttribute('data-tip'));
    });
    expect(cut).toEqual([]);
  });
}
