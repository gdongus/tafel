import { expect, test, type Page } from '@playwright/test';
import { mod, objects, open, toScreen, type Obj } from './helpers';

type End = { id?: string; x: number; y: number; ax?: number; ay?: number };
type LineObj = Obj & {
  from: End; to: End; style: string; startCap: string; endCap: string;
  waypoints?: number[]; ctrl?: number[];
};

/** Gebundene Kurve mit festen Steuerpunkten zwischen zwei Notizen auf der Reihe y. */
async function setupCurve(
  page: Page, y: number, startCap: string, endCap: string,
): Promise<{ a: string; b: string; line: string }> {
  return page.evaluate(([yy, sc, ec]) => {
    const t = window.tafel;
    // Keep both rows and their handles in view, including on narrow screens.
    t.app.setCam({ x: innerWidth / 2 - 340, y: 180, z: 1 });
    const note = (x: number, text: string) =>
      t.board.create({ type: 'note', x, y: yy - 60, w: 160, h: 120, color: 'yellow', text, fontSize: 16, align: 'center' });
    const a = note(100, 'Alpha');
    const b = note(420, 'Beta');
    const line = t.board.create({
      type: 'line', x: 0, y: 0, w: 0, h: 0, style: 'curve', startCap: sc, endCap: ec, color: 'dark', width: 2,
      from: { id: a, x: 260, y: yy, ax: 1, ay: 0.5 }, to: { id: b, x: 420, y: yy, ax: 0, ay: 0.5 },
      ctrl: [310, yy - 100, 370, yy - 100],
    });
    return { a, b, line };
  }, [y, startCap, endCap] as const);
}

async function getLine(page: Page, id: string): Promise<LineObj> {
  const l = (await objects(page)).find(o => o.id === id);
  if (!l) throw new Error(`Linie fehlt: ${id}`);
  return l as LineObj;
}

function capsOf(l: LineObj): { startCap: string; endCap: string } {
  return { startCap: l.startCap, endCap: l.endCap };
}

async function snapshot(page: Page, id: string) {
  const l = await getLine(page, id);
  const pts = await page.evaluate(
    lid => (window as unknown as { tafel: { linePoints(id: string): number[] } }).tafel.linePoints(lid), id);
  return { from: l.from, to: l.to, ctrl: l.ctrl, waypoints: l.waypoints, style: l.style, pts };
}

function expectGeometryUnchanged(before: Awaited<ReturnType<typeof snapshot>>, after: Awaited<ReturnType<typeof snapshot>>): void {
  expect(after.from).toEqual(before.from);
  expect(after.to).toEqual(before.to);
  expect(after.ctrl).toEqual(before.ctrl);
  expect(after.waypoints).toEqual(before.waypoints);
  expect(after.style).toBe(before.style);
  expect(after.pts).toEqual(before.pts);
}

/** Punkt auf der Kurve (t=0,5) in Bildschirmkoordinaten. */
async function curveMidScreen(page: Page, id: string): Promise<{ x: number; y: number }> {
  const p = await page.evaluate(
    lid => (window as unknown as { tafel: { linePoints(id: string): number[] } }).tafel.linePoints(lid), id);
  expect(p).toHaveLength(8);
  const mid = { x: (p[0] + 3 * p[2] + 3 * p[4] + p[6]) / 8, y: (p[1] + 3 * p[3] + 3 * p[5] + p[7]) / 8 };
  return toScreen(page, mid.x, mid.y);
}

async function selectCurve(page: Page, id: string, additive = false): Promise<void> {
  const mid = await curveMidScreen(page, id);
  if (additive) await page.keyboard.down('Shift');
  await page.mouse.click(mid.x, mid.y);
  if (additive) await page.keyboard.up('Shift');
  await expect.poll(() => page.evaluate(
    lid => (window as unknown as { tafel: { app: { state: { selection: Set<string> } } } }).tafel.app.state.selection.has(lid),
    id)).toBe(true);
}

const ctxButton = (page: Page, label: string) => page.locator(`.ctx button[aria-label="${label}"]`);
const popButton = (page: Page, label: string) => page.locator(`.ctx-pop button[aria-label="${label}"]`);

