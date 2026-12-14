import { expect, test } from '@playwright/test';
import { byType, center, createNote, drag, open, toScreen } from './helpers';

test('Tools_When_locking_shapes_then_multiple_clicks_place_shapes_until_escape', async ({ page }) => {
  await open(page);
  const shape = page.locator('.toolbar [data-tool="shape"]');
  await shape.dblclick();
  await expect(shape.locator('.tool-lock')).toBeVisible();
  await shape.click();
  await page.locator('[aria-label="Formen"].flyout button').first().click();
  await page.mouse.click(330, 260);
  await page.mouse.click(800, 260);
  expect(await byType(page, 'shape')).toHaveLength(2);
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-tool="select"]')).toHaveAttribute('aria-pressed', 'true');
});

test('Lines_When_clicking_then_only_the_second_click_commits_and_binds_both_ends', async ({ page }) => {
  await open(page);
  await createNote(page, 330, 260, 'A');
  await createNote(page, 850, 260, 'B');
  const [a, b] = await byType(page, 'note');
  const start = await center(page, a), end = await center(page, b);
  await page.keyboard.press('l');
  await page.mouse.click(start.x, start.y);
  await page.mouse.move(end.x, end.y);
  expect(await byType(page, 'line')).toHaveLength(0);
  await page.mouse.click(end.x, end.y);
  expect(await byType(page, 'line')).toMatchObject([{ from: { id: a.id, ax: 0.5, ay: 0.5 }, to: { id: b.id, ax: 0.5, ay: 0.5 } }]);
  await expect(page.locator('[data-tool="select"]')).toHaveAttribute('aria-pressed', 'true');
});

test('Lines_When_locked_then_escape_discards_only_the_unfinished_arrow', async ({ page }) => {
  await open(page);
  await page.locator('.toolbar [data-tool="line"]').dblclick();
  for (const x of [280, 450, 600, 750, 900]) await page.mouse.click(x, 260);
  await page.keyboard.press('Escape');
  expect(await byType(page, 'line')).toHaveLength(2);
  await expect(page.locator('[data-tool="select"]')).toHaveAttribute('aria-pressed', 'true');
});

test('Lines_When_clicking_side_points_then_anchors_follow_the_chosen_edges_after_moving', async ({ page }) => {
  await open(page);
  await createNote(page, 330, 300, 'A');
  await createNote(page, 850, 300, 'B');
  const [a, b] = (await byType(page, 'note')).sort((p, q) => p.x - q.x);
  await page.mouse.click(1000, 670);
  const top = await toScreen(page, a.x + a.w / 2, a.y);
  const bottom = await toScreen(page, b.x + b.w / 2, b.y + b.h);
  await page.mouse.move(top.x, top.y + 20);
  await page.mouse.click(top.x, top.y - 14);
  await expect(page.locator('[data-tool="line"]')).toHaveAttribute('aria-pressed', 'true');
  await page.mouse.move(bottom.x, bottom.y - 10);
  await page.mouse.move(bottom.x, bottom.y + 14, { steps: 6 });
  await page.mouse.click(bottom.x, bottom.y + 14);
  const c = await center(page, b);
  await drag(page, c, { x: c.x, y: c.y + 180 });
  expect(await byType(page, 'line')).toMatchObject([{
    from: { id: a.id, ax: 0.5, ay: 0 }, to: { id: b.id, ax: 0.5, ay: 1 },
  }]);
});

test('Tools_When_locking_stickers_then_two_copies_can_be_placed', async ({ page }) => {
  await open(page);
  await page.locator('[data-id="more-tools"]').click();
  await page.locator('.more-fly [data-tool="stamp"]').dblclick();
  await expect(page.locator('[data-id="more-tools"] .tool-lock')).toBeVisible();
  for (const x of [300, 740]) await page.mouse.click(x, 270);
  expect(await byType(page, 'stamp')).toHaveLength(2);
});

