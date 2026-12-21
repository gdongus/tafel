import { expect, test, type Page } from '@playwright/test';
import { byType, lineEnds, mod, objects, open, toScreen, type Obj } from './helpers';

type End = { id?: string; x: number; y: number; ax?: number; ay?: number };
type LineObj = Obj & { from: End; to: End; style: string; waypoints?: number[]; ctrl?: number[]; label?: string; labelAt?: number[] };

/** Zwei Notizen nebeneinander (Alpha links, Beta rechts) und eine gebundene Linie. */
async function setupLine(page: Page, style: 'straight' | 'elbow' | 'curve'): Promise<{ a: string; b: string; line: string }> {
  return page.evaluate(st => {
    type T = { board: { create(o: object): string } };
    const t = (window as unknown as { tafel: T }).tafel;
    const note = (x: number, text: string) => t.board.create({ type: 'note', x, y: 100, w: 160, h: 120, color: 'yellow', text, fontSize: 16, align: 'center' });
    const a = note(100, 'Alpha');
    const b = note(420, 'Beta');
    const line = t.board.create({
      type: 'line', x: 0, y: 0, w: 0, h: 0, style: st, startCap: 'none', endCap: 'arrow', color: 'dark', width: 2,
      from: { id: a, x: 260, y: 160, ax: 1, ay: 0.5 }, to: { id: b, x: 420, y: 160, ax: 0, ay: 0.5 },
    });
    return { a, b, line };
  }, style);
}

async function getLine(page: Page, id: string): Promise<LineObj> {
  const l = (await objects(page)).find(o => o.id === id);
  if (!l) throw new Error(`Linie fehlt: ${id}`);
  return l as LineObj;
}

async function linePointsOf(page: Page, id: string): Promise<number[]> {
  return page.evaluate(lid => (window as unknown as { tafel: { linePoints(id: string): number[] } }).tafel.linePoints(lid), id);
}

async function dragScreen(page: Page, from: { x: number; y: number }, to: { x: number; y: number }): Promise<void> {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 6 });
  await page.mouse.move(to.x, to.y, { steps: 6 });
  await page.mouse.up();
}

async function selectLine(page: Page, id: string): Promise<void> {
  const pts = await linePointsOf(page, id);
  const mid = await toScreen(page, (pts[0] + pts[pts.length - 2]) / 2, (pts[1] + pts[pts.length - 1]) / 2);
  await page.mouse.click(mid.x, mid.y);
  await expect.poll(() => page.evaluate(lid => (window as unknown as { tafel: { app: { state: { selection: Set<string> } } } }).tafel.app.state.selection.has(lid), id)).toBe(true);
}

/** Segment schneidet das Innere des Rechtecks? (Berühren der Kante zählt nicht.) */
function segmentCrossesRect(p: number[], seg: number, r: { x: number; y: number; w: number; h: number }): boolean {
  const x0 = p[seg * 2], y0 = p[seg * 2 + 1], x1 = p[seg * 2 + 2], y1 = p[seg * 2 + 3];
  const eps = 0.5;
  const inX = Math.max(Math.min(x0, x1), r.x + eps) < Math.min(Math.max(x0, x1), r.x + r.w - eps);
  const inY = Math.max(Math.min(y0, y1), r.y + eps) < Math.min(Math.max(y0, y1), r.y + r.h - eps);
  return x0 === x1 ? x0 > r.x + eps && x0 < r.x + r.w - eps && inY
    : y0 > r.y + eps && y0 < r.y + r.h - eps && inX;
}

function expectOrthogonalNoCrossing(pts: number[], rects: Array<{ x: number; y: number; w: number; h: number }>): void {
  for (let s = 0; s + 3 < pts.length; s += 2) {
    expect(pts[s] === pts[s + 2] || pts[s + 1] === pts[s + 3], `Segment ${s / 2} ist nicht achsparallel`).toBe(true);
    for (const r of rects) expect(segmentCrossesRect(pts, s / 2, r), `Segment ${s / 2} kreuzt eine Notiz`).toBe(false);
  }
}

