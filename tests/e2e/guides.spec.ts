import { expect, test } from '@playwright/test';
import { open } from './helpers';

test.describe('Guides_When_dragging_a_note', () => {
  test('then_the_guide_only_appears_in_free_space_and_fades_after_release', async ({ page }) => {
    await open(page);
    await page.evaluate(() => {
      const { app, board } = window.tafel;
      for (const [x, y] of [[260, 300], [600, 260], [940, 420]]) {
        board.create({ type: 'note', x: x - app.cam.x - 64, y: y - app.cam.y - 64,
          w: 128, h: 128, color: 'yellow', text: '', fontSize: 16, align: 'center' });
      }
    });
    await page.mouse.move(940, 420);
    await page.mouse.down();
    await page.mouse.move(940, 302);

    // Aus dem WebGL-Bild die pinken Pixel der waagerechten Hilfslinie lesen.
    const guide = () => page.evaluate(() => {
      const { renderer } = window.tafel;
      renderer.renderNow();
      const ctx = document.createElement('canvas').getContext('2d')!;
      ctx.canvas.width = 1200;
      ctx.canvas.height = 500;
      ctx.drawImage(renderer.app.canvas, 0, 0);
      return [430, 600, 770].map(x => {
        const pixels = ctx.getImageData(x, 234, 1, 5).data;
        for (let i = 0; i < pixels.length; i += 4) {
          const [r, g, b, a] = pixels.subarray(i, i + 4);
          if (a > 60 && r > g + 80 && b > g + 30) return true;
        }
        return false;
      });
    });
    await expect.poll(guide).toEqual([true, false, true]);
    await page.mouse.up();
    await expect.poll(guide).toEqual([false, false, false]);
  });
});