for (const tool of ['note', 'text']) {
  test(`Tools_When_locking_${tool}_then_typing_and_escape_work_across_two_items`, async ({ page }) => {
    await open(page);
    await page.locator(`.toolbar [data-tool="${tool}"]`).dblclick();
    for (const x of [300, 740]) {
      await page.mouse.click(x, 270);
      await page.keyboard.type('Hallo');
    }
    await page.keyboard.press('Escape');
    expect(await byType(page, tool)).toMatchObject([{ text: 'Hallo' }, { text: 'Hallo' }]);
    await expect(page.locator('[data-tool="select"]')).toHaveAttribute('aria-pressed', 'true');
  });
}

test('Lines_When_dragging_between_dots_then_releasing_outside_the_target_keeps_the_anchor', async ({ page }) => {
  await open(page);
  await createNote(page, 330, 300, 'A');
  await createNote(page, 850, 300, 'B');
  const [a, b] = (await byType(page, 'note')).sort((p, q) => p.x - q.x);
  await page.mouse.click(1000, 670);
  const start = await toScreen(page, a.x + a.w, a.y + a.h / 2);
  const target = await toScreen(page, b.x + b.w / 2, b.y);
  await page.mouse.move(start.x - 20, start.y);
  await page.mouse.move(start.x + 14, start.y);
  await page.mouse.down();
  await page.mouse.move(target.x, target.y + 20);
  await page.mouse.move(target.x, target.y - 14, { steps: 6 });
  await page.mouse.up();
  expect(await byType(page, 'line')).toMatchObject([{
    from: { id: a.id, ax: 1, ay: 0.5 }, to: { id: b.id, ax: 0.5, ay: 0 },
  }]);
});

test('Lines_When_moving_a_shape_then_connection_points_only_appear_for_a_connector', async ({ page }) => {
  await open(page);
  await page.keyboard.press('r');
  await page.mouse.click(350, 260);
  await page.keyboard.press('Escape');
  // Count the actual circles drawn by the overlay, independently of the paper theme.
  const dots = () => page.evaluate(() => {
    const { renderer } = window.tafel;
    const draw = renderer.overlayFn!;
    let count = 0;
    renderer.overlayFn = (g, cam) => {
      const circle = g.circle;
      g.circle = function (x, y, radius) {
        if (radius === 4.5 || radius === 6) count++;
        return circle.call(g, x, y, radius);
      };
      try { draw(g, cam); } finally { g.circle = circle; }
    };
    try { renderer.renderNow(); } finally { renderer.overlayFn = draw; }
    return count;
  });
  await page.mouse.click(350, 260);
  expect(await dots()).toBe(0);
  await page.mouse.down();
  await page.mouse.move(520, 300, { steps: 5 });
  expect(await dots()).toBe(0);
  await page.mouse.up();
  expect(await dots()).toBe(0);
  await page.mouse.click(850, 200);
  await page.mouse.move(520, 300);
  expect(await dots()).toBe(0);
  await page.keyboard.press('l');
  const [shape] = await byType(page, 'shape');
  const edge = await toScreen(page, shape.x + shape.w / 4, shape.y);
  for (const offset of [16, 12, 4, 0]) {
    await page.mouse.move(edge.x, edge.y - offset);
    expect(await dots()).toBe(6);
    await page.mouse.move(edge.x + shape.w / 4 - 10, edge.y - offset);
    expect(await dots()).toBe(6);
  }
  await page.mouse.move(edge.x, edge.y - 8);
  expect(await dots()).toBe(6);
  await page.mouse.move(edge.x, edge.y);
  expect(await dots()).toBe(6);
  await page.mouse.move(520, 300);
  expect(await dots()).toBe(5);
  await page.mouse.click(850, 200);
  await page.mouse.move(edge.x, edge.y);
  expect(await dots()).toBe(6);
  await page.mouse.move(520, 300);
  expect(await dots()).toBe(5);
  await page.keyboard.press('Escape');
  expect(await dots()).toBe(0);
});

test('Lines_When_approaching_notes_from_outside_then_both_edges_bind_before_crossing', async ({ page }) => {
  await open(page);
  await createNote(page, 330, 300, 'A');
  await createNote(page, 850, 300, 'B');
  const [a, b] = (await byType(page, 'note')).sort((p, q) => p.x - q.x);
  await page.mouse.click(1000, 670);
  await page.keyboard.press('l');
  const start = await toScreen(page, a.x + a.w, a.y + a.h / 4);
  const end = await toScreen(page, b.x, b.y + b.h / 4);
  await page.mouse.move(start.x + 15, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x - 15, end.y, { steps: 8 });
  await page.mouse.up();
  expect(await byType(page, 'line')).toMatchObject([{
    from: { id: a.id, ax: 1, ay: 0.25 }, to: { id: b.id, ax: 0, ay: 0.25 },
  }]);
});