for (const style of ['straight', 'elbow'] as const) {
  test.describe(`Connectors_When_pulling_the_middle_of_a_${style}_line_down`, () => {
    test('then_a_movable_orthogonal_u_with_longer_legs_keeps_both_bindings', async ({ page }) => {
      await open(page);
      const { a, b, line } = await setupLine(page, style);
      const notes = await byType(page, 'note');
      await selectLine(page, line);
      const pts0 = await linePointsOf(page, line);
      const mid = await toScreen(page, (pts0[0] + pts0[pts0.length - 2]) / 2, (pts0[1] + pts0[pts0.length - 1]) / 2);
      await dragScreen(page, mid, { x: mid.x, y: mid.y + 130 });

      await expect.poll(async () => (await getLine(page, line)).waypoints?.length).toBe(4);
      const moved = await getLine(page, line);
      expect(moved.from.id).toBe(a);
      expect(moved.to.id).toBe(b);
      const pts = await linePointsOf(page, line);
      expectOrthogonalNoCrossing(pts, notes);
      expect(pts).toEqual([180, 226, 180, 290, 500, 290, 500, 226]);
      // Längere Beine: die Polylinie ist deutlich länger als die gerade Verbindung.
      let length = 0;
      for (let i = 0; i + 3 < pts.length; i += 2) length += Math.hypot(pts[i + 2] - pts[i], pts[i + 3] - pts[i + 1]);
      expect(length).toBeGreaterThan(400);
      expect(pts[3]).toBeGreaterThan(pts0[1] + 100);

      // Rueckgaengig macht die automatische Führung wiederher, Wiederholen stellt das U wieder her.
      await page.keyboard.press('Control+z');
      await expect.poll(async () => (await getLine(page, line)).waypoints).toBeUndefined();
      await page.keyboard.press('Control+Shift+z');
      await expect.poll(async () => (await getLine(page, line)).waypoints?.length).toBe(4);
    });
  });
}

test.describe('Connectors_When_dragging_segments_further', () => {
  test('then_the_u_moves_and_a_second_detour_adds_more_bends_without_crossing_notes', async ({ page }) => {
    await open(page);
    const { line } = await setupLine(page, 'straight');
    const notes = await byType(page, 'note');
    await selectLine(page, line);
    const pts0 = await linePointsOf(page, line);
    const mid = await toScreen(page, (pts0[0] + pts0[pts0.length - 2]) / 2, (pts0[1] + pts0[pts0.length - 1]) / 2);
    await dragScreen(page, mid, { x: mid.x, y: mid.y + 130 });
    await expect.poll(async () => (await getLine(page, line)).waypoints?.length).toBe(4);

    // Unterkante des U nach unten ziehen: beide Ecken wandern, die Schenkel werden laenger.
    const bottom = await toScreen(page, 340, 290);
    await dragScreen(page, bottom, { x: bottom.x, y: bottom.y + 50 });
    await expect.poll(async () => (await getLine(page, line)).waypoints?.[1]).toBeCloseTo(340, 0);
    expect((await getLine(page, line)).waypoints).toHaveLength(4);

    // Ersten Schenkel nach rechts ziehen: ein zweiter Umweg entsteht (vier Ecken).
    const leg = await toScreen(page, 180, 270);
    await dragScreen(page, leg, { x: leg.x + 60, y: leg.y });
    await expect.poll(async () => (await getLine(page, line)).waypoints?.length).toBe(8);
    expectOrthogonalNoCrossing(await linePointsOf(page, line), notes);
  });
});

test.describe('Connectors_When_dragging_the_midpoint_of_a_curve', () => {
  test('then_the_curve_is_reshaped_and_the_bindings_stay', async ({ page }) => {
    await open(page);
    const { a, b, line } = await setupLine(page, 'curve');
    await selectLine(page, line);
    const before = await linePointsOf(page, line);
    const midAt = (p: number[]) => ({ x: (p[0] + 3 * p[2] + 3 * p[4] + p[6]) / 8, y: (p[1] + 3 * p[3] + 3 * p[5] + p[7]) / 8 });
    const m0 = midAt(before);
    const s = await toScreen(page, m0.x, m0.y);
    await dragScreen(page, s, { x: s.x, y: s.y + 110 });

    await expect.poll(async () => (await getLine(page, line)).ctrl?.length).toBe(4);
    const moved = await getLine(page, line);
    expect(moved.from.id).toBe(a);
    expect(moved.to.id).toBe(b);
    const after = midAt(await linePointsOf(page, line));
    expect(after.y).toBeCloseTo(m0.y + 110, 0);
    expect(Math.abs(after.x - m0.x)).toBeLessThan(5);
  });
});