test.describe('ArrowDirection_When_a_line_is_selected', () => {
  test('then_the_direction_presets_swap_and_detail_picker_are_discoverable', async ({ page }) => {
    await open(page);
    const { line } = await setupCurve(page, 160, 'none', 'arrow');
    await selectCurve(page, line);

    // Vier Richtungen als sichtbare Gruppe, plus Tauschen und Detail-Zugang.
    const group = page.locator('.ctx [role="group"][aria-label="Pfeilrichtung"]');
    await expect(group).toBeVisible();
    await expect(group.locator('button')).toHaveCount(4);
    for (const label of ['Keine Pfeile', 'Pfeil vorwärts', 'Pfeil rückwärts', 'Pfeile an beiden Enden', 'Enden tauschen']) {
      await expect(ctxButton(page, label)).toBeVisible();
    }
    await expect(ctxButton(page, 'Anfang und Ende festlegen')).toBeVisible();
    await expect(ctxButton(page, 'Anfang und Ende festlegen')).toContainText('Enden');
    // Die alten, kryptischen Zyklus-Knöpfe gibt es nicht mehr.
    await expect(page.locator('.ctx button[aria-label="Anfang"]')).toHaveCount(0);
    await expect(page.locator('.ctx button[aria-label="Ende"]')).toHaveCount(0);
    // Die aktuelle Richtung (vorwärts) ist markiert.
    await expect(ctxButton(page, 'Pfeil vorwärts')).toHaveAttribute('aria-pressed', 'true');
    await expect(ctxButton(page, 'Pfeile an beiden Enden')).toHaveAttribute('aria-pressed', 'false');
  });

  test('then_bidirectional_sets_both_arrowheads_without_changing_curve_geometry_or_pins', async ({ page }) => {
    await open(page);
    const { a, b, line } = await setupCurve(page, 160, 'none', 'arrow');
    const before = await snapshot(page, line);
    await selectCurve(page, line);

    await ctxButton(page, 'Pfeile an beiden Enden').click();
    await expect.poll(async () => capsOf(await getLine(page, line))).toEqual({ startCap: 'arrow', endCap: 'arrow' });
    await expect(ctxButton(page, 'Pfeile an beiden Enden')).toHaveAttribute('aria-pressed', 'true');

    const after = await snapshot(page, line);
    expectGeometryUnchanged(before, after);
    expect(after.from.id).toBe(a);
    expect(after.to.id).toBe(b);
  });

  test('then_each_preset_sets_its_start_and_end_caps', async ({ page }) => {
    await open(page);
    const { line } = await setupCurve(page, 160, 'none', 'arrow');
    const before = await snapshot(page, line);
    await selectCurve(page, line);

    await ctxButton(page, 'Pfeil rückwärts').click();
    await expect.poll(async () => capsOf(await getLine(page, line))).toEqual({ startCap: 'arrow', endCap: 'none' });

    await ctxButton(page, 'Keine Pfeile').click();
    await expect.poll(async () => capsOf(await getLine(page, line))).toEqual({ startCap: 'none', endCap: 'none' });
    await expect(ctxButton(page, 'Keine Pfeile')).toHaveAttribute('aria-pressed', 'true');

    await ctxButton(page, 'Pfeil vorwärts').click();
    await expect.poll(async () => capsOf(await getLine(page, line))).toEqual({ startCap: 'none', endCap: 'arrow' });
    expectGeometryUnchanged(before, await snapshot(page, line));
  });

  test('then_swap_exchanges_dot_and_arrow_without_changing_curve_geometry_or_pins', async ({ page }) => {
    await open(page);
    const { a, b, line } = await setupCurve(page, 160, 'dot', 'arrow');
    const before = await snapshot(page, line);
    await selectCurve(page, line);

    await ctxButton(page, 'Enden tauschen').click();
    await expect.poll(async () => capsOf(await getLine(page, line))).toEqual({ startCap: 'arrow', endCap: 'dot' });
    expectGeometryUnchanged(before, await snapshot(page, line));

    await ctxButton(page, 'Enden tauschen').click();
    await expect.poll(async () => capsOf(await getLine(page, line))).toEqual({ startCap: 'dot', endCap: 'arrow' });
    const after = await snapshot(page, line);
    expectGeometryUnchanged(before, after);
    expect(after.from.id).toBe(a);
    expect(after.to.id).toBe(b);
  });

  test('then_the_detail_picker_sets_start_and_end_independently_including_dots', async ({ page }) => {
    await open(page);
    const { line } = await setupCurve(page, 160, 'none', 'arrow');
    const before = await snapshot(page, line);
    await selectCurve(page, line);

    await ctxButton(page, 'Anfang und Ende festlegen').click();
    await expect(popButton(page, 'Anfang: Punkt')).toBeVisible();
    await expect(popButton(page, 'Anfang: Pfeil')).toBeVisible();
    await expect(popButton(page, 'Anfang: kein Symbol')).toBeVisible();
    await expect(popButton(page, 'Ende: Punkt')).toBeVisible();
    await expect(popButton(page, 'Ende: Pfeil')).toHaveAttribute('aria-pressed', 'true');

    await popButton(page, 'Anfang: Punkt').click();
    await expect.poll(async () => capsOf(await getLine(page, line))).toEqual({ startCap: 'dot', endCap: 'arrow' });

    await popButton(page, 'Ende: kein Symbol').click();
    await expect.poll(async () => capsOf(await getLine(page, line))).toEqual({ startCap: 'dot', endCap: 'none' });

    await popButton(page, 'Anfang: Pfeil').click();
    await expect.poll(async () => capsOf(await getLine(page, line))).toEqual({ startCap: 'arrow', endCap: 'none' });
    expectGeometryUnchanged(before, await snapshot(page, line));

    await page.keyboard.press('Escape');
    await expect(popButton(page, 'Anfang: Punkt')).toBeHidden();
  });

  test('then_undo_restores_the_caps_after_a_preset_click', async ({ page }) => {
    await open(page);
    const { line } = await setupCurve(page, 160, 'none', 'arrow');
    await selectCurve(page, line);

    await ctxButton(page, 'Pfeile an beiden Enden').click();
    await expect.poll(async () => capsOf(await getLine(page, line))).toEqual({ startCap: 'arrow', endCap: 'arrow' });

    await page.keyboard.press(`${mod}+z`);
    await expect.poll(async () => capsOf(await getLine(page, line))).toEqual({ startCap: 'none', endCap: 'arrow' });
  });
});

