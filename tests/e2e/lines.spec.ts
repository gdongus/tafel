import { expect, test, type Page } from '@playwright/test';
import { byType, drag, lineEnds, objects, open, toScreen } from './helpers';

type End = { id?: string; x: number; y: number; ax?: number; ay?: number };
type LineObj = Obj & { from: End; to: End; style: string; label?: string; labelAt?: number[]; labelOn?: number[] };
type AnyObj = Obj & { text?: string; align?: string };

async function shot(page: Page, name: string): Promise<void> {
  const dir = process.env.TAFEL_SHOTS;
  if (dir) await page.screenshot({ path: `${dir}/${name}.png` });
}

/** Rendered label centre (the Pixi text of the line node). */
async function labelPos(page: Page, id: string): Promise<{ x: number; y: number }> {
  return page.evaluate(lid => {
    const node = (window as unknown as { tafel: { renderer: { nodes: Map<string, { text?: { position: { x: number; y: number } } }> } } })
      .tafel.renderer.nodes.get(lid);
    return { x: node?.text?.position.x ?? -1, y: node?.text?.position.y ?? -1 };
  }, id);
}

/** Width a canvas measures for a text at the board font. */
async function measured(page: Page, text: string, size: number, bold = false): Promise<number> {
  return page.evaluate(([t, s, b]) => {
    const c = document.createElement('canvas').getContext('2d')!;
    const fam = (window as unknown as { tafel: { app: { theme: { font(n: string): string } } } }).tafel.app.theme.font('--font-ui');
    c.font = `${b ? 700 : 400} ${s}px ${fam}`;
    return c.measureText(t).width;
  }, [text, size, bold] as const);
}

async function setupNotes(page: Page): Promise<{ a: string; b: string }> {
  return page.evaluate(() => {
    const t = (window as unknown as { tafel: { board: { create(o: object): string }; app: { setCam(c: object): void } } }).tafel;
    t.app.setCam({ x: 0, y: 0, z: 1 });
    const note = (x: number, text: string) => t.board.create({
      type: 'note', x, y: 100, w: 160, h: 120, color: 'yellow', text, fontSize: 16, align: 'center',
    });
    return { a: note(100, 'Alpha'), b: note(420, 'Beta') };
  });
}

async function getLine(page: Page, id: string): Promise<LineObj> {
  const l = (await objects(page)).find(o => o.id === id);
  if (!l) throw new Error(`line ${id} missing`);
  return l as LineObj;
}

test.describe('Lines_When_a_labelled_connector_end_object_moves', () => {
  test('then_the_label_stays_at_its_fraction_of_the_line', async ({ page }) => {
    await open(page);
    await setupNotes(page);
    const line = await page.evaluate(() => {
      const notes = window.tafel.board.all().filter(o => o.type === 'note').sort((p, q) => p.x - q.x);
      return window.tafel.board.create({
        type: 'line', x: 0, y: 0, w: 0, h: 0, style: 'straight', startCap: 'none', endCap: 'arrow', color: 'dark', width: 2,
        from: { id: notes[0].id, x: 260, y: 160, ax: 1, ay: 0.5 }, to: { id: notes[1].id, x: 420, y: 160, ax: 0, ay: 0.5 },
        label: 'Fluss',
      });
    });
    await expect.poll(async () => (await getLine(page, line)).labelOn?.length).toBe(3);
    const before = await labelPos(page, line);
    expect(before.x).toBeCloseTo(340, 0);
    expect(before.y).toBeCloseTo(160, 0);

    const beta = (await byType(page, 'note')).sort((p, q) => p.x - q.x)[1];
    const c = await toScreen(page, beta.x + beta.w / 2, beta.y + beta.h / 2);
    await drag(page, c, { x: c.x, y: c.y + 200 });

    await expect.poll(async () => Math.abs((await labelPos(page, line)).y - 260)).toBeLessThan(2);
    const moved = await labelPos(page, line);
    expect(moved.x).toBeCloseTo(340, 0);
    await shot(page, 'label-moved');

    // Undo brings the object and the label back together.
    await page.keyboard.press('Control+z');
    await expect.poll(async () => (await labelPos(page, line)).y).toBeCloseTo(160, 0);
  });

  test('then_the_label_also_follows_on_a_second_page', async ({ context }) => {
    const hash = '#b=lineslabel1&k=secretkey999';
    const a = await context.newPage();
    const b = await context.newPage();
    await open(a, { hash });
    await setupNotes(a);
    const line = await a.evaluate(() => {
      const notes = window.tafel.board.all().filter(o => o.type === 'note').sort((p, q) => p.x - q.x);
      return window.tafel.board.create({
        type: 'line', x: 0, y: 0, w: 0, h: 0, style: 'straight', startCap: 'none', endCap: 'arrow', color: 'dark', width: 2,
        from: { id: notes[0].id, x: 260, y: 160, ax: 1, ay: 0.5 }, to: { id: notes[1].id, x: 420, y: 160, ax: 0, ay: 0.5 },
        label: 'Fluss', labelAt: [340, 130],
      });
    });
    await open(b, { hash });
    await expect.poll(async () => (await byType(b, 'line')).length, { timeout: 10_000 }).toBe(1);
    await a.evaluate(() => {
      const notes = window.tafel.board.all().filter(o => o.type === 'note').sort((p, q) => p.x - q.x);
      window.tafel.board.update(notes[1].id, { y: 300 });
    });
    await expect.poll(async () => Math.abs((await labelPos(b, line)).y - 230)).toBeLessThan(3);
    expect((await getLine(b, line)).labelOn).toHaveLength(3);
  });
});

