import { copyFileSync } from 'node:fs';
import { expect, test, type Download, type Page } from '@playwright/test';
import { byType, createNote, open } from './helpers';

async function exportHtml(page: Page): Promise<Download> {
  await page.evaluate(() => (window as unknown as { tafel: { ctx: { run(id: string): void } } }).tafel.ctx.run('file.export'));
  await page.locator('.dialog.export [data-format] button', { hasText: 'HTML' }).click();
  const dl = page.waitForEvent('download');
  await page.locator('.dialog.export [data-go]').click();
  return dl;
}

test.describe('WebKit_When_opening_tafel', () => {
  test('then_start_note_html_export_and_licenses_work_without_console_errors', async ({ page, browser }) => {
    const errors: string[] = [];
    const collect = (p: Page) => {
      p.on('console', m => {
        if (m.type() === 'error') errors.push(m.text());
      });
      p.on('pageerror', e => errors.push(String(e)));
    };
    collect(page);

    await open(page);
    expect(await page.evaluate(() => !!(window as unknown as { tafel?: unknown }).tafel)).toBe(true);

    await createNote(page, 500, 400, 'WebKit-Notiz');
    await expect.poll(async () => (await byType(page, 'note')).map(n => n.text)).toEqual(['WebKit-Notiz']);

    await page.locator('.topleft [data-menu]').click();
    await page.getByRole('menuitem', { name: 'Lizenzen' }).click();
    const licenses = page.locator('[aria-label="Lizenzen"]');
    await expect(licenses).toBeVisible();
    const licenseText = await licenses.locator('pre').innerText();
    expect(licenseText.length).toBeGreaterThan(100);
    expect(licenseText).toContain('MIT');
    await licenses.getByRole('button', { name: 'Schließen' }).click();
    await expect(licenses).toBeHidden();

    const dl = await exportHtml(page);
    expect(dl.suggestedFilename()).toMatch(/\.html$/);
    // Mit Endung speichern, damit der Browser die Datei als HTML öffnet (wie in export.spec.ts).
    const path = test.info().outputPath('board.html');
    copyFileSync((await dl.path())!, path);

    // Die exportierte Datei per file:// in einem frischen Browser öffnen: Der Inhalt ist da.
    const ctx = await browser.newContext();
    const reopened = await ctx.newPage();
    collect(reopened);
    await reopened.goto(`file://${path}?sig=`);
    await reopened.waitForFunction(() => (window as unknown as { tafel?: unknown }).tafel);
    await expect.poll(async () => (await byType(reopened, 'note')).map(n => n.text)).toEqual(['WebKit-Notiz']);
    await ctx.close();

    expect(errors, `errors=${JSON.stringify(errors)}`).toEqual([]);
  });
});
