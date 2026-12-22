import { expect, test, type Page } from '@playwright/test';
import { byType, center, lineEnds, open } from './helpers';

// Läuft in den Projekten „iphone“ und „android“ (Touch, schmaler Bildschirm).

type Pt = [number, number];

async function touchApi(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  const send = (type: string, pts: Pt[]) =>
    cdp.send('Input.dispatchTouchEvent', { type: type as 'touchStart', touchPoints: pts.map(([x, y], i) => ({ x, y, id: i + 1 })) });
  const gesture = async (from: Pt[], to: Pt[], steps = 10, holdMs = 0) => {
    await send('touchStart', from);
    if (holdMs) await page.waitForTimeout(holdMs);
    for (let i = 1; i <= steps; i++) {
      await send('touchMove', from.map(([x, y], k) => [x + ((to[k][0] - x) * i) / steps, y + ((to[k][1] - y) * i) / steps] as Pt));
      await page.waitForTimeout(16);
    }
    await send('touchEnd', []);
    await page.waitForTimeout(150);
  };
  return {
    swipe: (a: Pt, b: Pt, holdMs = 0) => gesture([a], [b], 10, holdMs),
    twoFinger: (a: Pt[], b: Pt[]) => gesture(a, b),
    tap: async (p: Pt) => {
      await send('touchStart', [p]);
      await send('touchEnd', []);
      await page.waitForTimeout(150);
    },
    down: (p: Pt) => send('touchStart', [p]),
    moveTo: (p: Pt) => send('touchMove', [p]),
    up: () => send('touchEnd', []),
  };
}

const cam = (page: Page) => page.evaluate(() => (window as unknown as { tafel: { app: { cam: { x: number; y: number; z: number } } } }).tafel.app.cam);
const selection = (page: Page) => page.evaluate(() => [...(window as unknown as { tafel: { app: { state: { selection: Set<string> } } } }).tafel.app.state.selection]);

async function freeCanvas(page: Page, x: number, y: number): Promise<Pt> {
  expect(await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.matches('.board-canvas'), [x, y])).toBe(true);
  return [x, y];
}

async function addNotes(page: Page): Promise<void> {
  await page.evaluate(() => {
    const t = (window as unknown as { tafel: { board: { create(o: object): string }; app: { setCam(c: object): void; viewW: number; viewH: number } } }).tafel;
    for (let i = 0; i < 2; i++) t.board.create({ type: 'note', x: -130 + i * 140, y: -60, w: 120, h: 120, color: 'yellow', text: `Notiz ${i + 1}`, fontSize: 0, align: 'center' });
    t.app.setCam({ x: t.app.viewW / 2, y: t.app.viewH / 2 - 80, z: 1 });
  });
}

test.describe('Mobile_When_using_touch', () => {
  test('then_one_finger_on_the_empty_canvas_moves_the_view', async ({ page }) => {
    await open(page);
    await addNotes(page);
    const before = await cam(page);
    const t = await touchApi(page);
    await t.swipe([60, 320], [160, 220]);
    const after = await cam(page);
    expect(after.x - before.x).toBeGreaterThan(80);
    expect(after.y - before.y).toBeLessThan(-80);
    expect(await selection(page)).toEqual([]);
  });

  test('then_tapping_selects_and_tapping_the_empty_canvas_deselects', async ({ page }) => {
    await open(page);
    await addNotes(page);
    const [a] = (await byType(page, 'note')).sort((p, q) => p.x - q.x);
    const ca = await center(page, a);
    const t = await touchApi(page);
    await t.tap([ca.x, ca.y]);
    expect(await selection(page)).toEqual([a.id]);
    await t.tap(await freeCanvas(page, 260, 530));
    expect(await selection(page)).toEqual([]);
  });

  test('then_long_press_and_drag_selects_with_a_frame', async ({ page }) => {
    await open(page);
    await addNotes(page);
    const notes = await byType(page, 'note');
    const tl = await center(page, { ...notes[0], x: notes[0].x - 6, y: notes[0].y - 60, w: 0, h: 0 });
    const br = await center(page, { ...notes[1], x: notes[1].x + notes[1].w + 20, y: notes[1].y + notes[1].h + 20, w: 0, h: 0 });
    const before = await cam(page);
    const t = await touchApi(page);
    await t.swipe(await freeCanvas(page, tl.x, tl.y), [br.x, br.y], 600);
    expect((await selection(page)).sort()).toEqual(notes.map(n => n.id).sort());
    expect(await cam(page)).toEqual(before);
  });

  test('then_a_two_finger_gesture_zooms_without_selecting', async ({ page }) => {
    await open(page);
    await addNotes(page);
    const [a] = (await byType(page, 'note')).sort((p, q) => p.x - q.x);
    const ca = await center(page, a);
    const before = await cam(page);
    const t = await touchApi(page);
    await t.twoFinger([[ca.x, ca.y], [ca.x + 80, ca.y + 120]], [[ca.x - 40, ca.y - 60], [ca.x + 120, ca.y + 180]]);
    expect((await cam(page)).z).toBeGreaterThan(before.z * 1.3);
    expect(await selection(page)).toEqual([]);
  });

  test('then_dragging_a_note_moves_it_and_the_context_bar_waits_until_release', async ({ page }) => {
    await open(page);
    await addNotes(page);
    const [a] = (await byType(page, 'note')).sort((p, q) => p.x - q.x);
    const ca = await center(page, a);
    const bar = () => page.evaluate(() => {
      const el = document.querySelector<HTMLElement>('.ctx');
      return !!el && !el.hidden && Number(getComputedStyle(el).opacity) > 0;
    });
    const t = await touchApi(page);
    await t.down([ca.x, ca.y]);
    for (let i = 1; i <= 8; i++) {
      await t.moveTo([ca.x + i * 5, ca.y + i * 15]);
      await page.waitForTimeout(16);
    }
    expect(await bar()).toBe(false);
    await t.up();
    await expect.poll(bar).toBe(true);
    const moved = (await byType(page, 'note')).find(o => o.id === a.id)!;
    expect(moved.y - a.y).toBeGreaterThan(100);
  });
});

