import { expect, test } from '@playwright/test';
import { byType, open } from './helpers';

test.describe('Paper_When_creating_notes', () => {
  test('then_new_notes_start_at_the_top_left', async ({ page }) => {
    await open(page);
    await page.mouse.dblclick(460, 360);
    const editor = page.locator('.text-editor');
    await expect(editor).toHaveCSS('text-align', 'left');
    // Newer Chromium versions compute flex-start as flow-start, the same edge here.
    await expect(editor).toHaveCSS('justify-content', /^(flex|flow)-start$/);
    await page.keyboard.type('Idee');
    await page.keyboard.press('Escape');
    expect((await byType(page, 'note'))[0].align).toBe('left');
  });

  test('then_retro_headers_count_only_notes_fully_inside_each_frame', async ({ page }) => {
    await open(page);
    await page.locator('.empty-hint .templates button').first().click();
    const [frame] = (await byType(page, 'frame')).sort((a, b) => a.x - b.x);
    const notes = (await byType(page, 'note')).sort((a, b) => a.x - b.x);
    expect(notes.every(n => n.align === 'left')).toBe(true);
    const counts = () => page.evaluate(() => {
      const { renderer } = (window as any).tafel;
      return [...renderer.frameLayer.children].sort((a, b) => a.x - b.x).map((frame: any) => frame.getChildByLabel('note-count', true)?.text);
    });
    await expect.poll(counts).toEqual(['1', '1', '1']);
    const move = (x: number) => page.evaluate(([id, x]) => {
      (window as any).tafel.board.update(id, { x });
    }, [notes[1].id, x] as const);
    await move(frame.x + 160);
    await expect.poll(counts).toEqual(['2', '0', '1']);
    await move(frame.x - 1);
    await expect.poll(counts).toEqual(['1', '0', '1']);
  });
});

test('Retro_When_opening_a_column_menu_then_only_that_frame_is_selected', async ({ page }) => {
  await open(page);
  await page.locator('.empty-hint .templates button').first().click();
  await page.getByRole('button', { name: 'Frame-Menü Verbessern' }).click();
  await expect(page.getByRole('menu', { name: 'Kontextmenü' })).toBeVisible();
  expect(await page.evaluate(() => window.tafel.app.selected().map(o => o.title))).toEqual(['Verbessern']);
});

test.describe('Paper_When_using_a_high_resolution_display', () => {
  test.use({ deviceScaleFactor: 2 });
  test('then_the_frame_outline_and_note_shadow_are_visible', async ({ page }) => {
    await open(page);
    const pixels = await page.evaluate(() => {
      const { app, board, renderer } = window.tafel;
      const x = 400 - app.cam.x, y = 300 - app.cam.y;
      board.create({ type: 'frame', x, y, w: 400, h: 300, title: 'Test', fill: 'white' });
      board.create({ type: 'note', x: x + 50, y: y + 50, w: 128, h: 128, color: 'green', text: '', fontSize: 16, align: 'left' });
      renderer.renderNow();
      const ctx = document.createElement('canvas').getContext('2d')!;
      ctx.canvas.width = renderer.app.canvas.width;
      ctx.canvas.height = renderer.app.canvas.height;
      ctx.drawImage(renderer.app.canvas, 0, 0);
      const red = (x: number, y: number) => ctx.getImageData(x * 2, y * 2, 1, 1).data[0];
      return {
        stroke: renderer.theme.rgba('--frame-stroke').color,
        border: Math.min(red(399.5, 400), red(400, 400)),
        shadow: red(500, 480),
        corner: Math.min(...Array.from({ length: 10 }, (_, i) => red(574 + i / 2, 474 + i / 2))),
        white: red(500, 510),
      };
    });
    expect(pixels.stroke).toBeLessThan(0x404040);
    expect(pixels.border).toBeLessThan(pixels.white - 12);
    expect(pixels.shadow).toBeLessThan(pixels.white - 5);
    // Unter der schrägen Ecke darf kein dunkler rechteckiger Rand entstehen.
    expect(pixels.corner).toBeGreaterThan(pixels.shadow);
  });
});
