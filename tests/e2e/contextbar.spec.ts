import { expect, test } from '@playwright/test';
import { byType, center, createNote, open, toScreen } from './helpers';

test.describe('ContextBar_When_placing_selection_tools', () => {
  const handleOpacity = (page: Parameters<typeof open>[0]) => page.evaluate(() => {
    const el = document.querySelector<HTMLElement>('.plus-handle:not([hidden])');
    return el ? Number(getComputedStyle(el).opacity) : -1;
  });

  type Rect = { x: number; y: number; width: number; height: number };
  type Layout = { width: number; height: number; ctx: Rect | null; rail: Rect | null; note: Rect | null; grips: Record<string, Rect | null> };

  // Notiz programmatisch platzieren und auswählen; Kamera fest auf (0, 0, 1).
  const placeNote = (page: Parameters<typeof open>[0], note: { x: number; y: number; w: number; h: number }) =>
    page.evaluate(n => {
      type Tafel = { board: { create(o: object): string }; app: { setCam(c: object): void; state: { select(ids: string[]): void } } };
      const t = (window as unknown as { tafel: Tafel }).tafel;
      t.app.setCam({ x: 0, y: 0, z: 1 });
      t.app.state.select([t.board.create({ type: 'note', color: 'yellow', fontSize: 0, text: 'Layout', align: 'left', ...n })]);
    }, note);

  // Bildschirmrechte von Leiste (Layoutmaße, ohne Pop-Animation), Rail, Notiz und Plus-Griffen.
  const layout = (page: Parameters<typeof open>[0]) => page.evaluate((): Layout => {
    const pick = (el: Element | null): Rect | null => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    };
    const t = (window as unknown as { tafel: { app: { cam: { x: number; y: number; z: number }; selectionBounds(): { x: number; y: number; w: number; h: number } | null } } }).tafel;
    const { cam } = t.app;
    const b = t.app.selectionBounds();
    const ctxEl = document.querySelector<HTMLElement>('.ctx');
    const grips: Layout['grips'] = {};
    for (const el of document.querySelectorAll('.plus-handle'))
      grips[(el.getAttribute('aria-label') ?? '').split(' ').pop()!] = pick(el);
    return {
      width: innerWidth, height: innerHeight,
      ctx: ctxEl ? { x: ctxEl.offsetLeft, y: ctxEl.offsetTop, width: ctxEl.offsetWidth, height: ctxEl.offsetHeight } : null,
      rail: pick(document.querySelector('.rail')),
      note: b ? { x: b.x * cam.z + cam.x, y: b.y * cam.z + cam.y, width: b.w * cam.z, height: b.h * cam.z } : null,
      grips,
    };
  });

  const scene = async (page: Parameters<typeof open>[0], note: { x: number; y: number; w: number; h: number }) => {
    await placeNote(page, note);
    await expect(page.locator('.ctx')).toBeVisible();
    await expect(page.locator('.plus-handle:not([hidden])')).toHaveCount(4);
    return layout(page);
  };

  const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
  const centerX = (r: Rect) => r.x + r.width / 2;

  // Leiste bleibt im Fenster und frei von Notiz, linker Rail und allen Plus-Griffen.
  const expectFree = (l: Layout) => {
    expect(l.note).not.toBeNull();
    expect(l.rail).not.toBeNull();
    expect(l.ctx).not.toBeNull();
    const ctx = l.ctx!, note = l.note!, rail = l.rail!;
    expect(ctx.x).toBeGreaterThanOrEqual(0);
    expect(ctx.y).toBeGreaterThanOrEqual(0);
    expect(ctx.x + ctx.width).toBeLessThanOrEqual(l.width);
    expect(ctx.y + ctx.height).toBeLessThanOrEqual(l.height);
    expect(overlaps(ctx, note)).toBe(false);
    expect(overlaps(ctx, rail)).toBe(false);
    for (const grip of Object.values(l.grips)) if (grip) expect(overlaps(ctx, grip)).toBe(false);
  };

  // Jeder Plus-Griff: 22 px (Radius 11), Mitte 38 px von der Seitenmitte der Notiz.
  const expectGrips = (l: Layout) => {
    const note = l.note!;
    const cx = centerX(note), cy = note.y + note.height / 2;
    const want: Record<string, [number, number]> = {
      rechts: [note.x + note.width + 38, cy],
      unten: [cx, note.y + note.height + 38],
      links: [note.x - 38, cy],
      oben: [cx, note.y - 38],
    };
    expect(Object.keys(l.grips).sort()).toEqual(['links', 'oben', 'rechts', 'unten']);
    for (const [side, [x, y]] of Object.entries(want)) {
      const g = l.grips[side];
      expect(g, side).not.toBeNull();
      expect(Math.abs(g!.width - 22)).toBeLessThanOrEqual(1);
      expect(Math.abs(g!.height - 22)).toBeLessThanOrEqual(1);
      expect(Math.abs(g!.x + g!.width / 2 - x)).toBeLessThanOrEqual(2);
      expect(Math.abs(g!.y + g!.height / 2 - y)).toBeLessThanOrEqual(2);
    }
  };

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

  test('then_the_context_bar_sits_centered_above_an_off_center_note', async ({ page }) => {
    await open(page);
    const l = await scene(page, { x: 720, y: 300, w: 240, h: 130 });
    expectGrips(l);
    expectFree(l);
    const ctx = l.ctx!, note = l.note!;
    // Horizontale Leiste, mittig über der Notiz (nicht zur Fenster- oder Bildschirmmitte), rund 54 px Abstand.
    expect(ctx.width).toBeGreaterThan(ctx.height);
    expect(Math.abs(centerX(ctx) - centerX(note))).toBeLessThanOrEqual(2);
    expect(Math.abs(note.y - (ctx.y + ctx.height) - 54)).toBeLessThanOrEqual(6);
  });

  test('then_the_context_bar_sits_centered_below_a_note_near_the_top', async ({ page }) => {
    await open(page);
    const l = await scene(page, { x: 500, y: 88, w: 240, h: 130 });
    expectGrips(l);
    expectFree(l);
    const ctx = l.ctx!, note = l.note!;
    // Oben ist kein Platz: die horizontale Leiste sitzt mittig unter der Notiz, am unteren Plus-Griff vorbei.
    expect(ctx.width).toBeGreaterThan(ctx.height);
    expect(Math.abs(centerX(ctx) - centerX(note))).toBeLessThanOrEqual(2);
    expect(ctx.y - (note.y + note.height)).toBeGreaterThanOrEqual(50);
  });

  test('then_a_narrow_gap_beside_a_tall_note_avoids_the_middle_grip', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await open(page);
    const l = await scene(page, { x: 110, y: 15, w: 150, h: 750 });
    expectFree(l);
    expect(l.ctx!.x).toBeGreaterThan(260);
    expect(l.ctx!.x + l.ctx!.width).toBeLessThanOrEqual(360);
  });

  test('then_the_context_bar_moves_beside_a_tall_note_when_above_and_below_do_not_fit', async ({ page }) => {
    await open(page);
    const l = await scene(page, { x: 560, y: 100, w: 160, h: 600 });
    expectGrips(l);
    expectFree(l);
    const ctx = l.ctx!, note = l.note!;
    // Weder über noch unter der hohen Notiz passt die Leiste: sie weicht rechts oder links aus.
    expect(ctx.x >= note.x + note.width || ctx.x + ctx.width <= note.x).toBe(true);
    expect(ctx.y).toBeLessThan(note.y + note.height);
    expect(ctx.y + ctx.height).toBeGreaterThan(note.y);
  });
});