test.describe('Connectors_When_sliding_an_endpoint_along_the_edge', () => {
  test('then_it_stays_attached_and_a_deliberate_drop_on_another_note_reconnects', async ({ page }) => {
    await open(page);
    const { a, b, line } = await setupLine(page, 'straight');
    await selectLine(page, line);
    const endA = await toScreen(page, 266, 160);
    await dragScreen(page, endA, { x: endA.x, y: endA.y + 45 });

    await expect.poll(async () => (await getLine(page, line)).from.ay).toBeGreaterThan(0.7);
    const slid = await getLine(page, line);
    expect(slid.from.id).toBe(a);
    expect(slid.from.ax).toBeCloseTo(1, 1);
    expect(slid.from.ay).toBeLessThanOrEqual(1);

    const now = await lineEnds(page, line);
    const handle = await toScreen(page, now.a.x, now.a.y);
    const c = await page.evaluate(() => (window as unknown as { tafel: { board: { create(o: object): string } } }).tafel.board.create({
      type: 'note', x: 100, y: 340, w: 160, h: 120, color: 'blue', text: 'Gamma', fontSize: 16, align: 'center',
    }));
    await dragScreen(page, handle, await toScreen(page, 180, 400));
    await expect.poll(async () => (await getLine(page, line)).from.id).toBe(c);
    expect((await getLine(page, line)).to.id).toBe(b);
  });
});

test.describe('Connectors_When_double_clicking_a_line', () => {
  test('then_a_movable_label_can_be_added_moved_and_cleared', async ({ page }) => {
    await open(page);
    const { line } = await setupLine(page, 'straight');
    await selectLine(page, line);
    const mid = await toScreen(page, 340, 160);
    await page.mouse.dblclick(mid.x, mid.y);
    await expect.poll(async () => page.evaluate(() => (document.querySelector('.text-editor') as HTMLElement | null)?.style.display)).toBe('flex');
    await page.keyboard.type('Fluss');
    await page.keyboard.press('Escape');
    await expect.poll(async () => (await getLine(page, line)).label).toBe('Fluss');
    const labelled = await getLine(page, line);
    expect(labelled.labelAt).toHaveLength(2);

    // Beschriftung mit der Maus verschieben.
    const at = labelled.labelAt!;
    const from = await toScreen(page, at[0], at[1]);
    await dragScreen(page, from, { x: from.x + 70, y: from.y + 10 });
    await expect.poll(async () => Math.abs((await getLine(page, line)).labelAt![0] - at[0])).toBeGreaterThan(40);

    // Erneut doppelklicken und leeren: Die Linie bleibt, die Beschriftung verschwindet.
    const moved = await getLine(page, line);
    const pos = await toScreen(page, moved.labelAt![0], moved.labelAt![1]);
    await page.mouse.dblclick(pos.x, pos.y);
    await expect.poll(async () => page.evaluate(() => (document.querySelector('.text-editor') as HTMLElement | null)?.style.display)).toBe('flex');
    await page.keyboard.press('Control+a');
    await page.keyboard.press('Backspace');
    await page.keyboard.press('Escape');
    await expect.poll(async () => (await getLine(page, line)).label).toBeFalsy();
    expect((await getLine(page, line)).from.id).toBeTruthy();
  });
});

