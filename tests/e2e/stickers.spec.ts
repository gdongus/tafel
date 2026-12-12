import { expect, test } from '@playwright/test';
import { byType, open } from './helpers';

test('Sticker_When_using_a_keyboard_emoji_then_it_can_be_placed_and_changed', async ({ page }) => {
  await open(page);
  await page.locator('[data-id="more-tools"]').click();
  await page.locator('.more-fly [data-tool="stamp"]').click();
  await page.getByText('Weitere Emojis', { exact: true }).click();
  const field = page.getByRole('textbox', { name: 'Weitere Emojis' });
  await field.fill('👩🏽‍🚀');
  await field.press('Enter');
  await page.mouse.click(550, 350);
  await expect.poll(async () => (await byType(page, 'stamp'))[0]?.emoji).toBe('👩🏽‍🚀');

  await page.getByRole('button', { name: 'Sticker ändern' }).click();
  await page.getByText('Weitere Emojis', { exact: true }).click();
  await field.fill('🇩🇪');
  await field.press('Enter');
  await expect.poll(async () => (await byType(page, 'stamp'))[0]?.emoji).toBe('🇩🇪');
});

test('Sticker_When_opening_the_picker_then_more_emojis_are_available_to_click', async ({ page }) => {
  await open(page);
  await page.locator('[data-id="more-tools"]').click();
  await page.locator('.more-fly [data-tool="stamp"]').click();
  const sticker = page.getByRole('button', { name: '🚀', exact: true });
  await expect(sticker).toBeVisible();
  await sticker.click();
  await page.mouse.click(550, 350);
  await expect.poll(async () => (await byType(page, 'stamp'))[0]?.emoji).toBe('🚀');
});