test('Lines_When_approaching_retro_notes_then_dynamic_dot_tracks_the_edge_before_contact', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const width of [360, 768, 1280]) {
    await page.setViewportSize({ width, height: 780 });
    await open(page);
    await page.getByRole('button', { name: 'Retrospektive' }).click();
    await page.locator('[data-tool=line]').first().click();
    await page.locator('[aria-label=Linien] button').first().click();
    const note = (await byType(page, 'note')).sort((a, b) => a.x - b.x)[1];
    const edges = [[.25, 0, 0, -1], [1, .25, 1, 0], [.25, 1, 0, 1], [0, .25, -1, 0]];
    for (const [ax, ay, nx, ny] of edges) for (const offset of [14, 7, 0]) {
      const q = await toScreen(page, note.x + note.w * ax, note.y + note.h * ay);
      await page.mouse.move(q.x + nx * offset, q.y + ny * offset);
      const distance = await page.evaluate(({ x, y }) => {
        const { renderer } = window.tafel;
        const draw = renderer.overlayFn!;
        let nearest = Infinity;
        renderer.overlayFn = (g, cam) => {
          const circle = g.circle;
          g.circle = function (cx, cy, r) {
            if (r === 6) nearest = Math.min(nearest, Math.hypot(cx - x, cy - y));
            return circle.call(g, cx, cy, r);
          };
          try { draw(g, cam); } finally { g.circle = circle; }
        };
        try { renderer.renderNow(); } finally { renderer.overlayFn = draw; }
        return nearest;
      }, { x: q.x + nx * 14, y: q.y + ny * 14 });
      expect(distance).toBeLessThan(2);
    }
  }
});

test('Lines_When_clicking_inside_a_retro_edge_then_the_start_ring_stays_outside', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page);
  await page.getByRole('button', { name: 'Retrospektive' }).click();
  await page.locator('[data-tool=line]').first().click();
  await page.locator('[aria-label=Linien] button').first().click();
  const note = (await byType(page, 'note')).sort((a, b) => a.x - b.x)[1];
  const q = await toScreen(page, note.x + note.w / 4, note.y);
  await page.mouse.click(q.x, q.y + 6);
  for (const offset of [6, -80]) {
    await page.mouse.move(q.x, q.y + offset);
    const rings = await page.evaluate(() => {
      const { renderer } = window.tafel;
      const draw = renderer.overlayFn!;
      const points: number[][] = [];
      renderer.overlayFn = (g, cam) => {
        const circle = g.circle;
        g.circle = function (x, y, radius) {
          if (radius === 5) points.push([x, y]);
          return circle.call(g, x, y, radius);
        };
        try { draw(g, cam); } finally { g.circle = circle; }
      };
      try { renderer.renderNow(); } finally { renderer.overlayFn = draw; }
      return points;
    });
    expect(rings).toHaveLength(1);
    expect(rings[0][1]).toBeCloseTo(q.y - 14, 0);
  }
});

test('Lines_When_zoomed_out_then_quarter_edge_clicks_keep_both_anchors', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 360, height: 780 });
  await open(page);
  await page.getByRole('button', { name: 'Retrospektive' }).click();
  await page.locator('[data-tool=line]').first().click();
  await page.locator('[aria-label=Linien] button').first().click();
  const [a, b] = (await byType(page, 'note')).sort((p, q) => p.x - q.x);
  const from = await toScreen(page, a.x + a.w / 4, a.y);
  const to = await toScreen(page, b.x + b.w * .75, b.y);
  await page.mouse.click(from.x, from.y - 14);
  await page.mouse.click(to.x, to.y - 14);
  const [line] = await byType(page, 'line');
  expect(line).toMatchObject({
    from: { id: a.id, ax: expect.closeTo(.25, 1), ay: 0 },
    to: { id: b.id, ax: expect.closeTo(.75, 1), ay: 0 },
  });
});