test.describe('Connectors_When_resetting_the_routing_from_the_context_menu', () => {
  test('then_the_line_returns_to_automatic_routing_and_keeps_its_bindings', async ({ page }) => {
    await open(page);
    const { a, b, line } = await setupLine(page, 'elbow');
    const automatic = await linePointsOf(page, line);
    await selectLine(page, line);
    const mid = await toScreen(page, 340, 160);
    await dragScreen(page, mid, { x: mid.x, y: mid.y + 120 });
    await expect.poll(async () => (await getLine(page, line)).waypoints?.length).toBe(4);

    const bottom = await toScreen(page, 340, 280);
    await page.mouse.click(bottom.x, bottom.y, { button: 'right' });
    await page.getByRole('menuitem', { name: 'Automatische Linienführung' }).click();
    await expect.poll(async () => (await getLine(page, line)).waypoints).toBeUndefined();
    const reset = await getLine(page, line);
    expect(await linePointsOf(page, line)).toEqual(automatic);
    expect(reset.from.id).toBe(a);
    expect(reset.to.id).toBe(b);
  });
});

test.describe('Connectors_When_a_bound_note_moves_after_manual_routing', () => {
  test('then_the_ends_follow_the_notes_and_the_bends_persist_after_reload', async ({ page }) => {
    await open(page, { local: false });
    const { b, line } = await setupLine(page, 'straight');
    await selectLine(page, line);
    const mid = await toScreen(page, 340, 160);
    await dragScreen(page, mid, { x: mid.x, y: mid.y + 130 });
    await expect.poll(async () => (await getLine(page, line)).waypoints?.length).toBe(4);
    const bends = (await getLine(page, line)).waypoints!;

    await page.evaluate(bid => {
      const t = (window as unknown as { tafel: { board: { update(id: string, p: object): void } } }).tafel;
      t.board.update(bid, { x: 470 });
    }, b);
    const ends = await lineEnds(page, line);
    expect(ends.b.x).toBeCloseTo(470 + 80, 0);
    expect((await getLine(page, line)).waypoints).toEqual(bends);
    await page.waitForTimeout(500);

    await page.reload();
    await page.waitForFunction(() => (window as unknown as { tafel?: unknown }).tafel);
    await expect.poll(async () => (await byType(page, 'line')).length).toBe(1);
    const reloaded = (await byType(page, 'line'))[0] as LineObj;
    expect(reloaded.waypoints).toEqual(bends);
    expect(reloaded.from.id).toBeTruthy();
    expect(reloaded.to.id).toBe(b);
  });
});

test('Connectors_When_swapping_sides_then_the_detour_stays_visibly_curved', async ({ page }) => {
  await open(page);
  const { b, line } = await setupLine(page, 'curve');
  const start = await toScreen(page, 500, 160);
  const end = await toScreen(page, 20, 400);
  await dragScreen(page, start, end);
  await expect.poll(async () => (await getLine(page, line)).to.id).toBe(b);
  expect((await getLine(page, line)).style).toBe('curve');
  const path = await linePointsOf(page, line);
  // A broad turn spans both axes. Tiny fillets on a rectangular path fail this check.
  let bend = 0;
  for (let i = 0; i + 7 < path.length; i += 6) {
    bend = Math.max(bend, Math.min(Math.abs(path[i + 6] - path[i]), Math.abs(path[i + 7] - path[i + 1])));
  }
  expect(bend).toBeGreaterThan(24);
});

test('Connectors_When_bending_with_minor_sideways_drift_then_the_arc_is_symmetric', async ({page}) => {
  await open(page);
  const {line} = await setupLine(page, 'curve');
  await selectLine(page, line);
  const p = await linePointsOf(page, line);
  const mid = await toScreen(page, (p[0] + p[6]) / 2, p[1]);
  await dragScreen(page, mid, {x: mid.x + 5, y: mid.y + 100});
  await expect.poll(async () => (await getLine(page, line)).ctrl?.length).toBe(4);
  const after = await linePointsOf(page, line);
  expect(after[2] + after[4]).toBeCloseTo(p[0] + p[6]);
  expect(after[3]).toBeCloseTo(after[5]);
  expect(after[2]).toBeLessThan(after[4]);
  expect(await page.evaluate(() => {
    const canvas = window.tafel.renderer.app.canvas;
    return canvas.width / canvas.clientWidth;
  })).toBeGreaterThan(1);
});