test.describe('Mobile_When_the_screen_is_narrow', () => {
  test('then_all_tools_fit_on_screen_and_undo_is_reachable', async ({ page }) => {
    await open(page);
    const r = await page.evaluate(() => {
      const visible = (el: Element) => {
        const b = el.getBoundingClientRect();
        return getComputedStyle(el).display !== 'none' && b.width > 0;
      };
      const tools = [...document.querySelectorAll('.toolbar button')].filter(visible);
      const outside = tools.filter(b => {
        const q = b.getBoundingClientRect();
        return q.left < 0 || q.right > innerWidth || q.top < 0 || q.bottom > innerHeight;
      }).map(b => b.getAttribute('aria-label'));
      const bar = document.querySelector('.toolbar')!;
      const undo = [...document.querySelectorAll('[aria-label="Rückgängig"]')].filter(visible);
      return { outside, scrolls: bar.scrollWidth > bar.clientWidth + 1, tools: tools.length, undo: undo.length };
    });
    expect(r.outside).toEqual([]);
    expect(r.scrolls).toBe(false);
    expect(r.tools).toBeGreaterThanOrEqual(10);
    expect(r.undo).toBe(1);
  });

  test('then_the_rail_groups_do_not_overlap', async ({ page }) => {
    await open(page);
    const r = await page.evaluate(() => ({
      bottom: document.querySelector('.topleft')!.getBoundingClientRect().bottom,
      top: document.querySelector('.topright')!.getBoundingClientRect().top,
    }));
    expect(r.bottom).toBeLessThanOrEqual(r.top - 4);
  });
});

test.describe('Mobile_When_using_touch_gestures_like_Miro', () => {
  test('then_a_long_press_on_a_note_opens_its_menu', async ({ page }) => {
    await open(page);
    await addNotes(page);
    const [a] = (await byType(page, 'note')).sort((p, q) => p.x - q.x);
    const ca = await center(page, a);
    const t = await touchApi(page);
    await t.down([ca.x, ca.y]);
    await page.waitForTimeout(650);
    await t.up();
    expect(await selection(page)).toEqual([a.id]);
    const items = (await page.locator('.popover.menu .menu-item').allInnerTexts()).join('|');
    expect(items).toContain('Duplizieren');
    const after = (await byType(page, 'note')).find(o => o.id === a.id)!;
    expect([after.x, after.y]).toEqual([a.x, a.y]);
  });

  test('then_a_double_tap_on_the_empty_canvas_creates_a_note', async ({ page }) => {
    await open(page);
    const t = await touchApi(page);
    await t.tap([200, 220]);
    await t.tap([200, 220]);
    await expect.poll(async () => (await byType(page, 'note')).length).toBe(1);
    await expect.poll(() => page.evaluate(() => !!(window as unknown as { tafel: { app: { editingId: string | null } } }).tafel.app.editingId)).toBe(true);
  });
});

