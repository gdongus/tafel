import { expect, test } from '@playwright/test';
import { open } from './helpers';

test.describe('Layout_When_resizing_the_board', () => {
  test.use({ reducedMotion: 'reduce' });

  test('then_reduced_motion_does_not_animate_layout_coordinates', async ({ page }) => {
    await open(page);
    const toolbar = page.locator('.toolbar');
    await expect(toolbar).toHaveCSS('transition-duration', '0s');
  });

  test('then_the_entire_rail_fits_on_short_and_narrow_screens', async ({ page }) => {
    await open(page);
    for (const [width, height] of [[320, 568], [320, 640], [568, 320], [844, 390], [1280, 720]]) {
      await page.setViewportSize({ width, height });
      const rail = page.locator('.rail');
      await expect(rail).toBeInViewport({ ratio: 1 });
      expect.soft(await rail.evaluate(el => el.scrollHeight - el.clientHeight), `${width}×${height}`).toBe(0);
      if (width === 320 && height === 568) {
        await rail.locator('[data-id=more-tools]').click();
        await expect(page.locator('.more-fly [data-id=stamp]')).toBeInViewport({ ratio: 1 });
        await page.keyboard.press('Escape');
      }
      for (const action of ['menu', 'timer', 'share']) {
        await expect(rail.locator(`[data-${action}]`)).toBeVisible();
      }
    }
  });

  test('then_template_choices_stay_clear_of_tools', async ({ page }) => {
    await open(page);
    for (const [width, height] of [[320, 568], [480, 320], [568, 320], [640, 360], [641, 320], [641, 360], [667, 375], [844, 390], [1024, 768]]) {
      await page.setViewportSize({ width, height });
      const overlaps = await page.locator('.empty-hint').evaluate(hint => {
        const a = hint.getBoundingClientRect();
        return Array.from(document.querySelectorAll('.rail')).filter(el => {
          const b = el.getBoundingClientRect();
          return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
        }).map(el => el.className);
      });
      expect.soft(overlaps, String(width)).toEqual([]);
      await expect(page.locator('.templates button:visible')).toHaveCount(4);
    }
  });

  test('then_fuzzed_panel_and_orientation_changes_keep_open_menus_reachable', async ({ page }) => {
    test.setTimeout(90000);
    await open(page);
    let seed = 1214;
    const random = (n: number) => {
      seed = (1664525 * seed + 1013904223) >>> 0;
      return Math.floor(seed / 4294967296 * n);
    };
    const triggers = ['[data-menu]', '[data-timer]', '[data-share]'];
    const failures: string[] = [];
    for (let i = 0; i < 24; i++) {
      const width = 320 + random(600), height = 320 + random(600);
      const selector = triggers[random(triggers.length)];
      await page.setViewportSize({ width, height });
      await page.locator(selector).click();
      const panel = page.locator('.popover:visible').first();
      await expect(panel).toBeVisible();
      await page.setViewportSize({ width: height, height: width });
      await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
      await expect(panel).toBeVisible();
      const b = await panel.boundingBox();
      if (b && (b.x < 0 || b.y < 0 || b.x + b.width > height + 1 || b.y + b.height > width + 1))
        failures.push(selector + ' ' + width + 'x' + height);
      await page.keyboard.press('Escape');
      await expect(panel).toBeHidden();
    }
    expect(failures).toEqual([]);
  });
});

test('Selection_When_space_is_tight_then_all_object_actions_fit', async ({ page }) => {
  await open(page);
  const bar = page.locator('.ctx');
  for (const width of [320, 360, 390, 430]) {
    await page.setViewportSize({ width, height: 640 });
    const issues = await page.evaluate(() => {
      type Board = { create(o: object): string; remove(ids: string[]): void };
      type App = { state: { select(ids: string[]): void }; setCam(c: object): void };
      const { app, board } = (window as unknown as { tafel: { app: App; board: Board } }).tafel;
      app.setCam({ x: 0, y: 0, z: 1 });
      const result = [];
      for (const item of [
        { type: 'note', color: 'yellow', fontSize: 0, text: 'QA', align: 'left' },
        { type: 'shape', kind: 'rect', fill: 'blue', stroke: 'dark', strokeWidth: 1, fontSize: 18, text: '' },
        { type: 'text', text: 'QA', color: 'dark', fontSize: 20, align: 'left' },
        { type: 'line', style: 'elbow', width: 2, from: { x: 100, y: 280 }, to: { x: 220, y: 360 },
          startCap: 'none', endCap: 'arrow', color: 'dark' },
      ]) {
        const id = board.create({ x: 100, y: 280, w: 120, h: 80, ...item });
        app.state.select([id]);
        const el = document.querySelector<HTMLElement>('.ctx')!;
        if (!el.clientWidth || el.scrollWidth > el.clientWidth) result.push(item.type);
        if (item.type !== 'line') board.remove([id]);
      }
      return result;
    });
    expect.soft(issues, String(width)).toEqual([]);
    await expect(bar.getByRole('button', { name: 'Mehr' })).toBeInViewport({ ratio: 1 });
  }
});