test.describe('Connectors_When_using_a_high_density_phone_screen', () => {
  test.use({ viewport: { width: 420, height: 800 }, deviceScaleFactor: 3 });

  test('then_thin_lines_render_at_native_density_while_the_board_has_connectors', async ({ page }) => {
    await open(page);
    const density = () => page.evaluate(() => {
      const canvas = window.tafel.renderer.app.canvas;
      return canvas.width / canvas.clientWidth;
    });
    const { line } = await setupLine(page, 'curve');
    await expect.poll(density).toBe(3);
    await page.evaluate(id => window.tafel.board.remove([id]), line);
    await expect.poll(density).toBe(2);
  });
});

type Rect160 = { x: number; y: number; w: number; h: number };

/** Samplet Linien- und kubische Kurvensegmente dicht ab und prüft das Innere beider Notizen. */
function pathCrossesNotes(pts: number[], rects: Rect160[], curve: boolean): boolean {
  const inside = (x: number, y: number) => rects.some(r => x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h);
  if (curve) {
    for (let j = 0; j + 7 < pts.length; j += 6) {
      for (let s = 0; s <= 40; s++) {
        const t = s / 40, u = 1 - t;
        const x = u ** 3 * pts[j] + 3 * u * u * t * pts[j + 2] + 3 * u * t * t * pts[j + 4] + t ** 3 * pts[j + 6];
        const y = u ** 3 * pts[j + 1] + 3 * u * u * t * pts[j + 3] + 3 * u * t * t * pts[j + 5] + t ** 3 * pts[j + 7];
        if (inside(x, y)) return true;
      }
    }
    return false;
  }
  for (let i = 2; i < pts.length; i += 2) for (let s = 0; s <= 40; s++) {
    const t = s / 40;
    if (inside(pts[i - 2] + t * (pts[i] - pts[i - 2]), pts[i - 1] + t * (pts[i + 1] - pts[i - 1]))) return true;
  }
  return false;
}

for (const style of ['straight', 'elbow', 'curve'] as const) {
  test(`Connectors_When_two_notes_touch_then_a_${style}_line_docks_on_both_bottoms_and_restores_its_pins`, async ({ page }) => {
    await open(page);
    const { b, line } = await page.evaluate(st => {
      const { board } = window.tafel;
      const note = (x: number, y: number) => board.create({ type: 'note', x, y, w: 160, h: 160, color: 'yellow', text: '', fontSize: 16, align: 'center' });
      const a = note(100, 100), bb = note(260, 132);
      const id = board.create({
        type: 'line', x: 0, y: 0, w: 0, h: 0, style: st, startCap: 'none', endCap: 'arrow', color: 'dark', width: 2,
        from: { id: a, x: 260, y: 180, ax: 1, ay: .5 }, to: { id: bb, x: 340, y: 292, ax: .5, ay: 1 },
      });
      return { b: bb, line: id };
    }, style);
    const rects = [{ x: 100, y: 100, w: 160, h: 160 }, { x: 260, y: 132, w: 160, h: 160 }];
    const pts = await linePointsOf(page, line);
    expect(pts.slice(0, 2)).toEqual([180, 266]);
    expect(pts.slice(-2)).toEqual([340, 298]);
    expect(pathCrossesNotes(pts, rects, style === 'curve')).toBe(false);

    const stored = await getLine(page, line);
    expect(stored.style).toBe(style);
    expect(stored.from).toMatchObject({ ax: 1, ay: .5 });
    expect(stored.to).toMatchObject({ ax: .5, ay: 1 });

    await page.evaluate(bid => window.tafel.board.update(bid, { x: 420 }), b);
    const apart = await linePointsOf(page, line);
    expect(apart.slice(0, 2)).toEqual([266, 180]);
    expect(apart.slice(-2)).toEqual([500, 298]);
    expect(pathCrossesNotes(apart, [{ ...rects[0] }, { x: 420, y: 132, w: 160, h: 160 }], style === 'curve')).toBe(false);
  });
}

