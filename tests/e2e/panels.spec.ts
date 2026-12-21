import { expect, test, type Page } from '@playwright/test';
import { byType, objects, open } from './helpers';

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="150" viewBox="0 0 300 150"><rect width="300" height="150" fill="blue"/></svg>';

async function insertImage(page: Page, name: string, mimeType: string, content: string): Promise<void> {
  const chooser = page.waitForEvent('filechooser');
  await page.keyboard.press('Control+Shift+u');
  await (await chooser).setFiles({ name, mimeType, buffer: Buffer.from(content) });
}

test.describe('Image_When_choosing_a_file', () => {
  // Playwright starts to intercept file choosers with the first listener. That has to happen before the key press.
  test.beforeEach(({ page }) => {
    page.on('filechooser', () => {});
  });

  test('then_an_svg_appears_in_its_own_proportions', async ({ page }) => {
    await open(page);
    await insertImage(page, 'logo.svg', 'image/svg+xml', SVG);
    await expect.poll(async () => (await byType(page, 'image')).map(o => [o.w, o.h])).toEqual([[300, 150]]);
  });

  test('then_an_svg_without_any_size_gives_a_message', async ({ page }) => {
    await open(page);
    await insertImage(page, 'empty.svg', 'image/svg+xml', SVG.replace('width="300" height="150"', 'width="0" height="0"'));
    await expect(page.locator('.toast')).toContainText('Bild konnte nicht gelesen werden');
    expect(await objects(page)).toEqual([]);
  });

  test('then_a_broken_picture_gives_a_message', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    await open(page);
    await insertImage(page, 'broken.png', 'image/png', 'no picture');
    await expect(page.locator('.toast')).toContainText('Bild konnte nicht gelesen werden');
    expect(await objects(page)).toEqual([]);
    expect(errors).toEqual([]);
  });
});

test('Comment_When_double_clicking_the_badge_then_the_thread_opens', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const { board, app } = window.tafel;
    app.setCam({ x: 0, y: 0, z: 1 });
    board.create({ type: 'comment', x: 400, y: 300, w: 0, h: 0, resolved: false, entries: [{ author: 'A', color: '#3b82f6', text: 'Hallo', time: 1 }] });
  });
  await page.mouse.dblclick(412, 284, { delay: 40 });
  await expect(page.locator('.comment-pop')).toContainText('Hallo');
  await page.keyboard.press('Escape');
  const bar = (await page.locator('.ctx').boundingBox())!;
  expect(bar.y + bar.height <= 300 - 32 || bar.y >= 300).toBe(true);
});

test('Editor_When_pressing_Tab_in_a_shape_then_no_toolbar_button_takes_the_focus', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const { board, app } = window.tafel;
    app.startEdit(board.create({ type: 'shape', x: 0, y: 0, w: 200, h: 120, kind: 'rect', fill: 'white', stroke: 'dark', strokeWidth: 1, text: '', fontSize: 16 }));
  });
  await page.keyboard.type('Text');
  await page.keyboard.press('Tab');
  await expect(page.locator('.text-editor')).toBeHidden();
  expect(await page.evaluate(() => document.activeElement?.tagName)).toBe('BODY');
  expect((await byType(page, 'shape'))[0].text).toBe('Text');
});

test('Editor_When_text_contains_tabs_then_they_differ_from_the_board_by_less_than_a_space', async ({ page }) => {
  await open(page);
  const widths = await page.evaluate(() => {
    const { board, app } = window.tafel;
    app.setCam({ x: 100, y: 100, z: 1 });
    app.startEdit(board.create({ type: 'text', x: 0, y: 0, w: 400, h: 30, text: 'A\tB', fontSize: 20, bold: false, color: 'dark', align: 'left' }));
    const el = document.querySelector<HTMLElement>('.text-editor')!;
    const range = document.createRange();
    range.selectNodeContents(el);
    const editor = range.getBoundingClientRect().width;
    const ctx = document.createElement('canvas').getContext('2d')!;
    ctx.font = getComputedStyle(el).font;
    return [editor, ctx.measureText('A\tB').width, ctx.measureText(' ').width];
  });
  expect(Math.abs(widths[0] - widths[1])).toBeLessThan(widths[2]);
});

test('Arrange_When_only_connectors_are_selected_then_alignment_is_not_offered', async ({ page }) => {
  await open(page);
  const enabled = await page.evaluate(() => {
    const { board, app, ctx } = window.tafel;
    const line = (y: number) => board.create({ type: 'line', x: 0, y: 0, w: 0, h: 0, style: 'straight', startCap: 'none', endCap: 'arrow', color: 'dark', width: 2, from: { x: 0, y }, to: { x: 200, y: y + 20 } });
    app.state.select([line(0), line(50), line(100)]);
    return ['align.left', 'distribute.h', 'arrange.group'].map(id => ctx.actions.get(id).enabled());
  });
  expect(enabled).toEqual([false, false, true]);
});

test('Comment_When_a_thread_grows_at_the_lower_edge_then_its_buttons_stay_reachable', async ({ page }) => {
  await open(page);
  await page.keyboard.press('c');
  await page.mouse.click(500, 740);
  for (let i = 0; i < 12; i++) {
    await page.keyboard.type(`Antwort ${i}`);
    await page.keyboard.press('Enter');
  }
  // A real click at the visible place. Playwright's own click would scroll the clipped header into view.
  const box = (await page.locator('.comment-pop [data-resolve]').boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect.poll(async () => (await byType(page, 'comment'))[0].resolved).toBe(true);
});

test('Frame_When_drawing_it_inside_another_frame_then_it_lies_above_the_outer_one', async ({ page }) => {
  await open(page);
  const draw = async (x0: number, y0: number, x1: number, y1: number) => {
    await page.keyboard.press('f');
    await page.mouse.move(x0, y0);
    await page.mouse.down();
    await page.mouse.move(x1, y1, { steps: 4 });
    await page.mouse.up();
    await page.keyboard.press('Escape');
  };
  await draw(300, 200, 900, 650);
  await draw(450, 300, 750, 550);
  await draw(200, 120, 1100, 740);
  expect(await page.evaluate(() => window.tafel.board.all().map((o: { title: string }) => o.title))).toEqual(['Frame 3', 'Frame 1', 'Frame 2']);
  // A frame around the inner one, but still inside the outer one, goes between the two.
  await draw(400, 260, 800, 600);
  expect(await page.evaluate(() => window.tafel.board.all().map((o: { title: string }) => o.title))).toEqual(['Frame 3', 'Frame 1', 'Frame 4', 'Frame 2']);
});

test('Palette_When_pressing_Tab_then_the_search_field_keeps_the_arrow_keys', async ({ page }) => {
  await open(page);
  await page.keyboard.press('Control+k');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  expect(await page.evaluate(() => document.activeElement?.getAttribute('role'))).not.toBe('option');
});

test('Focus_When_the_system_uses_high_contrast_then_the_ring_is_an_outline', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await open(page);
  await page.keyboard.press('Tab');
  const style = await page.evaluate(() => getComputedStyle(document.activeElement!).outlineStyle);
  expect(style).toBe('solid');
});

test('Comment_When_it_is_locked_then_Enter_does_not_open_it', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const { board, app } = window.tafel;
    app.state.select([board.create({ type: 'comment', x: 0, y: 0, w: 0, h: 0, resolved: false, locked: true, entries: [{ author: 'A', color: '#3b82f6', text: 'Hallo', time: 1 }] })]);
  });
  await page.keyboard.press('Enter');
  await page.waitForTimeout(200);
  await expect(page.locator('.comment-pop')).toHaveCount(0);
});