test.describe('Lines_When_creating_parallel_connectors', () => {
  test('then_the_second_and_third_shift_alternately_and_the_first_stays', async ({ page }) => {
    await open(page);
    await setupNotes(page);
    const ca = await toScreen(page, 180, 160);
    const cb = await toScreen(page, 500, 160);
    await page.keyboard.press('l');
    await page.mouse.click(ca.x, ca.y);
    await page.mouse.click(cb.x, cb.y);
    await expect(page.locator('[data-tool="select"]')).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('l');
    await page.mouse.click(ca.x, ca.y);
    await page.mouse.click(cb.x, cb.y);
    await page.keyboard.press('l');
    await page.mouse.click(cb.x, cb.y);
    await page.mouse.click(ca.x, ca.y);

    await expect.poll(async () => (await byType(page, 'line')).length).toBe(3);
    const lines = (await byType(page, 'line')) as LineObj[];
    const ends = await Promise.all(lines.map(l => lineEnds(page, l.id)));
    // First stays centred; the others shift by +16 / -16 at both ends.
    const ys = ends.map(e => [Math.round(e.a.y), Math.round(e.b.y)]).sort((p, q) => p[0] - q[0]);
    expect(ys).toEqual([[144, 144], [160, 160], [176, 176]]);
    await shot(page, 'parallel');
  });

  test('then_a_deliberate_pin_ten_or_more_units_away_is_not_shifted', async ({ page }) => {
    await open(page);
    const { a, b } = await setupNotes(page);
    const ids = await page.evaluate(([x, y]) => {
      const { board } = window.tafel;
      const mk = (fy: number) => board.create({
        type: 'line', x: 0, y: 0, w: 0, h: 0, style: 'straight', startCap: 'none', endCap: 'arrow', color: 'dark', width: 2,
        from: { id: x, x: 260, y: 160, ax: 1, ay: fy }, to: { id: y, x: 420, y: 160, ax: 0, ay: 0.5 },
      });
      return [mk(0.5), mk(0.75)];
    }, [a, b] as const);
    expect(await lineEnds(page, ids[1])).toEqual({ a: { x: 266, y: 190 }, b: { x: 414, y: 160 } });
  });

  test('then_reattaching_an_endpoint_onto_the_same_pair_shifts_it', async ({ page }) => {
    await open(page);
    const { a, b } = await setupNotes(page);
    const ids = await page.evaluate(([x, y]) => {
      const { board, app } = window.tafel;
      app.setCam({ x: 0, y: 0, z: 1 });
      const c = board.create({ type: 'note', x: 420, y: 340, w: 160, h: 120, color: 'blue', text: 'Gamma', fontSize: 16, align: 'center' });
      const mk = (toId: string, tay: number) => board.create({
        type: 'line', x: 0, y: 0, w: 0, h: 0, style: 'straight', startCap: 'none', endCap: 'arrow', color: 'dark', width: 2,
        from: { id: x, x: 260, y: 160, ax: 1, ay: 0.5 }, to: { id: toId, x: 420, y: 160, ax: 0, ay: tay },
      });
      const first = mk(y, 0.5);
      const second = mk(c, 0.5);
      app.state.select([second]);
      return [first, second, c];
    }, [a, b] as const);
    const [, second] = ids;
    const end = await lineEnds(page, second);
    const handle = await toScreen(page, end.b.x, end.b.y);
    const target = await toScreen(page, 500, 160);
    await drag(page, handle, target);
    await expect.poll(async () => {
      const e = await lineEnds(page, second);
      return Math.round(e.b.y);
    }).toBe(176);
    expect(Math.round((await lineEnds(page, second)).a.y)).toBe(176);
    expect((await getLine(page, second)).to.id).toBe(b);
  });
});