test('Connectors_When_a_manual_elbow_is_blocked_then_its_bends_survive_until_the_notes_separate', async ({ page }) => {
  await open(page);
  const { b, line } = await page.evaluate(() => {
    const { board } = window.tafel;
    const note = (x: number, y: number) => board.create({ type: 'note', x, y, w: 160, h: 160, color: 'yellow', text: '', fontSize: 16, align: 'center' });
    const a = note(100, 100), bb = note(260, 132);
    const id = board.create({
      type: 'line', x: 0, y: 0, w: 0, h: 0, style: 'elbow', startCap: 'none', endCap: 'arrow', color: 'dark', width: 2,
      from: { id: a, x: 260, y: 180, ax: 1, ay: .5 }, to: { id: bb, x: 340, y: 292, ax: .5, ay: 1 }, waypoints: [266, 320, 500, 320],
    });
    return { b: bb, line: id };
  });
  expect(await linePointsOf(page, line)).toEqual([180, 266, 266, 320, 500, 320, 340, 298]);
  await page.evaluate(bid => window.tafel.board.update(bid, { x: 420 }), b);
  expect(await linePointsOf(page, line)).toEqual([266, 180, 266, 320, 500, 320, 500, 298]);
  expect((await getLine(page, line)).waypoints).toEqual([266, 320, 500, 320]);
});

test('Connectors_When_dropping_on_a_note_body_then_the_new_line_uses_auto_attachment_and_edge_drops_stay_explicit', async ({ page }) => {
  await open(page);
  const ids = await page.evaluate(() => {
    const { app, board } = window.tafel;
    app.setCam({ x: 0, y: 0, z: 1 });
    const note = (x: number) => board.create({ type: 'note', x, y: 100, w: 160, h: 160, color: 'yellow', text: '', fontSize: 16, align: 'center' });
    return [note(100), note(420)];
  });
  await page.keyboard.press('l');
  await page.mouse.click(180, 180);
  await page.mouse.click(470, 130);
  const [body] = await byType(page, 'line');
  expect(body.from).toMatchObject({ id: ids[0], ax: .5, ay: .5 });
  expect(body.to).toMatchObject({ id: ids[1], ax: .5, ay: .5 });

  await page.mouse.click(1000, 670);
  await page.keyboard.press('l');
  await page.mouse.click(180, 180);
  await page.mouse.click(422, 140);
  const edge = (await byType(page, 'line')).find(l => l.id !== body.id)!;
  expect(edge.to).toMatchObject({ id: ids[1], ax: 0, ay: .25 });
});

test('Connectors_When_a_shallow_curve_enters_the_bottom_of_a_note_then_the_shaft_clears_the_arrow_wings', async ({ page }) => {
  await open(page);
  const id = await page.evaluate(() => {
    const { board } = window.tafel;
    const note = (x: number, y: number) => board.create({ type: 'note', x, y, w: 160, h: 160, color: 'yellow', text: '', fontSize: 16, align: 'center' });
    return board.create({
      type: 'line', x: 0, y: 0, w: 0, h: 0, style: 'curve', startCap: 'none', endCap: 'arrow', color: 'dark', width: 3,
      from: { id: note(434, 228), x: 434, y: 308, ax: 0, ay: .5 },
      to: { id: note(100, 100), x: 180, y: 260, ax: .5, ay: 1 },
    });
  });
  const path = await linePointsOf(page, id);
  expect(path.slice(-8)).toEqual([180, 282, 180, 282, 180, 266, 180, 266]);
});

test('Connectors_When_dragging_an_elbow_back_to_its_origin_then_no_offset_segment_remains', async ({ page }) => {
  await open(page);
  const { line } = await setupLine(page, 'elbow');
  await selectLine(page, line);
  const original = await linePointsOf(page, line);
  const mid = await toScreen(page, 340, 160);
  await page.mouse.move(mid.x, mid.y);
  await page.mouse.down();
  await page.mouse.move(mid.x, mid.y + 130);
  await expect.poll(() => linePointsOf(page, line)).toEqual([180, 226, 180, 290, 500, 290, 500, 226]);
  await page.mouse.move(mid.x, mid.y);
  await page.mouse.up();
  expect(await linePointsOf(page, line)).toEqual(original);
  expect((await getLine(page, line)).waypoints).toBeUndefined();
});

