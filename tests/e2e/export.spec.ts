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
    // MIT, BSD and ISC require notices in every copy.
    expect(html.indexOf('<!--LICENSES')).toBeGreaterThanOrEqual(0);
    expect(html.indexOf('<!--LICENSES')).toBeLessThan(300);
    expect(html.indexOf('charset')).toBeLessThan(200);
    expect(html).toContain('pixi.js');
    // Store each license text once to keep exports compact.
    const block = html.slice(html.indexOf('<!--LICENSES'), html.indexOf('-->', html.indexOf('<!--LICENSES')));
    expect(block.length).toBeLessThan(11000);
    // Include license terms for libraries bundled with simple-peer.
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
  test('then_a_browser_without_decompression_shows_an_explanation', async ({ page }) => {
    await page.addInitScript(() => { Reflect.deleteProperty(globalThis, 'DecompressionStream'); });
    await page.goto('/');
    await expect(page.locator('#app')).toContainText('Bitte öffne tafel in einem aktuellen Browser.');
  });

  test('then_the_app_code_is_compressed_and_the_page_still_starts', async ({ page }) => {
    const res = await page.request.get('/');
    const text = await res.text();
    expect(new TextEncoder().encode(text).length).toBeLessThan(317440);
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

/** Farbwerte an relativen Bildpunkten (0..1) eines heruntergeladenen PNGs. */
async function samplePng(
  page: import('@playwright/test').Page,
  bytes: Buffer,
  points: Array<[number, number]>,
): Promise<number[][]> {
  return page.evaluate(async ([b64, pts]) => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + (b64 as string);
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    const g = c.getContext('2d')!;
    g.drawImage(img, 0, 0);
    return (pts as Array<[number, number]>).map(([fx, fy]) => {
      const d = g.getImageData(Math.min(img.width - 1, Math.floor(fx * img.width)), Math.min(img.height - 1, Math.floor(fy * img.height)), 1, 1).data;
      return [d[0], d[1], d[2]];
    });
  }, [bytes.toString('base64'), points] as unknown as [string, Array<[number, number]>]);
}

const isPink = (rgb: number[]) => rgb[1] < 220 && rgb[0] > rgb[1] + 20;

test.describe('Export_When_saving_the_selection', () => {
  test('then_only_the_selected_objects_are_in_the_image', async ({ page }) => {
    await open(page);
    const ids = await page.evaluate(() => {
      const t = (window as unknown as { tafel: { board: { create(o: unknown): string } } }).tafel;
      const mk = (x: number, color: string, text: string) =>
        t.board.create({ type: 'note', x, y: 0, w: 200, h: 160, color, text, fontSize: 16, align: 'center' });
      return [mk(0, 'yellow', 'Links'), mk(300, 'pink', 'Mitte'), mk(600, 'yellow', 'Rechts')];
    });
    await page.evaluate(sel => (window as unknown as { tafel: { app: { state: { select(ids: string[]): void } } } }).tafel.app.state.select(sel), [ids[0], ids[2]]);
    const dl = await exportAs(page, 'PNG', 'Auswahl');
    const bytes = readFileSync((await dl.path())!);
    const mid = await samplePng(page, bytes, [
      [0.42, 0.5],
      [0.46, 0.5],
      [0.5, 0.5],
      [0.54, 0.5],
      [0.58, 0.5],
    ]);
    expect(mid.some(isPink), `Mitte=${JSON.stringify(mid)}`).toBe(false);
    // Die Mittellinie schneidet je nach Schrift einzelne Buchstaben.
    // Papier ober- und unterhalb der Schrift und beide Beschriftungen getrennt prüfen.
    const sides = await samplePng(page, bytes, [
      [0.15, 0.3], [0.15, 0.7],
      [0.85, 0.3], [0.85, 0.7],
    ]);
    for (const rgb of sides) expect(rgb[0] > 200 && rgb[2] < 210, `Seite=${JSON.stringify(sides)}`).toBe(true);
    for (const x of [0.15, 0.85]) {
      const strip = await samplePng(page, bytes, Array.from({ length: 41 }, (_, i) => [x + (i - 20) / 1000, 0.5]));
      expect(strip.some(([r]) => r < 160), `Beschriftung bei ${x}`).toBe(true);
    }
  });

  test('then_a_selected_frames_contents_are_in_the_image', async ({ page }) => {
    await open(page);
    const frameId = await page.evaluate(() => {
      const t = (window as unknown as { tafel: { board: { create(o: unknown): string } } }).tafel;
      const frame = t.board.create({ type: 'frame', x: 0, y: 0, w: 400, h: 300, title: 'Rahmen', fill: 'white' });
      t.board.create({ type: 'note', x: 100, y: 100, w: 200, h: 160, color: 'pink', text: 'Drin', fontSize: 16, align: 'center' });
      return frame;
    });
    await page.evaluate(id => (window as unknown as { tafel: { app: { state: { select(ids: string[]): void } } } }).tafel.app.state.select([id]), frameId);
    const dl = await exportAs(page, 'PNG', 'Auswahl');
    const bytes = readFileSync((await dl.path())!);
    const center = await samplePng(page, bytes, [
      [0.42, 0.45],
      [0.5, 0.5],
      [0.58, 0.55],
    ]);
    expect(center.some(isPink), `Mitte=${JSON.stringify(center)}`).toBe(true);
  });
});