test.describe('Mobile_When_inserting_a_template', () => {
  test('then_rendered_kanban_titles_align_below_the_heading', async ({ page }) => {
    await page.setViewportSize({ width: 393, height: 740 });
    await open(page);
    await page.locator('.empty-hint .templates button').nth(1).click();
    await page.waitForTimeout(500); // Let the 320 ms fit animation finish.
    const [title] = await byType(page, 'text');
    const frames = await byType(page, 'frame');
    const { gap, sizes, tops, headingHeight } = await page.evaluate(({ title, frames }) => {
      type Label = { getBounds(): { y: number; height: number } };
      type Nodes = Map<string, { text: Label; counterScale: Label }>;
      const { nodes } = (window as unknown as { tafel: { renderer: { nodes: Nodes } } }).tafel.renderer;
      const heading = nodes.get(title.id)!.text.getBounds();
      const titles = frames.map(f => nodes.get(f.id)!.counterScale.getBounds());
      const tops = titles.map(b => b.y);
      return { gap: Math.min(...tops) - heading.y - heading.height, tops,
        sizes: titles.map(b => b.height), headingHeight: heading.height };
    }, { title, frames });
    expect(gap).toBeGreaterThan(3);
    expect(sizes).toHaveLength(3);
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(10);
    expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThan(1);
    expect(Math.max(...tops) - Math.min(...tops)).toBeLessThan(1);
    expect(headingHeight).toBeGreaterThan(Math.max(...sizes));
  });

  test('then_retro_uses_the_landscape_height_without_clipping', async ({ page }) => {
    await page.setViewportSize({ width: 844, height: 390 });
    await open(page);
    await page.getByRole('button', { name: 'Retrospektive' }).tap();
    await page.waitForTimeout(500);
    const [heading] = await byType(page, 'text');
    const [frame] = await byType(page, 'frame');
    const { z, y } = await page.evaluate(() => window.tafel.app.cam);
    expect(heading.y * z + y).toBeGreaterThan(0);
    expect((frame.y + frame.h) * z + y).toBeLessThan(390);
    expect((frame.y + frame.h - heading.y) * z).toBeGreaterThan(390 * 0.8);
  });

  test('then_the_heading_does_not_cover_the_frame_titles', async ({ page }) => {
    await open(page);
    // Retrospektive, Kanban und SWOT haben eine Überschrift über den Rahmen
    for (const i of [0, 1, 3]) {
      await page.evaluate(() => {
        const t = (window as unknown as { tafel: { board: { all(): Array<{ id: string }>; remove(ids: string[]): void } } }).tafel;
        t.board.remove(t.board.all().map(o => o.id));
      });
      await page.locator('.empty-hint .templates button').nth(i).click();
      const objs = await byType(page, 'text');
      const frames = await byType(page, 'frame');
      const z = await page.evaluate(() => (window as unknown as { tafel: { app: { cam: { z: number } } } }).tafel.app.cam.z);
      const heading = objs[0];
      const frameTop = Math.min(...frames.map(f => f.y));
      // Keep space above the first row for the frame titles.
      expect((frameTop - (heading.y + heading.h)) * z).toBeGreaterThanOrEqual(24);
    }
  });
});

test('FocusMode_When_using_touch_then_the_exit_and_menu_stay_reachable', async ({ page }) => {
  await open(page);
  const menu = page.locator('[data-menu]');
  await menu.tap();
  await page.getByRole('menuitemcheckbox', { name: 'Fokusmodus' }).tap();
  const exit = page.getByRole('button', { name: 'Fokusmodus beenden' });
  await expect(exit).toBeVisible();
  await menu.tap();
  await expect(page.getByRole('menuitemcheckbox', { name: /Fokusmodus/ })).toBeChecked();
  await page.touchscreen.tap(...await freeCanvas(page, 85, 650));
  await expect(page.locator('.toolbar')).toBeHidden({ timeout: 5000 });
  await exit.tap();
  await expect(page.locator('.toolbar')).toBeVisible();
  await expect(exit).toBeHidden();
});

