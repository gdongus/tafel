import { expect, test, type Page } from '@playwright/test';
import { byType, open } from './helpers';

async function notes(page: Page, centers: number[][]) {
  await open(page);
  await page.evaluate(points => {
    const { app, board } = window.tafel;
    for (const [x, y, h = 128] of points) {
      board.create({ type: 'note', x: x - app.cam.x - 64, y: y - app.cam.y - h / 2,
        w: 128, h, color: 'yellow', text: '', fontSize: 16, align: 'center' });
    }
  }, centers);
}

// Die tatsächliche Linienfarbe im WebGL-Bild prüfen, auch über gefüllten Notizen.
function guidePixels(page: Page, points: number[][]) {
  return page.evaluate(coords => {
    const { renderer } = window.tafel;
    renderer.renderNow();
    const ctx = document.createElement('canvas').getContext('2d')!;
    ctx.canvas.width = renderer.app.canvas.width;
    ctx.canvas.height = renderer.app.canvas.height;
    ctx.drawImage(renderer.app.canvas, 0, 0);
    return coords.map(([x, y]) => {
      const [r, g, b, a] = ctx.getImageData(x, y, 1, 1).data;
      return a > 60 && b > r + 90 && b > g + 40;
    });
  }, points);
}

test.describe('Guides_When_dragging_a_note', () => {
  test('then_the_guide_only_appears_in_free_space_and_fades_after_release', async ({ page }) => {
    // Unterschiedliche Höhen richten nur die Oberkante aus.
    await notes(page, [[260, 300], [600, 260], [940, 420, 96]]);
    await page.mouse.move(940, 420);
    await page.mouse.down();
    await page.mouse.move(940, 286);
    const guide = () => guidePixels(page, [[430, 236], [600, 236], [770, 236]]);
    await expect.poll(guide).toEqual([true, false, true]);
    await page.mouse.up();
    await expect.poll(guide).toEqual([false, false, false]);
  });
});

test.describe('Guides_When_centering_equal_notes', () => {
  test('then_only_the_common_axis_crosses_both_notes', async ({ page }) => {
    await notes(page, [[400, 300], [800, 600]]);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.mouse.move(800, 600);
    await page.mouse.down();
    await page.mouse.move(403, 600);
    await expect.poll(() => guidePixels(page, [[400, 300], [400, 450], [400, 600], [336, 450]]))
      .toEqual([true, true, true, false]);
    await page.mouse.move(800, 302);
    await expect.poll(() => guidePixels(page, [[400, 300], [600, 300], [800, 300], [600, 236]]))
      .toEqual([true, true, true, false]);
    await page.mouse.move(402, 302);
    await expect.poll(() => guidePixels(page, [[400, 226], [474, 300], [400, 300]])).toEqual([true, true, true]);
    await page.mouse.up();
    await expect.poll(() => guidePixels(page, [[400, 300]])).toEqual([false]);
  });

  test('then_the_middle_note_snaps_to_equal_gaps_with_ticks_on_both_sides', async ({ page }) => {
    await notes(page, [[300, 300], [900, 300], [600, 600]]);
    await page.mouse.move(600, 600);
    await page.mouse.down();
    await page.mouse.move(604, 302);
    await expect.poll(() => guidePixels(page, [[368, 302], [532, 302], [668, 302], [832, 302]]))
      .toEqual([true, true, true, true]);
    await page.mouse.up();
    const [left, middle, right] = (await byType(page, 'note')).sort((a, b) => a.x - b.x);
    expect(middle.x - left.x - left.w).toBe(right.x - middle.x - middle.w);
    expect(middle.y).toBe(left.y);
  });

  test('then_vertical_spacing_marks_both_gaps_on_the_common_axis', async ({ page }) => {
    await notes(page, [[600, 160], [600, 640], [900, 400]]);
    await page.mouse.move(900, 400);
    await page.mouse.down();
    await page.mouse.move(602, 396);
    await expect.poll(() => guidePixels(page, [[602, 228], [602, 332], [602, 468], [602, 572]]))
      .toEqual([true, true, true, true]);
    await page.mouse.up();
    const [top, middle, bottom] = (await byType(page, 'note')).sort((a, b) => a.y - b.y);
    expect(middle.y - top.y - top.h).toBe(bottom.y - middle.y - middle.h);
    expect(middle.x).toBe(top.x);
  });
});
