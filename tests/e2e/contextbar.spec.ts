import { expect, test } from '@playwright/test';
import { byType, center, createNote, open, toScreen } from './helpers';

test.describe('ContextBar_When_placing_selection_tools', () => {
  const handleOpacity = (page: Parameters<typeof open>[0]) => page.evaluate(() => {
    const el = document.querySelector<HTMLElement>('.plus-handle:not([hidden])');
    return el ? Number(getComputedStyle(el).opacity) : -1;
  });

  test('then_plus_handles_stay_quiet_until_the_pointer_is_near', async ({ page }) => {
    await open(page);
    await createNote(page, 480, 400, 'Ruhig bleiben');
    const [n] = await byType(page, 'note');
    const c = await center(page, n);
    await page.mouse.click(c.x, c.y);
    // Zeiger weit weg: die Plus-Griffe blenden aus.
    await page.mouse.move(1180, 140);
    await expect.poll(() => handleOpacity(page)).toBe(0);
    // Zeiger an der Notiz: die Griffe kommen zurück und bleiben klickbar.
    await page.mouse.move(c.x, c.y);
    await expect.poll(() => handleOpacity(page)).toBe(1);
    await page.locator('.plus-handle[aria-label$="rechts"]').click();
    await page.keyboard.type('Zweite');
    await page.keyboard.press('Escape');
    expect((await byType(page, 'note')).map(x => x.text).sort()).toEqual(['Ruhig bleiben', 'Zweite']);
  });

  for (const type of ['note', 'shape'] as const) {
    test(`then_a_plus_created_${type}_keeps_all_handles_while_typing`, async ({ page }) => {
      await open(page);
      if (type === 'note') await createNote(page, 400, 350, 'Start');
      else await page.evaluate(() => window.tafel.board.create({
        type: 'shape', kind: 'rect', x: -300, y: -100, w: 140, h: 90, fill: 'white',
        stroke: 'dark', strokeWidth: 2, text: 'Start', fontSize: 16,
      }));
      const c = await center(page, (await byType(page, type))[0]);
      await page.mouse.click(c.x, c.y);
      await page.getByLabel('Neues Element rechts').click();
      await page.keyboard.type('Zweite');
      await expect(page.locator('.text-editor')).toBeFocused();
      await expect(page.locator('.plus-handle:visible')).toHaveCount(4);
      await expect.poll(() => handleOpacity(page)).toBe(1);
      await page.getByLabel('Neues Element unten').click();
      await page.keyboard.type('Dritte');
      await page.keyboard.press('Escape');
      const items = await byType(page, type);
      expect(items.map(o => o.text)).toEqual(['Start', 'Zweite', 'Dritte']);
      expect(items[2].x).toBe(items[1].x);
      expect(items[2].y).toBeGreaterThan(items[1].y);
      if (type === 'shape') expect(await byType(page, 'line')).toHaveLength(2);
    });
  }

  test('then_keyboard_use_shows_the_plus_handles', async ({ page }) => {
    await open(page);
    await createNote(page, 480, 400, 'Tastatur');
    const [n] = await byType(page, 'note');
    const c = await center(page, n);
    await page.mouse.click(c.x, c.y);
    await page.mouse.move(1180, 140);
    await expect.poll(() => handleOpacity(page)).toBe(0);
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => handleOpacity(page)).toBe(1);
  });

  test('then_the_context_bar_avoids_the_selection_at_the_top_edge', async ({ page }) => {
    await open(page);
    await createNote(page, 640, 120, 'Oben am Rand');
    const [n] = await byType(page, 'note');
    const c = await center(page, n);
    await page.mouse.click(c.x, c.y);
    await expect(page.locator('.ctx')).toBeVisible();
    const box = await page.locator('.ctx').boundingBox();
    expect(box).not.toBeNull();
    const top = await toScreen(page, n.x, n.y);
    const bottom = await toScreen(page, n.x, n.y + n.h);
    // Die Leiste überlappt die Auswahl nicht und bleibt im Fenster.
    expect(box!.y >= bottom.y - 1 || box!.y + box!.height <= top.y + 1).toBe(true);
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(1280);
  });
});