test('Connectors_When_moving_a_bound_note_at_fractional_zoom_then_the_long_leg_stays_in_one_lane', async ({ page }) => {
  await open(page);
  const { a, b, line } = await setupLine(page, 'elbow');
  const positions = await page.evaluate(({ a, b, line }) => {
    const { board, app } = window.tafel;
    app.setCam({ x: 0, y: 0, z: .73 });
    board.update(a, { x: 100.6123, y: 160.091 });
    return Array.from({ length: 200 }, (_, i) => {
      board.update(b, { x: 680 - i / .73, y: 360 + i / .73 });
      return window.tafel.linePoints(line)![2];
    });
  }, { a, b, line });
  expect(Math.max(...positions) - Math.min(...positions)).toBeLessThan(.01);
});

test('Connectors_When_deselecting_after_a_segment_drag_then_the_hover_never_draws_the_old_elbow', async ({ page }) => {
  await open(page);
  const { b, line } = await setupLine(page, 'elbow');
  await page.evaluate(id => {
    window.tafel.app.setCam({ x: 0, y: 0, z: 1 });
    window.tafel.board.update(id, { x: 680, y: 360 });
  }, b);
  const x = (await linePointsOf(page, line))[2];
  await page.mouse.click(x, 300);
  await dragScreen(page, { x, y: 300 }, { x: 440, y: 300 });
  await page.keyboard.press('Escape');
  expect((await linePointsOf(page, line))[2]).toBe(440);
  // Inspect the actual overlay, since the stored waypoints alone can be correct.
  const strokes = await page.evaluate(() => {
    const { renderer } = window.tafel;
    const draw = renderer.overlayFn!;
    const xs: number[] = [];
    renderer.overlayFn = (g, cam) => {
      const lineTo = g.lineTo;
      g.lineTo = function(x, y) {
        xs.push(x);
        return lineTo.call(this, x, y);
      };
      try { draw(g, cam); } finally { g.lineTo = lineTo; }
    };
    try { renderer.renderNow(); } finally { renderer.overlayFn = draw; }
    return xs;
  });
  expect(strokes).not.toContain(x);
  expect(strokes).toContain(440);
});

test('Connectors_When_a_thick_elbow_approaches_a_nearly_aligned_note_then_the_bend_clears_the_arrowhead', async ({ page }) => {
  await open(page);
  const line = await page.evaluate(() => {
    const { board } = window.tafel;
    const note = (x: number, y: number) => board.create({ type: 'note', x, y, w: 128, h: 128, color: 'teal', text: '', fontSize: 16, align: 'center' });
    return board.create({
      type: 'line', x: 0, y: 0, w: 0, h: 0, style: 'elbow', startCap: 'none', endCap: 'arrow', color: 'dark', width: 8,
      from: { id: note(180, 388), x: 244, y: 388, ax: .5, ay: 0 },
      to: { id: note(100, 100), x: 228, y: 164, ax: 1, ay: .5 },
    });
  });
  const path = await linePointsOf(page, line);
  expect(path.slice(-2)).toEqual([234, 164]);
  expect(path.at(-3)).toBe(164);
  expect(path.at(-4)! - 234).toBeGreaterThan(32);
  expectOrthogonalNoCrossing(path, await byType(page, 'note'));
  await page.evaluate(id => window.tafel.board.update(id, { startCap: 'arrow', endCap: 'none' }), line);
  expect(await linePointsOf(page, line)).toEqual(path);
});

test('Connectors_When_a_sticker_snaps_flush_with_a_rectangle_then_the_line_stays_visible_and_returns', async ({ page }) => {
  await open(page);
  const ids = await page.evaluate(() => {
    const { board, app } = window.tafel;
    app.setCam({ x: 0, y: 0, z: 1 });
    const rect = board.create({ type: 'shape', kind: 'rect', x: 200, y: 150, w: 200, h: 120, text: '', fontSize: 0, fill: 'white', stroke: 'dark', strokeWidth: 1 });
    const stamp = board.create({ type: 'stamp', x: 560, y: 178, w: 64, h: 64, emoji: '⭐' });
    return { rect, stamp };
  });
  await page.keyboard.press('l');
  await dragScreen(page, { x: 300, y: 210 }, { x: 592, y: 210 });
  await expect.poll(async () => (await byType(page, 'line')).length).toBe(1);
  const [line] = await byType(page, 'line');
  const lengthOf = (pts: number[]) => {
    let length = 0;
    for (let i = 0; i + 3 < pts.length; i += 2) length += Math.hypot(pts[i + 2] - pts[i], pts[i + 3] - pts[i + 1]);
    return length;
  };
  const original = await linePointsOf(page, line.id);
  expect(lengthOf(original)).toBeGreaterThan(100);

  await dragScreen(page, { x: 592, y: 210 }, { x: 368, y: 210 });
  await expect.poll(async () => (await objects(page)).find(o => o.id === ids.stamp)?.x).toBe(336);
  expect(lengthOf(await linePointsOf(page, line.id))).toBeGreaterThanOrEqual(12);

  await dragScreen(page, { x: 368, y: 210 }, { x: 592, y: 210 });
  await expect.poll(async () => (await objects(page)).find(o => o.id === ids.stamp)?.x).toBe(560);
  expect(await linePointsOf(page, line.id)).toEqual(original);
});

