import { copyFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { createNote, open } from './helpers';

test('Typography_When_reopening_an_export_then_Roboto_and_its_license_are_available_offline', async ({ page, browser }, info) => {
  await open(page);
  await createNote(page, 500, 400, 'Grüße');
  await page.evaluate(() => window.tafel.ctx.run('file.export'));
  await page.locator('.dialog.export [data-format] button', { hasText: 'HTML' }).click();
  const download = page.waitForEvent('download');
  await page.locator('.dialog.export [data-go]').click();
  const path = info.outputPath('board.html');
  copyFileSync((await (await download).path())!, path);

  const local = await browser.newPage({ offline: true });
  try {
    await local.goto(`file://${path}?sig=`);
    await local.waitForFunction(() => window.tafel);
    expect(await local.evaluate(async () => {
      const fonts = await document.fonts.load('350 20px "Tafel Roboto"', 'Grüße');
      return fonts.map(f => f.status);
    })).toContain('loaded');
    await local.locator('[data-menu]').click();
    await local.getByRole('menuitem', { name: 'Licenses' }).click();
    const licenses = local.locator('.dialog.licenses pre');
    await expect(local.getByRole('dialog', { name: 'Licenses' })).toHaveAttribute('lang', 'en');
    await expect(licenses).toContainText('tafel is licensed under the MIT License');
    await expect(licenses).toContainText('Roboto Project Authors');
    await expect(licenses).toContainText('SIL OPEN FONT LICENSE Version 1.1');
  } finally {
    await local.close();
  }
});
