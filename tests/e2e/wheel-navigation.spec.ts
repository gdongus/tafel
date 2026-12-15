import { expect, test, type Page } from '@playwright/test';
import { open } from './helpers';

const point = { x: 680, y: 440 };
const camera = (page: Page) => page.evaluate(() => window.tafel.app.cam);
const wheel = (page: Page, ...events: WheelEventInit[]) => page.locator('.board').evaluate((board, events) => {
  for (const event of events) board.dispatchEvent(new WheelEvent('wheel', event));
}, events.map(event => ({ clientX: point.x, clientY: point.y, cancelable: true, ...event })));

test('Wheel_When_using_the_mouse_then_zoom_keeps_the_world_point_under_the_cursor', async ({ page }) => {
  await open(page);
  await page.mouse.move(point.x, point.y);
  const before = await camera(page);
  await page.mouse.wheel(0, -30);
  await expect.poll(async () => (await camera(page)).z).toBeGreaterThan(before.z);
  const after = await camera(page);
  expect((point.x - after.x) / after.z).toBeCloseTo((point.x - before.x) / before.z);
  expect((point.y - after.y) / after.z).toBeCloseTo((point.y - before.y) / before.z);
});

test('Wheel_When_holding_shift_then_pixel_and_line_wheels_pan_without_zooming', async ({ page }) => {
  await open(page);
  const before = await camera(page);
  await wheel(page, { deltaY: 100, shiftKey: true }, { deltaY: 3, deltaMode: 1, shiftKey: true });
  expect(await camera(page)).toEqual({ x: before.x - 148, y: before.y, z: before.z });
});

test('Wheel_When_using_a_trackpad_then_the_gesture_pans_and_pinch_still_zooms', async ({ page }) => {
  await open(page);
  const before = await camera(page);
  await wheel(page, { deltaX: 3.5, deltaY: 7 }, { deltaY: 48 });
  expect(await camera(page)).toEqual({ x: before.x - 3.5, y: before.y - 55, z: before.z });
  await wheel(page, { deltaY: -10, ctrlKey: true });
  expect((await camera(page)).z).toBeGreaterThan(before.z);
});
