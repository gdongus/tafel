import { copyFileSync, readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { byType, createNote, drag, open } from './helpers';

async function exportAs(page: import('@playwright/test').Page, format: string, scope?: string) {
  await page.evaluate(() => (window as unknown as { tafel: { ctx: { run(id: string): void } } }).tafel.ctx.run('file.export'));
  await page.locator('.dialog.export [data-format] button', { hasText: format }).click();
  if (scope) await page.locator('.dialog.export [data-scope] button', { hasText: scope }).click();
  const dl = page.waitForEvent('download');
  await page.locator('.dialog.export [data-go]').click();
  return dl;
}

test.describe('Export_When_saving_the_board', () => {
  test('then_png_export_downloads_an_image', async ({ page }) => {
    await open(page);
    await createNote(page, 500, 400, 'Bild');
    const dl = await exportAs(page, 'PNG');
    const bytes = readFileSync((await dl.path())!);
    expect(dl.suggestedFilename()).toMatch(/\.png$/);
    expect(bytes.subarray(1, 4).toString()).toBe('PNG');
    expect(bytes.length).toBeGreaterThan(2000);
  });

  test('then_pdf_export_has_one_page_per_frame', async ({ page }) => {
    await open(page);
    for (const [x, y] of [[150, 150], [700, 150]]) {
      await page.keyboard.press('f');
      await drag(page, { x, y }, { x: x + 400, y: y + 300 });
      await page.keyboard.press('Escape');
    }
    expect((await byType(page, 'frame')).length).toBe(2);
    const dl = await exportAs(page, 'PDF', 'Frames');
    const text = readFileSync((await dl.path())!).toString('latin1');
    expect(text.startsWith('%PDF-')).toBe(true);
    expect(text.match(/\/Type \/Page\b/g)?.length).toBe(2);
  });

  test('then_the_html_file_reopens_with_the_board_inside', async ({ page, browser }) => {
    await open(page);
    await createNote(page, 500, 400, 'In der Datei');
    const dl = await exportAs(page, 'HTML');
    // Mit Endung speichern, damit der Browser die Datei als HTML öffnet
    const path = test.info().outputPath('board.html');
    copyFileSync((await dl.path())!, path);
    const html = readFileSync(path, 'utf8');
    expect(html).toContain('id="tafel-state"');
    // Lizenzhinweise der Bibliotheken reisen mit (MIT/BSD/ISC verlangen sie in jeder Kopie)
    expect(html.indexOf('<!--LICENSES')).toBeGreaterThanOrEqual(0);
    expect(html.indexOf('<!--LICENSES')).toBeLessThan(300);
    expect(html.indexOf('charset')).toBeLessThan(200);
    expect(html).toContain('pixi.js');
    // als kompakter Block: jeder Lizenztext nur einmal, damit die Datei nicht wächst
    const block = html.slice(html.indexOf('<!--LICENSES'), html.indexOf('-->', html.indexOf('<!--LICENSES')));
    expect(block.length).toBeLessThan(11000);
    // auch die in simple-peer fertig eingebündelten Bibliotheken, und jede mit Lizenztext
    for (const name of ['simple-peer', 'buffer', 'readable-stream', 'events (Browserify)', 'err-code']) expect(block).toContain(name);
    expect(block).not.toContain('License: ');
    // Datei in einem frischen Browser öffnen: das Board ist enthalten
    const ctx = await browser.newContext();
    const p2 = await ctx.newPage();
    await p2.goto(`file://${path}?sig=`);
    await p2.waitForFunction(() => (window as unknown as { tafel?: unknown }).tafel);
    await expect.poll(async () => (await byType(p2, 'note')).map(n => n.text)).toEqual(['In der Datei']);
    // Aus der geöffneten Datei erneut speichern: beide Stände bleiben erhalten
    await createNote(p2, 300, 300, 'Zweiter Stand');
    const dl2 = await exportAs(p2, 'HTML');
    const path2 = test.info().outputPath('board2.html');
    copyFileSync((await dl2.path())!, path2);
    const ctx2 = await browser.newContext();
    const p3 = await ctx2.newPage();
    await p3.goto(`file://${path2}?sig=`);
    await p3.waitForFunction(() => (window as unknown as { tafel?: unknown }).tafel);
    await expect.poll(async () => (await byType(p3, 'note')).map(n => n.text).sort()).toEqual(['In der Datei', 'Zweiter Stand']);
    await ctx2.close();
    await ctx.close();
  });
});

test.describe('Build_When_serving_the_single_file', () => {
  test('then_the_app_code_is_compressed_and_the_page_still_starts', async ({ page }) => {
    const res = await page.request.get('/');
    const text = await res.text();
    expect(new TextEncoder().encode(text).length).toBeLessThan(460800);
    expect(text).toContain('id="tafel-app"');
    expect(text).not.toContain('<script type="module"');
    await open(page);
    expect(await page.evaluate(() => !!(window as unknown as { tafel?: unknown }).tafel)).toBe(true);
    // Das entpackte Programm läuft als einziges Modulskript #tafel-run.
    expect(await page.evaluate(() => [...document.querySelectorAll('script[type="module"]')].map(s => s.id))).toEqual(['tafel-run']);
  });

  test('then_styles_and_code_travel_compressed_and_the_charset_comes_first', async ({ page }) => {
    const res = await page.request.get('/');
    const text = await res.text();
    expect(new TextEncoder().encode(text).length).toBeLessThan(317440);
    expect(text).not.toContain('<style');
    expect(text.indexOf('charset')).toBeLessThan(200);
    await open(page);
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('.topleft')!).position)).not.toBe('static');
    expect(await page.evaluate(() => document.querySelectorAll('style[data-boot]').length)).toBeGreaterThan(0);
  });
});

test.describe('Export_When_saving_a_small_board', () => {
  test('then_the_html_file_stays_small', async ({ page }) => {
    await open(page);
    await createNote(page, 500, 400, 'Klein');
    const dl = await exportAs(page, 'HTML');
    const bytes = readFileSync((await dl.path())!);
    const html = bytes.toString('utf8');
    expect(bytes.length).toBeLessThan(480000);
    expect(html.split('id="tafel-app"').length - 1).toBe(1);
    expect(html).not.toContain('id="tafel-run"');
  });

  test('then_the_export_carries_styles_and_code_only_once', async ({ page }) => {
    await open(page);
    await createNote(page, 500, 400, 'Klein');
    const dl = await exportAs(page, 'HTML');
    const bytes = readFileSync((await dl.path())!);
    const html = bytes.toString('utf8');
    expect(html).not.toContain('data-boot');
    expect(html).not.toContain('id="tafel-run"');
    expect(html.split('<!--LICENSES').length - 1).toBe(1);
    expect(bytes.length).toBeLessThan(327680);
  });
});
