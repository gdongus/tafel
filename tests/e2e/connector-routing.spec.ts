import { expect, test, type Page } from '@playwright/test';
import { byType, drag, open, lineEnds } from './helpers';
import type { App } from '../../src/app';

// Observe the circles submitted to the real overlay during its next render.
async function paintedDot(page: Page, x: number, y: number) {
  return page.evaluate(({ x, y }) => new Promise<boolean>(resolve => {
    const { renderer } = (window as unknown as { tafel: { app: App } }).tafel.app;
    const draw = renderer.overlayFn!;
    renderer.overlayFn = (g, cam) => {
      let found = false;
      const circle = g.circle;
      g.circle = function(cx, cy, radius) {
        found ||= Math.hypot(cx - x, cy - y) < 1 && radius === 6;
        return circle.call(this, cx, cy, radius);
      };
      try {
        draw(g, cam);
      } finally {
        g.circle = circle;
        renderer.overlayFn = draw;
      }
      resolve(found);
    };
    renderer.requestRender();
  }), { x, y });
}

for (const kind of ['star', 'rect'] as const) {
  test(`Connector_When_dragging_from_${kind}_then_both_handles_follow`, async ({ page }) => {
    await open(page);
    const [source, target] = await page.evaluate(kind => {
      const { app } = (window as unknown as { tafel: { app: App } }).tafel;
      app.setCam({ x: 0, y: 0, z: 0.7 });
      app.state.lineStyle = 'elbow';
      return [kind, 'rect' as const].map((k, i) => app.board.create({
        type: 'shape', kind: k, x: 500 + i * 500, y: 400 + i * 200, w: 140, h: 120,
        fill: 'white', stroke: 'dark', strokeWidth: 2, text: '', fontSize: 0,
      }));
    }, kind);
    await page.keyboard.press('l');
    // Intersect the star's horizontal centre ray with its upper-right inner edge.
    const edgeX = kind === 'star' ? 117.85919 : 140;
    const start = { x: (500 + edgeX) * .7 + 14, y: 460 * .7 };
    await page.mouse.move(start.x + 80, start.y);
    await page.mouse.move(start.x, start.y);
    expect(await paintedDot(page, start.x, start.y)).toBe(true);
    await drag(page, start, { x: 1070 * .7, y: 720 * .7 + 14 });
    const [line] = await byType(page, 'line');
    expect(line.from).toMatchObject({ id: source, ax: 1, ay: .5 });
    expect(line.to).toMatchObject({ id: target, ax: .5, ay: 1 });
    const points = () => page.evaluate(id => (window as unknown as { tafel: { linePoints(id: string): number[] } }).tafel.linePoints(id), line.id);
    const before = await points();
    expect(before.at(-4)).toBe(before.at(-2));
    expect(before.at(-3)!).toBeGreaterThan(before.at(-1)!);
    await page.keyboard.press('Escape');
    await drag(page, { x: 749, y: 462 }, { x: 209, y: 252 });
    const after = await points();
    expect(after.slice(0, 2)).toEqual(before.slice(0, 2));
    expect(after.at(-2)!).toBeLessThan(start.x / .7);
    expect(after.at(-3)!).toBeGreaterThan(after.at(-1)!);
    for (const dashed of [true, false]) {
      await page.evaluate(({ id, dashed }) => {
        const { app } = (window as unknown as { tafel: { app: App } }).tafel;
        app.board.update(id, { color: 'red', dashed, startCap: 'arrow', endCap: 'dot' });
      }, { id: line.id, dashed });
      expect(await points()).toEqual(after);
    }
    // Move the source separately. Its stored anchor must translate with it.
    await drag(page, { x: 399, y: 322 }, { x: 539, y: 392 });
    const moved = await points();
    expect(moved[0] - after[0]).toBeCloseTo(200);
    expect(moved[1] - after[1]).toBeCloseTo(100);
    expect(moved.slice(-2)).toEqual(after.slice(-2));
  });
}

for (const z of [.7, 1]) {
  test(`Retrospective_When_hovering_before_two_clicks_at_${z}_then_handles_bind_and_rebind`, async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'Retrospektive' }).click();
    const [a, b] = await byType(page, 'note');
    await page.evaluate(({ a, b, z }) => {
      const { app } = (window as unknown as { tafel: { app: App } }).tafel;
      app.board.update(b.id, { x: a.x + 500, y: a.y + 80 });
      app.setCam({ x: 250 - a.x * z, y: 260 - a.y * z, z });
    }, { a, b, z });
    await page.keyboard.press('l');
    const x = 250 + a.w * z + 14, y = 260 + a.h * z / 2;
    await page.mouse.move(x + 60, y);
    await page.mouse.move(x, y);
    expect(await paintedDot(page, x, y)).toBe(true);
    await page.mouse.click(x, y);
    const dest = { x: 250 + 500 * z - 14, y: 260 + (80 + b.h / 2) * z };
    await page.mouse.move(dest.x - 40, dest.y);
    await page.mouse.click(dest.x, dest.y);
    const [line] = await byType(page, 'line');
    expect(line.from).toMatchObject({ id: a.id, ax: 1, ay: .5 });
    expect(line.to).toMatchObject({ id: b.id, ax: 0, ay: .5 });
    // Drag the selected endpoint from the rendered tip to the top handle.
    const tip = await lineEnds(page, line.id);
    await drag(page, { x: 250 + (tip.b.x - a.x) * z, y: 260 + (tip.b.y - a.y) * z },
      { x: 250 + (500 + b.w / 2) * z, y: 260 + 80 * z - 14 });
    expect((await byType(page, 'line'))[0].to).toMatchObject({ id: b.id, ax: .5, ay: 0 });
  });
}

test('Star_When_approaching_from_inside_then_two_clicks_bind_and_a_free_click_stays_free', async ({ page }) => {
  await open(page);
  const id = await page.evaluate(() => {
    const { app } = (window as unknown as { tafel: { app: App } }).tafel;
    app.setCam({ x: 0, y: 0, z: 1 });
    return app.board.create({
      type: 'shape', kind: 'star', x: 430, y: 300, w: 140, h: 120,
      fill: 'white', stroke: 'dark', strokeWidth: 2, text: '', fontSize: 0,
    });
  });
  const tip = { x: 430 + 117.85919 + 14, y: 360 };
  await page.keyboard.press('l');
  await page.mouse.move(500, 360);
  await page.mouse.move(tip.x, tip.y, { steps: 6 });
  expect(await paintedDot(page, tip.x, tip.y)).toBe(true);
  await page.mouse.click(tip.x, tip.y);
  await page.mouse.click(800, 480);
  const [outgoing] = await byType(page, 'line');
  expect(outgoing.from).toMatchObject({ id, ax: 1, ay: .5 });
  expect(outgoing.to).not.toHaveProperty('id');

  await page.keyboard.press('l');
  await page.mouse.click(800, 250);
  await page.mouse.move(tip.x + 40, tip.y);
  await page.mouse.click(tip.x, tip.y);
  const incoming = (await byType(page, 'line')).find(line => line.id !== outgoing.id)!;
  expect(incoming.from).not.toHaveProperty('id');
  expect(incoming.to).toMatchObject({ id, ax: 1, ay: .5 });
  const before = await lineEnds(page, incoming.id);
  await drag(page, { x: 500, y: 360 }, { x: 600, y: 430 });
  const after = await lineEnds(page, incoming.id);
  expect(after.a).toEqual(before.a);
  expect(after.b.x - before.b.x).toBeCloseTo(100);
  expect(after.b.y - before.b.y).toBeCloseTo(70);
});