for (const way of ['duplicating', 'pasting'] as const) {
  test(`Connectors_When_${way}_only_a_bound_line_then_the_copy_is_free_and_does_not_hide_on_the_original`, async ({ page }) => {
    await open(page);
    const id = await page.evaluate(() => {
      const { board, app } = window.tafel;
      const note = { type: 'note', y: 200, w: 128, h: 128, color: 'yellow', text: '', fontSize: 0, align: 'left', author: '' };
      const a = board.create({ ...note, x: 200 }), b = board.create({ ...note, x: 600 });
      const line = board.create({ type: 'line', x: 0, y: 0, w: 0, h: 0, style: 'straight', startCap: 'none', endCap: 'arrow', color: 'dark', width: 2,
        from: { id: a, x: 0, y: 0, ax: 1, ay: .5 }, to: { id: b, x: 0, y: 0, ax: 0, ay: .5 } });
      app.state.select([line]);
      return line;
    });
    const before = await lineEnds(page, id);
    if (way === 'duplicating') await page.keyboard.press(`${mod}+d`);
    else {
      await page.keyboard.press(`${mod}+c`);
      await page.mouse.move(700, 600);
      await page.keyboard.press(`${mod}+v`);
    }
    await expect.poll(async () => (await byType(page, 'line')).length).toBe(2);
    const copy = (await byType(page, 'line')).find(l => l.id !== id)!;
    const after = await lineEnds(page, copy.id);
    expect((copy.from as { id?: string }).id).toBeUndefined();
    expect((copy.to as { id?: string }).id).toBeUndefined();
    expect(after.b.x - after.a.x).toBeCloseTo(before.b.x - before.a.x);
    if (way === 'duplicating') expect(after.a).toEqual({ x: before.a.x + 24, y: before.a.y + 24 });
    else {
      const middle = await toScreen(page, (after.a.x + after.b.x) / 2, (after.a.y + after.b.y) / 2);
      expect(middle.x).toBeCloseTo(700, 0);
      expect(middle.y).toBeCloseTo(600, 0);
    }
  });
}

test('Connectors_When_pasting_a_moved_connector_without_its_other_object_then_the_open_end_keeps_its_place', async ({ page }) => {
  await open(page);
  const { a, b, line } = await setupLine(page, 'straight');
  await page.evaluate(([a, b, line]) => {
    const { board, app } = window.tafel;
    // Bound ends store the coordinates of the moment they were attached.
    board.update(b, { x: 700, y: 300 });
    app.state.select([a, line]);
  }, [a, b, line]);
  const before = await lineEnds(page, line);
  await page.keyboard.press(`${mod}+c`);
  await page.evaluate(ids => window.tafel.board.remove(ids), [a, b, line]);
  await page.mouse.move(700, 600);
  await page.keyboard.press(`${mod}+v`);
  await expect.poll(async () => (await byType(page, 'line')).length).toBe(1);
  const [copy] = await byType(page, 'line') as LineObj[];
  const after = await lineEnds(page, copy.id);
  expect(copy.to.id).toBeUndefined();
  expect(copy.from.id).toBe((await byType(page, 'note'))[0].id);
  expect(after.b.x - after.a.x).toBeCloseTo(before.b.x - before.a.x);
  expect(after.b.y - after.a.y).toBeCloseTo(before.b.y - before.a.y);
});
