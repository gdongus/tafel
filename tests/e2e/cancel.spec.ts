import { expect, test, type Page } from '@playwright/test';
import { byType, center, createNote, lineEnds, mod, objects, open } from './helpers';

function pageErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  return errors;
}

const history = (page: Page) => page.evaluate(() => {
  const { undoStack, redoStack } = window.tafel.board.undo;
  return [undoStack.length, redoStack.length];
});

test.describe('Cancel_When_changing_the_tool_during_a_drag', () => {
  for (const [start, next] of [['r', 'f'], ['r', 'n'], ['f', 'r'], ['r', 'v'], ['r', 'Escape'], ['p', 'Escape'], ['p', 'r']]) {
    test(`then_nothing_of_the_wrong_kind_is_created (${start} then ${next})`, async ({ page }) => {
      const errors = pageErrors(page);
      await open(page);
      await page.keyboard.press(start);
      await page.mouse.move(400, 300);
      await page.mouse.down();
      await page.mouse.move(520, 380, { steps: 4 });
      await page.keyboard.press(next);
      await page.mouse.move(600, 420, { steps: 2 });
      await page.mouse.up();
      expect(await objects(page)).toEqual([]);
      expect(errors).toEqual([]);
    });
  }
});

test.describe('Cancel_When_pressing_Escape_during_a_drag', () => {
  test('then_a_moved_note_returns_and_stays', async ({ page }) => {
    await open(page);
    await createNote(page, 500, 400, 'Bleib');
    const before = await objects(page), steps = await history(page);
    const c = await center(page, before[0]);
    await page.mouse.click(c.x, c.y);
    await page.mouse.down();
    await page.mouse.move(c.x + 120, c.y + 60, { steps: 4 });
    await expect.poll(async () => (await objects(page))[0].x).not.toBe(before[0].x);
    await page.keyboard.press('Escape');
    await page.mouse.move(c.x + 300, c.y + 150, { steps: 4 });
    await page.mouse.up();
    expect(await objects(page)).toEqual(before);
    expect(await history(page)).toEqual(steps);
    // A click right after the gesture is no double click.
    await page.mouse.click(c.x, c.y);
    await expect(page.locator('.text-editor')).toBeHidden();
    await page.mouse.click(1000, 700);
    // The next drag works as usual.
    await page.mouse.move(c.x, c.y);
    await page.mouse.down();
    await page.mouse.move(c.x + 90, c.y, { steps: 4 });
    await page.mouse.up();
    await expect.poll(async () => (await objects(page))[0].x).toBeGreaterThan(before[0].x + 50);
  });

  test('then_a_resized_note_and_an_alt_copy_leave_no_trace', async ({ page }) => {
    await open(page);
    await createNote(page, 500, 400, 'Original');
    const before = await objects(page);
    const [n] = before, c = await center(page, n);
    await page.keyboard.down('Alt');
    await page.mouse.move(c.x, c.y);
    await page.mouse.down();
    await page.mouse.move(c.x + 200, c.y, { steps: 4 });
    await expect.poll(async () => (await objects(page)).length).toBe(2);
    await page.keyboard.press('Escape');
    await page.mouse.up();
    await page.keyboard.up('Alt');
    expect(await objects(page)).toEqual(before);

    await page.mouse.click(c.x, c.y);
    const half = c.x - 500 + n.w / 2;
    await page.mouse.move(500 + half, c.y + n.h / 2);
    await page.mouse.down();
    await page.mouse.move(500 + half + 80, c.y + n.h / 2 + 80, { steps: 4 });
    await expect.poll(async () => (await objects(page))[0].w).not.toBe(n.w);
    await page.keyboard.press('Escape');
    await page.mouse.up();
    expect(await objects(page)).toEqual(before);
  });

  test('then_a_connector_end_returns_to_its_object', async ({ page }) => {
    await open(page);
    const line = await page.evaluate(() => {
      const { board, app } = window.tafel;
      const note = { type: 'note', y: 200, w: 128, h: 128, color: 'yellow', text: '', fontSize: 0, align: 'left', author: '' };
      const a = board.create({ ...note, x: 200 }), b = board.create({ ...note, x: 600 });
      const id = board.create({ type: 'line', x: 0, y: 0, w: 0, h: 0, style: 'straight', startCap: 'none', endCap: 'arrow', color: 'dark', width: 2,
        from: { id: a, x: 0, y: 0, ax: 1, ay: .5 }, to: { id: b, x: 0, y: 0, ax: 0, ay: .5 } });
      app.setCam({ x: 0, y: 0, z: 1 });
      app.state.select([id]);
      return id;
    });
    const before = await objects(page), { b } = await lineEnds(page, line);
    await page.mouse.move(b.x, b.y);
    await page.mouse.down();
    await page.mouse.move(b.x - 60, b.y + 250, { steps: 4 });
    await expect.poll(async () => (await lineEnds(page, line)).b.y).toBeGreaterThan(b.y + 200);
    await page.keyboard.press('Escape');
    await page.mouse.up();
    expect(await objects(page)).toEqual(before);
  });

  test('then_a_selection_frame_ends_without_undoing_earlier_work', async ({ page }) => {
    await open(page);
    await createNote(page, 500, 400, 'Früher');
    const before = await objects(page);
    await page.mouse.move(300, 200);
    await page.mouse.down();
    await page.mouse.move(800, 600, { steps: 4 });
    await page.keyboard.press('Escape');
    await page.mouse.up();
    expect(await objects(page)).toEqual(before);
    await page.keyboard.press(`${mod}+z`);
    await expect.poll(async () => (await byType(page, 'note')).filter(o => o.text === 'Früher').length).toBe(0);
  });
});

test.describe('Zoom_When_pressing_the_shortcut_repeatedly', () => {
  test('then_every_press_counts_and_the_documented_limits_apply', async ({ page }) => {
    await open(page);
    const zoom = () => page.evaluate(() => window.tafel.app.cam.z);
    for (let i = 0; i < 8; i++) await page.keyboard.press(`${mod}+-`);
    await expect.poll(zoom).toBeCloseTo(.8 ** 8, 5);
    for (let i = 0; i < 20; i++) await page.keyboard.press(`${mod}+-`);
    await expect.poll(zoom).toBeCloseTo(.01, 5);
    for (let i = 0; i < 40; i++) await page.keyboard.press(`${mod}+=`);
    await expect.poll(zoom).toBeCloseTo(4, 5);
    await page.keyboard.press('Shift+0');
    await expect.poll(zoom).toBeCloseTo(1, 5);
  });
});

test('Editor_When_the_system_theme_changes_while_typing_then_the_text_colour_follows', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await open(page);
  await page.evaluate(() => {
    const { board, app } = window.tafel;
    app.startEdit(board.create({ type: 'frame', x: 200, y: 200, w: 500, h: 300, title: 'Titel', fill: 'white' }));
  });
  const colour = () => page.locator('.text-editor').evaluate(el => getComputedStyle(el).color);
  const light = await colour();
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect.poll(colour).not.toBe(light);
});

test('Palette_When_opened_at_320_px_then_rows_stay_inside', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await open(page);
  await page.keyboard.press(`${mod}+k`);
  const outside = await page.locator('.palette').evaluate(el => {
    const right = el.getBoundingClientRect().right;
    return [...el.querySelectorAll('*')].filter(x => x.getBoundingClientRect().right > right + .5).map(x => x.className);
  });
  expect(outside).toEqual([]);
});