test.describe('Lines_When_docking_on_short_text', () => {
  async function setupText(page: Page, align: string, text = 'Hi') {
    return page.evaluate(([al, tx]) => {
      const t = (window as unknown as { tafel: { board: { create(o: object): string }; app: { setCam(c: object): void } } }).tafel;
      t.app.setCam({ x: 0, y: 0, z: 1 });
      const text = t.board.create({
        type: 'text', x: 100, y: 100, w: 260, h: 29, text: tx, fontSize: 22, bold: false, color: 'dark', align: al,
      });
      const note = t.board.create({
        type: 'note', x: 500, y: 80, w: 160, h: 120, color: 'yellow', text: 'Ziel', fontSize: 16, align: 'center',
      });
      const line = t.board.create({
        type: 'line', x: 0, y: 0, w: 0, h: 0, style: 'straight', startCap: 'none', endCap: 'arrow', color: 'dark', width: 2,
        from: { id: text, x: 0, y: 0, ax: 0.5, ay: 0.5 }, to: { id: note, x: 0, y: 0, ax: 0.5, ay: 0.5 },
      });
      return { text, note, line };
    }, [align, text] as const);
  }

  test('then_left_aligned_text_docks_at_the_visible_right_edge', async ({ page }) => {
    await open(page);
    const { line } = await setupText(page, 'left');
    const w = await measured(page, 'Hi', 22);
    await expect.poll(async () => (await lineEnds(page, line)).a.x).toBeCloseTo(100 + w + 4 + 6, 0);
    const e = await lineEnds(page, line);
    expect(e.a.y).toBeCloseTo(114.5, 0);
    expect(e.a.x).toBeLessThan(200);
    await shot(page, 'text-dock-left');
  });

  test('then_right_aligned_text_docks_at_the_visible_left_edge', async ({ page }) => {
    await open(page);
    await setupText(page, 'right');
    const w = await measured(page, 'Hi', 22);
    // A connector arriving from a note on the left docks at the text's left edge,
    // which for right-aligned text sits far inside the box.
    const rev = await page.evaluate(() => {
      const { board } = window.tafel;
      const text = board.all().find(o => o.type === 'text')!;
      const left = board.create({
        type: 'note', x: -260, y: 80, w: 160, h: 120, color: 'blue', text: 'Links', fontSize: 16, align: 'center',
      });
      return board.create({
        type: 'line', x: 0, y: 0, w: 0, h: 0, style: 'straight', startCap: 'none', endCap: 'arrow', color: 'dark', width: 2,
        from: { id: left, x: 0, y: 0, ax: 0.5, ay: 0.5 }, to: { id: text.id, x: 0, y: 0, ax: 0.5, ay: 0.5 },
      });
    });
    await expect.poll(async () => (await lineEnds(page, rev)).b.x).toBeCloseTo(350 - w, 0);
    await shot(page, 'text-dock-right');
  });

  test('then_typing_and_font_size_moves_the_dock_with_the_glyphs', async ({ page }) => {
    await open(page);
    const { text, line } = await setupText(page, 'left');
    const before = (await lineEnds(page, line)).a.x;
    const drawnX = () => page.evaluate(id => {
      const renderer = window.tafel.renderer as unknown as { nodes: Map<string, { c: { children: Array<{ getLocalBounds(): { x: number } }> } }> };
      return renderer.nodes.get(id)!.c.children[0].getLocalBounds().x;
    }, line);
    const initialDrawn = await drawnX();
    await page.evaluate(id => window.tafel.app.startEdit(id), text);
    await page.keyboard.type(' und etwas mehr Text');
    await page.keyboard.press('Escape');
    await expect.poll(async () => (await lineEnds(page, line)).a.x).toBeGreaterThan(before + 60);
    await expect.poll(drawnX).toBeGreaterThan(initialDrawn + 60);
    await page.evaluate(id => window.tafel.board.update(id, { fontSize: 40 }), text);
    await expect.poll(async () => (await lineEnds(page, line)).a.x).toBeGreaterThan(before + 150);
    const [o] = (await byType(page, 'text')) as AnyObj[];
    expect(o.w).toBe(260);
  });

  test('then_empty_text_falls_back_to_the_box', async ({ page }) => {
    await open(page);
    const { line } = await setupText(page, 'left', '');
    await expect.poll(async () => (await lineEnds(page, line)).a.x).toBe(366);
  });

  test('then_the_connection_dot_sits_at_the_visible_edge', async ({ page }) => {
    await open(page);
    await setupText(page, 'left');
    const w = await measured(page, 'Hi', 22);
    const dot = { x: 100 + w + 4 + 14, y: 114.5 };
    await page.keyboard.press('l');
    await page.mouse.move(dot.x, dot.y);
    const distance = await page.evaluate(({ x, y }) => {
      const { renderer } = window.tafel;
      const draw = renderer.overlayFn!;
      let nearest = Infinity;
      renderer.overlayFn = (g, cam) => {
        const circle = g.circle;
        g.circle = function (cx: number, cy: number, r: number) {
          if (r === 6) nearest = Math.min(nearest, Math.hypot(cx - x, cy - y));
          return circle.call(g, cx, cy, r);
        };
        try { draw(g, cam); } finally { g.circle = circle; }
      };
      try { renderer.renderNow(); } finally { renderer.overlayFn = draw; }
      return nearest;
    }, dot);
    expect(distance).toBeLessThan(2);
  });
});