test.describe('ArrowDirection_When_multiple_lines_are_selected', () => {
  test('then_presets_and_swap_apply_per_line_and_keep_each_geometry', async ({ page }) => {
    await open(page);
    const one = await setupCurve(page, 160, 'none', 'arrow');
    const two = await setupCurve(page, 480, 'dot', 'none');
    const before1 = await snapshot(page, one.line);
    const before2 = await snapshot(page, two.line);

    await selectCurve(page, one.line);
    await selectCurve(page, two.line, true);
    await expect.poll(() => page.evaluate(
      () => (window as unknown as { tafel: { app: { state: { selection: Set<string> } } } }).tafel.app.state.selection.size)).toBe(2);

    // Tauschen wirkt je Linie: keine Linie übernimmt die Enden der anderen.
    await ctxButton(page, 'Enden tauschen').click();
    await expect.poll(async () => capsOf(await getLine(page, one.line))).toEqual({ startCap: 'arrow', endCap: 'none' });
    await expect.poll(async () => capsOf(await getLine(page, two.line))).toEqual({ startCap: 'none', endCap: 'dot' });

    await ctxButton(page, 'Pfeile an beiden Enden').click();
    await expect.poll(async () => capsOf(await getLine(page, one.line))).toEqual({ startCap: 'arrow', endCap: 'arrow' });
    await expect.poll(async () => capsOf(await getLine(page, two.line))).toEqual({ startCap: 'arrow', endCap: 'arrow' });

    expectGeometryUnchanged(before1, await snapshot(page, one.line));
    expectGeometryUnchanged(before2, await snapshot(page, two.line));
  });
});

test.describe('ArrowDirection_When_the_viewport_is_narrow', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('then_bidirectional_and_swap_work_by_tap_without_changing_pins', async ({ page }) => {
    await open(page);
    const { a, b, line } = await setupCurve(page, 160, 'none', 'arrow');
    const before = await snapshot(page, line);

    const mid = await curveMidScreen(page, line);
    await page.touchscreen.tap(mid.x, mid.y);
    await expect.poll(() => page.evaluate(
      lid => (window as unknown as { tafel: { app: { state: { selection: Set<string> } } } }).tafel.app.state.selection.has(lid),
      line)).toBe(true);

    const both = ctxButton(page, 'Pfeile an beiden Enden');
    await expect(both).toBeVisible();
    await expect(ctxButton(page, 'Enden tauschen')).toBeVisible();

    await ctxButton(page, 'Enden tauschen').tap();
    await expect.poll(async () => capsOf(await getLine(page, line))).toEqual({ startCap: 'arrow', endCap: 'none' });

    await both.tap();
    await expect.poll(async () => capsOf(await getLine(page, line))).toEqual({ startCap: 'arrow', endCap: 'arrow' });

    const after = await snapshot(page, line);
    expectGeometryUnchanged(before, after);
    expect(after.from.id).toBe(a);
    expect(after.to.id).toBe(b);
  });
});
