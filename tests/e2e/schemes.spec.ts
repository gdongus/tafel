import { expect, test } from '@playwright/test';
import { open } from './helpers';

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