test('LabelOn_When_undoing_a_routing_reset_then_the_label_returns_to_its_place', async ({ page }) => {
  await open(page);
  const pos = () => page.evaluate(() => {
    const t = (window as unknown as { tafel: any }).tafel;
    return t.board.all().find((o: any) => o.type === 'line').labelOn;
  });
  await page.evaluate(() => {
    const t = (window as unknown as { tafel: any }).tafel;
    const note = (x: number) => t.board.create({ type: 'note', x, y: 0, w: 100, h: 100, color: 'yellow', text: '', fontSize: 0, align: 'center' });
    const a = note(0), b = note(400);
    const id = t.board.create({ type: 'line', x: 0, y: 0, w: 0, h: 0, from: { id: a, x: 0, y: 0, ax: 1, ay: .5 }, to: { id: b, x: 0, y: 0, ax: 0, ay: .5 },
      style: 'elbow', startCap: 'none', endCap: 'arrow', color: 'dark', width: 2, label: 'Text', labelAt: [150, 200], waypoints: [150, 50, 150, 200, 350, 200, 350, 50] });
    t.app.state.select([id]);
    t.board.undo.clear();
  });
  const before = await pos();
  await page.keyboard.press('Control+k');
  await page.keyboard.type('Linienführung');
  await page.locator('.palette [role="option"]').filter({ hasText: /Linienführung automatisch/ }).first().click();
  await expect.poll(pos).not.toEqual(before);
  await page.keyboard.press('Control+z');
  await expect.poll(pos).toEqual(before);
});