test.describe('Mobile_When_opening_an_empty_board', () => {
  for (const width of [320, 360, 412]) {
    test(`then_all_template_buttons_fit_at_${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 640 });
      await open(page);
      const templates = page.locator('.empty-hint .templates button');
      await expect(templates).toHaveCount(4);
      for (const button of await templates.all()) {
        const bounds = await button.boundingBox();
        expect(bounds).not.toBeNull();
        expect(bounds!.x).toBeGreaterThanOrEqual(12);
        expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width - 12);
        await expect(button.locator('svg')).toBeVisible();
        await button.tap({ trial: true });
      }
      await templates.last().tap();
      await expect(page.locator('.empty-hint')).toBeHidden();
      expect(await byType(page, 'frame')).not.toHaveLength(0);
    });
  }
});

test('Mobile_When_placing_a_custom_sticker_then_the_emoji_stays_intact', async ({ page }) => {
  await open(page);
  await page.locator('.toolbar [data-tool="stamp"]').tap();
  const dialog = page.getByRole('dialog', { name: 'Sticker' });
  await expect(dialog.getByRole('button', { name: '🚀', exact: true })).toBeVisible();
  await dialog.getByRole('textbox', { name: 'Weitere Emojis' }).fill('👩🏽‍🚀');
  await dialog.getByRole('button', { name: 'Übernehmen' }).tap();
  await page.touchscreen.tap(200, 200);
  await expect.poll(async () => (await byType(page, 'stamp'))[0]?.emoji).toBe('👩🏽‍🚀');
});

test('Mobile_When_tapping_arrow_ends_then_only_the_second_tap_creates_a_line', async ({ page }) => {
  await open(page);
  await page.locator('.toolbar [data-tool="line"]').tap();
  await page.locator('.flyout[aria-label="Linien"] button').first().tap();
  await page.touchscreen.tap(70, 180);
  expect(await byType(page, 'line')).toHaveLength(0);
  await page.touchscreen.tap(270, 230);
  expect(await byType(page, 'line')).toHaveLength(1);
  await expect(page.locator('[data-tool="select"]')).toHaveAttribute('aria-pressed', 'true');
});

test('Mobile_When_tapping_between_short_text_and_a_note_then_the_line_docks_at_the_glyphs', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const t = (window as unknown as { tafel: { board: { create(o: object): string }; app: { setCam(c: object): void } } }).tafel;
    t.app.setCam({ x: 0, y: 0, z: 1 });
    t.board.create({ type: 'text', x: 70, y: 170, w: 260, h: 29, text: 'Hi', fontSize: 22, bold: false, color: 'dark', align: 'left' });
    t.board.create({ type: 'note', x: 300, y: 150, w: 90, h: 90, color: 'yellow', text: '', fontSize: 0, align: 'center' });
  });
  await page.locator('.toolbar [data-tool="line"]').tap();
  await page.locator('.flyout[aria-label="Linien"] button').first().tap();
  const touch = await touchApi(page);
  await freeCanvas(page, 95, 184);
  await touch.tap([95, 184]);
  expect(await byType(page, 'line')).toHaveLength(0);
  await freeCanvas(page, 345, 195);
  await touch.tap([345, 195]);
  await expect.poll(async () => (await byType(page, 'line')).length).toBe(1);
  const [line] = await byType(page, 'line');
  const ends = await lineEnds(page, line.id);
  // Visible glyphs end far left of the 260-wide box (whose right edge is at 330).
  expect(ends.a.x).toBeGreaterThan(85);
  expect(ends.a.x).toBeLessThan(140);
  expect(ends.a.y).toBeCloseTo(184.5, 0);
});

test('Mobile_When_choosing_a_custom_color_then_tapping_the_square_and_sliders_updates_the_note', async ({ page }) => {
  await open(page);
  await page.locator('[data-tool="note"]').tap();
  await page.locator('.rainbow').tap();
  await page.locator('.sv').tap({ position: { x: 150, y: 80 } });
  await page.getByLabel('Farbton').tap();
  await page.getByLabel('Deckkraft').tap();
  const hex = await page.getByLabel('HEX', { exact: true }).inputValue();
  expect(hex).toMatch(/^#[A-F0-9]{8}$/);
  await page.getByRole('button', { name: 'Übernehmen' }).tap();
  await page.touchscreen.tap(140, 180);
  expect((await byType(page, 'note'))[0].color).toBe(hex);
});

test.describe('Mobile_When_editing_a_connector', () => {
  test('then_dragging_the_middle_keeps_both_notes_attached_and_double_tap_edits_the_label', async ({ page }) => {
    await open(page);
    const [a, b] = await page.evaluate(() => {
      const t = (window as unknown as { tafel: { board: { create(o: object): string }; app: { setCam(c: object): void } } }).tafel;
      t.app.setCam({ x: 0, y: 0, z: 1 });
      const [a, b] = [30, 250].map(x => t.board.create({ type: 'note', x, y: 200, w: 100, h: 100, color: 'yellow', text: '', fontSize: 0, align: 'center' }));
      t.board.create({
        type: 'line', x: 0, y: 0, w: 0, h: 0, style: 'straight', startCap: 'none', endCap: 'arrow', color: 'dark', width: 2,
        from: { id: a, x: 130, y: 250, ax: 1, ay: 0.5 }, to: { id: b, x: 250, y: 250, ax: 0, ay: 0.5 },
      });
      return [a, b];
    });
    const touch = await touchApi(page);
    await touch.tap([190, 250]);
    await touch.swipe([190, 250], [190, 400]);
    const [line] = await byType(page, 'line');
    expect(line.from).toMatchObject({ id: a });
    expect(line.to).toMatchObject({ id: b });
    expect((line.waypoints as number[])[1]).toBeCloseTo(400, 0);
    await page.touchscreen.tap(190, 400);
    await page.touchscreen.tap(190, 400);
    await expect(page.locator('.text-editor')).toBeVisible();
    await page.keyboard.type('Test');
    await page.keyboard.press('Escape');
    await expect.poll(async () => (await byType(page, 'line'))[0].label).toBe('Test');
  });
});

test('Mobile_When_reopening_a_bent_arrow_then_it_avoids_both_offset_notes', async ({ page }) => {
  await open(page);
  const pts = await page.evaluate(() => {
    const t = (window as unknown as { tafel: { board: { create(o: object): string }; app: { setCam(c: object): void }; linePoints(id: string): number[] } }).tafel;
    t.app.setCam({ x: 0, y: 0, z: 1 });
    const note = (x: number, y: number) => t.board.create({ type: 'note', x, y, w: 90, h: 90, color: 'green', text: '', fontSize: 16, align: 'center' });
    const from = note(250, 300), to = note(80, 230);
    const id = t.board.create({
      type: 'line', x: 0, y: 0, w: 0, h: 0, style: 'curve', startCap: 'none', endCap: 'arrow', color: 'dark', width: 2,
      from: { id: from, x: 295, y: 300, ax: .5, ay: 0 }, to: { id: to, x: 125, y: 320, ax: .5, ay: 1 },
      ctrl: [40, 480, -20, 480],
    });
    return t.linePoints(id);
  });
  expect(pts.slice(0, 2)).toEqual([295, 294]);
  expect(pts.slice(-2)).toEqual([125, 326]);
  expect(pts[3]).toBeLessThanOrEqual(294);
  expect(pts.at(-3)).toBeGreaterThanOrEqual(326);
});

test('Frame_When_selected_on_a_phone_then_all_actions_fit_and_more_opens', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.setViewportSize({ width: 360, height: 740 });
  await open(page);
  await page.evaluate(() => {
    const t = (window as unknown as { tafel: { board: { create(o: object): string }; app: { setCam(c: object): void } } }).tafel;
    t.app.setCam({ x: 0, y: 0, z: 1 });
    t.board.create({ type: 'frame', x: 40, y: 160, w: 240, h: 300, title: 'Frame 4', fill: 'white' });
  });
  await page.touchscreen.tap(70, 142);
  const bar = page.locator('.ctx');
  const more = bar.getByRole('button', { name: 'Mehr' });
  await expect(more).toBeVisible();
  for (const width of [360, 393, 320]) {
    await page.setViewportSize({ width, height: 740 });
    await expect.poll(() => bar.evaluate(b => b.scrollWidth - b.clientWidth)).toBe(0);
    await expect(more).toBeInViewport({ ratio: 1 });
  }
  await more.tap();
  await expect(page.locator('.popover.menu')).toBeVisible();
});

test.describe('Mobile_When_a_gesture_changes_its_meaning', () => {
  test('then_lifting_the_finger_after_a_long_press_runs_no_menu_item', async ({ page }) => {
    await open(page);
    await addNotes(page);
    const [a] = (await byType(page, 'note')).sort((p, q) => p.x - q.x);
    const t = await touchApi(page);
    for (const fromBottom of [30, 60, 90, 120]) {
      // Note near the lower right corner: the menu opens right under the finger.
      const y = await page.evaluate(([x, up]) => {
        const { app } = window.tafel;
        app.setCam({ x: 260 - x, y: app.viewH - up, z: 1 });
        return app.viewH - up;
      }, [a.x + 60, fromBottom]);
      const before = [await byType(page, 'note'), await cam(page)];
      await t.down([260, y]);
      await expect(page.locator('.popover.menu')).toBeVisible();
      await page.waitForTimeout(100);
      await t.up();
      await page.waitForTimeout(150);
      await expect(page.locator('.popover.menu')).toBeVisible();
      expect([await byType(page, 'note'), await cam(page)]).toEqual(before);
      await page.keyboard.press('Escape');
    }
  });

  test('then_a_menu_item_works_with_the_next_tap', async ({ page }) => {
    await open(page);
    await addNotes(page);
    const [a] = (await byType(page, 'note')).sort((p, q) => p.x - q.x);
    const ca = await center(page, a);
    const t = await touchApi(page);
    await t.down([ca.x, ca.y]);
    await expect(page.locator('.popover.menu')).toBeVisible();
    await t.up();
    const box = (await page.getByRole('menuitem', { name: 'Duplizieren' }).boundingBox())!;
    await t.tap([box.x + 40, box.y + box.height / 2]);
    await expect.poll(async () => (await byType(page, 'note')).length).toBe(3);
  });

  test('then_a_second_finger_takes_back_the_started_move', async ({ page }) => {
    await open(page);
    await addNotes(page);
    const [a] = (await byType(page, 'note')).sort((p, q) => p.x - q.x);
    const ca = await center(page, a);
    const cdp = await page.context().newCDPSession(page);
    const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', pts: Pt[]) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], i) => ({ x, y, id: i + 1 })) });
    await send('touchStart', [[ca.x, ca.y]]);
    for (const d of [10, 20, 30, 40]) await send('touchMove', [[ca.x + d, ca.y + d]]);
    await expect.poll(async () => (await byType(page, 'note')).find(o => o.id === a.id)!.x).toBeGreaterThan(a.x + 20);
    await send('touchStart', [[ca.x + 40, ca.y + 40], [ca.x + 100, ca.y + 160]]);
    await send('touchMove', [[ca.x + 30, ca.y + 30], [ca.x + 120, ca.y + 200]]);
    await send('touchEnd', []);
    const after = (await byType(page, 'note')).find(o => o.id === a.id)!;
    expect([after.x, after.y]).toEqual([a.x, a.y]);
    expect(await selection(page)).toEqual([]);
    expect((await cam(page)).z).toBeGreaterThan(1);
  });

  test('then_the_open_editor_stays_visible_after_turning_the_phone', async ({ page }) => {
    await open(page);
    await addNotes(page);
    const [a] = await byType(page, 'note');
    await page.evaluate(id => {
      const { app } = window.tafel;
      app.setCam({ x: 200, y: app.viewH - 80, z: 1 });
      app.startEdit(id);
    }, a.id);
    const size = page.viewportSize()!;
    await page.setViewportSize({ width: size.height, height: size.width });
    await expect.poll(async () => {
      const box = (await page.locator('.text-editor').boundingBox())!;
      return box.y >= 0 && box.y + box.height <= size.width + 1;
    }).toBe(true);
  });
});

async function presentFrames(page: Page): Promise<void> {
  await page.evaluate(() => {
    const t = (window as unknown as { tafel: any }).tafel;
    ['Eins', 'Zwei', 'Drei'].forEach((title, i) =>
      t.board.create({ type: 'frame', x: i * 500, y: 0, w: 400, h: 300, title, fill: 'white' }));
    t.ctx.run('view.present');
  });
  await expect(page.locator('.present-bar .title')).toContainText('1 / 3 · Eins');
  await page.waitForTimeout(600);
}

const slideTitle = (page: Page) => page.evaluate(() => document.querySelector('.present-bar .title')?.textContent ?? '');

test.describe('Mobile_When_presenting', () => {
  test('then_swipes_change_slides_and_short_or_edge_swipes_return_to_the_slide', async ({ page }) => {
    await open(page);
    await presentFrames(page);
    const t = await touchApi(page);
    const fitted1 = await cam(page);
    // Wisch nach links mitgeführt, dann nächste Folie.
    const before = await cam(page);
    await t.down([300, 300]);
    await t.moveTo([260, 300]);
    await page.waitForTimeout(60);
    expect((await cam(page)).x).toBeLessThan(before.x - 20);
    await t.moveTo([150, 300]);
    await page.waitForTimeout(60);
    await t.up();
    await expect.poll(() => slideTitle(page)).toContain('2 / 3 · Zwei');
    await page.waitForTimeout(600);
    const fitted2 = await cam(page);
    // Kurzer Wisch: Folie bleibt und kehrt an ihren Platz zurück.
    await t.swipe([300, 300], [270, 300]);
    await expect.poll(async () => Math.abs((await cam(page)).x - fitted2.x)).toBeLessThan(3);
    expect(await slideTitle(page)).toContain('2 / 3');
    // Auf der letzten Folie führt ein weiterer Wisch nirgendwohin.
    await t.swipe([300, 300], [150, 300]);
    await expect.poll(() => slideTitle(page)).toContain('3 / 3 · Drei');
    await page.waitForTimeout(600);
    const fitted3 = await cam(page);
    await t.swipe([300, 300], [150, 300]);
    await page.waitForTimeout(300);
    expect(await slideTitle(page)).toContain('3 / 3');
    await expect.poll(async () => Math.abs((await cam(page)).x - fitted3.x)).toBeLessThan(3);
    // Wisch nach rechts geht zurück; senkrecht wechselt nicht.
    await t.swipe([150, 300], [300, 300]);
    await expect.poll(() => slideTitle(page)).toContain('2 / 3');
    await page.waitForTimeout(600);
    await t.swipe([200, 300], [200, 140]);
    await page.waitForTimeout(300);
    expect(await slideTitle(page)).toContain('2 / 3');
    expect(fitted1.z).toBeGreaterThan(0);
  });

  test('then_a_zoomed_in_viewer_pans_instead_and_swipes_still_work_after_rotating', async ({ page }) => {
    await open(page);
    // Ohne Vollbild lässt sich die Fenstergröße zum Drehen ändern (auf dem Gerät bleibt sie aktiv).
    await page.evaluate(() => {
      document.documentElement.requestFullscreen = () => Promise.reject(new Error('test'));
    });
    await presentFrames(page);
    const t = await touchApi(page);
    const fitted = await cam(page);
    await t.twoFinger([[150, 300], [250, 340]], [[80, 260], [320, 380]]);
    expect((await cam(page)).z).toBeGreaterThan(fitted.z * 1.3);
    await t.swipe([300, 300], [150, 300]);
    expect(await slideTitle(page)).toContain('1 / 3');
    expect((await cam(page)).x).toBeLessThan(fitted.x - 60);
    await page.waitForTimeout(1200); // Schwung der Pan-Geste auslaufen lassen.
    const size = page.viewportSize()!;
    await page.setViewportSize({ width: size.height, height: size.width });
    await page.waitForTimeout(700);
    const rotated = await page.evaluate(() => {
      const a = (window as unknown as { tafel: any }).tafel.app;
      return { z: a.cam.z, fit: a.presentFitZ, vw: a.viewW, vh: a.viewH, presenting: a.root.classList.contains('presenting') };
    });
    expect(rotated.vw).toBe(size.height);
    expect(rotated.presenting).toBe(true);
    expect(rotated.z).toBeLessThanOrEqual(rotated.fit * 1.005);
    await t.swipe([400, 200], [240, 200]);
    await expect.poll(() => slideTitle(page)).toContain('2 / 3');
  });
});

async function expectNoSmallButtons(page: Page, scope: string): Promise<void> {
  const small = await page.evaluate(sel => {
    const out: string[] = [];
    for (const el of document.querySelectorAll(sel)) {
      const b = el.getBoundingClientRect();
      if (b.width === 0 || b.height === 0 || getComputedStyle(el).display === 'none') continue;
      if (el.closest('select') && el.tagName !== 'SELECT') continue;
      if (b.width < 31.5 || b.height < 31.5)
        out.push(`${(el as HTMLElement).className} "${el.getAttribute('aria-label') || el.textContent?.trim().slice(0, 24)}" ${Math.round(b.width)}x${Math.round(b.height)}`);
    }
    return out;
  }, scope);
  expect(small, scope).toEqual([]);
}

test.describe('Mobile_When_using_touch_targets', () => {
  for (const vp of [
    { width: 320, height: 568 },
    { width: 390, height: 664 },
    { width: 568, height: 320 },
    { width: 768, height: 1024 },
  ]) {
    test(`then_every_visible_button_is_at_least_32px_at_${vp.width}x${vp.height}`, async ({ page }) => {
      test.setTimeout(120_000);
      await page.setViewportSize(vp);
      await open(page);
      const noteId = await page.evaluate(() => {
        const t = (window as unknown as { tafel: any }).tafel;
        const id = t.board.create({ type: 'note', x: 0, y: 0, w: 120, h: 120, color: 'yellow', text: 'Ziel', fontSize: 0, align: 'left' });
        t.app.setCam({ x: t.app.viewW / 2 - 60, y: t.app.viewH / 2 - 60, z: 1 });
        t.board.undo.clear();
        return id;
      });
      const [n] = await byType(page, 'note');
      const nc = await center(page, n);
      await page.touchscreen.tap(nc.x, nc.y);
      const ctx = page.locator('.ctx');
      await expect(ctx).toBeVisible();
      const inView = await page.evaluate(([w, h]) => {
        const rect = (sel: string) => document.querySelector(sel)?.getBoundingClientRect();
        const ok = (r?: DOMRect) => !!r && r.left >= -0.5 && r.top >= -0.5 && r.right <= w + 0.5 && r.bottom <= h + 0.5;
        return { ctx: ok(rect('.ctx')), rail: ok(rect('.rail')) };
      }, [vp.width, vp.height] as [number, number]);
      expect(inView).toEqual({ ctx: true, rail: true });
      await expectNoSmallButtons(page, '.rail button, .ctx button');
      // Plus-Griffe: mindestens 32 px, überdecken einander und die Kontextleiste nicht.
      const plus = await page.evaluate(() => {
        const rects = [...document.querySelectorAll<HTMLElement>('.plus-handle:not([hidden])')].map(el => el.getBoundingClientRect());
        const ctx = document.querySelector('.ctx')?.getBoundingClientRect();
        const overlaps = (a: DOMRect, b: DOMRect) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;
        let bad = 0;
        for (let i = 0; i < rects.length; i++)
          for (let j = i + 1; j < rects.length; j++) if (overlaps(rects[i], rects[j])) bad++;
        if (ctx) for (const r of rects) if (overlaps(r, ctx)) bad++;
        return { count: rects.length, bad, small: rects.filter(r => r.width < 31.5 || r.height < 31.5).length };
      });
      expect(plus.count).toBe(4);
      expect(plus.bad).toBe(0);
      expect(plus.small).toBe(0);
      await page.evaluate(id => (window as unknown as { tafel: any }).tafel.board.update(id, { w: 44, h: 44 }), noteId);
      await expect.poll(() =>
        page.evaluate(() => document.querySelectorAll('.plus-handle:not([hidden])').length)).toBe(4);
      const plusSmallRects = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('.plus-handle:not([hidden])')].map(el => {
          const r = el.getBoundingClientRect();
          return { x: r.x, y: r.y, w: r.width, h: r.height };
        }));
      for (let i = 0; i < plusSmallRects.length; i++)
        for (let j = i + 1; j < plusSmallRects.length; j++) {
          const a = plusSmallRects[i], b = plusSmallRects[j];
          const overlap = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0.5 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0.5;
          expect(overlap).toBe(false);
        }
      // Kontextleisten-Popover: Farbe, Schriftgröße und „Mehr“.
      await page.locator('.ctx .swatch').first().tap();
      await expect(page.locator('.ctx-pop')).toBeVisible();
      await expectNoSmallButtons(page, '.ctx-pop button');
      await page.keyboard.press('Escape');
      await page.getByRole('button', { name: 'Schriftgröße' }).tap();
      await expect(page.locator('.popover.menu')).toBeVisible();
      await expectNoSmallButtons(page, '.popover.menu button');
      await page.keyboard.press('Escape');
      await ctx.getByRole('button', { name: 'Mehr' }).tap();
      await expect(page.locator('.popover.menu')).toBeVisible();
      await expectNoSmallButtons(page, '.popover.menu button');
      await page.keyboard.press('Escape');
      // Stift- und Farb-flyout.
      await page.locator('.toolbar [data-tool="pen"]').tap();
      await expect(page.locator('.pen-fly')).toBeVisible();
      await expectNoSmallButtons(page, '.pen-fly button');
      await page.locator('.pen-fly .rainbow').tap();
      await expect(page.locator('.color-picker')).toBeVisible();
      await expectNoSmallButtons(page, '.color-picker button');
      await page.keyboard.press('Escape');
      // Notizfarben-Flyout.
      await page.locator('.toolbar [data-tool="note"]').tap();
      await expect(page.locator('.flyout[aria-label="Notizfarbe"]')).toBeVisible();
      await expectNoSmallButtons(page, '.flyout[aria-label="Notizfarbe"] button');
      await page.locator('.flyout[aria-label="Notizfarbe"] .swatch').first().tap();
      // Sticker-Dialog.
      await page.evaluate(() => document.querySelector<HTMLElement>('.toolbar [data-tool="stamp"]')?.click());
      await expect(page.locator('.dialog.stickers')).toBeVisible();
      await expectNoSmallButtons(page, '.dialog.stickers button');
      await page.keyboard.press('Escape');
      // Timer-Popover.
      await page.locator('[data-timer]').tap();
      await expect(page.locator('.timer-panel')).toBeVisible();
      await expectNoSmallButtons(page, '.timer-panel button');
      await page.keyboard.press('Escape');
      // Hauptmenü und Export-Segmente nur an der ersten Größe (CSS gilt überall).
      if (vp.width === 320) {
        await page.locator('[data-menu]').tap();
        await expect(page.locator('.popover.menu[aria-label="Menü"]')).toBeVisible();
        await expectNoSmallButtons(page, '.popover.menu button');
        await page.locator('.popover.menu .menu-item', { hasText: 'Exportieren' }).tap();
        await expect(page.locator('.dialog.export')).toBeVisible();
        await expectNoSmallButtons(page, '.dialog.export button');
        await page.locator('.dialog.export [data-cancel]').tap();
        await expect(page.locator('.dialog.export')).toBeHidden();
      }
    });
  }
});

test('Presentation_When_swiping_again_during_the_slide_change_then_the_next_slide_follows', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    document.documentElement.requestFullscreen = () => Promise.reject(new Error('test'));
    const t = (window as unknown as { tafel: any }).tafel;
    for (const [i, s] of [100, 1600, 1600].entries()) t.board.create({ type: 'frame', x: i * 2000, y: 0, w: s, h: s, title: `F${i + 1}`, fill: 'white' });
    // Langsame Folienwechsel, damit der zweite Wisch sicher in die Bewegung fällt.
    const animate = t.app.animateCam.bind(t.app);
    t.app.animateCam = (c: object) => animate(c, 4000);
  });
  await page.keyboard.press('Shift+F');
  await page.keyboard.press('Shift+Enter');
  const title = page.locator('.present-bar .title');
  await expect(title).toContainText('1 / 3');
  await page.waitForTimeout(4200);
  const t = await touchApi(page);
  await t.swipe([300, 300], [120, 300]);
  await expect(title).toContainText('2 / 3');
  await t.swipe([300, 300], [120, 300]);
  await expect(title).toContainText('3 / 3');
});

test('Mobile_When_tapping_the_overflow_hint_then_the_note_is_selected', async ({ page }) => {
  await open(page);
  const id = await page.evaluate(() => {
    const t = (window as unknown as { tafel: { board: { create(o: object): string }; app: { setCam(c: object): void; viewW: number; viewH: number } } }).tafel;
    const noteId = t.board.create({
      type: 'note', x: -90, y: -55, w: 180, h: 110, color: 'yellow', fontSize: 16, align: 'left',
      text: 'Eins zwei drei vier fünf sechs sieben acht neun zehn elf zwölf dreizehn vierzehn fünfzehn sechzehn siebzehn achtzehn',
    });
    t.app.setCam({ x: t.app.viewW / 2, y: t.app.viewH / 2, z: 1 });
    return noteId;
  });
  const [note] = await byType(page, 'note');
  const hintPoint = await center(page, { ...note, x: note.x + note.w / 2, y: note.y + note.h - 11, w: 0, h: 0 });
  const t = await touchApi(page);
  await t.tap([hintPoint.x, hintPoint.y]);
  expect(await selection(page)).toEqual([id]);
});
